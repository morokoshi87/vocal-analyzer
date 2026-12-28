'use strict';
// Original mathematical isolated note. "Onset" here is a programmed
// modulation-envelope landmark, NOT an independently heard technique label.
const {analyzePCM}=require('./reanalyze.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs');
const sr=12000,T=3.6,results=[];
const median=a=>{if(!a.length)return null;const x=[...a].sort((a,b)=>a-b);return (x[(x.length-1)>>1]+x[x.length>>1])/2};
const clip=x=>Math.max(0,Math.min(1,x));
function probe(base,rate,extent,onset,ramp,phaseOffset){
 let phase=.28;
 const x=Float32Array.from({length:T*sr},(_,i)=>{
   const t=i/sr,amplitude=(1-Math.cos(Math.PI*clip((t-onset)/ramp)))/2;
   const cent=extent/2*amplitude*Math.sin(2*Math.PI*(rate*t+phaseOffset));
   phase+=2*Math.PI*base*2**(cent/1200)/sr;
   const env=clip(t/.04)*clip((T-t)/.04);
   return env*(.16*Math.sin(phase)+.07*Math.sin(2*phase+.3)+.03*Math.sin(3*phase+.7));
 });
 const a=analyzePCM(x,sr),events=a.periodicMotion;
 const e=[...events].filter(z=>z.end_s>onset).sort((x,y)=>(y.end_s-y.start_s)-(x.end_s-x.start_s))[0];
 const landmarks=[.1,.5,.9].map(y=>onset+ramp*Math.acos(1-2*y)/Math.PI);
 const out={base,rate,extent,onset,ramp,phaseOffset,n:events.length,early:events.filter(z=>z.end_s<=onset).length,landmarks};
 if(!e)return out;
 const c=measureCycles(a.frames,e),first=Math.min(...[c.crest_to_crest.cycles[0]?.start_s,c.trough_to_trough.cycles[0]?.start_s].filter(Number.isFinite));
 return {...out,start:e.start_s,end:e.end_s,guide_rate:e.rate_hz,first:Number.isFinite(first)?first:null,
  count:c.crest_to_crest.count,coverage:c.crest_to_crest.support_fraction,start_error:e.start_s-onset,
  start_vs_10:e.start_s-landmarks[0],start_vs_50:e.start_s-landmarks[1],start_vs_90:e.start_s-landmarks[2]};
}
for(const base of [110,220,440])for(const rate of [4,6,8])for(const extent of [55,140])for(const onset of [.6,1.8,2.5])for(const ramp of [.12,.5])for(const phaseOffset of [.17,.67])results.push(probe(base,rate,extent,onset,ramp,phaseOffset));
const groups=[];
for(const rate of [4,6,8])for(const extent of [55,140])for(const onset of [.6,1.8,2.5]){
 const a=results.filter(x=>x.rate===rate&&x.extent===extent&&x.onset===onset),b=a.filter(x=>Number.isFinite(x.start));
 groups.push({rate,extent,onset,n:a.length,detected:b.length,early_candidates:a.reduce((n,x)=>n+x.early,0),min_onset_error:b.length?Math.min(...b.map(x=>x.start_error)):null,max_onset_error:b.length?Math.max(...b.map(x=>x.start_error)):null,median_onset_error:median(b.map(x=>x.start_error)),median_vs_50:median(b.map(x=>x.start_vs_50)),median_first:median(b.filter(x=>x.first!==null).map(x=>x.first-x.onset))});
}
const valid=results.filter(x=>Number.isFinite(x.start));
console.log(JSON.stringify({conditions:results.length,detected:valid.length,early_candidates:results.reduce((n,x)=>n+x.early,0),max_early:Math.min(...valid.map(x=>x.start_error)),max_late:Math.max(...valid.map(x=>x.start_error)),max_abs_error_vs_half:Math.max(...valid.map(x=>Math.abs(x.start_vs_50))),groups}));
