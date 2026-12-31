// Pure song-time and selected-part primitives. No access to media, storage,
// recording, network, or the existing practice UI. Times are milliseconds
// on the song timeline, seconds on an AudioContext clock.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const finite=Number.isFinite;
function fail(message){throw new TypeError(message)}
function range(start,end,duration){
 if(!finite(start)||!finite(end)||start<0||end<=start||end>duration)fail('Invalid song interval');
}
function validId(id){return typeof id==='string'&&id.length>0&&id.length<=128&&id.trim()===id}
function cleanEvent(event,duration){
 if(!event||typeof event!=='object')fail('Invalid part event');
 const {startMs,endMs,kind}=event;range(startMs,endMs,duration);
 if(!['note','rest','unknown'].includes(kind))fail('Invalid event kind');
 if(kind==='note'){
  if(!finite(event.midi)||event.midi<0||event.midi>127)fail('Invalid target pitch');
  return Object.freeze({startMs,endMs,kind,midi:event.midi});
 }
 // Explicit rests and unknown spans are different from a supported note.
 if(own(event,'midi'))fail('Non-note event has a target pitch');
 return Object.freeze({startMs,endMs,kind});
}
export function createSongTimeline({durationMs,parts,phrases=[]}={}){
 if(!finite(durationMs)||durationMs<=0||!Array.isArray(parts)||!parts.length||!Array.isArray(phrases))fail('Invalid song timeline');
 const ids=new Set();
 const normalized=parts.map(part=>{
  if(!part||!validId(part.id)||ids.has(part.id)||typeof part.label!=='string'||!part.label.trim()||!Array.isArray(part.events))fail('Invalid or duplicate part');
  ids.add(part.id);
  const events=part.events.map(e=>cleanEvent(e,durationMs)).sort((a,b)=>a.startMs-b.startMs);
  for(let i=1;i<events.length;i++)if(events[i].startMs<events[i-1].endMs)fail('Overlapping events within one part');
  return Object.freeze({id:part.id,label:part.label,events:Object.freeze(events)});
 });
 const phraseIds=new Set(),rows=phrases.map(p=>{
  if(!p||!validId(p.id)||phraseIds.has(p.id)||typeof p.label!=='string'||!p.label.trim())fail('Invalid or duplicate phrase');
  range(p.startMs,p.endMs,durationMs);phraseIds.add(p.id);
  return Object.freeze({id:p.id,startMs:p.startMs,endMs:p.endMs,label:p.label});
 }).sort((a,b)=>a.startMs-b.startMs);
 for(let i=1;i<rows.length;i++)if(rows[i].startMs<rows[i-1].endMs)fail('Overlapping phrases');
 return Object.freeze({durationMs,parts:Object.freeze(normalized),phrases:Object.freeze(rows)});
}
function inInterval(rows,ms){
 // Events are half-open. At a boundary the following event owns that time;
 // missing coverage is unknown, not inferred to be a rest.
 let lo=0,hi=rows.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].startMs<=ms)lo=mid+1;else hi=mid}
 const row=rows[lo-1];
 return row&&ms<row.endMs?row:null;
}
export function selectedTarget(timeline,partId,ms){
 if(!finite(ms)||ms<0||ms>=timeline.durationMs)return {status:'outside'};
 const part=timeline.parts.find(p=>p.id===partId);
 if(!part)return {status:'unavailable-part'};
 const event=inInterval(part.events,ms);
 return event?{status:event.kind,partId,event}:{status:'unknown',partId};
}
export function phraseAt(timeline,ms){
 if(!finite(ms)||ms<0||ms>=timeline.durationMs)return null;
 return inInterval(timeline.phrases,ms);
}
export function createTransportAnchor({contextStartSec,clipStartMs,clipEndMs,rate=1,loop=false}={}){
 if(!finite(contextStartSec)||contextStartSec<0||!finite(rate)||rate<=0||typeof loop!=='boolean')fail('Invalid transport clock');
 range(clipStartMs,clipEndMs,Infinity);
 return Object.freeze({contextStartSec,clipStartMs,clipEndMs,rate,loop});
}
export function songPosition(anchor,contextSec){
 if(!finite(contextSec)||contextSec<anchor.contextStartSec)return {status:'not-started'};
 const elapsed=(contextSec-anchor.contextStartSec)*1000*anchor.rate;
 const length=anchor.clipEndMs-anchor.clipStartMs;
 if(!finite(elapsed))return {status:'unknown'};
 // Snap only arithmetic noise around loop/end boundaries, never musical
 // timing. Bound the tolerance below one millionth of a millisecond.
 const nearest=Math.round(elapsed/length);
 if(!Number.isSafeInteger(nearest))return {status:'unknown'};
 const boundary=nearest*length;
 const d=Math.abs(elapsed-boundary)<=Math.min(1e-7,length*1e-8)?boundary:elapsed;
 if(!anchor.loop&&d>=length)return {status:'ended',songMs:anchor.clipEndMs};
 const pass=anchor.loop?Math.floor(d/length):0;
 return {status:'playing',songMs:anchor.clipStartMs+d-pass*length,pass};
}
// A signed observation, never a success score. The caller must supply
// independent support for both the time mapping and captured source.
// Playback-only/unknown input is not a measured singer, even at target pitch.
export function observeSelectedPitch(timeline,partId,ms,{hz,timeSupported=false,inputSupported=false,sourceSupported=false}={}){
 const target=selectedTarget(timeline,partId,ms);
 if(target.status!=='note')return {status:target.status};
 if(timeSupported!==true)return {status:'timing-held'};
 if(sourceSupported!==true)return {status:'source-held'};
 if(inputSupported!==true||!finite(hz)||hz<=0)return {status:'pitch-held'};
 const targetHz=440*2**((target.event.midi-69)/12);
 return {status:'observed',partId,targetHz,cents:1200*(Math.log2(hz)-Math.log2(targetHz))};
}
