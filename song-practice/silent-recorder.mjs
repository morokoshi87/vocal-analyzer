import {acquireAudioLease} from './audio-lease.mjs?v=20261231-1625-a';
import {createCaptureWindow,createCaptureCollector,captureSongTime} from './capture-window.mjs?v=20261231-1625-a';
import {estimateLivePitch} from './live-pitch.mjs?v=20261231-1625-a';

import {measureCaptureLevel} from './capture-level.mjs?v=20261231-1625-a';

const stopTracks=stream=>{for(const t of stream?.getTracks?.()??[])try{t.stop()}catch{}};
const bounded=(promise,ms,message)=>{
 let id;return Promise.race([promise,new Promise((_,reject)=>{id=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(id));
};
export function createSilentRecorder({
 context,locks,getStream=()=>navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}}),
 onState=()=>{},onPosition=()=>{},onCountdown=()=>{},onPitch=()=>{},onLevel=()=>{},onResult=()=>{},scheduleReference=null
}){
 let job=null,modulePromise=null;
 function cleanup(j){
  clearTimeout(j.timer);if(j.raf)cancelAnimationFrame(j.raf);
  for(const [target,name,fn] of j.listeners)target.removeEventListener(name,fn);
  if(j.node){j.node.port.onmessage=null;j.node.onprocessorerror=null;try{j.node.port.postMessage({type:'cancel'})}catch{}try{j.node.disconnect()}catch{}try{j.node.port.close()}catch{}}
  try{j.source?.disconnect()}catch{}
  try{j.referenceStop?.()}catch{}j.referenceStop=null;
  stopTracks(j.stream);j.lease?.release?.();j.lease=null;
 }
 function settle(j,status,message,result=null,diagnostic=null){
  if(job!==j)return;
  job=null;cleanup(j);
  if(result){try{onResult(result)}catch{onState('error','録音を保持できませんでした。前の録音は残っています。');return}}
  onState(status,message,diagnostic);
 }
 function cancel(reason='録音を中止しました。前の録音は残っています。'){
  if(!job)return false;settle(job,'cancelled',reason);return true;
 }
 function fail(j,message,diagnostic=null){settle(j,'error',message+' 前の録音は残っています。',null,diagnostic)}
 function listen(j,target,name,fn){target.addEventListener(name,fn);j.listeners.push([target,name,fn])}
 async function start({clipStartMs,clipEndMs,partId,manualStart=false,withPlayback=false},heldLease=null){
  if(job){heldLease?.release?.();return false}
  try{createCaptureWindow({sampleRate:context.sampleRate,contextStartFrame:0,clipStartMs,clipEndMs})}catch{heldLease?.release?.();onState('error','録音する範囲は15秒以内にしてください。');return false}
  const j={listeners:[],lease:null,stream:null,node:null,source:null,raf:0,timer:null,started:false,lastPitchFrames:0};
  job=j;onState('preparing','マイクを準備しています。許可が必要な場合は画面を確認してください。');
  try{
   const lease=heldLease??await acquireAudioLease(locks);
   if(job!==j){lease.release?.();return false}
   if(lease.status!=='acquired'){fail(j,lease.status==='busy'?'別のタブで録音・再生中です。そちらを止めてください。':'このブラウザでは録音の重複防止に対応していません。');return false}
   j.lease=lease;
   if(!context.audioWorklet||typeof AudioWorkletNode!=='function'){fail(j,'このブラウザでは試作録音に対応していません。');return false}
   if(context.state!=='running')await bounded(context.resume(),2000,'音声を準備できませんでした。');
   if(job!==j)return false;
   if(!modulePromise)modulePromise=context.audioWorklet.addModule(new URL('./capture-window-worklet.mjs?v=20261231-1625-a',import.meta.url)).catch(e=>{modulePromise=null;throw e});
   await bounded(modulePromise,4000,'録音処理を準備できませんでした。');if(job!==j)return false;
   // Once permission is requested, cancelling the job never permits an old
   // late grant to start recording. Stop that late stream immediately.
   const stream=await getStream();if(job!==j){stopTracks(stream);return false}j.stream=stream;
   const tracks=stream.getAudioTracks();
   if(!tracks.length||tracks.some(t=>t.readyState!=='live'||!t.enabled||t.muted))throw Error('マイクの入力が有効ではありません。');
   for(const t of tracks)for(const event of ['ended','mute'])listen(j,t,event,()=>fail(j,'マイク入力が中断されました。'));
   listen(j,context,'statechange',()=>{if(context.state!=='running')fail(j,'音声処理が中断されました。')});
   if(context.state!=='running')throw Error('音声処理を開始できませんでした。');
   j.begin=()=>beginCapture(j,{clipStartMs,clipEndMs,partId,manualStart,withPlayback});
   if(manualStart){
    // Permission is ready, but the audio graph is not connected and no
    // samples are collected until the owner explicitly starts.
    j.timer=setTimeout(()=>cancel('開始操作がなかったためマイクを解放しました。前の録音は残っています。'),30000);
    onState('prepared','マイク準備完了。30秒以内に「曲に合わせて録音開始」を押してください。');
    return true;
   }
   return j.begin();
  }catch(e){if(job===j)fail(j,e?.name==='NotAllowedError'?'マイクの許可が得られませんでした。':'録音を開始できませんでした。');return false}
 }
 function beginCapture(j,{clipStartMs,clipEndMs,partId,manualStart,withPlayback}){
   if(job!==j)return false;
   clearTimeout(j.timer);j.begin=null;
   if(context.state!=='running'||j.stream.getAudioTracks().some(t=>t.readyState!=='live'||!t.enabled||t.muted))throw Error('マイクが使用できません。');
   const leadSeconds=manualStart||withPlayback?1:.5;
   const startFrame=Math.ceil(context.currentTime*context.sampleRate)+Math.ceil(leadSeconds*context.sampleRate);
   const recordingMessage=withPlayback?'録音中（選んだ音源を再生します）。':'録音中（見本音は鳴らしません）。';
   const plan=createCaptureWindow({sampleRate:context.sampleRate,contextStartFrame:startFrame,clipStartMs,clipEndMs}),collector=createCaptureCollector(plan);
   const node=new AudioWorkletNode(context,'vocal-analyzer-capture-window-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit',processorOptions:plan});
   j.node=node;j.source=context.createMediaStreamSource(j.stream);
   node.onprocessorerror=()=>fail(j,'録音処理が中断されました。');
   node.port.onmessage=e=>{
    if(job!==j)return;
    try{
     const m=e.data;
     if(m?.type==='samples'){
      if(!collector.push(m)){fail(j,'録音データの一部を取得できませんでした。');return}
      const frames=collector.received,need=plan.sampleRate>64000?16384:8192;
      onLevel({...measureCaptureLevel(m.samples),frames,totalFrames:plan.frames,sampleRate:plan.sampleRate});
      if(frames-j.lastPitchFrames>=plan.sampleRate*.075||frames===plan.frames){
       const recent=collector.recent(need);
       if(recent){
        j.lastPitchFrames=frames;
        const raw=estimateLivePitch(recent,plan.sampleRate);
        // Time of the center of the trailing sample window is approximate.
        // Input latency and source identity are still unverified.
        const ms=captureSongTime(plan,plan.contextStartFrame+frames-Math.ceil(need/2));
        onPitch({ms,hz:raw&&raw.q>=.95?raw.f:null});
       }
      }
     }else if(m?.type==='done'){
      const captured=collector.finish(m.reason);
      if(!captured){
       const reason=collector.fault;
       fail(j,(reason==='clock-gap'||reason==='duplicate-conflict')?'録音中に音声処理が途切れました。':reason==='input-missing'?'録音中にマイクの入力が途切れました。':'録音データを十分に取得できませんでした。',
        {reason,received:collector.received,expected:plan.frames,startFrame:plan.contextStartFrame,nextFrame:m.nextFrame,lastFrame:m.lastFrame,duplicates:m.duplicates});return;
      }
      if(!j.started){j.started=true;onState('recording',recordingMessage)}
      settle(j,'complete','録音が終わりました。録音を聞いて確認できます。',{...captured,partId});
     }
    }catch{fail(j,'録音データの処理に失敗しました。')}
   };
   j.source.connect(node);node.connect(context.destination);
   if(withPlayback){
    if(typeof scheduleReference!=='function')throw Error('音源を再生できません。');
    try{
     j.referenceStop=scheduleReference(plan);
     if(typeof j.referenceStop!=='function')throw Error('音源を安全に停止できません。');
    }catch{fail(j,'音源を同時再生できなかったため、録音を中止しました。');return false}
   }
   j.timer=setTimeout(()=>fail(j,'録音の終了を確認できませんでした。'),(clipEndMs-clipStartMs)+4000);
   function tick(){
    if(job!==j)return;
    const now=Math.floor(context.currentTime*context.sampleRate);
    if(now>=plan.contextStartFrame&&!j.started){j.started=true;onCountdown(null);onState('recording',recordingMessage)}
    if(!j.started)onCountdown(Math.max(0,(plan.contextStartFrame-now)/plan.sampleRate));
    const ms=captureSongTime(plan,now);
    onPosition(ms===null?(j.started?clipEndMs:clipStartMs):ms);
    j.raf=requestAnimationFrame(tick);
   }
   onState('armed',withPlayback?'まもなく録音と音源再生を始めます。':'まもなく録音を始めます。見本音は鳴りません。');
   tick();return true;
 }
 function confirmStart(){
  const j=job;if(!j?.begin)return false;
  try{return j.begin()}catch{fail(j,'録音を開始できませんでした。');return false}
 }
 return Object.freeze({start,cancel,confirmStart,get ready(){return typeof job?.begin==='function'},get busy(){return !!job}});
}
