'use strict';
// Fixed analytical isolated F0 contours and selected lawful vowel/scale
// recordings. Only pass private non-song F0 to the local, pinned reference
// process; return aggregate counts/differences. No exporter of pitch traces.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const {measureCycles}=require('./periodic-cycle-probe.cjs'),{analyzeFile}=require('./reanalyze.cjs'),{loadPraat}=require('./interval-review-reference.cjs');
const {DIGESTS}=require('./quick-glide-gap-endpoint-probe.cjs');
const F2={
 'f2_scales_vibrato_a(1).wav': ['ba919c8a6da035d780cd3a36d2aed3c2e8bd6493','vibrato_scale'],
 'f2_scales_straight_e.wav': ['adfc175b465b06a63c33a9981667445ac0b0e762','straight_scale'],
 'f2_long_trill_a.wav': ['2dad83f87ac6bed8d1957c91d8fb0bff179361ae','trill'],
 'f2_long_trillo_a.wav': ['260b5ea8bc2e457d618785561054a37b29d186fb','trillo']
};
function truth(fn,duration){
 const dt=.0001,ext=[];let prev=fn(0),mid=fn(dt);
 for(let i=2;i<=Math.round(duration/dt);i++){
  const t=i*dt,y=fn(t);
  if(mid>prev&&mid>=y)ext.push({kind:'peak',t:t-dt,c:mid});
  if(mid<prev&&mid<=y)ext.push({kind:'trough',t:t-dt,c:mid});
  prev=mid;mid=y;
 }
 const rows=[];
 for(let i=0;i+2<ext.length;i++){
  const [a,b,c]=ext.slice(i,i+3);
  if(a.kind!==c.kind||a.kind===b.kind)continue;
  const dt=c.t-a.t,p=(b.t-a.t)/dt,sign=a.kind==='peak'?1:-1;
  rows.push({kind:a.kind,start:a.t,end:c.t,mid:(a.t+c.t)/2,rate:1/dt,
   local:sign*(a.c+(c.c-a.c)*p-b.c),adjacent:(Math.abs(a.c-b.c)+Math.abs(c.c-b.c))/2});
 }
 return rows;
}
const shapes=['sine','asym','drifting','varying'];
function shape(kind,rate,width,phase,t){
 const k=width/2,th=2*Math.PI*rate*t+phase;
 if(kind==='sine')return k*Math.sin(th);
 if(kind==='asym')return k*(Math.sin(th)+.22*Math.sin(2*th+.75));
 if(kind==='drifting')return 55*t+k*(Math.sin(th)+.22*Math.sin(2*th+.75));
 if(kind==='varying')return -25*t+k*(.75+.20*t)*Math.sin(2*Math.PI*(rate*t+.06*t*t)+phase);
 throw Error('Unknown fixed shape');
}
function build(frames,event,group,scope,known=null){
 const measured=measureCycles(frames,event);
 const chosen=frames.filter(p=>p.t>=event.start_s-1e-8&&p.t<=event.end_s+1e-8).map(p=>({t:p.t,f:p.f??null,recovered:Number.isFinite(p.gapRecoveryHz)}));
 return {group,guide_rate:event.rate_hz,scope,frames:chosen,app:measured,truth:known};
}
function synthetic(){
 const cases=[];
 for(const rate of [2.5,3.4,5.2,7.4,9.2])for(const width of [50,120,240])for(const phase of [.13,.83,2.2])for(const kind of shapes){
  const fn=t=>shape(kind,rate,width,phase,t),f=Array.from({length:401},(_,i)=>({t:i*.01,f:220*2**(fn(i*.01)/1200)}));
  cases.push(build(f,{start_s:0,end_s:4,rate_hz:rate,depth_cent:width},'math:'+kind+(rate<3||rate>9?':outside_default_passband':':inside_default_passband'),[.4,3.6],truth(fn,4)));
 }
 for(const fn of [()=>0,t=>25*t,t=>150*(t>=2),t=>6*Math.sin(2*Math.PI*.5*t)]){
  const f=Array.from({length:401},(_,i)=>({t:i*.01,f:220*2**(fn(i*.01)/1200)}));
  cases.push(build(f,{start_s:0,end_s:4,rate_hz:5,depth_cent:50},'nonperiodic_forced_guide',[.4,3.6]));
 }
 // Both tools receive exactly the same low-level missing-data condition.
 const f=Array.from({length:401},(_,i)=>({t:i*.01,f:i>=180&&i<=200?null:220*2**(60*Math.sin(2*Math.PI*5.2*i*.01)/1200)}));
 cases.push(build(f,{start_s:0,end_s:4,rate_hz:5.2,depth_cent:120},'gap_policy',[.4,3.6]));
 return cases;
}
function fixedFiles(a,b,f2){
 const rows=[];
 for(const [name,sha] of Object.entries(DIGESTS)){
  const n=Number(name.match(/_S(\d+)$/)[1]),file=path.join(n<=4?a:b,name+'.wav');
  if(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!==sha)throw Error('Incorrect fixed vowel file');
  rows.push({file,group:'vqs'});
 }
 for(const [name,[sha,group]] of Object.entries(F2)){
  const file=path.join(f2,name),b=fs.readFileSync(file);
  if(crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')!==sha)throw Error('Incorrect F2 exercise');
  rows.push({file,group});
 }
 return rows;
}
function real(a,b,f2){
 const cases=[],recordings={};
 for(const {file,group} of fixedFiles(a,b,f2)){
  const analyzed=analyzeFile(file),events=analyzed.periodicMotion,row=recordings[group]??={n:0,no_candidate:0,candidates:0};
  row.n++;row.no_candidate+=+(events.length===0);row.candidates+=events.length;
  if(!events.length)continue;
  const f60=loadPraat(file,60,1600).map(p=>({t:p.t,f:p.hz||null}));
  const f90=loadPraat(file,90,800).map(p=>({t:p.t,f:p.hz||null}));
  for(const e of events){
   // Same bounded app candidate for each F0 and reference algorithm;
   // no independent event segmentation claim. Fixed trim in all methods.
   const scope=[e.start_s+.10,e.end_s-.10];
   for(const [k,frames] of [['app_f0',analyzed.frames],['praat60',f60],['praat90',f90]])
    cases.push(build(frames,e,'real:'+group+':'+k,scope));
  }
 }
 return {cases,recordings};
}
function run(args){
 let version='2.1.1';
 if(args[0]==='--reference-2.2'){version='2.2.0';args=args.slice(1)}
 if(args.length!==1&&args.length!==4)throw Error('Usage: [--reference-2.2] reference-source-dir [VQS S1–4 dir VQS S5–8 dir F2 dir]');
 const data={cases:synthetic(),recordings:{}};
 if(args.length===4){const r=real(...args.slice(1));data.cases.push(...r.cases);data.recordings=r.recordings;}
 const proc=spawnSync('python',[path.join(__dirname,'vibratoscope-reference-compare.py'),path.resolve(args[0]),version],{
  input:JSON.stringify(data),encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024
 });
 if(proc.status!==0)throw Error(proc.stderr||'Python comparison did not complete');
 const result=JSON.parse(proc.stdout);
 return result;
}
if(require.main===module){try{console.log(JSON.stringify(run(process.argv.slice(2)),null,2))}catch(e){console.error('Reference probe failed:',e.message);process.exitCode=1}}
module.exports={synthetic,truth,shape,run};
