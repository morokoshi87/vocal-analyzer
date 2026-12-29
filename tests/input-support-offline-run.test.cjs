'use strict';
// Run the actual asynchronous reanalysis handler with a synthetic decoded
// recording and the same UI event handlers; no microphone or upload needed.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function el(){return {children:[],style:{},textContent:'',value:'',src:'',disabled:false,replaceChildren(){this.children=[]},append(x){this.children.push(x)}}}
const ids=['start','offlineRun','offlineSave','sens','offlineStatus','detailAudio','inputSupportStatus','inputSensitivityCompare','inputSupportRuns','inputSupportRetryHigh','motionLayer','rangeStart','rangeEnd','rangeWhole','rangeView','rangeTolerance','rangeMinimum','rangeRun','rangeStatus','rangeNotes'];
const e=Object.fromEntries(ids.map(id=>[id,el()]));
e.sens.value='0.005';e.motionLayer.value='periodic';e.rangeTolerance.value='50';e.rangeMinimum.value='1';
const sr=12000,pcm=Float32Array.from({length:sr*2},(_,i)=>.005*Math.sin(2*Math.PI*220*i/sr));
const blob={arrayBuffer:async()=>new ArrayBuffer(1)};
let fail=false,closeCount=0;
class AC{
 async decodeAudioData(){await new Promise(r=>setTimeout(r,1));if(fail)throw Error('test decode failure');return {sampleRate:sr,duration:pcm.length/sr,getChannelData(){return pcm}}}
 async close(){closeCount++}
}
const alg=html.slice(html.indexOf('function centeredCandidates'),html.indexOf('function renderPitchSummary'));
const ui=html.slice(html.indexOf('// BEGIN INPUT SUPPORT UI'),html.indexOf('// END INPUT SUPPORT UI'));
const rangeUI=html.slice(html.indexOf('// BEGIN SUSTAINED RANGE UI'),html.indexOf('// END SUSTAINED RANGE UI'));
const handler=html.slice(html.indexOf("$('offlineRun').onclick=async"),html.indexOf("$('offlineSave').onclick"));
let seek=null;
const test=new Function('$','document','AudioContext','URL','confirm','blob','seek',alg+ui+rangeUI+handler+`
let running=false,referenceToneBusy=false,recordedBlob=blob,offlineResult=null,captureIssue="",sessionMeta={glidePracticePlan:{measurement:'declared-glide-practice-plan-v1',target:{change_cent:{min:100,max:300},duration_ms:null,edge_hold_s:.1,edge_tolerance_cent:25},declared_before_recording:true},periodicPracticePlan:{measurement:'declared-periodic-plan-v1',target:{rate_hz:{min:4,max:6},extent_cent:null},declared_before_recording:true}},detailUrl='',detailStart=0,detailSpan=0;
function name(n){return 'note'+n}
function resetTargetPracticeUI(){} function renderTechniques(){renderInputSupport();resetSustainedRangeUI()}
function drawOffline(){} function setExport(){} function setTargetPracticeControls(){}
function refreshPracticePlanControls(){refreshInputSupportControls();refreshSustainedRangeControls()} function seekAnalysisEvent(e){seek(e)}
return {get(){return offlineResult},blob(){return recordedBlob}};
`)(id=>e[id],{createElement:el},AC,{createObjectURL:()=> 'blob:mock',revokeObjectURL(){}},()=>true,blob,r=>{seek=r});
(async()=>{
  const first=e.offlineRun.onclick();
  assert.equal(e.sens.disabled,true);assert.equal(e.rangeRun.disabled,true);
  // The handler captures the user's selected sensitivity BEFORE await.
  e.sens.value='0.008';
  await first;
  const previous=test.get();
  assert.equal(previous.sensitivity,.005);assert.equal(previous.algorithm,'centered-yin-v8-octave-continuity');assert.equal(previous.octaveCorrectionCount,0);assert.equal(previous.glidePracticePlan.target.change_cent.min,100);assert.equal(previous.periodicPracticePlan.target.rate_hz.min,4);assert.equal(previous.inputSupport.counts.detected,0);
  assert.ok(previous.inputSupport.below_gate_high_eligible_count>180);
  assert.equal(e.sens.disabled,false);assert.equal(e.offlineSave.disabled,false);
  assert.equal(e.inputSupportRetryHigh.disabled,false);assert.equal(e.rangeRun.disabled,false);e.rangeRun.onclick();assert.match(e.rangeStatus.textContent,/条件を満たす音程帯の観測なし/);assert.match(e.offlineStatus.textContent,/音量条件未満/);
  e.inputSupportRuns.children[0].onclick();assert.ok(seek.start_s>=0);
  const retry=e.inputSupportRetryHigh.onclick();assert.equal(e.sens.value,'0.0025');assert.equal(e.sens.disabled,true);
  await retry;
  const current=test.get();assert.equal(current.sensitivity,.0025);assert.equal(current.octaveCorrectionCount,0);assert.deepEqual(current.glidePracticePlan,previous.glidePracticePlan);assert.deepEqual(current.periodicPracticePlan,previous.periodicPracticePlan);
  assert.ok(current.inputSupport.counts.detected>180);assert.equal(e.rangeNotes.children.length,0);assert.equal(e.rangeRun.disabled,false);e.rangeRun.onclick();assert.match(e.rangeStatus.textContent,/条件を満たした音程帯 note57/);assert.ok(e.rangeNotes.children.length>0);
  assert.equal(current.higherHarmonicAlternatives.algorithm,'contextual-higher-harmonic-v1');assert.equal(current.higherHarmonicAlternatives.events.length,0);
  assert.ok(current.sensitivityComparison.current_only>180);
  assert.equal(current.sensitivityComparison.current_only,current.sensitivityComparison.current_only_previous_below_gate);
  assert.match(e.inputSensitivityCompare.textContent,/感度変更前後/);
  assert.equal(test.blob(),blob);assert.equal(e.inputSupportRetryHigh.disabled,true);
  // Failed rerun preserves previous completed analysis and its download.
  fail=true;e.sens.value='0.005';await e.offlineRun.onclick();
  assert.equal(test.get(),current);assert.equal(e.rangeRun.disabled,false);assert.match(e.rangeStatus.textContent,/note57/);assert.equal(e.sens.disabled,false);assert.equal(e.offlineSave.disabled,false);
  assert.match(e.offlineStatus.textContent,/既存の解析が残っています/);assert.equal(closeCount,3);
  console.log('PASS actual offline async handler: decoded PCM, gate snapshot, high retry, before/after, preserved failed rerun and controls');
})().catch(e=>{console.error(e);process.exitCode=1});
