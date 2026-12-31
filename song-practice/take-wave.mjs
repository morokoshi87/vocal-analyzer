// Convert the selected captured mono samples to a portable PCM16 WAV.
// No resampling, normalization, mixing, or mutation of the original take.
import {SONG_CAPTURE_MAX_SECONDS} from './capture-window.mjs?v=20261231-1450-a';
export function encodeTakeWave(pcm,sampleRate){
 if(!(pcm instanceof Float32Array)||!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>96000||
    !pcm.length||pcm.length>SONG_CAPTURE_MAX_SECONDS*sampleRate)throw TypeError('録音の形式を確認できません。');
 const buffer=new ArrayBuffer(44+pcm.length*2),v=new DataView(buffer);
 const ascii=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))};
 ascii(0,'RIFF');v.setUint32(4,buffer.byteLength-8,true);ascii(8,'WAVE');ascii(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*2,true);
 v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,pcm.length*2,true);
 for(let i=0;i<pcm.length;i++){
  const x=pcm[i];if(!Number.isFinite(x))throw TypeError('録音の一部を読み取れません。');
  v.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.round(x*32768))),true);
 }
 return buffer;
}
