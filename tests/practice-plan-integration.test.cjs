const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {parseNote}=require('./target-practice-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('// BEGIN PRACTICE PLAN'),end=html.indexOf('// END PRACTICE PLAN');
const ids=['planEnabled','planNote','planIntent','planStatus','recordedPlanStatus','targetNote','targetIntent','start','offlineRun','planPlay','audio','detailAudio'];
const el=Object.fromEntries(ids.map(id=>[id,{disabled:false,textContent:'',value:'',checked:false,pause(){this.paused=true}}]));
const instances=[];
class AudioMock{
  constructor(){this.state='suspended';this.currentTime=1;this.destination={};this.calls=[];instances.push(this)}
  async resume(){if(AudioMock.fail)throw Error('resume blocked');this.state='running'}
  createOscillator(){const ac=this;return ac.osc={type:'',frequency:{setValueAtTime(f,t){ac.calls.push(['freq',f,t])}},
    connect(){ac.calls.push(['osc-connect'])},disconnect(){ac.calls.push(['osc-disconnect'])},
    start(t){ac.calls.push(['start',t])},stop(t){ac.calls.push(['stop',t]);if(t!==undefined)setTimeout(()=>this.onended?.(),10)}}}
  createGain(){const ac=this;return ac.gain={gain:{setValueAtTime(v,t){ac.calls.push(['gain-set',v,t])},linearRampToValueAtTime(v,t){ac.calls.push(['gain-ramp',v,t])}},connect(target){assert.equal(target,ac.destination);ac.calls.push(['gain-connect'])},disconnect(){ac.calls.push(['gain-disconnect'])}}}
  async close(){this.state='closed';this.calls.push(['closed'])}
}
let cleared=0;
// App global running is initialized before the extracted block.
const h=new Function('$','parseNote','clearTargetPractice','window','let running=false;function refreshHistorySave(){} function refreshIntervalPracticeControls(){} function refreshPeriodicCycleControls(){} function refreshInputSupportControls(){} function refreshGlideControls(){} function refreshVoiceReferenceControls(){} function refreshDynamicReferenceControls(){} function refreshSustainedRangeControls(){} function refreshRangePracticeControls(){} function refreshPracticeGuide(){}'+html.slice(start,end)+`
return {readPracticePlan,applyRecordedPracticePlan,playPracticeReference,renderReferenceTone,refreshPracticePlanControls,
 setRunning(v){running=v;refreshPracticePlanControls()},busy(){return referenceToneBusy}};
`)(id=>el[id],parseNote,()=>cleared++,{AudioContext:AudioMock});
(async()=>{
  el.planNote.value='a3';el.planIntent.value='direct';
  assert.equal(h.readPracticePlan(),null);
  el.planEnabled.checked=true;
  const plan=h.readPracticePlan();
  assert.equal(plan.target_hz,220);assert.equal(plan.target_note,'A3');assert.equal(plan.declared_before_recording,true);
  el.planNote.value='B3';assert.equal(plan.target_hz,220);
  h.applyRecordedPracticePlan(plan);assert.equal(el.targetNote.value,'A3');assert.equal(el.targetIntent.value,'direct');assert.equal(cleared,1);
  assert.match(el.recordedPlanStatus.textContent,/A3/);
  h.applyRecordedPracticePlan(null);assert.match(el.recordedPlanStatus.textContent,/指定なし/);
  el.planNote.value='bad';assert.throws(()=>h.readPracticePlan());
  await h.playPracticeReference();assert.equal(instances.length,0);assert.equal(el.start.disabled,false);
  el.planNote.value='A3';
  h.setRunning(true);assert.equal(el.planPlay.disabled,true);await h.playPracticeReference();assert.equal(instances.length,0);
  h.setRunning(false);
  el.start.disabled=true;await h.playPracticeReference();assert.equal(instances.length,0);el.start.disabled=false;
  const pending=h.playPracticeReference();assert.equal(el.start.disabled,true);assert.equal(h.busy(),true);assert.equal(el.planPlay.disabled,true);
  await h.playPracticeReference();assert.equal(instances.length,1);
  await pending;
  assert.equal(el.start.disabled,false);assert.equal(el.planPlay.disabled,false);assert.equal(h.busy(),false);
  assert.equal(el.audio.paused,true);assert.equal(el.detailAudio.paused,true);
  const ac=instances[0];assert.equal(ac.state,'closed');assert.equal(ac.osc.type,'sine');
  assert.deepEqual(ac.calls.find(c=>c[0]==='freq'),['freq',220,1]);
  const begin=ac.calls.find(c=>c[0]==='start')[1],finish=ac.calls.find(c=>c[0]==='stop')[1];assert.ok(Math.abs(finish-begin-.8)<1e-8);
  assert.ok(ac.calls.filter(c=>c[0].startsWith('gain-')&&typeof c[1]==='number').every(c=>c[1]>=0&&c[1]<=.07));
  assert.ok(ac.calls.some(c=>c[0]==='gain-disconnect'));
  AudioMock.fail=true;await h.playPracticeReference();assert.equal(el.start.disabled,false);assert.equal(h.busy(),false);
  assert.match(el.planStatus.textContent,/再生できません/);assert.equal(instances.at(-1).state,'closed');
  await assert.rejects(()=>h.renderReferenceTone(0,AudioMock));
  const record=html.slice(html.indexOf('// BEGIN RECORDING START'),html.indexOf('// END RECORDING START'));
  assert.ok(record.indexOf('readPracticePlan()')<record.indexOf('getUserMedia'));
  assert.ok(record.indexOf("referenceToneBusy")<record.indexOf('getUserMedia'));
  assert.match(record,/nextMeta=\{.*practicePlan/);
  assert.match(record,/sessionMeta=nextMeta/);assert.ok(record.indexOf('nextCapture.start()')<record.indexOf('offlineResult=null'));assert.match(record,/applyRecordedPracticePlan\(practicePlan\)/);
  assert.match(html,/sessionMeta\.practicePlan\?\{practicePlan:\{\.\.\.sessionMeta\.practicePlan\}\}:\{\}/);
  for(const key of ['planEnabled','planNote','planIntent','planPlay','recordedPlanStatus'])assert.match(html,new RegExp('id="'+key+'"'));
  console.log('PASS practice plan snapshot, audio envelope, playback and microphone interlock, failure cleanup and export hooks');
})().catch(e=>{console.error(e);process.exitCode=1});
