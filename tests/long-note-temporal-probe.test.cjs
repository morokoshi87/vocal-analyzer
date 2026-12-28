'use strict';
// Research-only: time ordering of known isolated note trajectories.
// A pitch distribution is not a time-domain description or a quality score.
const assert=require('node:assert/strict');
const {measureTargetPractice}=require('./target-practice-probe.cjs');
const HOP=.01,BASE=220;
const asFrames=cents=>cents.map((c,i)=>({t:(i+.5)*HOP,f:c===null?null:BASE*2**(c/1200)}));
function quantile(values,p){
 if(!values.length)return null;
 const a=[...values].sort((x,y)=>x-y),i=(a.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
 return a[lo]+(a[hi]-a[lo])*(i-lo);
}
// Compare pitch estimates separated by a fixed lag only if every frame in
// between has supported frequency, no inferred recovery, no excluded context,
// and contiguous nominal timing. No interpolation or bridge across gaps.
function laggedChanges(frames,hop,lagSteps,excluded=[]){
 if(!Array.isArray(frames)||frames.length<1||!Number.isFinite(hop)||hop<=0||hop>.05||!Number.isInteger(lagSteps)||lagSteps<1||lagSteps>100||!Array.isArray(excluded))throw Error('Invalid settings');
 for(const w of excluded)if(!Number.isFinite(w.start_s)||!Number.isFinite(w.end_s)||w.end_s<=w.start_s)throw Error('Invalid exclusion');
 let last=-Infinity;const runs=[],changes=[];
 for(const p of frames){
  if(!p||!Number.isFinite(p.t)||p.t<=last||p.t<0||(p.f!==null&&(!Number.isFinite(p.f)||p.f<0)))throw Error('Invalid frames');
  let r=runs.at(-1);
  const supported=p.f>0&&!Number.isFinite(p.gapRecoveryHz)&&!excluded.some(w=>p.t>=w.start_s&&p.t<w.end_s);
  if(!supported){if(r?.length)runs.push([]);last=p.t;continue}
  if(!r||!r.length||Math.abs(p.t-last-hop)>hop*.15){r=[];runs.push(r)}
  r.push(1200*Math.log2(p.f/BASE));last=p.t;
  if(r.length>lagSteps)changes.push(Math.abs(r.at(-1)-r[r.length-1-lagSteps]));
 }
 const nominal=Math.max(0,frames.length-lagSteps,Math.round((frames.at(-1).t-frames[0].t)/hop)+1-lagSteps);
 const fraction=nominal?changes.length/nominal:0,ok=changes.length>=10&&fraction>=.8;
 return {lag_ms:lagSteps*hop*1000,supported_pairs:changes.length,nominal_pairs:nominal,support_fraction:fraction,
  status:ok?'observed':'insufficient',median_abs_change_cent:ok?quantile(changes,.5):null,p90_abs_change_cent:ok?quantile(changes,.9):null,mean_abs_change_cent:ok?changes.reduce((a,b)=>a+b,0)/changes.length:null};
}
const n=400,task={target_hz:BASE,start_s:0,end_s:4,hop_s:HOP,intent:'steady'};
const patterns={
 block:Array.from({length:n},(_,i)=>i<n/2?-30:30),
 rapid_alternation:Array.from({length:n},(_,i)=>i%2?-30:30),
 square_5hz:Array.from({length:n},(_,i)=>i%20<10?-30:30),
 square_10hz:Array.from({length:n},(_,i)=>i%10<5?-30:30),
 flat_offset:Array(n).fill(30)
};
const report={};
for(const [name,cent] of Object.entries(patterns)){
 const f=asFrames(cent),w=measureTargetPractice(f,task).whole;
 report[name]={center:w.signed_median_cent,mean_error:w.mean_abs_cent,width90:w.spread90_cent,lag:[1,5,10].map(k=>laggedChanges(f,HOP,k))};
 assert.ok(Math.abs(w.mean_abs_cent-30)<1e-7);
 if(name!=='flat_offset'){assert.ok(Math.abs(w.signed_median_cent)<1e-7);assert.ok(Math.abs(w.spread90_cent-60)<1e-7)}
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,JSON.stringify({a,b}));
near(report.rapid_alternation.lag[0].median_abs_change_cent,60);
near(report.rapid_alternation.lag[2].median_abs_change_cent,0);
near(report.square_5hz.lag[0].median_abs_change_cent,0);
near(report.square_5hz.lag[2].median_abs_change_cent,60);
near(report.square_10hz.lag[2].median_abs_change_cent,0);
near(report.square_10hz.lag[1].median_abs_change_cent,60);
for(const q of report.flat_offset.lag)near(q.mean_abs_change_cent,0);
// Silence, inferred recovery, explicit alternative context, and missing
// timestamp each invalidate *all* pairs crossing that portion.
const orig=asFrames(patterns.square_5hz);
const f=orig.map((p,i)=>i===100?{...p,f:null}:i===200?{...p,gapRecoveryHz:220}:p).filter((p,i)=>i!==300);
const masked=laggedChanges(f,HOP,10,[{start_s:.495,end_s:.505}]);
assert.equal(masked.nominal_pairs,390);assert.equal(masked.supported_pairs,346);
const insufficient=laggedChanges(orig.map((p,i)=>i%2?p:{...p,f:null}),HOP,10);
assert.equal(insufficient.status,'insufficient');assert.equal(insufficient.median_abs_change_cent,null);
assert.throws(()=>laggedChanges([{t:0,f:220},{t:0,f:220}],HOP,1));
const shifted=asFrames(patterns.square_5hz.map(v=>v+100));
for(const k of [1,5,10])near(laggedChanges(shifted,HOP,k).mean_abs_change_cent,laggedChanges(orig,HOP,k).mean_abs_change_cent);
console.log('PASS long-note temporal probe: identical amplitude distributions, different time order; multiple lags and excluded support, no quality or technique classification');
console.log(JSON.stringify(report));
