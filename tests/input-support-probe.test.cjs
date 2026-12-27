'use strict';
const assert=require('node:assert/strict');
const {analyzePCM}=require('./reanalyze.cjs'),{inputFrameEvidence,measureInputSupport,measureSensitivityChange,candidateWindowLevel,centeredCandidates,compareLevels}=require('./input-support-probe.cjs');
const sr=12000,hop=120;
function tone(amp,f=220,n=sr){return Float32Array.from({length:n},(_,i)=>amp*Math.sin(2*Math.PI*f*i/sr))}
function core(x,gate=.005){
  const a=analyzePCM(x,sr,gate),r=a.inputSupport,c=r.counts;
  assert.equal(Object.values(c).reduce((s,v)=>s+v,0),a.frames.length);
  assert.equal(c.detected,a.frames.filter(p=>p.f>0).length);
  assert.equal(r.recovered_count,a.frames.filter(p=>p.f>0&&p.gapRecoveryHz).length);
  assert.ok(r.below_gate_high_eligible_count<=c.below_gate);
  const snapshot=JSON.stringify(a.frames);
  assert.deepEqual(r,measureInputSupport(x,sr,a.frames,hop,gate,x.length/sr));
  assert.equal(JSON.stringify(a.frames),snapshot);
  return a;
}
const mid=sr/2,p={t:.5,f:null,candidates:[]};
assert.equal(candidateWindowLevel(tone(.1),sr,0,16,100),null);
assert.equal(candidateWindowLevel(new Float32Array(sr).fill(.125),sr,mid,32,40),0);
for(const amp of [.001,.003,.005,.01,.2]){
 const x=tone(amp),expected=amp/Math.sqrt(2),l=candidateWindowLevel(x,sr,mid,32,40);
 assert.ok(Math.abs(l-expected)/expected<.03);
 const l16=candidateWindowLevel(x,sr,mid,16,100);
 assert.equal(centeredCandidates(x,sr,mid,16,100,2200,l16+1e-9).length,0);
 assert.ok(centeredCandidates(x,sr,mid,16,100,2200,l16-1e-9).length>0);
 const a=core(x),b=core(x,.0025);
 if(amp===.005){assert.equal(a.inputSupport.counts.detected,0);assert.ok(a.inputSupport.below_gate_high_eligible_count>90);assert.ok(b.inputSupport.counts.detected>90)}
 if(amp===.001){assert.equal(a.inputSupport.below_gate_high_eligible_count,0);assert.equal(b.inputSupport.counts.detected,0)}
 if(amp>=.01)assert.ok(a.inputSupport.counts.detected>90);
}
const silent=core(new Float32Array(sr));assert.equal(silent.inputSupport.counts.detected,0);assert.ok(silent.inputSupport.counts.below_gate>90);
assert.ok(silent.inputSupport.counts.edge>0);assert.equal(silent.inputSupport.below_gate_high_eligible_count,0);
const x=tone(.2);
assert.equal(inputFrameEvidence(x,sr,p,.005).reason,'no_candidate');
assert.equal(inputFrameEvidence(x,sr,{...p,candidates:[{f:220,q:.75}]},.005).reason,'weak_candidate');
assert.equal(inputFrameEvidence(x,sr,{...p,candidates:[{f:220,q:.76}]},.005).reason,'unselected_candidate');
assert.equal(inputFrameEvidence(x,sr,{...p,f:220,candidates:[]},.005).reason,'detected');
const quiet=tone(.005);assert.equal(inputFrameEvidence(quiet,sr,p,.005).reason,'below_gate');
const recovered=inputFrameEvidence(quiet,sr,{...p,f:220,gapRecoveryHz:220},.005);assert.equal(recovered.reason,'detected');
// DC removal, amplitude steps, random noise, short/edge/gap classes.
const y=Float32Array.from({length:sr*5},(_,i)=>{const t=i/sr;return t<1?0:t<2?.005*Math.sin(2*Math.PI*220*t):t<3?.2*Math.sin(2*Math.PI*220*t):t<4?.1:0});
const a=core(y),r=a.inputSupport;
assert.ok(r.below_gate_high_eligible_count>=90);assert.ok(r.counts.detected>=90);
assert.ok(r.missing_runs.some(e=>e.reason==='below_gate'&&e.high_gate_eligible_count>=90));
assert.ok(r.missing_runs.every(e=>e.frame_count>=10&&e.end_s>e.start_s));
const short=core(new Float32Array(sr/100));assert.equal(short.inputSupport.counts.edge,1);
// Recurring missing runs with no bridging, bounded export, longest-first.
const samples=new Float32Array(sr*60),mock=Array.from({length:6000},(_,i)=>({t:i/100,f:i%20<10?null:220,candidates:[]}));
const m=measureInputSupport(samples,sr,mock,hop,.005,60);
assert.equal(m.missing_run_count,299);assert.equal(m.missing_runs.length,40);
assert.ok(m.missing_runs.every(e=>e.frame_count===10));
assert.throws(()=>measureInputSupport(x,sr,[{t:NaN,candidates:[]}],hop,.005,1));
assert.throws(()=>measureInputSupport(x,sr,[p,p],hop,.005,1));
assert.throws(()=>measureInputSupport(x,sr,[{t:.5}],hop,.005,1));
let random=15;const noise=Float32Array.from({length:sr*1},()=>{random=(random*1664525+1013904223)>>>0;return .02*(random/2**32*2-1)});
const n=core(noise);assert.ok(n.inputSupport.counts.no_candidate>90);assert.equal(n.inputSupport.counts.detected,0);
// A weak periodic interferer is not a singing exercise. Higher sensitivity
// can admit it as an acoustic period, so never claim recovered == voice.
const hum=tone(.005,60),humStd=core(hum),humHigh=core(hum,.0025);
assert.equal(humStd.inputSupport.counts.detected,0);
assert.ok(humHigh.inputSupport.counts.detected>80);
const ref=Array.from({length:100},(_,i)=>({t:i/100,f:220}));
const standard=analyzePCM(quiet,sr,.005),higher=analyzePCM(quiet,sr,.0025),before=JSON.stringify(standard),after=JSON.stringify(higher);
const change=measureSensitivityChange(quiet,sr,standard,higher);
assert.equal(change.current_only,higher.inputSupport.counts.detected);
assert.equal(change.current_only_previous_below_gate,change.current_only);
assert.equal(change.shared_detected,0);assert.equal(change.shared_abs_delta_mean_cent,null);
assert.equal(change.previous_only,0);
assert.equal(JSON.stringify(standard),before);assert.equal(JSON.stringify(higher),after);
assert.equal(measureSensitivityChange(quiet,sr,standard,standard),null);
assert.equal(measureSensitivityChange(quiet,sr,standard,{...higher,hopSamples:121}),null);
const aMock={...standard,frames:[{t:.5,f:220,candidates:[]},{t:.6,f:220,candidates:[]},{t:.7,f:null,candidates:[]}]};
const bMock={...higher,frames:[{t:.5,f:440,candidates:[]},{t:.6,f:null,candidates:[]},{t:.7,f:220,candidates:[]}]};
const mChange=measureSensitivityChange(quiet,sr,aMock,bMock);
assert.equal(mChange.shared_approx_octave_count,1);assert.equal(mChange.shared_over50_count,1);
assert.equal(mChange.previous_only,1);assert.equal(mChange.current_only,1);
assert.equal(measureSensitivityChange(quiet,sr,aMock,{...bMock,frames:[{...bMock.frames[0],t:.51},...bMock.frames.slice(1)]}),null);
const comparison=compareLevels(quiet,sr,ref);
assert.ok(comparison.standard_to_high.eligibleReference>90);
assert.ok(comparison.standard_to_high.recoveredEligibleReference>90);
assert.equal(comparison.result['0.005'].joint,0);
assert.ok(comparison.result['0.0025'].joint>90);
console.log('PASS input support: centered gate equality, DC/edge, quiet/FM/negative noise, exact reasons, run bound, no mutation, sensitivity comparison');
