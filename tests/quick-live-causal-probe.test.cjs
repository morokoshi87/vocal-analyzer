'use strict';
const assert=require('node:assert/strict');
const {localCandidate,alternatives,DELAY}=require('./quick-live-causal-probe.cjs');
const {liveProbe,displaySupports,dist}=require('./quick-live-probe-input.cjs');
const sr=48000,N=8192,f=130.8128,sense=.005;
const wave=(freq,weak)=>Float32Array.from({length:N},(_,i)=>{
 const p=2*Math.PI*freq*i/sr;
 return weak?.025*Math.sin(p)+.18*Math.sin(2*p+.3)+.04*Math.sin(3*p+.2):.18*Math.sin(p)+.025*Math.sin(2*p);
});
const x=wave(f,true),live=liveProbe(sense).run(x,N/sr,sr);
assert.ok(live&&dist(live.f,2*f)<20&&!displaySupports(live));
const a=localCandidate(x,sr,sense),b=localCandidate(x,sr,sense,.030);
assert.ok(a.lookback>=DELAY&&a.lookback<DELAY+.001);
assert.ok(a.p.harmonicEvidenceHz&&dist(a.p.f,f)<10);
assert.ok(b.p.harmonicEvidenceHz&&dist(b.p.f,f)<10);
const raw=JSON.stringify({live,a,b});
const z=alternatives(live,a.p,b.p,[live.f,live.f,live.f],.1,sense);
assert.equal(z.live95,null);assert.ok(dist(z.rescueLower,f)<10);assert.ok(dist(z.rescueBothFresh,f)<10);
assert.equal(JSON.stringify({live,a,b}),raw);
// Missing history or latest level does not authorize the more guarded
// research variant. Missing current pitch cannot be filled.
assert.equal(alternatives(live,a.p,b.p,[null,live.f,live.f],.1,sense).rescueBothFresh,null);
assert.equal(alternatives(live,a.p,b.p,[live.f,live.f,live.f],0,sense).rescueBothFresh,null);
assert.equal(alternatives(null,a.p,b.p,[],.1,sense).rescueLower,null);
// Access only the supplied past window, regardless of the backing array
// containing a changed future. Never force a true high tone lower.
const extended=new Float32Array(N*2);extended.set(x);extended.set(wave(2*f,false),N);
assert.deepEqual(localCandidate(extended.subarray(0,N),sr,sense),a);
const hi=wave(2*f,false),r=liveProbe(sense).run(hi,N/sr,sr),c=localCandidate(hi,sr,sense),d=localCandidate(hi,sr,sense,.030);
assert.ok(displaySupports(r)&&dist(r.f,2*f)<10);
const h=alternatives(r,c.p,d.p,[r.f,r.f,r.f],.1,sense);
assert.equal(h.rescueLower,h.live95);assert.equal(h.rescueBothFresh,h.live95);
console.log('PASS causal research probe: known harmonic-rich single note, independently true high note, no future or target, no mutation and guarded holds');
// Synchronized EGG is selective, not a complete voicing annotation.
const {parseReference,observe,stat,run}=require('./quick-live-egg-probe.cjs');
const ref=parseReference('time_s,f0_hz\n0,220\n0.01,\n0.02,221\n');
assert.deepEqual(ref,[[0,220],[.01,null],[.02,221]]);
assert.throws(()=>parseReference('time_s,f0_hz\n0,220\n0.02,221\n'),/10ms/);
assert.throws(()=>parseReference('time_s,f0_hz\n0,0\n'),/Invalid/);
const s=stat();
observe(s,220,null,null);assert.equal(s.unknown,1);assert.equal(s.displayedOnUnknown,1);assert.equal(s.added,0);
observe(s,220,null,220);assert.equal(s.added,1);assert.equal(s.addedSameNote,1);
observe(s,440,220,220);assert.equal(s.newLarge,1);
observe(s,220,440,220);assert.equal(s.repairedLarge,1);
observe(s,null,220,220);assert.equal(s.held,1);
const series=Array.from({length:201},(_,i)=>[i*.01,i>=100&&i<=110?null:f]);
const audio=Float32Array.from({length:sr*2},(_,i)=>.025*Math.sin(2*Math.PI*f*i/sr)+.18*Math.sin(4*Math.PI*f*i/sr+.3)+.04*Math.sin(6*Math.PI*f*i/sr+.2));
const result=run(audio,sr,sense,1,series);
assert.ok(result.end.live95.held>0);
assert.ok(result.end.rescueLower.addedSameNote>0);
assert.ok(result.end.rescueLower.displayedOnUnknown>0);
assert.equal(result.end.rescueLower.addedLarge,0);
assert.equal(result.end.rescueLower.supported+result.end.rescueLower.unknown,result.end.live95.supported+result.end.live95.unknown);
assert.equal(result.end.rescueLower.supported,result.end.rescueLower.joint+result.end.rescueLower.held);
assert.throws(()=>run(audio,sr,sense,8,series),/clip/);
console.log('PASS selective EGG comparison: independent known/missing F0, timing bins and added/replaced display errors; no unsupported voicing claim');
