'use strict';
// Run local known non-song exercises. No data upload.
const fs=require('node:fs'),{analyzeFile}=require('./reanalyze.cjs'),{measureSustainedRange}=require('./sustained-range-core.cjs');
const configs=[{tolerance_cent:25,min_hold_s:.5},{tolerance_cent:50,min_hold_s:.5},{tolerance_cent:25,min_hold_s:1},{tolerance_cent:50,min_hold_s:1},{tolerance_cent:50,min_hold_s:2}];
const out=process.argv.slice(2).map(file=>{
 const a=analyzeFile(file),summary=[],start=performance.now();
 for(const c of configs)summary.push(measureSustainedRange(a,{start_s:0,end_s:a.duration,...c}));
 return {file,duration:a.duration,hop:a.hopSamples/a.sampleRate,frames:a.frames.map(p=>({t:p.t,f:p.f,...(p.gapRecoveryHz?{gapRecoveryHz:p.gapRecoveryHz}:{})})),
  alternate:[...a.octaveAlternatives.events.filter(e=>e.direction==='lower'),...a.higherHarmonicAlternatives.events].map(e=>({start_s:e.start_s,end_s:e.end_s})),summary,measurement_ms:performance.now()-start};
});
console.log(JSON.stringify(out));
