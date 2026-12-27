'use strict';
// Optional local diagnostic: fixed, user-specified ranges in legal isolated exercises.
// Manifest is a JSON array of {group,id,a,b,first_end,second_start,end,path}.
// First range begins at 0; second begins at second_start. All times are seconds.
// Never download recordings here. No individual recording or F0 series in output.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {analyzeFile}=require('./reanalyze.cjs'),{measureIntervalPractice,parseNote}=require('./interval-practice-probe.cjs');
const {newIntervalHistoryEntry,intervalRepeatSummary,intervalHistoryGroups,mergeIntervalHistory,INTERVAL_HISTORY_SCHEMA}=require('./interval-history-probe.cjs');
const [manifestFile,python='python3']=process.argv.slice(2);
if(!manifestFile)throw Error('Usage: node tests/interval-repeat-compare.cjs /local/manifest.json [python3]');
const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
if(!Array.isArray(manifest)||!manifest.length||manifest.length>500)throw Error('Invalid local manifest');
const entries={app:[],floor60:[],floor40:[]},seen=new Set();
for(const x of manifest){
 if(typeof x.id!=='string'||!x.id||seen.has(x.id)||typeof x.group!=='number'||!Number.isSafeInteger(x.group)||typeof x.path!=='string')throw Error('Invalid or duplicate trial');
 seen.add(x.id);
 const file=path.resolve(path.dirname(manifestFile),x.path);
 const {streams}=JSON.parse(cp.execFileSync('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-select_streams','a:0','-show_entries','stream=sample_rate','-of','json',file],{encoding:'utf8'}));
 const sr=Number(streams[0]?.sample_rate);
 const app=analyzeFile(file);
 if(Math.abs(app.duration-x.end)>1e-4)throw Error('Manifest end differs from decoded duration');
 const refs=[60,40].map(floor=>{
  const raw=cp.execFileSync(python,[path.join(__dirname,'praat-reference.py'),file,'--floor',String(floor)],{encoding:'utf8',stdio:['ignore','pipe','ignore']});
  const frames=raw.trim().split('\n').slice(1).map(line=>{const [t,f]=line.split(',').map(Number);return {t,f:f||null}});
  return {algorithm:'Praat-AC-floor'+floor,sampleRate:sr,hopSamples:sr*.01,sensitivity:.005,frames,duration:x.end};
 });
 for(const phase of ['whole','middle']){
  for(const [name,raw] of [['app',app],['floor60',refs[0]],['floor40',refs[1]]]){
   const task={first:{target_hz:parseNote(x.a),start_s:0,end_s:x.first_end},second:{target_hz:parseNote(x.b),start_s:x.second_start,end_s:x.end},hop_s:raw.hopSamples/raw.sampleRate,duration_s:x.end,phase};
   const off={...raw,targetIntervalPractice:measureIntervalPractice(raw.frames,task,raw.octaveAlternatives,raw.periodicMotion)};
   // Different phases are diagnostic measurements, not duplicate saves from one recording.
   const entry=newIntervalHistoryEntry(off,x.id+'-'+phase,'fixed pair group '+x.group,new Date('2026-01-01'));
   entries[name].push(entry);
  }
 }
}
const result={};
for(const [kind,all] of Object.entries(entries)){
 const stored=JSON.parse(JSON.stringify({schema:INTERVAL_HISTORY_SCHEMA,entries:all}));
 const restored=mergeIntervalHistory([],stored);assert.deepEqual(restored.entries,all);
 result[kind]=[...intervalHistoryGroups(restored.entries).values()].map(group=>({group:group[0].condition_key,target:[group[0].first.target_hz,group[0].second.target_hz],phase:group[0].phase,...intervalRepeatSummary(group)}));
}
const aggregate=[];
for(const source of ['floor60','floor40'])for(const phase of ['whole','middle']){
 const a=result.app.filter(x=>x.phase===phase),b=result[source].filter(x=>x.phase===phase);
 const report={source,phase,groups:a.length,app_paired:a.reduce((s,x)=>s+x.paired_count,0),reference_paired:b.reduce((s,x)=>s+x.paired_count,0)};
 for(const note of ['first','second','interval']){
  report[note]={};
  for(const k of ['signed_mean_cent','mean_abs_center_error_cent','sample_sd_cent']){
   const pairs=a.map(x=>[x[note][k],b.find(y=>y.group===x.group&&JSON.stringify(y.target)===JSON.stringify(x.target))?.[note][k]]).filter(([v,w])=>Number.isFinite(v)&&Number.isFinite(w));
   report[note][k]={groups:pairs.length,mae_cent:pairs.length?pairs.reduce((s,[v,w])=>s+Math.abs(v-w),0)/pairs.length:null};
  }
 }
 aggregate.push(report);
}
console.log(JSON.stringify({duration_s:manifest.reduce((s,x)=>s+x.end,0),aggregate,group_summaries:result},null,2));
