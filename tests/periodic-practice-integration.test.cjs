'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const {measureCycles}=require('./periodic-cycle-probe.cjs'),{measurePeriodicPractice,validatePeriodicTarget,periodicTargetsEqual}=require('./periodic-practice-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{synthFM}=require('./f0-dynamic-response-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
function el(){return {children:[],style:{},textContent:'',value:'',disabled:false,checked:false,replaceChildren(){this.children=[];this.value=''},append(x){this.children.push(x)}}}
const ids=['cycleCandidate','cycleAnalyze','cycleMode','cycleSummary','cycleRows','start','offlineRun','shareBundle',
 'periodicRateMin','periodicRateMax','periodicWidthMin','periodicWidthMax','periodicPlanEnabled','periodicPlanStatus','periodicRecordedPlan','periodicTargetAnalyze','periodicTargetResult','periodicHistorySave','periodicHistorySaveStatus','periodicExample','periodicExampleApply','periodicExamplePreview','periodicExampleStatus'];
const e=Object.fromEntries(ids.map(id=>[id,el()]));e.cycleMode.value='crest_to_crest';
const s=html.indexOf('// BEGIN PERIODIC PRACTICE UI'),t=html.indexOf('// END PERIODIC CYCLE UI');
const h=new Function('$','document','measurePeriodicCycles','measurePeriodicPractice','validatePeriodicTarget','periodicTargetsEqual',html.slice(s,t)+`
let offlineResult=null,running=false,last=null,sessionId="",captureIssue="";
const PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ=6;function refreshPracticeGuide(){}
function seekAnalysisEvent(c,layer){last={c,layer}}
return {
 set(a){offlineResult=a;sessionId=a?"test-session":"";resetPeriodicCycleUI();applyRecordedPeriodicPlan(a?.periodicPracticePlan)},
 get(){return offlineResult?.periodicCycleDetail},readPlan:readPeriodicPracticePlan,
 busy(v){running=v;refreshPeriodicCycleControls()},seek(){return last}};
`)(id=>e[id],{createElement:el},measureCycles,measurePeriodicPractice,validatePeriodicTarget,periodicTargetsEqual);
h.set(null);
assert.equal(e.periodicRateMin.disabled,false);assert.equal(e.periodicTargetAnalyze.disabled,true);
assert.equal(h.readPlan(),null);
assert.equal(e.periodicExampleApply.disabled,true);
const fields=['periodicRateMin','periodicRateMax','periodicWidthMin','periodicWidthMax'];
const values=()=>fields.map(k=>e[k].value);
const initial=values();
for(const [example,expected] of Object.entries({shallow_slow:['3.5','5','35','75'],shallow_fast:['6','8','35','75'],deep_slow:['3.5','5','110','180'],deep_fast:['6','8','110','180'],middle:['5','5.8','70','130']})){
 const before=values();e.periodicExample.value=example;e.periodicExample.onchange();
 assert.deepEqual(values(),before);assert.equal(h.readPlan(),null);assert.match(e.periodicExamplePreview.textContent,/任意の観察例/);
 if(example.endsWith('fast'))assert.match(e.periodicExamplePreview.textContent,/幅の比較を保留/);
 e.periodicExampleApply.onclick();assert.deepEqual(values(),expected);assert.equal(h.readPlan(),null);
 assert.match(e.periodicExampleStatus.textContent,/チェックは変更していません/);
}
const beforeInvalid=values();e.periodicExample.value='__proto__';e.periodicExample.onchange();assert.equal(e.periodicExampleApply.disabled,true);e.periodicExampleApply.onclick();assert.deepEqual(values(),beforeInvalid);
e.periodicExample.value='deep_fast';e.periodicExample.onchange();h.busy(true);assert.equal(e.periodicExample.disabled,true);assert.equal(e.periodicExampleApply.disabled,true);e.periodicExampleApply.onclick();assert.deepEqual(values(),beforeInvalid);h.busy(false);
for(let i=0;i<fields.length;i++)e[fields[i]].value=initial[i];
e.periodicExample.value='';e.periodicExample.onchange();
e.periodicRateMin.value='4.5';e.periodicPlanEnabled.checked=true;e.periodicPlanEnabled.onchange();
assert.throws(()=>h.readPlan(),/下限と上限/);
e.periodicRateMax.value='5.5';e.periodicRateMax.oninput();
e.periodicWidthMin.value='100';e.periodicWidthMin.oninput();
assert.throws(()=>h.readPlan(),/下限と上限/);
e.periodicWidthMax.value='180';e.periodicWidthMax.oninput();
const plan=h.readPlan();
assert.deepEqual(plan.target,{rate_hz:{min:4.5,max:5.5},extent_cent:{min:100,max:180}});
assert.match(e.periodicPlanStatus.textContent,/次の録音に記録/);
e.periodicRateMin.value='4.4';e.periodicRateMin.oninput();assert.equal(plan.target.rate_hz.min,4.5);
e.periodicRateMin.value='4.5';e.periodicRateMin.oninput();
h.busy(true);assert.equal(e.periodicRateMin.disabled,true);assert.equal(e.periodicPlanEnabled.disabled,true);h.busy(false);
const v=synthFM({base:220,rate:5,extent:140,duration:4,sr:12000}),analysis=analyzePCM(v.x,v.sr);
assert.ok(analysis.periodicMotion.length);
h.set({...analysis,periodicPracticePlan:plan});
assert.match(e.periodicRecordedPlan.textContent,/4.5〜5.5Hz/);
assert.equal(e.periodicTargetAnalyze.disabled,true);assert.equal(e.periodicHistorySave.disabled,true);
e.cycleCandidate.value='0';e.cycleCandidate.onchange();e.cycleAnalyze.onclick();
const detail=h.get();assert.ok(detail);assert.equal(e.periodicTargetAnalyze.disabled,false);assert.equal(e.periodicHistorySave.disabled,true);
e.shareBundle.disabled=false;e.periodicTargetAnalyze.onclick();
const a=h.get();assert.notEqual(a,detail);assert.equal(a.practiceTarget.target_origin,'prospective_matched');
assert.ok(a.practiceTarget.crest_to_crest.joint.both_within>10);assert.equal(e.periodicHistorySave.disabled,false);
h.busy(true);assert.equal(e.periodicHistorySave.disabled,true);h.busy(false);assert.equal(e.periodicHistorySave.disabled,false);
assert.equal(e.shareBundle.disabled,true);assert.match(e.periodicTargetResult.textContent,/録音前に指定した周期目標と一致/);
// Preview an alternative without invalidating the original result or plan.
e.periodicExample.value='deep_slow';e.periodicExample.onchange();assert.equal(h.get(),a);
assert.deepEqual(h.readPlan().target,plan.target);assert.equal(e.periodicHistorySave.disabled,false);
assert.match(e.periodicTargetResult.textContent,/山→山/);
assert.match(e.periodicTargetResult.textContent,/10cent/);assert.match(e.periodicTargetResult.textContent,/谷→谷/);
assert.deepEqual(JSON.parse(JSON.stringify(a.practiceTarget)),a.practiceTarget);
e.cycleMode.value='trough_to_trough';e.cycleMode.onchange();assert.equal(h.get(),a);
e.cycleRows.children[0].onclick();assert.equal(h.seek().layer,'periodic');
e.periodicHistorySaveStatus.textContent='保存しました';e.periodicWidthMin.value='135';e.periodicWidthMax.value='145';e.periodicWidthMin.oninput();assert.equal(e.periodicHistorySave.disabled,true);assert.equal(e.periodicHistorySaveStatus.textContent,'');e.periodicTargetAnalyze.onclick();
assert.ok(h.get().practiceTarget.crest_to_crest.width_deferred_boundary_cycles>0);assert.equal(h.get().practiceTarget.crest_to_crest.width_comparison_cycles,0);
assert.match(e.periodicTargetResult.textContent,/目標境界.*保留/);
e.shareBundle.disabled=false;e.periodicWidthMin.value='300';e.periodicWidthMax.value='500';e.periodicWidthMin.oninput();
assert.equal(h.get().practiceTarget,undefined);assert.equal(e.shareBundle.disabled,true);
assert.notEqual(h.get(),a);
e.periodicTargetAnalyze.onclick();assert.equal(h.get().practiceTarget.target_origin,'retrospective_or_changed');
assert.equal(h.get().practiceTarget.crest_to_crest.joint.both_within,0);
assert.match(e.periodicTargetResult.textContent,/変更後/);
e.periodicRateMin.value='';e.periodicRateMax.value='';e.periodicRateMin.oninput();
e.periodicTargetAnalyze.onclick();assert.equal(h.get().practiceTarget.crest_to_crest.rate_hz,null);
assert.equal(h.get().practiceTarget.crest_to_crest.joint,null);
e.periodicWidthMax.value='';e.periodicWidthMax.oninput();e.periodicTargetAnalyze.onclick();
assert.match(e.periodicTargetResult.textContent,/両方/);assert.equal(h.get().practiceTarget,undefined);
h.busy(true);assert.equal(e.periodicTargetAnalyze.disabled,true);assert.equal(e.periodicWidthMax.disabled,true);h.busy(false);
e.cycleCandidate.value='';e.cycleCandidate.onchange();assert.equal(h.get(),undefined);
assert.equal(e.periodicTargetAnalyze.disabled,true);
const f=synthFM({base:440,rate:6.5,extent:80,duration:4,sr:12000}),af=analyzePCM(f.x,f.sr);
assert.ok(af.periodicMotion.some(p=>p.rate_hz>=6));
h.set(af);e.periodicRateMin.value='6';e.periodicRateMax.value='7';e.periodicWidthMin.value='50';e.periodicWidthMax.value='100';
e.cycleCandidate.value=String(af.periodicMotion.findIndex(p=>p.rate_hz>=6));e.cycleCandidate.onchange();e.cycleAnalyze.onclick();e.periodicTargetAnalyze.onclick();
assert.ok(h.get().practiceTarget.crest_to_crest.width_deferred_fast_cycles>0);
assert.equal(h.get().practiceTarget.crest_to_crest.width_comparison_cycles,0);
assert.match(e.periodicTargetResult.textContent,/幅比較を .*件保留/);
assert.match(e.periodicTargetResult.textContent,/全幅：比較を保留/);
const practiceBefore=JSON.stringify(h.get().practiceTarget);
// Explicit application invalidates only the derived comparison, preserves
// the original measured cycles and frozen pre-recording target.
const originalDetail=h.get(),originalWindow=JSON.stringify(originalDetail.window),originalCycles=JSON.stringify(originalDetail.crest_to_crest);
e.periodicExample.value='shallow_fast';e.periodicExample.onchange();assert.equal(h.get(),originalDetail);
e.periodicExampleApply.onclick();assert.equal(h.get().practiceTarget,undefined);assert.equal(JSON.stringify(h.get().window),originalWindow);assert.equal(JSON.stringify(h.get().crest_to_crest),originalCycles);assert.deepEqual(plan.target,{rate_hz:{min:4.5,max:5.5},extent_cent:{min:100,max:180}});
e.periodicRateMin.value='6';e.periodicRateMax.value='7';e.periodicWidthMin.value='50';e.periodicWidthMax.value='100';e.periodicTargetAnalyze.onclick();assert.equal(JSON.stringify(h.get().practiceTarget),practiceBefore);
af.higherHarmonicAlternatives={events:[{start_s:h.get().window.start_s,end_s:h.get().window.end_s}]};
e.periodicTargetAnalyze.onclick();assert.match(e.periodicTargetResult.textContent,/高い倍音と別周期/);
assert.equal(JSON.stringify(h.get().practiceTarget),practiceBefore);
e.cycleMode.onchange();assert.match(e.cycleSummary.textContent,/高い倍音と別周期/);

assert.doesNotMatch(e.periodicTargetResult.textContent,/両方範囲内 0\//);
h.set(null);assert.match(e.periodicRecordedPlan.textContent,/なし/);assert.equal(e.periodicTargetAnalyze.disabled,true);assert.equal(e.periodicHistorySave.disabled,true);
assert.ok(html.includes("periodicPracticePlan=readPeriodicPracticePlan()"));
assert.ok(html.includes("...(periodicPracticePlan?{periodicPracticePlan}:{})"));
assert.ok(html.includes("...(sessionMeta.periodicPracticePlan?{periodicPracticePlan:sessionMeta.periodicPracticePlan}:{})"));
assert.ok(html.includes("cycleSnapshot!==offlineResult?.periodicCycleDetail"));
console.log('PASS periodic practice UI: independent pre-plan, immutable recording target, optional axis, invalidation/JSON/share, busy and reset');
