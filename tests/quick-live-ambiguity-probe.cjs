'use strict';
// Local-only diagnostic: inspect the existing live detector's accepted
// frequency, its two causal window estimates and separately estimated F0.
// No waveform, per-frame sequence, target-conditioned gating or quality
// judgement is written. This is a comparison of estimators, not truth.
const {analyzePCM}=require('./reanalyze.cjs');
const {voiced,dist,note,nearest,filesFor,referencesFor,displaySupports,readResampled,liveProbe}=require('./quick-live-probe-input.cjs');
const files=filesFor(process.argv.slice(2)),refs=referencesFor(files);
const gates={
 none:()=>false,q90:r=>r.q<.90,q95:r=>!displaySupports(r),q98:r=>r.q<.98,
 split35:(r,d)=>d!==null&&d>=35,split100:(r,d)=>d!==null&&d>=100,split600:(r,d)=>d!==null&&d>=600,
 requireBoth:(r,d)=>d===null,split600OrQ95:(r,d)=>r.q<.95||d!==null&&d>=600,
 recentJump:(r,d,previous)=>previous!==null&&dist(r.f,previous)>=600
};
const counts=new Map();
function group(subset,rate,sensitivity){
 const key=[subset,rate,sensitivity].join('/');
 if(!counts.has(key))counts.set(key,{key,files:0,frames:0,live:0,joint60:0,only60:0,onlyLive:0,large60:0,largeFiles:0,largeRunMax:0,largeRunCount:0,largeFast:0,largeSlow:0,largeRef90Agree:0,largeRef90Absent:0,largeOfflineAgrees60:0,largeOfflineAgreesLive:0,largeShift20:0,largeShift40:0,strictJoint:0,strictLarge:0,strictNoteMatch:0,gates:Object.fromEntries(Object.keys(gates).map(k=>[k,{held:0,strictHeld:0,strictLargeHeld:0,strictOtherHeld:0,strictNoteMatchHeld:0,large60Held:0}]))});
 return counts.get(key);
}
for(let fi=0;fi<files.length;fi++){
 const {file,group:kind}=files[fi],ref60=refs[fi*2],ref90=refs[fi*2+1];
 for(const rate of [44100,48000]){
  const x=readResampled(file,rate);
  for(const sense of [.005,.0025]){
   const off=analyzePCM(x,rate,sense).frames.map(p=>[p.t,p.f||0]);
   const a=group(kind,rate,sense);a.files++;
   const live=liveProbe(sense,true),N=8192,hop=Math.round(rate*.02);
   let previous=null,largeRun=0,largeFile=false;
   for(let end=N;end<=x.length;end+=hop){
    const t=end/rate,r=live.run(x.subarray(end-N,end),t,rate),prev=previous;previous=r?.f??null;
    if(t<.4||t>x.length/rate-.2)continue;
    const q=nearest(ref60,t),q90=nearest(ref90,t),of=nearest(off,t);
    if(q===null)continue;
    a.frames++;if(r)a.live++;
    const large=!!r&&voiced(q)&&dist(r.f,q)>=600;
    if(r&&voiced(q))a.joint60++;else if(r)a.onlyLive++;else if(voiced(q))a.only60++;
    if(large){
     a.large60++;largeFile=true;if(largeRun===0)a.largeRunCount++;largeRun++;a.largeRunMax=Math.max(a.largeRunMax,largeRun);
     if(r.mode==='12ms')a.largeFast++;else if(r.mode==='30ms')a.largeSlow++;
     if(voiced(q90)&&dist(q,q90)<=50)a.largeRef90Agree++;if(!voiced(q90))a.largeRef90Absent++;
     if(voiced(of)&&dist(q,of)<=50)a.largeOfflineAgrees60++;if(voiced(of)&&dist(r.f,of)<=50)a.largeOfflineAgreesLive++;
     for(const [dt,k] of [[.02,'largeShift20'],[.04,'largeShift40']]){const p=nearest(ref60,t-dt);if(voiced(p)&&dist(r.f,p)>=600)a[k]++}
    }else largeRun=0;
    if(!r)continue;
    const strict=voiced(q)&&voiced(q90)&&dist(q,q90)<=50;
    const same=strict&&note(r.f)===note(q);
    if(strict){a.strictJoint++;if(large)a.strictLarge++;if(same)a.strictNoteMatch++}
    const split=r.fast&&r.slow?dist(r.fast.f,r.slow.f):null;
    for(const [k,gate] of Object.entries(gates))if(gate(r,split,prev)){
     const g=a.gates[k];g.held++;if(large)g.large60Held++;
     if(strict){g.strictHeld++;if(large)g.strictLargeHeld++;else g.strictOtherHeld++;if(same)g.strictNoteMatchHeld++}
    }
   }
   if(largeFile)a.largeFiles++;
  }
 }
}
for(const a of counts.values())console.log(JSON.stringify(a));
