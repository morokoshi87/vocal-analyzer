'use strict';
// Research only: apply the guarded lower-period candidate AFTER tracking,
// spectral refinement and gap recovery, BEFORE all derived measurements.
// No target, task, reference or future user input. Never fills missing F0.
const {html}=require('./quick-live-probe-input.cjs');
const start=html.indexOf('// BEGIN OCTAVE ALTERNATIVES'),end=html.indexOf('// END OCTAVE ALTERNATIVES',start);
if(start<0||end<=start)throw Error('Octave evidence boundary missing');
const {octaveLocalEvidence,octaveSupported}=new Function(html.slice(start,end)+';return {octaveLocalEvidence,octaveSupported}')();
const voiced=f=>Number.isFinite(f)&&f>0;
const dist=(a,b)=>Math.abs(1200*Math.log2(a/b));
const near=(a,b,tol=50)=>voiced(a)&&voiced(b)&&dist(a,b)<=tol;
function chooseLowerCandidate(frame,x,sr,evidence=octaveLocalEvidence){
 if(!voiced(frame?.f)||!Number.isFinite(frame.q)||frame.gapRecoveryHz||frame.f/2<40||frame.f/2>1100)return null;
 const available=(frame.candidates||[]).filter(c=>c.q>=.95&&c.q>=frame.q-.04&&near(2*c.f,frame.f));
 if(!available.length)return null; // do not compute expensive waveform evidence otherwise
 const w=evidence(x,sr,frame.t,frame.f/2);
 if(!octaveSupported(w))return null;
 return available.filter(c=>near(c.f,w.lower_hz)).sort((a,b)=>b.q-a.q||dist(a.f,w.lower_hz)-dist(b.f,w.lower_hz))[0]??null;
}
function continuousLowerBlocks(frames,options){
 if(frames.length!==options.length)throw Error('Misaligned candidates');
 const supported=options.map(()=>null);
 for(let i=0;i<options.length;){
  if(!options[i]){i++;continue}
  let j=i+1;
  while(j<options.length&&options[j]&&frames[j].t-frames[j-1].t<=.015&&near(options[j].f,options[j-1].f,35))j++;
  if(j-i>=5)for(let k=i;k<j;k++)supported[k]=options[k];
  i=j;
 }
 const out=supported.slice();
 for(let i=0;i<supported.length;){
  if(!supported[i]){i++;continue}
  let j=i+1;
  while(j<supported.length&&supported[j]&&frames[j].t-frames[j-1].t<=.015)j++;
  let reject=false;
  for(let k=Math.max(1,i);k<=Math.min(j,frames.length-1);k++){
   const a=frames[k-1],b=frames[k];
   if(b.t-a.t>.015||!voiced(a.f)||!voiced(b.f))continue;
   const af=k-1>=i&&k-1<j?supported[k-1].f:a.f,bf=k>=i&&k<j?supported[k].f:b.f;
   if(dist(a.f,b.f)<600&&dist(af,bf)>=600){reject=true;break}
  }
  if(reject)for(let k=i;k<j;k++)out[k]=null;
  i=j;
 }
 return out;
}
function applyOctaveContinuityCandidate(x,sr,frames){
 const chosen=continuousLowerBlocks(frames,frames.map(p=>chooseLowerCandidate(p,x,sr)));
 let count=0;
 for(let i=0;i<frames.length;i++){
  const p=frames[i],c=chosen[i];if(!c)continue;
  p.preOctaveCorrectionHz=p.f;p.preOctaveCorrectionQ=p.q;p.preOctaveCorrectionWindowMs=p.windowMs;
  p.f=c.f;p.q=c.q;p.windowMs=c.ms;p.octaveCorrectionHz=c.f;
  count++;
 }
 return count;
}
module.exports={chooseLowerCandidate,continuousLowerBlocks,applyOctaveContinuityCandidate};
