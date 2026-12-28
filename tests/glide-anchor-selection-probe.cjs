'use strict';
// Original isolated mathematical pitch movement. Same duration shifted
// windows and alternate anchor definitions do not represent different singing.
const {analyzePCM}=require('./reanalyze.cjs');
const {measureGlideObservation:observe,measureGlidePracticeRange:practice,measureGlideGoals:goals}=require('./glide-observation-core.cjs');
const sr=12000,T=2.5,meta={sampleRate:sr,hopSamples:120,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]},periodicMotion:[]};
const clip=x=>Math.max(0,Math.min(1,x)),smooth=x=>(1-Math.cos(Math.PI*clip(x)))/2;
const windows=[{start_s:.2,end_s:1.75},{start_s:.425,end_s:1.975},{start_s:.65,end_s:2.2}];
const profiles={flat:[0,0],pre:[-25,0],post:[0,25],both:[-45,45],opposite:[45,-45]};
const records=[];
for(const base of [110,220,440])for(const sign of [-1,1])for(const duration of [.25,.5])for(const [profile,[pre,post]] of Object.entries(profiles)){
 const from=sign*300,start=.85,end=start+duration;
 const physicalTime=1000*duration*(Math.acos(-.8)-Math.acos(.8))/Math.PI;
 const pitch=t=>base*2**(sign*(300*smooth((t-start)/duration)+pre*(1-smooth(t/start))+post*smooth((t-end)/(T-end)))/1200);
 const frames=Array.from({length:251},(_,i)=>({t:i/100,f:pitch(i/100)}));
 let phase=.27;const pcm=Float32Array.from({length:T*sr},(_,i)=>{phase+=2*Math.PI*pitch(i/sr)/sr;return .16*Math.sin(phase)+.06*Math.sin(2*phase+.2)+.03*Math.sin(3*phase+.5)});
 const goal={change_cent:{min:from-30,max:from+30},duration_ms:{min:physicalTime-20,max:physicalTime+20},edge_hold_s:.1,edge_tolerance_cent:25};
 const note={from_hz:base,to_hz:base*2**(from/1200),tolerance_cent:50,min_hold_s:.1,hop_s:.01};
 for(const [input,a] of [['analytic',{...meta,frames}],['pcm',analyzePCM(pcm,sr)]]){
  const measures=windows.map(window=>{
   const c={...window,kind:'selected_window',anchor_kind:'observed_endpoints'};
   const o=observe(a.frames,c,a.octaveAlternatives,a.periodicMotion),g=goals(a.frames,c,note,a),p=practice(a.frames,c,goal,a,g);
   return {raw:o.status==='measured'?{width:o.change_cent,time:1000*o.duration_10_90_s}:null,
    held:p.status!=='measured',range:p.status==='measured'?{width:p.change_cent,time:p.duration_ms,widthOutcome:p.change_comparison.status,timeOutcome:p.time_comparison.status}:null,
    target:g.target_timing_status==='measured'?{time:1000*g.target_timing.duration_10_90_s}:null};
  });
  records.push({input,profile,duration,base,sign,physicalTime,measures});
 }
}
const report=[];
for(const input of ['analytic','pcm'])for(const profile of Object.keys(profiles)){
 const r=records.filter(x=>x.input===input&&x.profile===profile),m=r.flatMap(x=>x.measures);
 const pairDelta={raw:[],range:[],target:[]};
 for(const x of r)for(let i=0;i<x.measures.length;i++)for(let j=i+1;j<x.measures.length;j++)for(const k of Object.keys(pairDelta)){
  const a=x.measures[i][k],b=x.measures[j][k];if(!a||!b)continue;
  pairDelta[k].push({width:a.width===undefined?null:Math.abs(a.width-b.width),time:Math.abs(a.time-b.time),changedOutcome:k==='range'&&(a.widthOutcome!==b.widthOutcome||a.timeOutcome!==b.timeOutcome)});
 }
 const cross=m.filter(x=>x.raw&&x.range&&x.target);
 const maximum=a=>a.length?Math.max(...a):null;
 const byBasis=Object.fromEntries(Object.entries(pairDelta).map(([k,v])=>[k,{pairs:v.length,maxWidth:maximum(v.filter(x=>x.width!==null).map(x=>x.width)),maxTime:maximum(v.map(x=>x.time)),changedOutcomes:v.filter(x=>x.changedOutcome).length}]));
 report.push({input,profile,conditions:r.length,windows:m.length,raw_supported:m.filter(x=>x.raw).length,range_supported:m.filter(x=>x.range).length,target_supported:m.filter(x=>x.target).length,byBasis,allThree:cross.length,maxRawVsTargetTime:maximum(cross.map(x=>Math.abs(x.raw.time-x.target.time))),maxRangeVsTargetTime:maximum(cross.map(x=>Math.abs(x.range.time-x.target.time)))});
}
console.log(JSON.stringify({signals:records.length,windows:records.length*windows.length,report}));
