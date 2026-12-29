'use strict';
const assert=require('node:assert/strict'),{measureGlidePracticeRange:measure,measureGlideGoals}=require('./glide-observation-core.cjs'),{meta,window}=require('./glide-practice-range-probe.cjs'),{spec,analytic,synth}=require('./glide-observation-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const {newGlideHistoryEntry:make,canonicalGlideHistoryEntry:canonical,appendGlideHistory:append,validateGlideHistory:validate,readGlideHistory:read,writeGlideHistory:write,mergeGlideHistory:merge,glideHistoryGroups:groups,glideRepeatSummary:summary,glideHistoryDays:days,GLIDE_HISTORY_KEY:key,GLIDE_HISTORY_SCHEMA:schema,block,core}=require('./glide-history-probe.cjs');
const target={change_cent:{min:180,max:220},duration_ms:{min:100,max:260},edge_hold_s:.1,edge_tolerance_cent:25};
const plan={measurement:'declared-glide-practice-plan-v1',declared_before_recording:true,target};
const date=(s='2026-01-01')=>new Date(s+'T12:00:00Z'),copy=x=>JSON.parse(JSON.stringify(x)),doc=entries=>({schema,entries});
function fixture(extent,opts={}){
 const s=spec(opts.kind==='down'?'interior_down':'interior_up',220,extent,opts.duration??.35,'cosine'),w=window(s);
 let frames=analytic(s);if(opts.gap)frames=frames.map(p=>Math.abs(p.t-s.start-.15)<.005?{...p,f:null}:p);
 const a={...meta,algorithm:'centered-yin-v7-rapid-gap-evidence',sensitivity:.005,duration:s.duration,frames,glidePracticePlan:opts.noPlan?null:plan,...opts.analysis};
 if(opts.pcm){const p=synth(s,null,.001,123);Object.assign(a,analyzePCM(p.x,p.sr));}
 const notes=opts.notes?measureGlideGoals(a.frames,{kind:'selected_window',...w},opts.notes,a):null;
 const r=measure(a.frames,w,opts.target??target,a,notes);
 a.glideObservation={kind:opts.source??'selected_window',window:w,practice_range:r,...(notes?{declared_goals:notes}:{})};return a;
}
const A=fixture(200),B=fixture(250),C=fixture(215),D=fixture(200,{gap:true}),E=fixture(200,{analysis:{higherHarmonicAlternatives:{events:[{start_s:.8,end_s:1}]}}});
const a=make(A,'s1','same',date()),b=make(B,'s2','same',date()),c=make(C,'s3','same',date('2026-01-02')),d=make(D,'s4','same',date('2026-01-02')),e=make(E,'s5','same',date('2026-01-02'));
assert.deepEqual(a,canonical(copy(a)));assert.equal(a.target_origin,'prospective_matched');assert.equal(a.change_comparison.status,'within_observed_range');assert.equal(b.change_comparison.status,'above_range');assert.equal(c.change_comparison.status,'boundary_deferred');assert.equal(d.status,'observation_deferred');assert.equal(e.status,'alternative_period_context');
assert.equal(d.change_cent,null);assert.equal(e.duration_ms,null);
const newV8=make({...A,algorithm:'centered-yin-v8-octave-continuity'},'new-v8','same',date());
assert.equal(groups([a,newV8]).size,2);assert.deepEqual(merge([a],{schema,entries:[newV8]}).entries,[a,newV8]);
const entries=[a,b,c,d,e],s=summary(entries);
assert.equal(s.attempt_count,5);assert.equal(s.measured_count,3);assert.equal(s.change_goal.comparable,2);assert.equal(s.change_goal.within,1);assert.equal(s.change_goal.within_pct,50);assert.equal(s.change_goal.boundary_deferred,1);assert.equal(s.change_goal.unobserved,2);
assert.equal(s.time_goal.comparable,3);assert.equal(s.time_goal.within,3);assert.ok(Math.abs(s.change.median-215)<1e-6);assert.ok(s.change.sd>0);
assert.equal(summary([d,e]).change_goal.within_pct,null);assert.equal(summary([d,e]).change.median,null);assert.equal(summary([c]).change_goal.within_pct,null);assert.equal(summary([a]).change.sd,null);
assert.equal(days(entries,x=>x.slice(0,10)).length,2);assert.equal(days(entries,x=>x.slice(0,10))[1].summary.change_goal.comparable,0);
const groupsSeparate=[make(fixture(200,{noPlan:true}),'s6','same',date()),make(fixture(200,{analysis:{sensitivity:.0025}}),'s7','same',date()),make(fixture(200,{source:'center_bridge'}),'s8','same',date()),make(A,'s9','different',date())];
const notes={from_hz:220,to_hz:220*2**(300/1200),tolerance_cent:50,min_hold_s:.1,hop_s:.01};
const noted=make(fixture(200,{notes}),'s10','same',date());assert.equal(noted.note_width_conflict,true);assert.ok(noted.notes);
assert.equal(groups([...entries,...groupsSeparate,noted]).size,6);assert.throws(()=>summary([a,noted]));
const negative=make(fixture(200,{kind:'down',target:{...target,change_cent:{min:-220,max:-180}}}),'down','same',date());
assert.ok(negative.change_cent<0);assert.equal(negative.change_comparison.status,'within_observed_range');
const onlyTime=make(fixture(200,{target:{...target,change_cent:null}}),'time','same',date());assert.equal(summary([onlyTime]).change_goal,null);assert.ok(summary([onlyTime]).time_goal);
const onlyWidth=make(fixture(200,{target:{...target,duration_ms:null}}),'width','same',date());assert.equal(summary([onlyWidth]).time_goal,null);
const bNote=copy(A);bNote.intervalPracticePlan={measurement:'declared-interval-plan-v1',declared_before_recording:true,tuning_a4_hz:440,first_target_hz:220,second_target_hz:notes.to_hz};
bNote.glideObservation.declared_goals=measureGlideGoals(bNote.frames,{kind:'selected_window',...bNote.glideObservation.window},notes,bNote);
bNote.glideObservation.practice_range=measure(bNote.frames,bNote.glideObservation.window,target,bNote,bNote.glideObservation.declared_goals);
assert.equal(make(bNote,'pair','same',date()).notes.target_origin,'prospective_interval_matched');

const bads=[{...a,frames:[]},{...a,change_cent:NaN},{...a,status:'bad'},{...a,change_comparison:{...a.change_comparison,status:'above_range'}},{...a,time_comparison:{...a.time_comparison,guard_max:a.duration_ms+2}},{...a,change_comparison:{...a.change_comparison,guard_min:a.change_cent}},{...a,estimator:'[]'},{...a,target:{...a.target,audio:'x'}},{...a,window:{start_s:1,end_s:0}},{...d,change_cent:42},{...a,note_width_conflict:true},{...a,observation_status:'missing_support'}];
for(const v of bads)assert.throws(()=>canonical(v));
const tampered=copy(A);tampered.glideObservation.practice_range.change_cent=999;assert.throws(()=>make(tampered,'tamper','same',date()));
assert.throws(()=>append(entries,a));const overlap=fixture(200);const same=make(overlap,'s1','different',date());assert.throws(()=>append(entries,same));
const overlapping=copy(A);const ww={start_s:A.glideObservation.window.start_s-.01,end_s:A.glideObservation.window.end_s+.01};
overlapping.glideObservation={kind:'selected_window',window:ww,practice_range:measure(overlapping.frames,ww,target,overlapping)};
assert.throws(()=>append(entries,make(overlapping,'s1','same',date())));
const shifted=copy(A),offset=2.1;shifted.duration+=offset;shifted.frames=shifted.frames.map(p=>({...p,t:p.t+offset}));
const shiftedWindow={start_s:A.glideObservation.window.start_s+offset,end_s:A.glideObservation.window.end_s+offset};
shifted.glideObservation={kind:'selected_window',window:shiftedWindow,practice_range:measure(shifted.frames,shiftedWindow,target,shifted)};
assert.equal(append(entries,make(shifted,'s1','same',date())).length,6);

assert.deepEqual(validate(doc(entries)),entries);assert.throws(()=>append(Array.from({length:1000},()=>a),b),/1000/);assert.throws(()=>validate({schema,entries:[...entries,a]}));
const merged=merge([a],doc([a,b]));assert.deepEqual(merged,{entries:[a,b],added:1,skipped:1});assert.throws(()=>merge([a],doc([{...a,saved_at:date('2026-01-03').toISOString()}])));
const store={map:new Map(),getItem(k){return this.map.get(k)??null},setItem(k,v){if(this.fail)throw Error('quota');this.map.set(k,v)}};
write(store,entries);assert.deepEqual(read(store),entries);const old=store.map.get(key);store.fail=true;assert.throws(()=>write(store,[a]));assert.equal(store.map.get(key),old);store.fail=false;
for(const other of ['vocal-analyzer-practice-history-v1','vocal-analyzer-interval-practice-history-v1','vocal-analyzer-periodic-practice-history-v1']){store.map.set(other,'untouched');write(store,[a]);assert.equal(store.map.get(other),'untouched')}
assert.ok(!old.includes('frames')&&!old.includes('median_cent')&&!old.includes('audio'));
let n=0;for(const extent of [180,200,220,240])for(const duration of [.15,.28,.4]){
 const p=fixture(extent,{pcm:true,duration});const row=make(p,'pcm'+n++,'same',date());assert.deepEqual(canonical(copy(row)),row);
}
function element(){return {children:[],textContent:'',value:'',style:{},disabled:false,files:[],replaceChildren(){this.children=[];this.value=''},append(o){this.children.push(o);if(!this.value)this.value=o.value}}}
const ids=['glideHistoryMessage','glideHistorySaveStatus','glideHistoryGroup','glideHistoryAttempts','glideHistoryConditions','glideHistorySummary','glideHistoryDaily','glideHistoryDelete','glideHistoryExport','glideHistorySave','glideHistoryCondition','glideHistoryFile','glideHistoryImport'];
const el=Object.fromEntries(ids.map(id=>[id,element()]));el.glideHistoryCondition.value='same';el.glideHistorySave.disabled=true;
let exported,confirmed=false;const uiStore={...store,map:new Map(),fail:false};
const rig=new Function('$','document','window','localStorage','confirm','download','txt',core+
 "let offlineResult=null,sessionId='',busy=false,captureIssue='';function glideBusy(){return busy}function formatGlideRangeTarget(t){return JSON.stringify(t)}function glideKindLabel(k){return k}"+
 block('GLIDE HISTORY UI')+
 "return {set(r,id){offlineResult=r;sessionId=id;$('glideHistorySave').disabled=!r?.glideObservation?.practice_range||!id||busy},busy(v){busy=v;$('glideHistorySave').disabled=v},refresh:refreshGlideHistory}"
 )(id=>el[id],{createElement:element},{addEventListener(){}},uiStore,()=>confirmed,x=>{exported=x},x=>x);
(async()=>{
 assert.equal(el.glideHistorySave.disabled,true);assert.equal(el.glideHistoryExport.disabled,true);
 rig.set(A,'u1');el.glideHistorySave.onclick();assert.equal(read(uiStore).length,1);assert.match(el.glideHistorySummary.textContent,/範囲内 1\/1件/);
 el.glideHistorySave.onclick();assert.match(el.glideHistoryMessage.textContent,/重複/);
 rig.busy(true);el.glideHistorySave.onclick();assert.equal(read(uiStore).length,1);rig.busy(false);
 rig.set(D,'u2');el.glideHistorySave.onclick();assert.equal(read(uiStore).length,2);assert.match(el.glideHistorySummary.textContent,/計測保留 1/);assert.match(el.glideHistorySummary.textContent,/範囲内 1\/1件/);
 el.glideHistoryExport.onclick();assert.equal(JSON.parse(exported).entries.length,2);
 el.glideHistoryDelete.onclick();assert.equal(read(uiStore).length,2);confirmed=true;el.glideHistoryDelete.onclick();assert.equal(read(uiStore).length,1);
 el.glideHistoryFile.files=[{size:exported.length,text:async()=>exported}];el.glideHistoryFile.onchange();await el.glideHistoryImport.onclick();
 assert.equal(read(uiStore).length,2);assert.match(el.glideHistoryMessage.textContent,/1件追加.*1件/);
 const before=uiStore.map.get(key);el.glideHistoryFile.files=[{size:9*1024*1024,text:async()=>exported}];await el.glideHistoryImport.onclick();assert.equal(uiStore.map.get(key),before);
 uiStore.fail=true;el.glideHistoryFile.files=[{size:100,text:async()=>JSON.stringify(doc([a]))}];await el.glideHistoryImport.onclick();assert.equal(uiStore.map.get(key),before);assert.match(el.glideHistoryMessage.textContent,/quota/);
 rig.set(null,'');assert.equal(el.glideHistorySave.disabled,true);
 console.log('PASS glide history: signed width/time, independent denominators, held attempts, notes and setup grouping, 12 PCM, strict backup/restore, conflict, privacy, UI');
})().catch(e=>{console.error(e);process.exitCode=1});
