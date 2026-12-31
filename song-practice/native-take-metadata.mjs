// Native local MP3 guide capture is a third recording method. The media
// position and event delay are observations on distinct clocks, not offset
// corrections or source identity. Keep it out of old strict/guide schemas.
import {validateExpressionGoal} from './expression-goal.mjs?v=20261231-2330-a';
import {validateReflection} from './self-review.mjs?v=20261231-2330-a';

export const NATIVE_TAKE_SCHEMA='vocal-analyzer-native-guide-take-v1';
export const NATIVE_TAKE_LIMIT=6;
export const NATIVE_TAKE_BYTES_LIMIT=36*1024*1024;
const int=Number.isSafeInteger,within=(n,a,b)=>int(n)&&n>=a&&n<=b;
const safeText=(s,max)=>typeof s==='string'&&s.length>0&&s===s.trim()&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s);
const keys=new Set(['schema','id','recordedAt','label','sourceName','requestedStartMs','requestedEndMs','seekPositionMs','mediaEndPositionMs',
 'playingEventDelayMs','sampleRate','frames','channelCount','blobBytes','favorite','goal','reflection']);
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
 return {schema:m.schema,id:m.id,recordedAt:m.recordedAt,label:m.label,sourceName:m.sourceName,
  requestedStartMs:m.requestedStartMs,requestedEndMs:m.requestedEndMs,seekPositionMs:m.seekPositionMs,
  mediaEndPositionMs:m.mediaEndPositionMs,playingEventDelayMs:m.playingEventDelayMs,
  sampleRate:m.sampleRate,frames:m.frames,channelCount:m.channelCount,blobBytes:m.blobBytes,
  ...(Object.hasOwn(m,'favorite')?{favorite:m.favorite}:{}),
  ...(Object.hasOwn(m,'goal')?{goal:validateExpressionGoal(m.goal)}:{}),
  ...(Object.hasOwn(m,'reflection')?{reflection:validateReflection(m.reflection)}:{})};
}
