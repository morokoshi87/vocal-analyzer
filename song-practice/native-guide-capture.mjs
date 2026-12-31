// Unlinked technical pilot. Independent local MP3 player and microphone-only
// recorder under one audio lease. Neither media.position nor event elapsed
// time is a microphone sample timestamp. No scoring, persistence or UI.
import {acquireGuideLease} from './guide-recorder.mjs?v=20270101-0330-a';
import {estimateLivePitch} from './live-pitch.mjs?v=20270101-0330-a';
import {measureCaptureLevel} from './capture-level.mjs?v=20270101-0330-a';

export const NATIVE_GUIDE_METHOD='native-media-recorder-pilot-v1';
const MAX_BYTES=2*1024*1024,MIME='audio/webm;codecs=opus';
const fail=message=>Error(message);
const stopTracks=stream=>{for(const track of stream?.getTracks?.()??[])try{track.stop()}catch{}};
function bounded(p,signal,ms,message){
 return new Promise((resolve,reject)=>{
  // Attach handlers even on an already-aborted signal: late API rejection
  // must not become an unhandled rejection.
  const finish=(e,v)=>{clearTimeout(timer);signal.removeEventListener('abort',abort);e?reject(e):resolve(v)};
  const abort=()=>finish(signal.reason??fail('cancelled')),timer=setTimeout(()=>finish(fail(message)),ms);
  Promise.resolve(p).then(v=>finish(null,v),e=>finish(e));
  if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
 });
}
function covers(el,a,b){
 return Number.isFinite(el.duration)&&el.duration>0&&el.duration<=3600&&b<=el.duration&&
  Array.from({length:el.seekable.length},(_,i)=>i).some(i=>el.seekable.start(i)<=a&&el.seekable.end(i)>=b);
}
export function createNativeGuideCapture({
 locks=globalThis.navigator?.locks,doc=globalThis.document,urls=URL,createAudio=()=>new Audio(),
 createDecodeContext=()=>new AudioContext(),createLiveContext=()=>new AudioContext(),
 getStream=()=>navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}}),
 onState=()=>{},onObservation=null
}={}){
 let job=null;
 const cancel=(message='cancelled')=>{if(!job)return false;job.ctrl.abort(fail(message));return true};
 async function start(file,startSec,endSec){
  const length=endSec-startSec;
  if(job||doc?.hidden)throw fail('busy or hidden');
  if(!(file instanceof Blob)||typeof file.name!=='string'||!/\.mp3$/i.test(file.name)||file.size<10||file.size>64*1024*1024||
   !Number.isFinite(startSec)||!Number.isFinite(endSec)||startSec<0||length<.5||length>10)throw fail('invalid source or range');
  if(typeof MediaRecorder!=='function'||!MediaRecorder.isTypeSupported(MIME))throw fail('unsupported recorder');
  const ctrl=new AbortController(),signal=ctrl.signal,j={ctrl,lease:null,el:null,url:null,stream:null,rec:null,decode:null,live:null,input:null,analyser:null,listeners:[]};
  job=j;
  const listen=(target,event,fn)=>{target.addEventListener(event,fn);j.listeners.push([target,event,fn])};
  const observe=event=>new Promise(resolve=>listen(j.el,event,resolve));
  const abortOn=(target,event,message)=>listen(target,event,()=>ctrl.abort(fail(message)));
  const wait=(p,ms,msg)=>bounded(p,signal,ms,msg);
  const active=()=>{if(signal.aborted)throw signal.reason};
  try{
   listen(doc,'visibilitychange',()=>{if(doc.hidden)ctrl.abort(fail('hidden'))});
   onState('preparing');
   const pendingLease=acquireGuideLease(locks).then(lease=>{if(signal.aborted)lease.release?.();return lease});
   j.lease=await wait(pendingLease,2000,'audio lease timeout');
   if(j.lease.status!=='acquired')throw fail('audio lease unavailable');
   active();
   const h=new Uint8Array(await wait(file.slice(0,10).arrayBuffer(),2000,'header timeout'));
   if(h.length!==10||!(h[0]===73&&h[1]===68&&h[2]===51||h[0]===255&&(h[1]&0xe0)===0xe0&&(h[1]&6)===2))throw fail('invalid MP3 header');
   j.el=createAudio();const el=j.el;
   j.url=urls.createObjectURL(file);el.preload='metadata';el.autoplay=false;el.loop=false;
   abortOn(el,'error','media error');
   const loaded=observe('loadedmetadata');el.src=j.url;el.load();
   await wait(loaded,4000,'metadata timeout');active();
   if(!covers(el,startSec,endSec))throw fail('range not seekable');
   if(Math.abs(el.currentTime-startSec)>.001){const seek=observe('seeked');el.currentTime=startSec;await wait(seek,4000,'seek timeout')}
   active();
   if(!covers(el,startSec,endSec)||Math.abs(el.currentTime-startSec)>.2)throw fail('seek position mismatch');
   const seekPosition=el.currentTime;
   onState('permission');
   const pendingStream=Promise.resolve().then(getStream).then(stream=>{if(signal.aborted)stopTracks(stream);return stream});
   j.stream=await wait(pendingStream,30000,'permission timeout');active();
   const tracks=j.stream.getAudioTracks();
   if(tracks.length!==1||tracks[0].readyState!=='live'||!tracks[0].enabled||tracks[0].muted)throw fail('microphone unavailable');
   abortOn(tracks[0],'ended','microphone ended');abortOn(tracks[0],'mute','microphone muted');
   let frame=null,lastObservation=-Infinity;
   if(typeof onObservation==='function'){
    j.live=createLiveContext();
    if(j.live.state!=='running')await wait(j.live.resume(),2000,'input display unavailable');
    active();listen(j.live,'statechange',()=>{if(j.live.state!=='running'&&!j.finishing)ctrl.abort(fail('input display interrupted'))});
    j.input=j.live.createMediaStreamSource(j.stream);j.analyser=j.live.createAnalyser();
    j.analyser.fftSize=j.live.sampleRate>64000?16384:8192;
    j.input.connect(j.analyser); // never connect mic input to the output
    frame=new Float32Array(j.analyser.fftSize);
   }
   const rec=j.rec=new MediaRecorder(j.stream,{mimeType:MIME}),chunks=[];let bytes=0,expectedStop=false,recordStartedAt=0;
   abortOn(rec,'error','recorder error');abortOn(rec,'pause','recorder paused');
   listen(rec,'dataavailable',e=>{if(!e.data?.size||signal.aborted)return;bytes+=e.data.size;if(bytes>MAX_BYTES)ctrl.abort(fail('capture too large'));else chunks.push(e.data)});
   const stopped=new Promise(resolve=>listen(rec,'stop',()=>{if(!expectedStop)ctrl.abort(fail('unexpected capture stop'));resolve()}));
   const started=new Promise(resolve=>listen(rec,'start',()=>{recordStartedAt=performance.now();resolve()}));
   rec.start();await wait(started,2000,'record start timeout');active();
   const playing=observe('playing');
   const play=el.play();Promise.resolve(play).then(()=>{if(signal.aborted)el.pause()},()=>{});
   await wait(Promise.all([play,playing]),2000,'media play timeout');active();
   const mediaPlayingEventDelayMs=performance.now()-recordStartedAt;
   // Watch continuous progression; accept only a reached end after actual
   // advance. Paused/stalled/ended early are not successful partial captures.
   onState('recording');
   await wait(new Promise((resolve,reject)=>{
    let last=seekPosition,advanced=false,lastProgress=performance.now();
    const tick=()=>{
     if(signal.aborted){reject(signal.reason);return}
     if(rec.state!=='recording'||el.error){reject(fail('capture interrupted'));return}
     const now=performance.now(),pos=el.currentTime;
     if(pos>last+.001){advanced=true;last=pos;lastProgress=now}
     if(advanced&&pos>=endSec&&pos<=endSec+.2){resolve(pos);return}
     if(el.paused||el.ended||now-lastProgress>1500||pos>endSec+.2||now-recordStartedAt>14500){reject(fail('media interrupted or late'));return}
     if(frame&&now-lastObservation>=75){
      try{
       lastObservation=now;j.analyser.getFloatTimeDomainData(frame);
       const pitch=estimateLivePitch(frame,j.live.sampleRate),level=measureCaptureLevel(frame.subarray(frame.length-2048));
       onObservation({hz:pitch&&pitch.q>=.95?pitch.f:null,level,elapsedMs:now-recordStartedAt,mediaPosition:pos});
      }catch(e){reject(e);return}
     }
     j.poll=setTimeout(tick,20);
    };tick();
   }),length*1000+2500,'media end timeout');
   const mediaEndPosition=el.currentTime;j.finishing=true;onState('finishing');el.pause();expectedStop=true;rec.stop();
   await wait(stopped,2000,'record stop timeout');active();stopTracks(j.stream);
   if(!bytes||bytes>MAX_BYTES)throw fail('empty capture');
   const blob=new Blob(chunks,{type:rec.mimeType||MIME});
   j.decode=createDecodeContext();
   const buffer=await wait(j.decode.decodeAudioData(await blob.arrayBuffer()),5000,'capture decode timeout');active();
   if(buffer.duration<length-.25||buffer.duration>Math.min(15,length+4)||buffer.numberOfChannels<1||buffer.numberOfChannels>2||buffer.sampleRate<8000||buffer.sampleRate>96000)
    throw fail('capture duration or format unsupported');
   for(let c=0;c<buffer.numberOfChannels;c++)if(buffer.getChannelData(c).some(v=>!Number.isFinite(v)))throw fail('invalid capture sample');
   // Do not reuse the fixed 200ms lead schema of scheduled AudioBuffers.
   // Delay is event observation only; no alignment or corrected pitch trace.
   return {method:NATIVE_GUIDE_METHOD,blob,buffer,requestedStart:startSec,requestedEnd:endSec,seekPosition,mediaEndPosition,mediaPlayingEventDelayMs};
  }finally{
   // Abort outstanding async work, including grants arriving after cleanup.
   ctrl.abort(fail('closed'));clearTimeout(j.poll);
   for(const [target,event,fn] of j.listeners)target.removeEventListener(event,fn);
   try{j.el?.pause()}catch{}
   try{if(j.rec&&j.rec.state!=='inactive')j.rec.stop()}catch{}
   stopTracks(j.stream);
   if(j.el){try{j.el.removeAttribute('src');j.el.load()}catch{}}
   if(j.url)try{urls.revokeObjectURL(j.url)}catch{}
   try{j.input?.disconnect();j.analyser?.disconnect()}catch{}
   if(j.live)try{await j.live.close()}catch{}
   if(j.decode)try{await j.decode.close()}catch{}
   await j.lease?.release?.();
   job=null;
  }
 }
 return Object.freeze({start,cancel,get busy(){return !!job}});
}
