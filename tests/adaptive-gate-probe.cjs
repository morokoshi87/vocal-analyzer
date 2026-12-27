'use strict';
// Diagnostic only. Does not modify the app or user sensitivity setting.
const {analyzePCM}=require('./reanalyze.cjs');
const {benchmark,summarize}=require('./voicing-benchmark.cjs');
function adaptiveGate(source,rate,gate=.005){
  if(!(source instanceof Float32Array)||!Number.isInteger(rate)||rate<8000||rate>192000||!Number.isFinite(gate)||gate<=0)throw Error('Invalid gate input');
  if(!source.length||source.some(v=>!Number.isFinite(v)))throw Error('Invalid PCM');
  const step=Math.max(1,Math.floor(rate/12000)),sr=rate/step;
  const block=Math.round(sr*.02),n=Math.floor(source.length/step),rms=[];
  for(let i=0;i+block<=n;i+=block){
    let s=0,s2=0;
    for(let j=i;j<i+block;j++){let v=0;for(let k=0;k<step;k++)v+=source[j*step+k];v/=step;s+=v;s2+=v*v}
    rms.push(Math.sqrt(Math.max(0,s2/block-(s/block)**2)));
  }
  if(rms.length<10)return {gate,reason:'too-short'};
  rms.sort((a,b)=>a-b);
  const p=q=>rms[Math.floor((rms.length-1)*q)],low=p(.1),high=p(.9);
  // No evidence of quiet intervals: keep user's explicit gate, not lower it
  // merely because all of the recording happens to be quiet/periodic.
  if(high<=0||high<4*low)return {gate,low,high,reason:'no-level-contrast'};
  const effective=Math.min(gate,Math.max(gate*.2,high*.04,low*3));
  return {gate:effective,low,high,reason:effective<gate?'contrast-limited':'user-gate'};
}
function probe(source,rate,gate){
  const info=adaptiveGate(source,rate,gate);
  return {...analyzePCM(source,rate,info.gate),gateInfo:info};
}
if(require.main===module){const r=benchmark({gates:[.005],analyze:probe});console.log(JSON.stringify({...r,summary:summarize(r.rows)},null,2));}
module.exports={adaptiveGate,probe};
