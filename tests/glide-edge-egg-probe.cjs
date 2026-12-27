'use strict';
// Compare the frozen diagnostic edge extension to a separately chosen EGG
// window in the already-authorized isolated exercise time-transform corpus.
// The original voice varies; EGG is selective period evidence, not quality
// or natural-glissando truth. Report aggregate values only.
const fs=require('node:fs'),path=require('node:path');
const {measureGlideObservation:observe,edgeContext}=require('./glide-observation-core.cjs');
const {expand}=require('./glide-edge-window-diagnostic.cjs');
const {readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{parseReference}=require('./pitch-compare.cjs');
function compare(dir,gain){
 if(![1,8].includes(gain))throw Error('Use diagnostic gain 1 or 8');
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),rows=[];
 for(const q of manifest.conditions.filter(q=>q.kind==='leading'||q.kind==='trailing')){
  const {x:raw,sr}=readWav(path.join(dir,q.id+'-mic.wav')),x=gain===1?raw:Float32Array.from(raw,v=>v*gain);
  if(x.some(v=>Math.abs(v)>1))throw Error('Would clip');
  const a=analyzePCM(x,sr),ref=parseReference(fs.readFileSync(path.join(dir,q.id+'-direct.csv'),'utf8'));
  const kind=q.kind==='leading'?'leading_reference':'trailing_reference',type=q.kind==='leading'?'しゃくり候補':'フォール候補';
  // Independent window predetermined from the injection's timing, not the
  // app candidate endpoints. Real voice variations can invalidate the EGG
  // reference measurement: do not count missing as error or failure.
  const fixed={kind,anchor_kind:'observed_endpoints',start_s:q.kind==='leading'?.04:q.start_s-.12,end_s:q.kind==='trailing'?1.56:q.end_s+.12};
  const physical=observe(ref,fixed),ctx=a.techniques.filter(e=>e.type===type).map(edgeContext).filter(Boolean).find(e=>e.start_s<=(q.start_s+q.end_s)/2&&e.end_s>=(q.start_s+q.end_s)/2);
  if(!ctx){rows.push({kind,physical});continue}
  const newCtx=expand(a,ctx,.12,true);
  rows.push({kind,physical,old:observe(a.frames,ctx,a.octaveAlternatives,a.periodicMotion),next:observe(a.frames,newCtx,a.octaveAlternatives,a.periodicMotion),oldSame:observe(ref,ctx),nextSame:observe(ref,newCtx)});
 }
 const mean=a=>a.length?a.reduce((a,b)=>a+b,0)/a.length:null;
 const measure=(rows,k,ref)=>{const p=rows.filter(r=>r[k]?.status==='measured'&&r[ref]?.status==='measured');return {common:p.length,width_mae_cent:mean(p.map(x=>Math.abs(x[k].change_cent-x[ref].change_cent))),time_mae_ms:mean(p.map(x=>1000*Math.abs(x[k].duration_10_90_s-x[ref].duration_10_90_s)))}};
 const result={};
 for(const kind of ['leading_reference','trailing_reference','all']){
  const v=rows.filter(r=>kind==='all'||r.kind===kind),common=v.filter(r=>r.old?.status==='measured'&&r.next?.status==='measured'&&r.physical.status==='measured');
  result[kind]={cases:v.length,candidates:v.filter(r=>r.old).length,physical_measured:v.filter(r=>r.physical.status==='measured').length,old_measured:v.filter(r=>r.old?.status==='measured').length,new_measured:v.filter(r=>r.next?.status==='measured').length,
   old_fixed:measure(v,'old','physical'),new_fixed:measure(v,'next','physical'),common_old_fixed:measure(common,'old','physical'),common_new_fixed:measure(common,'next','physical'),
   old_same:measure(v,'old','oldSame'),new_same:measure(v,'next','nextSame')};
 }
 return {measurement:'edge-window-eggg-reference-v1',gain,result};
}
if(require.main===module)console.log(JSON.stringify(compare(process.argv[2],Number(process.argv[3])),null,2));
module.exports={compare};
