'use strict';
// Research-only past-window pitch comparison, not a production F0 detector.
// All alternatives use the same existing microphone buffer (no future
// samples, no declared target, no audio or per-frame output).
const {performance}=require('node:perf_hooks');
const {html,voiced,dist,note,nearest,filesFor,referencesFor,displaySupports,readResampled,liveProbe}=require('./quick-live-probe-input.cjs');
const begin=html.indexOf('function centeredCandidates('),end=html.indexOf('// BEGIN INPUT SUPPORT',begin);
if(begin<0||end<0)throw Error('Missing local candidate block');
const {offlineFrame,harmonicRatio}=new Function(html.slice(begin,end)+';return {offlineFrame,harmonicRatio}')();
const DELAY=.045;
function localCandidate(buffer,rate,sense,delay=DELAY){
 const step=Math.max(1,Math.floor(rate/12000)),sr=rate/step,y=new Float32Array(Math.floor(buffer.length/step));
 for(let i=0;i<y.length;i++){let v=0;for(let j=0;j<step;j++)v+=buffer[i*step+j];y[i]=v/step}
 // The centered probes need <29 ms to either side (harmonic evidence 25 ms).
 // Fixed 45 ms lookback leaves margin and uses only this actual buffer.
 const center=y.length-Math.round(sr*delay)-1;
 return {p:offlineFrame(y,sr,center,sense),lookback:(buffer.length-center*step)/rate};
}
function alternatives(r,p,fresh,recent,level,sense){
 const live=voiced(r?.f)?r.f:null,base=displaySupports(r)?live:null;
 const local=voiced(p?.f)&&p.q>=.76?p.f:null,strong=displaySupports(p)?local:null;
 const conflict=base&&strong&&dist(base,strong)>=600;
 const supportedHarmonic=live&&strong&&p.harmonicEvidenceHz&&harmonicRatio(live,strong)&&dist(live,strong)>=600;
 const f30=displaySupports(fresh)?fresh.f:null,ok30=live&&f30&&fresh.harmonicEvidenceHz&&harmonicRatio(live,f30)&&dist(live,f30)>=600;
 const both=supportedHarmonic&&ok30&&dist(strong,f30)<=50;
 const stable=recent.length===3&&recent.every(f=>voiced(f)&&dist(f,live)<=100);

 return {
  liveAll:live,live95:base,local76:local,local95:strong,
  dualHold:conflict?null:base,
  rescueLower:base??(supportedHarmonic?strong:null),
  replaceLower:supportedHarmonic?strong:base,
  rescue30:base??(ok30?f30:null),
  rescueBoth:base??(both?f30:null),
  rescueBothStable:base??(both&&stable?f30:null),
  rescueBothFresh:base??(both&&stable&&level>=sense?f30:null)
 };
}
const methods=['liveAll','live95','local76','local95','dualHold','rescueLower','replaceLower','rescue30','rescueBoth','rescueBothStable','rescueBothFresh'];
function stat(){return {strictJoint:0,strictLarge:0,strictNoteMatch:0,onlyMethod:0,onlyRef:0,strictBoth:0,repairedLarge:0,newLarge:0,heldBaseLarge:0,heldBaseNoteMatch:0,newSupported:0,newSupportedLarge:0,errors:[]}}
const groups=new Map();
function group(name,rate,sense){
 const key=[name,rate,sense].join('/');
 if(!groups.has(key))groups.set(key,{key,files:0,frames:0,runtimeLive:[],runtimeLocal:[],atEnd:Object.fromEntries(methods.map(k=>[k,stat()])),atCenter:Object.fromEntries(methods.map(k=>[k,stat()]))});
 return groups.get(key);
}
function record(stats,alts,q60,q90){
 if(q60===null||q90===null)return;
 const strict=voiced(q60)&&voiced(q90)&&dist(q60,q90)<=50,base=alts.live95,baseErr=voiced(base)&&strict?dist(base,q60):null;
 for(const k of methods){
  const p=alts[k],z=stats[k];
  if(!voiced(p)){if(strict){z.onlyRef++;if(baseErr!==null){if(baseErr>=600)z.heldBaseLarge++;if(note(base)===note(q60))z.heldBaseNoteMatch++;}}continue}
  if(!strict){if(!voiced(q60)&&!voiced(q90))z.onlyMethod++;continue}
  const e=dist(p,q60);z.strictJoint++;z.errors.push(e);
  if(e>=600)z.strictLarge++;if(note(p)===note(q60))z.strictNoteMatch++;
  if(baseErr!==null){z.strictBoth++;if(baseErr>=600&&e<600)z.repairedLarge++;if(baseErr<600&&e>=600)z.newLarge++}
  else{z.newSupported++;if(e>=600)z.newSupportedLarge++}
 }
}
function run(x,rate,sense,name,ref60,ref90){
 const a=group(name,rate,sense);a.files++;
 const live=liveProbe(sense),N=8192,hop=Math.round(rate*.02);
 let recent=[];
 for(let end=N;end<=x.length;end+=hop){
  const t=end/rate,buffer=x.subarray(end-N,end);
  let now=performance.now();const r=live.run(buffer,t,rate),liveMs=performance.now()-now;
  recent.push(r?.f??null);if(recent.length>3)recent.shift();
  if(t<.4||t>x.length/rate-.2)continue;
  now=performance.now();const {p,lookback}=localCandidate(buffer,rate,sense),fresh=localCandidate(buffer,rate,sense,.030).p,localMs=performance.now()-now;
  const n=Math.round(rate*.010);let e=0,m=0;for(let i=buffer.length-n;i<buffer.length;i++){const v=buffer[i];e+=v*v;m+=v}
  const level=Math.sqrt(Math.max(0,e/n-(m/n)**2));
  a.frames++;a.runtimeLive.push(liveMs);a.runtimeLocal.push(localMs);
  const alt=alternatives(r,p,fresh,recent,level,sense);
  record(a.atEnd,alt,nearest(ref60,t),nearest(ref90,t));
  record(a.atCenter,alt,nearest(ref60,t-lookback),nearest(ref90,t-lookback));
 }
}
function quantiles(xs){
 if(!xs.length)return {mean:null,p95:null,max:null};
 xs.sort((a,b)=>a-b);
 return {mean:xs.reduce((a,b)=>a+b,0)/xs.length,p95:xs[Math.ceil(xs.length*.95)-1],max:xs.at(-1)};
}
function main(args){
 groups.clear();
if(args.length===1&&args[0]==='--synthetic'){
 // Fixed non-song isolated tones, known analytic fundamental, including
 // strong second harmonics and independent single-tone FM and noise.
 for(const rate of [44100,48000])for(const sense of [.005,.0025]){
  for(const base of [82.4069,110,130.8128,220,440])for(const extent of [0,100])for(const shape of ['balanced','weakFundamental','noise']){
   const exact=t=>base*2**((extent/2*Math.sin(2*Math.PI*5.5*t+.4))/1200);
   let ph=.3,seed=41783;const x=Float32Array.from({length:rate*2},(_,i)=>{
    ph+=2*Math.PI*exact(i/rate)/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const n=seed/2**32*2-1;
    return shape==='weakFundamental'?.025*Math.sin(ph)+.18*Math.sin(2*ph+.3)+.04*Math.sin(3*ph+.2):
      shape==='noise'?.10*Math.sin(ph)+.06*Math.sin(2*ph)+.018*n:.10*Math.sin(ph)+.08*Math.sin(2*ph)+.025*Math.sin(3*ph);
   });
   const ref=Array.from({length:201},(_,i)=>[i*.01,exact(i*.01)]);
   run(x,rate,sense,'synthetic-'+shape+'-'+extent,ref,ref);
  }
  // Adversarial basic-note controls: genuinely changed F0, silent gaps,
  // naturalized crossfades of harmonic envelopes and a true high tone.
  // A lower candidate from the previous note must not be a new cue
  // merely because the old window contains strong harmonic structure.
  for(const base of [82.4069,110,130.8128,220,330])for(const kind of ['up8','down8','up5','gapUp8','changeEnvelope','trueHigh'])for(const shape of ['balanced','weakFundamental']){
   const exact=t=>{
    if(kind==='gapUp8'&&t>=.95&&t<1.05)return 0;
    if(kind==='trueHigh')return 2*base;
    if(kind==='up8'||kind==='gapUp8')return t<(kind==='gapUp8'?1.05:1)?base:2*base;
    if(kind==='down8')return t<1?2*base:base;
    if(kind==='up5')return t<1?base:base*1.5;
    return base;
   };
   let ph=.3;const x=Float32Array.from({length:rate*2},(_,i)=>{
    const t=i/rate,f=exact(t);if(!f)return 0;ph+=2*Math.PI*f/rate;
    if(kind==='trueHigh')return .18*Math.sin(ph)+.025*Math.sin(2*ph);
    const w=kind==='changeEnvelope'?Math.max(0,Math.min(1,(t-.92)/.08)):shape==='weakFundamental'?1:0;
    return (.10-.075*w)*Math.sin(ph)+(.08+.10*w)*Math.sin(2*ph+.3)+(.025+.015*w)*Math.sin(3*ph+.2);
   });
   const ref=Array.from({length:201},(_,i)=>[i*.01,exact(i*.01)]);
   run(x,rate,sense,'synthetic-'+kind+'-'+shape,ref,ref);
  }
 }
}else{
 const files=filesFor(args),refs=referencesFor(files);
 for(let i=0;i<files.length;i++)for(const rate of [44100,48000]){
  const x=readResampled(files[i].file,rate);
  for(const sense of [.005,.0025])run(x,rate,sense,files[i].group,refs[i*2],refs[i*2+1]);
 }
}
for(const g of groups.values()){
 for(const table of [g.atEnd,g.atCenter])for(const z of Object.values(table)){z.error=quantiles(z.errors);delete z.errors}
 g.runtimeLive=quantiles(g.runtimeLive);g.runtimeLocal=quantiles(g.runtimeLocal);
 console.log(JSON.stringify(g));
}
}
if(require.main===module)main(process.argv.slice(2));
module.exports={localCandidate,alternatives,DELAY};
