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
// Separate non-vocal periodic sound from intentional single-tone support.
// These mathematical signals are not real fans, singing voices, or music.
const noiseKinds=['colored','hum100','hum120','hum220','motorDrift'];
function noiseWave(rate,kind,amp,noise,signalAmp=0){
 if(![44100,48000].includes(rate)||!noiseKinds.includes(kind)||
    ![amp,noise,signalAmp].every(v=>Number.isFinite(v)&&v>=0&&v<=.1))throw Error('Invalid fixed noise probe');
 const f={colored:110,hum100:100,hum120:120,hum220:220,motorDrift:110}[kind];
 let seed=0x3edca928,lp=0;
 const x=Float32Array.from({length:rate*2},(_,i)=>{
  const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const white=2*seed/4294967296-1;lp=.98*lp+.02*white;
  const p=2*Math.PI*(f*t+(kind==='motorDrift'?.18*Math.sin(2*Math.PI*1.6*t):0));
  const hum=kind==='colored'?amp*lp*6+noise*white:amp*(.75*Math.sin(p)+.25*Math.sin(2*p+.4))+noise*(white+.5*lp);
  const envelope=Math.min(1,Math.max(0,(t-.45)/.08),Math.max(0,(1.55-t)/.08)),v=2*Math.PI*220*t;
  return hum+signalAmp*envelope*(.68*Math.sin(v)+.23*Math.sin(2*v+.4)+.09*Math.sin(3*v+.7));
 });
 const target=signalAmp>0?220:440*2**(Math.round(12*Math.log2(f/440))/12);
 const ref=Array.from({length:201},(_,i)=>[i*.01,signalAmp>0&&i>=53&&i<=147?220:null]);
 return {x,ref,target,signal:signalAmp>0};
}
function freshNoise(){
 return Object.fromEntries(gates.map(g=>[g,{result:freshResult(),outside100:0,outside250:0,
  detectedOutside10:0,totalDetectedOutside:0,offeredAtLower:0,offeredAndSupported:0}]));
}
function noiseCase(input,rate,groups){
 const {x,ref,target,signal}=input,wave=downsample(x,rate);let prev=null;
 for(const gate of gates){
  const out=groups[gate],r=one(x,rate,gate,ref,ref,target,out.result);
  if(prev){const offered=eligible(prev,wave,gate);out.offeredAtLower+=+offered;out.offeredAndSupported+=+(offered&&r.q.supported)}
  if(signal&&r.q.supported){
   const {start_s,end_s}=r.q.r;
   // Source power rises from zero at .45 s, returns to zero at 1.55 s.
   // Ref excludes both ramps; the outside count excludes only the known
   // complete source absence, not all reference-unknown times.
   const outside=Math.max(0,Math.min(end_s,.45)-start_s)+Math.max(0,end_s-Math.max(start_s,1.55));
   out.outside100+=+(outside>=.1);out.outside250+=+(outside>=.25);
   const detected=r.a.frames.filter(p=>p.t>=start_s&&p.t<end_s&&(p.t<.45||p.t>=1.55)&&voiced(p.f)).length;
   out.detectedOutside10+=+(detected>=10);out.totalDetectedOutside+=detected;
  }
  prev=r;
 }
}
function periodicNoise(){
 for(const rate of [44100,48000])for(const kind of noiseKinds)for(const signal of [false,true]){
  const g=freshNoise();
  for(const amp of signal?[.0007,.0014,.0028]:[.0007,.0014,.0028,.0056])
   for(const noise of signal?[.00025,.00075]:[.00025,.00075,.0015])
    for(const signalAmp of signal?[.0018,.0035,.007,.014]:[0])noiseCase(noiseWave(rate,kind,amp,noise,signalAmp),rate,g);
  console.log(JSON.stringify({rate,kind,signal,g:Object.fromEntries(Object.entries(g).map(([k,v])=>[k,{
   cases:v.result.recordings,support:v.result.supported,fullUnknownDetected:v.result.full.unknownDetected,
   fullJoint:v.result.full.joint,fullLarge:v.result.full.large,outside100:v.outside100,outside250:v.outside250,
   detectedOutside10:v.detectedOutside10,totalDetectedOutside:v.totalDetectedOutside,
   refUnsupported:v.result.unknownReferenceSupported,centerOver50:v.result.centerOver50,
   offer:v.offeredAtLower,offerSuccess:v.offeredAndSupported
  }]))}));
 }
}
if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--c4'&&args.length===1)c4(args[0]);else if(mode==='--attenuated-vqs'&&args.length===3)attenuated(args);else if(mode==='--synthetic'&&!args.length)synthetic();else if(mode==='--periodic-noise'&&!args.length)periodicNoise();else throw Error('Expected fixed local C4, --attenuated-vqs fixed dirs, --synthetic or --periodic-noise');
}
module.exports={eligible,transition,sweep,fresh,gates,noiseWave,freshNoise,noiseCase};
