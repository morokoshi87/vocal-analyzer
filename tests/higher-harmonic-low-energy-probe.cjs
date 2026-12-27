'use strict';
// Lower energy thresholds are evaluated only in this diagnostic, including
// isolated pure-high transitions and mixtures without labelled single F0.
const fs=require('node:fs'),path=require('node:path'),{analyzePCM}=require('./reanalyze.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{alignMutual,parseReference}=require('./pitch-compare.cjs'),{proposals,counts}=require('./higher-harmonic-selection-probe.cjs');
const cuts=[.015,.003,.001,.0003,.0001];
const opts=minPartials=>cuts.map(cut=>({cut,centered:true,context:true,minPartials}));
function add(map,key,values){
 const a=map[key]??=cuts.map(()=>({conditions:0}));for(let i=0;i<a.length;i++){
  a[i].conditions++;for(const [k,v] of Object.entries(values[i]))a[i][k]=(a[i][k]||0)+v;
 }
}
function synthetic(minPartials=1,holdout=false){
 let seed=holdout?0x29c6ed41:0xe13b9f4c;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const groups={};
 for(const f of (holdout?[131,203,293]:[117,187,263]))for(const k of (holdout?[4,5,6]:[3,5,7]))for(const w of [.015,.035,.07])for(const kind of (holdout?['two_harmonic','multi_low_interference','two_detuned','pure_high','noisy_high']:['harmonic','detuned','low_interference','pure_high','noisy_high'])){
  if(k*f>=2150)continue;
  const sr=12000,start=.42,end=.77,phase=rand()*6,phi=rand()*6,theta=rand()*6,noise=.001+.003*rand();
  let lowPhase=0;const baseTruth=[];
  const x=Float32Array.from({length:Math.round(sr*1.19)},(_,i)=>{
   const t=i/sr,low=f*2**(20*Math.sin(2*Math.PI*2*t)/1200),mix=Math.max(0,Math.min(1,(t-start)/.03,(end-t)/.03));
   lowPhase+=2*Math.PI*low/sr;baseTruth.push(low);
   const base=Math.sin(lowPhase+phase),high=Math.sin(k*lowPhase+phi);
   let inner=high;
   if(kind==='harmonic')inner+=w*Math.sin((k-1)*lowPhase+theta);
   if(kind==='two_harmonic')inner+=w*Math.sin((k-1)*lowPhase+theta)+.8*w*Math.sin((k-2)*lowPhase+phase);
   if(kind==='multi_low_interference')inner+=w*Math.sin(1.02*lowPhase+theta)+.8*w*Math.sin(2.04*lowPhase+phi);
   if(kind==='two_detuned')inner+=w*Math.sin((k-1)*lowPhase*1.01+theta)+.8*w*Math.sin((k-2)*lowPhase*1.01+phi);
   if(kind==='detuned')inner+=w*Math.sin((k-1)*lowPhase*1.035+theta);
   if(kind==='low_interference')inner+=w*Math.sin(1.02*lowPhase+theta);
   if(kind==='noisy_high')inner+=w*(2*rand()-1);
   return .16*((1-mix)*base+mix*inner)+noise*(2*rand()-1);
  });
  const a=analyzePCM(x,sr),refs=new Map(a.frames.flatMap((p,i)=>p.t>=start+.05&&p.t<=end-.05?
    (kind==='harmonic'||kind==='two_harmonic')?[[i,baseTruth[Math.round(p.t*sr)]]]:kind==='pure_high'||kind==='noisy_high'?[[i,k*baseTruth[Math.round(p.t*sr)]]]:[]:[]));
  add(groups,kind+'-'+w,opts(minPartials).map(o=>counts(a.frames,refs,proposals(x,sr,a.frames,o))));
 }
 return groups;
}
function paired(folder,minPartials=1){
 const m=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8')),groups={};
 for(const c of m.conditions){
  if(!/^[0-9]+-[0-9]+-h[357]-w(?:0\.0|0\.85|0\.97)$/.test(c.id))throw Error('Unexpected condition');
  const {x,sr}=readWav(path.join(folder,c.id+'.wav')),a=analyzePCM(x,sr),r=parseReference(fs.readFileSync(path.join(folder,c.id+'.csv'),'utf8'));
  const refs=new Map(alignMutual(a.frames,r).filter(p=>a.frames[p.i].t>=.55&&a.frames[p.i].t<=1.05).map(p=>[p.i,r[p.j].f]));
  add(groups,String(c.weight),opts(minPartials).map(o=>counts(a.frames,refs,proposals(x,sr,a.frames,o))));
 }return groups;
}
if(require.main===module){const f=process.argv[2];const minPartials=process.argv.includes('--two-partials')?2:1;console.log(JSON.stringify({cuts,minPartials,groups:['--synthetic','--holdout'].includes(f)?synthetic(minPartials,f==='--holdout'):paired(f,minPartials)},null,2))}
module.exports={cuts,synthetic,paired};
