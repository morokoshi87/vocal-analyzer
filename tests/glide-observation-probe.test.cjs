'use strict';
const assert=require('node:assert/strict');
const {measureGlideObservation:observe,glideContexts,manualGlideContext,core}=require('./glide-observation-core.cjs');
const {spec,analytic,synth,contextFixed,candidate,controls}=require('./glide-observation-probe.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const {detectCenters}=require('./pitch-center-probe.cjs'),{loadDetector}=require('./technique-benchmark.cjs');
const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const near=(a,b,eps)=>assert.ok(Math.abs(a-b)<=eps,JSON.stringify({a,b,eps}));
const detect=loadDetector();let known=0;
for(const kind of ['leading','trailing','interior_up','interior_down'])for(const shape of ['linear','cosine','early','late'])for(const d of [.08,.20,.45]){
 const s=spec(kind,275,180,d,shape),f=analytic(s),snapshot=JSON.stringify(f),c=contextFixed(s);
 const r=observe(f,c,null,[]);assert.equal(r.status,'measured');
 near(r.crossing_10_s,s.truth.crossing_10_s,.003);near(r.crossing_90_s,s.truth.crossing_90_s,.003);
 near(r.change_cent,s.truth.to_cent-s.truth.from_cent,1e-8);assert.ok(r.path_efficiency>.999);assert.equal(JSON.stringify(f),snapshot);
 assert.equal(r.lower_period_context,null);assert.equal(r.periodic_context,false);known++;
}
for(const r of controls()){
 if(r.kind==='overshoot'){assert.equal(r.result.status,'measured');assert.ok(r.result.beyond_to_cent>30)}
 else assert.notEqual(r.result.status,'measured',r.kind);
 if(r.kind==='gap')assert.equal(r.result.status,'missing_support');
 if(r.kind==='step'||r.kind==='octave_spike')assert.equal(r.result.status,'large_step_or_fast_change');
}
const s=spec('interior_up',220,180,.2,'cosine'),frames=analytic(s),a={frames,duration:2.1,techniques:detect(frames),pitchCenters:detectCenters(frames),octaveAlternatives:{events:[{direction:'lower',start_s:.8,end_s:1.1}]},periodicMotion:[]};
const c=candidate(a,s),r=observe(a.frames,c,a.octaveAlternatives,[]);assert.equal(r.status,'measured');assert.equal(r.lower_period_context,true);
assert.equal(glideContexts(a).length,1);assert.equal(glideContexts(a)[0].kind,'center_bridge');
const f=frames.map(p=>p.t===.9?{...p,gapRecoveryHz:p.f}:p);assert.equal(observe(f,c).recovered_frame_count,1);assert.equal(observe(f,c).status,'recovered_crossing');
assert.throws(()=>observe([{t:0,f:220},{t:0,f:220}],c),/times/);
for(const [a,b,d] of [[-1,1,2],[1,1,2],[0,3,2],[0,NaN,2]])assert.throws(()=>manualGlideContext(a,b,d));
for(const [base,kind,d] of [[110,'leading',.20],[330,'trailing',.45],[220,'interior_up',.08],[440,'interior_down',.20]]){
 const q=spec(kind,base,180,d,'cosine'),p=synth(q),analyzed=analyzePCM(p.x,p.sr),z=observe(analyzed.frames,contextFixed(q,'observed_endpoints'),analyzed.octaveAlternatives,analyzed.periodicMotion);
 assert.equal(z.status,'measured');near(z.duration_10_90_s,q.truth.crossing_90_s-q.truth.crossing_10_s,.025);near(z.change_cent,q.truth.to_cent-q.truth.from_cent,40);
}
const ids=['glideCandidate','glideStart','glideEnd','glideUseView','glideAdjustWindow','glideAnalyze','glideSeek','glideResult','glideFromNote','glideToNote','glideGoalTolerance','glideGoalHold','glideSinglePlan','glideIntervalPlan','glideRangeWidthMin','glideRangeWidthMax','glideRangeTimeMin','glideRangeTimeMax','glideRangeHold','glideRangeTolerance','glideRangePlanEnabled','glideRangePlanStatus','glideRangeRecorded','glideRangeUsePlan','start','offlineRun','shareBundle'];
function el(){return {children:[],value:'',textContent:'',style:{},disabled:false,replaceChildren(){this.children=[];this.value=''},append(o){this.children.push(o)}}}
const e=Object.fromEntries(ids.map(k=>[k,el()]));
const ui=html.slice(html.indexOf('// BEGIN GLIDE OBSERVATION UI'),html.indexOf('// END GLIDE OBSERVATION UI'));
const h=new Function('$','document','formatPitchCenter',core+ui+`
let offlineResult=null,running=false,referenceToneBusy=false,detailSpan=0,detailStart=0,seek=null;function seekAnalysisEvent(e,l){seek={e,l}}
return {set(r){offlineResult=r;resetGlideUI()},get(){return offlineResult?.glideObservation},busy(v){running=v;refreshGlideControls()},seek(){return seek},view(start,span){detailStart=start;detailSpan=span}}
`)(id=>e[id],{createElement:el},c=>c.toFixed(1)+'c');
h.set(null);assert.equal(e.glideAnalyze.disabled,true);assert.match(e.glideResult.textContent,/高密度/);
h.set(a);assert.equal(e.glideCandidate.children.length,2);assert.equal(e.glideAnalyze.disabled,false);assert.equal(e.glideSeek.disabled,true);
e.glideCandidate.value=glideContexts(a)[0].id;e.glideCandidate.onchange();assert.equal(e.glideStart.disabled,true);assert.equal(e.glideAdjustWindow.disabled,false);
const oldStart=e.glideStart.value,oldEnd=e.glideEnd.value;e.glideAdjustWindow.onclick();assert.equal(e.glideCandidate.value,'manual');assert.equal(e.glideStart.disabled,false);assert.equal(e.glideStart.value,oldStart);assert.equal(e.glideEnd.value,oldEnd);assert.equal(e.glideAdjustWindow.disabled,true);e.glideCandidate.value=glideContexts(a)[0].id;e.glideCandidate.onchange();
e.shareBundle.disabled=false;e.glideAnalyze.onclick();assert.equal(h.get().status,'measured');assert.equal(e.shareBundle.disabled,true);assert.match(e.glideResult.textContent,/10%→90%/);
assert.equal(e.glideSeek.disabled,false);e.glideSeek.onclick();assert.equal(h.seek().l,'centers');assert.equal(h.get().source_id,glideContexts(a)[0].id);
h.busy(true);assert.equal(e.glideAnalyze.disabled,true);assert.equal(e.glideSeek.disabled,true);h.busy(false);
e.shareBundle.disabled=false;e.glideCandidate.value='manual';e.glideCandidate.onchange();assert.equal(h.get(),undefined);assert.equal(e.shareBundle.disabled,true);assert.equal(e.glideStart.disabled,false);
h.view(.6,.5);e.glideUseView.onclick();assert.equal(Number(e.glideStart.value),.6);
e.glideStart.value='';e.glideStart.oninput();e.glideAnalyze.onclick();assert.match(e.glideResult.textContent,/開始秒/);assert.equal(h.get(),undefined);
e.glideStart.value='.65';e.glideEnd.value='1.2';e.glideStart.oninput();e.glideAnalyze.onclick();
assert.equal(h.get().status,'measured');assert.equal(h.get().source_id,'manual');
assert.deepEqual(JSON.parse(JSON.stringify(h.get())),h.get());
e.glideEnd.value='4';e.glideEnd.oninput();e.glideAnalyze.onclick();assert.match(e.glideResult.textContent,/録音内/);
h.set(null);assert.equal(e.glideSeek.disabled,true);assert.equal(h.get(),undefined);
assert.ok(html.includes('glideSnapshot!==offlineResult?.glideObservation'));
assert.ok(html.includes('offlineResult?.periodicCycleDetail||offlineResult?.glideObservation'));
console.log('PASS glide observation: '+known+' analytic shapes, independent PCM, explicit support and uncertainty, UI reset/seek/share');
require('./glide-independent-scale-windows.cjs').selfTest();
require('./glide-quick-window-transfer.cjs').selfTest();
