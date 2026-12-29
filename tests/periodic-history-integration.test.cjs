'use strict';
const assert=require('node:assert/strict');
const {measurePeriodicPractice}=require('./periodic-practice-probe.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{synthFM}=require('./f0-dynamic-response-probe.cjs');
const {newPeriodicHistoryEntry:make,canonicalPeriodicHistoryEntry:canonical,appendPeriodicHistory:append,validatePeriodicHistory:validate,readPeriodicHistory:read,writePeriodicHistory:write,mergePeriodicHistory:merge,periodicHistoryGroups:groups,periodicRepeatSummary:summary,periodicHistoryDays:days,PERIODIC_HISTORY_KEY:key,PERIODIC_HISTORY_SCHEMA:schema,block,core}=require('./periodic-history-probe.cjs');
const {select,paired}=require('./periodic-history-compare.cjs');
assert.deepEqual(select([{start_s:.9,end_s:2},{start_s:.3,end_s:1.5},{start_s:1.5,end_s:2.5}]),[{start_s:.3,end_s:1.5},{start_s:1.5,end_s:2.5}]);
const target={rate_hz:{min:4,max:7},extent_cent:{min:90,max:180}},plan={measurement:'declared-periodic-plan-v1',declared_before_recording:true,target};
const cfg={algorithm:'centered-yin-v7-rapid-gap-evidence',sampleRate:12000,hopSamples:120,sensitivity:.005,duration:10};
const date=(s='2026-01-01')=>new Date(s+'T12:00:00Z'),copy=x=>JSON.parse(JSON.stringify(x));
const median=v=>v.length?[...v].sort((a,b)=>a-b)[Math.floor((v.length-1)/2)]/2+[...v].sort((a,b)=>a-b)[Math.floor(v.length/2)]/2:null;
function fixture(crest,trough,guide=5,t=target,opts={}){
 const start=opts.start??.2,end=start+2,window={start_s:start,end_s:end,guide_rate_hz:guide,guide_extent_cent:130};
 function basis(list,offset){
  let time=start+offset;
  const cycles=list.map(([r,w,recovery=0])=>{const a=time;time+=1/r;return {start_s:a,end_s:time,mid_s:(a+time)/2,rate_hz:r,extent_cent:w,recovered_frame_count:recovery}});
  return {count:cycles.length,support_fraction:cycles.reduce((s,c)=>s+c.end_s-c.start_s,0)/(end-start),cycles,
    rate_hz:{median:median(cycles.map(c=>c.rate_hz))},extent_cent:{median:median(cycles.map(c=>c.extent_cent))}};
 }
 const d={measurement:'local-extrema-cycle-v1',event_index:0,window,crest_to_crest:basis(crest,0),trough_to_trough:basis(trough,.03)};
 const a={...cfg,periodicCycleDetail:d,periodicPracticePlan:opts.noPlan?null:plan,octaveAlternatives:opts.unknown?null:{events:opts.lower?[{direction:'lower',start_s:start,end_s:start+.17}]:[]},...opts.analysis};
 d.practiceTarget=measurePeriodicPractice(d,t,a.periodicPracticePlan,a.octaveAlternatives);return a;
}
const A=fixture([[3,130,1],[5,250]],[[5,130]],5,target,{lower:true}),B=fixture(Array.from({length:6},()=>[6.2,130]),[[6.2,130],[6.2,130]],6.2),C=fixture([[5,90],[5,90],[5,90]],[[5,140]],5,target,{unknown:true}),D=fixture([],[]);
const a=make(A,'s1','same',date()),b=make(B,'s2','same',date()),c=make(C,'s3','same',date('2026-01-02')),d=make(D,'s4','same',date('2026-01-02'));
assert.deepEqual(canonical(copy(a)),a);assert.equal(a.target_origin,'prospective_matched');
assert.equal(a.crest_to_crest.width_comparison_cycles,2);assert.equal(a.crest_to_crest.recovered_cycle_count,1);assert.equal(a.crest_to_crest.lower_period_overlap_count,1);
assert.equal(b.crest_to_crest.width_deferred_fast_cycles,6);assert.equal(c.crest_to_crest.width_deferred_boundary_cycles,3);assert.equal(c.crest_to_crest.lower_period_overlap_count,null);
assert.equal(d.crest_to_crest.rate_median_hz,null);
const newV8=make({...A,algorithm:'centered-yin-v8-octave-continuity'},'new-v8','same',date());
assert.equal(groups([a,newV8]).size,2);assert.deepEqual(merge([a],{schema,entries:[newV8]}).entries,[a,newV8]);
const entries=[a,b,c,d],s=summary(entries,'crest_to_crest');
assert.equal(s.attempt_count,4);assert.equal(s.observed_attempt_count,3);assert.equal(s.rate.attempt_count,3);
assert.equal(s.rate.mean_within_pct,(50+100+100)/3);assert.equal(s.extent.mean_within_pct,50);assert.equal(s.extent.attempt_count,1);
assert.equal(s.joint.mean_within_pct,0);assert.equal(s.width_eligible_pct,100/3);assert.equal(s.width_fast_deferred_pct,100/3);assert.equal(s.width_boundary_deferred_pct,100/3);
assert.equal(s.lower_period_unknown_attempt_count,1);assert.equal(s.recovered_attempt_count,1);
const own=paired(entries,entries,'crest_to_crest');assert.equal(own.rate_within_pct.joint_trials,3);assert.equal(own.extent_within_pct.joint_trials,1);assert.equal(own.extent_within_pct.mae,0);
const trough=summary(entries,'trough_to_trough');
assert.equal(trough.extent.attempt_count,2);assert.equal(trough.joint.mean_within_pct,100);assert.equal(trough.rate.mean_within_pct,100);
assert.equal(summary([b,d],'crest_to_crest').extent.mean_within_pct,null);assert.equal(summary([d],'crest_to_crest').rate.mean_within_pct,null);
assert.equal(summary([d],'crest_to_crest').width_eligible_pct,null);assert.equal(summary([d],'crest_to_crest').extent_median.median,null);
assert.equal(days(entries,'crest_to_crest',x=>x.slice(0,10)).length,2);
assert.equal(days(entries,'crest_to_crest',x=>x.slice(0,10))[0].summary.extent.attempt_count,1);
const different=[make(fixture([[5,130]],[],5,target,{noPlan:true}),'ret','same',date()),make(fixture([[5,130]],[],5,target,{analysis:{sensitivity:.0025}}),'high','same',date()),make(fixture([[5,130]],[],5,{rate_hz:{min:4,max:6}}),'rate','same',date()),make(fixture([[5,130]],[],5,{extent_cent:{min:90,max:180}}),'width','same',date())];
assert.equal(groups([...entries,...different]).size,5);assert.throws(()=>summary([a,different[0]],'crest_to_crest'),/条件/);
assert.equal(summary([different[2]],'crest_to_crest').extent,null);assert.equal(summary([different[3]],'crest_to_crest').rate,null);
assert.throws(()=>append(entries,make(fixture([[5,130]],[],5,target,{start:1}),'s1','else',date())),/重複/);
assert.equal(append(entries,make(fixture([[5,130]],[],5,target,{start:3}),'s1','same',date())).length,5);
const doc=e=>({schema,entries:e});assert.deepEqual(validate(doc(entries)),entries);
for(const mutate of [
 x=>x.crest_to_crest.width_comparison_cycles++,
 x=>x.crest_to_crest.joint.both_within++,
 x=>{x.crest_to_crest.joint={both_within:1,rate_only:1,extent_only:0,neither_within:0}},
 x=>x.crest_to_crest.support_fraction=0,
 x=>x.trough_to_trough.lower_period_overlap_count=null,
 x=>x.target.rate_hz.extra='unexpected',
 x=>x.width_policy.max_rate_exclusive_hz=7.5,
 x=>x.range_measurement='periodic-practice-range-v1',
 x=>x.window.guide_rate_hz=6,
 x=>x.session_id='different',
 x=>x.crest_to_crest.rate_median_hz=Infinity,
 x=>x.crest_to_crest.cycles=[],
 x=>x.frames=[],
 x=>x.saved_at='invalid'
]){const x=copy(a);mutate(x);assert.throws(()=>validate(doc([x])))}
const stale=copy(A);stale.periodicPracticePlan=null;assert.throws(()=>make(stale,'stale','same',date()),/変わり/);
const conflict=copy(a);conflict.condition_key='conflict';assert.throws(()=>merge(entries,doc([conflict])),/異なり/);
assert.deepEqual(merge(entries,doc([a,b])),{entries,added:0,skipped:2});
assert.throws(()=>validate(doc([a,a])),/重複/);
const store={map:new Map(),getItem(k){return this.map.get(k)??null},setItem(k,v){if(this.fail)throw Error('quota');this.map.set(k,v)}};
store.map.set('vocal-analyzer-practice-history-v1','existing single');store.map.set('vocal-analyzer-interval-practice-history-v1','existing interval');
write(store,entries);assert.deepEqual(read(store),entries);
const original=store.map.get(key);store.fail=true;assert.throws(()=>write(store,[a]),/quota/);assert.equal(store.map.get(key),original);store.fail=false;
assert.equal(store.map.get('vocal-analyzer-practice-history-v1'),'existing single');assert.equal(store.map.get('vocal-analyzer-interval-practice-history-v1'),'existing interval');
const corrupt={...store,map:new Map([[key,'{invalid']])};assert.throws(()=>read(corrupt));assert.equal(corrupt.map.get(key),'{invalid');
assert.ok(!original.includes('"cycles"')&&!original.includes('"frames"')&&!original.includes('"audio"'));
// Actual analyzed PCM and existing candidate geometry: privacy and count conservation.
for(const [i,[base,rate,extent]] of [[110,3.5,150],[220,5.2,120],[440,6.5,100],[700,8.0,70]].entries()){
 const pcm=synthFM({base,rate,extent,duration:4,sr:12000}),o=analyzePCM(pcm.x,pcm.sr);
 const ev=o.periodicMotion.filter(q=>q.start_s<=2&&q.end_s>=2).sort((a,b)=>(b.end_s-b.start_s)-(a.end_s-a.start_s))[0];assert.ok(ev);
 o.periodicCycleDetail={event_index:o.periodicMotion.indexOf(ev),...measureCycles(o.frames,ev)};
 o.periodicCycleDetail.practiceTarget=measurePeriodicPractice(o.periodicCycleDetail,target,null,o.octaveAlternatives);
 const saved=make(o,'pcm'+i,'same',date());assert.deepEqual(canonical(saved),saved);
 for(const basis of ['crest_to_crest','trough_to_trough']){const p=saved[basis];assert.equal(p.width_comparison_cycles+p.width_deferred_fast_cycles+p.width_deferred_boundary_cycles,p.observed_complete_cycles)}
}
function element(){return {children:[],value:'',textContent:'',disabled:false,replaceChildren(){this.children=[];this.value=''},append(o){this.children.push(o);if(this.children.length===1&&o.value)this.value=o.value}}}
const ids=['periodicHistoryGroup','periodicHistoryConditions','periodicHistoryAttempts','periodicHistorySummary','periodicHistoryDaily','periodicHistoryDelete','periodicHistoryExport','periodicHistoryStatus','periodicHistorySaveStatus','periodicHistoryCondition','periodicHistorySave','periodicHistoryFile','periodicHistoryImport','periodicHistoryBasis'];
const el=Object.fromEntries(ids.map(k=>[k,element()]));el.periodicHistoryCondition.value='same';el.periodicHistoryBasis.value='crest_to_crest';el.periodicHistorySave.disabled=true;
let exported,confirm=false;const uiStore={...store,map:new Map()};
const ui=new Function('$','document','window','localStorage','confirm','download','txt',
 'let offlineResult=null,sessionId="",busy=false,captureIssue="";function periodicCycleBusy(){return busy}function formatPeriodicTarget(t){return JSON.stringify(t)}'+core+block('PERIODIC HISTORY UI')+`
 return {set(r,id){offlineResult=r;sessionId=id;$('periodicHistorySave').disabled=busy||!r?.periodicCycleDetail?.practiceTarget||!id},busy(v){busy=v;$('periodicHistorySave').disabled=v},refresh:refreshPeriodicHistory}
 `)(id=>el[id],{createElement:element},{addEventListener(){}},uiStore,()=>confirm,x=>{exported=x},x=>x);
(async()=>{
 assert.equal(el.periodicHistorySave.disabled,true);assert.equal(el.periodicHistoryExport.disabled,true);
 ui.set(A,'u1');el.periodicHistorySave.onclick();assert.equal(read(uiStore).length,1);assert.match(el.periodicHistorySummary.textContent,/全幅 範囲内率 50.0%/);
 el.periodicHistorySave.onclick();assert.match(el.periodicHistoryStatus.textContent,/重複/);
 ui.busy(true);el.periodicHistorySave.onclick();assert.equal(read(uiStore).length,1);ui.busy(false);
 ui.set(B,'u2');el.periodicHistorySave.onclick();assert.equal(read(uiStore).length,2);assert.match(el.periodicHistorySummary.textContent,/幅比較可能割合 50.0%.*速度保留 50.0%/);
 assert.match(el.periodicHistorySummary.textContent,/全幅 範囲内率 50.0%（1\/2試行）/);
 el.periodicHistoryBasis.value='trough_to_trough';el.periodicHistoryBasis.onchange();assert.match(el.periodicHistorySummary.textContent,/全幅 範囲内率 100.0%/);
 el.periodicHistoryExport.onclick();assert.equal(JSON.parse(exported).entries.length,2);
 el.periodicHistoryDelete.onclick();assert.equal(read(uiStore).length,2);confirm=true;el.periodicHistoryDelete.onclick();assert.equal(read(uiStore).length,1);
 el.periodicHistoryFile.files=[{size:exported.length,text:async()=>exported}];el.periodicHistoryFile.onchange();await el.periodicHistoryImport.onclick();
 assert.equal(read(uiStore).length,2);assert.match(el.periodicHistoryStatus.textContent,/1件追加.*1件/);
 const before=uiStore.map.get(key);el.periodicHistoryFile.files=[{size:9*1024*1024,text:async()=>exported}];await el.periodicHistoryImport.onclick();
 assert.equal(uiStore.map.get(key),before);assert.match(el.periodicHistoryStatus.textContent,/8MB/);
 uiStore.fail=true;el.periodicHistoryFile.files=[{size:100,text:async()=>JSON.stringify(doc([a]))}];await el.periodicHistoryImport.onclick();
 assert.equal(uiStore.map.get(key),before);assert.match(el.periodicHistoryStatus.textContent,/quota/);
 ui.set(null,'');assert.equal(el.periodicHistorySave.disabled,true);
 console.log('PASS periodic history: separate bases, equal attempt weighting, withheld denominator, known PCM, strict validation, privacy, storage and UI');
})().catch(e=>{console.error(e);process.exitCode=1});
