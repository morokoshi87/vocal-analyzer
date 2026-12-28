'use strict';
// Aggregate-only verification for private separated, isolated vowel controls.
// The known concatenation boundaries are a fixed measurement comparison,
// never natural note-boundary or expert-quality ground truth.
const fs=require('node:fs'),path=require('node:path');
const {verifyPackage,app}=require('./practice-feedback-material.cjs'),{analyzeFile}=require('./reanalyze.cjs');
const {measureIntervalPractice}=require('./interval-practice-probe.cjs'),{parseNote}=require('./target-practice-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const i=html.indexOf('// BEGIN QUICK INTERVAL SUPPORT'),j=html.indexOf('// END QUICK INTERVAL SUPPORT',i);
if(i<0||j<=i)throw Error('Quick support unavailable');
const select=new Function(html.slice(i,j)+'\nreturn quickIntervalRanges')();
const fresh=()=>({primary:0,selected:0,paired:0,supported:0,periodic_only:0,all_observed_included:0,group_status:{},max_boundary_difference_s:null,max_interval_difference_cent:null});
function update(out,analysis,t){
 out.primary++;
 const q=select(analysis);out.group_status[q.reason]=(out.group_status[q.reason]??0)+1;
 if(!q.ranges)return;
 out.selected++;
 const [a,b]=q.ranges,win=t.interval_windows;
 out.all_observed_included+=+analysis.frames.filter(p=>p.f>0).every(p=>q.ranges.some(w=>p.t>=w.start_s&&p.t<=w.end_s));
 const diff=Math.max(...q.ranges.flatMap((r,i)=>['start_s','end_s'].map(k=>Math.abs(r[k]-[win.first,win.second][i][k]))));
 out.max_boundary_difference_s=Math.max(out.max_boundary_difference_s??0,diff);
 const task=(first,second)=>({first:{...first,target_hz:parseNote(t.target_note)},second:{...second,target_hz:parseNote(t.second_target_note)},
  duration_s:analysis.duration,hop_s:analysis.hopSamples/analysis.sampleRate,phase:'whole'});
 const measure=(first,second)=>measureIntervalPractice(analysis.frames,task(first,second),analysis.octaveAlternatives,analysis.periodicMotion);
 const fixed=measure(win.first,win.second);analysis.targetIntervalPractice=measure(a,b);
 const w=app.intervalWindow(analysis),snap=w&&app.interval(analysis,{...w,duration_s:w.end_s-w.start_s});
 if(!snap)throw Error('Actual snapshot unavailable');
 out.paired+=+snap.paired;out.supported+=+(snap.paired&&!snap.warning);
 const warnings=[snap.first.warning,snap.second.warning],only='周期変動の参考区間と重なる';
 out.periodic_only+=+(snap.paired&&!snap.common_shift&&warnings.includes(only)&&warnings.every(x=>x===''||x===only));
 if(snap.paired&&fixed.signed_interval_error_cent!==null)out.max_interval_difference_cent=Math.max(out.max_interval_difference_cent??0,Math.abs(snap.interval_error_cent-fixed.signed_interval_error_cent));
}
function run(dirs){
 const result={};
 for(const dir of dirs){
  verifyPackage(dir);
  const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  for(const r of m.records.filter(r=>r.task==='interval'&&!r.repeat_of)){
   const p=path.join(dir,'blind',r.case_id),t=JSON.parse(fs.readFileSync(path.join(p,'task.json'),'utf8'));
   const gap=t.interval_windows.second.start_s-t.interval_windows.first.end_s,key=gap.toFixed(2)+':'+r.stratum;
   update(result[key]??=fresh(),analyzeFile(path.join(p,'B.wav')),t);
  }
 }
 return {scope:'same-singer isolated notes joined with explicit silence; fixed windows; not a natural transition',groups:result};
}
if(require.main===module){try{if(process.argv.length<3)throw Error('Usage');console.log(JSON.stringify(run(process.argv.slice(2)),null,2))}catch{console.error('Private quick interval diagnostic failed; check verified local packages');process.exitCode=1}}
module.exports={run,update,fresh};
