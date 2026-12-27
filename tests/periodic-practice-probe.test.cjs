'use strict';
const assert=require('node:assert/strict'),{measurePeriodicPractice,validatePeriodicTarget,periodicTargetsEqual,report,combine,classifyPeriodicWidth,PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ}=require('./periodic-practice-probe.cjs');
const {measureCycles}=require('./periodic-cycle-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{synthFM}=require('./f0-dynamic-response-probe.cjs');
const target={rate_hz:{min:4,max:6},extent_cent:{min:100,max:200}},plan={measurement:'declared-periodic-plan-v1',target,declared_before_recording:true};
function basis(pairs,start=.1){
 let t=start;const cycles=pairs.map(([rate,width,recovered=0])=>{const a=t;t+=1/rate;return {start_s:a,end_s:t,mid_s:(a+t)/2,rate_hz:rate,extent_cent:width,recovered_frame_count:recovered}});
 return {count:cycles.length,support_fraction:(t-start)/3,cycles};
}
const detail={measurement:'local-extrema-cycle-v1',event_index:0,window:{start_s:0,end_s:3},
 crest_to_crest:basis([[4,100],[6,200],[3.9,150,1],[5,90],[7,250],[5,250]]),
 trough_to_trough:basis([[4,200],[6,100],[5,99],[6.1,152],[3.5,99]],.15)};
const copy=JSON.stringify(detail),r=measurePeriodicPractice(detail,target,plan,{events:[{direction:'lower',start_s:.34,end_s:.36}]});
assert.equal(r.target_origin,'prospective_matched');
assert.deepEqual(r.crest_to_crest.rate_hz,{below:1,within:4,above:1});
assert.deepEqual(r.crest_to_crest.extent_cent,{below:0,within:1,above:1});
assert.deepEqual(r.crest_to_crest.joint,{both_within:0,rate_only:1,extent_only:1,neither_within:0});
assert.equal(r.measurement,'periodic-practice-range-v2');assert.equal(r.crest_to_crest.width_comparison_cycles,2);assert.equal(r.crest_to_crest.width_deferred_fast_cycles,2);assert.equal(r.crest_to_crest.width_deferred_boundary_cycles,2);assert.equal(r.crest_to_crest.recovered_cycle_count,1);assert.equal(r.crest_to_crest.lower_period_overlap_count,2);
assert.deepEqual(r.trough_to_trough.joint,{both_within:0,rate_only:0,extent_only:0,neither_within:0});assert.equal(r.trough_to_trough.width_deferred_boundary_cycles,3);
assert.equal(JSON.stringify(detail),copy);assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
const mixed={...detail,window:{...detail.window,guide_rate_hz:5.5},crest_to_crest:basis([[5.9,150],[6,150],[5,100],[5,60]])};
const caution=measurePeriodicPractice(mixed,target,plan,null);
assert.equal(caution.crest_to_crest.observed_complete_cycles,4);
assert.equal(caution.crest_to_crest.rate_hz.above,0);
assert.equal(caution.crest_to_crest.width_comparison_cycles,2);
assert.equal(caution.crest_to_crest.width_deferred_fast_cycles,1);
assert.equal(caution.crest_to_crest.width_deferred_boundary_cycles,1);assert.equal(caution.crest_to_crest.joint.both_within,1);
const fastGuide=measurePeriodicPractice({...mixed,window:{...mixed.window,guide_rate_hz:6}},target,plan,null);
assert.equal(fastGuide.crest_to_crest.width_comparison_cycles,0);
assert.equal(fastGuide.crest_to_crest.width_deferred_fast_cycles,4);assert.equal(fastGuide.crest_to_crest.width_deferred_boundary_cycles,0);
assert.equal(PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ,6);
for(const [w,expected] of [[89,'below'],[90,'uncertain'],[100,'uncertain'],[112,'within'],[181,'within'],[182,'uncertain'],[223,'above']])assert.equal(classifyPeriodicWidth(w,target.extent_cent),expected);
const rateOnly=measurePeriodicPractice(detail,{rate_hz:{min:4,max:6}},plan,null);
assert.equal(rateOnly.target_origin,'retrospective_or_changed');assert.equal(rateOnly.crest_to_crest.extent_cent,null);assert.equal(rateOnly.crest_to_crest.joint,null);
assert.equal(rateOnly.crest_to_crest.lower_period_overlap_count,null);
assert.ok(periodicTargetsEqual({rate_hz:{min:4,max:6}},rateOnly.target));
const widthOnly=measurePeriodicPractice(detail,{extent_cent:{min:100,max:200}},null,{events:[]});
assert.equal(widthOnly.crest_to_crest.rate_hz,null);assert.equal(widthOnly.crest_to_crest.lower_period_overlap_count,0);
const empty=measurePeriodicPractice({...detail,crest_to_crest:basis([])},target,plan,null);
assert.equal(empty.crest_to_crest.observed_complete_cycles,0);assert.equal(empty.crest_to_crest.joint.both_within,0);
for(const t of [{},{rate_hz:{min:1,max:2}},{rate_hz:{min:6,max:5}},{extent_cent:{min:-1,max:100}},{extent_cent:{min:NaN,max:100}},{extent_cent:{min:100,max:9999}},{rate_hz:{min:'4',max:6}}])assert.throws(()=>validatePeriodicTarget(t));
assert.throws(()=>measurePeriodicPractice(null,target,plan,null));
assert.throws(()=>measurePeriodicPractice({...detail,crest_to_crest:{...detail.crest_to_crest,count:99}},target,plan,null));
assert.throws(()=>measurePeriodicPractice({...detail,crest_to_crest:{...detail.crest_to_crest,cycles:[{...detail.crest_to_crest.cycles[0],rate_hz:100},...detail.crest_to_crest.cycles.slice(1)]}},target,plan,null));
// Independent known sinusoidal F0: broad numerical bounds around actual rate/
// extent; measurements with missing support must not be fabricated.
let known=0;
for(const rate of [2.8,3.5,5.4,8,10.2])for(const width of [30,80,250,400]){
  const frames=Array.from({length:501},(_,i)=>{const t=i/100;return {t,f:220*2**((width/2*Math.sin(2*Math.PI*rate*t+.65))/1200)}});
  const candidate={start_s:.1,end_s:4.9,rate_hz:rate,depth_cent:width},d=measureCycles(frames,candidate);
  const b={rate_hz:{min:rate-.2,max:rate+.2},extent_cent:{min:Math.max(0,width-Math.max(20,width*.25)),max:width+Math.max(20,width*.25)}};
  const q=measurePeriodicPractice(d,b,null,null);
  for(const mode of ['crest_to_crest','trough_to_trough']){
    assert.ok(q[mode].observed_complete_cycles>8);
    if(rate>=6){assert.equal(q[mode].width_comparison_cycles,0);assert.equal(q[mode].width_deferred_fast_cycles,q[mode].observed_complete_cycles);assert.equal(q[mode].joint.both_within,0)}
    else assert.equal(q[mode].joint.both_within,q[mode].observed_complete_cycles);
  }known++;
}
const sr=12000,pcmCases=[];
for(const [base,rate,extent] of [[110,3.5,250],[220,5,80],[440,7.8,50],[220,10,200],[880,6.5,150],[146.8,2.8,300]]){
  const s=synthFM({base,rate,extent,style:'base',duration:4,sr}),a=analyzePCM(s.x,s.sr);
  const d=measureCycles(a.frames,{start_s:.4,end_s:3.6,rate_hz:rate,depth_cent:extent});
  const t={rate_hz:{min:rate-.2,max:rate+.2},extent_cent:{min:extent*.8,max:extent*1.2}};
  const q=measurePeriodicPractice(d,t,null,a.octaveAlternatives);
  for(const mode of ['crest_to_crest','trough_to_trough']){
    assert.equal(q[mode].observed_complete_cycles,d[mode].count);
    assert.ok(q[mode].joint.both_within<=q[mode].width_comparison_cycles);assert.equal(q[mode].width_comparison_cycles+q[mode].width_deferred_fast_cycles+q[mode].width_deferred_boundary_cycles,q[mode].observed_complete_cycles);
    if(rate>=6)assert.equal(q[mode].width_comparison_cycles,0);
  }
  pcmCases.push({base,rate,extent,appDetectedCandidates:a.periodicMotion.length,crest:q.crest_to_crest,trough:q.trough_to_trough});
}
// Nonperiodic and missing signal do not fabricate support.
const blank=measureCycles(Array.from({length:401},(_,i)=>({t:i/100,f:null})),{start_s:.1,end_s:3.9,rate_hz:5,depth_cent:100});
assert.equal(measurePeriodicPractice(blank,target,null,null).crest_to_crest.observed_complete_cycles,0);
const a=analyzePCM(synthFM({base:220,rate:5,extent:120,duration:4,sr}).x,sr);
const self=combine([report(a,a.frames)]);
for(const t of Object.values(self))for(const b of Object.values(t))if(b.matched){assert.equal(b.rate_agreement_pct,100);if(b.width_matched){assert.equal(b.width_agreement_pct,100);assert.equal(b.joint_agreement_pct,100)}}
console.log(JSON.stringify({known,pcmCases:pcmCases.map(p=>({base:p.base,rate:p.rate,extent:p.extent,detected:p.appDetectedCandidates,crest:p.crest.observed_complete_cycles,crestBoth:p.crest.joint.both_within,trough:p.trough.observed_complete_cycles,troughBoth:p.trough.joint.both_within}))}));
console.log('PASS periodic practice: separate axes and joint counts, exact boundaries, plan snapshot, missing cycles, measured F0/PCM and reference comparison');
