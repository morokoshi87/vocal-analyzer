'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {one,retry,freshResult,freshRetry,quick,supportedComparison,strict,point,freshPoints}=require('./quick-residual-support-probe.cjs');
test('low-level mathematical note: high sensitivity restores reference-supported missing input',()=>{
 const sr=12000,x=Float32Array.from({length:sr*2},(_,i)=>.005*Math.sin(2*Math.PI*220*i/sr));
 const ref=Array.from({length:201},(_,i)=>[i*.01,220]),normal=freshResult(),high=freshResult(),g=freshRetry();
 const n=one(x,sr,.005,ref,ref,220,normal),h=one(x,sr,.0025,ref,ref,220,high);
 retry(g,n,h,ref,ref);
 assert.equal(n.q.supported,false);assert.equal(n.q.initialOffer,true);assert.ok(normal.full.missingReasons.below_gate>180);
 assert.ok(normal.full.missingHighEligible>180);assert.equal(h.q.supported,true);assert.equal(g.highOnly,1);
 assert.equal(g.offeredHighOnlyGoodCenter,1);assert.equal(g.offeredHighOnlyGoodWidth,1);
 assert.equal(g.frameAddedLarge,0);assert.equal(g.sharedNewLarge,0);
});
test('digital silence and uncertain reference cannot become evidence of failure or successful detection',()=>{
 const sr=12000,x=new Float32Array(sr*2),ref=Array.from({length:201},(_,i)=>[i*.01,null]),out=freshResult();
 const n=one(x,sr,.005,ref,ref,220,out);
 assert.equal(n.q.supported,false);assert.equal(n.low,false);assert.equal(n.q.eligible,false);
 assert.equal(out.full.reference,0);assert.equal(out.full.unknown,200);assert.equal(out.full.missingReferenceVoiced,0);
 assert.equal(strict([[0,220]],[[0,440]],0),null);
});
test('a supported but incorrect synthetic snapshot is counted against an independent reference',()=>{
 const a={algorithm:'centered-yin-v8-octave-continuity',sampleRate:12000,hopSamples:120,duration:2,sensitivity:.005,
  frames:Array.from({length:200},(_,i)=>({t:i*.01,f:440,q:.99,candidates:[{f:220,q:.97},{f:440,q:.99}]})),
  octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]}};
 const q=quick(a,440),r=Array.from({length:201},(_,i)=>[i*.01,220]);
 assert.equal(q.supported,true);const cmp=supportedComparison(a,q,r,r,440);
 assert.ok(cmp.center>=1199);assert.equal(cmp.width,0);
 const p=freshPoints();point(p,a.frames[0],220,a,null);
 assert.equal(p.large,1);assert.equal(p.largeNoAlternativeEvent,1);assert.equal(p.largeLowerQ95,1);
});
test('research-only lower gate may reveal a known quiet note without changing recorded level',()=>{
 const {sweep,fresh}=require('./quick-lower-gate-probe.cjs');
 const sr=12000,x=Float32Array.from({length:sr*2},(_,i)=>.0018*Math.sin(2*Math.PI*220*i/sr)),ref=Array.from({length:201},(_,i)=>[i*.01,220]);
 const out=fresh();sweep(x,sr,ref,ref,220,out);
 assert.equal(out.gates[.005].supported,0);assert.equal(out.gates[.0025].supported,0);
 assert.equal(out.gates[.000625].supported,1);
 assert.equal(out.gates[.000625].centerOver50,0);assert.equal(out.gates[.000625].widthOver50,0);
 assert.equal(out.gates[.000625].full.large,0);
});
test('weighted width probe reproduces exact cells, not a best-fitting note span',()=>{
 const {weighted,compare,fresh}=require('./quick-width-disagreement-probe.cjs');
 const frames=Array.from({length:201},(_,i)=>({t:i*.01,f:i>=92&&i<106?440:220}));
 const w=weighted(frames,{start_s:0,end_s:2,duration_s:2},.01);
 assert.ok(Math.abs(w.coverage-100)<1e-6);assert.ok(Math.abs(w.outer-1200)<1e-7);assert.equal(w.inner,0);
 const sr=12000,x=Float32Array.from({length:sr*2},(_,i)=>.15*Math.sin(2*Math.PI*220*i/sr)),ref=Array.from({length:201},(_,i)=>[i*.01,220]);
 const g=fresh();compare(x,sr,.005,ref,ref,220,g);assert.equal(g.reference,1);assert.equal(g.outerMismatch50,0);
});
