'use strict';
// Exercise the actual top-to-bottom UI using a no-network microphone/recorder
// mock, with actual pitch reanalysis from a basic isolated synthetic note.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)][0][1];
const ctx=new Proxy({}, {get(o,k){return o[k]??(()=>{})},set(o,k,v){o[k]=v;return true}});
const el=id=>({id,value:'',disabled:false,checked:false,textContent:'',innerHTML:'',style:{},children:[],files:[],width:800,height:300,clientWidth:800,clientHeight:300,
 listeners:{},addEventListener(k,f){(this.listeners[k]??=[]).push(f)},removeEventListener(){},change(){this.onchange?.();for(const f of this.listeners.change??[])f()},
 getContext:()=>ctx,getBoundingClientRect:()=>({width:800,height:300,left:0,top:0}),replaceChildren(){this.children=[];this.value=''},append(...items){this.children.push(...items);if(this.children.length===1&&items[0].value)this.value=items[0].value},appendChild(e){this.append(e)},
 setAttribute(){},removeAttribute(){},pause(){},load(){},scrollIntoView(){this.scrolled=true},classList:{values:new Set(),toggle(k,v){if(v)this.values.add(k);else this.values.delete(k)},add(){},remove(){}}});
const ids=[...html.matchAll(/id="([^"]+)"/g)].map(m=>m[1]),els=new Map(ids.map(id=>[id,el(id)])),e=id=>{assert.ok(els.has(id),'unknown ID '+id);return els.get(id)};
for(const [id,val] of Object.entries({span:'5',sens:'0.005',detailZoom:'0',rangeTolerance:'50',rangeMinimum:'1',rangePracticeTolerance:'50',rangePracticeMinimum:'1',planNote:'A3',planIntent:'direct',guideFeedback:'visible',guideTask:'steady',markerType:'フォール',motionLayer:'periodic'}))e(id).value=val;
const doc={getElementById:e,createElement:el,addEventListener(){},querySelectorAll(){return []},body:el('body'),documentElement:el('html')};
const storage=new Map(),localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
let mic=0,micFailure=false,decodeFailure=false,releaseMic=null,now=0,recorder=null;
const sr=12000,pcm=Float32Array.from({length:2*sr},(_,i)=>.16*Math.sin(2*Math.PI*220*i/sr));
const track={readyState:'live',getSettings:()=>({sampleRate:sr}),stop(){}},stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
const nav={mediaDevices:{getUserMedia(){mic++;if(micFailure)return Promise.reject(Error('test mic rejection'));return new Promise(resolve=>{releaseMic=()=>resolve(stream)})}}};
class AC{
 constructor(){this.sampleRate=sr;this.state='running'}
 async resume(){} async close(){this.state='closed'}
 createAnalyser(){return {fftSize:8192,getFloatTimeDomainData(out){for(let i=0;i<out.length;i++)out[i]=pcm[i]}}}
 createMediaStreamSource(){return {connect(){}}}
 async decodeAudioData(){if(decodeFailure)throw Error('test decode failure');return {sampleRate:sr,duration:2,getChannelData(){return pcm}}}
}
class Recorder{
 constructor(){this.mimeType='audio/webm';this.state='inactive';recorder=this}
 start(){this.state='recording'}
 stop(){this.state='inactive';this.ondataavailable({data:new Blob(['mock'])});queueMicrotask(()=>this.onstop())}
}
const rig=new Function('document','window','location','navigator','localStorage','isSecureContext','devicePixelRatio','performance','requestAnimationFrame','cancelAnimationFrame','console','TextEncoder','AudioContext','MediaRecorder','URL','confirm',script+`
return {state(){return {running,sessionId,sessionMeta,mode:recordedPitchDisplayMode,points:JSON.parse(JSON.stringify(points)),analysis:offlineResult}},tick,report(){return {...rangePracticeReport}},json(){return JSON.parse(jsonText())}};`)
(doc,{addEventListener(){},devicePixelRatio:1,AudioContext:AC,MediaRecorder:Recorder},{protocol:'https:'},nav,localStorage,true,1,{now:()=>now},()=>1,()=>{},{warn(){},error(){},log(){}},TextEncoder,AC,Recorder,{createObjectURL(){return 'blob:mock'},revokeObjectURL(){}},()=>true);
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
 assert.equal(rig.state().running,false);assert.equal(e('guideFeedback').disabled,false);assert.equal(e('guideTask').disabled,false);assert.equal(e('guideReview').disabled,false);assert.equal(e('guideListen').disabled,false);assert.equal(e('guideAnalyze').disabled,false);
}
(async()=>{
 assert.equal(e('guideReview').disabled,true);assert.equal(e('guideAnalyze').disabled,true);assert.equal(mic,0);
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
  ['periodic','periodicCyclePanel','periodicHistoryPanel','periodicPlanEnabled',null],
  ['glide','glidePanel','glideHistoryPanel','glideRangePlanEnabled','glideGuideTarget'],
  ['dynamic','dynamicReferencePanel',null,null,null],
  ['voice','voiceReferencePanel',null,null,null],
  ['free','offlineGraph',null,null,null]]){
   selectTask(k);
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
 selectTask('periodic');e('periodicPlanEnabled').checked=true;e('periodicRateMin').value='4';e('periodicRateMax').value='';e('periodicPlanEnabled').change();assert.match(e('guideStatus').textContent,/目標設定を確認/);
 e('periodicRateMax').value='6';e('periodicRateMax').change();assert.match(e('guideStatus').textContent,/4〜6Hz/);
 e('periodicPlanEnabled').checked=false;e('periodicPlanEnabled').change();
 selectTask('glide');e('glideRangeWidthMin').value='100';e('glideRangeWidthMax').value='300';e('glideRangeHold').value='.1';e('glideRangeTolerance').value='25';e('glideRangePlanEnabled').checked=true;e('glideRangePlanEnabled').change();assert.match(e('guideStatus').textContent,/100〜300cent/);
 e('glideRangePlanEnabled').checked=false;e('glideRangePlanEnabled').change();
 assert.equal(JSON.stringify(rig.state().sessionMeta),oldState);assert.equal(JSON.stringify(rig.state().analysis),oldAnalysis);assert.equal(mic,oldMic);assert.equal(JSON.stringify([...storage]),oldStorage);
 assert.equal(Object.hasOwn(rig.json().settings,'guideTask'),false);
 selectTask('dynamic');now=0;await begin('visible');
 // Changing mode in the mock during a capture is ignored by actions (in
 // the actual browser the selector itself is disabled).
 selectTask('voice');e('guidePrepare').onclick();assert.equal(mic,oldMic+1);
 // Stop without using end() because result links correctly wait for analysis.
 e('stop').onclick();await Promise.resolve();assert.equal(e('guideReview').disabled,true);
 await e('guideAnalyze').onclick();assert.equal(e('guideReview').disabled,false);
 e('guideReview').onclick();assert.equal(e('voiceReferencePanel').scrolled,true);
 selectTask('steady');
 console.log('PASS multi-task guide: target and 6 other navigation paths, history links, no auto-plan changes, conflict/validation, recording/analysis interlock');
 console.log('PASS guide: conflict/invalid note, async mic failure/snapshot, hidden/visible exact same realtime and PCM analysis, navigation, preview invalidation, local-only explicit save');
})().catch(e=>{console.error(e);process.exitCode=1});
