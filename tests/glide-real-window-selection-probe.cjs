'use strict';
// Two or more lawful isolated basic exercise files, not songs.
// Candidate-conditioned sensitivity only; no independent technique labels.
// Output aggregate counts/differences, never waveforms, contours or timestamps.
const {analyzeFile}=require('./reanalyze.cjs');
const {glideContexts,measureGlideObservation:observe,measureGlidePracticeRange:practice}=require('./glide-observation-core.cjs');
const files=process.argv.slice(2);if(!files.length)throw Error('Pass authorized single exercise WAV files');
const rows=[],counts={};
const goal={change_cent:{min:-7200,max:7200},duration_ms:{min:30,max:30000},edge_hold_s:.05,edge_tolerance_cent:50};
const summarize=(a,b)=>a&&b?{width:Math.abs(a.width-b.width),time:Math.abs(a.time-b.time)}:null;
for(const file of files){
 const a=analyzeFile(file),contexts=glideContexts(a);
 for(const c of contexts){
  counts[c.kind]=(counts[c.kind]||0)+1;
  function measure(w){
   const o=observe(a.frames,{...w,kind:'selected_window',anchor_kind:'observed_endpoints'},a.octaveAlternatives,a.periodicMotion);
   const p=practice(a.frames,w,goal,a);
   return {raw:o.status==='measured'?{width:o.change_cent,time:o.duration_10_90_s*1000}:null,rawStatus:o.status,range:p.status==='measured'?{width:p.change_cent,time:p.duration_ms}:null,rangeStatus:p.status};
  }
  const original=measure(c);
  for(const shift of [-.10,-.05,.05,.10]){
   const w={start_s:c.start_s+shift,end_s:c.end_s+shift};
   if(w.start_s<0||w.end_s>a.duration)continue;
   const moved=measure(w);
   rows.push({kind:c.kind,shift,raw:summarize(original.raw,moved.raw),range:summarize(original.range,moved.range),rawStatusChanged:original.rawStatus!==moved.rawStatus,rangeStatusChanged:original.rangeStatus!==moved.rangeStatus,rawOriginal:!!original.raw,rangeOriginal:!!original.range,rawMoved:!!moved.raw,rangeMoved:!!moved.range});
  }
 }
}
const report=[];
for(const kind of ['all',...Object.keys(counts)])for(const shift of [.05,.10]){
 const a=rows.filter(x=>(kind==='all'||x.kind===kind)&&Math.abs(x.shift)===shift);
 const basis=k=>{const b=a.filter(x=>x[k]);return {common:b.length,original:a.filter(x=>x[k+'Original']).length,moved:a.filter(x=>x[k+'Moved']).length,statusChanges:a.filter(x=>x[k+'StatusChanged']).length,maxWidth:b.length?Math.max(...b.map(x=>x[k].width)):null,maxTime:b.length?Math.max(...b.map(x=>x[k].time)):null}};
 report.push({kind,shift,n:a.length,raw:basis('raw'),range:basis('range')});
}
console.log(JSON.stringify({files:files.length,counts,report}));
