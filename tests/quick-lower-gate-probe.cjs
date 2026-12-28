'use strict';
// Research only: progressively lower the *analysis* gate on the same
// decoded isolated vowel/math source. No recording-level rescaling, no auto
// fallback, no new app setting, no scoring, no per-record output.
const assert=require('node:assert/strict'),path=require('node:path');
const {html,voiced,dist,referencesFor,readResampled,filesFor}=require('./quick-live-probe-input.cjs');
const {loadFiles}=require('./proutskova-c4-probe.cjs');
const {one,freshResult,strict}=require('./quick-residual-support-probe.cjs');
const begin=html.indexOf('function centeredCandidates'),end=html.indexOf('function offlineFrame',begin);
const a=html.indexOf('// BEGIN INPUT SUPPORT'),b=html.indexOf('// END INPUT SUPPORT',a);
const inputFrameEvidence=new Function(html.slice(begin,end)+html.slice(a,b)+';return inputFrameEvidence')();
const gates=[.005,.0025,.00125,.000625];
function freshTransition(){return {cases:0,eligible:0,highOnly:0,previousOnly:0,eligibleGained:0,eligibleGainedRef:0,eligibleGainedCenterGood:0,eligibleGainedBothGood:0,
 highOnlyRef:0,highOnlyCenterGood:0,highOnlyBothGood:0,highOnlyUnknown:0,sharedNewLarge:0,sharedFixedLarge:0,addedRef:0,addedLarge:0,lostRef:0}}
