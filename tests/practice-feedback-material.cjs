'use strict';
// Local research material preparation. Only authorized isolated exercises
// already held locally. Never downloads, uploads, or stores material in the repo.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const {analyzeFile}=require('./reanalyze.cjs'),{measureTargetPractice,parseNote}=require('./target-practice-probe.cjs');
const {measureCycles}=require('./periodic-cycle-probe.cjs');
const {measureIntervalPractice}=require('./interval-practice-probe.cjs');
const {measureGlideObservation,manualGlideContext}=require('./glide-observation-core.cjs');
const {SCHEMAS,FOCUS,validateBundle}=require('./practice-feedback-review.cjs');
const repo=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(repo,'index.html'),'utf8');
const SCHEMA='practice-feedback-material-spec-v1';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const jsonHash=x=>hash(JSON.stringify(x));
const appHash=hash(html),version=html.match(/<title>Vocal Analyzer (\d+\.\d+\.\d+)<\/title>/)?.[1];
if(!version)throw Error('App version unavailable');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);if(x<0||y<=x)throw Error('App source boundary changed');return html.slice(x,y)};
const block=k=>between('// BEGIN '+k,'// END '+k);
// Execute the actual app's snapshot, next-focus and render functions, not
// a separately maintained translation or handwritten reproduction of advice.
const app=new Function([
 between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),block('PERIODIC PRACTICE'),block('GLIDE OBSERVATION'),block('TARGET PRACTICE'),
 ...['CLIP TARGET SNAPSHOT','CLIP PERIODIC SNAPSHOT','CLIP GLIDE SNAPSHOT','CLIP INTERVAL SNAPSHOT','PRACTICE NEXT FOCUS','QUICK PRACTICE SUPPORT','QUICK INTERVAL SUPPORT','QUICK PERIODIC SUPPORT','QUICK GLIDE SUPPORT'].map(block),
 `return {target:clipTargetSnapshot,periodic:clipPeriodicSnapshot,glide:clipGlideSnapshot,interval:clipIntervalSnapshot,intervalWindow:clipIntervalWindow,periodicSelect:quickPeriodicSelection,periodicOptions:quickPeriodicOptions,periodicSupported:quickPeriodicSupported,renderQuickPeriodic(note,selection,snapshot,key,labels,disclaimer,analysis){
 const focus=key.endsWith('_width')?'width':'rate';
 const choosing=selection.reason==='multiple'&&quickPeriodicOptions(analysis).length>0,action=quickPeriodicAction(snapshot,focus,note,choosing?'multiple':null),state=quickPeriodicSupported(snapshot,focus)?'single':'held';
 const controls=[action.kind==='rate'?labels.rate:'',labels.listen,!['rate','choose'].includes(action.kind)&&note?labels.repeat:''];
 return {status:state,text:[action.outcome,'ここで今回の練習を終えて大丈夫です。','続ける場合のヒント（任意）',action.text,...controls,choosing?'調べる区間を選ぶ':'測った内容',quickPeriodicResultText(snapshot,focus,note,selection.reason)].filter(Boolean).join('\\n'),guide_hint:[quickPeriodicScope(selection),labels.details,disclaimer].filter(Boolean).join('\\n')};
 },intervalRanges:quickIntervalRanges,renderQuickInterval(plan,selection,snapshot,labels,disclaimer){
 const action=quickIntervalAction(snapshot),state=practiceNextFocus('interval:spacing',null,snapshot).status;
 return {status:state,text:[action.outcome,'ここで今回の練習を終えて大丈夫です。','続ける場合のヒント（任意）',action.text,...labels,'測った内容',quickIntervalResultText(snapshot,plan,selection.reason)].filter(Boolean).join('\\n'),guide_hint:[quickIntervalScope(selection),disclaimer].filter(Boolean).join('\\n')};
 },glideSelect:quickGlideSelection,glideSnap:quickGlideSnapshot,glideEnds:quickGlideEndpoints,glideWindows:quickGlideEndpointWindows,glideCue:quickGlideEndpointCue,glideAction:quickGlideAction,
 renderQuickGlide(plan,selection,snapshot,endpoints,labels,disclaimer){
 const action=quickGlideAction(snapshot,endpoints);
 const state=['glide:width','glide:time'].every(k=>practiceNextFocus(k,null,snapshot)?.status==='single')?'single':'held';
 return {status:state,text:[action.outcome,'ここで今回の練習を終えて大丈夫です。','続ける場合のヒント（任意）',action.text,...(plan?labels:labels.slice(0,1)),'測った内容',quickGlideResultText(snapshot,plan,selection.reason,endpoints)].filter(Boolean).join('\\n'),guide_hint:[quickGlideScope(selection),disclaimer].filter(Boolean).join('\\n')};
 },render(key,a,b,sameRecording){
 const nodes={clipFocusSelect:{value:key},clipFocusStatus:{},guideFocusHint:{}},$=id=>nodes[id];
 const recordedBlob={},clipReference=a?{measurement:a,blob:sameRecording?recordedBlob:{}}:null,clipState=null,captureIssue='',guideBusy=()=>false;
 ${between('function refreshClipFocus(','function refreshClipControls(').trim()}
 refreshClipFocus(b?.kind?null:b,b?.kind==='periodic'?b:null,b?.kind==='glide'?b:null,b?.kind==='interval'?b:null);
 const x=practiceNextFocus(key,a,b,sameRecording);
 return {status:x.status,text:nodes.clipFocusStatus.textContent,guide_hint:nodes.guideFocusHint.textContent};
 },renderQuick(key,note,analysis,snapshot,labels,disclaimer){
 const nodes={},$=id=>nodes[id]??(nodes[id]={style:{},value:''});
 $('quickFocus').value=key;$('quickMode').value='single';
 const sessionId='local-replay',recordedBlob={},offlineResult=analysis,sessionMeta={practicePlan:analysis.practicePlan},quickOperation='',quickMessage='',quickPrevious=null,running=false,captureIssue='',recordedPitchDisplayMode=null,quickRetainedSession=null,readPracticeFeedbackMode=()=> 'visible';
 const quickResultState={session:sessionId,analysis,measurement:analysis.targetPractice,snapshot,note,scope:'',displayMode:recordedPitchDisplayMode,simpleDisplayMode:null,proposal:quickDetectedRange(analysis,snapshot)};
 const guideBusy=()=>false,quickPlan=()=>({}),quickResultValid=()=>true;
 ${block('QUICK HISTORY UI')}
 ${block('QUICK RESULT TONE')}
 ${between('function quickReviewBand(',"for(const prefix of ['quick','quickPair','quickPeriodic'])").trim()}
 ${between('function quickStatusText(','function quickSetNote(').trim()}
 refreshQuickPractice();
 const controls=['quickRepeat','quickReviewListen','quickUseDetected','quickRetryHigh'].filter(id=>!$(id).hidden&&!$(id).disabled).map(id=>labels[id]);
 const state=practiceNextFocus(key,null,snapshot).status;
 return {status:state,text:[$('quickOutcome').textContent,'ここで今回の練習を終えて大丈夫です。','続ける場合のヒント（任意）',$('quickNextText').textContent,...controls,'測った内容',$('quickResult').textContent].filter(Boolean).join('\\n'),guide_hint:[
  !$('quickSensitivityNote').hidden?$('quickSensitivityNote').textContent:'',disclaimer].filter(Boolean).join('\\n')};
 }}`
].join('\n'))();
const quickLabels=Object.fromEntries(['quickReviewListen','quickUseDetected','quickRetryHigh','quickRepeat'].map(id=>{
 const label=html.match(new RegExp('<button id="'+id+'"[^>]*>([^<]+)</button>'))?.[1];
 if(!label)throw Error('Quick button unavailable');return [id,label];
}));
// The always-visible disclaimer is distinct from the optional unit guide.
function quickDisclaimerFor(prefix){
 const notice=html.match(new RegExp('<p id="'+prefix+'ResultNotice"[^>]*>(.*?)</p>'))?.[1]?.replace(/<br>/g,'\n');
 const help=html.match(new RegExp('<details id="'+prefix+'UnitHelp"[^>]*><summary[^>]*>([^<]+)</summary>'))?.[1];
 if(!notice||!help)throw Error('Quick disclosure unavailable: '+prefix);
 return help+'（必要に応じて開く）\n'+notice;
}
const quickDisclaimer=quickDisclaimerFor('quick');
const pairLabels=['quickPairReviewListen','quickPairRepeat'].map(id=>{
 const label=html.match(new RegExp('<button id="'+id+'"[^>]*>([^<]+)</button>'))?.[1];
 if(!label)throw Error('Quick pair button unavailable');return label;
});
const pairDisclaimer=quickDisclaimerFor('quickPair');
const periodicLabels=Object.fromEntries([['rate','quickPeriodicShowRate'],['listen','quickPeriodicReviewListen'],['repeat','quickPeriodicRepeat'],['details','quickPeriodicDetails']].map(([k,id])=>{
 const label=html.match(new RegExp('<button id="'+id+'"[^>]*>([^<]+)</button>'))?.[1];
 if(!label)throw Error('Quick periodic button unavailable');return [k,label];
}));
const periodicDisclaimer=quickDisclaimerFor('quickPeriodic');
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v)&&!/[\s]/.test(v);
const inside=(base,p)=>p===base||p.startsWith(base+path.sep);
const fail=s=>{throw Error(s)};
const save=(file,v)=>fs.writeFileSync(file,JSON.stringify(v,null,2)+'\n',{mode:0o600,flag:'wx'});
function sourceAt(root,relative){
 if(typeof relative!=='string'||!relative||path.isAbsolute(relative)||!/^.+\.wav$/i.test(relative))fail('Expected relative local WAV path');
 const p=fs.realpathSync(path.resolve(root,relative));
 if(!inside(root,p)||inside(repo,p)||!fs.statSync(p).isFile()||fs.statSync(p).size>32*1024*1024)fail('Invalid local source');
 return p;
}
function cropPCM(file,out,start,end,gain){
 // A new local study stimulus, not a copy of identity-bearing WAV metadata.
 // Preserve first channel, sample rate, and amplitude except explicit gain.
 execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-ss',String(start),'-i',file,
  '-t',String(end-start),'-map','0:a:0','-vn','-sn','-dn','-map_metadata','-1','-map_chapters','-1',
  '-af','pan=mono|c0=c0,volume='+gain,'-c:a','pcm_s16le','-n',out],{stdio:['ignore','pipe','pipe'],timeout:30000});
}
function crop(file,out,start,end,gain){
 cropPCM(file,out,start,end,gain);
 const analysis=analyzeFile(out);
 if(Math.abs(analysis.duration-(end-start))>.004)fail('Source interval does not match declared duration');
 return analysis;
}
// A deliberately separated two-note measurement control, not a natural
// transition or a performance of any song. Both original source hashes
// are checked for leakage before material creation. No source WAV retained.
function intervalStimulus(first,second,out,r){
 const a=out+'.first.wav',b=out+'.second.wav';
 try{
  cropPCM(first,a,r.start_s,r.end_s,r.gain);
  cropPCM(second,b,r.second_start_s,r.second_end_s,r.second_gain);
  function info(file){
   const q=JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-select_streams','a:0','-show_entries','stream=sample_rate,duration','-of','json',file],{encoding:'utf8',timeout:30000})).streams[0];
   const rate=Number(q.sample_rate),duration=Number(q.duration);
   if(!Number.isInteger(rate)||rate<8000||rate>192000||!Number.isFinite(duration)||duration<.1)fail('Invalid PCM metadata');
   return {rate,duration};
  }
  const ia=info(a),ib=info(b);
  if(ia.rate!==ib.rate||Math.abs(ia.duration-(r.end_s-r.start_s))>.004||Math.abs(ib.duration-(r.second_end_s-r.second_start_s))>.004)fail('Source windows must match and use the same rate');
  const gap=Math.round(r.gap_s*ia.rate)/ia.rate;
  execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',a,'-i',b,
   '-filter_complex','[0:a]apad=pad_dur='+gap+'[lead];[lead][1:a]concat=n=2:v=0:a=1[out]',
   '-map','[out]','-map_metadata','-1','-c:a','pcm_s16le','-n',out],{stdio:['ignore','pipe','pipe'],timeout:30000});
  const analysis=analyzeFile(out),duration=analysis.duration,secondStart=ia.duration+gap;
  if(Math.abs(duration-(secondStart+ib.duration))>.004)fail('Unexpected joined stimulus length');
  const firstTask={target_hz:parseNote(r.target_note),start_s:0,end_s:ia.duration};
  const secondTask={target_hz:parseNote(r.second_target_note),start_s:secondStart,end_s:duration};
  const windows={first:{start_s:0,end_s:firstTask.end_s},second:{start_s:secondStart,end_s:duration},phase:r.phase};
  const selection=r.surface==='quickInterval'?app.intervalRanges(analysis):null;
  if(selection&&!selection.ranges)return {snapshot:null,range:null,analysis,windows,selection};
  const tasks=selection?selection.ranges.map((w,i)=>({...w,target_hz:[firstTask,secondTask][i].target_hz})):[firstTask,secondTask];
  analysis.targetIntervalPractice=measureIntervalPractice(analysis.frames,{first:tasks[0],second:tasks[1],duration_s:duration,
   hop_s:analysis.hopSamples/analysis.sampleRate,phase:r.phase},analysis.octaveAlternatives,analysis.periodicMotion);
  const w=app.intervalWindow(analysis),range=w?{...w,duration_s:w.end_s-w.start_s}:null;
  const snapshot=range?app.interval(analysis,range):null;
  if(!snapshot)fail('Interval snapshot unavailable');
  return {snapshot,range,analysis,windows,selection};
 }finally{fs.rmSync(a,{force:true});fs.rmSync(b,{force:true})}
}
function makeSnapshot(analysis,row){
 const whole={start_s:0,end_s:analysis.duration,duration_s:analysis.duration};
 if(row.task==='target'){
  const target_hz=parseNote(row.target_note);
  // Original data's instructed note is externally declared for this review,
  // not a prospective plan recorded in this app.
  analysis.targetPractice=measureTargetPractice(analysis.frames,{...whole,target_hz,intent:row.intent,hop_s:analysis.hopSamples/analysis.sampleRate});
  return {snapshot:app.target(analysis,whole),range:whole,analysis};
 }
 if(row.surface==='quickGlide'){
  const plan=glidePlan(row.reference_notes),selection=app.glideSelect(analysis);
  const snapshot=app.glideSnap(analysis,selection),endpoints=app.glideEnds(analysis,selection,plan);
  if(selection.range&&!snapshot)fail('Quick glide snapshot unavailable');
  return {snapshot,range:selection.range,selection,endpoints,plan,analysis};
 }
 if(row.task==='glide'){
  // The evaluation window is explicitly specified before any F0 analysis,
  // relative to the actual cropped stimulus (never an app-selected candidate).
  const context=manualGlideContext(row.glide_start_s,row.glide_end_s,analysis.duration);
  const range={start_s:context.start_s,end_s:context.end_s,duration_s:context.end_s-context.start_s};
  analysis.glideObservation={source_id:'manual',...measureGlideObservation(analysis.frames,context,analysis.octaveAlternatives,analysis.periodicMotion)};
  const snapshot=app.glide(analysis,range);
  if(!snapshot)fail('Glide snapshot unavailable');
  return {snapshot,range,analysis};
 }
 if(row.surface==='quickPeriodic'){
  const selection=app.periodicSelect(analysis);
  if(!selection.range)return {snapshot:null,range:null,selection,analysis};
  analysis.periodicCycleDetail={event_index:selection.index,...measureCycles(analysis.frames,analysis.periodicMotion[selection.index])};
  const snapshot=app.periodic(analysis,selection.range);
  if(!snapshot)fail('Quick periodic snapshot unavailable');
  return {snapshot,range:selection.range,selection,analysis};
 }
 // Blind stimulus was selected first. Only actual app candidates are used.
 // Selection is deterministic: longest wholly contained candidate, earliest tie.
 const e=analysis.periodicMotion.filter(q=>q.start_s>=0&&q.end_s<=analysis.duration+1e-7)
  .sort((a,b)=>(b.end_s-b.start_s)-(a.end_s-a.start_s)||a.start_s-b.start_s)[0];
 if(!e)return {snapshot:null,range:null};
 analysis.periodicCycleDetail=measureCycles(analysis.frames,e);
 const w=analysis.periodicCycleDetail.window;
 const r={start_s:w.start_s,end_s:w.end_s,duration_s:w.end_s-w.start_s};
 return {snapshot:app.periodic(analysis,r),range:r};
}
function validGlideNotes(notes){
 if(notes===null)return true;
 if(!Array.isArray(notes)||notes.length!==2||notes.some(n=>typeof n!=='string'))return false;
 try{return Number.isFinite(parseNote(notes[0]))&&Number.isFinite(parseNote(notes[1]))&&parseNote(notes[0])!==parseNote(notes[1])}catch{return false}
}
function glidePlan(notes){
 if(!validGlideNotes(notes))fail('Invalid glide reference notes');
 return notes===null?null:{first_note:notes[0],second_note:notes[1]};
}
function validateRow(r){
 const keys=['case_id','singer_group','source_group','split','task','stratum','focus_key','context','target_note','intent','file','start_s','end_s','gain','compare_original'];
 const glideKeys=['glide_start_s','glide_end_s'];
 const intervalKeys=['second_file','second_start_s','second_end_s','second_target_note','second_gain','gap_s','phase'];
 if(!(r.task==='interval'?(exact(r,[...keys,...intervalKeys])||exact(r,[...keys,...intervalKeys,'surface'])):r.task==='glide'?(exact(r,[...keys,...glideKeys])||exact(r,[...keys,'surface','reference_notes'])):exact(r,keys)||exact(r,[...keys,'surface'])||exact(r,[...keys,'surface','reference_note']))||!id(r.case_id)||!id(r.singer_group)||!id(r.source_group)||!['development','holdout'].includes(r.split)||
  !['target','periodic','interval','glide'].includes(r.task)||!['representative','boundary'].includes(r.stratum)||typeof r.focus_key!=='string'||!Object.hasOwn(FOCUS,r.focus_key)||!FOCUS[r.focus_key].startsWith(r.task+':')||
  typeof r.context!=='string'||!r.context.trim()||r.context.length>500||typeof r.file!=='string'||
  !Number.isFinite(r.start_s)||!Number.isFinite(r.end_s)||r.start_s<0||r.end_s-r.start_s<.1||r.end_s-r.start_s>15||
  !Number.isFinite(r.gain)||r.gain<=0||r.gain>1||typeof r.compare_original!=='boolean'||r.compare_original&&r.gain===1)fail('Invalid preparation row');
 if(Object.hasOwn(r,'surface')&&!((r.surface==='quick'&&r.task==='target'&&r.intent==='direct'&&!r.compare_original)||
  (r.surface==='quickInterval'&&r.task==='interval'&&r.phase==='whole'&&!r.compare_original&&r.focus_key==='interval:spacing')||
  (r.surface==='quickPeriodic'&&r.task==='periodic'&&!r.compare_original&&['periodic:crest_rate','periodic:crest_width'].includes(r.focus_key)&&
   Object.hasOwn(r,'reference_note')&&(r.reference_note===null||typeof r.reference_note==='string'&&Number.isFinite(parseNote(r.reference_note))))||
  (r.surface==='quickGlide'&&r.task==='glide'&&!r.compare_original&&Object.hasOwn(r,'reference_notes')&&validGlideNotes(r.reference_notes))))fail('Invalid quick study surface');
 if(Object.hasOwn(r,'reference_note')&&r.surface!=='quickPeriodic'||Object.hasOwn(r,'reference_notes')&&r.surface!=='quickGlide')fail('Unexpected reference note');
 if(r.task==='target'){
  if(typeof r.target_note!=='string'||!['steady','direct'].includes(r.intent)||!Number.isFinite(parseNote(r.target_note)))fail('Invalid target task');
 }else if(r.task==='interval'){
  if(r.intent!==null||r.compare_original||typeof r.target_note!=='string'||typeof r.second_target_note!=='string'||
   !Number.isFinite(parseNote(r.target_note))||!Number.isFinite(parseNote(r.second_target_note))||
   typeof r.second_file!=='string'||r.second_file===r.file||
   !Number.isFinite(r.second_start_s)||!Number.isFinite(r.second_end_s)||r.second_start_s<0||r.second_end_s-r.second_start_s<.1||r.second_end_s-r.second_start_s>15||
   !Number.isFinite(r.second_gain)||r.second_gain<=0||r.second_gain>1||
   !Number.isFinite(r.gap_s)||r.gap_s<.1||r.gap_s>2||!['whole','middle'].includes(r.phase))fail('Invalid separated two-note task');
 }else if(r.task==='glide'){
  if(r.target_note!==null||r.intent!==null||r.surface!=='quickGlide'&&(![r.glide_start_s,r.glide_end_s].every(Number.isFinite)||
   r.glide_start_s<0||r.glide_end_s-r.glide_start_s<.05||r.glide_end_s>r.end_s-r.start_s+1e-8))fail('Invalid fixed glide observation window');
 }else if(r.target_note!==null||r.intent!==null)fail('Periodic task must not invent a numeric goal');
}
function prepare(spec,sourceRoot,outRoot){
 const source=fs.realpathSync(sourceRoot),parent=fs.realpathSync(path.dirname(path.resolve(outRoot))),out=path.join(parent,path.basename(path.resolve(outRoot)));
 if(inside(repo,source)||inside(repo,out)||inside(source,out)||inside(out,source)||fs.existsSync(out))fail('Use a new private directory outside repository and source');
 if(!exact(spec,['schema','records'])||spec.schema!==SCHEMA||!Array.isArray(spec.records)||!spec.records.length||spec.records.length>100)fail('Invalid preparation specification');
 const rows=new Map(),primary=new Map(),sourceGroups=new Map();
 for(const r of spec.records){
  if(!id(r?.case_id)||rows.has(r.case_id))fail('Invalid or duplicate case');
  if(!exact(r,['case_id','repeat_of'])){
   validateRow(r);
   function reserve(relative){
    const p=sourceAt(source,relative),h=hash(fs.readFileSync(p)),prev=sourceGroups.get(h);
    if(prev&&(prev.singer_group!==r.singer_group||prev.source_group!==r.source_group||prev.split!==r.split))fail('Same source misgrouped');
    sourceGroups.set(h,r);return {path:p,source_sha256:h};
   }
   const first=reserve(r.file),second=r.task==='interval'?reserve(r.second_file):null;
   if(second&&second.source_sha256===first.source_sha256)fail('Two-note source recordings must differ');
   primary.set(r.case_id,{row:r,...first,second});
  }else if(!id(r.repeat_of))fail('Invalid repeat case');
  rows.set(r.case_id,r);
 }
 for(const r of rows.values())if(Object.hasOwn(r,'repeat_of')&&!primary.has(r.repeat_of))fail('Repeat must link a primary case');
 fs.mkdirSync(out,{mode:0o700});
 try{
  const blind=path.join(out,'blind'),cue=path.join(out,'cue');
  fs.mkdirSync(blind,{mode:0o700});fs.mkdirSync(cue,{mode:0o700});
  const manifest={schema:SCHEMAS.manifest,records:[]},cues={schema:SCHEMAS.cues,app_version:version,records:[]},audit=[],built=new Map();
  for(const [case_id,{row:r,path:p,source_sha256,second}] of primary){
   const bd=path.join(blind,case_id),cd=path.join(cue,case_id);fs.mkdirSync(bd,{mode:0o700});fs.mkdirSync(cd,{mode:0o700});
   const bfile=path.join(bd,'B.wav'),b=second?intervalStimulus(p,second.path,bfile,r):makeSnapshot(crop(p,bfile,r.start_s,r.end_s,r.gain),r);
   let a=null;const afile=path.join(bd,'A.wav');
   if(r.compare_original)a=makeSnapshot(crop(p,afile,r.start_s,r.end_s,1),r);
   const rendered=r.surface==='quickGlide'?app.renderQuickGlide(b.plan,b.selection,b.snapshot,b.endpoints,pairLabels,pairDisclaimer):r.surface==='quickPeriodic'?app.renderQuickPeriodic(r.reference_note,b.selection,b.snapshot,r.focus_key,periodicLabels,periodicDisclaimer,b.analysis):r.surface==='quickInterval'?app.renderQuickInterval({first_note:r.target_note,second_note:r.second_target_note},b.selection,b.snapshot,pairLabels,pairDisclaimer):r.surface==='quick'?app.renderQuick(r.focus_key,r.target_note,b.analysis,b.snapshot,quickLabels,quickDisclaimer):app.render(r.focus_key,a?.snapshot,b.snapshot,false);
   // The first-stage description excludes all app metrics, chosen focus,
   // strata, source identifiers, review groups and the actual cue.
   const task={task:r.task,context:r.context,target_note:r.target_note,intent:r.intent,
    recording_relation:second?'別々に収録した同じ歌手の単母音2音を無音で連結した測定対照。自然な音程移動や連続歌唱ではない。':r.compare_original?'A/Bは同じ発声の録音レベルだけを変えた対照。別試行ではない。':'現在Bの単独の録音。',...(second?{second_target_note:r.second_target_note,interval_windows:b.windows}:r.surface==='quickPeriodic'?{reference_note:r.reference_note}:r.surface==='quickGlide'?{reference_notes:r.reference_notes,observation_basis:'録音全体を聞いて、意図した高さの変化を確認する課題。見本音は指定された場合だけ参考にする。'}:r.task==='glide'?{glide_window:{start_s:r.glide_start_s,end_s:r.glide_end_s},observation_basis:'指定した区間の両端の観測。目標音や技法の正解を指定したものではない。'}:{})};
   save(path.join(bd,'task.json'),task);
   const material_sha256=jsonHash({task_sha256:hash(fs.readFileSync(path.join(bd,'task.json'))),b:hash(fs.readFileSync(bfile)),a:a?hash(fs.readFileSync(afile)):null});
   const presentation={app_version:version,app_html_sha256:appHash,focus_key:r.focus_key,
    app_status:rendered.status,focus_card:rendered.text,guide_hint:rendered.guide_hint,
    // Candidate ranges are post-blind, relative to played cropped input.
    current_measurement_range:b.range,reference_measurement_range:a?.range??null,...(r.surface?{surface:r.surface}:{}),
    ...(r.surface==='quickInterval'?{detected_ranges:b.selection.ranges}:{})};
   save(path.join(cd,'presentation.json'),presentation);
   const m={case_id,singer_group:r.singer_group,source_group:r.source_group,split:r.split,task:r.task,stratum:r.stratum,repeat_of:null,material_sha256};
   const c={case_id,focus_key:r.focus_key,app_status:rendered.status,presentation_sha256:hash(fs.readFileSync(path.join(cd,'presentation.json')))};
   manifest.records.push(m);cues.records.push(c);
   audit.push({case_id,source_sha256,source_file:r.file,start_s:r.start_s,end_s:r.end_s,gain:r.gain,compare_original:r.compare_original,...(r.surface?{surface:r.surface}:{}),...(r.surface==='quickPeriodic'?{reference_note:r.reference_note}:{}),...(r.surface==='quickGlide'?{reference_notes:r.reference_notes}:r.task==='glide'?{glide_start_s:r.glide_start_s,glide_end_s:r.glide_end_s}:{}),...(second?{second_source_sha256:second.source_sha256,second_source_file:r.second_file,second_start_s:r.second_start_s,second_end_s:r.second_end_s,second_gain:r.second_gain,gap_s:r.gap_s,phase:r.phase}:{})});
   built.set(case_id,{m,c,bd,cd});
  }
  for(const [case_id,r] of rows)if(Object.hasOwn(r,'repeat_of')){
   const p=built.get(r.repeat_of);
   fs.cpSync(p.bd,path.join(blind,case_id),{recursive:true,errorOnExist:true,force:false});
   fs.cpSync(p.cd,path.join(cue,case_id),{recursive:true,errorOnExist:true,force:false});
   manifest.records.push({...p.m,case_id,repeat_of:r.repeat_of});cues.records.push({...p.c,case_id});
  }
  validateBundle(manifest,cues);
  save(path.join(out,'manifest.json'),manifest);save(path.join(out,'cues.json'),cues);
  save(path.join(out,'source-audit.json'),{app_html_sha256:appHash,app_version:version,primary:audit});
  // Never emit case-level content, hashes, private files, paths or IDs.
  return {primary:primary.size,repeats:rows.size-primary.size,app_version:version,states:Object.fromEntries(['single','comparable','same_recording','held','different'].map(k=>[k,cues.records.filter(x=>x.app_status===k).length]))};
 }catch(e){fs.rmSync(out,{recursive:true,force:true});throw e}
}
// Recheck the exact bytes to detect accidental changes after preparation.
function verifyPackage(root){
 const dir=fs.realpathSync(root);
 if(inside(repo,dir))fail('Private package must be outside repository');
 const bytes=(p,max=32*1024*1024)=>{const real=fs.realpathSync(p),st=fs.statSync(real);if(!inside(dir,real)||!st.isFile()||st.size>max)fail('Invalid package file');return fs.readFileSync(real)};
 const read=p=>JSON.parse(bytes(p,1024*1024).toString('utf8'));
 const m=read(path.join(dir,'manifest.json')),c=read(path.join(dir,'cues.json'));
 validateBundle(m,c);
 const lookup=new Map(c.records.map(r=>[r.case_id,r]));
 for(const r of m.records){
  const bd=path.join(dir,'blind',r.case_id),cd=path.join(dir,'cue',r.case_id),q=lookup.get(r.case_id);
  const t=path.join(bd,'task.json'),b=path.join(bd,'B.wav'),a=path.join(bd,'A.wav'),p=path.join(cd,'presentation.json');
  const task=read(t),presentation=read(p);
  const taskKeys=['task','context','target_note','intent','recording_relation'];
  if(!(r.task==='interval'?exact(task,[...taskKeys,'second_target_note','interval_windows'])&&!fs.existsSync(a):r.task==='glide'?(presentation.surface==='quickGlide'?exact(task,[...taskKeys,'reference_notes','observation_basis'])&&validGlideNotes(task.reference_notes)&&!fs.existsSync(a):exact(task,[...taskKeys,'glide_window','observation_basis'])):presentation.surface==='quickPeriodic'?r.task==='periodic'&&exact(task,[...taskKeys,'reference_note'])&&!fs.existsSync(a):exact(task,taskKeys))||task.task!==r.task||
   !(exact(presentation,['app_version','app_html_sha256','focus_key','app_status','focus_card','guide_hint','current_measurement_range','reference_measurement_range'])||
     (presentation.surface==='quick'&&r.task==='target'&&task.intent==='direct'&&!fs.existsSync(a)&&
      exact(presentation,['app_version','app_html_sha256','focus_key','app_status','focus_card','guide_hint','current_measurement_range','reference_measurement_range','surface']))||
     (presentation.surface==='quickInterval'&&r.task==='interval'&&task.interval_windows?.phase==='whole'&&presentation.focus_key==='interval:spacing'&&!fs.existsSync(a)&&
      exact(presentation,['app_version','app_html_sha256','focus_key','app_status','focus_card','guide_hint','current_measurement_range','reference_measurement_range','surface','detected_ranges']))||
     (presentation.surface==='quickPeriodic'&&r.task==='periodic'&&['periodic:crest_rate','periodic:crest_width'].includes(presentation.focus_key)&&!fs.existsSync(a)&&
      exact(presentation,['app_version','app_html_sha256','focus_key','app_status','focus_card','guide_hint','current_measurement_range','reference_measurement_range','surface']))||
     (presentation.surface==='quickGlide'&&r.task==='glide'&&['glide:width','glide:time'].includes(presentation.focus_key)&&!fs.existsSync(a)&&
      exact(presentation,['app_version','app_html_sha256','focus_key','app_status','focus_card','guide_hint','current_measurement_range','reference_measurement_range','surface'])))||
   presentation.app_version!==c.app_version||presentation.focus_key!==q.focus_key||presentation.app_status!==q.app_status)fail('Package metadata changed');
  const material_sha256=jsonHash({task_sha256:hash(bytes(t)),b:hash(bytes(b)),a:fs.existsSync(a)?hash(bytes(a)):null});
  if(material_sha256!==r.material_sha256||hash(bytes(p))!==q.presentation_sha256)fail('Package material changed');
 }
 return {verified:m.records.length,app_version:c.app_version};
}
if(require.main===module)(function(){
 process.umask(0o077);
 try{
  const args=process.argv.slice(2);if(args.length===2&&args[0]==='verify'){console.log(JSON.stringify(verifyPackage(args[1])));return}if(args.length!==3)fail('Usage: node tests/practice-feedback-material.cjs spec.json PRIVATE_SOURCE_DIR NEW_PRIVATE_OUTPUT_DIR');
  const stat=fs.statSync(args[0]);if(stat.size>1024*1024)fail('Specification too large');
  const r=prepare(JSON.parse(fs.readFileSync(args[0],'utf8')),args[1],args[2]);console.log(JSON.stringify(r,null,2));
 }catch(e){console.error('Local material preparation failed; verify paths, specification, source audio and measurement compatibility.');process.exitCode=1}
})();
module.exports={prepare,verifyPackage,makeSnapshot,app,SCHEMA};
