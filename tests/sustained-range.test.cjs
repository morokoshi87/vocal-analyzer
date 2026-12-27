'use strict';
const assert=require('node:assert/strict'),{measureSustainedRange:m}=require('./sustained-range-core.cjs'),{block}=require('./voice-reference-core.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const hz=(note,c=0)=>440*2**((note-69+c/100)/12);
const analysis=(frames,duration=frames.length*.01)=>({frames,duration,hopSamples:120,sampleRate:12000,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]}});
const steady=(n=200,note=57,c=0)=>Array.from({length:n},(_,i)=>({t:(i+.5)*.01,f:hz(note,c)}));
const measure=(a,opts={})=>m(a,{start_s:0,end_s:a.duration,tolerance_cent:50,min_hold_s:1,...opts});
const close=(x,y,tol=1e-7)=>assert.ok(Math.abs(x-y)<tol,[x,y]);
for(const n of [28,36,57,69,84,96])for(const c of [-24,0,24]){
 const a=analysis(steady(200,n,c)),s=JSON.stringify(a),r=measure(a,{tolerance_cent:25});
 assert.deepEqual(r.supported_notes,[n]);close(r.notes[0].longest.duration_s,2);close(r.eligible_s,2);assert.equal(r.notes[0].qualifying_count,1);assert.equal(JSON.stringify(a),s);
}
for(const c of [-49,49]){const r=measure(analysis(steady(200,69,c))).notes[0];assert.equal(r.note_midi,69);assert.equal(r.pitch_boundary_sensitive,true);assert.equal(r.inner_longest_s,0)}
const near=measure(analysis(steady(100,69,43))).notes[0];assert.equal(near.pitch_boundary_sensitive,false);assert.equal(near.time_boundary_sensitive,true);close(near.inner_longest_s,1);
const crossing=analysis(steady(200,69,43));crossing.frames[99].f=hz(69,46);crossing.frames[100].f=hz(69,46);const inner=measure(crossing).notes[0];assert.equal(inner.pitch_boundary_sensitive,true);close(inner.longest.duration_s,2);close(inner.inner_longest_s,.99);
for(const c of [-50,50]){let r=measure(analysis(steady(200,69,c)));assert.equal(r.notes.length,0);close(r.outside_band_s,2)}
assert.equal(measure(analysis(steady(200,69,30)),{tolerance_cent:25}).notes.length,0);
const mixed=analysis(Array.from({length:600},(_,i)=>({t:(i+.5)*.01,f:i<130?hz(57):i<200?null:i<350?hz(64):i<390?hz(84):i<450?null:hz(57)})));
let r=measure(mixed);
assert.deepEqual(r.supported_notes,[57,64]);assert.equal(r.lowest_supported_midi,57);assert.equal(r.highest_supported_midi,64);assert.equal(r.notes[0].qualifying_count,2);close(r.notes[0].longest.duration_s,1.5);assert.equal(r.notes.at(-1).status,'short_observation');close(r.notes.at(-1).longest.duration_s,.4);
r=measure(mixed,{start_s:.4,end_s:1.2,min_hold_s:.5});assert.deepEqual(r.supported_notes,[57]);close(r.notes[0].longest.duration_s,.8);
const a=analysis(steady(200));a.frames[99].f=null;assert.deepEqual(measure(a).supported_notes,[57]);close(measure(a).notes[0].longest.duration_s,1);a.frames[100].f=null;assert.deepEqual(measure(a).supported_notes,[]);
for(const prop of ['octaveAlternatives','higherHarmonicAlternatives']){
 const b=analysis(steady(200));b[prop]={events:[{direction:'lower',start_s:.98,end_s:1.03}]};r=measure(b);assert.deepEqual(r.supported_notes,[]);close(r.withheld_s,.05);close(r.notes[0].longest.duration_s,.98);close(r.voiced_s,r.eligible_s+r.withheld_s+r.outside_band_s);assert.equal(measure({...b,[prop]:null}).status,'alternative_evidence_unavailable');
}
const b=analysis(steady(200));b.frames[99].gapRecoveryHz=220;b.frames[100].gapRecoveryHz=220;r=measure(b);assert.deepEqual(r.supported_notes,[]);close(r.withheld_s,.02);
const only=analysis(steady(200));only.higherHarmonicAlternatives.events=[{start_s:0,end_s:2}];assert.equal(measure(only).notes[0].status,'withheld');
const missing=analysis(steady(200).filter((_,i)=>i!==99&&i!==100),2);r=measure(missing);assert.equal(r.supported_notes.length,0);close(r.uncovered_s,.02);
const silent=analysis(steady().map(p=>({...p,f:null})));r=measure(silent);assert.equal(r.status,'no_voiced_observation');close(r.unvoiced_s,2);
assert.throws(()=>measure(mixed,{end_s:7}));assert.throws(()=>measure(mixed,{tolerance_cent:100}));assert.throws(()=>measure(mixed,{min_hold_s:0}));
assert.throws(()=>measure({...mixed,frames:[{t:1,f:220},{t:1,f:220}]}));
assert.throws(()=>measure({...mixed,higherHarmonicAlternatives:{events:[{start_s:1,end_s:0}]}}));
// Independent regular-grid oracle by thresholding each band separately and
// finding contiguous indices; independent deterministic draws include gaps.
let state=20261228;const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2**32};
for(let k=0;k<100;k++){
 const frames=[];let n=57,c=0;for(let i=0;i<600;i++){if(i%70===0){n=[48,57,62,64,69][Math.floor(5*random())];c=[-49,-24,0,24,49][Math.floor(5*random())]}frames.push({t:(i+.5)*.01,f:random()<.008?null:hz(n,c),...(random()<.006?{gapRecoveryHz:hz(n,c)}:{})})}
 const alt=analysis(frames);alt.higherHarmonicAlternatives.events=[{start_s:1.2,end_s:1.35},{start_s:1.3,end_s:1.4},{start_s:4.15,end_s:4.25}];const tol=k%2?25:50,min=k%3?.5:1;
 const result=measure(alt,{tolerance_cent:tol,min_hold_s:min});
 for(const pitch of [48,57,62,64,69]){
   let longest=0,run=0,count=0,total=0;
   for(let i=0;i<frames.length;i++){const p=frames[i],yes=p.f!==null&&Math.abs(1200*Math.log2(p.f/hz(pitch)))<=tol+1e-7&&!p.gapRecoveryHz&&!(i>=120&&i<140)&&!(i>=415&&i<425);if(yes){run++;total++;longest=Math.max(longest,run)}else{if(run>=min*100)count++;run=0}}
   if(run>=min*100)count++;
   const row=result.notes.find(n=>n.note_midi===pitch);assert.equal(row?.qualifying_count||0,count);close(row?.longest?.duration_s||0,longest*.01);close(row?.eligible_s||0,total*.01);
   let longestInner=0,runInner=0;
   for(let i=0;i<frames.length;i++){const p=frames[i],yes=p.f!==null&&Math.abs(1200*Math.log2(p.f/hz(pitch)))<=tol-5+1e-7&&!p.gapRecoveryHz&&!(i>=120&&i<140)&&!(i>=415&&i<425);if(yes){runInner++;longestInner=Math.max(longestInner,runInner)}else runInner=0}
   close(row?.inner_longest_s||0,longestInner*.01);assert.equal(!!row?.pitch_boundary_sensitive,count>0&&longestInner<min*100);
 }
 close(result.voiced_s,result.eligible_s+result.withheld_s+result.outside_band_s);
}
for(const sr of [12000,44100])for(const note of [45,57,69,81]){
 const freq=hz(note),pcm=Float32Array.from({length:sr*3},(_,i)=>{const t=i/sr;return t>=.25&&t<2.75?.12*Math.sin(2*Math.PI*freq*t)+.045*Math.sin(4*Math.PI*freq*t):0});
 const a=analyzePCM(pcm,sr),before=JSON.stringify(a),r=measure(a);
 assert.deepEqual(r.supported_notes,[note]);assert.ok(r.notes[0].longest.duration_s>2.3&&r.notes[0].longest.duration_s<2.65,r.notes[0]);assert.equal(JSON.stringify(a),before);
}
// Natural vibrato isn't an error, but a wide one is not a strict-band hold.
const vib=analysis(steady(400).map(p=>({...p,f:hz(57,110*Math.sin(2*Math.PI*5*p.t))})));
assert.equal(measure(vib,{min_hold_s:.5}).supported_notes.length,0);
const slide=analysis(steady(400).map(p=>({...p,f:hz(57,100*p.t)})));
assert.equal(measure(slide,{min_hold_s:.5}).supported_notes.length>0,true); // actual dwell, explicitly not a note detector
console.log('PASS sustained range core: exact bands/midpoint, duration, holes, recovery, alternate periods, 100 independent oracle draws, 8 PCM, vibrato/glide context');
const ids=['start','offlineRun','rangeStart','rangeEnd','rangeTolerance','rangeMinimum','rangeWhole','rangeView','rangeRun','rangeStatus','rangeNotes','motionLayer'];
function elem(){return {value:'',disabled:false,textContent:'',style:{},children:[],append(b){this.children.push(b)},replaceChildren(){this.children=[]}}}
const el=Object.fromEntries(ids.map(id=>[id,elem()]));el.rangeTolerance.value='50';el.rangeMinimum.value='1';let seek=null;
const rig=new Function('$','document','name','seek','let offlineResult=null,running=false,referenceToneBusy=false,detailSpan=0,detailStart=0;'+block('SUSTAINED RANGE CORE')+block('SUSTAINED RANGE UI')+`
function seekAnalysisEvent(r){seek(r)}
return {set(a){offlineResult=a;resetSustainedRangeUI()}, busy(b){running=b;refreshSustainedRangeControls()}, view(a,b){detailStart=a;detailSpan=b}}`)(id=>el[id],{createElement:elem},n=>'note'+n,r=>seek=r);
rig.set(null);assert.equal(el.rangeRun.disabled,true);rig.set(mixed);assert.equal(el.rangeEnd.value,'6');assert.equal(el.rangeRun.disabled,false);el.rangeRun.onclick();assert.match(el.rangeStatus.textContent,/note57、note64/);assert.match(el.rangeNotes.children[1].textContent,/観測なし/);el.rangeNotes.children[0].onclick();assert.equal(seek.duration_s,1.5);
rig.busy(true);assert.equal(el.rangeRun.disabled,true);assert.equal(el.rangeNotes.children[0].disabled,true);const previous=seek;el.rangeNotes.children.at(-1).onclick();assert.equal(seek,previous);rig.busy(false);
rig.view(.4,.8);el.rangeView.onclick();assert.equal(el.rangeStart.value,'0.4');assert.equal(el.rangeNotes.children.length,0);el.rangeMinimum.value='0.5';el.rangeMinimum.oninput();el.rangeRun.onclick();assert.match(el.rangeStatus.textContent,/note57/);el.rangeWhole.onclick();assert.equal(el.rangeEnd.value,'6');el.rangeStart.value='';el.rangeRun.onclick();assert.match(el.rangeStatus.textContent,/計測できません/);rig.set(null);assert.equal(el.rangeNotes.children.length,0);assert.equal(el.rangeRun.disabled,true);
console.log('PASS sustained range UI: selected range, gaps, seeking, busy, reset, invalidation');
