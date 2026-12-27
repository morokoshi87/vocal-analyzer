'use strict';
const assert=require('node:assert/strict'),{analyzePCM}=require('./reanalyze.cjs'),{proposals}=require('./higher-harmonic-selection-probe.cjs');
const sr=12000,f=220;
function observe(kind){
 const x=Float32Array.from({length:sr*1.2},(_,i)=>{
  const t=i/sr,p=2*Math.PI*f*t,m=Math.max(0,Math.min(1,(t-.43)/.03,(.77-t)/.03));let z=Math.sin(5*p+.3);
  if(kind==='one'||kind==='two')z+=.035*Math.sin(4*p+.5);
  if(kind==='two')z+=.03*Math.sin(3*p-.2);
  if(kind==='multi_detuned')z+=.035*Math.sin(1.02*p+.5)+.03*Math.sin(2.04*p-.2);
  return .18*((1-m)*Math.sin(p)+m*z);
 });
 const a=analyzePCM(x,sr),before=JSON.stringify(a.frames);
 const out=[1,2].map(minPartials=>proposals(x,sr,a.frames,{cut:.0001,centered:true,context:true,minPartials}).result.filter(Boolean).length);
 assert.equal(JSON.stringify(a.frames),before);return out;
}
assert.ok(observe('one')[0]>=20);assert.equal(observe('one')[1],0);
assert.ok(observe('two').every(n=>n>=20));assert.deepEqual(observe('pure'),[0,0]);
// Counterexample: two weak detuned components can still satisfy the weak
// spectral gate. Preserve the finding; do not adopt this as automatic F0.
assert.ok(observe('multi_detuned').every(n=>n>=20));
console.log('PASS weak harmonic diagnostic: single/multiple support, pure control and retained detuned interference counterexample');
