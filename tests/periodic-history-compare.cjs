'use strict';
// Compare repeat summaries on the SAME nonoverlapping existing candidate
// windows, not independent technique or quality truth. Audio/refs stay local.
const fs=require('node:fs');
const {readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{parseReference}=require('./pitch-compare.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs');
const {measurePeriodicPractice,TARGETS}=require('./periodic-practice-probe.cjs');
const {newPeriodicHistoryEntry:make,appendPeriodicHistory:append,periodicRepeatSummary:summary,validatePeriodicHistory:validate,PERIODIC_HISTORY_SCHEMA:schema}=require('./periodic-history-probe.cjs');
function select(events){
  const picked=[];
  for(const e of [...events].sort((a,b)=>a.start_s-b.start_s||a.end_s-b.end_s)){
    if(picked.some(p=>Math.min(e.end_s,p.end_s)-Math.max(e.start_s,p.start_s)>1e-8))continue;
    picked.push(e);
  }
  return picked;
}
function historyAttempt(a,e,target,id){
  const detail={event_index:0,...measureCycles(a.frames,e)};
  detail.practiceTarget=measurePeriodicPractice(detail,target,null,a.octaveAlternatives);
  return make({...a,periodicPracticePlan:null,periodicCycleDetail:detail},id,'fixed diagnostic exercise',new Date('2026-01-01T00:00:00Z'));
}
function paired(a,b,basis){
 const mean=v=>v.length?v.reduce((s,x)=>s+x,0)/v.length:null;
 const p=a.map((e,i)=>[e[basis],b[i][basis]]);
 const errors=(describe)=>{
   const joint=p.filter(([x,y])=>describe(x)!==null&&describe(y)!==null);
   return {joint_trials:joint.length,app_only_trials:p.filter(([x,y])=>describe(x)!==null&&describe(y)===null).length,
     reference_only_trials:p.filter(([x,y])=>describe(x)===null&&describe(y)!==null).length,mae:mean(joint.map(([x,y])=>Math.abs(describe(x)-describe(y))))};
 };
 const ratio=(num,den)=>x=>x[den]>0?100*num(x)/x[den]:null;
 return {rate_median:errors(x=>x.rate_median_hz),extent_median:errors(x=>x.extent_median_cent),
   rate_within_pct:errors(ratio(x=>x.rate_hz?.within,'observed_complete_cycles')),
   extent_within_pct:errors(ratio(x=>x.extent_cent?.within,'width_comparison_cycles')),
   joint_within_pct:errors(ratio(x=>x.joint?.both_within,'width_comparison_cycles')),
   width_eligible_pct:errors(ratio(x=>x.width_comparison_cycles,'observed_complete_cycles'))};
}
function run(args){
 const sets=Object.fromEntries(TARGETS.map(t=>[t.name,{app:[],ref:[]}]));
 let seconds=0,events=0,selected=0;
 for(let i=0;i<args.length;i+=2){
  const {x,sr}=readWav(args[i]),a=analyzePCM(x,sr),frames=parseReference(fs.readFileSync(args[i+1],'utf8'));
  const b={algorithm:'reference-praat-ac',sampleRate:10000,hopSamples:100,sensitivity:.005,duration:a.duration,frames,octaveAlternatives:null};
  seconds+=x.length/sr;events+=a.periodicMotion.length;
  for(const e of select(a.periodicMotion)){
   selected++;
   for(const t of TARGETS){
    const item=sets[t.name];
    item.app=append(item.app,historyAttempt(a,e,t,'recording-'+i));
    item.ref=append(item.ref,historyAttempt(b,e,t,'recording-'+i));
   }
  }
 }
 const targets=Object.fromEntries(TARGETS.map(t=>{
   const {app,ref}=sets[t.name];
   const a=validate({schema,entries:app}),b=validate({schema,entries:ref}),groups=new Map();
   for(const [i,e] of a.entries()){if(!groups.has(e.estimator))groups.set(e.estimator,[]);groups.get(e.estimator).push(i)}
   return [t.name,[...groups].map(([estimator,ids])=>({estimator,attempts:ids.length,bases:Object.fromEntries(['crest_to_crest','trough_to_trough'].map(basis=>{const x=ids.map(i=>a[i]),y=ids.map(i=>b[i]);return [basis,{app:summary(x,basis),ref:summary(y,basis),paired:paired(x,y,basis)}]}))}))];
 }));
 return {measurement:'periodic-history-estimator-comparison-v1',recordings:args.length/2,seconds,events,selected,targets};
}
if(require.main===module){const args=process.argv.slice(2);if(!args.length||args.length%2)throw Error('Usage: node tests/periodic-history-compare.cjs local.wav reference.csv [...]');console.log(JSON.stringify(run(args),null,2))}
module.exports={select,historyAttempt,paired,run};
