'use strict';
const assert=require('node:assert/strict');
const {cases,report}=require('./harmonic-stress.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const baselineGroups=report(cases()).byAmplitude;
for(const group of baselineGroups.filter(g=>g.lower_relative_amplitude===0||g.lower_relative_amplitude>=.2)){
  assert.equal(group.cases_over_95pct_within10,group.cases,JSON.stringify(group));
  assert.equal(group.integerLower,0);
}
// Distinct frequencies, sample rates, random phases, signal levels and noise.
// Seed fixed before the v0.3.7 verification. This is now a known regression set,
// not a new holdout for future changes.
let seed=0x4e0aaf24;
const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
let checks=0;
function wave(f,partials,truth,label) {
  const sr=rand()<.5?44100:48000,phase=partials.map(()=>2*Math.PI*rand()),gain=.05+.18*rand(),noise=.003*rand();
  const n=Math.floor(sr*.75),amplitude=partials.reduce((a,[k,v])=>a+v,0);
  const signal=Float32Array.from({length:n},(_,i)=>gain*partials.reduce((a,[k,v],j)=>a+v*Math.sin(2*Math.PI*f*k*i/sr+phase[j]),0)/amplitude+noise*(2*rand()-1));
  const frames=analyzePCM(signal,sr).frames.slice(10,-10);
  assert.ok(frames.length>0);
  const fit=frames.filter(p=>p.f&&Math.abs(1200*Math.log2(p.f/truth))<=10).length;
  assert.ok(fit/frames.length>.95,`${label}: reference=${truth} Hz; ${fit}/${frames.length} within 10c`);
  checks++;
}
for(const f of [97,173,297,419])for(const k of [2,3,4])for(const w of [0,.15,.28,.45])wave(f,[[k,1],[1,w]],w?f:k*f,w?'weak fundamental':'pure');
for(const f of [109,251,387])for(const w of [.15,.35,.5]){
  wave(f,[[2,1],[3,w]],f,'missing fundamental');
  wave(f,[[2,1],[4,w]],2*f,'even harmonics only');
}
for(const f of [73,179,683,1439,1987])wave(f,[[1,1]],f,'pure high/low');
console.log('PASS harmonic discrimination: 48 existing stress cases and '+checks+' varied-waveform regression cases');
