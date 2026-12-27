'use strict';
const assert=require('node:assert/strict');
const {exactCycles,denseCycles,candidate,paths,evaluate,summarize,LABELS,BASIS}=require('./periodic-width-alternatives.cjs');
const {analyzePCM}=require('./reanalyze.cjs'),{synthFM}=require('./f0-dynamic-response-probe.cjs');
const event={start_s:.2,end_s:2.8,rate_hz:8,depth_cent:150};
const phase=.73;
const exact=t=>220*2**(75*Math.sin(2*Math.PI*8*t+phase)/1200);
const analytic=exactCycles(event,8,150,phase),dense=denseCycles(exact,event);
for(const b of BASIS){
  assert.equal(dense[b].cycles.length,analytic[b].cycles.length);
  for(const [i,p] of dense[b].cycles.entries()){
    const q=analytic[b].cycles[i];
    assert.ok(Math.abs(p.mid_s-q.mid_s)<1e-5);
    assert.ok(Math.abs(p.extent_cent-150)<.001);
    assert.ok(Math.abs(p.rate_hz-8)<.001);
  }
}
const sig=synthFM({base:220,rate:8,extent:150,phaseOffset:phase,seed:401});
const a=analyzePCM(sig.x,sig.sr),snapshot=JSON.stringify(a);
assert.ok(candidate(a,1.5));
const p=paths(a,sig.x,sig.sr);assert.equal(JSON.stringify(a),snapshot);
for(const k of LABELS)for(const [i,f] of p[k].entries()){
  assert.equal(f.t,a.frames[i].t);assert.equal(Boolean(f.f),Boolean(a.frames[i].f));
  assert.equal(f.gapRecoveryHz,a.frames[i].gapRecoveryHz);
}
assert.deepEqual(p.old,a.frames);
const result=evaluate(p,event,analytic);
for(const b of BASIS){
  const old=result[b].old,warp=result[b].localWarp;
  assert.ok(old.common>10);assert.equal(old.common_old_width,old.common_new_width);
  assert.equal(old.new_only,0);assert.equal(old.old_only,0);
  assert.ok(warp.common_new_width<warp.common_old_width);
  for(const k of LABELS){
    const z=result[b][k];assert.equal(z.matched,z.common+z.new_only);assert.equal(old.matched,z.common+z.old_only);
    assert.ok(z.common_tight<=z.common&&z.common_broad<=z.common&&z.common_low_false<=z.common);
  }
  const sum=summarize([result,result])[b].old;
  assert.equal(sum.matched,2*old.matched);assert.equal(sum.common_new_mae,old.common_new_width/old.common);
}
const empty=Object.fromEntries(LABELS.map(k=>[k,a.frames.map(r=>({...r,f:null}))]));
for(const b of BASIS){
  const m=evaluate(empty,event,analytic)[b];
  for(const k of LABELS){assert.equal(m[k].matched,0);assert.equal(m[k].common,0)}
}
// A missing section must remain missing; raw/no smoothing may not bridge it.
const interrupted=Object.fromEntries(LABELS.map(k=>[k,p[k].map(r=>r.t>.9&&r.t<1.5?{...r,f:null}:r)]));
const gaps=evaluate(interrupted,event,analytic);
for(const b of BASIS)for(const k of LABELS)assert.ok(gaps[b][k].n<result[b][k].n);
console.log('periodic-width alternatives: analytic oracle, common-cycle accounting, unchanged support and missingness pass');
