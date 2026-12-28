'use strict';
// Research only. Known synthetic isolated tone gaps, not singing technique.
// Compare support loss at frame centers with a known PCM gate; frame
// spacing is not an acoustic onset/offset or physiological reference.
const {analyzePCM}=require('./reanalyze.cjs');
const assert=require('node:assert/strict'),sr=12000;
function signal(f,ms,phase,quiet=0,noise=0,seed=1){
 const start=.6-ms/2000,end=.6+ms/2000;
 const x=Float32Array.from({length:Math.round(1.2*sr)},(_,i)=>{
  const t=i/sr;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const gain=t>=start&&t<end?quiet:.12;
  return gain*Math.sin(2*Math.PI*f*t+phase)+noise*(2*seed/2**32-1);
 });
 return {x,start,end};
}
function summarizeGap(a,start,end){
 const h=a.hopSamples/a.sampleRate,inside=a.frames.filter(p=>p.t>=start-1e-8&&p.t<end-1e-8);
 const runs=[];let current=null;
 for(const p of a.frames){
  if(!p.f){if(!current)current={s:p.t-h/2,e:p.t+h/2,n:1};else{current.e=p.t+h/2;current.n++}}
  else if(current){runs.push(current);current=null}
 }
 if(current)runs.push(current);
 const overlapping=runs.filter(r=>Math.min(end,r.e)-Math.max(start,r.s)>1e-8).sort((a,b)=>b.n-a.n);
 const best=overlapping[0]??null;
 return {frames:inside.length,missing:inside.filter(p=>!p.f).length,run_ms:best?best.n*h*1000:0,visible:!!best,reportedLongRun:a.inputSupport.missing_runs.some(r=>Math.min(end,r.end_s)-Math.max(start,r.start_s)>1e-8)};
}
const rows=[];
for(const f of [55,110,220,440])for(const ms of [10,20,40,80,160])for(const phase of [0,Math.PI/3])for(const gate of [.005,.0025]){
 const v=signal(f,ms,phase);const a=analyzePCM(v.x,sr,gate);
 rows.push({f,ms,gate,...summarizeGap(a,v.start,v.end)});
}
const controls=[];
for(const f of [55,110,220,440])for(const quiet of [0,.002,.005,.02,.12])for(const gate of [.005,.0025]){
 const v=signal(f,120,0,quiet);controls.push({f,quiet,gate,...summarizeGap(analyzePCM(v.x,sr,gate),v.start,v.end)});
}
const ranges=[10,20,40,80,160].map(ms=>{const r=rows.filter(q=>q.ms===ms);return {ms,n:r.length,visible:r.filter(q=>q.visible).length,long:r.filter(q=>q.reportedLongRun).length,min:Math.min(...r.map(q=>q.run_ms)),max:Math.max(...r.map(q=>q.run_ms)),mae:r.reduce((n,q)=>n+Math.abs(q.run_ms-ms),0)/r.length}});
const neg=[0,.002,.005,.02,.12].map(quiet=>{const r=controls.filter(q=>q.quiet===quiet);return {quiet,n:r.length,visible:r.filter(q=>q.visible).length,long:r.filter(q=>q.reportedLongRun).length,min:Math.min(...r.map(q=>q.run_ms)),max:Math.max(...r.map(q=>q.run_ms))}});
assert.equal(rows.length,80);assert.equal(controls.length,40);
assert.ok(ranges.at(-1).visible===16);assert.equal(neg.at(-1).visible,0);assert.ok(neg[1].visible>0);
console.log(JSON.stringify({ranges,neg},null,2));
