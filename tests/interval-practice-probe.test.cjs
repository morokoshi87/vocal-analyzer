'use strict';
const assert=require('node:assert/strict');
const {measureIntervalPractice,parseNote}=require('./interval-practice-probe.cjs');
const f=(base,c)=>base*2**(c/1200);
const frames=(fn,seconds=3)=>Array.from({length:Math.round(seconds*100)},(_,i)=>({t:i/100,f:fn(i/100)}));
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,JSON.stringify({actual:a,expected:b,tolerance:tol}));
const task=(n1,n2,phase='whole')=>({first:{target_hz:parseNote(n1),start_s:.2,end_s:1},second:{target_hz:parseNote(n2),start_s:1.7,end_s:2.7},duration_s:3,hop_s:.01,phase});
let count=0;
for(const [n1,n2] of [['A3','B3'],['C4','A3'],['A3','A3'],['D2','D3'],['G4','C4']]){
  for(const [e1,e2] of [[0,0],[20,20],[-30,40],[40,-30],[-1200,-1200],[0,1200]]){
    for(const phase of ['whole','middle']){
      const t=task(n1,n2,phase),rows=frames(x=>x<1.2?f(t.first.target_hz,e1):x<1.5?null:f(t.second.target_hz,e2));
      const r=measureIntervalPractice(rows,t,{events:[]});
      assert.equal(r.status,Math.abs(e1)>=600||Math.abs(e2)>=600?'measured_with_caution':'measured');
      assert.equal(r.common_large_target_shift,Math.abs(e1)>=600&&Math.abs(e2)>=600&&Math.sign(e1)===Math.sign(e2));
      near(r.first.signed_median_cent,e1);near(r.second.signed_median_cent,e2);
      near(r.target_interval_cent,1200*Math.log2(t.second.target_hz/t.first.target_hz));
      near(r.signed_interval_error_cent,e2-e1);
      near(r.observed_interval_cent,r.target_interval_cent+e2-e1);
      near(r.first.center_hz,f(t.first.target_hz,e1));near(r.second.center_hz,f(t.second.target_hz,e2));
      assert.equal(r.first.lower_period_reference_count,0);
      assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
      count++;
    }
  }
}
const t=task('A3','C4');
const missing=measureIntervalPractice(frames(x=>x<1.3?220:null),t);
assert.equal(missing.status,'insufficient');assert.equal(missing.first.status,'measured');
assert.equal(missing.second.status,'insufficient');assert.equal(missing.observed_interval_cent,null);assert.equal(missing.signed_interval_error_cent,null);
assert.equal(missing.octave_evidence_status,'unavailable');
assert.equal(missing.first.lower_period_reference_count,null);
const r=measureIntervalPractice(frames(x=>x<1.2?220:parseNote('C4')),t,{events:[{direction:'lower',start_s:.4,end_s:.8},{direction:'upper',start_s:1.8,end_s:2.2}]});
assert.equal(r.status,'measured_with_caution');assert.equal(r.first.lower_period_reference_count,1);assert.equal(r.second.lower_period_reference_count,0);
assert.equal(measureIntervalPractice(frames(x=>x<1.2?220:parseNote('C4')),t,null).octave_evidence_status,'failed');
const wide=measureIntervalPractice(frames(x=>x<.6?110:x<1.2?220:parseNote('C4')),t);
assert.equal(wide.status,'measured_with_caution');assert.equal(wide.first.wide_or_discontinuous,true);
const phaseRows=frames(x=>x<.4?f(220,-80):x<.8?220:x<1.2?f(220,80):x<1.7?null:x<2.0?parseNote('C4'):f(parseNote('C4'),50));
const phaseReport=measureIntervalPractice(phaseRows,t,{events:[]},[{start_s:.3,end_s:.9}]);
assert.equal(phaseReport.first.periodic_reference_count,1);assert.equal(phaseReport.second.periodic_reference_count,0);
assert.equal(phaseReport.status,'measured_with_caution');assert.equal(phaseReport.periodic_evidence_status,'measured');
near(phaseReport.phase_sensitivity.whole_interval_cent,phaseReport.observed_interval_cent);
const midReport=measureIntervalPractice(phaseRows,{...t,phase:'middle'});
near(midReport.phase_sensitivity.middle_interval_cent,midReport.observed_interval_cent);
near(midReport.phase_sensitivity.middle_minus_whole_cent,midReport.phase_sensitivity.middle_interval_cent-midReport.phase_sensitivity.whole_interval_cent);
const partial=frames(x=>x<1.2?220:parseNote('C4')).filter(p=>p.t<1.7||p.t>2.4);
assert.equal(measureIntervalPractice(partial,t).status,'insufficient');
const recovered=frames(x=>x<1.2?220:parseNote('C4')).map(p=>p.t>.4&&p.t<.6?{...p,gapRecoveryHz:p.f}:p);
assert.ok(measureIntervalPractice(recovered,t).first.recovered_s>.1);
const adjacent={...t,first:{...t.first,end_s:1.2},second:{...t.second,start_s:1.2}};
assert.equal(measureIntervalPractice(frames(x=>x<1.2?220:parseNote('C4')),adjacent).status,'measured');
for(const invalid of [{...t,second:{...t.second,start_s:.9}}, {...t,first:{...t.first,start_s:-1}}, {...t,second:{...t.second,end_s:3.1}}, {...t,phase:'early'}, {...t,first:{...t.first,target_hz:0}}, {...t,duration_s:NaN}]){
  assert.throws(()=>measureIntervalPractice(frames(()=>220),invalid));
}
// Actual PCM path on elementary two-tone exercises. Independent known offsets.
const {analyzePCM}=require('./reanalyze.cjs');
const sr=12000;
for(const [n1,n2,e1,e2] of [['A3','C4',20,-15],['C4','A3',-25,30],['D2','D3',15,25],['A3','A3',-20,-20],['G4','C4',30,-40],['A3','B3',0,0]]){
  const t=task(n1,n2);let phase=0;
  const pcm=Float32Array.from({length:sr*3},(_,i)=>{
    const x=i/sr,freq=x<1.2?f(t.first.target_hz,e1):f(t.second.target_hz,e2);
    phase+=2*Math.PI*freq/sr;return x>=1.2&&x<1.5?0:.2*Math.sin(phase)+.08*Math.sin(2*phase+.4);
  });
  const a=analyzePCM(pcm,sr);const result=measureIntervalPractice(a.frames,t,a.octaveAlternatives);
  assert.equal(result.status,'measured');near(result.first.signed_median_cent,e1,5);near(result.second.signed_median_cent,e2,5);near(result.signed_interval_error_cent,e2-e1,8);
}
console.log('PASS interval practice:',count,'analytic cases, real PCM drills, missing/overlap/large jumps, shared octave warning and signed direction');
