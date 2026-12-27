'use strict';
// Synthetic isolated tone diagnostic (no recorded user audio, no network).
// Optional argument: local path to an earlier checkout's tests/reanalyze.cjs.
const fs=require('node:fs'),path=require('node:path'),{analyzePCM}=require('./reanalyze.cjs');
const previous=process.argv[2]?require(path.resolve(process.argv[2])).analyzePCM:null;
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const block=name=>html.slice(html.indexOf('// BEGIN '+name),html.indexOf('// END '+name));
const hist=new Function(block('SUSTAINED RANGE CORE')+block('RANGE PRACTICE HISTORY CORE')+';return {rangeHistoryEntry,canonicalRangeHistoryEntry}')();
const sr=12000,settings={tolerance_cent:50,min_hold_s:1},self={effort:null,effort_timing:null,discomfort:null,discomfort_timing:null};
const stats={stable:{},near_boundary:{},wide_vibrato:{},interrupted:{}};
let total=0,exact=0,duration_s=0;
for(const pitch of [36,48,57,69,81,93]){
 const freq=440*2**((pitch-69)/12);
 for(const kind of Object.keys(stats)){
  let phase=0;const wave=Float32Array.from({length:sr*2},(_,i)=>{const t=i/sr,amp=t<.1||t>1.9||kind==='interrupted'&&t>.92&&t<1.08?0:.15;const cents=kind==='near_boundary'?48:kind==='wide_vibrato'?110*Math.sin(2*Math.PI*5*t):0;phase+=2*Math.PI*freq*2**(cents/1200)/sr;return amp*(Math.sin(phase)+.18*Math.sin(2*phase)+.06*Math.sin(3*phase))});
  const b=analyzePCM(wave,sr);total++;duration_s+=b.duration;
  if(previous){const a=previous(wave,sr);if(JSON.stringify(a)===JSON.stringify(b))exact++;else throw Error('F0 regression '+pitch+' '+kind)}
  const meta={practicePlan:{measurement:'declared-practice-plan-v1',declared_before_recording:true,tuning_a4_hz:440,target_hz:freq,intent:'steady'}};
  const e=hist.rangeHistoryEntry({...b,...meta},meta,'single-'+pitch+'-'+kind,'synthetic',settings,self,new Date('2026-12-28T00:00:00Z'));
  const k=e.observation.status;stats[kind][k]=(stats[kind][k]||0)+1;stats[kind].boundary=(stats[kind].boundary||0)+Number(e.observation.pitch_boundary_sensitive);hist.canonicalRangeHistoryEntry(JSON.parse(JSON.stringify(e)));
 }
}
console.log(JSON.stringify({clips:total,duration_s,initial_json_exact:previous?exact:null,observations:stats},null,2));
