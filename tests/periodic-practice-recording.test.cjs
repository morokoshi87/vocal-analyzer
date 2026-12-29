'use strict';
// Actual recording-start handler with fake local microphone/recorder. The
// invalid goal must fail before mic access, and the plan is frozen before await.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const logic=html.slice(html.indexOf('// BEGIN PERIODIC PRACTICE\n'),html.indexOf('// END PERIODIC PRACTICE'));
const ui=html.slice(html.indexOf('// BEGIN PERIODIC PRACTICE UI'),html.indexOf('// END PERIODIC PRACTICE UI'));
const glideCore=html.slice(html.indexOf('// BEGIN GLIDE OBSERVATION\n'),html.indexOf('// END GLIDE OBSERVATION\n'));
const glideUI=html.slice(html.indexOf('// BEGIN GLIDE OBSERVATION UI'),html.indexOf('// END GLIDE OBSERVATION UI'));
const micUI=html.slice(html.indexOf('// BEGIN QUICK MIC RESPONSE'),html.indexOf('// END QUICK LIVE PITCH'));
const handler=html.slice(html.indexOf('// BEGIN RECORDING START'),html.indexOf('// END RECORDING START'));
const els=new Map();
function $(id){if(!els.has(id))els.set(id,{value:'',checked:false,disabled:false,style:{},textContent:'',children:[],pause(){},load(){},removeAttribute(){},getContext(){return {clearRect(){}}},scrollIntoView(){this.scrolled=true},replaceChildren(){this.children=[]}});return els.get(id)}
let micCalls=0,started=0;
const track={readyState:'live',getSettings:()=>({sampleRate:12000}),stop(){}};
const stream={getTracks:()=>[track],getAudioTracks:()=>[track]};
const nav={mediaDevices:{getUserMedia:async()=>{micCalls++;await Promise.resolve();return stream}}};
class Audio{constructor(){this.sampleRate=12000;this.state='running'}async resume(){}createAnalyser(){return {}}createMediaStreamSource(){return {connect(){}}}async close(){}}
class Recorder{constructor(){}start(){started++}}
const rig=new Function('$','navigator','AudioContext','MediaRecorder','URL','requestAnimationFrame','performance',logic+ui+glideCore+glideUI+micUI+handler+`
let running=false,referenceToneBusy=false,offlineResult=null,recordedBlob=null,sessionId='',sessionMeta={},recordStart=0,captureIssue='',detailStart=0,detailSpan=0,detailUrl='',stream,ctx,an,rec,raf,last=0,t0=0,
 chunks=[],points=[],markers=[],activeMarker=null,anchor=null,pending=[],rejected=0,url='';
let recordedPitchDisplayMode=null;function readPracticeFeedbackMode(){return "visible"} function refreshPracticeGuide(){}
function periodicCycleBusy(){return running||$('start').disabled||$('offlineRun').disabled}
function readPracticePlan(){return {measurement:'declared-practice-plan-v1',target_hz:220}}
function readIntervalPracticePlan(){return {measurement:'declared-interval-plan-v1',first_hz:220,second_hz:330}}
function refreshPracticePlanControls(){refreshPeriodicPracticeControls();refreshGlideControls()}
function resetTargetPracticeUI(){} function renderTechniques(){} function applyRecordedPracticePlan(){} function applyRecordedIntervalPlan(){}
function setExport(){} function markerUI(){} function tick(){} function report(){}
return {get(){return sessionMeta},running(){return running}};
`)($,nav,Audio,Recorder,{revokeObjectURL(){}},()=>1,{now:()=>12345});
(async()=>{
  $('periodicPlanEnabled').checked=true;$('periodicRateMin').value='4';
  await $('start').onclick();
  assert.equal(micCalls,0);assert.equal(started,0);assert.equal($('periodicCyclePanel').open,true);
  assert.equal($('periodicPlanStatus').scrolled,true);assert.match($('periodicPlanStatus').textContent,/両方/);
  $('periodicRateMax').value='6';$('periodicWidthMin').value='100';$('periodicWidthMax').value='200';
  $('glideRangePlanEnabled').checked=true;$('glideRangeWidthMin').value='100';
  await $('start').onclick();assert.equal(micCalls,0);assert.equal($('glidePanel').open,true);assert.match($('glideRangePlanStatus').textContent,/両方/);
  $('glideRangeWidthMax').value='300';$('glideRangeHold').value='.1';$('glideRangeTolerance').value='25';
  $('quickLivePitch').checked=true; // ordinary advanced recording must not opt in
  const promise=$('start').onclick();
  assert.equal(micCalls,1);assert.equal($('start').disabled,true);assert.equal($('periodicRateMin').disabled,true);
  $('periodicRateMin').value='3';$('glideRangeWidthMin').value='150'; // Programmatic change during await must not change snapshot.
  await promise;
  const meta=rig.get();
  assert.deepEqual(meta.periodicPracticePlan,{measurement:'declared-periodic-plan-v1',target:{rate_hz:{min:4,max:6},extent_cent:{min:100,max:200}},declared_before_recording:true});
  assert.deepEqual(meta.glidePracticePlan,{measurement:'declared-glide-practice-plan-v1',target:{change_cent:{min:100,max:300},duration_ms:null,edge_hold_s:.1,edge_tolerance_cent:25},declared_before_recording:true});
  assert.match($('glideRangeRecorded').textContent,/100〜300cent/);assert.equal(meta.practicePlan.target_hz,220);assert.equal(meta.intervalPracticePlan.second_hz,330);
  assert.match($('periodicRecordedPlan').textContent,/4〜6Hz/);
  assert.equal(started,1);assert.equal(rig.running(),true);assert.equal($('quickMic').hidden,false);assert.equal($('quickLivePitchPanel').hidden,true);assert.match($('quickMicText').textContent,/確認中/);
  console.log('PASS actual recording-start handler: validation before mic, frozen periodic plan, independent other plans, mock recorder');
})().catch(e=>{console.error(e);process.exitCode=1});
