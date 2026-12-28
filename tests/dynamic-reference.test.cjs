'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{analyzePCM}=require('./reanalyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const block=(name)=>html.slice(html.indexOf('// BEGIN '+name),html.indexOf('// END '+name));
const {dynamicReferenceMeasure:measure,dynamicRange, dynamicQuantile}=new Function(block('DYNAMIC REFERENCE CORE')+';return {dynamicReferenceMeasure,dynamicRange,dynamicQuantile}')();
const range={start_s:0,end_s:4};
const known=(sr,fx=220)=>Float32Array.from({length:sr*4},(_,i)=>Math.sin(2*Math.PI*fx*i/sr)*10**((-32+16*(1-Math.abs(i/sr-2)/2))/20));
const frames=Array.from({length:400},(_,i)=>({t:i*.01,f:220})),base={duration:4,sampleRate:12000,hopSamples:120,frames,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]}};
for(const sr of [8000,12000,16000,44100,48000,96000,192000]){
 const pcm=known(sr),a=measure(pcm,sr,base,range,{autoGainControl:false}),b=measure(pcm.map(v=>v*.25),sr,base,range,{});
 assert.equal(a.status,'observed');assert.equal(a.agc,'reported_disabled');assert.equal(b.agc,'unknown');
 assert.equal(a.windows,198);assert.ok(Math.abs(a.relative.middle_minus_early_db-11.2)<.2);assert.ok(Math.abs(a.relative.late_minus_middle_db+11.2)<.2);
 for(const k of Object.keys(a.relative))assert.ok(Math.abs(a.relative[k]-b.relative[k])<1e-5,[sr,k,a.relative,b.relative]);
 assert.ok(a.phase_pitch.early.observed>=79);assert.equal(a.phase_pitch.middle.median_hz,220);assert.equal(a.pitch_median_delta_cent.middle_minus_early,0);assert.equal(a.bins_dbfs.length,10);
 const one=measure(pcm,sr,base,{start_s:1,end_s:2},{});assert.equal(one.status,'observed');assert.ok(one.relative.middle_minus_early_db>0);
 const agc=measure(pcm,sr,base,range,{autoGainControl:true});assert.equal(agc.status,'automatic_gain_enabled');assert.equal(agc.relative,null);
 const clipped=measure(pcm.map(v=>Math.max(-1,Math.min(1,v*100))),sr,base,range,{});assert.equal(clipped.status,'near_clip');assert.equal(clipped.relative,null);
 const silent=measure(new Float32Array(pcm.length),sr,base,range,{});assert.equal(silent.status,'low_numeric_support');assert.equal(silent.relative,null);assert.equal(silent.phase_level_dbfs.middle.median_dbfs,null);
 const constant=measure(new Float32Array(pcm.length).fill(.1),sr,base,range,{});assert.equal(constant.status,'low_numeric_support');assert.equal(constant.relative,null);
}
assert.equal(dynamicQuantile([1,2,10],.95),9.2);
assert.throws(()=>dynamicRange({start_s:0,end_s:.99},4));assert.throws(()=>dynamicRange({start_s:0,end_s:11},12));assert.throws(()=>dynamicRange({start_s:0,end_s:5},4));
const sr=16000,pcm=known(sr),analysis=analyzePCM(pcm,sr),snap=JSON.stringify(analysis);
const actual=measure(pcm,sr,analysis,range,{autoGainControl:false});assert.equal(actual.status,'observed');assert.ok(actual.phase_pitch.middle.median_hz>218&&actual.phase_pitch.middle.median_hz<222);assert.equal(JSON.stringify(analysis),snap);
for(const spec of [{...base,octaveAlternatives:null},{...base,higherHarmonicAlternatives:null}]){const a=measure(pcm,sr,spec,range,{});assert.equal(a.phase_pitch.middle.status,'alternative_evidence_unavailable');assert.ok(a.relative)}
const absent=measure(pcm,sr,{...base,frames:frames.map(p=>({...p,f:null}))},range,{});assert.equal(absent.phase_pitch.early.median_hz,null);assert.ok(absent.relative);assert.equal(absent.phase_pitch.early.coverage,0);assert.equal(absent.pitch_median_delta_cent,null);
const recovered=measure(pcm,sr,{...base,frames:frames.map(p=>({...p,gapRecoveryHz:220}))},range,{});assert.equal(recovered.phase_pitch.middle.median_hz,null);
for(const k of ['octaveAlternatives','higherHarmonicAlternatives']){const a=measure(pcm,sr,{...base,[k]:{events:[{direction:'lower',start_s:1.6,end_s:2.4}]}},range,{});assert.equal(a.phase_pitch.middle.median_hz,null);assert.equal(a.phase_pitch.early.median_hz,220)}
const drift=measure(pcm,sr,{...base,frames:frames.map(p=>({...p,f:p.t<1.4?220:p.t<2.6?220*2**(.5/12):220*2**(-.3/12)}))},range,{});assert.ok(Math.abs(drift.pitch_median_delta_cent.middle_minus_early-50)<1e-8);assert.ok(Math.abs(drift.pitch_median_delta_cent.late_minus_middle+80)<1e-8);assert.deepEqual(drift.relative,measure(pcm,sr,base,range,{}).relative);
let corrupt=pcm.slice();corrupt[22]=NaN;assert.throws(()=>measure(corrupt,sr,base,range,{}));assert.throws(()=>measure(pcm,sr,{...base,duration:2},range,{}));
console.log('PASS dynamic core: 7 native rates, gain/DC/near-clip/AGC, fixed phases, independent missing/ambiguous F0, real PCM and nonmutation');
const ids=['start','offlineRun','offlineSave','dynamicStart','dynamicEnd','dynamicView','dynamicWhole','dynamicSingle','dynamicRun','dynamicResult','dynamicBins'];
const node=()=>({textContent:'',value:'',disabled:false,checked:false,style:{},children:[],replaceChildren(){this.children=[]},append(t){this.children.push(t)}});
const el=Object.fromEntries(ids.map(id=>[id,node()]));
let decodes=0,closes=0,fail=false;
class AC{async decodeAudioData(){decodes++;if(fail)throw Error('test decode failure');return {sampleRate:sr,getChannelData:()=>pcm}}async close(){closes++}}
const rig=new Function('$','window','document','let running=false,referenceToneBusy=false,offlineResult=null,recordedBlob=null,sessionMeta={},detailSpan=0,detailStart=0;'+block('DYNAMIC REFERENCE CORE')+block('DYNAMIC REFERENCE UI')+`
function refreshPracticePlanControls(){refreshDynamicReferenceControls()}function setTargetPracticeControls(){}function setExport(){}
return {set(a){offlineResult=a;recordedBlob=a?{arrayBuffer:async()=>new ArrayBuffer(1)}:null;sessionMeta={trackSettings:{autoGainControl:false}};resetDynamicReferenceUI()},view(a,b){detailStart=a;detailSpan=b},busy(b){running=b;refreshDynamicReferenceControls()},run:runDynamicReference}
`)(id=>el[id],{AudioContext:AC},{createElement:node});
(async()=>{
 rig.set(null);assert.equal(el.dynamicRun.disabled,true);await rig.run();assert.equal(decodes,0);
 rig.set(analysis);assert.equal(el.dynamicRun.disabled,true);el.dynamicWhole.onclick();assert.equal(el.dynamicStart.value,'0');assert.ok(Number(el.dynamicEnd.value)>3.9);assert.equal(el.dynamicSingle.checked,false);
 el.dynamicSingle.checked=true;el.dynamicSingle.onchange();assert.equal(el.dynamicRun.disabled,false);
 await rig.run();assert.equal(decodes,1);assert.equal(closes,1);assert.match(el.dynamicResult.textContent,/中央 − 冒頭/);assert.equal(el.dynamicBins.children.length,10);assert.equal(JSON.stringify(analysis),snap);
 rig.view(.5,2);el.dynamicView.onclick();assert.equal(el.dynamicStart.value,'0.5');assert.equal(el.dynamicEnd.value,'2.5');assert.equal(el.dynamicRun.disabled,true);assert.equal(el.dynamicBins.children.length,0);
 el.dynamicSingle.checked=true;el.dynamicSingle.onchange();rig.busy(true);await rig.run();assert.equal(decodes,1);rig.busy(false);
 fail=true;await rig.run();assert.match(el.dynamicResult.textContent,/decode failure/);assert.equal(closes,2);assert.equal(el.dynamicRun.disabled,false);assert.equal(el.start.disabled,false);assert.equal(el.offlineSave.disabled,false);
 el.dynamicStart.value='1';el.dynamicStart.oninput();assert.equal(el.dynamicSingle.checked,false);assert.equal(el.dynamicRun.disabled,true);
 rig.set(null);assert.equal(el.dynamicEnd.value,'');assert.equal(el.dynamicBins.children.length,0);
 console.log('PASS dynamic UI: confirmation, whole/view ranges, native decode, explicit local result, reset, busy/error recovery');
})().catch(e=>{console.error(e);process.exitCode=1});
