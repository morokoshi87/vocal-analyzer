'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{analyzePCM}=require('./reanalyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const block=(name)=>{const a=html.indexOf('// BEGIN '+name),b=html.indexOf('// END '+name,a);assert.ok(a>=0&&b>a);return html.slice(a,b)};
const rangeCore=block('SUSTAINED RANGE CORE'),historyCore=block('RANGE PRACTICE HISTORY CORE'),historyUI=block('RANGE PRACTICE HISTORY UI');
const c=new Function(rangeCore+historyCore+';return {rangeHistoryPlan,rangeHistoryEntry,canonicalRangeHistoryEntry,rangeHistoryRead,rangeHistoryWrite,rangeHistoryAppend,rangeHistoryMerge,rangeHistoryGroups,rangeHistorySummary,rangeHistoryDays,RANGE_HISTORY_KEY,RANGE_HISTORY_SCHEMA}')();
const report={effort:'easy',effort_timing:'before_analysis',discomfort:'none',discomfort_timing:'after_analysis'};
const none={effort:null,effort_timing:null,discomfort:null,discomfort_timing:null};
const settings={tolerance_cent:50,min_hold_s:1},meta={practicePlan:{measurement:'declared-practice-plan-v1',declared_before_recording:true,target_note:'A3',target_hz:220,tuning_a4_hz:440,intent:'steady'}},now=new Date('2026-12-28T00:00:00.000Z');
const frames=Array.from({length:200},(_,i)=>({t:(i+.5)*.01,f:220}));
const base={...meta,algorithm:'centered-yin-v7-rapid-gap-evidence',sampleRate:12000,hopSamples:120,sensitivity:.005,duration:2,frames,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]}};
assert.deepEqual(c.rangeHistoryPlan(meta),{note_midi:57,intent:'steady'});assert.equal(c.rangeHistoryPlan({...meta,periodicPracticePlan:{}}),null);
assert.equal(c.rangeHistoryPlan({practicePlan:{...meta.practicePlan,target_hz:221}}),null);
const e=c.rangeHistoryEntry(base,meta,'session-a','あ・2秒',settings,report,now);assert.equal(e.observation.status,'supported');assert.ok(Math.abs(e.observation.longest_s-2)<1e-7);assert.equal(e.effort_timing,'before_analysis');assert.equal(e.discomfort_timing,'after_analysis');assert.equal(JSON.stringify(e).includes('frames'),false);
const newV8=c.rangeHistoryEntry({...base,algorithm:'centered-yin-v8-octave-continuity'},meta,'new-v8','あ・2秒',settings,report,now);
assert.equal(c.rangeHistoryGroups([e,newV8]).size,2);assert.deepEqual(c.rangeHistoryMerge([e],{schema:c.RANGE_HISTORY_SCHEMA,entries:[newV8]}).entries,[e,newV8]);
const short=c.rangeHistoryEntry({...base,frames:frames.map((p,i)=>({...p,f:i<50?220:null}))},meta,'session-b','あ・2秒',settings,none,now);assert.equal(short.observation.status,'short_observation');
const withhold=c.rangeHistoryEntry({...base,higherHarmonicAlternatives:{events:[{start_s:0,end_s:2}]}},meta,'session-c','あ・2秒',settings,none,now);assert.equal(withhold.observation.status,'withheld');
const unavailable=c.rangeHistoryEntry({...base,higherHarmonicAlternatives:null},meta,'session-d','あ・2秒',settings,report,now);assert.equal(unavailable.observation.status,'alternative_evidence_unavailable');assert.equal(unavailable.observation.longest_s,null);
const wrong=c.rangeHistoryEntry({...base,frames:frames.map(p=>({...p,f:440}))},meta,'session-e','あ・2秒',settings,none,now);assert.equal(wrong.observation.status,'no_target_observation');assert.equal(wrong.observation.longest_s,null);
const silent=c.rangeHistoryEntry({...base,frames:frames.map(p=>({...p,f:null}))},meta,'session-f','あ・2秒',settings,none,now);assert.equal(silent.observation.status,'no_voiced_observation');
const selfOnly=c.rangeHistoryEntry(null,meta,'session-g','あ・2秒',settings,{...none,discomfort:'stopped',discomfort_timing:'before_analysis'},now);assert.equal(selfOnly.estimator,null);assert.equal(selfOnly.observation,null);
assert.throws(()=>c.rangeHistoryEntry(null,meta,'x','a',settings,none,now));
assert.throws(()=>c.rangeHistoryEntry(base,{...meta,practicePlan:{...meta.practicePlan,target_hz:440}},'x','a',settings,none,now));
assert.throws(()=>c.canonicalRangeHistoryEntry({...e,audio:'private'}));assert.throws(()=>c.canonicalRangeHistoryEntry({...e,effort_timing:null}));assert.throws(()=>c.canonicalRangeHistoryEntry({...e,observation:{...e.observation,longest_s:99}}));assert.throws(()=>c.canonicalRangeHistoryEntry({...e,observation:{...e.observation,qualifying_count:99}}));
assert.throws(()=>c.canonicalRangeHistoryEntry({...e,estimator:'not json'}));assert.throws(()=>c.canonicalRangeHistoryEntry({...e,session_id:'different'}));
let saved=new Map([['other-history','original']]),fail=false;
const storage={getItem:k=>saved.get(k)??null,setItem(k,v){if(fail)throw Error('quota');saved.set(k,v)}};
const all=[e,short,withhold,unavailable,wrong,silent,selfOnly];c.rangeHistoryWrite(storage,all);assert.deepEqual(c.rangeHistoryRead(storage),all);assert.equal(saved.get('other-history'),'original');
assert.equal(c.rangeHistoryGroups(all).size,2);const group=[...c.rangeHistoryGroups(all).values()][0],summary=c.rangeHistorySummary(group);
assert.equal(summary.count,6);assert.equal(summary.measured_count,2);assert.ok(Math.abs(summary.longest_median_s-1.25)<1e-7);assert.equal(summary.status.withheld,1);assert.equal(summary.effort.unanswered,4);assert.equal(summary.effort['easy:before_analysis'],2);assert.equal(summary.discomfort['none:after_analysis'],2);assert.equal(c.rangeHistoryDays(group,()=> 'day').length,1);
assert.throws(()=>c.rangeHistoryAppend(all,e));const merged=c.rangeHistoryMerge([e],{schema:c.RANGE_HISTORY_SCHEMA,entries:all});assert.equal(merged.skipped,1);assert.equal(merged.added,6);
assert.throws(()=>c.rangeHistoryMerge([e],{schema:c.RANGE_HISTORY_SCHEMA,entries:[{...e,condition_key:'other'}]}));fail=true;assert.throws(()=>c.rangeHistoryWrite(storage,[]));fail=false;assert.deepEqual(c.rangeHistoryRead(storage),all);
if(typeof analyzePCM==='function'){
 const pcm=Float32Array.from({length:36000},(_,i)=>i>3000&&i<33000?.15*Math.sin(2*Math.PI*220*i/12000):0);
 const a={...analyzePCM(pcm,12000),...meta},snapshot=JSON.stringify(a),real=c.rangeHistoryEntry(a,meta,'pcm','test',settings,report,now);
 assert.equal(real.observation.status,'supported');assert.ok(real.observation.longest_s>2.2);assert.equal(JSON.stringify(a),snapshot);
}

