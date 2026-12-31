// Explicit user-selected local timed-text references. No lyric search,
// retrieval, guessed timestamps, or song-specific content.
export const PHRASE_REFERENCE_LIMITS=Object.freeze({fileBytes:128*1024,entries:2000,clipEntries:100,labelLength:120});
const fail=message=>{throw TypeError(message||'時刻付きテキストの形式を確認できません。')};
function labelText(text){
 const label=text.trim();
 if(label.length>PHRASE_REFERENCE_LIMITS.labelLength)fail('各フレーズは120文字以内にしてください。');
 return label;
}
function parseLrc(text){
 const rows=[];let offset=0,offsetSeen=false;
 for(const raw of text.split('\n')){
  let line=raw.trim();if(!line)continue;
  const metadata=line.match(/^\[(ar|al|ti|au|by|re|ve|length|offset):([^\]]*)\]$/i);
  if(metadata){
   if(metadata[1].toLowerCase()==='offset'){
    if(offsetSeen||!/^[-+]?\d{1,6}$/.test(metadata[2]))fail('LRCのoffset情報が不正です。');
    offsetSeen=true;offset=Number(metadata[2]);
   }
   continue;
  }
  const starts=[];
  while(true){
   const m=line.match(/^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/);
   if(!m)break;
   const sec=Number(m[2]);if(sec>=60)fail('LRCの秒数が不正です。');
   const ms=(Number(m[1])*60+sec)*1000+Number((m[3]||'').padEnd(3,'0'));
   starts.push(ms);line=line.slice(m[0].length);
   if(rows.length+starts.length>PHRASE_REFERENCE_LIMITS.entries)fail('フレーズ数が多すぎます。');
  }
  if(!starts.length||/<\d{1,3}:\d{2}/.test(line)||/^\[\d+[:.]/.test(line))fail('時刻付きの行だけに対応します。文字単位の同期は対象外です。');
  const label=labelText(line);
  for(const startMs of starts)rows.push({startMs,label});
 }
 if(!rows.length)fail('時刻付きのフレーズが見つかりません。');
 const sorted=rows.map(r=>({...r,startMs:r.startMs+offset})).sort((a,b)=>a.startMs-b.startMs),unique=[];
 for(const r of sorted){
  const p=unique.at(-1);
  if(p?.startMs===r.startMs){
   if(p.label!==r.label)fail('同じ時刻に異なるフレーズがあります。1行にまとめてください。');
   continue;
  }
  unique.push(r);
 }
 // LRC is a display cue, not a vocal end annotation. Empty timestamp
 // lines stop the preceding displayed cue. Final cue has no known end.
 return unique.map((r,i)=>({startMs:r.startMs,endMs:unique[i+1]?.startMs??null,label:r.label}));
}
function srtTime(s){
 const m=s.match(/^(\d{2,3}):(\d{2}):(\d{2})[,.](\d{3})$/);
 if(!m||Number(m[2])>=60||Number(m[3])>=60)fail('SRTの時刻が不正です。');
 return ((Number(m[1])*60+Number(m[2]))*60+Number(m[3]))*1000+Number(m[4]);
}
function parseSrt(text){
 const blocks=text.trim().split(/\n[ \t]*\n/);
 if(blocks.length>PHRASE_REFERENCE_LIMITS.entries)fail('フレーズ数が多すぎます。');
 const rows=[];
 for(const block of blocks){
  const lines=block.split('\n');
  if(!/^\d+$/.test(lines[0]?.trim()||'')||lines.length<3)fail('SRTの番号または時刻を確認してください。');
  const times=lines[1].trim().match(/^(\d{2,3}:\d{2}:\d{2}[,.]\d{3})\s+-->\s+(\d{2,3}:\d{2}:\d{2}[,.]\d{3})$/);
  if(!times)fail('SRTの開始・終了時刻を確認してください。');
  const startMs=srtTime(times[1]),endMs=srtTime(times[2]),label=labelText(lines.slice(2).join(' '));
  if(!label||endMs<=startMs)fail('SRTのフレーズ区間または内容が不正です。');
  rows.push({startMs,endMs,label});
 }
 rows.sort((a,b)=>a.startMs-b.startMs);
 for(let i=1;i<rows.length;i++)if(rows[i].startMs<rows[i-1].endMs)fail('フレーズの時刻が重複しています。');
 return rows;
}
export function readPhraseReference(bytes,kind){
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<1||bytes.byteLength>PHRASE_REFERENCE_LIMITS.fileBytes)fail('時刻付きテキストは128KiB以内にしてください。');
 let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r\n?/g,'\n')}catch{fail('UTF-8形式のテキストを選んでください。')}
 if(text.includes('\0'))fail('時刻付きテキストの形式を確認できません。');
 const rows=kind==='lrc'?parseLrc(text):kind==='srt'?parseSrt(text):fail('LRCまたはSRT形式を選んでください。');
 return Object.freeze({kind,rows:Object.freeze(rows.map(Object.freeze))});
}
export function clipPhraseReference(reference,offsetMs,durationMs){
 if(!Number.isSafeInteger(offsetMs)||offsetMs<0||!Number.isSafeInteger(durationMs)||durationMs<1||durationMs>60000||!Number.isSafeInteger(offsetMs+durationMs))fail('テキストの開始位置を確認してください。');
 const end=offsetMs+durationMs,phrases=[];
 let indefinite=false;
 for(const r of reference.rows){
  if(!r.label||r.startMs>=end||r.endMs!==null&&r.endMs<=offsetMs)continue;
  const startMs=Math.max(offsetMs,r.startMs)-offsetMs,endMs=Math.min(end,r.endMs??end)-offsetMs;
  if(startMs>=endMs)continue;
  if(r.endMs===null)indefinite=true;
  phrases.push({startMs,endMs,label:r.label});
  if(phrases.length>PHRASE_REFERENCE_LIMITS.clipEntries)fail('選んだ区間のフレーズが多すぎます。');
 }
 if(!phrases.length)fail('選んだ時間範囲にフレーズがありません。');
 return {phrases,indefinite};
}
