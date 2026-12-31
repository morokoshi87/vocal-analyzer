// Conditions of the application's own playback while recording. This does
// not establish which sound reached the physical microphone.
export function validateCapturePlayback(value){
 if(!value||!['silent','local'].includes(value.mode)||!Array.isArray(value.tracks)||value.tracks.length>2||
    (value.mode==='silent'&&value.tracks.length!==0)||(value.mode==='local'&&!value.tracks.length))throw TypeError('録音時の音源設定を確認できません。');
 const tracks=value.tracks.map(t=>{
  if(!t||!['mix','vocal','accompaniment'].includes(t.id)||!Number.isInteger(t.volume)||t.volume<0||t.volume>100)throw TypeError('録音時の音量を確認できません。');
  return {id:t.id,volume:t.volume};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 if(new Set(tracks.map(t=>t.id)).size!==tracks.length||(tracks.length>1&&tracks.some(t=>t.id==='mix')))throw TypeError('録音時の音源設定を確認できません。');
 return {mode:value.mode,tracks};
}
export function capturePlaybackKey(value){return value?JSON.stringify(validateCapturePlayback(value)):'unknown'}
