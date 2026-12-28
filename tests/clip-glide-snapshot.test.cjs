'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);assert.ok(x>=0&&y>x);return html.slice(x,y)};
const {clipGlideSnapshot:snapshot,clipGlidePairStatus:pair,measureGlideObservation:observe,measureGlidePracticeRange:practice,measureGlideGoals:goals}=new Function([
 between('// BEGIN GLIDE OBSERVATION\n','// END GLIDE OBSERVATION\n'),
 between('function historyEstimator(','function newHistoryEntry('),
 between('// BEGIN CLIP GLIDE SNAPSHOT','// END CLIP GLIDE SNAPSHOT'),
 'return {clipGlideSnapshot,clipGlidePairStatus,measureGlideObservation,measureGlidePracticeRange,measureGlideGoals};'
].join('\n'))();
const cfg={duration:2,algorithm:'centered-yin-v7-rapid-gap-evidence',sampleRate:12000,hopSamples:120,sensitivity:.005,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]},periodicMotion:[]};
const frames=(delta=300,left=.6,right=1.1)=>Array.from({length:201},(_,i)=>{
 const t=i/100,u=Math.max(0,Math.min(1,(t-left)/(right-left)));return {t,f:220*2**(delta*(1-Math.cos(Math.PI*u))/2400)}
});
const context={kind:'selected_window',anchor_kind:'observed_endpoints',start_s:.2,end_s:1.8};
const target={change_cent:{min:250,max:350},duration_ms:{min:200,max:500},edge_hold_s:.1,edge_tolerance_cent:25};
const note={from_hz:220,to_hz:220*2**(300/1200),tolerance_cent:25,min_hold_s:.1,hop_s:.01};
const take=a=>snapshot(a,{start_s:a.glideObservation.window.start_s,end_s:a.glideObservation.window.end_s,duration_s:a.glideObservation.window.end_s-a.glideObservation.window.start_s});
function make(points=frames(),c=context,over={},goal=null,noteGoal=null,prospective=false){
 const a={...cfg,...over};if(prospective)a.glidePracticePlan={measurement:'declared-glide-practice-plan-v1',declared_before_recording:true,target:goal};
 const d=observe(points,c,a.octaveAlternatives,a.periodicMotion);
 if(noteGoal)d.declared_goals=goals(points,c,noteGoal,a);
 if(goal)d.practice_range=practice(points,c,goal,a,d.declared_goals);
 a.glideObservation=d;return a
}
const a=make(),s=take(a);assert.ok(s&&Object.isFrozen(s));assert.equal(s.basis,'observed_endpoints');assert.equal(s.warning,'');
assert.ok(Math.abs(s.change_cent-300)<1e-7);assert.ok(s.duration_ms>290&&s.duration_ms<310);
assert.equal(pair(s,take(make(frames(300,.7,1.2)))),'same');
assert.equal(pair(s,take(make(frames(-300)))),'different');
assert.equal(pair(s,take(make(frames(),{...context,end_s:1.811}))),'different');
assert.equal(pair(s,take(make(frames(),{...context,end_s:1.81}))),'same');
assert.equal(pair(s,take(make(frames(),context,{sensitivity:.003}))),'different');
const centered=take(make(frames(),{...context,kind:'center_bridge',anchor_kind:'center_anchors',from_cent:-1200,to_cent:-900}));assert.equal(centered.basis,'center_anchors');assert.equal(pair(s,centered),'different');
const selected=take(make(frames(),context,{},target,note,true));
assert.equal(selected.basis,'observed_boundary_medians');assert.equal(selected.range_origin,'prospective_matched');assert.equal(selected.note_origin,'retrospective');assert.equal(selected.warning,'');
assert.equal(pair(s,selected),'different');
assert.equal(pair(selected,take(make(frames(),context,{},target,note,false))),'different');
assert.equal(pair(selected,take(make(frames(),context,{},target,{...note,tolerance_cent:50},true))),'different');
assert.equal(pair(selected,take(make(frames(),context,{},target,note,true))),'same');
const conflict=take(make(frames(),context,{}, {...target,change_cent:{min:100,max:200}},note));assert.match(conflict.warning,/目標が不一致/);
const boundary=take(make(frames(),context,{}, {...target,change_cent:{min:300,max:350}},note));assert.match(boundary.warning,/目標境界/);
const wrongNote=take(make(frames(),context,{},target,{...note,from_hz:250}));assert.match(wrongNote.warning,/端の目標音/);
const missing=frames().map(p=>p.t===.8?{...p,f:null}:p),recovered=frames().map(p=>p.t===.8?{...p,gapRecoveryHz:p.f}:p);for(const x of [take(make(missing)),take(make(recovered)),take(make(frames(),context,{octaveAlternatives:null})),take(make(frames(),context,{higherHarmonicAlternatives:{events:[{start_s:.7,end_s:.9}]}})),take(make(frames(),context,{periodicMotion:[{start_s:.7,end_s:.9}]}))])assert.equal(pair(s,x),'held');
assert.equal(take(make(missing)).duration_ms,null);
assert.equal(take(make(recovered,context,{},target,note)).duration_ms,null);
assert.equal(snapshot(a,{start_s:.21,end_s:1.8,duration_s:1.59}),null);assert.equal(snapshot(a,{start_s:.2,end_s:NaN,duration_s:1.6}),null);
assert.equal(pair(s,null),'missing');
const stale=make(frames(),context,{},target,note);stale.glideObservation.practice_range.window.end_s=1.7;assert.equal(take(stale),null);
const staleNote=make(frames(),context,{},target,note);staleNote.glideObservation.declared_goals.window.start_s=.3;assert.equal(take(staleNote),null);
a.glideObservation.change_cent=999;assert.ok(Math.abs(s.change_cent-300)<1e-7);assert.ok(Object.values(s).every(v=>v===null||typeof v!=='object'));
console.log('PASS glide A/B snapshot: exact interval, signed change/time, distinct bases/target provenance, mismatches, endpoint support, context holds, frozen scalars');
