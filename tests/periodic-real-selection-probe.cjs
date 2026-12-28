'use strict';
// Research only. Supply lawfully available individual isolated vocal
// exercises, not songs. No audio, contours, timestamps or personal data output.
const {spawnSync}=require('node:child_process'),{analyzePCM}=require('./reanalyze.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs');
const files=process.argv.slice(2);if(!files.length)throw Error('Pass allowed isolated exercise WAVs');
const sr=12000,profiles=['original','gain015','quiet_early','quiet_late','quiet_middle','highpass200'];
const clip=x=>Math.max(0,Math.min(1,x));
const supported=d=>d.count>=3&&d.support_fraction>=.5&&Number.isFinite(d.rate_hz.median);
function rows(x){
 const a=analyzePCM(x,sr);
 return a.periodicMotion.map(e=>({e,d:measureCycles(a.frames,e).crest_to_crest})).filter(r=>supported(r.d));
}
function iou(a,b){const overlap=Math.max(0,Math.min(a.end_s,b.end_s)-Math.max(a.start_s,b.start_s));return overlap/(Math.max(a.end_s,b.end_s)-Math.min(a.start_s,b.start_s))}
function summarize(a,b){
 if(!a||!b)return null;
 return {iou:iou(a.e,b.e),length_difference_s:(b.e.end_s-b.e.start_s)-(a.e.end_s-a.e.start_s),rate_delta_hz:b.d.rate_hz.median-a.d.rate_hz.median,width_delta_cent:b.d.extent_cent.median-a.d.extent_cent.median};
}
const report=[];
for(const file of files){
 const ff=spawnSync('ffmpeg',['-v','error','-i',file,'-map','0:a:0','-ac','1','-ar',String(sr),'-f','f32le','pipe:1'],{maxBuffer:20*1024*1024});if(ff.status!==0)throw Error('Decode failed');
 const original=Float32Array.from({length:ff.stdout.length/4},(_,i)=>ff.stdout.readFloatLE(i*4));
 const baseline=rows(original),longest=a=>[...a].sort((x,y)=>(y.e.end_s-y.e.start_s)-(x.e.end_s-x.e.start_s))[0],A=longest(baseline);
 const result=[];
 for(const profile of profiles){
  let previousInput=0,previousOutput=0;
  const x=Float32Array.from(original,(v,i)=>{
   const t=i/original.length,transition=clip((t-.42)/.16);
   const gain=profile==='gain015'?.15:profile==='quiet_early'?.02+.98*transition:profile==='quiet_late'?1-.98*transition:profile==='quiet_middle'?1-.98*clip((t-.25)/.1)*clip((.75-t)/.1):1;
   if(profile==='highpass200'){
    const alpha=Math.exp(-2*Math.PI*200/sr),y=alpha*(previousOutput+v-previousInput);
    previousInput=v;previousOutput=y;return y;
   }return v*gain;
  });
  const b=rows(x),B=longest(b),overlapping=A?[...b].sort((x,y)=>iou(A.e,y.e)-iou(A.e,x.e))[0]:null;
  result.push({profile,supported_candidates:b.length,longest:summarize(A,B),matched:overlapping&&iou(A.e,overlapping.e)>0?summarize(A,overlapping):null});
 }
 report.push({source_index:report.length,baseline_supported:baseline.length,profiles:result});
}
console.log(JSON.stringify(report));
