'use strict';
// Local lawful non-song single-vowel material only. Fixed center window,
// padding and recording-level transforms. Not independent quality labels.
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);if(x<0||y<=x)throw Error('App boundary');return html.slice(x,y)};
const {analyzePCM}=require('./reanalyze.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{measureTargetPractice}=require('./target-practice-probe.cjs');
const {suggest,snapshot}=new Function([
 between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),
 between('// BEGIN CLIP TARGET SNAPSHOT','// END CLIP TARGET SNAPSHOT'),
 between('// BEGIN QUICK PRACTICE SUPPORT','// END QUICK PRACTICE SUPPORT'),
 'return {suggest:quickDetectedRange,snapshot:clipTargetSnapshot}'
].join('\n'))();
const target=440*2**(-9/12);
function take(a,r){
 a.targetPractice=measureTargetPractice(a.frames,{...r,target_hz:target,intent:'steady',hop_s:a.hopSamples/a.sampleRate});
 return snapshot(a,r);
}
function run(x,sr,pad,gain,gate,noise=0){
 const n=Math.round(pad*sr),data=new Float32Array(x.length+n*2);
 for(let i=0;i<x.length;i++)data[n+i]=x[i]*gain;
 if(noise){let seed=123456789;for(let j=0;j<data.length;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[j]+=noise*(2*seed/4294967296-1)}}
 const a=analyzePCM(data,sr,gate),r={start_s:0,end_s:data.length/sr,duration_s:data.length/sr},whole=take(a,r),p=suggest(a,whole);
 const chosen=p?take(a,p):whole;
 const supported=!!chosen?.measured&&!chosen.uncertain;
 return {whole,chosen,p,supported,highEligible:a.inputSupport.below_gate_high_eligible_count,frames:a.frames.length,
   omitted_inside_s:p?Math.max(0,p.start_s-pad)+Math.max(0,pad+x.length/sr-p.end_s):0};
}
const files=process.argv.slice(2);if(!files.length)throw Error('Provide authorized isolated VQS C4 /a/ normal WAVs');
const variants=[['unmodified',0,1],['padded',.6,1],['padded-gain-0.35',.6,.35],['padded-gain-0.10',.6,.1],['padded-gain-0.02',.6,.02],['padded-gain-0.02-noise-0.003',.6,.02,.003],['padded-gain-0.02-noise-0.012',.6,.02,.012]];
const out=new Map(variants.map(([k])=>[k,{n:0,full_supported:0,proposed:0,selected_supported:0,final_supported:0,both_original_supported:0,delta_center_max_cent:null,delta_width_max_cent:null,excluded_source_max_s:0,high_eligible_cases:0,high_supported:0,high_only_success:0,high_joint_center_max_cent:null,high_joint_width_max_cent:null,high_vs_original_center_max_cent:null,high_vs_original_width_max_cent:null}]));
const max=(a,b)=>a===null?b:Math.max(a,b);
for(const file of files){
 const {x,sr}=readWav(file),len=Math.round(sr*1.5);if(x.length<len)throw Error('Fixed 1.5s window unavailable');
 const start=Math.floor((x.length-len)/2),source=x.slice(start,start+len),orig=run(source,sr,0,1,.005);
 for(const [k,pad,gain,noise=0] of variants){
  const t=run(source,sr,pad,gain,.005,noise),h=run(source,sr,pad,gain,.0025,noise),r=out.get(k);r.n++;
  r.full_supported+=!!t.whole?.measured&&!t.whole.uncertain;r.proposed+=!!t.p;
  r.selected_supported+=!!t.p&&t.supported;r.final_supported+=t.supported;
  r.excluded_source_max_s=Math.max(r.excluded_source_max_s,t.omitted_inside_s);
  if(t.supported&&orig.supported){r.both_original_supported++;r.delta_center_max_cent=max(r.delta_center_max_cent,Math.abs(t.chosen.center_cent-orig.chosen.center_cent));r.delta_width_max_cent=max(r.delta_width_max_cent,Math.abs(t.chosen.width_cent-orig.chosen.width_cent))}
  r.high_eligible_cases+=t.highEligible>=10;r.high_supported+=h.supported;r.high_only_success+=h.supported&&!t.supported;
  if(h.supported&&orig.supported){r.high_vs_original_center_max_cent=max(r.high_vs_original_center_max_cent,Math.abs(h.chosen.center_cent-orig.chosen.center_cent));r.high_vs_original_width_max_cent=max(r.high_vs_original_width_max_cent,Math.abs(h.chosen.width_cent-orig.chosen.width_cent))}
  if(t.supported&&h.supported){r.high_joint_center_max_cent=max(r.high_joint_center_max_cent,Math.abs(t.chosen.center_cent-h.chosen.center_cent));r.high_joint_width_max_cent=max(r.high_joint_width_max_cent,Math.abs(t.chosen.width_cent-h.chosen.width_cent))}
 }
}
console.log(JSON.stringify({fixed_window_seconds:1.5,source_count:files.length,variants:Object.fromEntries(out)},null,2));