// Deterministic independent practice histories exercise mixed observations and
// fractional recording lengths without deriving subjective values from F0.
let seed=12028;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32};
for(let caseId=0;caseId<120;caseId++){
 const duration=.06+random()*4.5,series=Array.from({length:Math.ceil(duration/.01)},(_,i)=>({t:i*.01,f:random()<.05?null:220*2**((caseId%3===0?0:Math.round((random()-.5)*120))/1200),...(random()<.01?{gapRecoveryHz:220}:{})}));
 const a={...base,frames:series,duration,higherHarmonicAlternatives:{events:duration>.4?[{start_s:.15,end_s:.28}]:[]}};
 const s={tolerance_cent:caseId%2?25:50,min_hold_s:[.5,1,2,3,5][caseId%5]};
 const v=c.rangeHistoryEntry(a,meta,'fuzz'+caseId,'fixed',s,caseId%3?none:report,now);assert.deepEqual(c.canonicalRangeHistoryEntry(JSON.parse(JSON.stringify(v))),v);
 if(v.observation.longest_s!==null)assert.ok(v.observation.longest_s<=v.observation.target_eligible_s+1e-7);
}
console.log('PASS 120 mixed-duration history round trips');

console.log('PASS range practice: plan, independent self report, measured/short/withheld/missing/unavailable, local-only strict history, grouping and merge');
function elem(){return {value:'',disabled:false,checked:false,textContent:'',style:{},children:[],files:[],replaceChildren(){this.children=[];this.value=''},append(x){this.children.push(x);if(this.children.length===1&&x.value)this.value=x.value}}}
const ids=[...html.matchAll(/id="(range(?:Practice|History)[^"]+)"/g)].map(m=>m[1]),el=Object.fromEntries(ids.map(id=>[id,elem()]));el.start=elem();el.offlineRun=elem();el.rangePracticeTolerance.value='50';el.rangePracticeMinimum.value='1';el.rangePracticeCondition.value='weekday';
saved=new Map([['other-history','original']]);let downloaded=null;
const rig=new Function('$','document','name','window','localStorage','download','txt','confirm',`
let offlineResult=null,recordedBlob=null,sessionId='',sessionMeta={},running=false,referenceToneBusy=false,captureIssue="";
`+rangeCore+historyCore+historyUI+`
return {set(id,meta,a,blob=true){sessionId=id;sessionMeta=meta;offlineResult=a;recordedBlob=blob?{}:null;refreshRangePracticeControls()},result(a){offlineResult=a;refreshRangePracticeControls()},busy(b){running=b;refreshRangePracticeControls()},report(){return {...rangePracticeReport}}}`)
(id=>el[id],{createElement:elem},n=>'note'+n,{addEventListener(){}},storage,(blob,name)=>{downloaded={blob,name}},x=>x,()=>true);
rig.set('',{},null,false);assert.equal(el.rangePracticeSingle.disabled,true);
const metaSnapshot=JSON.stringify(meta),baseSnapshot=JSON.stringify(base);rig.set('record1',meta,null);assert.equal(el.rangePracticeSingle.disabled,false);assert.equal(el.rangePracticeEffort.disabled,true);el.rangePracticeSingle.checked=true;el.rangePracticeSingle.onchange();assert.equal(el.rangePracticeEffort.disabled,false);assert.equal(el.rangePracticeSave.disabled,true);
el.rangePracticeEffort.value='easy';el.rangePracticeEffort.onchange();assert.equal(rig.report().effort_timing,'before_analysis');assert.equal(el.rangePracticeSelfSave.disabled,false);
rig.busy(true);assert.equal(el.rangePracticeEffort.disabled,true);rig.busy(false);
rig.result(base);el.rangePracticeDiscomfort.value='none';el.rangePracticeDiscomfort.onchange();assert.equal(rig.report().discomfort_timing,'after_analysis');assert.equal(el.rangePracticeSave.disabled,false);
el.rangePracticeSave.onclick();assert.match(el.rangePracticeSaveStatus.textContent,/保存しました/);let uiEntries=c.rangeHistoryRead(storage);assert.equal(uiEntries.length,1);assert.equal(uiEntries[0].effort_timing,'before_analysis');assert.equal(uiEntries[0].discomfort_timing,'after_analysis');assert.equal(saved.get('other-history'),'original');assert.equal(JSON.stringify(meta),metaSnapshot);assert.equal(JSON.stringify(base),baseSnapshot);
el.rangePracticeSave.onclick();assert.match(el.rangePracticeSaveStatus.textContent,/保存できません/);assert.equal(c.rangeHistoryRead(storage).length,1);
el.rangeHistoryExport.onclick();assert.equal(JSON.parse(downloaded.blob).entries.length,1);assert.ok(downloaded.name.endsWith('.json'));
rig.set('record2',meta,null);assert.equal(el.rangePracticeSingle.checked,false);assert.equal(rig.report().effort,null);el.rangePracticeSingle.checked=true;el.rangePracticeSingle.onchange();el.rangePracticeDiscomfort.value='stopped';el.rangePracticeDiscomfort.onchange();el.rangePracticeSelfSave.onclick();assert.equal(c.rangeHistoryRead(storage).length,2);
rig.set('record3',{...meta,glidePracticePlan:{}},null);assert.equal(el.rangePracticeSingle.disabled,true);assert.equal(el.rangePracticeSave.disabled,true);
el.rangeHistoryAttempts.value='record2';el.rangeHistoryDelete.onclick();assert.equal(c.rangeHistoryRead(storage).length,1);
console.log('PASS range practice UI: immediate report, after-result separation, busy/reset, duplicate, self-only, local backup and selected deletion');

