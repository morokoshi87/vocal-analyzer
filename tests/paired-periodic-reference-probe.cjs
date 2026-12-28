'use strict';
// Only the fixed, local, non-song FonaDyn paired MIC/EGG study material.
// No audio, per-recording F0, or individual results are emitted by the CLI.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{parseReference}=require('./pitch-compare.cjs');
const {measureCycles}=require('./periodic-cycle-probe.cjs'),{loadPraat}=require('./interval-review-reference.cjs');
const RAW_BLOB='932dbcb98cddcf2b8fa88603645e2a377315581b';
const REGION_LO=[110,140,180,220],GRID=[[0,0],...[4,5.5,6,8,10].flatMap(r=>[50,150,300].map(w=>[r,w]))];
const SCOPE=[.3,1.3],WINDOW=[.2,1.4];
function input(frames,event){
 const window=frames.filter(p=>p.t>=WINDOW[0]-1e-8&&p.t<=WINDOW[1]+1e-8);
 return {frames:window.map(p=>({t:p.t,f:p.f??null,recovered:Number.isFinite(p.gapRecoveryHz)})),app:measureCycles(window,event)};
}
function run(dir,source,reference){
 const raw=fs.readFileSync(source),sha=crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
 if(sha!==RAW_BLOB)throw Error('Unexpected FonaDyn source');
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
 if(manifest.source_blob!==RAW_BLOB||manifest.conditions.length!==REGION_LO.length*GRID.length)throw Error('Unexpected fixed grid or source');
 const verified=name=>{const file=path.join(dir,name);if(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==manifest.artifacts?.[name])throw Error('Unexpected derived artifact');return file};
 const rows=[],seen=new Set();
 for(const item of manifest.conditions){
  if(!REGION_LO.includes(item.region.lo)||!GRID.some(([r,w])=>r===item.rate&&w===item.extent)||item.id!==[item.region.lo,item.region.hi,item.rate,item.extent].join('-')||seen.has(item.id))throw Error('Unexpected condition');
  seen.add(item.id);
  const file=verified(item.id+'-mic.wav'),{x:raw,sr}=readWav(file);
  if(Math.abs(raw.length/sr-1.6)>1/sr||raw.some(v=>!Number.isFinite(v)))throw Error('Invalid fixed signal');
  const event={start_s:WINDOW[0],end_s:WINDOW[1],rate_hz:item.rate||5,depth_cent:item.extent||50},sources={};
  for(const tag of ['direct','masked'])sources['egg_'+tag]=input(parseReference(fs.readFileSync(verified(item.id+'-'+tag+'.csv'),'utf8')),event);
  for(const [tag,floor,ceiling] of [['praat60',60,1600],['praat90',90,800]])
   sources[tag]=input(loadPraat(file,floor,ceiling).map(p=>({t:p.t,f:p.hz||null})),event);
  const coverage={};
  for(const gain of [1,8]){
   const x=Float32Array.from(raw,v=>gain*v);if(x.some(v=>Math.abs(v)>1))throw Error('Gain would clip');
   const a=analyzePCM(x,sr);sources['mic_gain'+gain]=input(a.frames,event);
   coverage['mic_gain'+gain]={candidates:a.periodicMotion.length,contains_scope:+a.periodicMotion.some(e=>e.start_s<=SCOPE[0]&&e.end_s>=SCOPE[1])};
  }
  rows.push({rate:item.rate,extent:item.extent,guide_rate:event.rate_hz,scope:SCOPE,sources,coverage});
 }
 const proc=spawnSync('python',[path.join(__dirname,'paired-periodic-reference-compare.py'),path.resolve(reference)],{input:JSON.stringify(rows),encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024});
 if(proc.status!==0)throw Error(proc.stderr||'Comparison not completed');
 return JSON.parse(proc.stdout);
}
if(require.main===module){try{const args=process.argv.slice(2);if(args.length!==3)throw Error('Usage: fixed-warp-folder source-wav reference-code-folder');console.log(JSON.stringify(run(...args),null,2))}catch(e){console.error('Paired periodic study failed:',e.message);process.exitCode=1}}
module.exports={input,GRID,SCOPE,WINDOW};