function downsample(x,rate){
 const step=Math.max(1,Math.floor(rate/12000)),y=new Float32Array(Math.floor(x.length/step));
 for(let i=0;i<y.length;i++){let sum=0;for(let j=0;j<step;j++)sum+=x[i*step+j];y[i]=sum/step}
 return {x:y,sr:rate/step};
}
function eligible(previous,wave,nextGate){
 if(previous.q.supported)return false;
 // same conservative reason set as current app; if a partial range was
 // proposed, model the result only after explicitly accepting it.
 const warning=previous.q.selected?.warning;
 if(!warning||!warning.split('、').every(x=>['有効な音程不足','検出率80%未満'].includes(x)))return false;
 const prev=previous.a;
 let count=0;
 for(const p of prev.frames){
  if(voiced(p.f))continue;
  const e=inputFrameEvidence(wave.x,wave.sr,p,prev.sensitivity);
  if(e.reason==='below_gate'&&Number.isFinite(e.maxLevel)&&e.maxLevel>=nextGate)count++;
 }
 return count*prev.hopSamples/prev.sampleRate>=.1;
}
function transition(g,previous,next,wave,r1,r2,gate){
 g.cases++;const offer=eligible(previous,wave,gate),gain=!previous.q.supported&&next.q.supported;
 g.eligible+=+offer;g.highOnly+=+gain;g.previousOnly+=+(previous.q.supported&&!next.q.supported);
 if(gain){
  g.eligibleGained+=+offer;
  if(next.ref){
   g.highOnlyRef++;g.highOnlyCenterGood+=+(next.ref.center<=50);g.highOnlyBothGood+=+(next.ref.center<=50&&next.ref.width<=50);
   if(offer){g.eligibleGainedRef++;g.eligibleGainedCenterGood+=+(next.ref.center<=50);g.eligibleGainedBothGood+=+(next.ref.center<=50&&next.ref.width<=50)}
  }else g.highOnlyUnknown++;
 }
 assert.equal(previous.a.frames.length,next.a.frames.length);
 for(let i=0;i<previous.a.frames.length;i++){
  const p=previous.a.frames[i],q=next.a.frames[i],r=strict(r1,r2,p.t);assert.equal(p.t,q.t);
  if(!voiced(r))continue;
  if(!voiced(p.f)&&voiced(q.f)){g.addedRef++;g.addedLarge+=+(dist(q.f,r)>=600)}
  else if(voiced(p.f)&&!voiced(q.f))g.lostRef++;
  else if(voiced(p.f)&&voiced(q.f)){
   const a=dist(p.f,r)>=600,b=dist(q.f,r)>=600;g.sharedNewLarge+=+(!a&&b);g.sharedFixedLarge+=+(a&&!b);
  }
 }
}
function fresh(){return {gates:Object.fromEntries(gates.map(g=>[g,freshResult()])),transitions:Object.fromEntries(gates.slice(1).map((g,i)=>[[gates[i],g].join('->'),freshTransition()]))}}
function sweep(x,rate,r1,r2,target,out){
 const wave=downsample(x,rate);let prev=null;
 for(let i=0;i<gates.length;i++){
  const gate=gates[i],r=one(x,rate,gate,r1,r2,target,out.gates[gate]);
  if(prev)transition(out.transitions[[gates[i-1],gate].join('->')],prev,r,wave,r1,r2,gate);
  prev=r;
 }
}
function c4(dir){
 const files=loadFiles(dir),refs=referencesFor(files),groups={nd:fresh(),olympus:fresh()};
 for(let i=0;i<files.length;i++){
  const f=files[i],rate=44100,x=readResampled(f.file,rate);
  sweep(x,rate,refs[2*i],refs[2*i+1],440*2**(-9/12),groups[f.device]);
 }
 for(const [key,g] of Object.entries(groups))console.log(JSON.stringify({key,...g}));
}
function attenuated(dirs){
 const files=filesFor(dirs),refs=referencesFor(files),groups=new Map(),rate=44100,gain=.02;
 for(let i=0;i<files.length;i++){
  const f=files[i],prefix=path.basename(f.file).split('_')[0],midi={c1:60,e1:64,c:48,g:55}[prefix];
  if(!Number.isFinite(midi))throw Error('Unexpected fixed nominal pitch');
  const raw=readResampled(f.file,rate),target=440*2**((midi-69)/12);
  // Fixed gain, not post-hoc per-record normalization. Added noise is
  // artificial, and the unaltered source reference is only an estimate.
  for(const noise of [0,.0007]){
   let seed=0x28a91472;const x=Float32Array.from(raw,v=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return gain*v+noise*(2*seed/4294967296-1);
   });
   const key=[f.group,gain,noise].join('/');
   if(!groups.has(key))groups.set(key,fresh());sweep(x,rate,refs[2*i],refs[2*i+1],target,groups.get(key));
  }
 }
 for(const [key,g] of groups)console.log(JSON.stringify({key,...g}));
}
function synthetic(){
 for(const rate of [44100,48000])for(const kind of ['single','trueHigh','noiseOnly','twoSources']){
  const g=fresh(),amps=kind==='noiseOnly'?[0]:[.0009,.0018,.003,.0047];
  for(const amp of amps)for(const noise of [.0003,.001,.0025]){
   let seed=0xa53cf103;const f=kind==='trueHigh'?440:220;
   const x=Float32Array.from({length:rate*2},(_,i)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const t=i/rate;return amp*Math.sin(2*Math.PI*f*t)+(kind==='twoSources'?amp*Math.sin(2*Math.PI*311.127*t+.7):0)+noise*(2*seed/4294967296-1);
   });
   const ref=Array.from({length:201},(_,i)=>[i*.01,kind==='single'||kind==='trueHigh'?f:null]);
   sweep(x,rate,ref,ref,220,g);
  }
  console.log(JSON.stringify({key:['synthetic',rate,kind].join('/'),...g}));
 }
}
if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--c4'&&args.length===1)c4(args[0]);else if(mode==='--attenuated-vqs'&&args.length===3)attenuated(args);else if(mode==='--synthetic'&&!args.length)synthetic();else throw Error('Expected fixed local C4, --attenuated-vqs fixed dirs or --synthetic');
}
module.exports={eligible,transition,sweep,fresh,gates};
