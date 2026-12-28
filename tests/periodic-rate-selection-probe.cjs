'use strict';
// Research-only analytic ramp and fixed-rate FM; phase-defined cycle truth
// is independently obtained by inversion, without app F0, extrema or labels.
const {analyzePCM}=require('./reanalyze.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs');
const sr=12000,T=5,bases=[110,220,440],rates=[[3.5,8.5],[8.5,3.5],[5.5,5.5]],profiles=['full','shallow_early','shallow_late','quiet_early','quiet_late','notch'],depths=[90,160];
const median=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);return (s[(s.length-1)>>1]+s[s.length>>1])/2};
const phaseOffset=.173,results=[];
const blend=x=>Math.max(0,Math.min(1,x));
function run(base,r0,r1,profile,depth){
 const k=(r1-r0)/T,phaseAt=t=>phaseOffset+r0*t+.5*k*t*t;
 const inv=y=>{const x=y-phaseOffset;return Math.abs(k)<1e-12?x/r0:2*x/(r0+Math.sqrt(r0*r0+2*k*x))};
 const truth=(s,e,offset)=>{
  const cycles=[];
  for(let n=Math.ceil(phaseAt(s)-offset);n+1+offset<=phaseAt(e)+1e-9;n++){
    const a=inv(n+offset),b=inv(n+1+offset);cycles.push({start_s:a,end_s:b,rate_hz:1/(b-a)});
  }return cycles;
 };
 let phase=.42;
 const pcm=Float32Array.from({length:T*sr},(_,i)=>{
  const t=i/sr,transition=blend((t-2.1)/.8);
  const width=profile==='shallow_early'?depth*(.14+.86*transition):profile==='shallow_late'?depth*(1-.86*transition):depth;
  const gain=profile==='quiet_early'?.02+.98*transition:profile==='quiet_late'?1-.98*transition:profile==='notch'?1-.98*blend((t-1.8)/.15)*blend((3.2-t)/.15):1;
  const cent=width/2*Math.sin(2*Math.PI*phaseAt(t));
  phase+=2*Math.PI*base*2**(cent/1200)/sr;
  return gain*(.16*Math.sin(phase)+.07*Math.sin(2*phase+.3)+.03*Math.sin(3*phase+.7));
 });
 const a=analyzePCM(pcm,sr),event=[...a.periodicMotion].sort((x,y)=>(y.end_s-y.start_s)-(x.end_s-x.start_s))[0];
 const all=truth(0,T,.25),trueMedian=median(all.map(c=>c.rate_hz));
 if(!event)return {base,r0,r1,profile,depth,trueMedian,candidate:false};
 const d=measureCycles(a.frames,event),s=d.crest_to_crest,ref=truth(event.start_s,event.end_s,.25);
 const observations=s.cycles.map(c=>c.rate_hz),estimate=median(observations);
 // One-to-one approximate match with a generous phase offset for variable
 // amplitude. Rates are not inferred from app-selected cycle boundaries.
 const paired=[];let j=-1;
 for(const c of s.cycles){
  let best=-1,diff=Infinity;for(let i=j+1;i<ref.length;i++){
   const r=ref[i],distance=Math.abs(c.start_s-r.start_s)+Math.abs(c.end_s-r.end_s);
   if(distance<diff){best=i;diff=distance}
  }
  if(best>=0&&diff<=.10){j=best;paired.push(Math.abs(c.rate_hz-ref[best].rate_hz))}
 }
 const selectedTrue=median(ref.map(c=>c.rate_hz));
 return {base,r0,r1,profile,depth,trueMedian,candidate:true,selected_start:event.start_s,selected_end:event.end_s,selection_fraction:(event.end_s-event.start_s)/T,count:s.count,support:s.support_fraction,oracle_count:ref.length,estimate,selectedTrue,paired:paired.length,max_pair_error:paired.length?Math.max(...paired):null,
  selected_bias:selectedTrue===null?null:selectedTrue-trueMedian,whole_bias:estimate===null?null:estimate-trueMedian,window_bias:estimate===null||selectedTrue===null?null:estimate-selectedTrue};
}
for(const base of bases)for(const [r0,r1] of rates)for(const profile of profiles)for(const depth of depths)results.push(run(base,r0,r1,profile,depth));
const report=[];
for(const [r0,r1] of rates)for(const profile of profiles){
 const a=results.filter(x=>x.r0===r0&&x.r1===r1&&x.profile===profile),b=a.filter(x=>x.estimate!==null&&x.estimate!==undefined&&x.count>=3&&x.support>=.5);
 const max=k=>b.length?Math.max(...b.map(x=>Math.abs(x[k]))):null;
 report.push({r0,r1,profile,n:a.length,supported:b.length,selection_fraction_median:median(b.map(x=>x.selection_fraction)),selected_bias_median:median(b.map(x=>x.selected_bias)),whole_bias_median:median(b.map(x=>x.whole_bias)),max_whole_bias:max('whole_bias'),max_window_bias:max('window_bias'),max_pair_error:max('max_pair_error'),paired:b.reduce((n,x)=>n+x.paired,0),cycles:b.reduce((n,x)=>n+x.count,0)});
}
const valid=x=>x.count>=3&&x.support>=.5&&Number.isFinite(x.estimate);
const pairs=[];
for(const a of results.filter(x=>x.profile==='full'&&valid(x)))for(const b of results.filter(x=>x.profile!=='full'&&x.r0===a.r0&&x.r1===a.r1&&x.base===a.base&&x.depth===a.depth&&valid(x))){
 pairs.push({r0:a.r0,r1:a.r1,profile:b.profile,delta:b.estimate-a.estimate,selection_delta:b.selectedTrue-a.selectedTrue});
}
console.log(JSON.stringify({conditions:results.length,report,paired_same_rate: pairs.length,more_than_point5:pairs.filter(x=>Math.abs(x.delta)>.5).length,max_same_rate_delta:Math.max(...pairs.map(x=>Math.abs(x.delta))),pairs}));
