'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {measureTargetPractice}=require('./target-practice-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function slice(tag){const a=html.indexOf('// BEGIN '+tag+'\n'),b=html.indexOf('// END '+tag);assert.ok(a>=0&&b>a);return html.slice(a,b);}
const core=slice('REPEAT SUMMARY')+slice('PRACTICE HISTORY');
const f=new Function(core+';return {newHistoryEntry,appendHistoryEntry,readHistory,writeHistory,historyGroups,historySummary,historyGroupKey,mergeHistory,historyDays,HISTORY_KEY}')();
const {newHistoryEntry:make,appendHistoryEntry:append,readHistory:read,writeHistory:write,historyGroups:groups,historySummary:summary,mergeHistory,historyDays,HISTORY_KEY:key}=f;
const storage={raw:null,fail:false,getItem(k){assert.equal(k,key);return this.raw},setItem(k,v){assert.equal(k,key);if(this.fail)throw Error('quota');this.raw=v}};
function offline(c,start=0,end=1,intent='steady',hz=220,extra={}){
  return {algorithm:'source-v7',sampleRate:12000,hopSamples:120,sensitivity:.005,
    targetPractice:measureTargetPractice(Array.from({length:301},(_,i)=>({t:i/100,f:c===null?null:hz*2**(c/1200)})),{target_hz:hz,start_s:start,end_s:end,intent}),...extra};
}
const entry=(c,id,condition='same',...args)=>make(offline(c,...args),id,condition,new Date('2026-01-01'));
const a=entry(30,'record1'),b=entry(-30,'record2'),n=entry(null,'record3');
const historical=entry(0,'old-v7','same',0,1,'steady',220,{algorithm:'centered-yin-v7-rapid-gap-evidence'}),current=entry(0,'new-v8','same',0,1,'steady',220,{algorithm:'centered-yin-v8-octave-continuity'});
assert.equal(groups([historical,current]).size,2);assert.throws(()=>summary([historical,current],'middle'));
const stored=mergeHistory([historical],{schema:'practice-history-v1',entries:[current]});
assert.deepEqual(stored.entries,[historical,current]);assert.equal(stored.added,1);assert.equal(stored.skipped,0);
const trials=[a,b,n];assert.equal(read(storage).length,0);write(storage,trials);assert.deepEqual(read(storage),trials);
let s=summary(read(storage),'middle');assert.equal(s.attempt_count,3);assert.equal(s.measured_count,2);
assert.ok(Math.abs(s.all_measured.mean_abs_center_error_cent-30)<1e-6);assert.ok(Math.abs(s.all_measured.sample_sd_cent-Math.sqrt(1800))<1e-6);
assert.throws(()=>append(trials,a),/重複/);
assert.throws(()=>append(trials,entry(0,'record1','different',.9,1.1)),/重複/);
assert.equal(append(trials,entry(0,'record1','same',1,2)).length,4);
const separate=[
  a,entry(0,'x','different'),entry(0,'y','same',0,1,'direct'),entry(0,'z','same',0,1,'steady',440),
  entry(0,'q','same',0,1,'steady',220,{sensitivity:.008}),
  entry(0,'r','same',0,1,'steady',220,{practicePlan:{declared_before_recording:true,target_hz:220,intent:'steady',tuning_a4_hz:440}})];
assert.equal(groups(separate).size,6);
assert.equal(groups([a,entry(0,'z','same',0,1,'steady',220,{practicePlan:{declared_before_recording:true,target_hz:440,intent:'steady',tuning_a4_hz:440}})]).size,1);
assert.throws(()=>make(offline(0),'record','  '),/条件/);
assert.throws(()=>make({},'record','same'),/比較/);
assert.throws(()=>append(Array(1000).fill(a),b),/上限/);
storage.fail=true;const before=storage.raw;assert.throws(()=>write(storage,[a]),/quota/);assert.equal(storage.raw,before);
storage.fail=false;storage.raw='broken';assert.throws(()=>read(storage));storage.raw=before;
assert.throws(()=>write(storage,[a,a]),/重複/);assert.equal(storage.raw,before);
assert.throws(()=>write(storage,[{...a,measurement:{...a.measurement,middle:{...a.measurement.middle,signed_median_cent:null}}}]),/統計値/);
assert.equal(storage.raw,before);
assert.ok(!JSON.stringify(trials).includes('"frames"'));assert.ok(!JSON.stringify(trials).includes('"trackSettings"'));
// Backup merge is atomic, canonical even if fields are reordered, and never overwrites.
const doc=entries=>({schema:'practice-history-v1',entries});
assert.deepEqual(mergeHistory([a],doc([a,b,n])).added,2);
assert.equal(mergeHistory([a],doc([Object.fromEntries(Object.entries(a).reverse())])).skipped,1);
assert.throws(()=>mergeHistory([a],doc([{...a,saved_at:'2026-01-02T00:00:00.000Z'}])),/異なる内容/);
assert.throws(()=>mergeHistory([a],doc([entry(0,'record1','same',.5,1.5)])),/重複/);
assert.throws(()=>mergeHistory([a],doc([{...b,audio:'unexpected'}])),/不明な項目/);
assert.throws(()=>mergeHistory([a],doc([{...b,measurement:{...b.measurement,middle:{...b.measurement.middle,coverage_pct:800}}}])),/区間計測/);
assert.throws(()=>mergeHistory([a],{schema:'wrong',entries:[b]}),/形式/);
assert.throws(()=>mergeHistory([a],doc([{...b,measurement:{...b.measurement,early_to_middle_cent:200}}])),/変化量/);
const dayOther=make(offline(-5),'record4','same',new Date('2026-01-02'));
const days=historyDays([dayOther,a,b,n],'middle',d=>d.slice(0,10));
assert.deepEqual(days.map(x=>[x.day,x.result.attempt_count,x.result.measured_count]),[['2026-01-01',3,2],['2026-01-02',1,1]]);
assert.equal(days[1].result.all_measured.sample_sd_cent,null);
// Run actual HTML UI functions in a DOM/storage harness. No microphone or network.
function element(){
 return {children:[],_value:'',textContent:'',disabled:false,replaceChildren(){this.children=[];this._value=''},append(e){this.children.push(e);if(this.children.length===1&&e.value)this._value=e.value},
 get value(){return this._value},set value(v){this._value=v}};
}
const ids=['historySave','historySaveStatus','historyCondition','historyStatus','historyGroup','historyPhase','historySummary','historyEntries','historyAttempt','historyRemove','historyExport','historyConditions','historyDaily','historyImportFile','historyImport','start','offlineRun'];
const el=Object.fromEntries(ids.map(id=>[id,element()]));el.historyPhase.value='middle';el.historyCondition.value='same';
const uiStore={...storage,raw:null};let exported,allowed=false;
const h=new Function('$','document','window','localStorage','confirm','download','txt','midi','name',
  'let offlineResult=null,sessionId="",running=false,captureIssue="";const PLAN_INTENTS={steady:"ロングトーン"};function octaveOverlap(){return []}'+core+slice('PRACTICE HISTORY UI')+`
return {set(r,id){offlineResult=r;sessionId=id;refreshHistorySave()},refreshHistory,saveHistory,deleteHistory};`)
(id=>el[id],{createElement:element},{addEventListener(){}},uiStore,()=>allowed,(data)=>{exported=data},s=>s,
  f=>69+12*Math.log2(f/440),()=> 'A3');
