'use strict';
// Private calibration package: fixed manual window and one independent
// pitch estimator at two settings. The shared width/time measurement is
// conditional on the fixed window, not independent segmentation or quality.
const fs=require('node:fs'),path=require('node:path');
const {verifyPackage,makeSnapshot}=require('./practice-feedback-material.cjs');
const {analyzeFile}=require('./reanalyze.cjs');
const {measureGlideObservation}=require('./glide-observation-core.cjs');
const {loadPraat}=require('./interval-review-reference.cjs');
function refObservation(series,w){
 return measureGlideObservation(series.map(p=>({t:p.t,f:p.hz>0?p.hz:null})),
  {kind:'selected_window',anchor_kind:'observed_endpoints',...w});
}
function referenceAgreement(refs,w){
 const x=refs.map(series=>refObservation(series,w));
 if(x.some(r=>r.status!=='measured')||Math.abs(x[0].change_cent-x[1].change_cent)>10||
  Math.abs(x[0].duration_10_90_s-x[1].duration_10_90_s)>.02)return null;
 return {width:x[0].change_cent,time_ms:x[0].duration_10_90_s*1000};
}
const fresh=()=>({primary:0,app_measured:0,app_advice_supported:0,reference_agreed:0,joint_measured:0,joint_advice_supported:0,
 status:{},warnings:{},width:[],time:[]});
function record(out,s,ref){
 out.primary++;const measured=s.status==='measured',supported=measured&&!s.warning;
 out.app_measured+=+measured;out.app_advice_supported+=+supported;out.reference_agreed+=+(ref!==null);
 out.status[s.status]=(out.status[s.status]??0)+1;
 for(const w of s.warning.split('、').filter(Boolean))out.warnings[w]=(out.warnings[w]??0)+1;
 if(!measured||!ref)return;
 out.joint_measured++;out.joint_advice_supported+=+supported;
 out.width.push(Math.abs(s.change_cent-ref.width));out.time.push(Math.abs(s.duration_ms-ref.time_ms));
}
function finish(out){
 const {width,time,...counts}=out;
 const stat=a=>a.length?{mean:a.reduce((n,x)=>n+x,0)/a.length,max:Math.max(...a)}:null;
 return {...counts,width_difference_cent:stat(width),time_difference_ms:stat(time)};
}
function run(dir){
 verifyPackage(dir);const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),groups={};
 for(const row of m.records.filter(r=>r.task==='glide'&&!r.repeat_of)){
  const d=path.join(dir,'blind',row.case_id),task=JSON.parse(fs.readFileSync(path.join(d,'task.json'),'utf8')),wav=path.join(d,'B.wav'),w=task.glide_window;
  if(!w)continue; // This diagnostic is for explicitly fixed windows, not quick selection.
  const s=makeSnapshot(analyzeFile(wav),{task:'glide',glide_start_s:w.start_s,glide_end_s:w.end_s}).snapshot;
  const ref=referenceAgreement([loadPraat(wav,60,1600),loadPraat(wav,90,800)],w);
  // These labels are derived from the frozen calibration descriptors, not F0.
  const group=task.context.startsWith('元の単母音に人工的な時間変換')?'artificial_time_map':
   task.context.startsWith('元の課題は')?'natural_boundary':'other_fixed_window';
  record(groups[group]??=fresh(),s,ref);
 }
 if(!Object.keys(groups).length)throw Error('No primary glide controls');
 return {scope:'fixed windows; no natural-glide truth or technique assessment',reference:'one Praat AC estimator at two settings; measured width agrees within 10 cents, time within 20 ms; not physical truth',groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,finish(v)]))};
}
if(require.main===module){try{if(process.argv.length!==3)throw Error('Usage');console.log(JSON.stringify(run(process.argv[2]),null,2))}catch{console.error('Private glide reference diagnostic failed; check fixed package and pinned Praat dependency');process.exitCode=1}}
module.exports={referenceAgreement,record,finish,fresh,run};
