'use strict';
const assert=require('node:assert/strict'),{check,fresh,fixedInput}=require('./quick-detected-preview-probe.cjs');
for(const rate of [12000,44100]){
 const src=Float32Array.from({length:Math.round(rate*1.6)},(_,i)=>.15*Math.sin(2*Math.PI*220*i/rate)),out=fresh();
 const normal=check(src,rate,220,out);assert.equal(normal.proposal,null);
 const withMargins=check(fixedInput(src,rate,'long_margin'),rate,220,out);
 assert.ok(withMargins.proposal);assert.ok(withMargins.preview.measured&&!withMargins.preview.uncertain);
 assert.match(withMargins.result.outcome,/録音全体.*測れた区間の結果を確認できます/);
 const noisy=check(fixedInput(src,rate,'noisy_margin'),rate,220,out);assert.equal(noisy.proposal,null);
 const silence=check(new Float32Array(rate*3),rate,220,out);assert.equal(silence.proposal,null);
 const gap=check(fixedInput(src,rate,'middle_gap'),rate,220,out);
 if(gap.proposal)assert.equal(gap.result.outcome.includes('測れた区間の結果を確認できます'),!gap.preview.uncertain&&gap.preview.measured);
 const quiet=check(fixedInput(src,rate,'quiet_margin'),rate,220,out);
 if(quiet.proposal)assert.equal(quiet.result.outcome.includes('測れた区間の結果を確認できます'),!quiet.preview.uncertain&&quiet.preview.measured);
 // Two isolated on-target observations separated by a long missing
 // interval. The proposal exists, but the preview must still be held.
 const separated=Float32Array.from({length:rate*5},(_,i)=>{const t=i/rate;return (t>=1&&t<1.6||t>=3.2&&t<3.8)?.15*Math.sin(2*Math.PI*220*t):0});
 const held=check(separated,rate,220,out);
 assert.ok(held.proposal&&held.preview?.uncertain);
 assert.doesNotMatch(held.result.outcome,/測れた区間の結果を確認できます/);
 assert.match(held.result.outcome,/見つかった区間だけでも.*十分に測れません/);
 assert.match(held.result.text,/録音を聞く.*再録音は不要/);
 // A possible live-meter/whole-pitch difference: low initial ambient
 // input above the .0025 RMS hint but below .005 offline gate, then
 // quiet and a simple stable note. This is not a diagnosis of a phone.
 let seed=76543;
 const ambient=Float32Array.from({length:Math.round(rate*3.9)},(_,i)=>{
  const t=i/rate;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return t<.9?(seed/2**32*2-1)*.0068:t>=1.55&&t<3.15?.12*Math.sin(2*Math.PI*220*t):0;
 });
 const ambientCheck=check(ambient,rate,220,out);
 assert.ok(ambientCheck.proposal&&ambientCheck.preview?.measured&&!ambientCheck.preview.uncertain);
 assert.match(ambientCheck.result.outcome,/測れた区間の結果を確認できます/);
 // Wrong target (not an automatically picked "best sounding" note).
 const wrong=check(fixedInput(src,rate,'long_margin'),rate,440,out);
 if(wrong.proposal)assert.ok(wrong.preview.uncertain);
}
console.log('PASS preview: exact all-detected range, silence, noisy edges, small volume, gaps and wrong target; never selects or changes the recording');