assert.equal(el.historySave.disabled,true);assert.match(el.historySummary.textContent,/履歴なし/);
h.set(offline(30),'r1');assert.equal(el.historySave.disabled,false);el.historySave.onclick();
assert.match(el.historySaveStatus.textContent,/保存しました/);assert.match(el.historySummary.textContent,/試行 1件/);assert.match(el.historyDaily.textContent,/1\/1件測定/);assert.equal(read(uiStore).length,1);
el.historySave.onclick();assert.match(el.historySaveStatus.textContent,/重複/);assert.equal(read(uiStore).length,1);
h.set(offline(-30),'r2');el.start.disabled=true;el.historySave.onclick();assert.equal(read(uiStore).length,1);
el.start.disabled=false;el.historySave.onclick();assert.match(el.historySummary.textContent,/試行 2件/);
h.set(offline(null),'r3');el.historySave.onclick();assert.match(el.historySummary.textContent,/データ不足 1件/);
h.set(null,'');assert.equal(el.historySave.disabled,true);assert.equal(read(uiStore).length,3);
el.historyExport.onclick();assert.equal(JSON.parse(exported).entries.length,3);
el.historyRemove.onclick();assert.equal(read(uiStore).length,3);
allowed=true;el.historyRemove.onclick();assert.equal(read(uiStore).length,2);
h.set(offline(0),'r4');uiStore.fail=true;el.historySave.onclick();assert.match(el.historySaveStatus.textContent,/保存できません/);assert.equal(read(uiStore).length,2);
uiStore.fail=false;uiStore.raw='invalid';h.refreshHistory();assert.match(el.historySummary.textContent,/読み込めません/);el.historySave.onclick();assert.equal(uiStore.raw,'invalid');
console.log('PASS practice history persistence, group/phase results, missing trials, duplicate/overlap, plan and estimator segregation, save/remove/export, disabled controls, storage failure');

(async()=>{
 uiStore.raw=null;h.refreshHistory();
 el.historyImportFile.files=[{size:100,text:async()=>JSON.stringify(doc([a,b]))}];el.historyImportFile.onchange();
 assert.equal(el.historyImport.disabled,false);await el.historyImport.onclick();
 assert.match(el.historyStatus.textContent,/2件を追加/);assert.equal(read(uiStore).length,2);
 el.historyImportFile.files=[{size:100,text:async()=>JSON.stringify(doc([a,b,n]))}];
 await el.historyImport.onclick();assert.match(el.historyStatus.textContent,/1件を追加、同一試行 2件/);assert.equal(read(uiStore).length,3);
 const before=uiStore.raw;el.historyImportFile.files=[{size:100,text:async()=>JSON.stringify(doc([{...a,saved_at:'2026-01-02T00:00:00.000Z'}]))}];
 await el.historyImport.onclick();assert.match(el.historyStatus.textContent,/復元できません/);assert.equal(uiStore.raw,before);
 el.historyImportFile.files=[{size:9*1024*1024,text:async()=>{throw Error('must not read oversized file')}}];await el.historyImport.onclick();assert.match(el.historyStatus.textContent,/8MB/);assert.equal(uiStore.raw,before);
 uiStore.fail=true;el.historyImportFile.files=[{size:100,text:async()=>JSON.stringify(doc([dayOther]))}];await el.historyImport.onclick();
 assert.match(el.historyStatus.textContent,/復元できません/);assert.equal(uiStore.raw,before);
 console.log('PASS backup restore, canonical duplicate merge, conflict/oversize/quota protection, daily grouping');
})().catch(e=>{console.error(e);process.exitCode=1});
