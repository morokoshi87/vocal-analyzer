'use strict';
const assert=require('node:assert/strict');
const {fitCenter,windows,supported,compareWindows,combine}=require('./periodic-center-probe.cjs');
const frames=(dur,fn,offset=0)=>Array.from({length:Math.floor((dur-offset)*100)+1},(_,i)=>{
  const t=i/100+offset,c=fn(t);return {t,f:c===null?null:440*2**(c/1200)};
});
let cases=0;
// Known periodic signals with wide variations; the fitted intercept is not
// automatically a stable note. The line slope remains part of the result.
for(const rate of [2.5,3,4,4.5,6,8.5,10]){
  for(const width of [25,50,100,200,400]){
    for(const slope of [-100,0,100]){
      const f=frames(1.5,t=>-1200+slope*(t-.75)+width/2*Math.sin(2*Math.PI*rate*t+.4));
      const r=fitCenter(f,0,1.5,rate);
      assert.ok(supported(r));assert.ok(Math.abs(r.center_cent+1200)<1e-7);
      assert.ok(Math.abs(r.center_slope_cent_per_s-slope)<1e-7);
      assert.ok(Math.abs(r.extent_cent-width)<1e-7);
      assert.ok(r.residual_rms_cent<1e-7);cases++;
    }
  }
}
assert.equal(fitCenter(frames(1.5,t=>0),0,1.5,5),null);
assert.equal(fitCenter(frames(1.5,t=>100*t),0,1.5,5),null);
assert.equal(fitCenter(frames(1.5,t=>t>.7&&t<.8?null:100*Math.sin(2*Math.PI*6*t)),0,1.5,6),null);
assert.equal(fitCenter(frames(1.5,t=>t<.7?0:1200),0,1.5,6),null);
assert.equal(fitCenter(frames(.7,t=>100*Math.sin(2*Math.PI*2.5*t)),0,.7,2.5),null);
let rng=7;const noise=frames(1.5,()=>{rng=(rng*1664525+1013904223)>>>0;return 120*(rng/4294967296-.5)});
assert.equal(supported(fitCenter(noise,0,1.5,6)),false);
// This is an intentionally ambiguous shape, like switching between two
// pitches. A strong fit is NOT evidence of one intended note or vibrato.
const repeating=frames(1.5,t=>Math.sin(2*Math.PI*5*t)>=0?50:-50);
const fit=fitCenter(repeating,0,1.5,5);
assert.ok(supported(fit));assert.ok(Math.abs(fit.center_cent)<8);
const e={rate_hz:5,start_s:0,end_s:1.5,first_center_s:.4,last_center_s:1.1};
assert.equal(windows([e]).length,1);assert.deepEqual(windows([{...e,rate_hz:0},null]),[]);
const slope=100,fn=t=>-1200+slope*(t-.75)+100*Math.sin(2*Math.PI*5*t+.4);
const a={frames:frames(1.5,fn),periodicMotion:[e],pitchCenters:{centers:[]}};
const b=frames(1.5,fn,.004);
const report=compareWindows(a,b);
assert.equal(report.both_supported,1);
assert.equal(report.both_without_v2_center,1);
assert.equal(report.both_without_v2_center_shift_over_35,1);
assert.ok(combine([report]).center_mae_cent<1e-7);
assert.throws(()=>fitCenter([],0,1,NaN));
console.log('PASS periodic-center diagnostic:',cases,'known periodic fits, drift, gaps, octave jump, noise, ambiguity, fixed-window comparison');
