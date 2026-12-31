// Conservative stable note candidates from the user's explicit isolated
// voice observation. These are observed pitch-centred intervals, not
// transcribed note boundaries, source separation or musical quality.
import {RECORDED_PITCH_METHOD} from './recorded-pitch.mjs?v=20261231-2015-a';
export const STABLE_NOTE_MIN_MS=180,STABLE_NOTE_CENT_LIMIT=25;
function invalid(){throw TypeError('見本候補の測定データを確認できません。')}
export function stableNoteCandidates(result,{sampleStartMs,clipStartMs,clipEndMs}={}){
 if(!result||result.method!==RECORDED_PITCH_METHOD||!Number.isFinite(result.durationMs)||result.durationMs<=0||result.durationMs>15000.001||
    !Number.isFinite(result.hopMs)||result.hopMs<9.8||result.hopMs>10.2||!Array.isArray(result.rows)||!result.rows.length||result.rows.length>1540||
    !Number.isSafeInteger(clipStartMs)||!Number.isSafeInteger(clipEndMs)||clipStartMs<0||clipEndMs<=clipStartMs||clipEndMs-clipStartMs>15000||
    !Number.isFinite(sampleStartMs)||sampleStartMs<clipStartMs-.0001||sampleStartMs>clipStartMs+.126||
    sampleStartMs+result.durationMs>clipEndMs+.0001||sampleStartMs+result.durationMs<clipEndMs-.251)invalid();
 const candidates=[];let run=null;
 function finish(){
  if(!run)return;
  // Keep only the measured span; don't invent the attack, release or
  // missing parts. Round inwards to the integer-ms timeline.
  const startMs=Math.max(clipStartMs,Math.ceil(sampleStartMs+run.first-1e-6)),
   endMs=Math.min(clipEndMs,Math.floor(sampleStartMs+run.last+1e-6));
  if(endMs-startMs>=STABLE_NOTE_MIN_MS)candidates.push(Object.freeze({startMs,endMs,kind:'note',midi:run.midi}));
  run=null;
 }
 for(let i=0;i<result.rows.length;i++){
  const row=result.rows[i];
  if(!row||!Number.isFinite(row.ms)||Math.abs(row.ms-i*result.hopMs)>1e-4||row.ms<0||row.ms>=result.durationMs||
     !['detected','edge','below_gate','uncertain'].includes(row.reason))invalid();
  if(row.reason!=='detected'){
   if(row.hz!==null)invalid();finish();continue;
  }
  if(!Number.isFinite(row.hz)||row.hz<=0)invalid();
  const m=69+12*Math.log2(row.hz/440),midi=Math.round(m);
  if(midi<0||midi>127||Math.abs((m-midi)*100)>STABLE_NOTE_CENT_LIMIT){finish();continue}
  if(run&&run.midi!==midi)finish();
  if(!run)run={midi,first:row.ms,last:row.ms};
  else run.last=row.ms;
 }
 finish();return Object.freeze(candidates);
}
// Extract only the selected sample interval, no downmix or interpolation.
export function referenceSampleWindow(buffer,channel,{clipStartMs,clipEndMs}={}){
 if(!buffer||!Number.isSafeInteger(buffer.sampleRate)||buffer.sampleRate<8000||buffer.sampleRate>96000||
    !Number.isSafeInteger(buffer.length)||buffer.length<1||![1,2].includes(buffer.numberOfChannels)||
    !Number.isSafeInteger(channel)||channel<0||channel>=buffer.numberOfChannels||
    !Number.isSafeInteger(clipStartMs)||!Number.isSafeInteger(clipEndMs)||clipStartMs<0||clipEndMs-clipStartMs<500||clipEndMs-clipStartMs>15000)invalid();
 const sr=buffer.sampleRate,start=Math.ceil(clipStartMs*sr/1000),end=Math.floor(clipEndMs*sr/1000);
 if(end>buffer.length||end<=start)invalid();
 const source=buffer.getChannelData(channel);
 if(!(source instanceof Float32Array)||source.length!==buffer.length)invalid();
 const pcm=source.slice(start,end);
 if(pcm.some(x=>!Number.isFinite(x)))invalid();
 return {pcm,sampleRate:sr,sampleStartMs:start/sr*1000,clipStartMs,clipEndMs};
}
