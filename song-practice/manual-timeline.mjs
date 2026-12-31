// Explicitly entered reference targets only; no assumptions about the audio.
// The first preview uses fixed part identities, and no persisted song data.
import {createSongTimeline,phraseAt,selectedTarget} from './timeline.mjs?v=20270101-0430-a';
export const MANUAL_PARTS=Object.freeze([
 Object.freeze({id:'lead',label:'主旋律',color:'#7dd3fc'}),
 Object.freeze({id:'upper',label:'上ハモ',color:'#fda4af'}),
 Object.freeze({id:'lower',label:'下ハモ',color:'#86efac'})
]);
const NOTES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
export function noteName(midi){return NOTES[midi%12]+(Math.floor(midi/12)-1)}
function msText(value){
 if(typeof value!=='string'||!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(value.trim()))throw TypeError('秒数は小数第3位まで入力してください。');
 return Math.round(Number(value)*1000);
}
export function createManualTimeline(durationMs){
 if(!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>60000)throw TypeError('音源の長さを確認してください。');
 let timeline=createSongTimeline({durationMs,parts:MANUAL_PARTS.map(p=>({...p,events:[]}))}),selected='lead',phraseCounter=0;
 function interval(start,end){
  const startMs=msText(start),endMs=msText(end);
  if(startMs<0||endMs<=startMs||endMs>durationMs)throw TypeError('開始・終了を音源の範囲内に指定してください。');
  return {startMs,endMs};
 }
 function select(partId){
  if(!MANUAL_PARTS.some(p=>p.id===partId))throw TypeError('パートを選んでください。');
  selected=partId;
 }
 function addEvent({partId,start,end,kind,midi}){
  if(!MANUAL_PARTS.some(p=>p.id===partId)||!['note','rest','unknown'].includes(kind))throw TypeError('パートと音の種類を確認してください。');
  const event={...interval(start,end),kind};
  if(kind==='note'){
   if(typeof midi!=='string'||!/^\d+$/.test(midi)||!Number.isInteger(Number(midi))||Number(midi)>127)throw TypeError('音の高さを選んでください。');
   event.midi=Number(midi);
  }
  if(timeline.parts.reduce((n,p)=>n+p.events.length,0)>=600)throw TypeError('試作版は音符・休符など600個までです。');
  const part=timeline.parts.find(p=>p.id===partId);
  if(part.events.some(e=>event.startMs<e.endMs&&event.endMs>e.startMs))throw TypeError('同じパートの区間が重なっています。');
  timeline=createSongTimeline({...timeline,parts:timeline.parts.map(p=>p.id===partId?{...p,events:[...p.events,event]}:p)});
 }
 function replacePartEvents(partId,events){
  if(!MANUAL_PARTS.some(p=>p.id===partId)||!Array.isArray(events)||!events.length||
    events.some(e=>e.kind!=='note'||!Number.isSafeInteger(e.startMs)||!Number.isSafeInteger(e.endMs)||!Number.isInteger(e.midi)))throw TypeError('取り込む音符を確認してください。');
  if(timeline.parts.filter(p=>p.id!==partId).reduce((n,p)=>n+p.events.length,0)+events.length>600)throw TypeError('試作版は音符・休符など600個までです。');
  const updated=createSongTimeline({...timeline,parts:timeline.parts.map(p=>p.id===partId?{...p,events}:p)});
  timeline=updated;
 }
 // Add explicitly accepted candidates atomically without replacing any
 // prior note/rest/unknown or another voice's timeline.
 function appendPartNotes(partId,events){
  if(!MANUAL_PARTS.some(p=>p.id===partId)||!Array.isArray(events)||!events.length||
     events.some(e=>e.kind!=='note'||!Number.isSafeInteger(e.startMs)||!Number.isSafeInteger(e.endMs)||!Number.isInteger(e.midi)))throw TypeError('追加する見本候補を確認してください。');
  if(timeline.parts.reduce((n,p)=>n+p.events.length,0)+events.length>600)throw TypeError('試作版は音符・休符など600個までです。');
  const updated=createSongTimeline({...timeline,parts:timeline.parts.map(p=>p.id===partId?{...p,events:[...p.events,...events]}:p)});
  timeline=updated;
 }
 function removeEvent(partId,startMs,endMs){
  const part=timeline.parts.find(p=>p.id===partId);
  if(!part?.events.some(e=>e.startMs===startMs&&e.endMs===endMs))return false;
  timeline=createSongTimeline({...timeline,parts:timeline.parts.map(p=>p.id===partId?{...p,events:p.events.filter(e=>e.startMs!==startMs||e.endMs!==endMs)}:p)});return true;
 }
 function addPhrase({start,end,label}){
  const intervalValue=interval(start,end);label=typeof label==='string'?label.trim():'';
  if(!label||label.length>120)throw TypeError('フレーズ名や歌詞を120文字以内で入力してください。');
  if(timeline.phrases.length>=100)throw TypeError('試作版は100フレーズまでです。');
  if(timeline.phrases.some(p=>intervalValue.startMs<p.endMs&&intervalValue.endMs>p.startMs))throw TypeError('フレーズの区間が重なっています。');
  timeline=createSongTimeline({...timeline,phrases:[...timeline.phrases,{...intervalValue,label,id:'phrase-'+(++phraseCounter)}]});
 }
 function replacePhrases(phrases){
  if(!Array.isArray(phrases)||!phrases.length||phrases.length>100||phrases.some(p=>!p||!Number.isSafeInteger(p.startMs)||!Number.isSafeInteger(p.endMs)||typeof p.label!=='string'||!p.label.trim()||p.label.length>120))throw TypeError('取り込むフレーズを確認してください。');
  const rows=phrases.map((p,i)=>({...p,id:'phrase-'+(phraseCounter+i+1)}));
  const updated=createSongTimeline({...timeline,phrases:rows});
  phraseCounter+=rows.length;timeline=updated;
 }
 function restoreReference(restored,partId){
  if(!restored||restored.durationMs!==durationMs||!MANUAL_PARTS.some(p=>p.id===partId))throw TypeError('見本と練習範囲を確認してください。');
  const rows=restored.phrases.map((p,i)=>({...p,id:'phrase-'+(phraseCounter+i+1)}));
  const updated=createSongTimeline({durationMs,parts:restored.parts,phrases:rows});
  phraseCounter+=rows.length;timeline=updated;selected=partId;
 }
 function removePhrase(id){
  if(!timeline.phrases.some(p=>p.id===id))return false;
  timeline=createSongTimeline({...timeline,phrases:timeline.phrases.filter(p=>p.id!==id)});return true;
 }
 return Object.freeze({select,addEvent,replacePartEvents,appendPartNotes,removeEvent,addPhrase,replacePhrases,removePhrase,restoreReference,get timeline(){return timeline},get selected(){return selected},
  get hasEntries(){return timeline.phrases.length>0||timeline.parts.some(p=>p.events.length>0)},
  at(ms){return {phrase:phraseAt(timeline,ms),target:selectedTarget(timeline,selected,ms)}}});
}
