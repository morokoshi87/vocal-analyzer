'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {measureIntervalPractice,parseNote}=require('./interval-practice-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
function el(){return {value:'',disabled:false,textContent:'',children:[],replaceChildren(){this.children=[]},append(x){this.children.push(x)},pause(){}}}
const ids=['intervalHistorySaveStatus','intervalPlanEnabled','intervalPlanStatus','intervalNote1','intervalNote2','intervalPlay1','intervalPlay2','intervalStart1','intervalStart2','intervalEnd1','intervalEnd2','intervalView1','intervalView2','intervalSeek1','intervalSeek2','intervalCenter','intervalCenter1','intervalCenter2','intervalPhase','intervalAnalyze','intervalResult','intervalToneStatus','start','offlineRun','motionLayer','shareBundle','audio','detailAudio'];
const e=Object.fromEntries(ids.map(id=>[id,el()]));e.intervalNote1.value='A3';e.intervalNote2.value='C4';e.intervalPhase.value='whole';e.motionLayer.value='legacy';
const a=html.indexOf('// BEGIN INTERVAL PRACTICE UI'),b=html.indexOf('// END INTERVAL PRACTICE UI');
const harness=new Function('$','document','measureIntervalPractice','parseNote',html.slice(a,b)+`
let offlineResult=null,running=false,referenceToneBusy=false,detailSpan=0,detailStart=0,last=null,tone=null,done=null;
function refreshIntervalHistorySave(){}
function refreshPracticePlanControls(){refreshIntervalPracticeControls()}
function formatPitchCenter(c){return c.toFixed(1)+'cent'}
function seekAnalysisEvent(e,layer){last={e,layer}}
function renderReferenceTone(hz){tone=hz;return new Promise(r=>done=r)}
return {readIntervalPracticePlan,applyRecordedIntervalPlan,set(r){offlineResult=r;resetIntervalPracticeUI()},get(){return offlineResult?.targetIntervalPractice},seek(){return last},view(s,d){detailStart=s;detailSpan=d},tone(){return tone},finish(){done()},busy(on){$('start').disabled=on;refreshIntervalPracticeControls()}};
`)(id=>e[id],{createElement:el},measureIntervalPractice,parseNote);
(async()=>{
 harness.set(null);assert.equal(e.intervalAnalyze.disabled,true);
 assert.equal(harness.readIntervalPracticePlan(),null);e.intervalPlanEnabled.checked=true;const plan=harness.readIntervalPracticePlan();assert.equal(plan.first_target_hz,220);assert.equal(plan.second_target_hz,parseNote('C4'));e.intervalNote1.value='B3';assert.equal(plan.first_target_hz,220);harness.applyRecordedIntervalPlan(plan);assert.equal(e.intervalNote1.value,'A3');assert.match(e.intervalPlanStatus.textContent,/A3 → C4/);harness.applyRecordedIntervalPlan(null);assert.match(e.intervalPlanStatus.textContent,/指定なし/);e.intervalPlanEnabled.checked=false;assert.equal(e.intervalPlay1.disabled,false);assert.equal(e.intervalCenter.disabled,true);
 e.intervalNote1.value='x';await e.intervalPlay1.onclick();assert.match(e.intervalToneStatus.textContent,/音名/);assert.equal(harness.tone(),null);
 e.intervalNote1.value='a3';const playing=e.intervalPlay1.onclick();
 assert.equal(harness.tone(),220);assert.equal(e.start.disabled,true);assert.equal(e.intervalPlay2.disabled,true);assert.equal(e.intervalPlanEnabled.disabled,true);
 await e.intervalPlay2.onclick();assert.equal(harness.tone(),220);
 harness.finish();await playing;assert.equal(e.start.disabled,false);assert.equal(e.intervalPlay2.disabled,false);
 // Two separated elementary practice tones, exact browser and CLI algorithms.
 const sr=12000;let phase=0;
 const pcm=Float32Array.from({length:sr*4},(_,i)=>{const t=i/sr,hz=t<1.7?220:parseNote('C4');
 phase+=2*Math.PI*hz/sr;return (t>1.7&&t<2.1)?0:.2*Math.sin(phase)});
 const analysis=analyzePCM(pcm,sr),prev=JSON.stringify(analysis);
 assert.equal(analysis.pitchCenters.centers.length,2);
 harness.set(analysis);assert.equal(e.intervalAnalyze.disabled,false);assert.equal(e.intervalCenter.children.length,3);
 e.intervalNote1.value='A3';e.intervalCenter.value='0';e.intervalCenter.onchange();assert.equal(e.intervalCenter1.disabled,false);
 e.intervalCenter1.onclick();assert.equal(e.intervalStart1.value,String(analysis.pitchCenters.centers[0].start_s));
 assert.equal(e.intervalNote1.value,'A3');
 e.intervalCenter.value='1';e.intervalCenter.onchange();e.intervalCenter2.onclick();
 e.intervalAnalyze.onclick();assert.equal(harness.get().status,'measured');assert.ok(Math.abs(harness.get().signed_interval_error_cent)<5);
 assert.match(e.intervalResult.textContent,/目標間隔.*観測間隔/);
 const intervalBefore=JSON.stringify(harness.get()),oldHarmonic=analysis.higherHarmonicAlternatives;
 analysis.higherHarmonicAlternatives={events:[{start_s:.3,end_s:.5}]};
 e.intervalAnalyze.onclick();assert.match(e.intervalResult.textContent,/高い倍音と別周期/);assert.equal(JSON.stringify(harness.get()),intervalBefore);
 analysis.higherHarmonicAlternatives=oldHarmonic;

 assert.equal(e.shareBundle.disabled,true);assert.equal(e.intervalSeek1.disabled,false);
 e.intervalSeek2.onclick();assert.equal(harness.seek().e.start_s,harness.get().second.start_s);assert.equal(harness.seek().layer,'legacy');
 const result=harness.get();
 assert.deepEqual(JSON.parse(JSON.stringify(result)),result);
 e.intervalHistorySaveStatus.textContent='saved';e.intervalPhase.value='middle';e.intervalPhase.onchange();assert.equal(harness.get(),undefined);assert.equal(e.intervalHistorySaveStatus.textContent,'');
 e.intervalAnalyze.onclick();assert.equal(harness.get().task.phase,'middle');
 assert.notEqual(harness.get().first.start_s,result.first.start_s);
 // Input changes clear old measurement but do not overwrite unrelated fields.
 e.intervalNote2.value='A3';e.intervalNote2.oninput();assert.equal(harness.get(),undefined);
 e.intervalAnalyze.onclick();assert.ok(Math.abs(harness.get().signed_interval_error_cent-300)<5);
 e.intervalStart2.value='.2';e.intervalStart2.oninput();e.intervalAnalyze.onclick();
 assert.match(e.intervalResult.textContent,/重ならない/);assert.equal(harness.get(),undefined);
 harness.view(2.3,1);e.intervalView2.onclick();assert.equal(e.intervalStart2.value,'2.3');
 e.intervalNote2.value='C4';e.intervalAnalyze.onclick();assert.equal(harness.get().status,'measured');
 harness.busy(true);assert.equal(e.intervalPlay1.disabled,true);assert.equal(e.intervalAnalyze.disabled,true);
 const held=harness.get();e.intervalAnalyze.onclick();assert.equal(harness.get(),held);harness.busy(false);
 delete analysis.targetIntervalPractice;assert.equal(JSON.stringify(analysis),prev);
 harness.set(null);assert.equal(e.intervalStart1.value,'');assert.equal(e.intervalCenter.children.length,1);
 assert.equal(e.intervalSeek2.disabled,true);assert.equal(e.intervalNote2.value,'C4');
 assert.ok(html.includes('intervalSnapshot!==offlineResult?.targetIntervalPractice'));
 const record=html.slice(html.indexOf('// BEGIN RECORDING START'),html.indexOf('// END RECORDING START'));assert.ok(record.indexOf('readIntervalPracticePlan()')<record.indexOf('getUserMedia'));assert.match(record,/nextMeta=\{.*intervalPracticePlan/);assert.match(record,/sessionMeta=nextMeta/);assert.ok(record.indexOf('nextCapture.start()')<record.indexOf('offlineResult=null'));assert.match(record,/applyRecordedIntervalPlan\(intervalPracticePlan\)/);assert.match(html,/sessionMeta\.intervalPracticePlan\?\{intervalPracticePlan:\{\.\.\.sessionMeta\.intervalPracticePlan\}\}:\{\}/);
 console.log('PASS interval UI: input, pure reference tone interlock, center selection, seek, measured/invalid/reset, JSON and export invalidation');
})().catch(e=>{console.error(e);process.exitCode=1});
