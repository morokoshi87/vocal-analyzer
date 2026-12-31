import {noteName,MANUAL_PARTS} from './manual-timeline.mjs?v=20270101-0330-a';
import {phraseAt} from './timeline.mjs?v=20270101-0330-a';
import {referenceBackupMatches} from './reference-backup.mjs?v=20270101-0330-a';

// Only an explicitly provided, already validated segment reference can be
// attached, and only to the exact selected absolute time range.
export function matchesNativeReference(data,range){
 if(!range||!data)return false;
 const offsetMs=Math.round(range.start*1000),durationMs=range.length*1000;
 return ['external','local-window'].some(kind=>referenceBackupMatches(data,{kind,offsetMs,durationMs}))&&
 (data.timeline.parts.some(p=>p.events.some(e=>e.kind==='note'))||data.timeline.phrases.length>0);
}
export function nativeReferencePosition(data,mediaSeconds){
 if(!data||!Number.isFinite(mediaSeconds))return null;
 const ms=mediaSeconds*1000-data.offsetMs;
 if(ms<0||ms>=data.durationMs)return null;
 return {ms,phrase:phraseAt(data.timeline,ms)?.label??null};
}
const ns='http://www.w3.org/2000/svg';
function node(name,attrs,text){
 const el=document.createElementNS(ns,name);
 for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
 if(text!==undefined)el.textContent=text;
 return el;
}
export function createNativeReferenceView(chart,phraseText,positionText){
 let current=null,cursor=null;
 const X=ms=>32+258*ms/current.durationMs;
 function position(mediaSeconds){
  const p=nativeReferencePosition(current,mediaSeconds);
  if(cursor){
   cursor.setAttribute('visibility',p?'visible':'hidden');
   if(p){cursor.setAttribute('x1',X(p.ms));cursor.setAttribute('x2',X(p.ms))}
  }
  phraseText.textContent=p?p.phrase??'この位置のフレーズは未登録です。':'再生すると登録済みのフレーズが表示されます。';
  positionText.textContent=p?'曲の参考位置：'+mediaSeconds.toFixed(2)+'秒':'曲の選択範囲の見本（録音時刻とは別）';
 }
 function render(data){
  current=data;cursor=null;chart.replaceChildren();position(null);
  if(!data)return;
  const notes=data.timeline.parts.flatMap(p=>p.events.filter(e=>e.kind==='note'));
  let lo=notes.length?Math.max(0,Math.min(...notes.map(e=>e.midi))-2):57;
  let hi=notes.length?Math.min(127,Math.max(...notes.map(e=>e.midi))+2):81;
  if(hi-lo<4){lo=Math.max(0,hi-4);hi=lo+4}
  const Y=m=>130-(m-lo)*120/(hi-lo),stride=Math.max(1,Math.ceil((hi-lo)/8));
  for(let m=lo;m<=hi;m+=stride)chart.append(node('line',{x1:32,x2:290,y1:Y(m),y2:Y(m),stroke:'#374151'}),node('text',{x:2,y:Y(m)+3,fill:'#cbd5e1','font-size':9},noteName(m)));
  const parts=[...data.timeline.parts].sort((a,b)=>Number(a.id===data.selectedPart)-Number(b.id===data.selectedPart));
  for(const part of parts)for(const e of part.events)if(e.kind==='note'){
   const selected=part.id===data.selectedPart;
   chart.append(node('line',{x1:X(e.startMs),x2:X(e.endMs),y1:Y(e.midi),y2:Y(e.midi),stroke:MANUAL_PARTS.find(d=>d.id===part.id).color,'stroke-width':selected?6:3,'stroke-dasharray':selected?'none':'4 2','data-native-reference-part':part.id}));
  }
  for(let i=0;i<=2;i++)chart.append(node('text',{x:X(data.durationMs*i/2),y:145,'text-anchor':i===0?'start':i===2?'end':'middle',fill:'#cbd5e1','font-size':9},((data.offsetMs+data.durationMs*i/2)/1000).toFixed(1)+'秒'));
  cursor=node('line',{x1:32,x2:32,y1:10,y2:130,stroke:'#fff','stroke-width':1,visibility:'hidden','data-native-reference-cursor':'true'});chart.append(cursor);
 }
 return {render,position};
}
