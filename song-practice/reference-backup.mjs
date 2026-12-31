// Portable, explicit reference backup only. No recording, audio buffer,
// analysis trace, credential, network operation or source-file contents.
import {createSongTimeline} from './timeline.mjs?v=20261231-2000-a';
import {MANUAL_PARTS} from './manual-timeline.mjs?v=20261231-2000-a';
export const REFERENCE_SCHEMA='vocal-analyzer-song-reference-v1';
export const REFERENCE_LIMIT=128*1024;
const fail=message=>{throw TypeError(message||'見本ファイルの形式を確認できません。')};
const int=Number.isSafeInteger,idOk=id=>MANUAL_PARTS.some(p=>p.id===id);
function normalize(raw){
 if(!raw||raw.schema!==REFERENCE_SCHEMA||!['external','demo','local','local-window'].includes(raw.kind)||
    !int(raw.offsetMs)||raw.offsetMs<0||raw.offsetMs>3600000||
    !int(raw.durationMs)||raw.durationMs<1||raw.durationMs>60000||
    (['demo','local'].includes(raw.kind)&&raw.offsetMs!==0)||(raw.kind==='local-window'&&(raw.offsetMs%1000!==0||raw.offsetMs+raw.durationMs>3600000))||
    !idOk(raw.selectedPart)||!Array.isArray(raw.parts)||raw.parts.length!==MANUAL_PARTS.length||!Array.isArray(raw.phrases)||raw.phrases.length>100)fail();
 let total=0;
 const parts=MANUAL_PARTS.map(def=>{
  const matches=raw.parts.filter(p=>p?.id===def.id);
  if(matches.length!==1||!Array.isArray(matches[0].events))fail();
  const input=matches[0].events;total+=input.length;if(total>600)fail('音符・休符は600個までです。');
  const events=input.map(e=>{
   if(!e||!int(e.startMs)||!int(e.endMs)||!['note','rest','unknown'].includes(e.kind))fail();
   const event={startMs:e.startMs,endMs:e.endMs,kind:e.kind};
   if(e.kind==='note'){
    if(!int(e.midi)||e.midi<0||e.midi>127)fail();event.midi=e.midi;
   }else if(Object.hasOwn(e,'midi'))fail();
   return event;
  });
  return {id:def.id,label:def.label,events};
 });
 const phrases=raw.phrases.map((p,i)=>{
  if(!p||!int(p.startMs)||!int(p.endMs)||typeof p.label!=='string'||!p.label.trim()||p.label.length>120)fail();
  return {id:'backup-phrase-'+(i+1),startMs:p.startMs,endMs:p.endMs,label:p.label};
 });
 const timeline=createSongTimeline({durationMs:raw.durationMs,parts,phrases});
 return Object.freeze({schema:REFERENCE_SCHEMA,kind:raw.kind,offsetMs:raw.offsetMs,durationMs:raw.durationMs,selectedPart:raw.selectedPart,timeline});
}
export function serializeReference({kind,offsetMs,durationMs,timeline,selectedPart}={}){
 if(timeline?.durationMs!==durationMs)fail();
 const raw={schema:REFERENCE_SCHEMA,kind,offsetMs,durationMs,selectedPart,
  parts:timeline.parts.map(p=>({id:p.id,events:p.events.map(e=>({...e}))})),
  phrases:timeline.phrases.map(p=>({startMs:p.startMs,endMs:p.endMs,label:p.label}))};
 const checked=normalize(raw),text=JSON.stringify({...raw,parts:checked.timeline.parts.map(p=>({id:p.id,events:p.events})),phrases:checked.timeline.phrases.map(({startMs,endMs,label})=>({startMs,endMs,label}))},null,2);
 if(new TextEncoder().encode(text).byteLength>REFERENCE_LIMIT)fail('見本ファイルが大きすぎます。');
 return text;
}
export function readReferenceBackup(bytes){
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<1||bytes.byteLength>REFERENCE_LIMIT)fail('見本ファイルは128KiB以内です。');
 let raw;try{raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{fail()}
 // Strict shape prevents accidental import of extra sensitive fields.
 if(!raw||typeof raw!=='object'||Object.keys(raw).some(k=>!['schema','kind','offsetMs','durationMs','selectedPart','parts','phrases'].includes(k)))fail();
 return normalize(raw);
}
export function referenceBackupMatches(backup,{kind,offsetMs,durationMs}={}){
 return !!backup&&backup.kind===kind&&backup.offsetMs===offsetMs&&backup.durationMs===durationMs;
}
