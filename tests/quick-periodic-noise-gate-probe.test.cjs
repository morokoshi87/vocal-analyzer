'use strict';
const assert=require('node:assert/strict');
const {noiseWave,freshNoise,noiseCase}=require('./quick-lower-gate-probe.cjs');
const rate=44100;
const a=noiseWave(rate,'hum220',.0056,.00025);
assert.equal(a.signal,false);assert.equal(a.x.length,2*rate);assert.ok(a.ref.every(([t,f])=>f===null));
assert.deepEqual(a.x,noiseWave(rate,'hum220',.0056,.00025).x);
const b=noiseWave(rate,'colored',0,0,.014);
assert.equal(b.signal,true);assert.equal(b.target,220);
assert.equal(b.x.slice(0,Math.floor(.45*rate)).some(v=>v!==0),false);
assert.equal(b.ref[70][1],220);
assert.equal(b.ref[0][1],null);
for(const args of [[22000,'colored',0,0,0],[rate,'bad',0,0,0],[rate,'colored',-1,0,0]])assert.throws(()=>noiseWave(...args));
const g=freshNoise();noiseCase(a,rate,g);
assert.equal(g[.005].result.supported,0);
assert.equal(g[.0025].result.supported,1);
assert.equal(g[.0025].result.unknownReferenceSupported,1);
assert.equal(g[.0025].offeredAndSupported,1);
const clean=freshNoise();noiseCase(b,rate,clean);
assert.equal(clean[.005].result.supported,1);
assert.equal(clean[.005].result.supportedReference,1);
assert.equal(clean[.005].outside250,0);assert.equal(clean[.005].detectedOutside10,0);
// A contaminated measurement covering the non-signal margins must not
// count as a result supported by our independent intended-tone reference.
// A future estimator identifying only the injected segment may fix the
// counterexample; do not require the extended range forever.
const mixed=freshNoise();noiseCase(noiseWave(rate,'hum220',.0028,.00025,.014),rate,mixed);
assert.equal(mixed[.005].result.supportedReference,1);
assert.equal(mixed[.005].outside250,0);
if(mixed[.00125].outside250>0){
 assert.equal(mixed[.00125].result.unknownReferenceSupported,1);
 assert.equal(mixed[.00125].detectedOutside10,1);
}
console.log('PASS nonvocal periodic noise counterfactual: deterministic isolated electrical tone, unknown voice reference, explicit retry, and contaminated versus clean transient isolation');
