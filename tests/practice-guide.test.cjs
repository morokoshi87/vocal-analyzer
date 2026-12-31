'use strict';
// Exercise the actual top-to-bottom UI using a no-network microphone/recorder
// mock, with actual pitch reanalysis from a basic isolated synthetic note.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)][0][1];
const ctx=new Proxy({}, {get(o,k){return o[k]??(()=>{})},set(o,k,v){o[k]=v;return true}});
let downloaded=null,downloadName=null,writeFailure=false,readFailure=false;
const el=id=>({id,value:'',disabled:false,checked:false,textContent:'',innerHTML:'',style:{},children:[],files:[],width:800,height:300,clientWidth:800,clientHeight:300,
 listeners:{},addEventListener(k,f){(this.listeners[k]??=[]).push(f)},removeEventListener(){},dispatchEvent(ev){if(ev.type==='change')this.change()},change(){this.onchange?.();for(const f of this.listeners.change??[])f()},
 getContext:()=>ctx,getBoundingClientRect:()=>({width:800,height:300,left:0,top:0}),replaceChildren(){this.children=[];this.value=''},append(...items){this.children.push(...items);if(this.children.length===1&&items[0].value)this.value=items[0].value},appendChild(e){this.append(e)},
 setAttribute(){},removeAttribute(){},click(){if(this.download)downloadName=this.download},remove(){},pause(){},load(){},scrollIntoView(){this.scrolled=true},classList:{values:new Set(),toggle(k,v){if(v)this.values.add(k);else this.values.delete(k)},add(){},remove(){}}});
