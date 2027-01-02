import {acquireAudioLease} from './audio-lease.mjs?v=20270102-0900-a';
import {estimateLivePitch} from './live-pitch.mjs?v=20270102-0900-a';
import {measureCaptureLevel} from './capture-level.mjs?v=20270102-0900-a';

export const GUIDE_CAPTURE_METHOD='mediarecorder-approx-v1';
export const GUIDE_MAX_SECONDS=14;
const MIME='audio/webm;codecs=opus',LEAD=.2,MAX_BYTES=2*1024*1024;
const stopTracks=s=>{for(const t of s?.getTracks?.()??[])try{t.stop()}catch{}};
function bounded(p,ms,message){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer))}
 // Keep the non-queued shared lock semantics. For this recorder, also
 // await completion of our own lock request when releasing it so an
 // immediate next take cannot race the previous callback's release.
export async function acquireGuideLease(locks){
  if(!locks?.request)return acquireAudioLease(locks);
  let request;
  const lease=await acquireAudioLease({request(...args){request=locks.request(...args);return request}});
  if(lease.status!=='acquired')return lease;
  return {...lease,release(){lease.release();return Promise.resolve(request).catch(()=>{})}};
 }

export function createIndependentGuideRecorder({
 context,locks,getStream=()=>navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}}),
 scheduleGuide,onState=()=>{},onCountdown=()=>{},onPosition=()=>{},onPitch=()=>{},onLevel=()=>{},onResult=()=>{}
}){
 let job=null,releasePending=null;
 const stableTrack=t=>t&&t.readyState==='live'&&t.enabled&&!t.muted;
 function listen(j,target,event,fn){target.addEventListener(event,fn);j.listeners.push([target,event,fn])}
 function stopGraph(j){
  if(j.raf)cancelAnimationFrame(j.raf);j.raf=0;clearTimeout(j.timer);
  try{j.stopGuide?.()}catch{}j.stopGuide=null;
  try{j.source?.disconnect()}catch{}j.source=null;
  try{j.analyser?.disconnect()}catch{}j.analyser=null;
  stopTracks(j.stream);
 }
 function cleanup(j){
  for(const [target,event,fn] of j.listeners)target.removeEventListener(event,fn);j.listeners=[];
  if(j.rec){j.rec.onstart=j.rec.onstop=j.rec.ondataavailable=j.rec.onerror=j.rec.onpause=null;try{if(j.rec.state!=='inactive')j.rec.stop()}catch{}}
  stopGraph(j);j.chunks=[];const released=j.lease?.release?.();j.lease=null;return released;
 }
 function settle(j,status,message,result=null){
  if(job!==j)return;
  job=null;
  const cleared=Promise.resolve(cleanup(j)).catch(()=>{});
  releasePending=cleared;
  cleared.then(()=>{
   if(releasePending===cleared)releasePending=null;
   if(result){try{onResult(result)}catch{onState('error','録音を保持できませんでした。前の録音は残っています。');return}}
   onState(status,message);
  });
 }
 const fail=(j,message)=>settle(j,'error',message+' 前の録音は残っています。');
 function cancel(message='録音を中止しました。前の録音は残っています。'){if(!job)return false;settle(job,'cancelled',message);return true}
 function scheduleTimeout(j,ms,message){clearTimeout(j.timer);j.timer=setTimeout(()=>fail(j,message),ms)}
 async function start({clipStartMs,clipEndMs,partId,manualStart=false}={},heldLease=null){
  if(releasePending)await releasePending;
  if(job){heldLease?.release?.();return false}
  const length=clipEndMs-clipStartMs;
  if(!Number.isSafeInteger(clipStartMs)||!Number.isSafeInteger(clipEndMs)||clipStartMs<0||length<500||length>GUIDE_MAX_SECONDS*1000){
   heldLease?.release?.();onState('error','同時再生の録音は0.5〜14秒の範囲を選んでください。');return false;
  }
  if(typeof MediaRecorder!=='function'||!MediaRecorder.isTypeSupported(MIME)||typeof scheduleGuide!=='function'){
   heldLease?.release?.();onState('error','このブラウザでは同時再生の録音に対応していません。');return false;
  }
  const j={listeners:[],chunks:[],bytes:0,lease:null,stream:null,rec:null,timer:null,raf:0,phase:'preparing',range:{clipStartMs,clipEndMs},partId,expectedStop:false};
  job=j;onState('preparing','マイクを準備しています。');
  try{
   const lease=heldLease??await acquireGuideLease(locks);
   if(job!==j){lease.release?.();return false}
   if(lease.status!=='acquired'){fail(j,'別タブの録音・再生との重複を防止できません。');return false}
   j.lease=lease;
   if(context.state!=='running')await bounded(context.resume(),2000,'音声を準備できません。');
   if(job!==j)return false;
   const stream=await getStream();if(job!==j){stopTracks(stream);return false}j.stream=stream;
   const tracks=stream.getAudioTracks();if(tracks.length!==1||!stableTrack(tracks[0]))throw Error('input unavailable');
   for(const event of ['ended','mute'])listen(j,tracks[0],event,()=>fail(j,'録音中にマイク入力が途切れました。'));
   listen(j,context,'statechange',()=>{if(context.state!=='running'&&j.phase!=='decoding')fail(j,'音声処理が中断されました。')});
   if(manualStart){
    j.phase='prepared';scheduleTimeout(j,30000,'開始操作がなかったためマイクを解放しました。');
    onState('prepared','マイク準備完了。30秒以内に録音開始を押してください。');return true;
   }
   return begin(j);
  }catch(e){if(job===j)fail(j,e?.name==='NotAllowedError'?'マイクの許可が得られませんでした。':'録音を開始できませんでした。');return false}
 }
 function confirmStart(){const j=job;if(j?.phase!=='prepared')return false;try{return begin(j)}catch{if(job===j)fail(j,'録音を開始できませんでした。');return false}}
 function begin(j){
  if(job!==j)return false;
  clearTimeout(j.timer);
  if(context.state!=='running'||!stableTrack(j.stream.getAudioTracks()[0]))throw Error('input unavailable');
  j.phase='starting';j.rec=new MediaRecorder(j.stream,{mimeType:MIME});
  j.source=context.createMediaStreamSource(j.stream);j.analyser=context.createAnalyser();
  j.analyser.fftSize=context.sampleRate>64000?16384:8192;
  j.source.connect(j.analyser); // no monitor connection to speakers
  const frame=new Float32Array(j.analyser.fftSize);
  j.rec.onerror=()=>fail(j,'録音処理が中断されました。');j.rec.onpause=()=>fail(j,'録音が一時停止しました。');
  j.rec.ondataavailable=e=>{
   if(job!==j||!e.data?.size)return;
   j.bytes+=e.data.size;if(j.bytes>MAX_BYTES){fail(j,'録音ファイルが上限を超えました。');return}j.chunks.push(e.data);
  };
  j.rec.onstop=()=>{if(job===j)finish(j)};
  j.rec.onstart=()=>{
   if(job!==j)return;
   try{
    const startedClock=context.currentTime,guideStart=startedClock+LEAD;
    j.referenceLeadMs=(guideStart-startedClock)*1000;j.guideStartSec=guideStart;j.phase='recording';
    // The injected guide scheduler must leave no scheduled output if it throws.
    j.stopGuide=scheduleGuide({...j.range,contextStartSec:guideStart,onEnded:()=>{
     if(job!==j||j.phase!=='recording')return;
     j.phase='stopping';j.expectedStop=true;if(j.raf)cancelAnimationFrame(j.raf);j.raf=0;
     try{j.rec.stop();scheduleTimeout(j,3000,'録音の終了を確認できませんでした。')}
     catch{fail(j,'録音を終了できませんでした。')}
    }});
    if(typeof j.stopGuide!=='function')throw Error('unsafe guide');
    scheduleTimeout(j,j.range.clipEndMs-j.range.clipStartMs+2500,'音源の再生終了を確認できませんでした。');
    onState('recording','録音中（音源の位置は目安です）。');
    let last=-Infinity;
    const tick=()=>{
     if(job!==j||j.phase!=='recording')return;
     try{
     const clock=context.currentTime,rel=(clock-guideStart)*1000;
     onCountdown(rel<0?-rel/1000:null);
     onPosition(j.range.clipStartMs+Math.max(0,Math.min(j.range.clipEndMs-j.range.clipStartMs,rel)));
     if(clock-last>=.075){
      last=clock;j.analyser.getFloatTimeDomainData(frame);
      const level=measureCaptureLevel(frame.subarray(frame.length-2048));
      onLevel({...level,elapsedMs:Math.max(0,rel),referenceDurationMs:j.range.clipEndMs-j.range.clipStartMs});
      const raw=estimateLivePitch(frame,context.sampleRate),ms=j.range.clipStartMs+rel-frame.length/context.sampleRate*500;
      if(ms>=j.range.clipStartMs&&ms<j.range.clipEndMs)onPitch({ms,hz:raw&&raw.q>=.95?raw.f:null});
     }
     j.raf=requestAnimationFrame(tick);
     }catch{fail(j,'録音中の表示処理が中断されました。')}
    };tick();
   }catch{fail(j,'録音と音源の再生を開始できませんでした。')}
  };
  scheduleTimeout(j,2000,'録音の開始を確認できませんでした。');
  j.rec.start();return true;
 }
 async function finish(j){
  if(job!==j)return;
  if(!j.expectedStop){fail(j,'録音が途中で終了しました。');return}
  j.phase='decoding';for(const [target,event,fn] of j.listeners)target.removeEventListener(event,fn);j.listeners=[];stopGraph(j);
  try{
   if(!j.bytes||j.bytes>MAX_BYTES)throw Error('no capture');
   const blob=new Blob(j.chunks,{type:j.rec.mimeType||MIME});
   const buffer=await bounded(context.decodeAudioData(await blob.arrayBuffer()),5000,'decode timeout');if(job!==j)return;
   const expected=(j.range.clipEndMs-j.range.clipStartMs)/1000+LEAD;
   if(buffer.duration<expected-.12||buffer.duration>expected+.45||buffer.duration>15||buffer.numberOfChannels<1||buffer.numberOfChannels>2||
      buffer.sampleRate<8000||buffer.sampleRate>96000)throw Error('capture duration');
   for(let c=0;c<buffer.numberOfChannels;c++)if(buffer.getChannelData(c).some(v=>!Number.isFinite(v)))throw Error('capture sample');
   settle(j,'complete','録音が終わりました。音源との時刻は参考です。',{blob,buffer,method:GUIDE_CAPTURE_METHOD,range:j.range,partId:j.partId,referenceLeadMs:j.referenceLeadMs});
  }catch{if(job===j)fail(j,'録音を十分に読み取れませんでした。')}
 }
 return Object.freeze({start,cancel,confirmStart,get busy(){return !!job||!!releasePending},get ready(){return job?.phase==='prepared'}});
}
