// Local, explicitly selected Standard MIDI File reference reader.
// No network, playback or inferred melody extraction. Format 0/1, PPQ
// timing only; one explicitly chosen monophonic track/channel at a time.
export const MIDI_REFERENCE_LIMITS=Object.freeze({fileBytes:1024*1024,tracks:64,events:100000,notes:20000});
const bad=message=>{throw TypeError(message||'MIDIファイルの形式を確認できません。')};
export function readMidiReference(bytes){
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<22||bytes.byteLength>MIDI_REFERENCE_LIMITS.fileBytes)bad('MIDIファイルは1MiB以内です。');
 const v=new DataView(bytes),four=p=>String.fromCharCode(...Array.from({length:4},(_,i)=>v.getUint8(p+i)));
 if(four(0)!=='MThd'||v.getUint32(4)!==6)bad();
 const format=v.getUint16(8),trackCount=v.getUint16(10),ppq=v.getUint16(12);
 if(![0,1].includes(format)||!trackCount||trackCount>MIDI_REFERENCE_LIMITS.tracks||(format===0&&trackCount!==1)||!ppq||(ppq&0x8000))bad('形式0/1、PPQタイミングのMIDIに対応しています。');
 let offset=14,totalEvents=0,totalNotes=0;
 const tempos=[],lanes=new Map();
 function lane(track,channel){
  const id=track+':'+channel;
  if(!lanes.has(id))lanes.set(id,{id,track,channel,active:new Map(),notes:[],ambiguous:false});
  return lanes.get(id);
 }
 for(let track=0;track<trackCount;track++){
  if(offset+8>v.byteLength||four(offset)!=='MTrk')bad();
  const end=offset+8+v.getUint32(offset+4);
  if(end>v.byteLength)bad();let p=offset+8,tick=0,running=null,ended=false;
  const byte=()=>{if(p>=end)bad();return v.getUint8(p++)};
  const data=()=>{const n=byte();if(n>127)bad();return n};
  const vlq=()=>{let n=0;for(let k=0;k<4;k++){const x=byte();n=n*128+(x&127);if(!(x&128))return n}bad()};
  while(p<end){
   if(++totalEvents>MIDI_REFERENCE_LIMITS.events)bad('MIDIのイベント数が多すぎます。');
   tick+=vlq();if(!Number.isSafeInteger(tick)||tick>0xffffffff)bad('MIDIの時間範囲が長すぎます。');
   let status=byte(),first=null;
   if(status<128){if(running===null)bad();first=status;status=running}
   if(status===255){
    running=null;const type=byte(),len=vlq();if(p+len>end)bad();
    if(type===47){if(len!==0||p!==end)bad();ended=true;break}
    if(type===81){if(len!==3)bad();const tempo=v.getUint8(p)*65536+v.getUint8(p+1)*256+v.getUint8(p+2);if(!tempo)bad();tempos.push({tick,tempo})}
    p+=len;continue;
   }
   if(status===240||status===247){running=null;const len=vlq();if(p+len>end)bad();p+=len;continue}
   if(status<128||status>=240)bad();
   running=status;
   const type=status>>4,channel=status&15,a=first===null?data():first,b=type===12||type===13?null:data();
   if(type!==8&&type!==9)continue;
   const l=lane(track,channel),on=type===9&&b>0;
   if(on){if(l.active.has(a))l.ambiguous=true;else l.active.set(a,tick)}
   else{
    const start=l.active.get(a);if(start===undefined){l.ambiguous=true;continue}
    l.active.delete(a);if(tick<=start){l.ambiguous=true;continue}
    if(++totalNotes>MIDI_REFERENCE_LIMITS.notes)bad('MIDIの音符数が多すぎます。');
    l.notes.push({startTick:start,endTick:tick,midi:a});
   }
  }
  if(!ended)bad('MIDIトラックが途中で終わっています。');
  for(const l of lanes.values())if(l.track===track&&l.active.size)l.ambiguous=true;
  offset=end;
 }
 if(offset!==v.byteLength)bad();
 // Format 1 has one shared tempo map, independent of channel or track.
 const sorted=tempos.sort((a,b)=>a.tick-b.tick),changes=[{tick:0,tempo:500000,ms:0}];
 for(let i=0;i<sorted.length;i++){
  const t=sorted[i],prior=changes.at(-1);
  if(i&&sorted[i-1].tick===t.tick&&sorted[i-1].tempo!==t.tempo)bad('同じ時刻に異なるテンポ情報があります。');
  if(t.tick===prior.tick){prior.tempo=t.tempo;continue}
  changes.push({...t,ms:prior.ms+(t.tick-prior.tick)*prior.tempo/ppq/1000});
 }
 const toMs=tick=>{
  let lo=0,hi=changes.length;while(lo<hi){const m=(lo+hi)>>1;if(changes[m].tick<=tick)lo=m+1;else hi=m}
  const c=changes[lo-1];return c.ms+(tick-c.tick)*c.tempo/ppq/1000;
 };
 const result=[];
 for(const l of lanes.values()){
  const ordered=l.notes.sort((a,b)=>a.startTick-b.startTick||a.endTick-b.endTick);
  let maxEnd=-1,polyphonic=false;
  for(const n of ordered){if(n.startTick<maxEnd)polyphonic=true;maxEnd=Math.max(maxEnd,n.endTick)}
  result.push(Object.freeze({id:l.id,track:l.track,channel:l.channel,
   status:l.ambiguous?'ambiguous':l.channel===9?'percussion':polyphonic?'polyphonic':!ordered.length?'empty':'monophonic',
   notes:Object.freeze(ordered.map(n=>Object.freeze({startMs:toMs(n.startTick),endMs:toMs(n.endTick),midi:n.midi})))
  }));
 }
 if(!result.length)bad('音符が見つかりません。');
 return Object.freeze({format,ppq,lanes:Object.freeze(result)});
}
export function clipMidiLane(reference,laneId,offsetMs,durationMs){
 if(!Number.isSafeInteger(offsetMs)||offsetMs<0||!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>60000)bad('MIDIの開始位置が不正です。');
 const lane=reference?.lanes.find(l=>l.id===laneId);
 if(lane?.status!=='monophonic')bad('1つの音ずつ鳴るトラックを選んでください。');
 const end=offsetMs+durationMs,notes=[];
 for(const n of lane.notes){
  if(n.endMs<=offsetMs||n.startMs>=end)continue;
  const startMs=Math.round(Math.max(n.startMs,offsetMs)-offsetMs),endMs=Math.round(Math.min(n.endMs,end)-offsetMs);
  if(endMs<=startMs)bad('短すぎる音符があるため取り込めません。');
  notes.push({startMs,endMs,kind:'note',midi:n.midi});
 }
 if(!notes.length)bad('選んだ時間範囲に音符がありません。');
 if(notes.length>600)bad('選んだ区間の音符が多すぎます。');
 return notes;
}
