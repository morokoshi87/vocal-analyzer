const assert=require('node:assert/strict');
const {measureTargetPractice:measure,parseNote}=require('./target-practice-probe.cjs');
const task={target_hz:440,start_s:0,end_s:2,hop_s:.01};
const data=(fn)=>Array.from({length:201},(_,i)=>{const t=i/100,c=fn(t);return {t,f:c===null?null:440*2**(c/1200)}});
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
near(parseNote('A4'),440);near(parseNote('A3'),220);near(parseNote('Db4'),parseNote('C#4'));
assert.throws(()=>parseNote('A'));assert.throws(()=>parseNote('A9'));
for(const c of [-1200,-200,-25,0,25,100,1200]){
  const r=measure(data(()=>c),task);
  near(r.whole.signed_median_cent,c);near(r.whole.mean_abs_cent,Math.abs(c));near(r.whole.spread90_cent,0);
  near(r.whole.coverage_pct,100);near(r.early_to_middle_cent,0);near(r.middle_to_late_cent,0);
}
let r=measure(data(t=>t<.5?-200:0),{...task,intent:'scoop'});
near(r.early.signed_median_cent,-200);near(r.middle.signed_median_cent,0);near(r.early_to_middle_cent,200);
r=measure(data(t=>t>=1.5?-300:0),{...task,intent:'fall'});near(r.middle_to_late_cent,-300);
r=measure(data(t=>60*Math.sin(2*Math.PI*6*t)),{...task,intent:'vibrato'});
near(r.middle.signed_median_cent,0,2);near(r.middle.spread90_cent,120,5);assert.ok(r.middle.mean_abs_cent>30);
r=measure(data(t=>t<.5?null:0),task);assert.equal(r.early.status,'insufficient');assert.equal(r.early_to_middle_cent,null);near(r.whole.coverage_pct,75.25,1);
r=measure(data(()=>null),task);assert.equal(r.whole.signed_median_cent,null);near(r.whole.coverage_pct,0);
r=measure(data(()=>0).filter(p=>p.t<.2||p.t>1.8),task);assert.equal(r.whole.status,'insufficient');assert.ok(r.whole.uncovered_pct>75);
r=measure(data(()=>0).map(p=>({...p,gapRecoveryHz:p.t<1?440:undefined})),task);near(r.whole.recovered_s,.995,.01);
assert.throws(()=>measure(data(()=>0),{...task,target_hz:0}));
assert.throws(()=>measure(data(()=>0),{...task,end_s:0}));
assert.throws(()=>measure([{t:0,f:440},{t:0,f:440}],task));
assert.throws(()=>measure([{t:0,f:NaN}],task));
// Intent changes interpretation, not measurements; cannot infer intent by shape.
const same=data(t=>t<.5?-200:0);
assert.deepEqual(measure(same,{...task,intent:'direct'}).whole,measure(same,{...task,intent:'scoop'}).whole);
console.log('target practice: known tone, phased movement, missingness, octave and input checks passed');
r=measure(data(t=>t<1?0:1200),task);
assert.equal(r.whole.wide_or_discontinuous,true);assert.ok(r.whole.large_jump_count>0);
r=measure(data(t=>t<.04?1200:10),task);
near(r.whole.median_abs_cent,10);near(r.whole.median_deviation_cent,0);
assert.equal(r.whole.wide_or_discontinuous,true);
