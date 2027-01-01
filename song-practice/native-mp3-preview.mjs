// Experimental single-file local native media playback. Its media-element
// clock is only a listening-position hint, never a sample or microphone clock.
// No URL import, whole-file JS read/decode, recording, analysis or persistence.
import {acquireAudioLease} from './audio-lease.mjs?v=20270102-0200-a';
export const NATIVE_MP3_LIMITS=Object.freeze({bytes:64*1024*1024,seconds:3600,clipSeconds:15});
const error=message=>new Error(message);
function validFile(file){
 return file instanceof Blob&&typeof file.name==='string'&&/\.mp3$/i.test(file.name)&&
  file.size>=10&&file.size<=NATIVE_MP3_LIMITS.bytes;
}
function covers(el,a,b){
 if(!Number.isFinite(el.duration)||a<0||b<=a||b>el.duration)return false;
 for(let i=0;i<el.seekable.length;i++)if(el.seekable.start(i)<=a&&el.seekable.end(i)>=b)return true;
 return false;
}
function until(el,event,signal,timeout=4000){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(error('中止しました。'));return}
  const finish=(e)=>{clearTimeout(timer);el.removeEventListener(event,success);el.removeEventListener('error',failed);signal.removeEventListener('abort',aborted);e?reject(e):resolve()};
  const success=()=>finish(),failed=()=>finish(error('音源を読み取れません。')),aborted=()=>finish(error('中止しました。'));
  const timer=setTimeout(()=>finish(error('音源の応答を待てませんでした。')),timeout);
  el.addEventListener(event,success,{once:true});el.addEventListener('error',failed,{once:true});signal.addEventListener('abort',aborted,{once:true});
 });
}
function bounded(p,signal,timeout=4000){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(error('中止しました。'));return}
  const finish=(e,v)=>{clearTimeout(timer);signal.removeEventListener('abort',abort);e?reject(e):resolve(v)};
  const abort=()=>finish(error('中止しました。')),timer=setTimeout(()=>finish(error('再生を開始できませんでした。')),timeout);
  signal.addEventListener('abort',abort,{once:true});Promise.resolve(p).then(v=>finish(null,v),e=>finish(e));
 });
}
export function createNativeMp3Preview({locks=globalThis.navigator?.locks,createAudio=()=>new Audio(),urls=URL,onState=()=>{},onPosition=()=>{},doc=globalThis.document}={}){
 let current=null,candidate=null,operation=null,playing=false,release=null,monitor=null,watchdog=null,closed=false;
 let busy=false,clip=null;
 const notify=(state,detail={})=>onState(state,detail);
 function dispose(item){if(!item||item.disposed)return;item.disposed=true;item.el.pause();item.el.removeAttribute('src');item.el.load();urls.revokeObjectURL(item.url)}
 function stop(reason='stopped'){
  if(operation)operation.abort();if(monitor!==null)clearInterval(monitor);if(watchdog!==null)clearTimeout(watchdog);
  monitor=watchdog=null;current?.el.pause();release?.();release=null;
  const oldClip=clip;clip=null;playing=false;
  if(oldClip)notify(reason,{position:current?.el.currentTime??null,clip:oldClip});
 }
 function hidden(){if(doc?.hidden)stop('hidden')}
 doc?.addEventListener('visibilitychange',hidden);
 async function prepare(file){
  if(closed||busy||playing||!validFile(file))throw error('64MiB以内のMP3ファイルを選んでください。');
  busy=true;const ctrl=new AbortController();operation=ctrl;let item=null;
  try{
   const header=new Uint8Array(await file.slice(0,10).arrayBuffer());
   if(ctrl.signal.aborted||closed||header.length!==10||!(header[0]===73&&header[1]===68&&header[2]===51||header[0]===255&&(header[1]&0xe0)===0xe0&&(header[1]&6)===2))
    throw error('MP3の先頭情報を確認できません。');
   const el=createAudio(),url=urls.createObjectURL(file);item={el,url,name:file.name};candidate=item;
   el.preload='metadata';el.autoplay=false;el.loop=false;const loaded=until(el,'loadedmetadata',ctrl.signal);
   el.src=url;el.load();await loaded;
   if(ctrl.signal.aborted||closed||!Number.isFinite(el.duration)||el.duration<=0||el.duration>NATIVE_MP3_LIMITS.seconds)
    throw error('60分以内の音源の長さを確認できません。');
   const old=current;current=item;candidate=null;item=null;dispose(old);
   notify('ready',{duration:current.el.duration,name:current.name});return {duration:current.el.duration,name:current.name};
  }finally{if(item){dispose(item);if(candidate===item)candidate=null}if(operation===ctrl)operation=null;busy=false}
 }
 async function play(a,b){
  if(closed||busy||playing||doc?.hidden||!current||!Number.isFinite(a)||!Number.isFinite(b)||b-a>NATIVE_MP3_LIMITS.clipSeconds||!covers(current.el,a,b))
   throw error('再生範囲を確認してください。');
  const item=current,el=item.el,ctrl=new AbortController();operation=ctrl;busy=true;clip={start:a,end:b};
  try{
   const lease=await acquireAudioLease(locks);
   if(lease.status!=='acquired')throw error('別の画面で録音・再生中か、排他機能が使えません。');
   if(ctrl.signal.aborted||closed){lease.release();throw error('中止しました。')}
   release=lease.release;
   if(Math.abs(el.currentTime-a)>.001){
    const seek=until(el,'seeked',ctrl.signal);el.currentTime=a;await seek;
   }
   if(ctrl.signal.aborted||closed||!covers(el,a,b)||Math.abs(el.currentTime-a)>.2)throw error('再生開始位置を確認できません。');
   const seekPosition=el.currentTime;
   const playback=el.play();Promise.resolve(playback).then(()=>{if(ctrl.signal.aborted||closed||current!==item)el.pause()},()=>{});
   await bounded(playback,ctrl.signal);
   if(ctrl.signal.aborted||closed)throw error('中止しました。');
   playing=true;notify('playing',{position:seekPosition,clip});
   let lastPosition=-Infinity;
   const check=()=>{if(el.error||el.ended||el.paused||el.currentTime>=b){stop(el.error?'error':'ended');return}
    const position=el.currentTime;if(position-lastPosition>=.075){lastPosition=position;onPosition(position)}
   };
   monitor=setInterval(check,25);watchdog=setTimeout(()=>stop('timeout'),(b-a+5)*1000);check();
   return {position:seekPosition};
  }catch(e){stop('error');throw e}
  finally{if(operation===ctrl)operation=null;busy=false}
 }
 function close(){if(closed)return;closed=true;stop('closed');doc?.removeEventListener('visibilitychange',hidden);dispose(current);current=null;if(candidate){dispose(candidate);candidate=null}}
 return Object.freeze({prepare,play,stop,close,get busy(){return busy},get playing(){return playing},get current(){return current?{name:current.name,duration:current.el.duration,position:current.el.currentTime,paused:current.el.paused}:null}});
}
