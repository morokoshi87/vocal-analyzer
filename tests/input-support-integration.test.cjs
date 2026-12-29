'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {analyzePCM}=require('./reanalyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
function el(){return {children:[],style:{},textContent:'',value:'',disabled:false,replaceChildren(){this.children=[]},append(x){this.children.push(x)}}}
const e=Object.fromEntries(['inputSupportStatus','inputSensitivityCompare','inputSupportRuns','inputSupportRetryHigh','start','offlineRun','sens','motionLayer'].map(k=>[k,el()]));
let calls=0,confirmations=0,allow=false;e.offlineRun.onclick=()=>calls++;e.motionLayer.value='periodic';e.sens.value='0.005';
const start=html.indexOf('// BEGIN INPUT SUPPORT UI'),end=html.indexOf('// END INPUT SUPPORT UI');
const h=new Function('$','document','confirm',html.slice(start,end)+`
let offlineResult=null,running=false,referenceToneBusy=false,recordedBlob=null,last=null;
function seekAnalysisEvent(e,layer){last={e,layer}}
return {set(a){offlineResult=a;recordedBlob=a?{}:null;renderInputSupport()},seek(){return last},busy(v){running=v;refreshInputSupportControls()},tone(v){referenceToneBusy=v;refreshInputSupportControls()}};
`)(k=>e[k],{createElement:el},()=>{confirmations++;return allow});
h.set(null);assert.equal(e.inputSupportRetryHigh.disabled,true);assert.match(e.inputSupportStatus.textContent,/高密度/);
h.set({});assert.equal(e.inputSupportRetryHigh.disabled,true);assert.match(e.inputSupportStatus.textContent,/ありません/);
const sr=12000,pcm=Float32Array.from({length:sr*3},(_,i)=>.005*Math.sin(2*Math.PI*220*i/sr)),a=analyzePCM(pcm,sr),snapshot=JSON.stringify(a);
h.set(a);
assert.equal(e.inputSupportRetryHigh.disabled,false);assert.match(e.inputSupportStatus.textContent,/標準/);assert.match(e.inputSupportStatus.textContent,/音量条件未満/);
assert.match(e.inputSupportStatus.textContent,/高感度の音量条件なら通過/);
assert.ok(e.inputSupportRuns.children.length);
e.inputSupportRuns.children[0].onclick();assert.equal(h.seek().layer,'periodic');assert.ok(h.seek().e.start_s>=0);
h.busy(true);assert.equal(e.inputSupportRetryHigh.disabled,true);assert.equal(e.inputSupportRuns.children[0].disabled,true);e.inputSupportRetryHigh.onclick();assert.equal(calls,0);
h.busy(false);h.tone(true);assert.equal(e.inputSupportRetryHigh.disabled,true);h.tone(false);
assert.equal(JSON.stringify(a),snapshot);
h.set({...a,targetPractice:{}});e.inputSupportRetryHigh.onclick();assert.equal(calls,0);assert.equal(confirmations,1);assert.equal(e.sens.value,'0.005');
allow=true;e.inputSupportRetryHigh.onclick();assert.equal(calls,1);assert.equal(e.sens.value,'0.0025');
h.set({...analyzePCM(pcm,sr,.0025),sensitivityComparison:{previous_sensitivity:.005,current_sensitivity:.0025,current_only:285,current_only_previous_below_gate:285,previous_only:0,shared_detected:0}});assert.match(e.inputSensitivityCompare.textContent,/285/);assert.equal(e.inputSupportRetryHigh.disabled,true);assert.match(e.inputSupportStatus.textContent,/高（0.0025）/);
h.set(null);assert.equal(e.inputSensitivityCompare.textContent,'');assert.equal(e.inputSupportRuns.children.length,0);assert.equal(e.inputSupportRetryHigh.disabled,true);
assert.ok(html.includes('inputSupport=measureInputSupport(x,sr,frames,hop,gate,buf.duration)'));
assert.ok(html.includes("offlineResult={algorithm:'centered-yin-v8-octave-continuity',...(captureIssue?{captureIssue}:{}),inputSupport,"));
console.log('PASS input support UI: no analysis, original level, seeking, busy/confirmation guards, high sensitivity retry, reset, snapshot');
