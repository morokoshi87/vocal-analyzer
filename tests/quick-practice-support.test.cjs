'use strict';
// Reproduce the whole-recording coverage hold independently of the user's
// unavailable recording. Known basic notes, not protected music or a grade.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);assert.ok(x>=0&&y>x);return html.slice(x,y)};
const {analyzePCM}=require('./reanalyze.cjs'),{measureTargetPractice}=require('./target-practice-probe.cjs');
const {suggest,reason,snapshot,canRetryHigh}=new Function([
 between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),
 between('// BEGIN CLIP TARGET SNAPSHOT','// END CLIP TARGET SNAPSHOT'),
 between('// BEGIN QUICK PRACTICE SUPPORT','// END QUICK PRACTICE SUPPORT'),
 'return {suggest:quickDetectedRange,reason:quickHeldReason,snapshot:clipTargetSnapshot,canRetryHigh:quickCanRetryHigh}'
].join('\n'))();
const sr=12000,pcm=(kind)=>Float32Array.from({length:4*sr},(_,i)=>{
 const t=i/sr,amp=kind==='quiet'?.001:kind==='noise'&&(t<.9||t>3.1)?.035: t>=.9&&t<3.1?.12:0;
 return kind==='noise'&&(t<.9||t>3.1)?amp*Math.sin(i*i*12.3921):amp*Math.sin(2*Math.PI*(kind==='octave'?440:220)*t);
});
function measure(a,r){a.targetPractice=measureTargetPractice(a.frames,{...r,target_hz:220,intent:'direct',hop_s:a.hopSamples/a.sampleRate});return snapshot(a,r)}
const whole={start_s:0,end_s:4,duration_s:4};
const a=analyzePCM(pcm('silence'),sr),before=measure(a,whole);
assert.ok(before.uncertain);assert.match(before.warning,/検出率80%未満/);
const p=suggest(a,before);assert.ok(p);assert.ok(p.start_s>0.7&&p.start_s<1.0);assert.ok(p.end_s>3.0&&p.end_s<3.3);
assert.match(reason(before,a,p),/音程を測れた区間だけ見る/);
const detected=a.frames.filter(f=>f.f>0);assert.ok(detected.every(f=>f.t>=p.start_s&&f.t<=p.end_s));
const after=measure(a,p);assert.ok(after.measured);assert.equal(after.uncertain,false);assert.ok(Math.abs(after.center_cent)<5);
const low=analyzePCM(pcm('quiet'),sr),lowSnap=measure(low,whole);
assert.equal(suggest(low,lowSnap),null);assert.match(reason(lowSnap,low,null),/小さい|無音/);
const oct=analyzePCM(pcm('octave'),sr),octSnap=measure(oct,whole);
assert.match(octSnap.warning,/目標との差が大きい/);assert.equal(suggest(oct,octSnap),null);assert.match(reason(octSnap,oct,null),/違う高さ/);
const noisy=analyzePCM(pcm('noise'),sr),noisySnap=measure(noisy,whole);assert.equal(suggest(noisy,noisySnap),null);
assert.equal(suggest({...a,inputSupport:null},before),null);
for(const w of ['急変補正あり','別周期候補あり','幅が広い・跳躍あり'])assert.equal(suggest(a,{...before,warning:'検出率80%未満、'+w}),null);
// No selection can ignore a detected pitch, even an outlier before the note.
const fake={...a,frames:a.frames.map((f,i)=>i===20?{...f,f:440}:f)};
const q=suggest(fake,before);if(q)assert.ok(q.start_s<=.2);
assert.equal(suggest(a,{...before,uncertain:false}),null);
const highEligible=analyzePCM(Float32Array.from({length:2*sr},(_,i)=>.0047*Math.sin(2*Math.PI*220*i/sr)),sr,.005),two={start_s:0,end_s:2,duration_s:2},hs=measure(highEligible,two);
assert.equal(hs.uncertain,true);assert.equal(canRetryHigh(highEligible,hs,null),true);
assert.equal(canRetryHigh(highEligible,hs,{start_s:.2,end_s:1.8}),false);
for(const warning of ['急変補正あり','目標との差が大きい','別周期候補あり'])assert.equal(canRetryHigh(highEligible,{...hs,warning},null),false);
assert.equal(canRetryHigh({...highEligible,inputSupport:{...highEligible.inputSupport,sensitivity:.0025}},hs,null),false);
assert.equal(canRetryHigh(low,lowSnap,null),false);
assert.match(reason(hs,highEligible,null),/小さい音も調べる/);
console.log('PASS quick practice support: silent margins reproduce old hold, explicit all-pitch interval, low level/noise octave/ambiguous holds, no F0/quality override');
