'use strict';
// Known isolated frequency-modulated tones only. This is a functionality
// and measurement-envelope check, not a singing-quality reference.
const assert=require('node:assert/strict'),path=require('node:path');
const {analyzePCM}=require('./reanalyze.cjs');
const {measureCycles}=require('./periodic-cycle-probe.cjs');
const {measurePeriodicPractice,validatePeriodicTarget}=require('./periodic-practice-probe.cjs');
const {synthFM}=require('./f0-dynamic-response-probe.cjs');
const fs=require('node:fs'),html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const a=html.indexOf('const PERIODIC_EXAMPLES='),b=html.indexOf('function refreshPeriodicExample',a);
const {PERIODIC_EXAMPLES:examples,periodicExampleTarget:target}=new Function('validatePeriodicTarget',html.slice(a,b)+';return {PERIODIC_EXAMPLES,periodicExampleTarget}') (validatePeriodicTarget);
const rows=[];
for(const key of Object.keys(examples)){
 const t=target(key);for(const base of [110,220,440])for(const boundary of ['low','mid','high'])for(const widthBoundary of ['low','mid','high']){
  const rate=boundary==='low'?t.rate_hz.min:boundary==='high'?t.rate_hz.max:(t.rate_hz.min+t.rate_hz.max)/2;
  const extent=widthBoundary==='low'?t.extent_cent.min:widthBoundary==='high'?t.extent_cent.max:(t.extent_cent.min+t.extent_cent.max)/2;
  const v=synthFM({base,rate,extent,duration:4,sr:12000}),analysis=analyzePCM(v.x,v.sr);
  const best=analysis.periodicMotion.slice().sort((a,b)=>(b.end_s-b.start_s)-(a.end_s-a.start_s))[0];
  if(!best){rows.push({key,base,boundary,widthBoundary,rate,extent,detected:false});continue}
  const r=measureCycles(analysis.frames,best),evalr=measurePeriodicPractice(r,t,null,analysis.octaveAlternatives);
  const p=r.crest_to_crest,e=evalr.crest_to_crest;
  rows.push({key,base,boundary,widthBoundary,rate,extent,detected:true,length:best.end_s-best.start_s,count:p.count,rateError:p.rate_hz?.median-rate,widthError:p.extent_cent?.median-extent,withinRate:e.rate_hz?.within,widthCompared:e.width_comparison_cycles,widthWithin:e.extent_cent?.within,held:e.width_deferred_fast_cycles+e.width_deferred_boundary_cycles});
 }
}
assert.equal(rows.length,135);
for(const x of rows){
 assert.ok(x.detected,JSON.stringify(x));assert.ok(x.count>10);
 assert.ok(Number.isFinite(x.rateError)&&Math.abs(x.rateError)<.1);
 assert.ok(Number.isFinite(x.widthError)&&Math.abs(x.widthError)<20);
 if(x.key.endsWith('_fast')){assert.equal(x.widthCompared,0);assert.equal(x.held,x.count)}
 if(x.boundary==='mid'&&x.widthBoundary==='mid'&&!x.key.endsWith('_fast')){assert.equal(x.widthCompared,x.count);assert.equal(x.widthWithin,x.count)}
}
const report=Object.keys(examples).map(key=>{
 const r=rows.filter(x=>x.key===key);
 return {key,n:r.length,detected:r.filter(x=>x.detected).length,max_rate_error_hz:Math.max(...r.map(x=>Math.abs(x.rateError))),max_width_error_cent:Math.max(...r.map(x=>Math.abs(x.widthError))),width_compared:r.reduce((a,x)=>a+x.widthCompared,0),width_held:r.reduce((a,x)=>a+x.held,0)};
});
assert.equal(target('unknown'),null);assert.equal(target('__proto__'),null);
console.log('PASS 135 independent analytic examples: low/mid/high of both selected axes, 3 F0 levels; fast-width comparisons held, no musical quality threshold');
console.log(JSON.stringify(report));
