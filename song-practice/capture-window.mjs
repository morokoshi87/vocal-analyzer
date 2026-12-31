// Song capture is not yet connected to microphone or UI. A bounded PCM
// window is bound to an explicit AudioContext frame clock. Physical input
// latency is not established by the digital clock.
export const SONG_CAPTURE_MAX_SECONDS=15;
export function createCaptureWindow({sampleRate,contextStartFrame,clipStartMs,clipEndMs}={}){
 if(!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>96000||
    !Number.isSafeInteger(contextStartFrame)||contextStartFrame<0||
    !Number.isSafeInteger(clipStartMs)||!Number.isSafeInteger(clipEndMs)||
    clipStartMs<0||clipEndMs<=clipStartMs||clipEndMs-clipStartMs>SONG_CAPTURE_MAX_SECONDS*1000)throw TypeError('Invalid capture window');
 const frames=Math.round((clipEndMs-clipStartMs)*sampleRate/1000);
 if(!Number.isSafeInteger(contextStartFrame+frames)||frames<1)throw TypeError('Invalid capture frames');
 return Object.freeze({sampleRate,contextStartFrame,clipStartMs,clipEndMs,frames,endFrame:contextStartFrame+frames});
}
// Source samples are measured in the AudioContext clock, not a claim that
// microphone ADC, output DAC, or a singer's intended note is aligned.
export function captureSongTime(plan,frame){
 if(!Number.isSafeInteger(frame)||frame<plan.contextStartFrame||frame>=plan.endFrame)return null;
 return plan.clipStartMs+(frame-plan.contextStartFrame)*1000/plan.sampleRate;
}
export function createCaptureCollector(plan){
 const pcm=new Float32Array(plan.frames);
 let received=0,closed=false,fault=null;
 function reject(reason){fault=reason;closed=true;return false}
 function push({frame,samples}={}){
  if(closed)return false;
  if(!Number.isSafeInteger(frame)||frame!==plan.contextStartFrame+received||
    !(samples instanceof Float32Array)||!samples.length||samples.length>2048||
    samples.length>pcm.length-received||samples.some(s=>!Number.isFinite(s)))return reject('invalid-or-missing-samples');
  pcm.set(samples,received);received+=samples.length;return true;
 }
 function finish(reason='complete'){
  if(closed)return null;
  closed=true;
  if(reason!=='complete'||received!==pcm.length){fault=reason==='complete'?'incomplete-capture':reason;return null}
  return Object.freeze({plan,pcm,frames:received});
 }
 function recent(count){
  if(closed||!Number.isSafeInteger(count)||count<1||count>16384||received<count)return null;
  return pcm.slice(received-count,received);
 }
 return Object.freeze({push,finish,recent,get received(){return received},get fault(){return fault}});
}
