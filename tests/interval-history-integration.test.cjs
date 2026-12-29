'use strict';
const assert=require('node:assert/strict');
const {measureIntervalPractice,parseNote}=require('./interval-practice-probe.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const {newIntervalHistoryEntry:make,appendIntervalHistory:append,readIntervalHistory:read,writeIntervalHistory:write,mergeIntervalHistory:merge,intervalHistoryGroups:groups,intervalRepeatSummary:summary,intervalHistoryDays:days,INTERVAL_HISTORY_KEY:key,INTERVAL_HISTORY_SCHEMA:schema,block,core}=require('./interval-history-probe.cjs');
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,JSON.stringify({a,b,tol}));
const task=(phase='whole',n1='A3',n2='C4',shift=0)=>({first:{target_hz:parseNote(n1),start_s:.2+shift,end_s:1+shift},second:{target_hz:parseNote(n2),start_s:1.7+shift,end_s:2.7+shift},duration_s:3+shift,hop_s:.01,phase});
const config={algorithm:'source-v7',sampleRate:12000,hopSamples:120,sensitivity:.005};
function offline(a,b,t=task(),extra={}){
 const frames=Array.from({length:Math.ceil(t.duration_s*100)},(_,i)=>{const x=i/100,first=x<t.first.end_s+.1&&x>=t.first.start_s-.1,second=x>=t.second.start_s-.1&&x<t.second.end_s+.1;return {t:x,f:first&&a!==null?t.first.target_hz*2**(a/1200):second&&b!==null?t.second.target_hz*2**(b/1200):null}});
 return {...config,targetIntervalPractice:measureIntervalPractice(frames,t,{events:[]},[]),...extra};
}
const makeEntry=(a,b,id,condition='same',t=task(),extra={},date='2026-01-01')=>make(offline(a,b,t,extra),id,condition,new Date(date));
const a=makeEntry(20,20,'a'),b=makeEntry(-30,30,'b'),c=makeEntry(-1200,-1200,'c'),d=makeEntry(10,null,'d');
const e=makeEntry(null,15,'e','same',task(),{},'2026-01-02'),f=makeEntry(null,null,'f');
const entries=[a,b,c,d,e,f],r=summary(entries);
assert.equal(r.attempt_count,6);assert.equal(r.paired_count,3);assert.equal(r.caution_count,1);
assert.equal(r.no_caution_paired.count,2);near(r.no_caution_paired.interval.mean_abs_center_error_cent,30);
assert.equal(r.first.count,4);assert.equal(r.second.count,4);
near(r.interval.signed_mean_cent,20);near(r.interval.mean_abs_center_error_cent,20);near(r.interval.sample_sd_cent,Math.sqrt(1200));
near(r.first.mean_abs_center_error_cent,315);near(r.second.mean_abs_center_error_cent,316.25);
assert.equal(summary([d]).interval.count,0);assert.equal(summary([d]).interval.sample_sd_cent,null);
assert.equal(summary([d]).interval.mean_abs_center_error_cent,null);
assert.equal(summary([c]).no_caution_paired.count,0);assert.equal(summary([c]).interval.mean_abs_center_error_cent,0);near(summary([c]).first.mean_abs_center_error_cent,1200);
assert.equal(days(entries,d=>d.slice(0,10)).length,2);
const oldV7=makeEntry(0,0,'old-v7','same',task(),{algorithm:'centered-yin-v7-rapid-gap-evidence'}),newV8=makeEntry(0,0,'new-v8','same',task(),{algorithm:'centered-yin-v8-octave-continuity'});
assert.equal(groups([oldV7,newV8]).size,2);assert.deepEqual(merge([oldV7],{schema,entries:[newV8]}).entries,[oldV7,newV8]);
assert.equal(groups([a,makeEntry(0,0,'1','different'),makeEntry(0,0,'2','same',task('middle')),makeEntry(0,0,'3','same',task('whole','C4','A3')),makeEntry(0,0,'4','same',task(),{sensitivity:.008})]).size,5);
const plan={measurement:'declared-interval-plan-v1',declared_before_recording:true,tuning_a4_hz:440,first_target_hz:220,second_target_hz:parseNote('C4')};
const pre=makeEntry(0,0,'pre','same',task(),{intervalPracticePlan:plan});assert.equal(pre.target_origin,'prospective_matched');assert.equal(groups([a,pre]).size,2);assert.equal(makeEntry(0,0,'edited','same',task(),{intervalPracticePlan:{...plan,second_target_hz:440}}).target_origin,'retrospective');
assert.throws(()=>summary([a,makeEntry(0,0,'x','different')]),/比較条件/);
assert.throws(()=>append([a],a),/重複/);
assert.throws(()=>append([a],makeEntry(0,0,'a','different',task('middle','A3','B3',1.25))),/重複/); // first overlaps prior second
assert.equal(append([a],makeEntry(0,0,'a','same',task('whole','A3','C4',3))).length,2);
assert.throws(()=>append(Array(1000).fill(a),b),/上限/);
assert.throws(()=>makeEntry(0,0,'a','  '));
assert.throws(()=>make({},'a','same'),/比較/);
const doc=entries=>({schema,entries});
assert.deepEqual(merge([a],doc(entries)).entries,entries);
assert.equal(merge([a],doc([Object.fromEntries(Object.entries(a).reverse())])).skipped,1);
assert.throws(()=>merge([a],doc([{...a,saved_at:'2026-01-02T00:00:00.000Z'}])),/異なります/);
for(const invalid of [{...b,audio:'raw'},{...b,first:{...b.first,frames:[]}},{...b,first:{...b.first,coverage_pct:110}},{...b,first:{...b.first,error_cent:NaN}},{...b,first:{...b.first,error_cent:null}},{...b,first:{...b.first,lower_period_reference_count:null}},{...b,phase:'early'},{...b,hop_s:.02},{...b,id:'wrong'},{...b,target_origin:'unknown'}])assert.throws(()=>merge([a],doc([invalid])));
assert.throws(()=>merge([a],{schema:'practice-history-v1',entries:[b]}),/形式/);
const unknown=make({...offline(0,0),targetIntervalPractice:measureIntervalPractice(Array.from({length:300},(_,i)=>({t:i/100,f:i<130?220:parseNote('C4')})),task())},'unknown','same');assert.equal(summary([unknown]).unknown_evidence_count,1);assert.equal(summary([unknown]).no_caution_paired.count,0);
const store={map:new Map([['vocal-analyzer-practice-history-v1','old untouched']]),fail:false,getItem(k){return this.map.get(k)??null},setItem(k,v){if(this.fail)throw Error('quota');this.map.set(k,v)}};
write(store,entries);assert.deepEqual(read(store),entries);assert.equal(store.map.get('vocal-analyzer-practice-history-v1'),'old untouched');
const before=store.map.get(key);store.fail=true;assert.throws(()=>write(store,[a]),/quota/);assert.equal(store.map.get(key),before);store.fail=false;
assert.throws(()=>write(store,[a,a]));assert.equal(store.map.get(key),before);
assert.ok(!before.includes('"frames"')&&!before.includes('"audio"')&&!before.includes('"center_hz"'));
function element(){return {children:[],value:'',textContent:'',disabled:false,replaceChildren(){this.children=[];this.value=''},append(o){this.children.push(o);if(this.children.length===1&&o.value)this.value=o.value}}}
const ids=['intervalHistoryGroup','intervalHistoryConditions','intervalHistoryAttempts','intervalHistorySummary','intervalHistoryDaily','intervalHistoryDelete','intervalHistoryExport','intervalHistoryStatus','intervalHistorySaveStatus','intervalHistoryCondition','intervalHistorySave','intervalHistoryFile','intervalHistoryImport'];
const el=Object.fromEntries(ids.map(id=>[id,element()]));el.intervalHistoryCondition.value='same';
let exported,confirmed=false;
const uiStore={...store,map:new Map()};
const ui=new Function('$','document','window','localStorage','confirm','download','txt','midi','name',
  'let offlineResult=null,sessionId="",busy=false,captureIssue="";function intervalBusy(){return busy}'+core+block('INTERVAL HISTORY UI')+`
return {set(r,id){offlineResult=r;sessionId=id;refreshIntervalHistorySave()},busy(v){busy=v;refreshIntervalHistorySave()},refreshIntervalHistory}`)
(id=>el[id],{createElement:element},{addEventListener(){}},uiStore,()=>confirmed,x=>{exported=x},s=>s,f=>69+12*Math.log2(f/440),m=>m.toFixed(0));
(async()=>{
 assert.equal(el.intervalHistorySave.disabled,true);assert.equal(el.intervalHistoryImport.disabled,true);
 ui.set(offline(20,20),'u1');el.intervalHistorySave.onclick();assert.equal(read(uiStore).length,1);
 assert.match(el.intervalHistorySummary.textContent,/間隔（1件測定）.*0.0 cent/);
 el.intervalHistorySave.onclick();assert.match(el.intervalHistoryStatus.textContent,/重複/);
 ui.busy(true);assert.equal(el.intervalHistorySave.disabled,true);el.intervalHistorySave.onclick();assert.equal(read(uiStore).length,1);ui.busy(false);
 ui.set(offline(-30,30),'u2');el.intervalHistorySave.onclick();
 assert.match(el.intervalHistorySummary.textContent,/両音測定 2件/);assert.match(el.intervalHistorySummary.textContent,/間隔（2件測定）.*30.0 cent/);
 el.intervalHistoryExport.onclick();const saved=JSON.parse(exported);assert.equal(saved.entries.length,2);
 el.intervalHistoryDelete.onclick();assert.equal(read(uiStore).length,2);
 confirmed=true;el.intervalHistoryDelete.onclick();assert.equal(read(uiStore).length,1);
 el.intervalHistoryFile.files=[{size:exported.length,text:async()=>exported}];el.intervalHistoryFile.onchange();await el.intervalHistoryImport.onclick();
 assert.equal(read(uiStore).length,2);assert.match(el.intervalHistoryStatus.textContent,/1件追加.*1件/);
 const original=uiStore.map.get(key);el.intervalHistoryFile.files=[{size:9*1024*1024,text:async()=>exported}];await el.intervalHistoryImport.onclick();
 assert.equal(uiStore.map.get(key),original);assert.match(el.intervalHistoryStatus.textContent,/8MB/);
 uiStore.fail=true;el.intervalHistoryFile.files=[{size:100,text:async()=>JSON.stringify(doc([a]))}];await el.intervalHistoryImport.onclick();assert.equal(uiStore.map.get(key),original);assert.match(el.intervalHistoryStatus.textContent,/quota/);
 ui.set(null,'');assert.equal(el.intervalHistorySave.disabled,true);
 // Known PCM drills through the actual analyzer, including common transposition and insufficient support.
 const pcmEntries=[];for(const [i,[p,q]] of [[20,20],[-30,30],[0,0],[-200,-200],[10,null]].entries()){
  let phase=0;const t=task(),sr=12000;
  const pcm=Float32Array.from({length:3*sr},(_,j)=>{const x=j/sr,first=x<1.2,hz=(first?t.first.target_hz:t.second.target_hz)*2**((first?p:q??0)/1200);phase+=2*Math.PI*hz/sr;return x>=1.2&&x<1.5||!first&&q===null?0:.2*Math.sin(phase)+.08*Math.sin(2*phase)});
  const analyzed=analyzePCM(pcm,sr);analyzed.targetIntervalPractice=measureIntervalPractice(analyzed.frames,t,analyzed.octaveAlternatives,analyzed.periodicMotion);
  pcmEntries.push(make(analyzed,'pcm'+i,'same',new Date('2026-01-02')));
 }
 const result=summary(pcmEntries);assert.equal(result.paired_count,4);near(result.interval.mean_abs_center_error_cent,15,3);near(result.first.mean_abs_center_error_cent,52,3);near(result.second.mean_abs_center_error_cent,62.5,3);
 console.log('PASS interval repeat history: equal-weight separate note and paired statistics, PCM, grouping, overlap, strict restore, storage and UI');
})().catch(e=>{console.error(e);process.exitCode=1});
