'use strict';
// Evaluate independently labelled shapes, not intended technique or singing
// quality. Unknown and reviewed-negative time are distinct. No audio read.
const fs=require('node:fs');
const {matchEvents}=require('./technique-benchmark.cjs');
const SCHEMA='reviewed-shape-annotations-v1';
const TYPES=['periodic_motion','edge_rise','edge_fall'];
const THRESHOLDS=[.3,.5,.7];
const EPS=1e-8;
function exactKeys(v,keys){return v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))}
function fail(message){throw Error(message)}
function id(v){return typeof v==='string'&&v.length>0&&v.length<=100}
function region(v,d){
 if(!exactKeys(v,['type','start_s','end_s'])||!TYPES.includes(v.type)||!Number.isFinite(v.start_s)||!Number.isFinite(v.end_s)||v.start_s<0||v.start_s>=d||v.end_s<=v.start_s||v.end_s>d+EPS)fail('Invalid interval/type');
 return {type:v.type,start_s:v.start_s,end_s:Math.min(d,v.end_s)};
}
function windows(rows,d){
 if(!Array.isArray(rows)||rows.length>3000)fail('Invalid reviewed windows');
 const m=Object.fromEntries(TYPES.map(k=>[k,[]]));
 for(const row of rows){const v=region(row,d);m[v.type].push(v)}
 for(const list of Object.values(m)){
  list.sort((a,b)=>a.start_s-b.start_s||a.end_s-b.end_s);
  const merged=[];for(const r of list){const prev=merged.at(-1);if(prev&&r.start_s<prev.end_s-EPS)fail('Overlapping reviewed windows');if(prev&&Math.abs(r.start_s-prev.end_s)<=EPS)prev.end_s=r.end_s;else merged.push({...r})}list.splice(0,list.length,...merged)
 }
 return m;
}
function partition(events,m,d,truth=false){
 if(!Array.isArray(events)||events.length>3000)fail('Invalid event list');
 const out={};for(const k of TYPES)out[k]={eligible:[],boundary:[],unreviewed:0};
 for(const row of events){
  const v=region(row,d),list=m[v.type],bucket=out[v.type];
  const overlap=list.some(r=>Math.min(r.end_s,v.end_s)-Math.max(r.start_s,v.start_s)>EPS);
  if(!overlap){if(truth)fail('Annotation event completely outside reviewed time');bucket.unreviewed++;continue}
  const full=list.some(r=>v.start_s>=r.start_s-EPS&&v.end_s<=r.end_s+EPS&&
    (r.start_s<=EPS||v.start_s>r.start_s+EPS)&&(r.end_s>=d-EPS||v.end_s<r.end_s-EPS));
  if(full)bucket.eligible.push(v);else bucket.boundary.push(v);
 }
 return out;
}
function intersect(a,b){
 const m={};for(const k of TYPES){m[k]=[];let i=0,j=0;while(i<a[k].length&&j<b[k].length){
  const x=a[k][i],y=b[k][j],s=Math.max(x.start_s,y.start_s),e=Math.min(x.end_s,y.end_s);
  if(e-s>EPS)m[k].push({type:k,start_s:s,end_s:e});
  if(x.end_s<y.end_s-EPS)i++;else if(y.end_s<x.end_s-EPS)j++;else{i++;j++}
 }}
 return m;
}
function empty(){return {reviewed_seconds:0,reviewed_recordings:0,reference_events:0,predicted_events:0,reference_boundary_held:0,predicted_boundary_held:0,reference_boundary_context_held:0,predicted_boundary_context_held:0,reference_unreviewed:0,predicted_unreviewed:0,matched:0,fp:0,fn:0,start_error_sum_ms:0,end_error_sum_ms:0,iou_sum:0}}
function intersects(a,b){return Math.min(a.end_s,b.end_s)-Math.max(a.start_s,b.start_s)>EPS}
function accumulate(t,p,m,threshold,stats,symmetric=false){
 for(const k of TYPES){
  const a=t[k],b=p[k],z=stats[k],review=m[k];
  z.reviewed_seconds+=review.reduce((s,x)=>s+x.end_s-x.start_s,0);if(review.length)z.reviewed_recordings++;
  z.reference_boundary_held+=a.boundary.length;z.predicted_boundary_held+=b.boundary.length;z.reference_unreviewed+=a.unreviewed;z.predicted_unreviewed+=b.unreviewed;
  // First match complete, independently reviewable events. An otherwise
  // unmatched candidate intersecting a partially reviewed reference is not a
  // verified negative: its full extent cannot be independently judged.
  const mm=matchEvents(a.eligible,b.eligible,threshold),matchedTruth=new Set(mm.map(x=>x.truth)),matchedPrediction=new Set(mm.map(x=>x.prediction));
  const heldPred=b.eligible.filter(v=>!matchedPrediction.has(v)&&a.boundary.some(w=>intersects(v,w))).length;
  // Candidate boundary crossing must not excuse an algorithm missing a
  // fully reviewed reference. For two independent reviewers only, use a
  // symmetric rule on their shared review time.
  const heldTruth=symmetric?a.eligible.filter(v=>!matchedTruth.has(v)&&b.boundary.some(w=>intersects(v,w))).length:0;
  z.reference_boundary_context_held+=heldTruth;z.predicted_boundary_context_held+=heldPred;
  z.reference_events+=a.eligible.length-heldTruth;z.predicted_events+=b.eligible.length-heldPred;
  z.matched+=mm.length;z.fp+=b.eligible.length-mm.length-heldPred;z.fn+=a.eligible.length-mm.length-heldTruth;
  for(const x of mm){z.start_error_sum_ms+=Math.abs(x.truth.start_s-x.prediction.start_s)*1000;z.end_error_sum_ms+=Math.abs(x.truth.end_s-x.prediction.end_s)*1000;z.iou_sum+=x.iou}
 }
}
function result(z){
 const {start_error_sum_ms,end_error_sum_ms,iou_sum,...r}=z;
 const stat=(a,b)=>b?a/b:null;
 return {...r,precision:stat(r.matched,r.matched+r.fp),recall:stat(r.matched,r.matched+r.fn),f1:stat(2*r.matched,2*r.matched+r.fp+r.fn),
  boundary_start_mae_ms:stat(start_error_sum_ms,r.matched),boundary_end_mae_ms:stat(end_error_sum_ms,r.matched),mean_iou:stat(iou_sum,r.matched)};
}
function byThreshold(){return Object.fromEntries(THRESHOLDS.map(th=>[String(th),Object.fromEntries(TYPES.map(k=>[k,empty()]))]))}
function finish(x){return Object.fromEntries(Object.entries(x).map(([th,s])=>[th,Object.fromEntries(TYPES.map(k=>[k,result(s[k])]))]))}
function predictionsFromAnalysis(analysis){
 if(!analysis||!Number.isFinite(analysis.duration)||!Array.isArray(analysis.periodicMotion)||!Array.isArray(analysis.techniques))fail('Complete periodic and legacy shape analysis required');
 const out=[];
 for(const e of analysis.periodicMotion)if(e.type==='周期的音程変動候補')out.push(region({type:'periodic_motion',start_s:e.start_s,end_s:e.end_s},analysis.duration));
 for(const e of analysis.techniques){const type=({'しゃくり候補':'edge_rise','フォール候補':'edge_fall'})[e.type];if(type)out.push(region({type,start_s:e.start_s,end_s:e.end_s},analysis.duration))}
 return out; // Legacy vibrato is intentionally NOT added to periodic motion.
}
function evaluate(d){
 if(!exactKeys(d,['schema','reference_kind','records'])||d.schema!==SCHEMA||!['known','annotated'].includes(d.reference_kind)||!Array.isArray(d.records)||d.records.length>500)fail('Invalid schema/reference kind');
 const seen=new Set(),byRater=new Map(),pairs=new Map();
 for(const c of d.records){
  if(!exactKeys(c,['id','duration_s','annotations','predictions'])||!id(c.id)||seen.has(c.id)||!Number.isFinite(c.duration_s)||c.duration_s<=0||c.duration_s>3600||!Array.isArray(c.annotations)||!c.annotations.length||c.annotations.length>12)fail('Invalid recording');
  seen.add(c.id);const duration=c.duration_s,raters=new Map();
  for(const a of c.annotations){
   if(!exactKeys(a,['rater','reviewed','events'])||!id(a.rater)||raters.has(a.rater))fail('Invalid annotator');
   const m=windows(a.reviewed,duration),t=partition(a.events,m,duration,true),p=partition(c.predictions,m,duration);
   raters.set(a.rater,{m,events:a.events});
   if(!byRater.has(a.rater))byRater.set(a.rater,byThreshold());
   for(const th of THRESHOLDS)accumulate(t,p,m,th,byRater.get(a.rater)[String(th)]);
  }
  const names=[...raters.keys()].sort();
  for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
   const a=raters.get(names[i]),b=raters.get(names[j]),m=intersect(a.m,b.m),t=partition(a.events,m,duration),p=partition(b.events,m,duration);
   const key=JSON.stringify([names[i],names[j]]);if(!pairs.has(key))pairs.set(key,byThreshold());
   for(const th of THRESHOLDS)accumulate(t,p,m,th,pairs.get(key)[String(th)],true);
  }
 }
 // Do not return IDs, event-level data, private annotations or source material.
 // Rater labels are anonymized by index (only the caller has the input).
 const names=[...byRater.keys()].sort(),anon=n=>'rater_'+(names.indexOf(n)+1);
 return {schema:'reviewed-shape-evaluation-v2',reference_kind:d.reference_kind,recordings:d.records.length,
  interpretation:'reviewed shape-event agreement only; never singing quality, physiological mechanism, musical correctness, or unreviewed negatives',
  thresholds:THRESHOLDS,by_rater:Object.fromEntries(names.map(n=>[anon(n),finish(byRater.get(n))])),
  between_raters:Object.fromEntries([...pairs].map(([k,v])=>[JSON.parse(k).map(anon).join('_vs_'),finish(v)]))};
}
if(require.main===module){
 const args=process.argv.slice(2);if(args.length!==1)fail('Usage: node tests/reviewed-shape-evaluator.cjs reviewed-annotations.json');
 const stat=fs.statSync(args[0]);if(!stat.isFile()||stat.size>16*1024*1024)fail('Supply a bounded local JSON file');
 console.log(JSON.stringify(evaluate(JSON.parse(fs.readFileSync(args[0],'utf8'))),null,2));
}
module.exports={evaluate,predictionsFromAnalysis,SCHEMA,TYPES,THRESHOLDS};
