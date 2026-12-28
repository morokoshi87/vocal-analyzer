'use strict';
// Reproduce the whole-recording coverage hold independently of the user's
// unavailable recording. Known basic notes, not protected music or a grade.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);assert.ok(x>=0&&y>x);return html.slice(x,y)};
const {analyzePCM}=require('./reanalyze.cjs'),{measureTargetPractice}=require('./target-practice-probe.cjs'),{measureIntervalPractice}=require('./interval-practice-probe.cjs');
const {suggest,reason,snapshot,canRetryHigh,intervalRanges,intervalText,intervalSnap,intervalWindow}=new Function([
 between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),
 between('// BEGIN CLIP TARGET SNAPSHOT','// END CLIP TARGET SNAPSHOT'),
 between('// BEGIN QUICK PRACTICE SUPPORT','// END QUICK PRACTICE SUPPORT'),
 between('// BEGIN CLIP INTERVAL SNAPSHOT','// END CLIP INTERVAL SNAPSHOT'),
 between('// BEGIN PRACTICE NEXT FOCUS','// END PRACTICE NEXT FOCUS'),
 between('// BEGIN QUICK INTERVAL SUPPORT','// END QUICK INTERVAL SUPPORT'),
 'return {suggest:quickDetectedRange,reason:quickHeldReason,snapshot:clipTargetSnapshot,canRetryHigh:quickCanRetryHigh,intervalRanges:quickIntervalRanges,intervalText:quickIntervalResultText,intervalSnap:clipIntervalSnapshot,intervalWindow:clipIntervalWindow}'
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

// Two independently specified isolated pitches. No best-fit target or omitted
// detected pitch. Noise, ambiguous missing input, or extra groups must hold.
function pairPCM(kind){
 let phase=0;
 return Float32Array.from({length:4*sr},(_,i)=>{
  const t=i/sr,first=t>=.3&&t<1.4,second=t>=2&&t<3.3;
  const a=first?.12:second?(kind==='quietSecond'?.0047:.12):0;
  let amp=a,f=first?220:329.6275569;
  if(kind==='contiguous'&&t>=1.4&&t<2)amp=.12;
  if(kind==='extra'&&t>=3.65&&t<3.85)amp=.12;
  if(kind==='quietGap'&&t>=1.5&&t<1.9)amp=.0047;
  if(kind==='octave')f*=2;
  if(kind==='periodic'&&(first||second))f*=2**(50*Math.sin(2*Math.PI*4.8*t)/1200);
  phase+=2*Math.PI*f/sr;
  if(kind==='noise'&&t>=1.5&&t<1.9)return .035*Math.sin(i*i*12.3921);
  return amp*Math.sin(phase);
 });
}
const pairPlan={measurement:'declared-interval-plan-v1',first_note:'A3',second_note:'E4',first_target_hz:220,second_target_hz:329.6275569128699,tuning_a4_hz:440,declared_before_recording:true};
function pairMeasure(a){
 const sel=intervalRanges(a);
 if(!sel.ranges)return {sel,s:null};
 const [first,second]=sel.ranges;
 a.intervalPracticePlan=pairPlan;
 a.targetIntervalPractice=measureIntervalPractice(a.frames,{first:{...first,target_hz:pairPlan.first_target_hz},second:{...second,target_hz:pairPlan.second_target_hz},duration_s:a.duration,hop_s:a.hopSamples/a.sampleRate,phase:'whole'},a.octaveAlternatives,a.periodicMotion);
 const w=intervalWindow(a);return {sel,s:intervalSnap(a,{...w,duration_s:w.end_s-w.start_s})};
}
const normal=analyzePCM(pairPCM('normal'),sr),pair=pairMeasure(normal);
assert.equal(pair.sel.reason,'selected');assert.ok(pair.s.prospective);assert.equal(pair.s.warning,false);
assert.ok(normal.frames.filter(f=>f.f>0).every(f=>pair.sel.ranges.some(r=>f.t>=r.start_s&&f.t<=r.end_s)));
assert.ok(Math.abs(pair.s.interval_error_cent)<5);
const msg=intervalText(pair.s,pairPlan,'selected');
assert.match(msg,/録音時の目標音：A3 → E4/);assert.match(msg,/1音目：.*2音目：/s);assert.match(msg,/1回の結果だけでは上達は判断できません/);
for(const kind of ['contiguous','extra','noise','quietGap','quietSecond']){
 const a=analyzePCM(pairPCM(kind),sr),sel=intervalRanges(a);
 assert.equal(sel.ranges,null,kind+' should be held: '+JSON.stringify(sel));
 assert.match(intervalText(null,pairPlan,sel.reason),/録音を聞く/);
}
assert.equal(intervalRanges({...normal,inputSupport:null}).ranges,null);
assert.equal(intervalRanges({...normal,inputSupport:{...normal.inputSupport,missing_run_count:normal.inputSupport.missing_runs.length+1}}).ranges,null);
const octave=pairMeasure(analyzePCM(pairPCM('octave'),sr));
assert.ok(octave.sel.ranges&&octave.s.common_shift);assert.match(intervalText(octave.s,pairPlan,'selected'),/比較は保留/);
assert.doesNotMatch(intervalText(octave.s,pairPlan,'selected'),/2音の関係：/);
const period=pairMeasure(analyzePCM(pairPCM('periodic'),sr));
assert.ok(period.sel.ranges&&period.s.paired&&period.s.warning);
assert.match(intervalText(period.s,pairPlan,'selected'),/参考値.*保留/);
assert.doesNotMatch(intervalText(period.s,pairPlan,'selected'),/上達は判断/);
console.log('PASS quick interval support: all time-ordered pitches, two low-level-separated groups, no target-conditioned selection, noise/quiet/third group/continuous holds, independent cautions and simple result');
