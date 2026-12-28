'use strict';
// Private local diagnostic for lawful isolated vowel exercises only.
// The preparer selects matched waveform windows independently of this estimator.
const fs=require('node:fs'),path=require('node:path');
const {analyzePCM}=require('./reanalyze.cjs'),{measureTargetPractice}=require('./target-practice-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+1));
const {snap,pair,focus}=new Function([between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),...['CLIP TARGET SNAPSHOT','CLIP PERIODIC SNAPSHOT','CLIP GLIDE SNAPSHOT','CLIP INTERVAL SNAPSHOT','PRACTICE NEXT FOCUS'].map(k=>between('// BEGIN '+k,'// END '+k)),'return {snap:clipTargetSnapshot,pair:clipTargetPairStatus,focus:practiceNextFocus}'].join('\n'))();
const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const group=new Map();
for(const record of input){
 const {file,sr,target_hz,index,variant}=record;
 const bytes=fs.readFileSync(file),x=new Float32Array(bytes.length/4);
 for(let i=0;i<x.length;i++)x[i]=bytes.readFloatLE(i*4);
 const analysis=analyzePCM(x,sr),range={start_s:.15,end_s:1.05,duration_s:.9};
 analysis.targetPractice=measureTargetPractice(analysis.frames,{...range,target_hz,intent:'steady',hop_s:analysis.hopSamples/analysis.sampleRate});
 const summary=snap(analysis,range);
 if(variant==='original')group.set(index,summary);
 else if(!group.has(index))throw Error('Missing original variant');
 const a=group.get(index);
 if(!summary||!a)throw Error('Unavailable snapshot');
 const pairState=pair(a,summary),advice=['target:center','target:width'].map(k=>focus(k,a,summary,false));
 if(advice.some(x=>x.status!==(pairState==='same'?'comparable':'held')||pairState!=='same'&&x.a!==null||Object.hasOwn(x,'score')||Object.hasOwn(x,'delta')))throw Error('Observation focus violated A/B support gate');

 (record.result={variant,pair:pairState,focus_held:advice.every(x=>x.status==='held'),focus_comparable:advice.every(x=>x.status==='comparable'),coverage:summary.coverage_pct,warnings:summary.warning?summary.warning.split('、'):[],center_delta:a.measured&&summary.measured?summary.center_cent-a.center_cent:null,width_delta:a.measured&&summary.measured?summary.width_cent-a.width_cent:null});
}
const quant=(v,q)=>{if(!v.length)return null;v.sort((a,b)=>a-b);const i=(v.length-1)*q,j=Math.floor(i);return v[j]+(v[Math.min(v.length-1,j+1)]-v[j])*(i-j)};
const out=[];
for(const variant of new Set(input.map(r=>r.variant))){
 const r=input.map(x=>x.result).filter(x=>x.variant===variant),d=r.filter(x=>x.center_delta!==null),abs=k=>d.map(x=>Math.abs(x[k]));
 const warnings={};for(const x of r)for(const reason of x.warnings)warnings[reason]=(warnings[reason]||0)+1;
 out.push({variant,warnings,n:r.length,measured_pairs:d.length,same:r.filter(x=>x.pair==='same').length,held:r.filter(x=>x.pair==='held').length,focus_held:r.filter(x=>x.focus_held).length,focus_comparable:r.filter(x=>x.focus_comparable).length,min_coverage:Math.min(...r.map(x=>x.coverage)),center_abs_delta_median:quant(abs('center_delta'),.5),center_abs_delta_max:quant(abs('center_delta'),1),width_abs_delta_median:quant(abs('width_delta'),.5),width_abs_delta_max:quant(abs('width_delta'),1)});
}
console.log(JSON.stringify(out));
