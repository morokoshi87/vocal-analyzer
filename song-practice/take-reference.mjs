// Same-session, two-take observations. Conditions match only at the level
// checked here; source identity, acoustic delay and vocal quality are not
// established even when these conditions agree.
import {sameExpressionGoal} from './expression-goal.mjs?v=20270102-0900-a';
// Optional user-entered label for external-player sessions. It is a
// grouping hint, not an acoustic fingerprint or an inferred song ID.
export function externalSongLabel(value){
 if(typeof value!=='string')throw TypeError('曲名を確認してください。');
 const text=value.trim();
 if(text.length>80||/[\u0000-\u001f\u007f-\u009f]/.test(text))throw TypeError('曲名は80文字以内で入力してください。');
 return text||null;
}
export function sameSongLabel(a,b){return (a?.songLabel??null)===(b?.songLabel??null)}
export function isGuideTake(take){return take?.captureMethod==='mediarecorder-approx-v1'}
export function sameTakeReference(a,b){
 return !!a&&!!b&&!isGuideTake(a)&&!isGuideTake(b)&&a.timeline===b.timeline&&a.part===b.part&&a.offsetMs===b.offsetMs&&
  a.range.clipStartMs===b.range.clipStartMs&&a.range.clipEndMs===b.range.clipEndMs&&
  a.buffer.sampleRate===b.buffer.sampleRate&&sameSongLabel(a,b)&&sameExpressionGoal(a.goal,b.goal);
}
export function takeMatchesView(take,{timeline,part,scope}={}){
 return !!take&&!isGuideTake(take)&&take.timeline===timeline&&take.part===part&&!!scope&&
  take.range.clipStartMs===scope.clipStartMs&&take.range.clipEndMs===scope.clipEndMs;
}

// Archive browsing only, not a proof of source identity or acoustic alignment.
// Compare snapshots and optional song labels exactly; take names, favorite marks and reflections can differ.
export function sameArchiveSection(a,b){
 return !!a&&!!b&&['vocal-analyzer-song-take-v1','vocal-analyzer-song-guide-take-v1'].includes(a.schema)&&
  a.schema===b.schema&&a.reference===b.reference&&a.part===b.part&&sameSongLabel(a,b)&&
  a.offsetMs===b.offsetMs&&a.startMs===b.startMs&&a.endMs===b.endMs;
}
export function sameArchivePractice(a,b){
 if(!sameArchiveSection(a,b)||a.sampleRate!==b.sampleRate||!sameExpressionGoal(a.goal,b.goal))return false;
 if(a.schema==='vocal-analyzer-song-guide-take-v1')
  return a.channelCount===b.channelCount&&a.referenceLeadMs===b.referenceLeadMs&&
   Array.isArray(a.playbackVolumes)&&Array.isArray(b.playbackVolumes)&&a.playbackVolumes.length===b.playbackVolumes.length&&
   a.playbackVolumes.every((t,i)=>t.id===b.playbackVolumes[i].id&&t.volume===b.playbackVolumes[i].volume);
 return a.schema==='vocal-analyzer-song-take-v1';
}