const ids=[...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]),els=new Map(ids.map(id=>[id,el(id)])),e=id=>{assert.ok(els.has(id),'unknown ID '+id);return els.get(id)};
for(const [id,val] of Object.entries({span:'5',sens:'0.005',detailZoom:'0',rangeTolerance:'50',rangeMinimum:'1',rangePracticeTolerance:'50',rangePracticeMinimum:'1',planNote:'A3',planIntent:'direct',guideFeedback:'visible',guideTask:'steady',backupKind:'steady',clipRepeat:'1',cycleMode:'crest_to_crest',markerType:'フォール',motionLayer:'periodic',quickMode:'single'}))e(id).value=val;
const winListeners={};
const doc={getElementById:e,createElement:el,addEventListener(){},querySelectorAll(){return []},body:el('body'),documentElement:el('html')};
const storage=new Map(),localStorage={getItem:k=>{if(readFailure)throw Error('storage unavailable');return storage.get(k)??null},setItem:(k,v)=>{if(writeFailure)throw Error('quota');storage.set(k,v)}};
let mic=0,micFailure=false,recorderFailure=null,trackStops=0,emptyCapture=false,decodeFailure=false,releaseMic=null,now=0,recorder=null,clipDecodeDeferred=false,releaseClipDecode=null,clipNodes=[],clipContexts=[];
const sr=12000,pcm=Float32Array.from({length:2*sr},(_,i)=>.16*Math.sin(2*Math.PI*220*i/sr));
const track={readyState:'live',muted:false,enabled:true,getSettings:()=>({sampleRate:sr}),stop(){trackStops++}},stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
const nav={mediaDevices:{getUserMedia(){mic++;if(micFailure)return Promise.reject(Error('test mic rejection'));return new Promise(resolve=>{releaseMic=()=>resolve(stream)})}}};
class AC{
 constructor(){this.sampleRate=sr;this.state='running';this.currentTime=2;this.destination={};clipContexts.push(this)}
 async resume(){} async close(){if(this.state==='closed')throw Error('Cannot close a closed AudioContext.');this.state='closed'}
 createAnalyser(){return {fftSize:8192,getFloatTimeDomainData(out){for(let i=0;i<out.length;i++)out[i]=pcm[i]}}}
 createMediaStreamSource(){return {connect(){}}}
 async decodeAudioData(){if(decodeFailure)throw Error('test decode failure');if(clipDecodeDeferred)await new Promise(resolve=>{releaseClipDecode=resolve});return {sampleRate:sr,duration:2,getChannelData(){return pcm}}}
 createGain(){return {gain:{value:1},connect(){},disconnect(){this.disconnected=true}}}
 createBufferSource(){const n={buffer:null,connect(){},disconnect(){this.disconnected=true},start(...args){this.args=args},stop(){this.stopped=true}};clipNodes.push(n);return n}
}
class Recorder{
 constructor(){if(recorderFailure==='construct')throw Error('test recorder construction failure');this.mimeType='audio/webm';this.state='inactive';recorder=this}
 start(){if(recorderFailure==='start')throw Error('test recorder start failure');this.state='recording';if(recorderFailure==='after-start')throw Error('test partially started recorder failure')}
 stop(){this.state='inactive';this.ondataavailable({data:new Blob(emptyCapture?[]:['mock'])});queueMicrotask(()=>this.onstop())}
}
const rig=new Function('document','window','location','navigator','localStorage','isSecureContext','devicePixelRatio','performance','requestAnimationFrame','cancelAnimationFrame','console','TextEncoder','AudioContext','MediaRecorder','URL','confirm','setTimeout',script+`
return {offerTestUpdate(v){availableRelease=v;renderReleaseUpdate()},captureTestIssue(v){captureIssue=v;refreshPracticePlanControls();if(typeof refreshCaptureWarnings==='function')refreshCaptureWarnings()},blocking:quickBlockingPlans,state(){return {running,sessionId,sessionMeta,mode:recordedPitchDisplayMode,points:JSON.parse(JSON.stringify(points)),analysis:offlineResult}},tick,report(){return {...rangePracticeReport}},json(){return JSON.parse(jsonText())},backup:historyBackupSnapshot,validateBackup:historyBackupValidate,restoreBackup:historyBackupRestore,summaryBackup:historyBackupSummary,kinds:HISTORY_BACKUP_KINDS,makeTarget:newHistoryEntry,makeInterval:newIntervalHistoryEntry,makePeriodic:newPeriodicHistoryEntry,makeGlide:newGlideHistoryEntry,clipRange,clipSchedule,clipTargetSnapshot,clipTargetPairStatus,quickPreviousText,quickRepeatReference,quickPrevious:()=>quickPrevious,clipCurrent:()=>clipState,clipReference:()=>clipReference,currentBlob:()=>recordedBlob,selectClip:setClipRange,seekAnalysisEvent};`)
(doc,{addEventListener(k,f){(winListeners[k]??=[]).push(f)},devicePixelRatio:1,AudioContext:AC,MediaRecorder:Recorder},{protocol:'https:',hash:''},nav,localStorage,true,1,{now:()=>now},()=>1,()=>{},{warn(){},error(){},log(){}},TextEncoder,AC,Recorder,{createObjectURL(blob){if(blob?.type==='application/json')downloaded=blob;return 'blob:mock'},revokeObjectURL(){}},()=>true,(f,ms)=>setTimeout(f,ms===30000||ms===3000?0:ms));
const hidden=()=>doc.body.classList.values.has('pitch-feedback-hidden');
async function begin(mode){
 e('guideFeedback').value=mode;e('guideFeedback').change();
 const pending=e('start').onclick();assert.equal(e('guideFeedback').disabled,true);assert.equal(e('guideTask').disabled,true);assert.equal(hidden(),false);
 // Programmatic selection change during async acquisition cannot affect the captured mode.
 e('guideFeedback').value=mode==='hidden'?'visible':'hidden';releaseMic();await pending;
 assert.equal(rig.state().running,true);assert.equal(rig.state().mode,mode);assert.equal(hidden(),mode==='hidden');
 assert.equal(e('guidePrepare').disabled,true);assert.equal(e('guideAnalyze').disabled,true);
}
async function end(){
 for(let i=1;i<=16;i++){now+=25;rig.tick(now)}
 e('stop').onclick();assert.equal(hidden(),false);await Promise.resolve();
 assert.equal(rig.state().running,false);assert.equal(e('guideFeedback').disabled,false);assert.equal(e('guideTask').disabled,false);assert.equal(e('guideReview').disabled,e('guideTask').value!=='steady');assert.equal(e('guideListen').disabled,false);assert.equal(e('guideAnalyze').disabled,false);
}
function checkReviewGraph(prefix,keepOpen=false){
 const panel=e(prefix+'ReviewGraph'),status=e(prefix+'ReviewGraphStatus'),before=JSON.stringify(rig.state().analysis),meta=JSON.stringify(rig.state().sessionMeta),blob=rig.currentBlob(),m=mic,h=JSON.stringify([...storage]);
 assert.equal(panel.hidden,false);assert.equal(panel.open,false);panel.open=true;panel.ontoggle();
 assert.match(status.textContent,/録音全体/);
 assert.equal(JSON.stringify(rig.state().analysis),before);assert.equal(JSON.stringify(rig.state().sessionMeta),meta);assert.equal(rig.currentBlob(),blob);assert.equal(mic,m);assert.equal(JSON.stringify([...storage]),h);
 if(!keepOpen){panel.open=false;panel.ontoggle()}
}
(async()=>{
 assert.equal(e('guideReview').disabled,true);assert.equal(e('guideAnalyze').disabled,true);assert.equal(mic,0);
 // The shared conflict policy exactly preserves all existing start guards.
 const flags=['planEnabled','intervalPlanEnabled','periodicPlanEnabled','glideRangePlanEnabled'],intents=['direct','steady','vibrato','scoop','fall','unspecified'];
 const oldFlags=flags.map(k=>e(k).checked),oldIntent=e('planIntent').value;
 for(let bits=0;bits<16;bits++)for(const intent of intents)for(const mode of ['single','interval','periodic','glide']){
  for(let j=0;j<4;j++)e(flags[j]).checked=!!(bits&(1<<j));e('planIntent').value=intent;
  const active=flags.filter(id=>e(id).checked),old=mode==='glide'?active.length>0:mode==='interval'?active.some(id=>id!=='intervalPlanEnabled'):
   active.some(id=>id!=='planEnabled')||e('planEnabled').checked&&(mode==='periodic'?intent!=='vibrato':!['direct','steady'].includes(intent));
  assert.equal(!!rig.blocking(mode).length,old);assert.deepEqual(flags.filter(id=>e(id).checked),active);assert.equal(e('planIntent').value,intent);
 }
 flags.forEach((id,i)=>e(id).checked=oldFlags[i]);e('planIntent').value=oldIntent;
 console.log('PASS 384 old/new conflict guard decisions identical');

 e('intervalPlanEnabled').checked=true;e('guidePrepare').onclick();assert.equal(e('planEnabled').checked,false);assert.equal(e('intervalPlanEnabled').checked,true);assert.match(e('guideStatus').textContent,/2音の目標/);
 e('intervalPlanEnabled').checked=false;e('periodicPlanEnabled').checked=true;e('glideRangePlanEnabled').checked=true;e('guidePrepare').onclick();assert.match(e('guideStatus').textContent,/周期変動の目標.*音程移動の目標/);
 e('periodicPlanEnabled').checked=false;e('glideRangePlanEnabled').checked=false;e('planNote').value='bad';e('guidePrepare').onclick();assert.equal(e('planEnabled').checked,false);
 e('planNote').value='A3';e('guidePrepare').onclick();assert.equal(e('planEnabled').checked,true);assert.equal(e('planIntent').value,'steady');assert.match(e('guideStatus').textContent,/A3/);assert.equal(mic,0);
 micFailure=true;e('guideFeedback').value='hidden';await e('start').onclick();assert.equal(hidden(),false);assert.equal(e('guideFeedback').disabled,false);micFailure=false;
 now=0;await begin('hidden');await end();const hiddenPoints=rig.state().points;
 assert.equal(rig.state().sessionMeta.practicePlan.intent,'steady');assert.equal(Object.hasOwn(rig.json().settings,'recordedPitchDisplayMode'),false);
 assert.equal(hiddenPoints.length,16);assert.ok(hiddenPoints.filter(p=>p.f).length>10);
 assert.match(e('guideStatus').textContent,/終了まで非表示/);e('guideReview').onclick();assert.equal(e('rangePracticePanel').open,true);assert.equal(e('rangePracticePanel').scrolled,true);
 e('guideListen').onclick();assert.equal(e('audio').scrolled,true);
 assert.equal(e('rangePracticePreview').disabled,true);e('rangePracticeSingle').checked=true;e('rangePracticeSingle').change();
 e('rangePracticeEffort').value='easy';e('rangePracticeEffort').change();assert.equal(rig.report().effort_timing,'before_analysis');
 const pending=e('guideAnalyze').onclick();assert.equal(e('guideAnalyze').disabled,true);await pending;
 assert.match(e('offlineStatus').textContent,/完了/);assert.equal(e('rangePracticePreview').disabled,false);
 const a=JSON.stringify(rig.state().analysis);e('rangePracticePreview').onclick();
 assert.match(e('rangePracticePreviewResult').textContent,/条件を満たす観測あり/);assert.match(e('rangePracticePreviewResult').textContent,/対象帯の最長時間：1\.9[0-9]秒|対象帯の最長時間：2\.00秒/);
 assert.equal(storage.size,0);assert.equal(JSON.stringify(rig.state().analysis),a);
 e('rangePracticeTolerance').value='25';e('rangePracticeTolerance').change();assert.match(e('rangePracticePreviewResult').textContent,/条件を選んで/);
 e('rangePracticePreview').onclick();assert.match(e('rangePracticePreviewResult').textContent,/±25cent/);
 rig.captureTestIssue('録音中に問題が発生しました。');
 assert.equal(e('rangePracticeSave').disabled,true);assert.equal(e('rangePracticeSelfSave').disabled,false);
 assert.equal(e('rangePracticePreview').disabled,false);assert.equal(e('rangePracticeCaptureWarning').hidden,false);
 e('rangePracticeCondition').value='fault-fixture';e('rangePracticeSave').disabled=false;e('rangePracticeSave').onclick();assert.equal(storage.size,0);
 e('rangePracticeSelfSave').onclick();assert.equal(storage.size,1);
 const selfOnly=JSON.parse([...storage.values()][0]).entries[0];assert.equal(selfOnly.observation,null);assert.equal(selfOnly.effort,'easy');
 storage.clear(); // isolated fault fixture, never touches actual user history

 rig.captureTestIssue('');assert.equal(e('rangePracticeSave').disabled,false);assert.equal(e('rangePracticeCaptureWarning').hidden,true);
 e('rangePracticeCondition').value='あ・2秒・表示を隠す';e('rangePracticeSave').onclick();assert.equal(storage.size,1);
 const saved=[...storage.values()].map(JSON.parse)[0].entries[0];assert.equal(saved.observation.status,'supported');assert.equal(saved.effort_timing,'before_analysis');assert.equal(saved.condition_key,'あ・2秒・表示を隠す');
 assert.ok(e('rangePracticePreviewResult').textContent.includes(saved.observation.longest_s.toFixed(2)+'秒'));
 // An unsuccessful reanalysis may keep the old audio/analysis; preview must
 // be reset instead of silently continuing to display pre-rerun results.
 decodeFailure=true;await e('guideAnalyze').onclick();assert.match(e('offlineStatus').textContent,/再解析失敗/);assert.equal(JSON.stringify(rig.state().analysis),a);assert.match(e('rangePracticePreviewResult').textContent,/条件を選んで/);decodeFailure=false;
 now=0;await begin('visible');await end();assert.deepEqual(rig.state().points,hiddenPoints);assert.match(e('guideStatus').textContent,/音程表示あり/);
 assert.equal(e('rangePracticePreview').disabled,true);assert.equal(e('rangePracticeSingle').checked,false);assert.equal(rig.report().effort,null);
 await e('guideAnalyze').onclick();assert.equal(JSON.stringify(rig.state().analysis),a);assert.equal(storage.size,1);
 // All guide tasks navigate the SAME existing panels without changing plans,
 // session metadata, acoustic results, saved history or requiring another mic.
 const oldState=JSON.stringify(rig.state().sessionMeta),oldAnalysis=JSON.stringify(rig.state().analysis),oldMic=mic,oldStorage=JSON.stringify([...storage]);
 function selectTask(k){e('guideTask').value=k;e('guideTask').change()}
 selectTask('target');assert.match(e('guideTitle').textContent,/目標音/);assert.equal(e('planIntent').value,'steady');
 e('guidePrepare').onclick();assert.equal(e('planIntent').value,'direct');assert.equal(e('planEnabled').checked,true);assert.match(e('guideStatus').textContent,/A3/);
 e('guideReview').onclick();assert.equal(e('targetPracticeHeading').scrolled,true);
 e('guideHistory').onclick();assert.equal(e('singleHistoryPanel').scrolled,true);
 for(const [k,panel,history,flag,prep] of [
  ['interval','intervalPracticePanel','intervalHistoryPanel','intervalPlanEnabled',null],
  ['periodic','periodicCyclePanel','periodicHistoryPanel','periodicPlanEnabled','periodicExamplesPanel'],
  ['glide','glidePanel','glideHistoryPanel','glideRangePlanEnabled','glideGuideTarget'],
  ['dynamic','dynamicReferencePanel',null,null,null],
  ['voice','voiceReferencePanel',null,null,null],
  ['free','offlineGraph',null,null,null]]){
   selectTask(k);
   assert.match(e('guideEvidenceText').textContent,/練習例：.*[\s\S]*確認：.*[\s\S]*限界：/);
   assert.equal(e('planEnabled').checked,true);assert.equal(e('planIntent').value,'direct');
   assert.equal(e('guideReview').disabled,false);
   assert.equal(e('guideHistory').hidden,!history);
   if(flag)assert.equal(e(flag).checked,false);
   if(k!=='free'){e('guidePrepare').onclick();assert.equal(e(panel).open,true);assert.equal(e(prep||panel).scrolled,true)}
   else {assert.equal(e('guidePrepare').hidden,true);assert.equal(e('guidePrepare').disabled,true)}
   if(flag)assert.equal(e(flag).checked,false);
   e('guideReview').onclick();assert.equal(e(panel).scrolled,true);
   if(history){e('guideHistory').onclick();assert.equal(e(history).open,true);assert.equal(e(history).scrolled,true)}
   else assert.equal(e('guideHistory').disabled,true);
 }
 selectTask('interval');e('intervalNote1').value='A3';e('intervalNote2').value='C4';e('intervalPlanEnabled').checked=true;e('intervalPlanEnabled').change();
 assert.match(e('guideStatus').textContent,/A3 → C4/);assert.match(e('guideStatus').textContent,/単音目標/);
 selectTask('steady');assert.match(e('guideStatus').textContent,/2音の目標/);e('guidePrepare').onclick();assert.equal(e('planIntent').value,'direct');
 e('intervalPlanEnabled').checked=false;e('intervalPlanEnabled').change();
 selectTask('periodic');assert.match(e('guideEvidenceText').textContent,/浅い／深い/);assert.match(e('guideEvidenceText').textContent,/6Hz以上の幅比較は保留/);
 const beforeExamples=JSON.stringify(rig.state().analysis),beforeExampleStorage=JSON.stringify([...storage]);
 const beforeContextTargets=['periodicRateMin','periodicRateMax','periodicWidthMin','periodicWidthMax'].map(id=>e(id).value);
 e('periodicContextGenre').value='enka';e('periodicContextGenre').onchange();
 e('periodicContextPurpose').value='sadness';e('periodicContextPurpose').onchange();
 assert.match(e('periodicContextSummary').textContent,/演歌/);assert.match(e('periodicContextSummary').textContent,/悲しみ/);assert.match(e('periodicContextSummary').textContent,/組合せ未検証/);
 e('periodicContextGenre').value='pop';e('periodicContextGenre').onchange();e('periodicContextPurpose').value='joy';e('periodicContextPurpose').onchange();
 assert.match(e('periodicContextSummary').textContent,/喜び/);
 assert.deepEqual(['periodicRateMin','periodicRateMax','periodicWidthMin','periodicWidthMax'].map(id=>e(id).value),beforeContextTargets);
 assert.equal(e('periodicPlanEnabled').checked,false);
 assert.equal(JSON.stringify(rig.state().analysis),beforeExamples);assert.equal(JSON.stringify([...storage]),beforeExampleStorage);

 e('periodicExample').value='shallow_fast';e('periodicExample').onchange();assert.equal(e('periodicPlanEnabled').checked,false);assert.match(e('periodicExamplePreview').textContent,/幅の比較を保留/);
 e('periodicExampleApply').onclick();assert.equal(e('periodicRateMin').value,'6');assert.equal(e('periodicRateMax').value,'8');assert.equal(e('periodicWidthMin').value,'35');assert.equal(e('periodicWidthMax').value,'75');assert.equal(e('periodicPlanEnabled').checked,false);
 assert.equal(JSON.stringify(rig.state().analysis),beforeExamples);assert.equal(JSON.stringify([...storage]),beforeExampleStorage);
 assert.equal(e('planEnabled').checked,true);assert.equal(e('planIntent').value,'direct');assert.match(e('periodicExampleStatus').textContent,/記録チェックは変更/);
 e('periodicExampleApply').onclick();assert.match(e('periodicExampleStatus').textContent,/同じ数値/);
 e('periodicPlanEnabled').checked=true;e('periodicRateMin').value='4';e('periodicRateMax').value='';e('periodicPlanEnabled').change();assert.match(e('guideStatus').textContent,/目標設定を確認/);
 e('periodicRateMax').value='6';e('periodicRateMax').change();assert.match(e('guideStatus').textContent,/4〜6Hz/);
 e('periodicPlanEnabled').checked=false;e('periodicPlanEnabled').change();
 selectTask('glide');e('glideRangeWidthMin').value='100';e('glideRangeWidthMax').value='300';e('glideRangeHold').value='.1';e('glideRangeTolerance').value='25';e('glideRangePlanEnabled').checked=true;e('glideRangePlanEnabled').change();assert.match(e('guideStatus').textContent,/100〜300cent/);
 e('glideRangePlanEnabled').checked=false;e('glideRangePlanEnabled').change();
 assert.equal(JSON.stringify(rig.state().sessionMeta),oldState);assert.equal(JSON.stringify(rig.state().analysis),oldAnalysis);assert.equal(mic,oldMic);assert.equal(JSON.stringify([...storage]),oldStorage);
 assert.equal(Object.hasOwn(rig.json().settings,'guideTask'),false);assert.equal(JSON.stringify(rig.json()).includes('periodicContext'),false);
 selectTask('dynamic');now=0;await begin('visible');
 // Changing mode in the mock during a capture is ignored by actions (in
 // the actual browser the selector itself is disabled).
 selectTask('voice');e('guidePrepare').onclick();assert.equal(mic,oldMic+1);
 // Stop without using end() because result links correctly wait for analysis.
 e('stop').onclick();await Promise.resolve();assert.equal(e('guideReview').disabled,true);
 await e('guideAnalyze').onclick();assert.equal(e('guideReview').disabled,false);
 e('guideReview').onclick();assert.equal(e('voiceReferencePanel').scrolled,true);
 selectTask('steady');
 // Real existing schema builders for all five categories; snapshot is
 // generated from actual valid measurements, not arbitrary mock documents.
 const {measureTargetPractice}=require('./target-practice-probe.cjs');
 const {measureIntervalPractice}=require('./interval-practice-probe.cjs');
 const {measurePeriodicPractice}=require('./periodic-practice-probe.cjs');
 const {measureGlidePracticeRange}=require('./glide-observation-core.cjs');
 const {spec,analytic}=require('./glide-observation-probe.cjs');
 const {meta,window:glideWindow}=require('./glide-practice-range-probe.cjs');
 const cfg={algorithm:'centered-yin-v7-rapid-gap-evidence',sampleRate:12000,hopSamples:120,sensitivity:.005,duration:3};
 const day=new Date('2026-01-01T12:00:00Z');
 const frames=Array.from({length:301},(_,i)=>({t:i/100,f:i<150?220:261.625565}));
 const t=rig.makeTarget({...cfg,targetPractice:measureTargetPractice(frames,{target_hz:220,start_s:0,end_s:1,intent:'steady'})},'target1','same',day);
 const intervalTask={first:{target_hz:220,start_s:.2,end_s:1},second:{target_hz:261.625565,start_s:1.7,end_s:2.7},duration_s:3,hop_s:.01,phase:'whole'};
 const i=rig.makeInterval({...cfg,targetIntervalPractice:measureIntervalPractice(frames,intervalTask,{events:[]},[])},'interval1','same',day);
 const target={rate_hz:{min:4,max:7},extent_cent:{min:90,max:180}};
 const basis={count:1,support_fraction:.1,cycles:[{start_s:.2,end_s:.4,mid_s:.3,rate_hz:5,extent_cent:130,recovered_frame_count:0}],rate_hz:{median:5},extent_cent:{median:130}};
 const detail={measurement:'local-extrema-cycle-v1',event_index:0,window:{start_s:.2,end_s:2.2,guide_rate_hz:5,guide_extent_cent:130},crest_to_crest:basis,trough_to_trough:basis};
 detail.practiceTarget=measurePeriodicPractice(detail,target,null,{events:[]});
 const periodic=rig.makePeriodic({...cfg,periodicCycleDetail:detail,octaveAlternatives:{events:[]}},'periodic1','same',day);
 const gspec=spec('interior_up',220,200,.35,'cosine'),gwin=glideWindow(gspec),gframes=analytic(gspec);
 const gtarget={change_cent:{min:180,max:220},duration_ms:{min:100,max:260},edge_hold_s:.1,edge_tolerance_cent:25};
 const ga={...meta,algorithm:cfg.algorithm,sensitivity:.005,duration:gspec.duration,frames:gframes};
 ga.glideObservation={kind:'selected_window',window:gwin,practice_range:measureGlidePracticeRange(gframes,gwin,gtarget,ga,null)};
 const glide=rig.makeGlide(ga,'glide1','same',day);
 for(const [k,v] of Object.entries({target:t,interval:i,periodic,glide}))rig.kinds[k].write(localStorage,[v]);

 // Read existing periodic and glide records in the simple history without
 // copying settings, starting a microphone, or writing local storage.
 const quickHistoryBefore=JSON.stringify([...storage]),quickHistoryAnalysis=JSON.stringify(rig.state().analysis),quickHistoryMic=mic;
 e('advancedWorkspace').open=false;e('quickHistoryView').open=true;
 for(const [kind,pattern,panel] of [['periodic',/揺れを十分に測れなかった/,'periodicHistoryPanel'],['glide',/高さの変化|移動を十分に測れなかった/,'glideHistoryPanel']]){
  e('quickHistoryKind').value=kind;e('quickHistoryKind').onchange();
  assert.match(e('quickHistoryViewStatus').textContent,/最近1件（全1件）/);
  assert.match(e('quickHistoryViewEntries').children[0].textContent,pattern);
  assert.equal(e('quickHistoryRepeatWrap').hidden,true);
  assert.equal(e('quickHistoryDetails').hidden,false);
  assert.equal(e('advancedWorkspace').open,false);
  e('quickHistoryDetails').onclick();assert.equal(e('advancedWorkspace').open,true);assert.equal(e(panel).scrolled,true);
  e('advancedWorkspace').open=false;
 }
 e('quickHistoryKind').value='single';e('quickHistoryKind').onchange();assert.equal(e('quickHistoryDetails').hidden,true);
 assert.equal(JSON.stringify([...storage]),quickHistoryBefore);assert.equal(JSON.stringify(rig.state().analysis),quickHistoryAnalysis);assert.equal(mic,quickHistoryMic);
 e('quickHistoryView').open=false;
 e('historyOverviewPanel').open=true;e('historyOverviewPanel').ontoggle();
 for(const k of Object.keys(rig.kinds)){assert.match(e('backupSummary-'+k).textContent,/1件/);e('backupOpen-'+k).onclick();const dest=rig.kinds[k];assert.equal(e(dest.child||dest.panel).scrolled,true)}
 const all=rig.backup(localStorage),allBytes=JSON.stringify(all);assert.deepEqual(rig.validateBackup(all),all);
 assert.equal(all.histories.steady.entries[0].effort,'easy');assert.ok(!allBytes.includes('"frames"'));assert.ok(!allBytes.includes('"audio"'));
 e('backupExport').onclick();assert.match(downloadName,/vocal-all-practice-history-.*json/);assert.deepEqual(JSON.parse(await downloaded.text()),all);
 const oldAll=JSON.stringify([...storage]);e('backupFile').files=[{size:allBytes.length,text:async()=>allBytes}];await e('backupFile').onchange();
 assert.match(e('backupStatus').textContent,/まだ保存内容は変えていません/);assert.equal(JSON.stringify([...storage]),oldAll);
 for(const k of Object.keys(rig.kinds)){e('backupKind').value=k;e('backupKind').onchange();assert.equal(e('backupRestore').disabled,false);e('backupRestore').onclick();assert.match(e('backupStatus').textContent,/0件追加、重複 1件/)}
 assert.equal(JSON.stringify([...storage]),oldAll);
 // Restore into a device with a different existing history; one key only.
 storage.delete(rig.kinds.target.key);const beforeOther=JSON.stringify([...storage]);
 e('backupKind').value='target';e('backupRestore').onclick();assert.match(e('backupStatus').textContent,/1件追加/);assert.deepEqual(rig.backup(localStorage),all);
 assert.equal(JSON.stringify([...storage].filter(([k])=>k!==rig.kinds.target.key)),beforeOther);
 // Conflicting ID and invalid nested data reject; corrupted local data blocks export.
 const conflict=structuredClone(all);conflict.histories.target.entries[0].condition_key='other';
 assert.throws(()=>rig.restoreBackup(localStorage,conflict,'target'));
 const corrupt=structuredClone(all);corrupt.histories.glide.entries[0].audio='unexpected';assert.throws(()=>rig.validateBackup(corrupt));
 assert.throws(()=>rig.validateBackup({...all,histories:{...all.histories,extra:{}}}));
 assert.throws(()=>rig.restoreBackup(localStorage,all,'__proto__'));
 storage.delete(rig.kinds.interval.key);writeFailure=true;const quotaBefore=JSON.stringify([...storage]);e('backupKind').value='interval';e('backupRestore').onclick();assert.match(e('backupStatus').textContent,/quota/);assert.equal(JSON.stringify([...storage]),quotaBefore);writeFailure=false;
 e('backupRestore').onclick();assert.deepEqual(rig.backup(localStorage),all);
 const raw=storage.get(rig.kinds.glide.key);storage.set(rig.kinds.glide.key,'wrong JSON');e('backupRefresh').onclick();assert.equal(e('backupSummary-glide').textContent,'読み込み不可');e('backupExport').onclick();assert.match(e('backupStatus').textContent,/バックアップできません/);storage.set(rig.kinds.glide.key,raw);
 readFailure=true;e('backupRefresh').onclick();for(const k of Object.keys(rig.kinds))assert.equal(e('backupSummary-'+k).textContent,'読み込み不可');e('backupExport').onclick();assert.match(e('backupStatus').textContent,/storage unavailable/);readFailure=false;e('backupRefresh').onclick();
 e('backupFile').files=[{size:17*1024*1024,text:async()=>{throw Error('must not read')}}];await e('backupFile').onchange();assert.equal(e('backupRestore').disabled,true);assert.match(e('backupStatus').textContent,/16MB/);
 let finishOld; e('backupFile').files=[{size:10,text:()=>new Promise(resolve=>{finishOld=resolve})}];const oldRead=e('backupFile').onchange();assert.equal(e('backupRestore').disabled,true);
 e('backupFile').files=[{size:10,text:async()=>'{bad'}];await e('backupFile').onchange();finishOld(allBytes);await oldRead;assert.equal(e('backupRestore').disabled,true);
 e('backupFile').files=[{size:allBytes.length,text:async()=>allBytes}];await e('backupFile').onchange();e('backupKind').value='steady';e('backupKind').onchange();
 const previous=JSON.stringify(rig.backup(localStorage));now=0;await begin('visible');assert.equal(e('backupRestore').disabled,true);e('backupRestore').onclick();e('backupExport').onclick();assert.equal(JSON.stringify(rig.backup(localStorage)),previous);
 e('stop').onclick();await Promise.resolve();assert.equal(e('backupRestore').disabled,false);
 // Actual UI clip playback uses original recorded blob and bounded Web Audio
 // source offset/duration. Does not alter analysis or history.
 assert.equal(e('clipPlay').disabled,true);await e('guideAnalyze').onclick();
 assert.equal(e('clipUseView').disabled,false);assert.equal(e('clipPlay').disabled,true);assert.equal(clipNodes.length,0);
 e('clipUseView').onclick();assert.equal(e('clipStart').value,'0');assert.equal(e('clipEnd').value,'2');
 assert.equal(e('clipPlay').disabled,false);assert.equal(clipNodes.length,0);
 assert.throws(()=>rig.clipRange('',1,2));assert.throws(()=>rig.clipRange(0,2.1,2));assert.throws(()=>rig.clipRange(0,.02,2));assert.throws(()=>rig.clipRange(0,31,40));
 assert.deepEqual(rig.clipRange('.2','1.2',2),{start_s:.2,end_s:1.2,duration_s:1});
 rig.seekAnalysisEvent({start_s:.25,end_s:.8},'periodic');
 assert.equal(e('clipListeningPanel').open,true);assert.equal(e('clipStart').value,'0.25');assert.equal(e('clipEnd').value,'0.8');assert.equal(clipNodes.length,0);
 const beforePlayback=JSON.stringify(rig.state().analysis),beforeHistory=JSON.stringify([...storage]),beforeMeta=JSON.stringify(rig.state().sessionMeta),oldMic2=mic;
 e('detailAudio').volume=.3;e('clipRepeat').value='3';e('clipRepeat').onchange();await e('clipPlay').onclick();assert.equal(rig.clipCurrent().gain.gain.value,.3);e('detailAudio').muted=true;for(const fn of e('detailAudio').listeners.volumechange)fn();assert.equal(rig.clipCurrent().gain.gain.value,0);e('detailAudio').muted=false;for(const fn of e('detailAudio').listeners.volumechange)fn();
 assert.equal(clipNodes.length,3);assert.equal(e('clipPlay').disabled,true);assert.equal(e('clipStop').disabled,false);
 assert.ok(Math.abs(clipNodes[0].args[0]-2.04)<1e-8);for(const n of clipNodes){assert.equal(n.args[1],.25);assert.ok(Math.abs(n.args[2]-.55)<1e-8)}
 assert.ok(Math.abs(clipNodes[1].args[0]-clipNodes[0].args[0]-.9)<1e-8);
 assert.equal(clipNodes[0].buffer,clipNodes[2].buffer);
 clipNodes[0].onended();assert.ok(rig.clipCurrent());clipNodes[2].onended();assert.equal(rig.clipCurrent(),null);assert.match(e('clipStatus').textContent,/終了/);assert.equal(e('clipPlay').disabled,false);
 assert.equal(JSON.stringify(rig.state().analysis),beforePlayback);assert.equal(JSON.stringify([...storage]),beforeHistory);assert.equal(JSON.stringify(rig.state().sessionMeta),beforeMeta);assert.equal(mic,oldMic2);
 e('clipRepeat').value='1';await e('clipPlay').onclick();assert.equal(clipNodes.length,4);e('clipStop').onclick();assert.equal(clipNodes[3].stopped,true);assert.equal(rig.clipCurrent(),null);
 // Selecting a new range or ordinary media "play" stops pending playback.
 await e('clipPlay').onclick();assert.equal(clipNodes.length,5);rig.seekAnalysisEvent({start_s:.4,end_s:.9},'legacy');assert.equal(clipNodes[4].stopped,true);
 await e('clipPlay').onclick();assert.equal(clipNodes.length,6);for(const fn of e('audio').listeners.play)fn();assert.equal(clipNodes[5].stopped,true);
 // Cancel after async preparation started; late decode completion cannot start sound.
 clipDecodeDeferred=true;const delayed=e('clipPlay').onclick();while(!releaseClipDecode)await new Promise(resolve=>setTimeout(resolve,0));e('clipStop').onclick();releaseClipDecode();await delayed;clipDecodeDeferred=false;releaseClipDecode=null;assert.equal(clipNodes.length,6);assert.equal(rig.clipCurrent(),null);
 decodeFailure=true;await e('clipPlay').onclick();assert.match(e('clipStatus').textContent,/再生できません/);assert.equal(e('clipPlay').disabled,false);decodeFailure=false;
 await e('clipPlay').onclick();const lastCtx=clipContexts.at(-1);lastCtx.state='interrupted';lastCtx.onstatechange();assert.equal(rig.clipCurrent(),null);assert.equal(clipNodes.at(-1).stopped,true);
 // New analysis cancels selected playback and clears the selection.
 await e('clipPlay').onclick();const oldNode=clipNodes.at(-1);await e('guideAnalyze').onclick();assert.equal(oldNode.stopped,true);assert.equal(e('clipStart').value,'');assert.equal(e('clipPlay').disabled,true);
 // Target and viewport can populate the range, but neither plays automatically.
 e('targetNote').value='A3';e('targetIntent').value='steady';e('targetStart').value='.2';e('targetEnd').value='1.2';e('targetAnalyze').onclick();
 assert.equal(e('clipUseTarget').disabled,false);e('clipUseTarget').onclick();assert.equal(e('clipStart').value,'0.2');assert.equal(e('clipEnd').value,'1.2');assert.equal(rig.clipCurrent(),null);
 const noAuto=clipNodes.length;e('voiceRefStartA').value='.3';e('voiceRefEndA').value='.9';e('voiceClipA').onclick();assert.equal(e('clipStart').value,'0.3');assert.equal(e('clipEnd').value,'0.9');
 e('voiceRefStartB').value='1.1';e('voiceRefEndB').value='1.8';e('voiceClipB').onclick();assert.equal(e('clipStart').value,'1.1');assert.equal(e('clipEnd').value,'1.8');
 e('dynamicStart').value='0';e('dynamicEnd').value='2';e('dynamicClip').onclick();assert.equal(e('clipStart').value,'0');assert.equal(e('clipEnd').value,'2');assert.equal(clipNodes.length,noAuto);
 e('voiceRefStartA').value='';e('voiceClipA').onclick();assert.equal(e('clipPlay').disabled,true);e('dynamicClip').onclick();
 await e('clipPlay').onclick();const playing=clipNodes.at(-1);now=0;await begin('visible');assert.equal(playing.stopped,true);assert.equal(e('clipUseView').disabled,true);assert.equal(e('clipStart').value,'');e('stop').onclick();await Promise.resolve();assert.equal(e('clipPlay').disabled,true);
 // Explicit measured snapshot shares neither the old measurement object nor
 // the old recording metadata. Different selection never silently copies it.
 await e('guideAnalyze').onclick();
 e('targetNote').value='A3';e('targetIntent').value='steady';e('targetStart').value='.2';e('targetEnd').value='1.2';e('targetAnalyze').onclick();
 assert.equal(e('clipPinMeasured').disabled,true);selectTask('target');assert.equal(e('guideCompare').disabled,false);e('guideCompare').onclick();selectTask('steady');assert.equal(e('guideCompare').hidden,true);assert.equal(e('clipListeningPanel').scrolled,true);assert.equal(e('clipPinMeasured').disabled,false);
 // A confirmed capture fault cannot be saved or used as a measured A/B
 // reference, even if a manual exercise has enough usable audio.
 function checkFaultHistory(save,warning,condition,clipPin=null){
  const state=JSON.stringify([...storage]),blob=rig.currentBlob();
  assert.equal(e(save).disabled,false);
  rig.captureTestIssue('録音中に問題が発生しました。');
  assert.equal(e(save).disabled,true);
  assert.equal(e(warning).hidden,false);
  assert.match(e(warning).textContent,/録音に問題/);
  e(condition).value='fault-fixture';
  e(save).disabled=false;e(save).onclick(); // verify handler guard as well
  assert.equal(JSON.stringify([...storage]),state);
  assert.equal(rig.currentBlob(),blob);
  if(clipPin){
   assert.equal(e(clipPin).disabled,true);const ref=rig.clipReference();e(clipPin).onclick();assert.equal(rig.clipReference(),ref);
   assert.match(e('clipMeasurementStatus').textContent,/録音に問題/);
   assert.equal(e('clipPlay').disabled,false);assert.equal(e('clipPin').disabled,false);
   if(save==='historySave'){e('clipPin').onclick();assert.equal(rig.clipReference().measurement,null);assert.match(e('clipRefStatus').textContent,/録音に問題/);e('clipRefClear').onclick()}

  }
  rig.captureTestIssue('');assert.equal(e(save).disabled,false);assert.equal(e(warning).hidden,true);
 }
 checkFaultHistory('historySave','historyCaptureWarning','historyCondition','clipPinMeasured');
 const originalAnalysis=JSON.stringify(rig.json()),originalStorage=JSON.stringify([...storage]);
 e('clipFocusSelect').value='target:center';e('clipFocusSelect').onchange();
 assert.match(e('clipFocusStatus').textContent,/現在B：.*cent/);assert.match(e('clipFocusStatus').textContent,/次の試行/);
 assert.match(e('guideFocusHint').textContent,/目標との高さの差/);
 assert.equal(JSON.stringify(rig.json()),originalAnalysis);assert.equal(JSON.stringify([...storage]),originalStorage);

 e('clipPinMeasured').onclick();const captured=rig.clipReference(),snap=captured.measurement;
 assert.ok(Object.isFrozen(snap));assert.equal(snap.target_hz,220);assert.equal(snap.duration_s,1);
 assert.equal(snap.measured,true);assert.ok(Math.abs(snap.center_cent)<10);assert.equal(rig.clipTargetPairStatus(snap,snap),'same');
 assert.equal(JSON.stringify(rig.json()),originalAnalysis);assert.equal(JSON.stringify([...storage]),originalStorage);
 assert.match(e('clipMeasurementStatus').textContent,/計測設定・目標・区間長/);assert.match(e('clipMeasurementStatus').textContent,/中央値/);
 assert.match(e('clipFocusStatus').textContent,/同じ録音内/);assert.match(e('clipFocusStatus').textContent,/参照A：/);
 assert.ok(html.indexOf('id="clipMeasurementHeading"')<html.indexOf('id="clipMeasurementStatus"'));assert.ok(html.indexOf('id="clipMeasurementStatus"')<html.indexOf('id="clipMeasurementHelp"'));
 e('clipEnd').value='1.1';e('clipEnd').oninput();assert.equal(e('clipPinMeasured').disabled,true);
 assert.match(e('clipMeasurementStatus').textContent,/Bにも/);e('clipPinMeasured').onclick();assert.equal(rig.clipReference(),captured);
 assert.match(e('clipFocusStatus').textContent,/一致する計測なし/);assert.doesNotMatch(e('clipFocusStatus').textContent,/参照A：/);
 e('clipUseTarget').onclick();e('targetNote').value='C4';e('targetNote').oninput();assert.equal(e('clipPinMeasured').disabled,true);
 e('targetAnalyze').onclick();assert.equal(e('clipPinMeasured').disabled,false);assert.match(e('clipMeasurementStatus').textContent,/異なります/);
 assert.match(e('clipFocusStatus').textContent,/A\/Bの比較を保留/);
 assert.equal(captured.measurement.target_hz,220);assert.equal(captured.measurement,snap);
 e('targetNote').value='A3';e('targetNote').oninput();e('targetAnalyze').onclick();assert.match(e('clipMeasurementStatus').textContent,/計測設定・目標・区間長/);
 now=0;await begin('visible');assert.equal(e('clipPinMeasured').disabled,true);assert.equal(rig.clipReference(),captured);
 assert.equal(e('clipFocusSelect').disabled,true);assert.match(e('clipFocusStatus').textContent,/録音・処理中/);
 e('stop').onclick();await Promise.resolve();assert.match(e('clipMeasurementStatus').textContent,/Bにも/);
 await e('guideAnalyze').onclick();e('targetNote').value='A3';e('targetIntent').value='steady';e('targetStart').value='.4';e('targetEnd').value='1.4';e('targetAnalyze').onclick();e('clipUseTarget').onclick();
 assert.match(e('clipMeasurementStatus').textContent,/計測設定・目標・区間長/);assert.equal(rig.clipReference(),captured);
 assert.match(e('clipFocusStatus').textContent,/設定上の条件が一致/);assert.equal(e('clipFocusSelect').value,'target:center');
 e('clipPin').onclick();assert.equal(rig.clipReference().measurement,null);assert.match(e('clipMeasurementStatus').textContent,/音声のみ/);
 e('clipRefClear').onclick();assert.equal(rig.clipReference(),null);
 assert.equal(JSON.stringify([...storage]),originalStorage);
 console.log('PASS opt-in exact single-note snapshot and A/B condition checks, previous source retained, no sharing/history');
 // Explicitly pin one immutable recording and range, then record a new
 // trial. Prior audio is not written to storage or included in shared JSON.
 assert.equal(e('clipRefPlay').disabled,true);await e('guideAnalyze').onclick();
 rig.selectClip(.35,.65,{open:true});assert.equal(e('clipPin').disabled,false);
 const referenceBlob=rig.currentBlob(),historyBeforeRef=JSON.stringify([...storage]),jsonBeforeRef=JSON.stringify(rig.json());
 e('clipPin').onclick();assert.equal(rig.clipReference().blob,referenceBlob);assert.equal(rig.clipReference().range.start_s,.35);
 assert.match(e('clipRefStatus').textContent,/現在の録音/);assert.equal(e('clipRefPlay').disabled,false);
 assert.equal(JSON.stringify(rig.json()),jsonBeforeRef);assert.equal(JSON.stringify([...storage]),historyBeforeRef);
 const noPlay=clipNodes.length;rig.selectClip(.5,1,{open:true});assert.equal(clipNodes.length,noPlay);
 e('clipRepeat').value='1';await e('clipRefPlay').onclick();assert.equal(rig.clipCurrent().source,'reference');assert.equal(rig.clipCurrent().audio,referenceBlob);
 assert.equal(clipNodes.at(-1).args[1],.35);assert.ok(Math.abs(clipNodes.at(-1).args[2]-.3)<1e-8);
 const beforeNew=clipNodes.at(-1);now=0;await begin('visible');assert.equal(beforeNew.stopped,true);assert.equal(rig.clipReference().blob,referenceBlob);assert.equal(e('clipRefPlay').disabled,true);
 e('stop').onclick();await Promise.resolve();assert.notEqual(rig.currentBlob(),referenceBlob);assert.equal(e('clipPlay').disabled,true);assert.equal(e('clipRefPlay').disabled,false);
 assert.match(e('clipRefStatus').textContent,/以前の録音/);
 await e('clipRefPlay').onclick();assert.equal(rig.clipCurrent().audio,referenceBlob);e('clipStop').onclick();
 await e('guideAnalyze').onclick();rig.selectClip(.2,.75,{open:true});const newBlob=rig.currentBlob();
 await e('clipPlay').onclick();assert.equal(rig.clipCurrent().source,'current');assert.equal(rig.clipCurrent().audio,newBlob);assert.equal(clipNodes.at(-1).args[1],.2);e('clipStop').onclick();
 // A decode cancelled during preparation must not start after new input or hide.
 clipDecodeDeferred=true;const pendingA=e('clipRefPlay').onclick();while(!releaseClipDecode)await new Promise(resolve=>setTimeout(resolve,0));e('clipStop').onclick();const nA=clipNodes.length;releaseClipDecode();await pendingA;clipDecodeDeferred=false;releaseClipDecode=null;assert.equal(clipNodes.length,nA);assert.equal(rig.clipReference().blob,referenceBlob);
 // Invalid replacement preserves the earlier reference; valid replacement is explicit.
 e('clipStart').value='';e('clipPin').onclick();assert.equal(rig.clipReference().blob,referenceBlob);
 rig.selectClip(.1,.4,{open:true});e('clipPin').onclick();assert.equal(rig.clipReference().blob,newBlob);assert.equal(rig.clipReference().range.start_s,.1);
 e('clipRefClear').onclick();assert.equal(rig.clipReference(),null);assert.equal(e('clipRefPlay').disabled,true);assert.match(e('clipRefStatus').textContent,/なし/);
 e('clipPin').onclick();await e('clipRefPlay').onclick();const exiting=clipNodes.at(-1);for(const fn of winListeners.pagehide??[])fn();assert.equal(rig.clipReference(),null);assert.equal(rig.clipCurrent(),null);assert.equal(exiting.stopped,true);
 assert.equal(JSON.stringify([...storage]),historyBeforeRef);assert.ok(!Object.hasOwn(rig.json(),'clipReference'));assert.ok(!Object.hasOwn(rig.json().settings,'clipReference'));
 // Actual UI, independent analytic FM instead of a private or musical clip.
 function fillFM(rate,width){let phase=0;for(let i=0;i<pcm.length;i++){
   phase+=2*Math.PI*220*2**(width/2*Math.sin(2*Math.PI*rate*i/sr)/1200)/sr;
   pcm[i]=.18*Math.sin(phase)+.045*Math.sin(2*phase+.2);
 }}
 fillFM(5,120);now=0;await begin('visible');await end();await e('guideAnalyze').onclick();
 assert.ok(rig.state().analysis.periodicMotion.length>0);
 assert.equal(e('periodicClipCompare').disabled,true);
 e('cycleCandidate').value='0';e('cycleCandidate').onchange();e('cycleAnalyze').onclick();
 assert.equal(e('periodicClipCompare').disabled,false);assert.equal(e('clipPinPeriodic').disabled,true);
 selectTask('periodic');assert.equal(e('guideCompare').disabled,false);e('guideCompare').onclick();selectTask('steady');
 const periodicA=rig.state().analysis.periodicCycleDetail;
 assert.equal(+e('clipStart').value,periodicA.window.start_s);assert.equal(+e('clipEnd').value,periodicA.window.end_s);
 assert.equal(e('clipPinPeriodic').disabled,false);
 const pStorage=JSON.stringify([...storage]),pJSON=JSON.stringify(rig.json()),pStarts=clipNodes.length;
 e('clipPinPeriodic').onclick();const pRef=rig.clipReference(),pSnap=pRef.measurement;
 assert.equal(pSnap.kind,'periodic');assert.ok(pSnap.crest.count>3&&pSnap.trough.count>3);
 assert.match(e('clipMeasurementStatus').textContent,/山→山.*完全周期/);assert.match(e('clipMeasurementStatus').textContent,/谷→谷.*完全周期/);
 assert.equal(JSON.stringify([...storage]),pStorage);assert.equal(JSON.stringify(rig.json()),pJSON);assert.equal(clipNodes.length,pStarts);
 e('clipEnd').value=String(periodicA.window.end_s-.05);e('clipEnd').oninput();assert.equal(e('clipPinPeriodic').disabled,true);
 e('clipPinPeriodic').onclick();assert.equal(rig.clipReference(),pRef);assert.match(e('clipMeasurementStatus').textContent,/Bにも/);
 e('clipUsePeriodic').onclick();assert.equal(e('clipPinPeriodic').disabled,false);
 e('periodicRateMin').value='4';e('periodicRateMax').value='6';e('periodicWidthMin').value='';e('periodicWidthMax').value='';
 e('periodicTargetAnalyze').onclick();assert.match(e('clipMeasurementStatus').textContent,/異なります/);
 checkFaultHistory('periodicHistorySave','periodicHistoryCaptureWarning','periodicHistoryCondition','clipPinPeriodic');
 e('periodicRateMin').value='4.1';e('periodicRateMin').oninput();assert.equal(pSnap.origin,'none');assert.equal(rig.clipReference(),pRef);
 e('cycleCandidate').value='';e('cycleCandidate').onchange();assert.equal(e('clipPinPeriodic').disabled,true);assert.match(e('clipMeasurementStatus').textContent,/Bにも/);
 fillFM(8,160);now=0;await begin('visible');assert.equal(e('clipPinPeriodic').disabled,true);assert.equal(rig.clipReference(),pRef);
 await end();await e('guideAnalyze').onclick();assert.ok(rig.state().analysis.periodicMotion.length);
 e('cycleCandidate').value='0';e('cycleCandidate').onchange();e('cycleAnalyze').onclick();e('periodicClipCompare').onclick();
 assert.match(e('clipMeasurementStatus').textContent,/幅比較保留/);assert.equal(rig.clipReference(),pRef);
 e('clipFocusSelect').value='periodic:crest_width';e('clipFocusSelect').onchange();assert.match(e('clipFocusStatus').textContent,/幅比較を保留/);assert.doesNotMatch(e('clipFocusStatus').textContent,/参照A：/);
 const pCurrent=rig.currentBlob();assert.notEqual(pRef.blob,pCurrent);
 await e('clipRefPlay').onclick();assert.equal(rig.clipCurrent().audio,pRef.blob);e('clipStop').onclick();
 await e('clipPlay').onclick();assert.equal(rig.clipCurrent().audio,pCurrent);e('clipStop').onclick();
 e('clipPin').onclick();assert.equal(rig.clipReference().measurement,null);e('clipRefClear').onclick();
 assert.equal(JSON.stringify([...storage]),pStorage);
 // Independent original single-tone glide, not a song. Same range is
 // selected for measurement and replay, with no implicit storage or grade.
 function fillGlide(delta){let phase=0;for(let i=0;i<pcm.length;i++){
   const t=i/sr,u=Math.max(0,Math.min(1,(t-.6)/.5));
   phase+=2*Math.PI*220*2**(delta*(1-Math.cos(Math.PI*u))/2400)/sr;
   pcm[i]=.18*Math.sin(phase)+.045*Math.sin(2*phase+.2);
 }}
 for(const id of ['glideRangeWidthMin','glideRangeWidthMax','glideRangeTimeMin','glideRangeTimeMax'])e(id).value='';
 fillGlide(300);now=0;await begin('visible');await end();await e('guideAnalyze').onclick();
 selectTask('glide');assert.equal(e('guideCompare').hidden,false);assert.equal(e('guideCompare').disabled,true);assert.equal(e('glideClipCompare').disabled,true);
 e('glideStart').value='.2';e('glideEnd').value='1.8';e('glideAnalyze').onclick();
 assert.equal(rig.state().analysis.glideObservation.status,'measured');assert.equal(e('glideClipCompare').disabled,false);
 assert.equal(e('guideCompare').disabled,false);e('guideCompare').onclick();assert.equal(e('clipPinGlide').disabled,false);assert.equal(+e('clipStart').value,.2);assert.equal(+e('clipEnd').value,1.8);
 const gJSON=JSON.stringify(rig.json()),gStorage=JSON.stringify([...storage]),gPlay=clipNodes.length;
 e('clipPinGlide').onclick();const gRef=rig.clipReference(),gSnap=gRef.measurement;
 assert.equal(gSnap.kind,'glide');assert.equal(gSnap.basis,'observed_endpoints');assert.ok(gSnap.change_cent>280&&gSnap.change_cent<320);
 assert.match(e('clipMeasurementStatus').textContent,/計測基準：区間両端3点/);assert.match(e('clipMeasurementStatus').textContent,/10〜90%/);
 assert.equal(JSON.stringify(rig.json()),gJSON);assert.equal(JSON.stringify([...storage]),gStorage);assert.equal(clipNodes.length,gPlay);
 e('clipEnd').value='1.7';e('clipEnd').oninput();assert.equal(e('clipPinGlide').disabled,true);e('clipPinGlide').onclick();assert.equal(rig.clipReference(),gRef);
 e('clipUseGlide').onclick();assert.equal(e('clipPinGlide').disabled,false);
 e('glideRangeWidthMin').value='250';e('glideRangeWidthMax').value='350';e('glideRangeWidthMin').oninput();
 assert.equal(e('clipPinGlide').disabled,true);assert.equal(e('guideCompare').disabled,true);e('glideAnalyze').onclick();
 assert.match(e('clipMeasurementStatus').textContent,/異なります/);assert.match(e('clipMeasurementStatus').textContent,/両端の持続観測中央値/);
 checkFaultHistory('glideHistorySave','glideHistoryCaptureWarning','glideHistoryCondition','clipPinGlide');
 assert.equal(gSnap.basis,'observed_endpoints');e('glideRangeWidthMin').value='';e('glideRangeWidthMax').value='';e('glideRangeWidthMin').oninput();
 fillGlide(-300);now=0;await begin('visible');assert.equal(e('clipPinGlide').disabled,true);assert.equal(rig.clipReference(),gRef);
 await end();await e('guideAnalyze').onclick();e('glideStart').value='.2';e('glideEnd').value='1.8';e('glideAnalyze').onclick();e('glideClipCompare').onclick();
 assert.equal(rig.state().analysis.glideObservation.status,'measured');assert.match(e('clipMeasurementStatus').textContent,/移動方向.*異なります/);
 const gCurrent=rig.currentBlob();assert.notEqual(gRef.blob,gCurrent);
 await e('clipRefPlay').onclick();assert.equal(rig.clipCurrent().audio,gRef.blob);e('clipStop').onclick();
 await e('clipPlay').onclick();assert.equal(rig.clipCurrent().audio,gCurrent);e('clipStop').onclick();
 e('clipPin').onclick();assert.equal(rig.clipReference().measurement,null);e('clipRefClear').onclick();assert.equal(JSON.stringify([...storage]),gStorage);
 selectTask('dynamic');assert.equal(e('guideCompare').hidden,true);
 // Two independent elementary tones with silence between them. The
 // middle-phase A/B span includes the gap unchanged but only two subranges
 // contribute to the note/interval summary.
 function fillInterval(factor){let phase=0;for(let i=0;i<pcm.length;i++){
   const t=i/sr,hz=(t<.9?220:330)*factor;phase+=2*Math.PI*hz/sr;
   pcm[i]=t>.8&&t<1.1?0:.18*Math.sin(phase)+.045*Math.sin(2*phase+.2);
 }}
 selectTask('interval');fillInterval(1);now=0;await begin('visible');await end();await e('guideAnalyze').onclick();
 assert.equal(e('guideCompare').disabled,true);assert.equal(e('intervalClipCompare').disabled,true);
 function intervalMeasure(phase='middle'){
   e('intervalNote1').value='A3';e('intervalNote2').value='E4';
   e('intervalStart1').value='.15';e('intervalEnd1').value='.7';e('intervalStart2').value='1.25';e('intervalEnd2').value='1.85';
   e('intervalPhase').value=phase;e('intervalAnalyze').onclick();assert.ok(rig.state().analysis.targetIntervalPractice);
 }
 intervalMeasure();assert.equal(e('guideCompare').disabled,false);e('guideCompare').onclick();
 const iMeasure=rig.state().analysis.targetIntervalPractice;
 assert.equal(+e('clipStart').value,iMeasure.first.start_s);assert.equal(+e('clipEnd').value,iMeasure.second.end_s);
 assert.equal(e('clipPinInterval').disabled,false);
 checkFaultHistory('intervalHistorySave','intervalHistoryCaptureWarning','intervalHistoryCondition','clipPinInterval');
 const iJSON=JSON.stringify(rig.json()),iStorage=JSON.stringify([...storage]),iNodes=clipNodes.length;
 e('clipPinInterval').onclick();const iRef=rig.clipReference(),iSnap=iRef.measurement;
 assert.equal(iSnap.kind,'interval');assert.equal(iSnap.phase,'middle');assert.ok(Math.abs(iSnap.interval_error_cent)<10);
 assert.match(e('clipMeasurementStatus').textContent,/1音目.*2音目/s);assert.match(e('clipMeasurementStatus').textContent,/間.*再生のみ・計測の対象外/);
 assert.equal(JSON.stringify(rig.json()),iJSON);assert.equal(JSON.stringify([...storage]),iStorage);assert.equal(clipNodes.length,iNodes);
 // A single selected note cannot replace the paired reference.
 e('intervalSeek1').onclick();assert.equal(e('clipPinInterval').disabled,true);e('clipPinInterval').onclick();assert.equal(rig.clipReference(),iRef);
 e('clipUseInterval').onclick();assert.equal(e('clipPinInterval').disabled,false);
 e('intervalPhase').value='whole';e('intervalPhase').onchange();assert.equal(e('clipPinInterval').disabled,true);assert.equal(e('guideCompare').disabled,true);
 intervalMeasure('whole');e('intervalClipCompare').onclick();assert.match(e('clipMeasurementStatus').textContent,/異なります/);
 fillInterval(2);now=0;await begin('visible');assert.equal(e('clipPinInterval').disabled,true);assert.equal(rig.clipReference(),iRef);
 await end();await e('guideAnalyze').onclick();intervalMeasure();e('guideCompare').onclick();
 assert.match(e('clipMeasurementStatus').textContent,/同方向に大きくずれている/);assert.match(e('clipMeasurementStatus').textContent,/比較保留/);
 const iCurrent=rig.currentBlob();assert.notEqual(iRef.blob,iCurrent);
 await e('clipRefPlay').onclick();assert.equal(rig.clipCurrent().audio,iRef.blob);e('clipStop').onclick();
 await e('clipPlay').onclick();assert.equal(rig.clipCurrent().audio,iCurrent);e('clipStop').onclick();e('clipRefClear').onclick();
 assert.equal(JSON.stringify([...storage]),iStorage);
 // Simplified entry point uses the same microphone, target plan, analysis
 // and local-only data. It refuses to silently clear other exercises.
 e('intervalPlanEnabled').checked=true;e('quickNote').value='A3';await e('quickStart').onclick();
 assert.equal(e('intervalPlanEnabled').checked,true);assert.match(e('quickStatus').textContent,/別の練習目標/);
 e('intervalPlanEnabled').change();
 assert.equal(e('quickGoalConflictPanel').hidden,false);assert.match(e('quickGoalDisable').textContent,/2音の目標/);
 const priorIntervalNote=e('intervalNote1').value,goalConflictMic=mic; e('quickGoalDisable').onclick();
 assert.equal(e('intervalPlanEnabled').checked,false);assert.equal(e('intervalNote1').value,priorIntervalNote);assert.equal(mic,goalConflictMic);
 e('periodicPlanEnabled').checked=false;e('glideRangePlanEnabled').checked=false;
 e('quickLower').onclick();assert.equal(e('quickNote').value,'G#3');e('quickHigher').onclick();assert.equal(e('quickNote').value,'A3');
 for(let i=0;i<pcm.length;i++)pcm[i]=.16*Math.sin(2*Math.PI*220*i/sr);
 e('quickFocus').value='target:center';e('guideFeedback').value='visible';now=0;
 const qStart=e('quickStart').onclick();releaseMic();await qStart;assert.ok(rig.state().running);assert.equal(e('quickCheck').disabled,true);
 await end();assert.equal(e('quickCheck').disabled,false);await e('quickCheck').onclick();assert.equal(e('quickMode').disabled,false);
 assert.equal(e('quickResultPanel').hidden,false);assert.match(e('quickResult').textContent,/同じ高さ|半音|十分に測れません/);checkReviewGraph('quick',true);
 const oldSingle=rig.currentBlob(),oldSingleSession=rig.state().sessionId,oldSingleMic=mic,oldSingleHistory=JSON.stringify([...storage]);
 e('targetStart').value='0.25';e('targetStart').oninput();
 assert.ok(!rig.state().analysis.targetPractice);assert.equal(e('quickResultPanel').hidden,true);assert.equal(e('quickReviewGraph').hidden,true);assert.equal(e('quickReviewGraph').open,false);
 assert.equal(e('quickHistorySave').disabled,true);assert.equal(e('quickListen').hidden,false);assert.match(e('quickStatus').textContent,/詳しい画面で測定条件を変更.*結果を見る/);
 e('targetAnalyze').onclick();assert.equal(e('quickResultPanel').hidden,true);
 await e('quickCheck').onclick();assert.equal(e('quickResultPanel').hidden,false);
 assert.equal(rig.currentBlob(),oldSingle);assert.equal(rig.state().sessionId,oldSingleSession);assert.equal(mic,oldSingleMic);assert.equal(JSON.stringify([...storage]),oldSingleHistory);
 e('quickFocus').value='target:width';e('quickFocus').onchange();assert.match(e('quickResult').textContent,/録音時の目標音：A3.*(揺れ|十分に測れません)/s);
 e('quickHigher').onclick();assert.notEqual(e('quickNote').value,'A3');assert.match(e('quickResult').textContent,/録音時の目標音：A3/);
 // Repeat only after explicitly selecting a supported reference. No recording,
 // history, audio pin or export is triggered by this button.
 assert.equal(e('quickRepeat').hidden,false);assert.match(e('quickOutcome').textContent,/1回の結果だけでは安定/);assert.match(e('quickNextText').textContent,/同じ音/);assert.equal(e('quickListen').hidden,true);assert.equal(e('quickReviewListen').hidden,false);
 const firstSession=rig.state().sessionId,firstBlob=rig.currentBlob(),firstMic=mic;
 e('quickRepeat').onclick();assert.equal(e('quickNote').value,'A3');assert.equal(mic,firstMic);assert.equal(rig.currentBlob(),firstBlob);
 assert.equal(e('quickPractice').scrolled,true);assert.match(e('quickStatus').textContent,/同じ音・同じ/);
 const repeat=e('quickStart').onclick();releaseMic();await repeat;
 assert.notEqual(rig.state().sessionId,firstSession);assert.equal(e('quickPreviousResult').hidden,true);
 await end();await e('quickCheck').onclick();
 assert.equal(e('quickPreviousResult').hidden,false);assert.match(e('quickPreviousResult').textContent,/前回の参考値.*揺れ/);
 assert.match(e('quickPreviousResult').textContent,/2回の結果だけで上達は判断できません/);
 const ref=rig.quickPrevious().reference;
 assert.deepEqual(Object.keys(ref).sort(),['displayMode','high','note','partial','session','simpleDisplayMode','snapshot']);
 assert.equal(rig.clipReference(),null);
 assert.equal(JSON.stringify(rig.json()).includes('quickPrevious'),false);
 const current={session:rig.state().sessionId,note:ref.note,snapshot:ref.snapshot,scope:'',displayMode:ref.displayMode,simpleDisplayMode:ref.simpleDisplayMode};
 assert.equal(rig.quickPreviousText(ref,{...current,session:ref.session},'target:center'),'');
 assert.equal(rig.quickPreviousText(ref,{...current,note:'C4'},'target:center'),'');
 assert.match(rig.quickPreviousText(ref,{...current,scope:'partial'},'target:center'),/直接比べない/);
 assert.match(rig.quickPreviousText(ref,{...current,snapshot:{...ref.snapshot,duration_s:ref.snapshot.duration_s+.1}},'target:center'),/直接比べない/);
 assert.match(rig.quickPreviousText(ref,{...current,snapshot:{...ref.snapshot,estimator:'different'}},'target:center'),/直接比べない/);
 assert.match(rig.quickPreviousText(ref,{...current,snapshot:{...ref.snapshot,uncertain:true}},'target:center'),/十分に測れず/);
 assert.equal(ref.displayMode,'visible');
 assert.equal(ref.simpleDisplayMode,'hidden');
 assert.match(rig.quickPreviousText(ref,{...current,simpleDisplayMode:'visible'},'target:center'),/かんたん画面の音程表示の設定が異なる.*直接比べない/);
 assert.match(rig.quickPreviousText(ref,{...current,simpleDisplayMode:null},'target:center'),/かんたん画面の音程表示の条件が分からない/);
 // With simple cue explicitly opted in, the existing accepted note is
 // rendered only during recording. Post-capture checkbox edits do not
 // alter the recorded display condition.
 const noCueAnalysis=JSON.stringify(rig.state().analysis);e('quickRepeat').onclick();e('quickLivePitch').checked=true;
 const visibleRepeat=e('quickStart').onclick();assert.equal(e('quickLivePitch').disabled,true);
 e('quickLivePitch').checked=false;releaseMic();await visibleRepeat;
 assert.equal(e('quickLivePitchPanel').hidden,false);
 for(let i=0;i<20;i++){now+=25;rig.tick(now)}
 assert.match(e('quickLivePitchText').textContent,/今の音：A3/);
 await end();assert.equal(e('quickLivePitchPanel').hidden,true);
 await e('quickCheck').onclick();
 assert.match(e('quickPreviousResult').textContent,/かんたん画面の音程表示の設定が異なる.*直接比べない/);
 assert.match(e('quickHistoryScope').textContent,/かんたん画面の表示：あり/);
 assert.equal(JSON.stringify(rig.state().analysis),noCueAnalysis);

 for(const mode of ['visible','hidden']){
  assert.match(rig.quickPreviousText({...ref,displayMode:mode},{...current,displayMode:mode},'target:center'),/上達は判断できません/);
 }
 assert.match(rig.quickPreviousText(ref,{...current,displayMode:'hidden'},'target:center'),/音程表示の設定が異なる.*直接比べない/);
 for(const mode of [null,undefined,'unknown']){
  assert.match(rig.quickPreviousText(ref,{...current,displayMode:mode},'target:center'),/条件が分からない.*直接比べない/);
  assert.match(rig.quickPreviousText({...ref,displayMode:mode},current,'target:center'),/条件が分からない.*直接比べない/);
 }
 // The display setting is captured at recording start, not at review time.
 e('quickRepeat').onclick();e('guideFeedback').value='hidden';e('guideFeedback').change();
 const hiddenRepeat=e('quickStart').onclick();releaseMic();await hiddenRepeat;
 assert.equal(rig.state().mode,'hidden');assert.equal(e('quickLivePitchPanel').hidden,true);
 await end();e('guideFeedback').value='visible';e('guideFeedback').change();
 await e('quickCheck').onclick();
 assert.match(e('quickPreviousResult').textContent,/音程表示の設定が異なる.*直接比べない/);
 assert.match(e('quickHistoryScope').textContent,/音程表示：なし/);

 e('quickFocus').value='target:center';e('quickFocus').onchange();
 assert.match(e('quickPreviousResult').textContent,/前回の参考値.*目標音/);
 // A note change cancels the selected reference. A new recording taken without
 // the repeat button must never show a stale previous value.
 e('quickRepeat').onclick();e('quickHigher').onclick();e('quickLower').onclick();
 e('planEnabled').checked=false;
 const n=e('quickStart').onclick();releaseMic();await n;await end();await e('quickCheck').onclick();
 assert.equal(e('quickPreviousResult').hidden,true);
 assert.equal(JSON.stringify([...storage]),iStorage);
 // Select one exercise at a time; switching removes only the simple
 // flow's own unchanged goal. Use two synthetic elementary notes.
 e('quickMode').value='interval';e('quickMode').change();
 assert.equal(e('quickSinglePane').hidden,true);assert.equal(e('quickPairPane').hidden,false);
 assert.equal(e('planEnabled').checked,false);
 e('quickPairNote1').value='A3';e('quickPairNote2').value='E4';
 e('quickPairHigher').onclick();assert.equal(e('quickPairNote1').value,'A#3');assert.equal(e('quickPairNote2').value,'F4');
 e('quickPairLower').onclick();assert.equal(e('quickPairNote1').value,'A3');assert.equal(e('quickPairNote2').value,'E4');
 for(let i=0;i<pcm.length;i++){const t=i/sr;pcm[i]=t>=.09&&t<.72?.16*Math.sin(2*Math.PI*220*t):t>=1.15&&t<1.9?.16*Math.sin(2*Math.PI*330*t):0}
 const pr=e('quickPairStart').onclick();releaseMic();await pr;
 assert.equal(e('quickMode').disabled,true);assert.equal(rig.state().sessionMeta.intervalPracticePlan.first_note,'A3');
 assert.equal(rig.state().sessionMeta.intervalPracticePlan.second_note,'E4');
 assert.ok(!rig.state().sessionMeta.practicePlan);
 await end();
 // A release notice must recover after the outer (simple) check ends,
 // not only after the inner offlineRun finishes.
 rig.offerTestUpdate('0.3.999');assert.equal(e('releaseUpdateButton').disabled,false);
 const intervalCheck=e('quickPairCheck').onclick();assert.equal(e('releaseUpdateButton').disabled,true);
 await intervalCheck;assert.equal(e('releaseUpdateButton').disabled,false,'interval result must re-enable explicit update');
 assert.match(e('releaseUpdateText').textContent,/今すぐ更新しなくても練習/);
 rig.offerTestUpdate(null);
 assert.equal(e('quickPairResultPanel').hidden,false);assert.match(e('quickPairResult').textContent,/録音時の目標音：A3 → E4.*1音目：.*2音目：/s);checkReviewGraph('quickPair',true);
 assert.match(e('quickPairScope').textContent,/実際に2つの音/);assert.match(e('quickPairNextText').textContent,/同じ2音/);assert.equal(e('quickPairListen').hidden,true);assert.equal(e('quickPairReviewListen').hidden,false);
 const oldPair=rig.currentBlob(),oldPairSession=rig.state().sessionId,oldPairMic=mic;
 e('intervalStart1').value='0.25';e('intervalStart1').oninput();
 assert.ok(!rig.state().analysis.targetIntervalPractice);assert.equal(e('quickPairResultPanel').hidden,true);assert.equal(e('quickPairReviewGraph').hidden,true);assert.equal(e('quickPairReviewGraph').open,false);
 assert.equal(e('quickPairHistorySave').disabled,true);assert.equal(e('quickPairListen').hidden,false);assert.match(e('quickPairStatus').textContent,/詳しい画面で測定条件を変更.*結果を見る/);
 e('intervalAnalyze').onclick();assert.equal(e('quickPairResultPanel').hidden,true);
 rig.offerTestUpdate('0.3.999');decodeFailure=true;
 const failedIntervalCheck=e('quickPairCheck').onclick();assert.equal(e('releaseUpdateButton').disabled,true);
 await failedIntervalCheck;decodeFailure=false;assert.equal(e('releaseUpdateButton').disabled,false,'failed check must also release the update control');
 assert.equal(e('quickPairResultPanel').hidden,true);assert.equal(rig.currentBlob(),oldPair);
 rig.offerTestUpdate(null);
 await e('quickPairCheck').onclick();assert.equal(e('quickPairResultPanel').hidden,false);
 assert.equal(rig.currentBlob(),oldPair);assert.equal(rig.state().sessionId,oldPairSession);assert.equal(mic,oldPairMic);assert.equal(JSON.stringify([...storage]),iStorage);
 const pairMic=mic,pairBlob=rig.currentBlob();
 e('quickPairHigher').onclick();assert.notEqual(e('quickPairNote1').value,'A3');assert.match(e('quickPairResult').textContent,/A3 → E4/);
 e('quickPairRepeat').onclick();assert.equal(e('quickPairNote1').value,'A3');assert.equal(e('quickPairNote2').value,'E4');
 assert.equal(mic,pairMic);assert.equal(rig.currentBlob(),pairBlob);assert.equal(JSON.stringify([...storage]),iStorage);
 assert.equal(rig.clipReference(),null);assert.equal(JSON.stringify(rig.json()).includes('quickPairState'),false);
 // A continuous single note cannot be split into the two intended pitches.
 for(let i=0;i<pcm.length;i++)pcm[i]=.16*Math.sin(2*Math.PI*220*i/sr);
 const badpr=e('quickPairStart').onclick();releaseMic();await badpr;await end();await e('quickPairCheck').onclick();
 assert.equal(e('quickPairResultPanel').hidden,false);assert.match(e('quickPairResult').textContent,/時間で分けて確認できません/);assert.equal(e('quickPairSaveUnavailable').hidden,false);assert.match(e('quickPairSaveUnavailable').textContent,/記録できません/);assert.equal(e('quickGlideSaveUnavailable').hidden,true);assert.match(e('quickPairNextText').textContent,/録音を聞く.*何度も録り直す/s);assert.equal(e('quickPairScope').hidden,true);
 assert.equal(rig.state().analysis.targetIntervalPractice,undefined);
 e('quickMode').value='single';e('quickMode').change();assert.equal(e('quickPairPane').hidden,true);assert.equal(e('intervalPlanEnabled').checked,false);assert.equal(e('quickResultPanel').hidden,true);
 // Separately declared advanced goal must not be silently removed.
 e('quickMode').value='interval';e('quickMode').change();e('intervalPlanEnabled').checked=true;e('intervalPlanEnabled').change();
 e('quickMode').value='single';e('quickMode').change();assert.equal(e('intervalPlanEnabled').checked,true);
 const noMic=mic;await e('quickStart').onclick();assert.equal(mic,noMic);assert.match(e('quickStatus').textContent,/別の練習目標/);
 // Third opt-in screen: one intentional periodic exercise, no numeric
 // target, rate/width separate, frozen recorded note and no grade.
 e('intervalPlanEnabled').checked=false;e('intervalPlanEnabled').change();
 e('quickMode').value='periodic';e('quickMode').change();
 assert.equal(e('quickPeriodicPane').hidden,false);assert.equal(e('quickPairPane').hidden,true);assert.equal(e('quickSinglePane').hidden,true);
 e('quickPeriodicNote').value='A3';e('quickPeriodicFocus').value='rate';
 e('quickPeriodicHigher').onclick();assert.equal(e('quickPeriodicNote').value,'A#3');e('quickPeriodicLower').onclick();assert.equal(e('quickPeriodicNote').value,'A3');
 let ph=0;for(let i=0;i<pcm.length;i++){const f=220*2**(45*Math.sin(2*Math.PI*4.5*i/sr)/1200);ph+=2*Math.PI*f/sr;pcm[i]=.16*Math.sin(ph)}
 const periodStart=e('quickPeriodicStart').onclick();releaseMic();await periodStart;
 assert.equal(e('quickMode').disabled,true);assert.equal(rig.state().sessionMeta.practicePlan.intent,'vibrato');assert.ok(!rig.state().sessionMeta.periodicPracticePlan);
 await end();await e('quickPeriodicCheck').onclick();
 assert.equal(e('quickMode').disabled,false);assert.equal(e('quickPeriodicResultPanel').hidden,false);assert.match(e('quickPeriodicResult').textContent,/録音時の見本音：A3.*1秒あたり約/s);checkReviewGraph('quickPeriodic');
 assert.match(e('quickPeriodicScope').textContent,/録音全体の判定ではありません/);assert.match(e('quickPeriodicNextText').textContent,/揺れの速さ/);assert.equal(e('quickPeriodicListen').hidden,true);assert.equal(e('quickPeriodicReviewListen').hidden,false);
 e('quickPeriodicFocus').value='width';e('quickPeriodicFocus').onchange();assert.match(e('quickPeriodicResult').textContent,/半音分/);
 e('quickPeriodicHigher').onclick();assert.notEqual(e('quickPeriodicNote').value,'A3');assert.match(e('quickPeriodicResult').textContent,/録音時の見本音：A3/);
 const periodicMic=mic,periodicBlob=rig.currentBlob();e('quickPeriodicRepeat').onclick();
 assert.equal(e('quickPeriodicNote').value,'A3');assert.equal(mic,periodicMic);assert.equal(rig.currentBlob(),periodicBlob);
 e('quickPeriodicDetails').onclick();assert.equal(e('advancedWorkspace').open,true);assert.equal(e('periodicContextPanel').open,true);assert.equal(e('periodicPlanEnabled').checked,false);
 assert.equal(JSON.stringify([...storage]),iStorage);
 assert.equal(JSON.stringify(rig.json()).includes('quickPeriodicState'),false);
 // Observation history is independent of the five older goal-history stores.
 const obsKey='vocal-analyzer-quick-periodic-observation-v1',priorObs=JSON.stringify([...storage]);
 assert.equal(e('quickPeriodicHistory').hidden,false);assert.equal(e('quickPeriodicSaveUnavailable').hidden,true);assert.equal(e('quickPeriodicHistorySave').disabled,true);
 e('quickPeriodicHistory').open=true;e('quickPeriodicHistoryCondition').value='あ・2秒';e('quickPeriodicHistoryCondition').oninput();
 assert.equal(e('quickPeriodicHistorySave').disabled,false);
 const beforeObservationAnalysis=JSON.stringify(rig.state().analysis);
 e('quickPeriodicHistorySave').onclick();
 assert.equal(e('quickPeriodicHistoryOpen').hidden,false);assert.equal(e('quickPeriodicHistoryOpen').scrolled,true);
 assert.equal(e('quickPeriodicHistorySave').disabled,true);
 const obs=JSON.parse(storage.get(obsKey));assert.equal(obs.entries.length,1);
 const observed=obs.entries[0];assert.equal(observed.note,'A3');assert.equal(observed.session_id,rig.state().sessionId);
 assert.ok(observed.crest.rate_hz>4&&observed.crest.rate_hz<5);assert.ok(observed.crest.width_cent>0);
 assert.equal(JSON.stringify(rig.state().analysis),beforeObservationAnalysis);assert.equal(rig.currentBlob(),periodicBlob);assert.equal(mic,periodicMic);
 assert.equal(JSON.stringify([...storage].filter(([k])=>k!==obsKey)),priorObs);
 e('quickPeriodicHistoryOpen').onclick();assert.equal(e('quickHistoryKind').value,'periodic');
 assert.match(e('quickHistoryGroup').children.find(c=>c.value===e('quickHistoryGroup').value).textContent,/観察記録（目標との比較なし）/);
 assert.match(e('quickHistoryViewEntries').children[0].textContent,/揺れの速さ.*揺れの幅.*選んだ揺れのみ/s);
 assert.equal(e('quickHistoryDetails').hidden,true);assert.equal(e('quickHistoryRepeatWrap').hidden,false);
 assert.match(e('quickHistoryRepeat').textContent,/見本音/);
 // A deleted/corrupt observed group cannot silently apply another note.
 const repeatStorage=JSON.stringify([...storage]),repeatDisplay=e('quickLivePitch').checked;
 const oldAdvancedPlan=e('planEnabled').checked,oldAdvancedNote=e('planNote').value;
 e('quickPeriodicNote').value='C4';storage.set(obsKey,'broken');e('quickHistoryRepeat').onclick();
 assert.equal(e('quickPeriodicNote').value,'C4');assert.equal(e('quickHistoryRepeatWrap').hidden,true);
 storage.set(obsKey,JSON.stringify(obs));e('quickPeriodicHistoryOpen').onclick();e('quickHistoryRepeat').onclick();
 assert.equal(e('quickPeriodicNote').value,'A3');assert.equal(e('quickHistoryView').open,false);
 assert.equal(e('quickLivePitch').checked,repeatDisplay);assert.equal(e('planEnabled').checked,oldAdvancedPlan);assert.equal(e('planNote').value,oldAdvancedNote);
 assert.equal(JSON.stringify([...storage]),repeatStorage);assert.equal(rig.currentBlob(),periodicBlob);assert.equal(mic,periodicMic);
 assert.equal(JSON.stringify(rig.state().analysis),beforeObservationAnalysis);
 e('quickPeriodicHistoryOpen').onclick();
 // Export/restore conflict, malformed data, duplicate and deletion are explicit and confined.
 e('quickObservationExport').onclick();assert.deepEqual(JSON.parse(await downloaded.text()),obs);
 const obsFile=d=>({size:100,text:async()=>JSON.stringify(d)});
 e('quickObservationFile').files=[obsFile(obs)];e('quickObservationFile').onchange();await e('quickObservationImport').onclick();
 assert.match(e('quickObservationStatus').textContent,/0件追加、重複 1件/);
 const invalid=JSON.parse(JSON.stringify(obs));invalid.entries[0].crest.width_cent=null;
 e('quickObservationFile').files=[obsFile(invalid)];e('quickObservationFile').onchange();await e('quickObservationImport').onclick();
 assert.match(e('quickObservationStatus').textContent,/復元できません/);assert.deepEqual(JSON.parse(storage.get(obsKey)),obs);
 const obsConflict=JSON.parse(JSON.stringify(obs));obsConflict.entries[0].condition_key='違う条件';
 e('quickObservationFile').files=[obsFile(obsConflict)];e('quickObservationFile').onchange();await e('quickObservationImport').onclick();
 assert.match(e('quickObservationStatus').textContent,/復元できません/);assert.deepEqual(JSON.parse(storage.get(obsKey)),obs);
 e('quickObservationDeleteEntry').value=observed.id;e('quickObservationDeleteEntry').onchange();e('quickObservationDelete').onclick();
 assert.equal(JSON.parse(storage.get(obsKey)).entries.length,0);
 e('quickObservationFile').files=[obsFile(obs)];e('quickObservationFile').onchange();await e('quickObservationImport').onclick();
 assert.match(e('quickObservationStatus').textContent,/1件追加、重複 0件/);assert.deepEqual(JSON.parse(storage.get(obsKey)),obs);
 assert.equal(JSON.stringify([...storage].filter(([k])=>k!==obsKey)),priorObs);
 // Changing the old measurement invalidates saving, but does not remove history.
 e('quickHistoryView').open=false;
 e('cycleCandidate').value='';e('cycleCandidate').change();
 assert.equal(e('quickPeriodicHistory').hidden,true);assert.deepEqual(JSON.parse(storage.get(obsKey)),obs);
 storage.delete(obsKey);e('quickHistoryView').open=false;
 console.log('PASS explicit periodic observation save, selected-range rate and width, isolated store, export/restore conflicts and deletion, stale invalidation');
 // No oscillation -> honest hold, never a claim that vibrato was absent.
 for(let i=0;i<pcm.length;i++)pcm[i]=.16*Math.sin(2*Math.PI*220*i/sr);
 const steadyPeriod=e('quickPeriodicStart').onclick();releaseMic();await steadyPeriod;await end();await e('quickPeriodicCheck').onclick();
 assert.match(e('quickPeriodicResult').textContent,/揺れがないとは限りません/);assert.equal(e('quickPeriodicSaveUnavailable').hidden,false);assert.match(e('quickPeriodicSaveUnavailable').textContent,/揺れの速さを十分に測れなかった/);assert.equal(e('quickPeriodicScope').hidden,true);assert.equal(e('quickPeriodicHistory').hidden,true);
 e('quickMode').value='single';e('quickMode').change();assert.equal(e('quickPeriodicPane').hidden,true);assert.equal(e('planEnabled').checked,false);assert.equal(e('quickCheck').disabled,true);
 // A separately selected advanced single target cannot be silently cleared
 // or treated as a vibrato goal.
 e('planEnabled').checked=true;e('planIntent').value='direct';e('planEnabled').change();
 e('quickMode').value='periodic';e('quickMode').change();
 const externalPeriodMic=mic;await e('quickPeriodicStart').onclick();assert.equal(mic,externalPeriodMic);assert.equal(e('planEnabled').checked,true);assert.match(e('quickPeriodicStatus').textContent,/別の練習目標/);
 // A quick note preview/shift and a rejected start must not change someone
 // else's advanced vibrato reference. Only a successful preparation sets it.
 e('planIntent').value='vibrato';e('planNote').value='D4';e('planIntent').change();e('quickMode').value='single';e('quickMode').change();
 e('quickNote').value='A3';e('quickHigher').onclick();assert.equal(e('planNote').value,'D4');
 await e('quickStart').onclick();assert.equal(e('planNote').value,'D4');assert.equal(e('planIntent').value,'vibrato');assert.equal(mic,externalPeriodMic);

 // A distinct continuous two-note exercise shares the two-note controls
 // but must not invent an interval or advanced glide target plan.
 e('quickMode').value='glide';e('quickMode').change();
 assert.equal(e('quickPairPane').hidden,false);assert.match(e('quickPairInstruction').textContent,/息を切らずに/);
 const externalGlideMic=mic;await e('quickPairStart').onclick();assert.equal(mic,externalGlideMic);assert.equal(e('planNote').value,'D4');
 e('planEnabled').checked=false;e('planEnabled').change();
 e('quickPairNote1').value='A3';e('quickPairNote2').value='A3';await e('quickPairStart').onclick();
 assert.equal(mic,externalGlideMic);assert.match(e('quickPairStatus').textContent,/高さの違う/);
 e('quickPairNote2').value='C4';
 let phaseGlide=0;for(let i=0;i<pcm.length;i++){const t=i/sr,f=220*2**(300*Math.max(0,Math.min(1,(t-.6)/.65))/1200);phaseGlide+=2*Math.PI*f/sr;pcm[i]=t>.1&&t<1.9?.16*Math.sin(phaseGlide):0;}
 const gStart=e('quickPairStart').onclick();releaseMic();await gStart;assert.equal(e('quickMode').disabled,true);
 assert.ok(!rig.state().sessionMeta.practicePlan&&!rig.state().sessionMeta.intervalPracticePlan&&!rig.state().sessionMeta.glidePracticePlan);
 await end();rig.offerTestUpdate('0.3.999');
 const glideCheck=e('quickPairCheck').onclick();assert.equal(e('releaseUpdateButton').disabled,true);
 await glideCheck;assert.equal(e('releaseUpdateButton').disabled,false,'glide result must re-enable explicit update');
 rig.offerTestUpdate(null);
 assert.equal(e('quickPairResultPanel').hidden,false);assert.match(e('quickPairResult').textContent,/録音時の見本音：A3 → C4.*半音上がりました/s);checkReviewGraph('quickPair');
 assert.match(e('quickPairScope').textContent,/前後の測れなかった部分/);assert.match(e('quickPairNextText').textContent,/録音を聞く.*意図して高さ/s);assert.match(e('quickPairResult').textContent,/端の高さ（参考）/);assert.ok(!rig.state().analysis.glideObservation);
 const beforeGlideRepeat=mic,glideBlob=rig.currentBlob();
 e('quickPairHigher').onclick();assert.match(e('quickPairResult').textContent,/A3 → C4/);
 e('quickPairRepeat').onclick();assert.equal(e('quickPairNote1').value,'A3');assert.equal(e('quickPairNote2').value,'C4');
 assert.equal(mic,beforeGlideRepeat);assert.equal(rig.currentBlob(),glideBlob);
 checkReviewGraph('quickPair',true);e('quickMode').value='interval';e('quickMode').change();assert.equal(e('quickPairResultPanel').hidden,true);assert.equal(e('quickPairReviewGraph').hidden,true);assert.equal(e('quickPairReviewGraph').open,false);assert.equal(e('quickPairCheck').disabled,true);
 e('quickMode').value='glide';e('quickMode').change();assert.equal(e('quickPairResultPanel').hidden,false);
 assert.equal(e('quickGlideHistory').hidden,false);assert.equal(e('quickGlideSaveUnavailable').hidden,true);assert.equal(e('quickPairSaveUnavailable').hidden,true);assert.equal(e('quickPairHistory').hidden,true);
 assert.equal(e('quickGlideManualHelp').hidden,true);assert.equal(e('glideQuickReviewGuide').hidden,true);
 const glideObsKey='vocal-analyzer-quick-glide-observation-v1',beforeGlideObs=JSON.stringify([...storage]);
 storage.set(obsKey,JSON.stringify(obs));
 e('quickGlideHistory').open=true;e('quickGlideHistoryCondition').value='あ・2秒';e('quickGlideHistoryCondition').oninput();
 const glideAnalysis=JSON.stringify(rig.state().analysis),glideMeta=JSON.stringify(rig.state().sessionMeta);
 assert.equal(e('quickGlideHistorySave').disabled,false);e('quickGlideHistorySave').onclick();
 assert.equal(e('quickGlideHistorySave').disabled,true);assert.equal(e('quickGlideHistoryOpen').hidden,false);assert.equal(e('quickGlideHistoryOpen').scrolled,true);
 const glideDoc=JSON.parse(storage.get(glideObsKey)),gEntry=glideDoc.entries[0];
 assert.equal(glideDoc.schema,'quick-glide-observation-v1');assert.deepEqual(gEntry.notes,{first:'A3',second:'C4'});
 assert.ok(gEntry.change_cent>290&&gEntry.change_cent<310);assert.ok(gEntry.duration_ms>400&&gEntry.duration_ms<700);
 assert.equal(JSON.stringify(rig.state().analysis),glideAnalysis);assert.equal(JSON.stringify(rig.state().sessionMeta),glideMeta);
 assert.equal(rig.currentBlob(),glideBlob);assert.equal(mic,beforeGlideRepeat);assert.deepEqual(JSON.parse(storage.get(obsKey)),obs);
 assert.equal(JSON.stringify([...storage].filter(([k])=>k!==obsKey&&k!==glideObsKey)),beforeGlideObs);
 e('quickGlideHistoryOpen').onclick();assert.equal(e('quickHistoryKind').value,'glide');
 assert.match(e('quickHistoryGroup').children.find(c=>c.value===e('quickHistoryGroup').value).textContent,/観察記録.*A3 → C4/);
 assert.match(e('quickHistoryViewEntries').children[0].textContent,/高さの変化.*中央80%.*目標に合ったかは判定しません/s);
 assert.equal(e('quickHistoryDetails').hidden,true);assert.equal(e('quickHistoryRepeatWrap').hidden,false);
 const beforeGlideRepeatStorage=JSON.stringify([...storage]),glideDisplay=e('quickLivePitch').checked;
 e('quickPairNote1').value='G3';e('quickPairNote2').value='B3';
 storage.delete(glideObsKey);e('quickHistoryRepeat').onclick();
 assert.equal(e('quickPairNote1').value,'G3');assert.equal(e('quickPairNote2').value,'B3');assert.equal(e('quickHistoryRepeatWrap').hidden,true);
 storage.set(glideObsKey,JSON.stringify(glideDoc));e('quickGlideHistoryOpen').onclick();e('quickHistoryRepeat').onclick();
 assert.equal(e('quickPairNote1').value,'A3');assert.equal(e('quickPairNote2').value,'C4');assert.equal(e('quickHistoryView').open,false);
 assert.equal(e('quickLivePitch').checked,glideDisplay);assert.equal(JSON.stringify([...storage]),beforeGlideRepeatStorage);
 assert.equal(rig.currentBlob(),glideBlob);assert.equal(mic,beforeGlideRepeat);assert.equal(JSON.stringify(rig.state().analysis),glideAnalysis);
 assert.equal(JSON.stringify(rig.state().sessionMeta),glideMeta);e('quickGlideHistoryOpen').onclick();
 e('quickObservationExport').onclick();assert.deepEqual(JSON.parse(await downloaded.text()),glideDoc);
 // Cross-kind import never writes to either store, and a late async file
 // cannot be restored after changing the selected kind and coming back.
 e('quickObservationFile').files=[obsFile(obs)];e('quickObservationFile').onchange();await e('quickObservationImport').onclick();
 assert.match(e('quickObservationStatus').textContent,/復元できません/);assert.deepEqual(JSON.parse(storage.get(glideObsKey)),glideDoc);
 let resolveGlideFile;
 e('quickObservationFile').files=[{size:100,text:()=>new Promise(r=>{resolveGlideFile=r})}];e('quickObservationFile').onchange();
 const pendingGlideImport=e('quickObservationImport').onclick();
 e('quickHistoryKind').value='periodic';e('quickHistoryKind').onchange();
 assert.match(e('quickObservationTitle').textContent,/揺れ/);
 e('quickHistoryKind').value='glide';e('quickHistoryKind').onchange();
 const modifiedGlide=JSON.parse(JSON.stringify(glideDoc));modifiedGlide.entries[0].session_id='late';modifiedGlide.entries[0].id=JSON.stringify(['late',gEntry.window.start_s,gEntry.window.end_s]);
 resolveGlideFile(JSON.stringify(modifiedGlide));await pendingGlideImport;
 assert.match(e('quickObservationStatus').textContent,/種類・ファイルが変わりました/);assert.deepEqual(JSON.parse(storage.get(glideObsKey)),glideDoc);
 e('quickObservationDeleteEntry').value=gEntry.id;e('quickObservationDeleteEntry').onchange();e('quickObservationDelete').onclick();
 assert.equal(JSON.parse(storage.get(glideObsKey)).entries.length,0);assert.deepEqual(JSON.parse(storage.get(obsKey)),obs);
 e('quickObservationFile').files=[obsFile(glideDoc)];e('quickObservationFile').onchange();await e('quickObservationImport').onclick();
 assert.match(e('quickObservationStatus').textContent,/1件追加、重複 0件/);assert.deepEqual(JSON.parse(storage.get(glideObsKey)),glideDoc);
 e('quickHistoryView').open=false;
 await e('guideAnalyze').onclick();assert.equal(e('quickPairResultPanel').hidden,true);assert.equal(e('quickPairCheck').disabled,false);
 assert.equal(e('quickGlideHistory').hidden,true);assert.deepEqual(JSON.parse(storage.get(glideObsKey)),glideDoc);
 // A single portable backup includes both observation stores without
 // altering the five legacy schemas. Restore is still one-key addition.
 const v2Before=JSON.stringify([...storage]),v1Now=rig.backup(localStorage);
 e('quickHistoryView').open=true;e('advancedWorkspace').open=false;e('historyOverviewPanel').open=false;
 e('quickHistoryBackup').onclick();
 assert.equal(e('advancedWorkspace').open,true);assert.equal(e('historyOverviewPanel').open,true);assert.equal(e('historyOverviewPanel').scrolled,true);
 assert.equal(JSON.stringify([...storage]),v2Before);
 const viewedKind=e('quickHistoryKind').value,viewedGroup=e('quickHistoryGroup').value;
 e('quickHistoryView').scrolled=false;e('backupReturnQuickTop').onclick();
 assert.equal(e('quickHistoryView').open,true);assert.equal(e('quickHistoryView').scrolled,true);
 assert.equal(e('quickHistoryKind').value,viewedKind);assert.equal(e('quickHistoryGroup').value,viewedGroup);
 assert.equal(e('advancedWorkspace').open,true);assert.equal(e('historyOverviewPanel').open,true);
 assert.equal(JSON.stringify([...storage]),v2Before);
 e('backupRefresh').onclick();
 assert.match(e('backupSummary-periodicObservation').textContent,/1件/);
 assert.match(e('backupSummary-glideObservation').textContent,/1件/);
 e('backupExportAll').onclick();assert.match(downloadName,/vocal-seven-practice-history-.*json/);
 const v2Bytes=await downloaded.text(),v2=JSON.parse(v2Bytes);
 assert.equal(v2.schema,'practice-history-backup-v2');
 assert.deepEqual(v2.histories,{...v1Now.histories,periodicObservation:obs,glideObservation:glideDoc});
 assert.deepEqual(rig.validateBackup(v2),v2);assert.equal(JSON.stringify([...storage]),v2Before);
 assert.ok(!v2Bytes.includes('"frames"')&&!v2Bytes.includes('"audio"'));
 const missingObs=structuredClone(v2);delete missingObs.histories.glideObservation;assert.throws(()=>rig.validateBackup(missingObs));
 const swapped=structuredClone(v2);swapped.histories.periodicObservation=glideDoc;assert.throws(()=>rig.validateBackup(swapped));
 const badV2=structuredClone(v2);badV2.histories.glideObservation.entries[0].audio='unexpected';assert.throws(()=>rig.validateBackup(badV2));
 assert.throws(()=>rig.restoreBackup(localStorage,v1Now,'periodicObservation'));
 const conflictV2=structuredClone(v2);conflictV2.histories.periodicObservation.entries[0].condition_key='different';
 assert.throws(()=>rig.restoreBackup(localStorage,conflictV2,'periodicObservation'));assert.equal(JSON.stringify([...storage]),v2Before);
 e('backupFile').files=[{size:v2Bytes.length,text:async()=>v2Bytes}];await e('backupFile').onchange();
 assert.match(e('backupPreview').textContent,/揺れの観察記録：1件.*移動の観察記録：1件/s);
 assert.equal(e('backupOptionPeriodicObservation').disabled,false);assert.equal(e('backupOptionGlideObservation').disabled,false);
 e('backupKind').value='glideObservation';e('backupKind').onchange();
 const navPreview=e('backupPreview').textContent,navStatus=e('backupStatus').textContent,navFile=e('backupFile').files[0];
 e('quickHistoryView').open=false;e('quickHistoryView').scrolled=false;e('backupReturnQuick').onclick();
 assert.equal(e('quickHistoryView').open,true);assert.equal(e('quickHistoryView').scrolled,true);
 assert.equal(e('quickHistoryKind').value,viewedKind);
 assert.equal(e('backupKind').value,'glideObservation');assert.equal(e('backupRestore').disabled,false);
 assert.equal(e('backupPreview').textContent,navPreview);assert.equal(e('backupStatus').textContent,navStatus);assert.equal(e('backupFile').files[0],navFile);
 assert.equal(JSON.stringify([...storage]),v2Before);
 for(const [key,storeKey,expected] of [['periodicObservation',obsKey,obs],['glideObservation',glideObsKey,glideDoc]]){
  e('backupKind').value=key;e('backupKind').onchange();assert.equal(e('backupRestore').disabled,false);
  e('backupRestore').onclick();assert.match(e('backupStatus').textContent,/0件追加、重複 1件/);
  storage.set(storeKey,'broken');const badLocal=JSON.stringify([...storage]);e('backupRestore').onclick();
  assert.match(e('backupStatus').textContent,/復元できません/);assert.equal(JSON.stringify([...storage]),badLocal);
  e('backupExportAll').onclick();assert.match(e('backupStatus').textContent,/バックアップできません/);
  e('backupExport').onclick();assert.deepEqual(JSON.parse(await downloaded.text()),v1Now);
  storage.delete(storeKey);const other=JSON.stringify([...storage]);writeFailure=true;e('backupRestore').onclick();
  assert.match(e('backupStatus').textContent,/quota/);assert.equal(JSON.stringify([...storage]),other);
  writeFailure=false;e('backupRestore').onclick();assert.match(e('backupStatus').textContent,/1件追加/);
  assert.deepEqual(JSON.parse(storage.get(storeKey)),expected);
  assert.equal(JSON.stringify([...storage].filter(([k])=>k!==storeKey)),other);
 }
 const v1Bytes=JSON.stringify(v1Now);e('backupFile').files=[{size:v1Bytes.length,text:async()=>v1Bytes}];await e('backupFile').onchange();
 assert.equal(e('backupOptionPeriodicObservation').disabled,true);assert.equal(e('backupOptionGlideObservation').disabled,true);
 assert.equal(e('backupKind').value,'steady');assert.deepEqual(rig.backup(localStorage),v1Now);
 assert.equal(rig.currentBlob(),glideBlob);assert.equal(mic,beforeGlideRepeat);
 console.log('PASS seven-kind backup v2: exact existing schemas, legacy v1, independent observation restore, invalid and conflicting docs, no writes on failure, no audio');

 storage.delete(obsKey);storage.delete(glideObsKey);console.log('PASS glide observations: scoped path, prospective notes, explicit save, separate store, wrong-kind and stale import rejection, restore/delete and old result invalidation');
 assert.equal(JSON.stringify(rig.json()).includes('quickGlideTrial'),false);
 assert.equal(JSON.stringify([...storage]),iStorage);
 // A denied microphone does not destroy an existing recording. Empty
 // capture must not create a playable/analysable phantom file or stale audio.
 e('quickMode').value='single';e('quickMode').change();e('planEnabled').checked=false;e('intervalPlanEnabled').checked=false;e('periodicPlanEnabled').checked=false;e('glideRangePlanEnabled').checked=false;
 const keepBlob=rig.currentBlob();assert.ok(keepBlob);micFailure=true;await e('quickStart').onclick();assert.equal(rig.currentBlob(),keepBlob);micFailure=false;
 assert.match(e('quickStatus').textContent,/残っているのは前の録音/);
 e('quickNote').oninput();assert.match(e('quickStatus').textContent,/残っているのは前の録音/);
 // Getting microphone permission is not a successful recording start.
 // Keep the previous recording and all analysis/export state if recorder
 // construction or start fails, even after partially starting a capture.
 const priorCapture=()=>({session:rig.state().sessionId,analysis:JSON.stringify(rig.state().analysis),meta:JSON.stringify(rig.state().sessionMeta),points:JSON.stringify(rig.state().points),stored:JSON.stringify([...storage]),audio:e('audio').src,detail:e('detailAudio').src,save:e('save').href,export:e('shareAudio').disabled});
 const beforeLateFailure=priorCapture();
 for(const [mode,prefix] of [['single','quick'],['interval','quickPair'],['glide','quickPair'],['periodic','quickPeriodic']]){
  e('quickMode').value=mode;e('quickMode').change();
  for(const id of ['planEnabled','intervalPlanEnabled','periodicPlanEnabled','glideRangePlanEnabled'])e(id).checked=false;
  if(prefix==='quickPair'){e('quickPairNote1').value='A3';e('quickPairNote2').value='C4'}else if(prefix==='quickPeriodic')e('quickPeriodicNote').value='A3';else e('quickNote').value='A3';
  for(const failure of ['construct','start','after-start']){
   recorderFailure=failure;const stopped=trackStops,attempt=e(prefix+'Start').onclick();releaseMic();await attempt;await Promise.resolve();recorderFailure=null;
   assert.equal(rig.state().running,false);assert.equal(rig.currentBlob(),keepBlob);assert.deepEqual(priorCapture(),beforeLateFailure);
   assert.equal(trackStops,stopped+1);assert.equal(clipContexts.at(-1).state,'closed');assert.equal(e(prefix+'Start').disabled,false);
   assert.match(e(prefix+'Status').textContent,/残っているのは前の録音/);
   if(failure!=='construct')assert.equal(recorder.state,'inactive');
  }
 }
 e('quickMode').value='single';e('quickMode').change();
 for(const id of ['planEnabled','intervalPlanEnabled','periodicPlanEnabled','glideRangePlanEnabled'])e(id).checked=false;
 emptyCapture=true;const emptyStart=e('quickStart').onclick();releaseMic();await emptyStart;e('stop').onclick();await Promise.resolve();emptyCapture=false;
 assert.equal(rig.currentBlob(),null);assert.equal(e('quickCheck').disabled,true);assert.equal(e('quickListen').disabled,true);assert.equal(e('shareAudio').disabled,true);
 assert.match(e('quickStatus').textContent,/録音の音声データがありません/);assert.match(e('quickStatus').textContent,/歌い方の問題とは限りません/);
 assert.equal(e('quickResultPanel').hidden,true);assert.equal(e('save').hidden,true);assert.equal(e('quickStart').disabled,false);
 const interrupted=e('quickStart').onclick();releaseMic();await interrupted;
 recorder.stop();await Promise.resolve();
 assert.equal(rig.state().running,false);assert.equal(e('quickStart').disabled,false);assert.ok(rig.currentBlob());
 assert.match(e('quickStatus').textContent,/途中で終了/);assert.equal(e('quickCheck').disabled,false);
 // A warning remains after analysis and subsequent editing. The residue
 // can be heard and measured, but cannot enter a simple history or repeat
 // reference as a normal completed exercise.
 await e('quickCheck').onclick();
 assert.equal(e('quickResultPanel').hidden,false);
 assert.match(e('quickOutcome').textContent,/残った音声だけを調べました/);
 assert.match(e('quickStatus').textContent,/途中で終了/);
 assert.equal(e('captureWarning').hidden,false);assert.match(e('captureWarning').textContent,/途中で終了/);
 assert.match(rig.json().captureIssue,/途中で終了/);assert.match(rig.state().analysis.captureIssue,/途中で終了/);
 assert.match(e('offlineStatus').textContent,/完了/);
 e('offlineSave').onclick();assert.match(JSON.parse(await downloaded.text()).captureIssue,/途中で終了/);
 assert.equal(e('historySave').disabled,true);

 assert.equal(e('quickHistory').hidden,true);
 assert.equal(e('quickRepeat').hidden,true);
 e('quickNote').oninput();assert.match(e('quickStatus').textContent,/途中で終了/);
 const interruptedBlob=rig.currentBlob();
 for(const [mode,prefix] of [['interval','quickPair'],['glide','quickPair'],['periodic','quickPeriodic']]){
  e('quickMode').value=mode;e('quickMode').change();
  e('planEnabled').checked=false;e('intervalPlanEnabled').checked=false;e('periodicPlanEnabled').checked=false;e('glideRangePlanEnabled').checked=false;
  if(prefix==='quickPair'){e('quickPairNote1').value='A3';e('quickPairNote2').value='E4';}
  else e('quickPeriodicNote').value='A3';
  assert.match(e(prefix+'Status').textContent,/途中で終了/);
  assert.match(e(prefix+'Status').textContent,/この練習の目標で録音されたものではありません/);
  micFailure=true;await e(prefix+'Start').onclick();micFailure=false;
  assert.equal(rig.currentBlob(),interruptedBlob);
  assert.match(e(prefix+'Status').textContent,/残っているのは前の録音/);
  assert.match(e(prefix+'Status').textContent,/途中で終了/);
  assert.equal(e(prefix+'Check').disabled,true);
 }
 // A successful new recording removes the previous-session warning, even
 // if the previous failed start came from a different quick exercise.
 e('quickMode').value='single';e('quickMode').change();
 e('planEnabled').checked=false;e('intervalPlanEnabled').checked=false;e('periodicPlanEnabled').checked=false;e('glideRangePlanEnabled').checked=false;
 const recoveredStart=e('quickStart').onclick();releaseMic();await recoveredStart;await end();
 assert.equal(e('captureWarning').hidden,true);assert.match(e('offlineStatus').textContent,/録音できました/);assert.equal(Object.hasOwn(rig.json(),'captureIssue'),false);
 assert.doesNotMatch(e('quickStatus').textContent,/途中で終了|残っているのは前の録音/);
 assert.equal(e('quickCheck').disabled,false);
 await e('quickCheck').onclick();
 assert.doesNotMatch(e('quickOutcome').textContent,/残った音声だけを調べました/);
 // The same persistent warning must reach both shared pair modes and
 // periodic results. Existing interval/periodic/glide measurement rules stay.
 for(const [mode,prefix] of [['interval','quickPair'],['glide','quickPair'],['periodic','quickPeriodic']]){
  e('quickMode').value=mode;e('quickMode').change();
  e('planEnabled').checked=false;e('intervalPlanEnabled').checked=false;e('periodicPlanEnabled').checked=false;e('glideRangePlanEnabled').checked=false;
  if(prefix==='quickPair'){e('quickPairNote1').value='A3';e('quickPairNote2').value='E4';}
  else e('quickPeriodicNote').value='A3';
  for(let i=0;i<pcm.length;i++){const t=i/sr;pcm[i]=mode==='interval'?(t<.75?.16*Math.sin(2*Math.PI*220*t):t>1.15?.16*Math.sin(2*Math.PI*330*t):0):.16*Math.sin(2*Math.PI*220*t);}
  const p=e(prefix+'Start').onclick();releaseMic();await p;
  recorder.stop();await Promise.resolve();
  assert.equal(rig.state().running,false);assert.ok(rig.currentBlob());
  await e(prefix+'Check').onclick();
  assert.equal(e(prefix+'ResultPanel').hidden,false);
  assert.match(e(prefix+'Outcome').textContent,/残った音声だけを調べました/);
  assert.match(e(prefix+'Status').textContent,/途中で終了/);
  if(prefix==='quickPair')assert.equal(e('quickPairHistory').hidden,true);
  const msg=e((mode==='glide'?'quickGlide':prefix)+'SaveUnavailable');assert.equal(msg.hidden,false);assert.match(msg.textContent,/録音に問題があった/);
 }

 // Recorder stop exceptions must not prevent release or keep the next
 // attempt disabled. Received bytes remain only a residual recording;
 // a late callback must not add audio to another session.
 for(const [mode,prefix] of [['single','quick'],['interval','quickPair'],['glide','quickPair'],['periodic','quickPeriodic']]){
  e('quickMode').value=mode;e('quickMode').change();
  for(const id of ['planEnabled','intervalPlanEnabled','periodicPlanEnabled','glideRangePlanEnabled'])e(id).checked=false;
  if(prefix==='quickPair'){e('quickPairNote1').value='A3';e('quickPairNote2').value='C4'}else if(prefix==='quickPeriodic')e('quickPeriodicNote').value='A3';else e('quickNote').value='A3';
  for(const failure of ['throws-empty','throws-partial','throws-then-stop','paused','inactive','error','error-after-stop']){
   const stored=JSON.stringify([...storage]),started=e(prefix+'Start').onclick();releaseMic();await started;
   const cap=recorder,stopped=trackStops,context=clipContexts.at(-1);
   const lateData=cap.ondataavailable,lateStop=cap.onstop,lateError=cap.onerror;
   if(failure==='throws-partial')lateData({data:new Blob(['partial'])});
   if(failure.startsWith('throws'))cap.stop=()=>{
    if(failure==='throws-then-stop'){cap.state='inactive';queueMicrotask(()=>{lateData({data:new Blob(['final'])});lateStop()})}
    throw Error('fixture stop failure');
   };
   if(failure==='error-after-stop')cap.stop=()=>{cap.state='inactive';queueMicrotask(()=>lateError())};
   if(failure==='paused')cap.state='paused';
   if(failure==='inactive'){cap.state='inactive';queueMicrotask(()=>{lateData({data:new Blob(['final'])});lateStop()})}
   if(failure==='error'){cap.state='inactive';lateError();queueMicrotask(()=>{lateData({data:new Blob(['final'])});lateStop()})}
   else e(prefix+'Stop').onclick();
   assert.equal(trackStops,stopped+1);assert.equal(context.state,'closed');
   await new Promise(resolve=>setTimeout(resolve,12));
   assert.equal(rig.state().running,false);assert.equal(e(prefix+'Start').disabled,false);
   assert.match(e(prefix+'Status').textContent,/録音/);assert.equal(JSON.stringify([...storage]),stored);
   if(failure==='throws-empty'||failure==='error-after-stop'){
    assert.equal(rig.currentBlob(),null);assert.equal(e(prefix+'Check').disabled,true);assert.equal(e('shareAudio').disabled,true);
   }else{
    assert.ok(rig.currentBlob());assert.equal(e(prefix+'Check').disabled,false);
    await e(prefix+'Check').onclick();assert.match(e(prefix+'Outcome').textContent,/残った音声だけを調べました/);
    assert.match(e((mode==='glide'?'quickGlide':prefix)+'SaveUnavailable').textContent,/録音に問題があった/);
   }
   const blob=rig.currentBlob(),session=rig.state().sessionId;
   lateData({data:new Blob(['unrelated'])});lateError();lateStop();
   assert.equal(rig.currentBlob(),blob);assert.equal(rig.state().sessionId,session);
   assert.equal(JSON.stringify([...storage]),stored);
  }
 }
 console.log('PASS stop failures, paused/inactive/error, residual/empty audio, late events and mic release in all four modes');
 // Browser input interruption is distinct from the singer being silent.
 // A mute that recovered before stop or recorder pause followed by resume
 // must not appear to be a normal supported recording.
 for(const [mode,prefix] of [['single','quick'],['interval','quickPair'],['glide','quickPair'],['periodic','quickPeriodic']]){
  e('quickMode').value=mode;e('quickMode').change();
  for(const id of ['planEnabled','intervalPlanEnabled','periodicPlanEnabled','glideRangePlanEnabled'])e(id).checked=false;
  if(prefix==='quickPair'){e('quickPairNote1').value='A3';e('quickPairNote2').value='C4'}else if(prefix==='quickPeriodic')e('quickPeriodicNote').value='A3';else e('quickNote').value='A3';
  const original=rig.currentBlob(),previous=priorCapture(),stops=trackStops;
  track.readyState='ended';const unusable=e(prefix+'Start').onclick();releaseMic();await unusable;track.readyState='live';
  assert.equal(rig.state().running,false);assert.equal(rig.currentBlob(),original);assert.deepEqual(priorCapture(),previous);assert.equal(trackStops,stops+1);
  for(const interruption of ['mute-recovered','paused-resumed','muted-at-start','disabled-at-stop','ended-event','ended-at-stop','normal']){
   const stored=JSON.stringify([...storage]);track.muted=interruption==='muted-at-start';
   const started=e(prefix+'Start').onclick();releaseMic();await started;assert.equal(rig.state().running,true);
   const oldMute=track.onmute,oldEnded=track.onended,oldPause=recorder.onpause;
   const stopped=trackStops,context=clipContexts.at(-1);
   if(interruption==='mute-recovered'){track.muted=true;track.onmute?.();track.muted=false;}
   if(interruption==='paused-resumed'){recorder.state='paused';recorder.onpause?.();recorder.state='recording';}
   if(interruption==='disabled-at-stop')track.enabled=false;
   if(interruption==='ended-event'){track.readyState='ended';track.onended?.();}
   if(interruption==='ended-at-stop')track.readyState='ended';
   if(interruption!=='ended-event')e(prefix+'Stop').onclick();
   assert.equal(trackStops,stopped+1);assert.equal(context.state,'closed');track.muted=false;track.enabled=true;track.readyState='live';
   await new Promise(resolve=>setTimeout(resolve,12));
   assert.equal(rig.state().running,false);assert.equal(e(prefix+'Start').disabled,false);assert.ok(rig.currentBlob());
   const issue=rig.json().captureIssue;
   if(interruption==='normal')assert.equal(issue,undefined);else{
    assert.match(issue,/マイク|一時停止/);
    await e(prefix+'Check').onclick();assert.match(e(prefix+'Outcome').textContent,/残った音声だけを調べました/);
    assert.match(e((mode==='glide'?'quickGlide':prefix)+'SaveUnavailable').textContent,/録音に問題があった/);
   }
   const next=e(prefix+'Start').onclick();releaseMic();await next;
   oldMute?.();oldEnded?.();oldPause?.();
   assert.equal(rig.state().running,true);assert.equal(rig.json().captureIssue,undefined);
   e(prefix+'Stop').onclick();await Promise.resolve();
   assert.equal(rig.json().captureIssue,undefined);assert.equal(JSON.stringify([...storage]),stored);
  }
 }
 console.log('PASS microphone unavailable/temporary mute/ended, native pause-resume, stale notifications and next healthy capture in all four modes');


 // A new valid but interrupted-by-silence glide is held. Manual review
 // is navigation, not automatic scope selection, reanalysis or persistence.
 e('quickMode').value='glide';e('quickMode').change();
 e('planEnabled').checked=false;e('intervalPlanEnabled').checked=false;e('periodicPlanEnabled').checked=false;e('glideRangePlanEnabled').checked=false;
 e('quickPairNote1').value='A3';e('quickPairNote2').value='C4';
 for(let i=0;i<pcm.length;i++){const t=i/sr;pcm[i]=t>.12&&t<.76?.16*Math.sin(2*Math.PI*220*t):t>1.15&&t<1.9?.16*Math.sin(2*Math.PI*261.6255653*t):0;}
 const heldStart=e('quickPairStart').onclick();releaseMic();await heldStart;await end();await e('quickPairCheck').onclick();
 assert.equal(e('quickGlideManualHelp').hidden,false);assert.equal(e('quickGlideHistory').hidden,true);
 const heldState=JSON.stringify(rig.state().analysis),heldBlob=rig.currentBlob(),holdMic=mic,heldHistory=JSON.stringify([...storage]);
 const heldInputs=['glideCandidate','glideStart','glideEnd','glideFromNote','glideToNote','glideRangeWidthMin'].map(id=>e(id).value);
 e('advancedWorkspace').open=false;e('glidePanel').open=false;e('quickGlideManualOpen').onclick();
 assert.equal(e('advancedWorkspace').open,true);assert.equal(e('glidePanel').open,true);assert.equal(e('glidePanel').scrolled,true);
 e('glideQuickReviewReturn').onclick();assert.equal(e('quickPairResultPanel').scrolled,true);
 assert.equal(JSON.stringify(rig.state().analysis),heldState);assert.equal(rig.currentBlob(),heldBlob);assert.equal(mic,holdMic);assert.equal(JSON.stringify([...storage]),heldHistory);
 assert.deepEqual(['glideCandidate','glideStart','glideEnd','glideFromNote','glideToNote','glideRangeWidthMin'].map(id=>e(id).value),heldInputs);
 e('quickMode').value='interval';e('quickMode').change();assert.equal(e('quickGlideManualHelp').hidden,true);assert.equal(e('glideQuickReviewGuide').hidden,true);
 e('advancedWorkspace').open=false;e('quickGlideManualOpen').onclick();assert.equal(e('advancedWorkspace').open,false);
 console.log('PASS capture guard: denied preserves prior audio, empty file blocked, unexpected stop safely releases recording');
 console.log('PASS quick glide UI: shared controls, incompatible goal refused, no fake plan, exact recorded seen notes, same recording reference, no save/analysis mutation, modes isolated');

 console.log('PASS quick periodic UI: exclusive exercise, real FM, rate/width, recorded reference, no numeric goal, hold no oscillation, context link and privacy');
 console.log('PASS quick two-note UI: exclusive modes, all observed intervals, hold continuous sound, captured goal, repeat, no storage and advanced goal preserved');
 console.log('PASS quick practice: note shifts, conflicts, real recording/reanalysis, plain result, no storage');
 console.log('PASS interval A/B actual UI: two elementary pitches, middle ranges and gap, phase invalidation, octave shift held, guide, prior/current playback and privacy');
 console.log('PASS glide A/B actual UI: analytic up/down glide, exact selection, distinct bases, invalidation, audio identity and privacy');
 console.log('PASS periodic A/B actual UI: analytic FM, exact interval, target change, candidate clear, new recording, fast width hold, audio identity and privacy');
 console.log('PASS memory-only A/B reference: explicit pin, different recording, exact old/new source and offset, busy/late decode cancellation, replacement, clear and pagehide, no export/storage');
 console.log('PASS bounded clip listening: exact offset and duration, three scheduled repeats, cancellation and interruption, no auto-play, no changes to analysis/history');
 console.log('PASS all-history overview and local backup: five real schema types, one-key restore, deduplication/conflicts, quota/corruption, stale file reads, recording interlock and privacy');
 console.log('PASS multi-task guide: target and 6 other navigation paths, history links, no auto-plan changes, conflict/validation, recording/analysis interlock');
 console.log('PASS guide: conflict/invalid note, async mic failure/snapshot, hidden/visible exact same realtime and PCM analysis, navigation, preview invalidation, local-only explicit save');
})().catch(e=>{console.error(e);process.exitCode=1});
