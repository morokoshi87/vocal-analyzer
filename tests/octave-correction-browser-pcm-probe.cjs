'use strict';
// Run actual browser handler on supplied local decoded mono PCM, with mock
// DOM/AudioContext only. Browser decoding, capture and mobile timing remain
// separate. No private filenames, waveforms, individual results or series
// in output. Strict comparison with the released synchronous CLI pipeline.
const assert=require('node:assert/strict');
const {html,readResampled,filesFor}=require('./quick-live-probe-input.cjs');
const {loadFiles}=require('./proutskova-c4-probe.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i);return html.slice(i,j)};
const algorithms=between('function centeredCandidates','// BEGIN PITCH CENTERS UI');
const handler=between("$('offlineRun').onclick=async","$('offlineSave').onclick");
function make(source,rate,gate){
 const state={failScan:false,progress:0,closed:0},els=new Map();
 function el(id){
  if(els.has(id))return els.get(id);
  let value='';const e={disabled:false,value:id==='sens'?String(gate):'',src:'',
   set textContent(t){
    value=t;
    if(id==='offlineStatus'&&String(t).startsWith('音の高さの推定を確認中 ')){
     state.progress++;
     if(state.failScan){state.failScan=false;throw Error('test interruption during octave scan')}
    }
   },get textContent(){return value}};
  els.set(id,e);return e;
 }
 const blob={arrayBuffer:async()=>new ArrayBuffer(1)};
 class AC{
  async decodeAudioData(){return {sampleRate:rate,duration:source.length/rate,getChannelData(i){assert.equal(i,0);return source}}}
  async close(){state.closed++}
 }
 const ui=new Function('$','AudioContext','URL','blob',algorithms+handler+`
 let running=false,recordedBlob=blob,offlineResult=null,captureIssue="",sessionMeta={},detailUrl='';
 function name(n){return String(n)} function midi(f){return 69+12*Math.log2(f/440)}
 function resetTargetPracticeUI(){} function renderTechniques(){renderPitchSummary()}
 function drawOffline(){} function refreshPracticePlanControls(){} function setTargetPracticeControls(){} function setExport(){}
 return {get:()=>offlineResult,run:()=>$('offlineRun').onclick(),blob:()=>recordedBlob};
 `)(el,AC,{revokeObjectURL(){},createObjectURL(){return 'blob:local-test'}},blob);
 return {state,els,el,ui,blob};
}
async function compare(source,rate,gate,expected=analyzePCM(source,rate,gate),fail=true){
 const {state,el,ui,blob}=make(source,rate,gate);
 const run=ui.run();assert.equal(el('start').disabled,true);assert.equal(el('sens').disabled,true);assert.equal(el('offlineSave').disabled,true);
 await run;
 const actual=ui.get();assert.ok(actual,el('offlineStatus').textContent);
 const strip=a=>{const {timeReference,...rest}=a;return rest};
 assert.deepEqual(strip(actual),strip(expected));
 assert.equal(ui.blob(),blob);assert.equal(el('start').disabled,false);assert.equal(el('offlineSave').disabled,false);
 assert.equal(el('sens').disabled,false);assert.equal(state.closed,1);
 assert.ok(state.progress>=Math.floor(actual.frames.length/32)+1);
 if(expected.octaveCorrectionCount){
  assert.match(el('pitchSummary').textContent,/推定値を補正しました/);
  assert.match(el('offlineStatus').textContent,/高さの推定補正/);
 }else{assert.doesNotMatch(el('pitchSummary').textContent,/推定値を補正しました/);assert.doesNotMatch(el('offlineStatus').textContent,/高さの推定補正/)}
 if(fail){
  state.failScan=true;await ui.run();
  assert.strictEqual(ui.get(),actual);assert.equal(ui.blob(),blob);assert.equal(el('offlineSave').disabled,false);
  assert.equal(el('start').disabled,false);assert.equal(el('sens').disabled,false);assert.equal(state.closed,2);
  assert.match(el('offlineStatus').textContent,/既存の解析が残っています/);
 }
 return {frames:actual.frames.length,corrected:actual.octaveCorrectionCount,progress:state.progress};
}
async function run(c4,vs){
 // Find one actually corrected example from each already fixed device group,
 // plus one from the fixed independent vowel collection. No extra selection
 // of quality or target; this is branch coverage, not accuracy evidence.
 const groups=[...new Set(['nd','olympus','vocalset'])],files=loadFiles(c4);
 const list=filesFor(['--vocalset-only',vs]);
 const results=[];
 for(const group of groups){
  const fs=group==='vocalset'?list:files.filter(f=>f.device===group);
  let found=false;
  for(const f of fs){
   const rate=44100,source=readResampled(f.file,rate),gate=.005,expected=analyzePCM(source,rate,gate);
   if(!expected.octaveCorrectionCount)continue;
   const r=await compare(source,rate,gate,expected);
   results.push({group,...r});found=true;break;
  }
  assert.ok(found,'Expected a corrected example in fixed local group');
 }
 console.log(JSON.stringify({groups:results.length,frames:results.reduce((s,r)=>s+r.frames,0),corrected:results.reduce((s,r)=>s+r.corrected,0),progress:results.reduce((s,r)=>s+r.progress,0),all_equal:true,interruption_preserved:true}));
}
if(require.main===module){
 if(process.argv.length!==4)throw Error('Expected fixed C4 and fixed VocalSet dirs');
 run(process.argv[2],process.argv[3]).catch(e=>{console.error('Private handler diagnostic failed: '+e.name);process.exitCode=1});
}
module.exports={compare};
