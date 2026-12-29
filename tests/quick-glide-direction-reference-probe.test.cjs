'use strict';
const assert=require('node:assert/strict'),{app}=require('./practice-feedback-material.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{analyzeOne,fresh}=require('./quick-glide-direction-reference-probe.cjs');
const hz=(f,c)=>f*2**(c/1200),plan=Object.freeze({first_note:'A3',second_note:'C4'});
function signal(rate,c1,c2,gap=false){
 let phase=0;return Float32Array.from({length:Math.round(rate*3.5)},(_,i)=>{
  const t=i/rate,u=Math.max(0,Math.min(1,(t-1.15)/.65)),f=hz(220,c1)*2**(u*Math.log2(hz(261.6255653005986,c2)/hz(220,c1)));
  phase+=2*Math.PI*f/rate;
  return t>=.25&&t<3.15&&!(gap&&t>1.35&&t<1.7)?.15*Math.sin(phase)+.035*Math.sin(2*phase):0;
 });
}
function state(rate,a,b,gap=false){
 const analysis=analyzePCM(signal(rate,a,b,gap),rate,.005),selection=app.glideSelect(analysis),snapshot=app.glideSnap(analysis,selection),ends=app.glideEnds(analysis,selection,plan);
 return {analysis,selection,snapshot,ends,context:{analysis,selection,plan,recordedPlan:plan}};
}
for(const rate of [12000,44100,48000]){
 for(const [a,b,index,direction] of [[-100,100,0,'高い'],[0,100,1,'低い'],[0,0,null,null]]){
  const s=state(rate,a,b);
  assert.equal(s.selection.reason,'selected');assert.equal(s.snapshot.status,'measured');assert.equal(s.snapshot.warning,'');
  const before=JSON.stringify(s),cue=app.glideCue(s.snapshot,s.ends,s.context);
  if(index===null){assert.equal(cue,null);assert.doesNotMatch(app.glideAction(s.snapshot,s.ends,s.context).text,/今回より/)}
  else{assert.equal(cue.index,index);assert.equal(cue.direction,direction);assert.equal(cue.pathSupported,true);
   const action=app.glideAction(s.snapshot,s.ends,s.context);assert.match(action.outcome,/移動時間を測れました/);assert.ok(action.text.includes(cue.note)&&action.text.includes(direction));}
  assert.equal(JSON.stringify(s),before);
  for(const context of [{...s.context,recordedPlan:{...plan}},{...s.context,captureIssue:'録音異常'},{...s.context,analysis:{...s.analysis,sensitivity:.0025}},{...s.context,selection:{...s.selection,reason:'gap'}}])assert.equal(app.glideCue(s.snapshot,s.ends,context),null);
 }
 // Independent fixed mathematical reference for the same actual edge windows.
 const a=-100,b=100,q=fresh(),f1=hz(220,a),f2=hz(261.6255653005986,b);
 analyzeOne(signal(rate,a,b),rate,t=>t<.25||t>=3.15?null:f1*2**(Math.max(0,Math.min(1,(t-1.15)/.65))*Math.log2(f2/f1)),57,60,q,[0]);
 assert.equal(q.supported.count,1);assert.equal(q.supported.wrongSign,0);assert.equal(q.supported.referenceWrongEdgeRelation,0);
 const missing=state(rate,-100,100,true);
 assert.equal(missing.selection.reason,'gap');assert.equal(app.glideCue(missing.snapshot,missing.ends,missing.context),null);
}
// Real numerical glide with periodic pitch variation. The path remains
// held by the current observer, though the fixed edges can be observed.
{
 const rate=12000,f1=hz(220,-150),f2=hz(261.6255653005986,100);
 const reference=t=>t>=.2&&t<3.3?f1*2**(Math.max(0,Math.min(1,(t-1.2)/.65))*Math.log2(f2/f1)+20*Math.sin(2*Math.PI*5*t)/1200):null;
 let phase=0;const x=Float32Array.from({length:Math.round(rate*3.7)},(_,i)=>{const f=reference(i/rate);if(f===null)return 0;phase+=2*Math.PI*f/rate;return .15*Math.sin(phase)+.04*Math.sin(2*phase)});
 const a=analyzePCM(x,rate,.005),selection=app.glideSelect(a),snapshot=app.glideSnap(a,selection),ends=app.glideEnds(a,selection,plan),cue=app.glideCue(snapshot,ends,{analysis:a,selection,plan,recordedPlan:plan});
 assert.match(snapshot.warning,/周期変動候補と重なる/);assert.equal(cue?.pathSupported,false);assert.equal(cue.note,'1音目');
 assert.match(app.glideAction(snapshot,ends,{analysis:a,selection,plan,recordedPlan:plan}).outcome,/時間は保留/);
 const q=fresh();analyzeOne(x,rate,reference,57,60,q,[0]);
 assert.equal(q.held.count,1);assert.equal(q.held.wrongSign,0);assert.equal(q.held.referenceWrongEdgeRelation,0);
}
const s=state(12000,-100,100),snap=s.snapshot,ends=s.ends;
// Pure boundary checks of the cue, not fabricated evidence of path measurement.
const pure=(first,second)=>ends.map((e,i)=>({...e,center_cent:i?second:first,width_cent:30}));
const context=s.context;
for(const [d,want] of [[-50,'高い'],[50,'低い'],[-49.999,null],[49.999,null]]){
 const cue=app.glideCue(snap,pure(d,0),context);assert.equal(cue?.direction??null,want,d);
}
const held={...snap,status:'ambiguous_crossings',warning:'境界を複数回通過、周期変動候補と重なる'};
for(const [d,want] of [[-100,'高い'],[100,'低い'],[-99.999,null],[99.999,null]]){
 const cue=app.glideCue(held,pure(d,0),context);
 assert.equal(cue?.direction??null,want,d);
 if(cue){assert.equal(cue.pathSupported,false);const action=app.glideAction(held,pure(d,0),context);
  assert.match(action.outcome,/時間は保留/);assert.match(action.text,/端の高さだけの参考として、次に試すなら/);}
}
for(const warning of ['別周期候補あり','急変補正を含む','折り返しが多い','大きな跳躍・速い変化','参考計測未取得','境界を複数回通過、別周期候補あり']){
 assert.equal(app.glideCue({...held,warning},pure(-100,100),context),null,warning);
}
for(const e of [
 [{...ends[0],width_cent:50.001},ends[1]],[{...ends[0],uncertain:true},ends[1]],
 [{...ends[0],warning:'別周期候補あり'},ends[1]],[{...ends[0],target_hz:233},ends[1]],
 [{...ends[0],duration_s:.4},ends[1]],[{...ends[0],estimator:'different'},ends[1]],
 [null,ends[1]],pure(300,-300),pure(130,-130)
])assert.equal(app.glideCue(snap,e,context),null);
assert.equal(app.glideCue({...snap,change_cent:-Math.abs(snap.change_cent)},ends,context),null);
assert.equal(app.glideCue({...snap,end_s:snap.end_s-.01},ends,context),null);
assert.equal(app.glideCue(held,pure(0,100),context)?.note,'2音目');
console.log('PASS glide endpoint cue: real PCM, independent known edges, target identity, supported and held paths, gap, reversed or narrow movement, capture/estimator/width/boundary guards');
