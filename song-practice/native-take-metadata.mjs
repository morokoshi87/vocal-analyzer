// Native local MP3 guide capture is a third recording method. The media
// position and event delay are observations on distinct clocks, not offset
// corrections or source identity. Keep it out of old strict/guide schemas.
import {validateExpressionGoal,sameExpressionGoal} from './expression-goal.mjs?v=20270102-0200-a';
import {readNativeReferenceSnapshot} from './native-reference-data.mjs?v=20270102-0200-a';
import {validateReflection} from './self-review.mjs?v=20270102-0200-a';

export const NATIVE_TAKE_SCHEMA='vocal-analyzer-native-guide-take-v1';
export const NATIVE_TAKE_LIMIT=6;
export const NATIVE_TAKE_BYTES_LIMIT=36*1024*1024;
const int=Number.isSafeInteger,within=(n,a,b)=>int(n)&&n>=a&&n<=b;
const safeText=(s,max)=>typeof s==='string'&&s.length>0&&s===s.trim()&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s);
const keys=new Set(['schema','id','recordedAt','label','sourceName','requestedStartMs','requestedEndMs','seekPositionMs','mediaEndPositionMs',
 'playingEventDelayMs','sampleRate','frames','channelCount','blobBytes','favorite','goal','reflection','referenceJson']);
function invalid(){throw TypeError('長いMP3の試用録音の形式を確認できません。')}
export function validateNativeTakeMetadata(m){
 if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).some(k=>!keys.has(k))||m.schema!==NATIVE_TAKE_SCHEMA||
    typeof m.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(m.id)||
    !within(m.recordedAt,0,8640000000000000)||!safeText(m.label,80)||!safeText(m.sourceName,120)||
    !within(m.requestedStartMs,0,3600000)||!within(m.requestedEndMs,0,3600000)||
    !within(m.requestedEndMs-m.requestedStartMs,500,10000)||
    !within(m.seekPositionMs,0,3600000)||Math.abs(m.seekPositionMs-m.requestedStartMs)>200||
    !within(m.mediaEndPositionMs,m.requestedEndMs,Math.min(3600000,m.requestedEndMs+200))||
    !within(m.playingEventDelayMs,0,2500)||!within(m.sampleRate,8000,96000)||!within(m.frames,1,m.sampleRate*15)||
    ![1,2].includes(m.channelCount)||!within(m.blobBytes,4,2*1024*1024)||
    (Object.hasOwn(m,'favorite')&&typeof m.favorite!=='boolean'))invalid();
 const planned=(m.requestedEndMs-m.requestedStartMs)/1000,actual=m.frames/m.sampleRate;
 if(actual<planned-.25||actual>Math.min(15,planned+4))invalid();
 if(Object.hasOwn(m,'referenceJson'))readNativeReferenceSnapshot(m.referenceJson,{start:m.requestedStartMs/1000,length:planned});
 return {schema:m.schema,id:m.id,recordedAt:m.recordedAt,label:m.label,sourceName:m.sourceName,
  requestedStartMs:m.requestedStartMs,requestedEndMs:m.requestedEndMs,seekPositionMs:m.seekPositionMs,
  mediaEndPositionMs:m.mediaEndPositionMs,playingEventDelayMs:m.playingEventDelayMs,
  sampleRate:m.sampleRate,frames:m.frames,channelCount:m.channelCount,blobBytes:m.blobBytes,
  ...(Object.hasOwn(m,'favorite')?{favorite:m.favorite}:{}),
  ...(Object.hasOwn(m,'goal')?{goal:validateExpressionGoal(m.goal)}:{}),
  ...(Object.hasOwn(m,'reflection')?{reflection:validateReflection(m.reflection)}:{}),
  ...(Object.hasOwn(m,'referenceJson')?{referenceJson:m.referenceJson}:{})};
}

// Only the user's local file name is recorded as a display hint. Never use
// it as evidence of identity, and do not store local paths or source bytes.
export function nativeSourceLabel(name,max=120){
 if(typeof name!=='string')invalid();
 return name.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max).trim()||'MP3';
}
export function makeNativeTakeMetadata(t,label,reflection=null){
 if(!t||t.method!=='native-media-recorder-pilot-v1'||!(t.blob instanceof Blob)||!t.buffer)invalid();
 return validateNativeTakeMetadata({schema:NATIVE_TAKE_SCHEMA,id:t.id,recordedAt:t.recordedAt,label,
  sourceName:nativeSourceLabel(t.name),requestedStartMs:Math.round(t.requestedStart*1000),requestedEndMs:Math.round(t.requestedEnd*1000),
  seekPositionMs:Math.round(t.seekPosition*1000),mediaEndPositionMs:Math.round(t.mediaEndPosition*1000),playingEventDelayMs:Math.round(t.mediaPlayingEventDelayMs),
  sampleRate:t.buffer.sampleRate,frames:t.buffer.length,channelCount:t.buffer.numberOfChannels,blobBytes:t.blob.size,...(t.goal?{goal:t.goal}:{}),...(reflection?{reflection}:{}),...(t.referenceJson?{referenceJson:t.referenceJson}:{})});
}

// These predicates are for browsing validated local history only. Source
// names are display hints, not proof of identical files or aligned clocks.
export function sameNativeSection(a,b){
 return !!a&&!!b&&a.schema===NATIVE_TAKE_SCHEMA&&b.schema===NATIVE_TAKE_SCHEMA&&
  a.sourceName===b.sourceName&&a.requestedStartMs===b.requestedStartMs&&a.requestedEndMs===b.requestedEndMs;
}
export function sameNativeArchivePractice(a,b){
 return sameNativeSection(a,b)&&a.referenceJson===b.referenceJson&&
  a.sampleRate===b.sampleRate&&a.channelCount===b.channelCount&&sameExpressionGoal(a.goal,b.goal);
}

// The user chooses one favorite per distinct reference range. This is a
// listening list of intact recordings, not a reconstructed song or a claim
// about source identity, exact alignment, quality, or missing intervals.
export function nativeFavoriteSequence(selected){
 if(!Array.isArray(selected)||selected.length<2||selected.length>NATIVE_TAKE_LIMIT)
  throw Error('聞くベスト候補を2件以上選んでください。');
 const rows=selected.map(validateNativeTakeMetadata).sort((a,b)=>a.requestedStartMs-b.requestedStartMs);
 if(rows.some(r=>r.favorite!==true)||new Set(rows.map(r=>r.id)).size!==rows.length)
  throw Error('異なるベスト候補を選んでください。');
 if(rows.some(r=>r.sourceName!==rows[0].sourceName))throw Error('同じ音源名の候補を選んでください。');
 for(let i=1;i<rows.length;i++)if(rows[i].requestedStartMs<rows[i-1].requestedEndMs)
  throw Error('重なる範囲からは1件だけ選んでください。');
 const parts=rows.map(r=>r.referenceJson?readNativeReferenceSnapshot(r.referenceJson,{start:r.requestedStartMs/1000,length:(r.requestedEndMs-r.requestedStartMs)/1000}).selectedPart:null);
 if(new Set(parts.filter(Boolean)).size>1)throw Error('登録見本のパートが違います。同じパートの候補を選んでください。');
 return Object.freeze(rows.map(Object.freeze));
}
