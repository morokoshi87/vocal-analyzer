'use strict';
// Aggregate-only diagnostic for a PRIVATE, verified separated two-note
// calibration package. Praat is an independent estimator, not physical or
// pedagogical truth. Never write per-case traces or source data to the repo.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {verifyPackage,app}=require('./practice-feedback-material.cjs');
const {analyzeFile}=require('./reanalyze.cjs'),{measureIntervalPractice,parseNote}=require('./interval-practice-probe.cjs');
const STEP=.01,MAX_REFERENCE_DISAGREEMENT=10;
const median=a=>{if(!a.length)return null;const b=[...a].sort((x,y)=>x-y),n=b.length;return (b[(n-1)>>1]+b[n>>1])/2};
const cents=(hz,target)=>1200*Math.log2(hz/target);
function referenceNote(frames,window,target,phase){
 const d=window.end_s-window.start_s,a=window.start_s+(phase==='middle'?d*.25:0),b=window.end_s-(phase==='middle'?d*.25:0);
 const voiced=frames.filter(f=>f.t>=a&&f.t<b&&Number.isFinite(f.hz)&&f.hz>0).map(f=>cents(f.hz,target));
 const coverage=Math.min(1,voiced.length*STEP/(b-a));
 return {coverage,median:coverage>=.8?median(voiced):null};
}
function referencePair(refs,task,phase){
 const notes=[['first',task.target_note],['second',task.second_target_note]].map(([key,note])=>{
  const w=task.interval_windows[key],r=refs.map(f=>referenceNote(f,w,parseNote(note),phase));
  return r.every(n=>n.median!==null)&&Math.abs(r[0].median-r[1].median)<=MAX_REFERENCE_DISAGREEMENT?r[0].median:null;
 });
 return {notes,stable:notes.every(n=>n!==null),error:notes.every(n=>n!==null)?notes[1]-notes[0]:null};
}
function checkedPraatRows(rows){
 let previous=-Infinity;
 if(!Array.isArray(rows))throw Error('Invalid reference output');
 return rows.map(row=>{if(!Array.isArray(row)||row.length!==2)throw Error('Invalid reference row');
  const [t,hz]=row;if(!Number.isFinite(t)||t<=previous||!Number.isFinite(hz)||hz<0)throw Error('Invalid reference row');previous=t;return {t,hz};
 });
}
function loadPraat(wav,floor,ceiling){
 const output=execFileSync('python',[path.join(__dirname,'praat-reference.py'),wav,'--floor',String(floor),'--ceiling',String(ceiling)],{encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','ignore']});
 const lines=output.trim().split(/\r?\n/);
 if(lines.shift()!=='time_s,f0_hz')throw Error('Invalid reference output');
 return checkedPraatRows(lines.map(line=>line.split(',').map(Number)));
}
function loadPraatBatch(queries){
 if(!Array.isArray(queries)||queries.length<1||queries.length>256)throw Error('Invalid local reference queries');
 const output=execFileSync('python',[path.join(__dirname,'praat-reference-batch.py')],{input:JSON.stringify(queries),encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,stdio:['pipe','pipe','ignore']});
 const rows=JSON.parse(output);
 if(!Array.isArray(rows)||rows.length!==queries.length)throw Error('Missing batched reference');
 return rows.map(checkedPraatRows);
}
function measure(a,t,phase){
 const w=t.interval_windows;
 a.targetIntervalPractice=measureIntervalPractice(a.frames,{first:{...w.first,target_hz:parseNote(t.target_note)},second:{...w.second,target_hz:parseNote(t.second_target_note)},
  duration_s:a.duration,hop_s:a.hopSamples/a.sampleRate,phase},a.octaveAlternatives,a.periodicMotion);
 const range=app.intervalWindow(a),s=range&&app.interval(a,{...range,duration_s:range.end_s-range.start_s});
 if(!s)throw Error('Interval snapshot absent');
 return s;
}
const fresh=()=>({primary:0,app_paired:0,app_advice_supported:0,reference_stable:0,joint_paired:0,joint_advice_supported:0,warning_counts:{},intervalDiff:[],noteDiff:[],nominalError:[]});
function record(out,s,r){
 out.primary++;out.app_paired+=+s.paired;out.app_advice_supported+=+(s.paired&&!s.warning&&!s.common_shift);
 out.reference_stable+=+r.stable;
 for(const n of [s.first,s.second])for(const w of n.warning.split('、').filter(Boolean))out.warning_counts[w]=(out.warning_counts[w]??0)+1;
 if(!s.paired||!r.stable)return;
 out.joint_paired++;out.joint_advice_supported+=+(!s.warning&&!s.common_shift);
 out.intervalDiff.push(Math.abs(s.interval_error_cent-r.error));
 out.noteDiff.push(Math.abs(s.first.error_cent-r.notes[0]),Math.abs(s.second.error_cent-r.notes[1]));
 out.nominalError.push(Math.abs(s.interval_error_cent));
}
function finish(out){
 const {intervalDiff,noteDiff,nominalError,...counts}=out;
 return {...counts,interval_difference_median_cent:median(intervalDiff),interval_difference_max_cent:intervalDiff.length?Math.max(...intervalDiff):null,
  individual_note_difference_max_cent:noteDiff.length?Math.max(...noteDiff):null,nominal_interval_error_max_cent:nominalError.length?Math.max(...nominalError):null};
}
function run(dir){
 verifyPackage(dir);const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),groups={};
 for(const row of m.records.filter(r=>!r.repeat_of&&r.task==='interval')){
  const folder=path.join(dir,'blind',row.case_id),t=JSON.parse(fs.readFileSync(path.join(folder,'task.json'),'utf8')),wav=path.join(folder,'B.wav');
  // Both windows remain fixed independently of app F0. Both phase
  // diagnostics are reported; neither is chosen after seeing the results.
  const a=analyzeFile(wav),refs=[loadPraat(wav,60,1600),loadPraat(wav,90,800)];
  for(const phase of ['whole','middle']){
   const key=row.stratum+':'+phase,out=groups[key]??=fresh();
   record(out,measure(a,t,phase),referencePair(refs,t,phase));
  }
 }
 if(!Object.keys(groups).length)throw Error('No primary interval controls');
 return {scope:'separated exercises; not natural transitions or quality assessment',reference:'two settings of one Praat AC estimator; 80% support and <=10cent median agreement; not truth',groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,finish(v)]))};
}
if(require.main===module){try{if(process.argv.length!==3)throw Error('Usage');console.log(JSON.stringify(run(process.argv[2]),null,2))}catch{console.error('Private interval reference diagnostic failed; check package and local pinned Praat dependency');process.exitCode=1}}
module.exports={referenceNote,referencePair,record,finish,fresh,run,loadPraat,loadPraatBatch};