(async()=>{const payload=JSON.parse(downloaded.blob);el.rangeHistoryFile.files=[{size:3,text:async()=>JSON.stringify(payload)}];el.rangeHistoryFile.onchange();await el.rangeHistoryImport.onclick();assert.match(el.rangeHistoryMessage.textContent,/重複 1件/);assert.equal(c.rangeHistoryRead(storage).length,1);el.rangeHistoryFile.files=[{size:3,text:async()=>JSON.stringify({...payload,schema:'wrong'})}];await el.rangeHistoryImport.onclick();assert.match(el.rangeHistoryMessage.textContent,/復元できません/);assert.equal(c.rangeHistoryRead(storage).length,1);console.log('PASS range history restore UI: duplicate and invalid rejection')})().catch(e=>{console.error(e);if(typeof process!=='undefined')process.exitCode=1;else throw e});
// Execute the actual full inline app script with a no-network DOM harness.
// This catches startup order and real control-refresh regressions missed by block-only mocks.
{
 const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)][0][1];
 const app=new Function("html","script","const ctx=new Proxy({}, {get(o,k){return o[k]??(()=>{})},set(o,k,v){o[k]=v;return true}});\nfunction el(id){return {id,value:\"\",disabled:false,checked:false,textContent:\"\",innerHTML:\"\",style:{},children:[],files:[],width:800,height:300,clientWidth:800,clientHeight:300,addEventListener(){},removeEventListener(){},getContext:()=>ctx,getBoundingClientRect:()=>({width:800,height:300,left:0,top:0}),replaceChildren(){this.children=[];this.value=\"\"},append(...e){this.children.push(...e)},appendChild(e){this.children.push(e)},setAttribute(){},removeAttribute(){},pause(){},load(){},scrollIntoView(){},classList:{toggle(){},add(){},remove(){}}}}\nconst els=new Map([...html.matchAll(/id=\"([^\"]+)\"/g)].map(m=>[m[1],el(m[1])]));for(const [id,val] of Object.entries({span:\"5\",sens:\"0.005\",detailZoom:\"0\",rangeTolerance:\"50\",rangeMinimum:\"1\",rangePracticeTolerance:\"50\",rangePracticeMinimum:\"1\",planNote:\"A3\",planIntent:\"direct\",markerType:\"フォール\",motionLayer:\"periodic\"}))els.get(id).value=val;\nconst doc={getElementById:id=>{if(!els.has(id))throw Error(\"unknown ID \"+id);return els.get(id)},createElement:tag=>el(tag),addEventListener(){},querySelectorAll(){return []},body:el(\"body\"),documentElement:el(\"html\")};\nconst storage=new Map(),localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};\nconst rig=new Function(\"document\",\"window\",\"location\",\"navigator\",\"localStorage\",\"isSecureContext\",\"devicePixelRatio\",\"performance\",\"requestAnimationFrame\",\"cancelAnimationFrame\",\"console\",\"TextEncoder\",script+`\nreturn {setSession(id,meta,analysis){sessionId=id;sessionMeta=meta;recordedBlob={};offlineResult=analysis;refreshPracticePlanControls()},state(){return {sessionId,report:{...rangePracticeReport},ready:rangePracticeUIReady()}},json(){return jsonText()}}`)(doc,{addEventListener(){},devicePixelRatio:1},{protocol:\"https:\",hash:\"\"},{mediaDevices:{}},localStorage,true,1,{now:()=>0},()=>0,()=>{},{warn(){},error(){},log(){}},class{encode(x){return Uint8Array.from([...x].map(c=>c.charCodeAt(0)))}});\nreturn {rig,els};")(html,script);
 assert.equal(app.rig.state().ready,false);assert.equal(app.els.get('rangePracticeSave').disabled,true);
 app.rig.setSession('complete-app-session',meta,null);assert.equal(app.rig.state().ready,true);assert.match(app.els.get('rangePracticeTarget').textContent,/A3/);
 app.els.get('rangePracticeSingle').checked=true;app.els.get('rangePracticeSingle').onchange();app.els.get('rangePracticeDiscomfort').value='noticed';app.els.get('rangePracticeDiscomfort').onchange();assert.equal(app.rig.state().report.discomfort,'noticed');assert.equal(app.rig.state().report.discomfort_timing,'before_analysis');
 assert.equal(Object.hasOwn(JSON.parse(app.rig.json()),'rangePracticeReport'),false);assert.equal(JSON.parse(app.rig.json()).settings.discomfort,undefined);
 app.rig.setSession('next-session',meta,base);assert.equal(app.rig.state().report.discomfort,null);assert.equal(app.els.get('rangePracticeSingle').checked,false);
 console.log('PASS full inline app startup, real refresh path, self-report privacy and session reset');
}

