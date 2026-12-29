'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {measureGlideGoals:goals,measureGlideObservation:observe,glideGoalPlan,core}=require('./glide-observation-core.cjs');
const {grid,summary,task,goalWindow}=require('./glide-goal-probe.cjs');
const {spec,analytic,synth}=require('./glide-observation-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const F=(f,c)=>f*2**(c/1200),near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<=e,JSON.stringify({a,b,e}));
for(const holdout of [false,true]){
 const r=summary(grid(null,holdout)),n=holdout?216:324;
 assert.deepEqual(r.correct_endpoints,{within_observed_band:n});
 assert.deepEqual(r.wrong_endpoints,{outside_observed_band:n});assert.equal(r.measured,holdout?72:108);
 assert.ok(r.duration_mae_ms<1);assert.ok(r.supported_correct_mae_cent<1e-7);
}
const s=spec('interior_up',220,300,.2,'cosine'),frames=analytic(s),w=goalWindow(s),g=task(s),snap=JSON.stringify(frames);
const r=goals(frames,w,g);assert.equal(r.from.status,'within_observed_band');assert.equal(r.to.status,'within_observed_band');
assert.equal(r.target_timing_status,'measured');near(r.endpoint_delta_cent,300);near(r.endpoint_delta_error_cent,0);
assert.equal(r.target_timing.anchor_kind,'declared_targets');assert.equal(r.target_origin,'retrospective');assert.equal(JSON.stringify(frames),snap);
assert.equal(observe(frames,w).anchor_kind,'observed_endpoints');
const wrong=goals(frames,w,{...g,to_hz:F(g.to_hz,100)});assert.equal(wrong.to.status,'outside_observed_band');
near(wrong.to.signed_median_cent,-100);near(wrong.endpoint_delta_error_cent,-100);
assert.equal(wrong.target_timing_status,'endpoints_not_independently_supported');assert.equal(wrong.target_timing,null);
const reverse=goals(frames,w,{...g,from_hz:g.to_hz,to_hz:g.from_hz});assert.equal(reverse.from.status,'outside_observed_band');assert.equal(reverse.to.status,'outside_observed_band');assert.equal(reverse.target_timing,null);
const justPass=frames.map(p=>p.t>1.04?{...p,f:F(g.to_hz,100)}:p);
assert.notEqual(goals(justPass,w,g).to.status,'within_observed_band');
const mixed=frames.map(p=>p.t>1.11?{...p,f:F(g.to_hz,70)}:p);
assert.equal(goals(mixed,w,g).to.status,'mixed_observed_band');
for(const disturb of [f=>f.filter(p=>Math.abs(p.t-.67)>1e-8),f=>f.map(p=>Math.abs(p.t-.67)<1e-8?{...p,f:null}:p)]){
 const z=goals(disturb(frames),w,g);assert.equal(z.from.status,'insufficient_boundary_support');assert.equal(z.from.signed_median_cent,null);assert.equal(z.to.status,'within_observed_band');assert.equal(z.target_timing,null);
}
const rec=frames.map(p=>Math.abs(p.t-.67)<1e-8?{...p,gapRecoveryHz:p.f}:p);
assert.equal(goals(rec,w,g).from.status,'recovered_boundary');assert.equal(goals(rec,w,g).from.signed_median_cent,null);
const missingStart=frames.filter(p=>p.t>.65),z=goals(missingStart,w,g);assert.equal(z.from.status,'insufficient_boundary_support');
const narrow=goals(frames,{...w,start_s:.76,end_s:.94},g);assert.equal(narrow.target_timing_status,'overlapping_endpoint_windows');assert.equal(narrow.endpoint_delta_cent,null);
const close=spec('interior_up',220,60,.2,'linear');
assert.equal(goals(analytic(close),goalWindow(close),{...task(close),tolerance_cent:50}).target_timing_status,'overlapping_goal_bands');
const gapMiddle=frames.map(p=>Math.abs(p.t-.88)<1e-8?{...p,f:null}:p),gap=goals(gapMiddle,w,g);
assert.equal(gap.from.status,'within_observed_band');assert.equal(gap.to.status,'within_observed_band');assert.equal(gap.target_timing_status,'missing_support');assert.equal(gap.target_timing.duration_10_90_s,null);
const lead=spec('leading',220,180,.2,'cosine'),fall=spec('trailing',220,180,.2,'cosine');
for(const q of [lead,fall]){
 const t=task(q),z=goals(analytic(q),goalWindow(q),t);
 assert.equal((z.to||z.from).status,'within_observed_band');assert.equal(z.target_timing_status,'two_targets_required');
 const plan={measurement:'declared-practice-plan-v1',declared_before_recording:true,tuning_a4_hz:440,target_hz:t.to_hz||t.from_hz,intent:q.kind==='leading'?'scoop':'fall'};
 assert.equal(glideGoalPlan({practicePlan:plan},t.from_hz,t.to_hz),'prospective_single_matched');
 assert.equal(glideGoalPlan({practicePlan:{...plan,intent:'steady'}},t.from_hz,t.to_hz),'retrospective');
}
const pair={measurement:'declared-interval-plan-v1',declared_before_recording:true,tuning_a4_hz:440,first_target_hz:g.from_hz,second_target_hz:g.to_hz,first_note:'A3',second_note:'C4'};
assert.equal(glideGoalPlan({intervalPracticePlan:pair},g.from_hz,g.to_hz),'prospective_interval_matched');
assert.equal(glideGoalPlan({intervalPracticePlan:{...pair,declared_before_recording:false}},g.from_hz,g.to_hz),'retrospective');
assert.equal(glideGoalPlan({intervalPracticePlan:pair},g.from_hz,null),'retrospective');
for(const bad of [{from_hz:-2},{to_hz:Infinity},{min_hold_s:0},{tolerance_cent:0},{hop_s:0},{from_hz:null,to_hz:null}])assert.throws(()=>goals(frames,w,{...g,...bad}));
for(const base of [110,220,440])for(const kind of ['leading','trailing','interior_up','interior_down']){
 const q=spec(kind,base,200,.2,'cosine'),p=synth(q),a=analyzePCM(p.x,p.sr),t=task(q),v=goals(a.frames,goalWindow(q),{...t,hop_s:a.hopSamples/a.sampleRate},a);
 for(const endpoint of [v.from,v.to].filter(Boolean)){assert.equal(endpoint.status,'within_observed_band');assert.ok(Math.abs(endpoint.signed_median_cent)<10)}
 if(kind.startsWith('interior'))assert.equal(v.target_timing_status,'measured');
}
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const ids=['glideCandidate','glideStart','glideEnd','glideUseView','glideAdjustWindow','glideAnalyze','glideSeek','glideResult','glideFromNote','glideToNote','glideGoalTolerance','glideGoalHold','glideSinglePlan','glideIntervalPlan','glideRangeWidthMin','glideRangeWidthMax','glideRangeTimeMin','glideRangeTimeMax','glideRangeHold','glideRangeTolerance','glideRangePlanEnabled','glideRangePlanStatus','glideRangeRecorded','glideRangeUsePlan','glideHistorySave','glideHistorySaveStatus','start','offlineRun','shareBundle'];
function el(){return {children:[],value:'',textContent:'',style:{},disabled:false,replaceChildren(){this.children=[];this.value=''},append(o){this.children.push(o)}}}
const e=Object.fromEntries(ids.map(k=>[k,el()]));e.glideGoalTolerance.value='25';e.glideGoalHold.value='.1';
const u=html.slice(html.indexOf('// BEGIN GLIDE OBSERVATION UI'),html.indexOf('// END GLIDE OBSERVATION UI'));
const parse=html.slice(html.indexOf('function parseNote('),html.indexOf('// END TARGET PRACTICE'));
const h=new Function('$','document','formatPitchCenter',core+parse+u+`
let offlineResult=null,sessionId="test-session",captureIssue="",running=false,referenceToneBusy=false,detailSpan=0,detailStart=0;function seekAnalysisEvent(){}
return {set(r){offlineResult=r;resetGlideUI()},get(){return offlineResult?.glideObservation},busy(v){running=v;refreshGlideControls()}}
`)(id=>e[id],{createElement:el},c=>c.toFixed(1)+'c');
h.set(null);assert.equal(e.glideHistorySave.disabled,true);assert.equal(e.glideFromNote.disabled,true);assert.equal(e.glideIntervalPlan.disabled,true);assert.equal(e.glideRangeWidthMin.disabled,false);assert.equal(e.glideRangeUsePlan.disabled,true);
const offline={frames,hopSamples:120,sampleRate:12000,duration:2.1,techniques:[],pitchCenters:{movements:[]},intervalPracticePlan:pair};
h.set(offline);assert.equal(e.glideIntervalPlan.disabled,false);assert.equal(e.glideSinglePlan.disabled,true);
e.glideIntervalPlan.onclick();assert.equal(e.glideFromNote.value,'A3');assert.equal(e.glideToNote.value,'C4');
e.glideStart.value=String(w.start_s);e.glideEnd.value=String(w.end_s);e.glideAnalyze.onclick();assert.equal(h.get().declared_goals.target_origin,'prospective_interval_matched');
assert.match(e.glideResult.textContent,/本人指定の目標音/);assert.match(e.glideResult.textContent,/目標2音を基準/);
const originalGlide=JSON.stringify(h.get());
offline.higherHarmonicAlternatives={events:[{start_s:w.start_s,end_s:w.end_s}]};
e.glideAnalyze.onclick();assert.match(e.glideResult.textContent,/高い倍音と別周期/);assert.equal(JSON.stringify(h.get()),originalGlide);
delete offline.higherHarmonicAlternatives;

e.shareBundle.disabled=false;e.glideGoalTolerance.value='50';e.glideGoalTolerance.oninput();assert.equal(h.get(),undefined);assert.equal(e.shareBundle.disabled,true);
e.glideToNote.value='X';e.glideAnalyze.onclick();assert.match(e.glideResult.textContent,/音名/);assert.equal(h.get(),undefined);
e.glideToNote.value='D4';e.glideAnalyze.onclick();assert.equal(h.get().declared_goals.target_origin,'retrospective');assert.equal(h.get().declared_goals.to.status,'outside_observed_band');
h.busy(true);assert.equal(e.glideGoalHold.disabled,true);assert.equal(e.glideIntervalPlan.disabled,true);h.busy(false);
h.set({...offline,intervalPracticePlan:null,practicePlan:{measurement:'declared-practice-plan-v1',target_note:'A3',target_hz:220,intent:'fall',declared_before_recording:true,tuning_a4_hz:440}});assert.equal(e.glideFromNote.value,'');assert.equal(e.glideToNote.value,'');e.glideSinglePlan.onclick();assert.equal(e.glideFromNote.value,'A3');assert.equal(e.glideToNote.value,'');
const rangeTarget={change_cent:{min:280,max:320},duration_ms:{min:30,max:500},edge_hold_s:.1,edge_tolerance_cent:25};
const rangeOffline={...offline,frames,periodicMotion:[],octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]},
glidePracticePlan:{measurement:'declared-glide-practice-plan-v1',target:rangeTarget,declared_before_recording:true}};
h.set(rangeOffline);assert.equal(e.glideRangeUsePlan.disabled,false);e.glideRangeUsePlan.onclick();
assert.equal(e.glideRangeWidthMin.value,'280');assert.equal(e.glideRangeHold.value,'.1');
e.glideStart.value=String(w.start_s);e.glideEnd.value=String(w.end_s);e.glideAnalyze.onclick();
assert.equal(h.get().practice_range.target_origin,'prospective_matched');assert.equal(e.glideHistorySave.disabled,false);assert.match(e.glideResult.textContent,/移動幅・時間の個人目標/);
e.glideRangeWidthMin.value='';e.glideRangeWidthMin.oninput();assert.equal(h.get(),undefined);assert.equal(e.glideHistorySave.disabled,true);e.glideAnalyze.onclick();assert.match(e.glideResult.textContent,/両方/);assert.ok(h.get());assert.equal(h.get().practice_range,undefined);
e.glideRangeWidthMin.value='250';e.glideRangeWidthMin.oninput();e.glideAnalyze.onclick();assert.equal(h.get().practice_range.target_origin,'retrospective_or_changed');
h.busy(true);assert.equal(e.glideHistorySave.disabled,true);assert.equal(e.glideRangeWidthMin.disabled,true);assert.equal(e.glideRangeUsePlan.disabled,true);h.busy(false);
h.set(null);assert.equal(e.glideSinglePlan.disabled,true);assert.equal(e.glideFromNote.value,'');
console.log('PASS glide goal: known 360 shapes, 12 PCM, wrong direction/note, incomplete or recovered endpoints, independent timing, plan provenance and UI');
