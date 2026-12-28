'use strict';
// Local-only, lawful, isolated vocal exercises; not songs. Summarizes
// whether example numeric ranges overlap measured cycles without identifying
// or grading the technique. Never outputs audio or per-cycle pitch/time.
const fs=require('node:fs'),path=require('node:path');
const {analyzeFile}=require('./reanalyze.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs');
const {measurePeriodicPractice,validatePeriodicTarget}=require('./periodic-practice-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const a=html.indexOf('const PERIODIC_EXAMPLES='),b=html.indexOf('function refreshPeriodicExample',a);
const {PERIODIC_EXAMPLES,periodicExampleTarget}=new Function('validatePeriodicTarget',html.slice(a,b)+';return {PERIODIC_EXAMPLES,periodicExampleTarget}')(validatePeriodicTarget);
const files=process.argv.slice(2);
if(!files.length)throw Error('Usage: node tests/periodic-example-recording-probe.cjs /private/allowed/isolated-vowel-exercise.wav [...]');
const keys=Object.keys(PERIODIC_EXAMPLES),reports=[];
for(const f of files){
 const analysis=analyzeFile(f),out={candidate_count:analysis.periodicMotion.length,complete_crest_cycles:0,no_example_raw_range:0,raw_overlaps:Object.fromEntries(keys.map(k=>[k,0])),comparison:Object.fromEntries(keys.map(k=>[k,{rate_within:0,width_compared:0,width_held:0,both_within:0}]))};
 for(const event of analysis.periodicMotion){
  const detail=measureCycles(analysis.frames,event);
  out.complete_crest_cycles+=detail.crest_to_crest.count;
  // Raw descriptive overlap intentionally ignores uncertainty, and is
  // reported apart from the actual held-width comparison.
  for(const c of detail.crest_to_crest.cycles){
   const hit=keys.filter(k=>{const t=periodicExampleTarget(k);return c.rate_hz>=t.rate_hz.min&&c.rate_hz<=t.rate_hz.max&&c.extent_cent>=t.extent_cent.min&&c.extent_cent<=t.extent_cent.max});
   if(!hit.length)out.no_example_raw_range++;
   for(const key of hit)out.raw_overlaps[key]++;
  }
  for(const key of keys){
   const r=measurePeriodicPractice(detail,periodicExampleTarget(key),null,analysis.octaveAlternatives).crest_to_crest,x=out.comparison[key];
   x.rate_within+=r.rate_hz.within;x.width_compared+=r.width_comparison_cycles;x.width_held+=r.width_deferred_boundary_cycles+r.width_deferred_fast_cycles;x.both_within+=r.joint.both_within;
  }
 }
 reports.push(out);
}
console.log(JSON.stringify(reports));
