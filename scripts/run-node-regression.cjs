'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
function inventory(dir=path.join(root,'tests')){
 // All old workflow entrypoints are either regression.cjs or *.test.cjs.
 // Discover additions automatically, with deterministic order and no
 // optional omissions. Each test gets a separate Node process.
 const list=fs.readdirSync(dir).filter(f=>f==='regression.cjs'||f.endsWith('.test.cjs')).sort();
 if(!list.includes('regression.cjs')||list.length<58||list.some(f=>!fs.statSync(path.join(dir,f)).isFile()))throw Error('Unexpected regression inventory');
 return list.map(f=>'tests/'+f);
}
// Scheduling hints from a full GitHub Actions run, never used to omit tests.
const weights=require('./ci-regression-weights.json');
// Audited current Node entrypoints that do not invoke external FFmpeg.
// Unknown additions conservatively require it until verified.
const ffmpegFree=new Set(require('./ci-node-no-ffmpeg.json'));
function requiresFFmpeg(list){return list.some(f=>!ffmpegFree.has(f))}

function weight(file,hints=weights){const n=hints[file];return Number.isFinite(n)&&n>0?n:500}
// Approximate one-time setup cost from observed apt logs (15–29s).
// A hint, not a guarantee; coverage never depends on elapsed time.
const FFMPEG_SETUP_MS=20000;
function estimatedDuration(list,hints=weights,needs=requiresFFmpeg,setup=FFMPEG_SETUP_MS){
 return list.reduce((sum,f)=>sum+weight(f,hints),0)+(needs(list)?setup:0);
}
function shard(list,index,total,hints=weights,needs=requiresFFmpeg,setup=FFMPEG_SETUP_MS){
 if(!Number.isInteger(index)||!Number.isInteger(total)||total<1||index<0||index>=total||total>list.length||!Number.isFinite(setup)||setup<0)throw Error('Invalid regression shard');
 const groups=Array.from({length:total},()=>[]),loads=Array(total).fill(0);
 const ordered=[...list].sort((a,b)=>weight(b,hints)-weight(a,hints)||(a<b?-1:a>b?1:0));
 const wet=ordered.filter(f=>needs([f])),dry=ordered.filter(f=>!needs([f]));
 // Put decoder-dependent tests together only when the estimated setup +
 // their execution fits within a balanced bin and enough dry tests remain.
 // This prevents multiple apt installs after a new dependency moves shards.
 const budget=(ordered.reduce((s,f)=>s+weight(f,hints),0)+(wet.length?setup:0))/total;
 const grouped=wet.length&&dry.length>=total-1&&estimatedDuration(wet,hints,needs,setup)<=budget;
 if(grouped){groups[0].push(...wet);loads[0]=estimatedDuration(wet,hints,needs,setup)}
 for(const file of grouped?dry:ordered){
  // Keep all bins nonempty when the inventory permits it; if grouping
  // would overload a bin, fallback to the ordinary weighted partition.
  const empty=groups.findIndex(g=>g.length===0);
  const i=empty>=0?empty:loads.indexOf(Math.min(...loads));
  groups[i].push(file);loads[i]+=weight(file,hints);
 }
 return groups[index].sort();
}
if(require.main===module){
 const args=process.argv.slice(2),list=inventory();
 if(args[0]==='--list'){console.log(list.join('\n'));process.exit(0)}
 if(args.length!==0&&!(args.length===2&&['--shard','--requires-ffmpeg'].includes(args[0])&&/^\d+\/\d+$/.test(args[1])))throw Error('Usage: node scripts/run-node-regression.cjs [--list | --shard 0/3 | --requires-ffmpeg 0/3]');
 const [index,total]=args.length?args[1].split('/').map(Number):[0,1],chosen=shard(list,index,total);
 if(args[0]==='--requires-ffmpeg'){console.log(requiresFFmpeg(chosen)?'true':'false');process.exit(0)}
 console.log(`NODE REGRESSION shard ${index}/${total}: ${chosen.length}/${list.length} tests`);
 const started=Date.now();
 for(const file of chosen){
  const t=Date.now();console.log('RUN '+file);
  const r=spawnSync(process.execPath,[file],{cwd:root,stdio:'inherit'});
  if(r.error||r.status!==0){console.error('FAIL '+file);process.exit(r.status||1)}
  console.log('PASS '+file+' '+(Date.now()-t)+'ms');
 }
 console.log(`PASS shard ${index}/${total} ${chosen.length}/${list.length} tests in ${Date.now()-started}ms`);
}
module.exports={inventory,shard,weight,requiresFFmpeg,estimatedDuration,FFMPEG_SETUP_MS};
