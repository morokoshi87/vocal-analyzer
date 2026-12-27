'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {parseReference,compare}=require('./pitch-compare.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const frame=(t,f,candidates)=>({t,f,...(candidates===undefined?{}:{candidates})});
const c=(f,q=.9)=>({f,q});
const app={frames:[
  frame(0,440),frame(.01,880,[c(440)]),frame(.02,null,[]),
  frame(.03,440),frame(.04,null,[]),frame(.05,440),
  frame(.1,440)
]};
const reference=parseReference('time_s,f0_hz\n0.002,440\n.012,440\n.022,440\n.032,0\n.042,0\n.052,\n.2,440\n');
const run=compare([{app,reference}],{referenceKind:'estimator'}), s=run.pooled;
assert.equal(s.aligned,6); assert.equal(s.unmatched_app,1); assert.equal(s.unmatched_reference,1);
assert.equal(s.reference_missing,1); assert.equal(s.app_reference_voiced,2);
assert.equal(s.reference_only,1); assert.equal(s.app_only,1); assert.equal(s.neither,1);
assert.equal(s.within_10c,1); assert.equal(s.within_50c,1); assert.equal(s.octave_approx,1);
assert.equal(s.large_error_with_candidates_known,1); assert.equal(s.large_error_with_reference_candidate,1);
assert.equal(s.reference_only_with_candidates_known,1); assert.equal(s.reference_only_with_reference_candidate,0);
assert.ok(Math.abs(s.median_abs_cent-600)<1e-8);
assert.equal(s.compared_voiced_fraction,2/3);
const pooled=compare([{app,reference},{app:{offlineAnalysis:app},reference}],{referenceKind:'annotated'}).pooled;
assert.equal(pooled.aligned,12); assert.equal(pooled.octave_approx,2);
assert.equal(pooled.median_abs_cent,s.median_abs_cent);
const collision=compare([{app:{frames:[frame(.01,440),frame(.014,440)]},reference:[frame(.012,440)]}],{referenceKind:'known'}).pooled;
assert.equal(collision.aligned,1); assert.equal(collision.unmatched_app,1);
// Equal grids offset by half a hop used to lose pairs on floating-point
// ties. Both orientations must preserve every pair without reuse.
for(const shift of [.005,.025]){
  const a=Array.from({length:10000},(_,i)=>frame(i*.01,440));
  const b=Array.from({length:10000-Math.floor(shift/.01)},(_,i)=>frame(shift+i*.01,440));
  for(const [x,y] of [[a,b],[b,a]]){
    const z=compare([{app:{frames:x},reference:y}],{referenceKind:'known'}).pooled;
    assert.equal(z.aligned,b.length); assert.equal(z.within_10c,b.length);
    assert.equal(z.unmatched_app+z.unmatched_reference,a.length-b.length);
    assert.ok(z.max_time_delta_ms<5.000001);
  }
}
const irregular=compare([{app:{frames:[frame(0,440),frame(.01,440),frame(.03,440)]},
  reference:[frame(.0049,440),frame(.015,440),frame(.06,440)]}],{referenceKind:'known'}).pooled;
assert.equal(irregular.aligned,2);assert.equal(irregular.unmatched_app,1);assert.equal(irregular.unmatched_reference,1);
const zero=compare([{app:{frames:[frame(0,null)]},reference:[frame(0,0)]}],{referenceKind:'known'}).pooled;
assert.equal(zero.within_10c_fraction,null);assert.equal(zero.median_abs_cent,null);
const unknown=compare([{app:{frames:[frame(0,880)]},reference:[frame(0,440)]}],{referenceKind:'known'}).pooled;
assert.equal(unknown.large_error_with_candidates_known,0);assert.equal(unknown.large_error_with_reference_candidate,0);
assert.throws(()=>parseReference('time_s,f0_hz\n0,NaN'),/Invalid/);
assert.throws(()=>parseReference('time_s,f0_hz\n0,1\n0,2'),/Invalid/);
assert.throws(()=>parseReference('time_s,f0_hz\n0,-1'),/Invalid/);
assert.throws(()=>parseReference('time_s,f0_hz\n,440'),/Invalid/);
assert.throws(()=>parseReference('time_s,f0_hz\n0,1e999'),/Invalid/);
assert.throws(()=>compare([{app,reference}],{}),/reference kind/);
assert.throws(()=>compare([{app,reference}],{referenceKind:'known',maxDeltaMs:0}),/Invalid/);
assert.throws(()=>compare([{app:{frames:[frame(0,440,[c(440,2)])]},reference}],{referenceKind:'known'}),/Invalid/);

// Independent, analytically known stationary 440 Hz waveform and silence.
const rate=48000;
const pcm=Float32Array.from({length:rate},(_,i)=>i<rate/2?.2*Math.sin(2*Math.PI*440*i/rate):0);
const measured=analyzePCM(pcm,rate);
const expected=measured.frames.map(p=>({t:p.t,f:(p.t>=.05&&p.t<.45)?440:(p.t>=.55&&p.t<.95)?0:null}));
const truth=compare([{app:measured,reference:expected}],{referenceKind:'known'}).pooled;
assert.ok(truth.within_10c_fraction>.99);assert.equal(truth.reference_missing,20);assert.ok(truth.neither>=39);
assert.equal(truth.octave_approx,0);
// CLI entry point and failure behavior.
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pitch-compare-'));
try {
  const file=path.join(dir,'app.json'), csv=path.join(dir,'ref.csv');
  fs.writeFileSync(file,JSON.stringify(app));fs.writeFileSync(csv,'time_s,f0_hz\n.002,440\n');
  const cli=(args)=>spawnSync(process.execPath,[path.join(__dirname,'pitch-compare.cjs'),...args],{encoding:'utf8'});
  const ok=cli(['--reference-kind','estimator',file,csv]);assert.equal(ok.status,0,ok.stderr);
  assert.equal(JSON.parse(ok.stdout).pooled.aligned,1);
  const err=cli([file,csv]);assert.notEqual(err.status,0);assert.equal(err.stdout,'');
} finally {fs.rmSync(dir,{recursive:true,force:true});}
console.log('PASS F0 comparison: alignment, missing/voicing, octave/cent metrics, candidate reachability, pooled stats, malformed inputs, analytic tone/silence, CLI');
