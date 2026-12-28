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
function shard(list,index,total,hints=weights){
 if(!Number.isInteger(index)||!Number.isInteger(total)||total<1||index<0||index>=total||total>list.length)throw Error('Invalid regression shard');
 const groups=Array.from({length:total},()=>[]),loads=Array(total).fill(0);
 for(const file of [...list].sort((a,b)=>weight(b,hints)-weight(a,hints)||(a<b?-1:a>b?1:0))){
  const i=loads.indexOf(Math.min(...loads));groups[i].push(file);loads[i]+=weight(file,hints);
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
module.exports={inventory,shard,weight,requiresFFmpeg};
