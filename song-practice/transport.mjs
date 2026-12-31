import {createTransportAnchor,songPosition} from './timeline.mjs?v=20261231-1700-a';

const finite=Number.isFinite;
const fail=message=>{throw new TypeError(message)};
const validVolume=value=>finite(value)&&value>=0&&value<=1;

// All supplied buffers use the same song-time origin. No implicit track
// padding, alignment, separation, decoding, recording, or microphone access.
// A fixed mix attenuation protects against clipping when several normalized
// PCM tracks are audible; relative per-track gain remains 0..1.
export function createSongTransport(context,tracks,{leadSec=.05,onPlaybackEnd=()=>{}}={}){
 if(!context||!finite(context.currentTime)||typeof context.createBufferSource!=='function'||
    typeof context.createGain!=='function'||!Array.isArray(tracks)||!tracks.length||
    tracks.length>16||typeof onPlaybackEnd!=='function'||!finite(leadSec)||leadSec<0||leadSec>1)fail('Invalid transport');
 const byId=new Map();
 for(const t of tracks){
  if(!t||typeof t.id!=='string'||!t.id.trim()||byId.has(t.id)||!t.buffer||
     !finite(t.buffer.duration)||t.buffer.duration<=0||!validVolume(t.volume??1))fail('Invalid track');
  byId.set(t.id,{buffer:t.buffer,volume:t.volume??1});
 }
 let current=null;
 const longestCommonMs=Math.min(...Array.from(byId.values(),t=>t.buffer.duration*1000));
 function release(g){
  // Each naturally ended or cancelled group owns its own nodes. Never clean
  // up a subsequent seek/start when an old onended arrives.
  if(g.released)return;
  g.released=true;
  for(const {source,gain} of g.nodes){try{source.disconnect()}catch{}try{gain.disconnect()}catch{}}
  try{g.master.disconnect()}catch{}
 }
 function cancel(g,at=context.currentTime){
  if(!g||g.released)return;
  g.stopAt=at;
  for(const {source} of g.nodes)try{source.stop(at)}catch{}
  // Immediate cancellation also disconnects scheduled nodes, including a
  // future start. The graph must not leak audio after a failed start/seek.
  if(at<=context.currentTime)release(g);
 }
 function start({clipStartMs=0,clipEndMs=longestCommonMs,rate=1,loop=false,contextStartSec=context.currentTime+leadSec}={}){
  if(context.state==='closed'||!finite(contextStartSec)||contextStartSec<context.currentTime||
     !finite(clipEndMs)||clipEndMs>longestCommonMs||!finite(rate)||rate<.5||rate>1.5)fail('Invalid playback range or rate');
  const anchor=createTransportAnchor({contextStartSec,clipStartMs,clipEndMs,rate,loop});
  const g={anchor,nodes:[],master:context.createGain(),remaining:0,released:false,stopAt:null};
  try{
   g.master.gain.setValueAtTime(1/byId.size,context.currentTime);
   g.master.connect(context.destination);
   for(const [id,t] of byId){
    const source=context.createBufferSource(),gain=context.createGain();
    g.nodes.push({id,source,gain});g.remaining++;
    source.buffer=t.buffer;source.playbackRate.setValueAtTime(rate,context.currentTime);
    source.loop=loop;source.loopStart=clipStartMs/1000;source.loopEnd=clipEndMs/1000;
    gain.gain.setValueAtTime(t.volume,context.currentTime);
    source.connect(gain);gain.connect(g.master);
    source.onended=()=>{if(--g.remaining===0){release(g);if(current===g&&g.stopAt===null)onPlaybackEnd(g.anchor)}};
   }
   // Both (or all) sources use the exact same audio clock and song offset.
   if(context.currentTime>contextStartSec)fail('Playback scheduling deadline missed');
   for(const {source} of g.nodes){
    source.start(contextStartSec,clipStartMs/1000);
    if(!loop)source.stop(contextStartSec+(clipEndMs-clipStartMs)/1000/rate);
   }
   if(context.currentTime>contextStartSec)fail('Playback scheduling deadline missed');
  }catch(e){cancel(g);throw e}
  cancel(current);current=g;return anchor;
 }
 function stop(){
  if(!current)return false;
  if(current.stopAt!==null)return false;
  current.stopAt=context.currentTime;cancel(current,current.stopAt);return true;
 }
 function position(contextSec=context.currentTime){
  if(!current)return {status:'idle'};
  if(current.stopAt!==null&&contextSec>=current.stopAt)return {status:'stopped'};
  return songPosition(current.anchor,contextSec);
 }
 function setVolume(id,volume){
  const t=byId.get(id);
  if(!t||!validVolume(volume))fail('Invalid track gain');
  if(current&&!current.released){
   const track=current.nodes.find(x=>x.id===id);
   track.gain.gain.setValueAtTime(volume,context.currentTime);
  }
  t.volume=volume;
 }
 return Object.freeze({start,stop,position,setVolume,durationMs:longestCommonMs});
}
