'use strict';
// Aggregate-only independent pitch direction audit on isolated VQS vowels.
// A hypothetical predeclared goal is used for the UI decision, not a claim
// that the singer performed that task or that this establishes quality.
const assert=require('assert/strict'),path=require('path');
const {html,filesFor,referencesFor,readResampled}=require('./quick-live-probe-input.cjs');
const {strict}=require('./quick-residual-support-probe.cjs');
const {analyzePCM}=require('./reanalyze.cjs'),{measureIntervalPractice}=require('./interval-practice-probe.cjs');
const {app}=require('./practice-feedback-material.cjs');
const block=name=>{
 const i=html.indexOf('// BEGIN '+name),j=html.indexOf('// END '+name,i);
 assert.ok(i>=0&&j>i);return html.slice(i,j);
};
const {select,cue}=new Function(block('PRACTICE NEXT FOCUS')+'\n'+block('QUICK INTERVAL SUPPORT')+'\nreturn {select:quickIntervalRanges,cue:quickIntervalDirection}')();
function run(dirs){
 assert.equal(dirs.length,3);
 const files=filesFor(dirs),refs=referencesFor(files);
const map=new Map();for(const [i,f] of files.entries()){
 const [pitch,vowel,mode,singer]=path.basename(f.file,'.wav').split('_'),key=[f.group,vowel,mode,singer].join('/');
 const q=map.get(key)??{};q[pitch]={file:f.file,ref:[refs[2*i],refs[2*i+1]]};map.set(key,q);
}
assert.equal(map.size,32);
const agg={};
const hz=m=>440*2**((m-69)/12);
for(const [key,pair] of map){
 const group=key.split('/')[0],a=pair[group==='normal'?'c1':'c'],b=pair[group==='normal'?'e1':'g'];
 const notes=group==='normal'?[60,64]:[48,55];assert.ok(a&&b);
 for(const rate of [44100,48000]){
  let x=readResampled(a.file,rate),y=readResampled(b.file,rate),n=Math.round(1.5*rate),gap=Math.round(.6*rate),lead=Math.round(.25*rate);
  let ax=Math.round((x.length-n)/2),by=Math.round((y.length-n)/2);assert.ok(ax>=0&&by>=0);
  let pcm=new Float32Array(lead+n+gap+n+lead);pcm.set(x.subarray(ax,ax+n),lead);pcm.set(y.subarray(by,by+n),lead+n+gap);
  const analysis=analyzePCM(pcm,rate,.005),sel=select(analysis);
  const refFrames=analysis.frames.map(p=>{
   const sample=p.t*rate,local=sample-lead,local2=sample-(lead+n+gap);
   let f=null;if(local>=0&&local<n)f=strict(...a.ref,(local+ax)/rate);
   if(local2>=0&&local2<n)f=strict(...b.ref,(local2+by)/rate);return {t:p.t,f};
  });
  for(const d1 of [-1,0,1])for(const d2 of [-1,0,1]){
   const label=group+'/'+rate+'/'+(d1===0&&d2===0?'nominal':'hypothetical');
   const row=agg[label]??={n:0,selected:0,supported:0,periodicOnly:0,otherHeld:0,
    supportedDirection:0,supportedRefKnown:0,supportedRefUnknown:0,supportedRefAgree:0,supportedRefSmall:0,supportedWrongSign:0,
    periodicObservationDirection:0,periodicRefKnown:0,periodicRefUnknown:0,periodicRefAgree:0,periodicRefSmall:0,periodicWrongSign:0,
    maxCenterDifference:null};
   row.n++;if(!sel.ranges){row.otherHeld++;continue}row.selected++;
   const t1=hz(notes[0]+d1),t2=hz(notes[1]+d2);
   const task={first:{...sel.ranges[0],target_hz:t1},second:{...sel.ranges[1],target_hz:t2},duration_s:analysis.duration,hop_s:analysis.hopSamples/analysis.sampleRate,phase:'whole'};
   const m=measureIntervalPractice(analysis.frames,task,analysis.octaveAlternatives,analysis.periodicMotion);
   const state={...analysis,targetIntervalPractice:m,intervalPracticePlan:{measurement:'declared-interval-plan-v1',declared_before_recording:true,tuning_a4_hz:440,first_target_hz:t1,second_target_hz:t2}};
   const w=app.intervalWindow(state),s=app.interval(state,{...w,duration_s:w.end_s-w.start_s});
   assert.ok(s?.prospective);
   const warnings=[s.first.warning,s.second.warning],only='周期変動の参考区間と重なる';
   const supported=s.paired&&!s.warning&&!s.common_shift,periodic=s.paired&&s.warning&&!s.common_shift&&warnings.includes(only)&&warnings.every(w=>!w||w===only);
   const action=cue(s,{analysis});
   if(supported)row.supported++;else if(periodic)row.periodicOnly++;else{row.otherHeld++;assert.equal(action,null);continue}
   // For periodic-only observations compare sign separately; the actual
   // UI must not display a specific instruction in those cases.
   const values=[s.first.error_cent,s.second.error_cent],idx=supported?(action?Number(action.note[0])-1:-1):values.findIndex(x=>Math.abs(x)>=50);
   if(supported&&idx>=0)assert.equal(action.direction,values[idx]>0?'低い':'高い');
   if(!supported)assert.equal(action,null);
   if(idx<0)continue;
   const prefix=supported?'supported':'periodic';
   row[supported?'supportedDirection':'periodicObservationDirection']++;
   const ref=measureIntervalPractice(refFrames,task,[],[]);
   if([ref.first,ref.second].some(q=>q.status!=='measured'||q.coverage_pct<80)){row[prefix+'RefUnknown']++;continue}
   const v=[ref.first.signed_median_cent,ref.second.signed_median_cent];row[prefix+'RefKnown']++;
   row.maxCenterDifference=Math.max(row.maxCenterDifference??0,...values.map((x,i)=>Math.abs(x-v[i])));
   if(Math.sign(v[idx])!==Math.sign(values[idx]))row[prefix+'WrongSign']++;
   else if(Math.abs(v[idx])<50)row[prefix+'RefSmall']++;
   else row[prefix+'RefAgree']++;
  }
 }
}
 return agg;
}
if(require.main===module)console.log(JSON.stringify(run(process.argv.slice(2)),null,2));
module.exports={run};
