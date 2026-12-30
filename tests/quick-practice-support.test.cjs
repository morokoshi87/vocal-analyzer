'use strict';
// Reproduce the whole-recording coverage hold independently of the user's
// unavailable recording. Known basic notes, not protected music or a grade.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);assert.ok(x>=0&&y>x);return html.slice(x,y)};
const {analyzePCM}=require('./reanalyze.cjs'),{measureTargetPractice}=require('./target-practice-probe.cjs'),{measureIntervalPractice}=require('./interval-practice-probe.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs');
const {suggest,reason,snapshot,canRetryHigh,intervalRanges,intervalText,intervalSnap,intervalWindow,periodicSelect,periodicOptions,periodicText,periodicScope,periodicSnap,glideSelect,glideSnap,glideText,glideScope,glideEndpoints,glideWindows,nextAction,intervalAction,intervalFarHold,pairRepeatRef,pairPreviousText,observationRepeatRef,observationPreviousText,periodicAction,glideAction,saveUnavailable:saveUnavailable,displayWarning}=new Function([
 between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),
 between('// BEGIN CLIP TARGET SNAPSHOT','// END CLIP TARGET SNAPSHOT'),
 between('// BEGIN QUICK PRACTICE SUPPORT','// END QUICK PRACTICE SUPPORT'),
 between('// BEGIN CLIP INTERVAL SNAPSHOT','// END CLIP INTERVAL SNAPSHOT'),
 between('// BEGIN PRACTICE NEXT FOCUS','// END PRACTICE NEXT FOCUS'),
 between('// BEGIN QUICK INTERVAL SUPPORT','// END QUICK INTERVAL SUPPORT'),
 between('// BEGIN PERIODIC PRACTICE','// END PERIODIC PRACTICE'),
 between('// BEGIN CLIP PERIODIC SNAPSHOT','// END CLIP PERIODIC SNAPSHOT'),
 between('// BEGIN QUICK PERIODIC SUPPORT','// END QUICK PERIODIC SUPPORT'),
 between('// BEGIN GLIDE OBSERVATION','// END GLIDE OBSERVATION'),
 between('// BEGIN TARGET PRACTICE','// END TARGET PRACTICE'),
 between('// BEGIN CLIP GLIDE SNAPSHOT','// END CLIP GLIDE SNAPSHOT'),
 between('// BEGIN QUICK GLIDE SUPPORT','// END QUICK GLIDE SUPPORT'),
 between('// BEGIN QUICK OBSERVATION HISTORY','// END QUICK OBSERVATION HISTORY'),between('// BEGIN QUICK OBSERVATION REPEAT','// END QUICK OBSERVATION REPEAT'),
 between('function quickObservedValue(','function refreshQuickPractice('),between('function quickSaveUnavailableText(','// Measurement owners notify'),
 'return {suggest:quickDetectedRange,reason:quickHeldReason,snapshot:clipTargetSnapshot,canRetryHigh:quickCanRetryHigh,intervalRanges:quickIntervalRanges,intervalText:quickIntervalResultText,intervalSnap:clipIntervalSnapshot,intervalWindow:clipIntervalWindow,periodicSelect:quickPeriodicSelection,periodicOptions:quickPeriodicOptions,periodicText:quickPeriodicResultText,periodicScope:quickPeriodicScope,periodicSnap:clipPeriodicSnapshot,glideSelect:quickGlideSelection,glideSnap:quickGlideSnapshot,glideText:quickGlideResultText,glideScope:quickGlideScope,glideEndpoints:quickGlideEndpoints,glideWindows:quickGlideEndpointWindows,nextAction:quickNextAction,intervalAction:quickIntervalAction,intervalFarHold:quickIntervalFarHold,pairRepeatRef:quickPairRepeatReference,pairPreviousText:quickPairPreviousText,observationRepeatRef:quickObservationRepeatReference,observationPreviousText:quickObservationPreviousText,periodicAction:quickPeriodicAction,glideAction:quickGlideAction,saveUnavailable:quickSaveUnavailableText,displayWarning:quickRepeatDisplayWarning}'
].join('\n'))();
// Exact equivalence to both existing policies, including competing
// unknown and different conditions; no change to wording or precedence.
const displayModes=['visible','hidden',null,undefined,'invalid'];
const validMode=x=>x==='visible'||x==='hidden';
for(const a of displayModes)for(const b of displayModes)for(const c of displayModes)for(const d of displayModes){
 const before={displayMode:a,simpleDisplayMode:c},after={displayMode:b,simpleDisplayMode:d};
 const unknown1=!validMode(a)||!validMode(b),unknown2=!validMode(c)||!validMode(d);
 const unknown='録音中の音程表示の条件が分からないため、直接比べないでください。';
 const different='録音中の音程表示の設定が異なるため、直接比べないでください。';
 assert.equal(displayWarning(before,after,true),unknown1?unknown:a!==b?different:unknown2?'かんたん画面の音程表示の条件が分からないため、直接比べないでください。':c!==d?'かんたん画面の音程表示の設定が異なるため、直接比べないでください。':'');
 assert.equal(displayWarning(before,after),unknown1||unknown2?unknown:a!==b||c!==d?different:'');
}
const sr=12000,pcm=(kind)=>Float32Array.from({length:4*sr},(_,i)=>{
 const t=i/sr,amp=kind==='quiet'?.001:kind==='noise'&&(t<.9||t>3.1)?.035: t>=.9&&t<3.1?.12:0;
 return kind==='noise'&&(t<.9||t>3.1)?amp*Math.sin(i*i*12.3921):amp*Math.sin(2*Math.PI*(kind==='octave'?440:220)*t);
});
function measure(a,r){a.targetPractice=measureTargetPractice(a.frames,{...r,target_hz:220,intent:'direct',hop_s:a.hopSamples/a.sampleRate});return snapshot(a,r)}
const whole={start_s:0,end_s:4,duration_s:4};
const a=analyzePCM(pcm('silence'),sr),before=measure(a,whole);
assert.ok(before.uncertain);assert.match(before.warning,/検出率80%未満/);
const p=suggest(a,before);assert.ok(p);assert.ok(p.start_s>0.7&&p.start_s<1.0);assert.ok(p.end_s>3.0&&p.end_s<3.3);
assert.match(reason(before,a),/測れたのは約/);
assert.equal(nextAction({snapshot:before,analysis:a,proposal:p,note:'A3'},'target:center').kind,'detected');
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
assert.match(nextAction({snapshot:hs,analysis:highEligible,proposal:null,note:'A3'},'target:center').text,/小さい音も調べる/);
assert.match(nextAction({snapshot:hs,analysis:highEligible,proposal:null,note:'A3'},'target:center').text,/再録音は不要/);
const repeat=nextAction({snapshot:{...after,prospective:true},analysis:a,proposal:null,note:'A3'},'target:center');
assert.equal(repeat.kind,'repeat');assert.match(repeat.outcome,/1回の結果だけでは安定/);
assert.match(repeat.text,/同じ音をもう一度/);
// The sign is tested with independently known basic tones, not a quality
// threshold or a different F0 estimator. No direction from held/post-hoc,
// high-sensitivity, width, near-center or capture-fault observations.
for(const cents of [-100,-49,0,49,100]){
 const q=analyzePCM(Float32Array.from({length:2*sr},(_,i)=>.12*Math.sin(2*Math.PI*220*2**(cents/1200)*i/sr)),sr,.005);
 const snap={...measure(q,two),prospective:true},state={snapshot:snap,analysis:q,proposal:null,note:'A3'};
 assert.equal(snap.uncertain,false);
 assert.ok(Math.abs(snap.center_cent-cents)<.5,JSON.stringify(snap));
 const res=nextAction(state,'target:center');
 assert.equal(res.kind,'repeat');assert.match(res.outcome,/1回の結果だけでは安定/);
 if(cents===-100)assert.match(res.text,/今回より高い音/);
 else if(cents===100)assert.match(res.text,/今回より低い音/);
 else assert.match(res.text,/同じ音をもう一度/);
 for(const changed of [{...state,snapshot:{...snap,prospective:false}},{...state,snapshot:{...snap,warning:'別周期候補あり',uncertain:true}},{...state,captureIssue:'録音途中終了'},{...state,analysis:{...q,sensitivity:.0025}}])
  assert.doesNotMatch(nextAction(changed,'target:center').text,/今回より(高い|低い)音/);
 assert.doesNotMatch(nextAction(state,'target:width').text,/今回より(高い|低い)音/);
}
for(const [cents,dir] of [[-50,'高い'],[50,'低い']]){
 const state={snapshot:{...after,prospective:true,center_cent:cents},analysis:{...a,sensitivity:.005},proposal:null,note:'A3'};
 assert.ok(nextAction(state,'target:center').text.includes('今回より'+dir+'音'));
}

const hold=nextAction({snapshot:lowSnap,analysis:low,proposal:null,note:'A3'},'target:center');
assert.equal(hold.kind,'listen');assert.match(hold.text,/何度も録り直す必要はありません/);
console.log('PASS quick practice support: silent margins reproduce old hold, explicit all-pitch interval, low level/noise octave/ambiguous holds, no F0/quality override');

// Two independently specified isolated pitches. No best-fit target or omitted
// detected pitch. Noise, ambiguous missing input, or extra groups must hold.
function pairPCM(kind,offsets=[0,0]){
 let phase=0;
 return Float32Array.from({length:4*sr},(_,i)=>{
  const t=i/sr,first=t>=.3&&t<1.4,second=t>=2&&t<3.3;
  const a=first?.12:second?(kind==='quietSecond'?.0047:.12):0;
  let amp=a,f=(first?220:329.6275569)*2**(offsets[first?0:1]/1200);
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
// The previous result contains only a scalar snapshot, only after an
// explicit supported repeat. The same values can be reviewed without
// implying improvement; unequal conditions never enable direct comparison.
{
 const q={mode:'interval',session:'previous',analysis:normal,snapshot:pair.s,selection:pair.sel,plan:pairPlan,displayMode:'visible',simpleDisplayMode:'visible',captureIssue:''};
 const ref=pairRepeatRef(q);
 assert.ok(ref);assert.ok(Object.isFrozen(ref));assert.equal(ref.snapshot,pair.s);
 assert.deepEqual(Object.keys(ref).sort(),['displayMode','first_note','second_note','session','simpleDisplayMode','snapshot'].sort());
 const next={...q,session:'new'};
 assert.match(pairPreviousText(ref,next),/前回の参考値（前の録音）.*1音目：.*2音目：.*2回の結果だけで上達は判断できません/s);
 assert.equal(pairPreviousText(ref,q),'');assert.equal(pairPreviousText(ref,{...next,mode:'glide'}),'');
 assert.equal(pairPreviousText(ref,{...next,plan:{...pairPlan,first_note:'G3'}}),'');
 assert.match(pairPreviousText(ref,{...next,simpleDisplayMode:'hidden'}),/音程表示の設定が異なる.*直接比べない/);
 assert.match(pairPreviousText(ref,{...next,displayMode:null}),/条件が分からない.*直接比べない/);
 const alternate={...normal,algorithm:'independent-other-estimator'};
 const changedPair=pairMeasure(alternate);
 assert.match(pairPreviousText(ref,{...next,analysis:alternate,snapshot:changedPair.s,selection:changedPair.sel}),/測定設定が異なる.*直接比べない/);
 const longer={...pair.s,first:{...pair.s.first,end_s:pair.s.first.end_s+.03,duration_s:pair.s.first.duration_s+.03},gap_s:pair.s.gap_s-.03};
 assert.match(pairPreviousText(ref,{...next,snapshot:longer,selection:{reason:'selected',ranges:[{...pair.sel.ranges[0],end_s:longer.first.end_s},pair.sel.ranges[1]]}}),/音を測った時間や音の間の長さ.*直接比べない/);
 const held={...next,snapshot:{...pair.s,warning:true}};
 assert.match(pairPreviousText(ref,held),/前回との比較は保留/);assert.doesNotMatch(pairPreviousText(ref,held),/半音|前回の参考値/);
 for(const bad of [{mode:'glide'},{captureIssue:'録音異常'},{heldRecord:true},{analysis:{...normal,sensitivity:.0025}},
   {snapshot:{...pair.s,warning:true}},{snapshot:{...pair.s,prospective:false}},{snapshot:{...pair.s,phase:'middle'}},
   {snapshot:{...pair.s,gap_s:NaN}},{snapshot:{...pair.s,estimator:'wrong'}},{snapshot:{...pair.s,interval_error_cent:NaN}},
   {selection:{reason:'selected',ranges:[{...pair.sel.ranges[0],start_s:0},pair.sel.ranges[1]]}},
   {plan:{...pairPlan,first_note:'A4'}}])assert.equal(pairRepeatRef({...q,...bad}),null);
 console.log('PASS explicit previous pair scalar reference: supported-only, note/session/estimator/range guards, held and incompatible conditions');
}
const msg=intervalText(pair.s,pairPlan,'selected');
assert.match(msg,/録音時の目標音：A3 → E4/);assert.match(msg,/1音目：.*2音目：/s);assert.match(intervalAction(pair.s).outcome,/1回の結果だけでは上達は判断できません/);assert.equal(intervalAction(pair.s).kind,"repeat");
for(const kind of ['contiguous','extra','noise','quietGap','quietSecond']){
 const a=analyzePCM(pairPCM(kind),sr),sel=intervalRanges(a);
 assert.equal(sel.ranges,null,kind+' should be held: '+JSON.stringify(sel));
 assert.match(intervalAction(null).text,/録音を聞く/);assert.equal(intervalAction(null).kind,"listen");
}
assert.equal(intervalRanges({...normal,inputSupport:null}).ranges,null);
assert.equal(intervalRanges({...normal,inputSupport:{...normal.inputSupport,missing_run_count:normal.inputSupport.missing_runs.length+1}}).ranges,null);
const octave=pairMeasure(analyzePCM(pairPCM('octave'),sr));
assert.ok(octave.sel.ranges&&octave.s.common_shift);assert.match(intervalText(octave.s,pairPlan,'selected'),/比較は保留/);
assert.doesNotMatch(intervalText(octave.s,pairPlan,'selected'),/2音の関係：/);
assert.equal(intervalFarHold(octave.s),true);assert.equal(intervalAction(octave.s).kind,'listen');
assert.match(intervalAction(octave.s).outcome,/2つの音の範囲は見つかりました.*比較は保留/);
assert.match(intervalAction(octave.s).text,/「両方低くする」「両方高くする」.*無理に/);
assert.match(intervalText(octave.s,pairPlan,'selected'),/測定の誤りかは判断できません/);
assert.equal(intervalFarHold(pair.s),false);assert.equal(intervalFarHold(null),false);
for(const offsets of [[700,0],[0,-700],[-900,-900],[1200,1200]]){
 const a=analyzePCM(pairPCM('normal',offsets),sr),{sel,s}=pairMeasure(a);
 assert.equal(sel.reason,'selected');assert.equal(intervalFarHold(s),true);
 assert.equal(intervalAction(s,{analysis:a}).kind,'listen');assert.doesNotMatch(intervalAction(s,{analysis:a}).text,/今回より(高い|低い)/);
 assert.match(intervalText(s,pairPlan,'selected'),/比較は保留/);assert.doesNotMatch(intervalText(s,pairPlan,'selected'),/2音の関係：/);
}
const oneFar={...octave.s,paired:false,second:{...octave.s.second,measured:false,error_cent:null}};
assert.equal(intervalFarHold(oneFar),true);assert.equal(intervalAction(oneFar).kind,'listen');
for(const value of [599.999,600,-600,NaN,null]){
 const q={...pair.s,warning:true,first:{...pair.s.first,error_cent:value}};
 assert.equal(intervalFarHold(q),Number.isFinite(value)&&Math.abs(value)>=600);
}

const period=pairMeasure(analyzePCM(pairPCM('periodic'),sr));
assert.ok(period.sel.ranges&&period.s.paired&&period.s.warning);
assert.match(intervalText(period.s,pairPlan,'selected'),/参考値.*保留/);
assert.doesNotMatch(intervalText(period.s,pairPlan,'selected'),/上達は判断/);assert.equal(intervalAction(period.s).kind,"listen");assert.match(intervalAction(period.s).outcome,/参考/);
// Two physically separate known basic tones test the one-focus cue. The
// first note is prioritized if both are clearly off the chosen goals.
for(const [offsets,expected] of [[[100,-100],['1音目','低い']],[[-100,100],['1音目','高い']],[[0,100],['2音目','低い']],[[0,-100],['2音目','高い']],[[49,-49],null],[[0,0],null],[[100,100],['1音目','低い']]]) {
 const a=analyzePCM(pairPCM('normal',offsets),sr,.005),{s}=pairMeasure(a);
 assert.ok(s?.prospective&&!s.warning,JSON.stringify(s));
 assert.ok(Math.abs(s.first.error_cent-offsets[0])<.5&&Math.abs(s.second.error_cent-offsets[1])<.5);
 const context={analysis:a},res=intervalAction(s,context);
 assert.equal(res.kind,'repeat');assert.match(res.outcome,/1回の結果だけでは上達/);
 if(expected){assert.ok(res.text.includes(expected[0]+'の見本')&&res.text.includes('今回より'+expected[1]+'音'));assert.equal((res.text.match(/今回より/g)||[]).length,1)}
 else assert.match(res.text,/同じ2音/);
 for(const changed of [{...s,prospective:false},{...s,phase:'middle'},{...s,warning:true},{...s,common_shift:true},{...s,first:{...s.first,error_cent:null}}])
  assert.doesNotMatch(intervalAction(changed,context).text,/今回より(高い|低い)音/);
 for(const c of [{},{analysis:{...a,sensitivity:.0025}},{analysis:a,captureIssue:'録音途中終了'}])
  assert.doesNotMatch(intervalAction(s,c).text,/今回より(高い|低い)音/);
}
for(const [v,dir] of [[-50,'高い'],[50,'低い']]){
 const s={...pair.s,first:{...pair.s.first,error_cent:v}};
 assert.ok(intervalAction(s,{analysis:normal}).text.includes('今回より'+dir+'音'));
}
assert.doesNotMatch(intervalAction(period.s,{analysis:normal}).text,/今回より(高い|低い)音/);
console.log('PASS quick interval support: all time-ordered pitches, two low-level-separated groups, no target-conditioned selection, noise/quiet/third group/continuous holds, independent cautions and simple result');

// The periodic simple screen uses exactly one full pre-existing candidate at a time,
// both cycle bases, and the same width-support limit; never labels a
// vibrato or automatically chooses the best-fitting speed or depth.
function fm(rate,extent=45,mode='normal'){
 let phase=0;
 return Float32Array.from({length:3.8*sr},(_,i)=>{
  const t=i/sr,amp=mode==='quiet'?.001:mode==='split'&&t>=1.55&&t<2.25?0:.12;
  const f=220*2**(extent*Math.sin(2*Math.PI*rate*t)/1200);phase+=2*Math.PI*f/sr;
  return amp*Math.sin(phase);
 });
}
function getPeriodic(a,index=null){
 const p=periodicSelect(a,index);
 if(!p.range)return {p,s:null};
 a.periodicCycleDetail={event_index:p.index,...measureCycles(a.frames,a.periodicMotion[p.index])};
 return {p,s:periodicSnap(a,p.range)};
}
const slow=getPeriodic(analyzePCM(fm(4.5),sr));assert.equal(slow.p.reason,'selected');assert.ok(slow.s&&!slow.s.warning);
 assert.match(periodicText(slow.s,'rate','A3','selected'),/1秒あたり約/);
 assert.match(periodicText(slow.s,'width','A3','selected'),/半音分/);
 assert.match(periodicText(slow.s,'rate','A3','selected'),/ビブラートかどうかや歌の上手さを判定したものではありません/);
 assert.match(periodicScope(slow.p),/録音全体の判定ではありません/);
const fastp=getPeriodic(analyzePCM(fm(7.5),sr));assert.ok(fastp.s&&!fastp.s.warning);
 assert.match(periodicText(fastp.s,'rate','A3','selected'),/1秒あたり約/);
 assert.match(periodicText(fastp.s,'width','A3','selected'),/幅の表示を保留.*速い揺れが悪いという意味ではありません/);
 assert.doesNotMatch(periodicText(fastp.s,'width','A3','selected'),/半音分/);
 assert.equal(periodicAction(fastp.s,'width','A3').kind,'rate');assert.match(periodicAction(fastp.s,'width','A3').text,/再録音は不要/);
 const unrate={...fastp.s,crest:{...fastp.s.crest,count:1}};assert.equal(periodicAction(unrate,'width','A3').kind,'listen');
 assert.equal(periodicAction(slow.s,'rate','A3').kind,'repeat');assert.equal(periodicAction(slow.s,'rate',null).kind,'listen');
for(const a of [analyzePCM(fm(0),sr),analyzePCM(fm(4.5,45,'quiet'),sr)]){
 const p=periodicSelect(a);assert.equal(p.range,null);assert.match(periodicText(null,'rate','A3',p.reason),/揺れがないとは限りません/);
}
const multi=periodicSelect(analyzePCM(fm(4.5,45,'split'),sr));assert.equal(multi.reason,'multiple');assert.equal(multi.range,null);
 assert.match(periodicText(null,'rate','A3',multi.reason),/複数.*保留/s);assert.equal(periodicScope(multi),'');
// Explicit multiple-candidate selection is an opt-in, not an aggregate.
for(const rate of [12000,44100,48000]){
 let phase=0;
 const x=Float32Array.from({length:Math.round(4.2*rate)},(_,i)=>{
  const t=i/rate,r=t<2?4.5:7.5;
  const f=220*2**(60*Math.sin(2*Math.PI*r*t)/1200);phase+=2*Math.PI*f/rate;
  return (t<.2||t>=1.9&&t<2.35||t>=4?.0:.12)*Math.sin(phase);
 });
 const a=analyzePCM(x,rate),before=JSON.stringify(a.periodicMotion),frames=a.frames;
 assert.equal(periodicSelect(a).reason,'multiple');
 const options=periodicOptions(a);assert.equal(options.length,2);
 assert.ok(options[0].range.end_s<options[1].range.start_s);
 assert.equal(periodicAction(null,'rate','A3','multiple').kind,'choose');
 assert.match(periodicAction(null,'rate','A3','multiple').text,/再録音は不要/);
 for(const [i,expected] of [4.5,7.5].entries()){
  const {p,s}=getPeriodic(a,options[i].index);
  assert.deepEqual(p,options[i]);assert.ok(s&&!s.warning);
  assert.ok(Math.abs(s.crest.rate_hz-expected)<.35&&Math.abs(s.trough.rate_hz-expected)<.35);
  assert.match(periodicText(s,'rate','A3',p.reason),/1秒あたり約/);
  assert.equal(periodicAction(s,'width','A3').kind,i===0?'repeat':'rate');
 }
 assert.equal(JSON.stringify(a.periodicMotion),before);assert.equal(a.frames,frames);
 assert.equal(periodicSelect(a).reason,'multiple');
 for(const ix of [-1,2,0.5,'0',NaN,Infinity])assert.equal(periodicSelect(a,ix).range,null);
 const malformed={...a,periodicMotion:[{...a.periodicMotion[0],start_s:-1},a.periodicMotion[1]]};
 assert.equal(periodicSelect(malformed).reason,'multiple');assert.deepEqual(periodicOptions(malformed),[options[1]]);
 assert.deepEqual(periodicOptions({...a,periodicMotion:[a.periodicMotion[1],a.periodicMotion[0]]}).map(o=>o.index),[1,0]);
}
const disagreement={...slow.s,crest:{...slow.s.crest,rate_hz:4.4},trough:{...slow.s.trough,rate_hz:4.9}};
 assert.match(periodicText(disagreement,'rate','A3','selected'),/4.4 回.*4.9 回.*測り方2通り/);
 assert.doesNotMatch(periodicText({...slow.s,warning:'別周期候補あり'},'rate','A3','selected'),/1秒あたり約/);
 assert.match(periodicText({...slow.s,warning:'別周期候補あり'},'rate','A3','selected'),/保留/);
assert.equal(periodicSelect({duration:3,periodicMotion:[{start_s:0,end_s:4,rate_hz:5,depth_cent:50}]}).range,null);
{
 const make=(rate,session)=>{
  const a=analyzePCM(fm(rate),sr),o=getPeriodic(a);
  a.practicePlan={measurement:'declared-practice-plan-v1',target_note:'A3',target_hz:220,intent:'vibrato',declared_before_recording:true,tuning_a4_hz:440};
  return {session,analysis:a,measurement:a.periodicCycleDetail,snapshot:o.s,selection:o.p,note:'A3',prospective:true,displayMode:'visible',simpleDisplayMode:'visible',captureIssue:''};
 };
 const slow=make(4.5,'prev'),fast=make(7.5,'new'),ref=observationRepeatRef('periodic',slow),fastRef=observationRepeatRef('periodic',fast);
 assert.ok(ref&&fastRef);assert.deepEqual(Object.keys(ref).sort(),['kind','session','notes','snapshot','displayMode','simpleDisplayMode'].sort());
 assert.equal(ref.snapshot,slow.snapshot);assert.equal(observationPreviousText('periodic',ref,slow,'rate'),'');
 assert.match(observationPreviousText('periodic',ref,fast,'rate'),/前回の参考値.*1秒あたり約/s);
 assert.match(observationPreviousText('periodic',ref,fast,'width'),/今回は揺れの幅を十分に測れません/);
 assert.doesNotMatch(observationPreviousText('periodic',ref,fast,'width'),/半音分/);
 assert.match(observationPreviousText('periodic',fastRef,{...slow,session:'newer'},'width'),/前回は揺れの幅を十分に測れません/);
 assert.match(observationPreviousText('periodic',ref,{...slow,session:'newer',simpleDisplayMode:'hidden'},'rate'),/表示の設定が異なる/);
 assert.match(observationPreviousText('periodic',ref,{...slow,session:'newer'},'width'),/半音分.*良否や上達は判断しません/s);
 assert.equal(observationPreviousText('periodic',ref,{...fast,note:'C4'},'rate'),'');
 assert.match(observationPreviousText('periodic',ref,{...fast,selection:{reason:'multiple'},snapshot:null},'rate'),/複数.*ため/);
 for(const bad of [{captureIssue:'録音異常'},{prospective:false},{note:'C4'},{snapshot:{...slow.snapshot,warning:'注意'}},{measurement:{...slow.measurement,event_index:999}},{selection:{...slow.selection,range:{...slow.selection.range,start_s:.2}}}])
  assert.equal(observationRepeatRef('periodic',{...slow,...bad}),null);
 console.log('PASS prior periodic observation: exact recorded note and range, both rate bases, fast width hold without fabricated values, display/multiple guard');
}
console.log('PASS quick periodic: single candidate, no best fit, speed and width distinct, fast-width/uncertain/multi-candidate/quiet holds, both measurement bases and no technique/quality claim');

// Complete, independent all-pitch span; fixed elementary glides only.
function glidePCM(kind){
 let phase=0;
 return Float32Array.from({length:3.4*sr},(_,i)=>{
  const t=i/sr,u=Math.max(0,Math.min(1,(t-1.1)/.7));
  let c=kind==='steady'?0:kind==='jump'?(t<1.45?0:300):300*u;
  if(kind==='down')c=300-c;
  if(kind==='return')c=300*Math.sin(Math.PI*u);
  if(kind==='periodic')c+=65*Math.sin(2*Math.PI*4.5*t);
  let a=t>=.3&&t<3?.12:0;
  if(kind==='quiet')a*=.01;
  if(['gap','gapQuietEdge','gapNoisyEdge'].includes(kind)&&t>1.35&&t<1.6)a=0;
  if(kind==='gapAtFirst'&&t>.48&&t<.58)a=0;
  if(kind==='gapAtLast'&&t>2.75&&t<2.85)a=0;
  if(['quietEdge','gapQuietEdge'].includes(kind)&&t<.28)a=.0047;
  if(['noisyEdge','gapNoisyEdge'].includes(kind)&&t<.28)return .035*Math.sin(i*i*12.3921);
  phase+=2*Math.PI*220*2**(c/1200)/sr;return a*Math.sin(phase);
 });
}
for(const kind of ['up','down']){
 const a=analyzePCM(glidePCM(kind),sr),p=glideSelect(a);
 assert.equal(p.reason,'selected',kind+': '+JSON.stringify(p));
 assert.ok(a.frames.filter(f=>f.f>0).every(f=>f.t>=p.range.start_s&&f.t<=p.range.end_s));
 const before=JSON.stringify(a),s=glideSnap(a,p);assert.equal(JSON.stringify(a),before);
 assert.ok(s&&!s.warning,JSON.stringify(s));
 assert.ok(Math.abs(s.change_cent-(kind==='up'?300:-300))<5);assert.ok(Math.abs(s.duration_ms-560)<30);
 const msg=glideText(s,pairPlan,p.reason);assert.match(msg,/録音時の見本音：A3 → E4/);
 assert.match(msg,kind==='up'?/半音上がりました/:/半音下がりました/);
 assert.match(msg,/中央80%/);assert.match(msg,/技法の良否/);assert.match(glideScope(p),/前後の測れなかった部分/);
 assert.equal(s.note_origin,'none');
}
for(const kind of ['steady','jump','return','periodic','quiet','gap','quietEdge','noisyEdge']){
 const a=analyzePCM(glidePCM(kind),sr),p=glideSelect(a),s=glideSnap(a,p),msg=glideText(s,pairPlan,p.reason);
 assert.match(msg,/今回は音の移動の大きさ・時間を十分に測れませんでした/,kind+': '+JSON.stringify(s));
 assert.doesNotMatch(msg,/高さの変化：約|移動の時間：約/);
}
const g=analyzePCM(glidePCM('up'),sr);
assert.equal(glideSelect({...g,inputSupport:null}).range,null);
assert.equal(glideSelect({...g,inputSupport:{...g.inputSupport,missing_run_count:g.inputSupport.missing_runs.length+1}}).range,null);
const gSel=glideSelect(g),gSnap=glideSnap(g,gSel);
{
 const q={mode:'glide',session:'prev',analysis:g,snapshot:gSnap,selection:gSel,plan:{first_note:'A3',second_note:'C4'},prospective:true,captureIssue:'',displayMode:'visible',simpleDisplayMode:'visible'};
 const ref=observationRepeatRef('glide',q);assert.ok(ref);assert.equal(ref.snapshot,gSnap);
 const next={...q,session:'new'};assert.match(observationPreviousText('glide',ref,next),/前回の参考値.*高さの変化.*中央80%.*良否や上達は判断しません/s);
 assert.equal(observationPreviousText('glide',ref,{...next,plan:{first_note:'A3',second_note:'E4'}}),'');
 const gap={...next,selection:{reason:'gap',range:null},snapshot:null,endpoints:[{},{}]};
 assert.match(observationPreviousText('glide',ref,gap),/前回との比較は保留/);assert.doesNotMatch(observationPreviousText('glide',ref,gap),/半音|秒（/);
 const down=analyzePCM(glidePCM('down'),sr),ds=glideSelect(down),d=glideSnap(down,ds);
 assert.match(observationPreviousText('glide',ref,{...next,analysis:down,selection:ds,snapshot:d}),/移動の向き.*直接比べない/);
 for(const bad of [{prospective:false},{captureIssue:'録音異常'},{snapshot:{...gSnap,warning:'注意'}},{snapshot:{...gSnap,basis:'observed_boundary_medians'}},{plan:{first_note:'A3',second_note:'A3'}},gap])
  assert.equal(observationRepeatRef('glide',{...q,...bad}),null);
 console.log('PASS prior glide observation: supported whole path only, same recorded notes, direction/missing path held without prior numeric confusion');
}

assert.match(glideText({...gSnap,warning:'別周期候補あり'},pairPlan,'selected'),/音の高さを一つに絞れない/);
for(const warning of ['境界を複数回通過','折り返しが多い']){
 const held={...gSnap,warning};
 assert.match(glideText(held,pairPlan,'selected'),warning.includes('複数回')?/基準の高さを何度か通過.*移動時間を1つに決められません/:/推定した音程に途中の折り返し.*移動時間を1つに決められません/);
 assert.match(saveUnavailable('glide',{snapshot:held,analysis:g},''),/移動の大きさ・時間を十分に測れなかった/);
}
assert.match(saveUnavailable('glide',{snapshot:gSnap,analysis:g},'error'),/録音に問題/);
assert.match(saveUnavailable('glide',{snapshot:gSnap,analysis:{...g,sensitivity:.0025}},''),/通常の測定設定ではない/);
assert.match(saveUnavailable('periodic',{selection:{reason:'multiple'}},''),/調べる区間を選ぶ.*場合があります/);
assert.match(saveUnavailable('periodic',{selection:{reason:'none'},snapshot:null},''),/揺れの速さを十分に測れなかった/);
assert.match(saveUnavailable('single',{proposal:{}},''),/測れた区間を選んで/);
assert.match(saveUnavailable('interval',{snapshot:null},''),/2音の比較/);
console.log('PASS quick glide: no target selection, all pitches, signed width/time, conservative gap/jump/reversal/periodic/noise/quiet holds, no plan mutation');

const named={first_note:'A3',second_note:'C4'},ends=glideEndpoints(g,gSel,named);
assert.ok(ends.every(s=>s.measured&&!s.uncertain&&!s.prospective));
assert.ok(ends.every(s=>Math.abs(s.center_cent)<5&&s.duration_s===.3));
assert.match(glideText(gSnap,named,'selected',ends),/端の高さ（参考）.*はじめの0.3秒：.*おわりの0.3秒：/s);
const wrong=glideEndpoints(g,gSel,{first_note:'A4',second_note:'C4'});
assert.equal(wrong[0].uncertain,true);assert.equal(wrong[1].uncertain,false);
assert.match(glideText(null,named,'selected',wrong),/移動の大きさ・時間を十分に測れません.*はじめの0.3秒：測定保留.*おわりの0.3秒：.*途中の移動/s);
assert.doesNotMatch(glideText(null,named,'selected',wrong),/移動の時間：約/);
assert.equal(glideEndpoints(g,{range:null},named),null);

// Interior missing F0 never becomes a measured path; outer references
// may be shown only in their exact, fully observed edge windows.
const ga=analyzePCM(glidePCM('gap'),sr),gs=glideSelect(ga),orig=JSON.stringify(ga);
assert.equal(gs.reason,'gap');assert.equal(gs.range,null);assert.equal(glideSnap(ga,gs),null);
const ge=glideEndpoints(ga,gs,named);assert.ok(ge?.every(s=>s?.measured&&!s.uncertain),JSON.stringify(ge));
assert.equal(JSON.stringify(ga),orig);
assert.ok(ge.every(s=>Math.abs(s.center_cent)<5&&s.duration_s===.3&&!s.prospective));
const gm=glideText(null,named,'gap',ge);
assert.match(gm,/十分に測れません.*途中で音の高さを追えない.*端の高さ（参考）.*最初と最後の0.3秒.*途中の移動/s);
assert.doesNotMatch(gm,/高さの変化：約|移動の時間：約/);
assert.match(glideAction(null,ge).outcome,/時間は保留.*端の高さ/);
assert.equal(glideEndpoints(ga,gs,null),null);
const badPlan=glideEndpoints(ga,gs,{first_note:'A4',second_note:'C4'});
assert.equal(badPlan[0].uncertain,true);assert.equal(badPlan[1].uncertain,false);
assert.equal(glideEndpoints({...ga,inputSupport:null},gs,named),null);
assert.equal(glideEndpoints(g,{reason:'gap',range:null},named),null);
for(const [kind,held] of [['gapAtFirst',0],['gapAtLast',1]]){
 const v=analyzePCM(glidePCM(kind),sr),q=glideSelect(v);
 assert.equal(q.reason,'gap',kind);
 const edge=glideEndpoints(v,q,named);assert.ok(edge,kind);
 assert.equal(edge[held],null,kind);assert.ok(edge[1-held]?.measured&&!edge[1-held].uncertain,kind);
 assert.equal(glideSnap(v,q),null);
}
for(const kind of ['gapQuietEdge','gapNoisyEdge']){
 const v=analyzePCM(glidePCM(kind),sr),q=glideSelect(v);
 assert.equal(q.reason,'gap',kind);
 const edge=glideEndpoints(v,q,named);
 if(kind==='gapQuietEdge')assert.equal(edge,null,kind);
 else{assert.ok(edge,kind);assert.equal(edge[0],null,kind);assert.ok(edge[1]?.measured&&!edge[1].uncertain,kind)}
}
console.log('PASS glide gap endpoints: keep path held, fixed fully observed edges only, outer ambiguity, one edge, wrong note and no plan');
assert.equal(glideAction(gSnap,ends).kind,'listen');assert.match(glideAction(null,ends).outcome,/端の高さ.*参考/);assert.match(glideAction(null,null).text,/何度も録り直す必要はありません/);

// The recording-only response label cannot imply that pitch was measured.
// Every 300ms max input RMS is summarized independently of pitch/settings.
const micElements={};const micElement=id=>micElements[id]??={hidden:true,textContent:'',value:''};
const mic=new Function('$',between('// BEGIN QUICK MIC RESPONSE','// END QUICK MIC RESPONSE')+'\nreturn {level:quickMicLevelText,begin:quickMicBegin,end:quickMicEnd,observe:quickMicObserve}')(micElement);
for(const value of [NaN,Infinity,-1])assert.match(mic.level(value),/確認中/);
for(const value of [0,.00001,.00249])assert.match(mic.level(value),/小さい/);
for(const value of [.0025,.005,.12])assert.match(mic.level(value),/マイクの音量：音に反応/);
for(const [mode,prefix] of [['single','quick'],['interval','quickPair'],['glide','quickPair'],['periodic','quickPeriodic']]){
 micElement('quickMode').value=mode;mic.begin();
 assert.equal(micElement(prefix+'Mic').hidden,false);
 assert.match(micElement(prefix+'MicText').textContent,/確認中/);
 assert.equal(micElement(prefix+'MicLevel').value,0);
 mic.observe(0,0,0);mic.observe(100,.03,61);assert.equal(micElement(prefix+'MicLevel').value,61);mic.observe(299,0,0);
 assert.match(micElement(prefix+'MicText').textContent,/確認中/);
 mic.observe(300,0);assert.match(micElement(prefix+'MicText').textContent,/音に反応/);
 mic.observe(600,0);assert.match(micElement(prefix+'MicText').textContent,/小さい/);
 mic.observe(700,.8,110);assert.equal(micElement(prefix+'MicLevel').value,100);
 mic.end();assert.equal(micElement(prefix+'Mic').hidden,true);assert.equal(micElement(prefix+'MicLevel').value,0);
 mic.observe(900,.05);assert.match(micElement(prefix+'MicText').textContent,/小さい/);
}
console.log('PASS mic response only: 300 ms peak, nonfinite, low input, all modes, stop and stale frame isolation');

// Shared optional quick history controls never write until click, never
// accept a stale result, and reuse the advanced storage handler's outcome.
{
 const elements=Object.fromEntries(['History','HistoryCondition','HistorySave','HistoryStatus','HistoryScope','HistoryOpen','HistoryReuse','RecordAction'].map(k=>['q'+k,{value:'',open:false,hidden:false,disabled:false,textContent:''}]));
 const el=k=>elements['q'+k];let state=null,busy=false,calls=[],fail=false,opened=[],scope=true,display='visible',scrolls=0;
 el('HistoryOpen').scrollIntoView=options=>{assert.deepEqual(options,{block:'nearest'});scrolls++};
 const api=new Function('$','guideBusy','openQuickHistoryView',between('// BEGIN QUICK HISTORY UI','// END QUICK HISTORY UI')+'\nreturn {refreshQuickHistory,bindQuickHistory,quickHistoryConditionBasis,quickHistoryScopeText}')(k=>elements[k],()=>busy,(kind,key)=>opened.push([kind,key]));
 const refresh=()=>api.refreshQuickHistory('q',state,busy,scope,display);
 api.bindQuickHistory('q',()=>state,refresh,condition=>{calls.push(condition);return {ok:!fail,message:fail?'容量不足':'保存しました',group:'same-group'}});
 refresh();assert.equal(el('History').hidden,true);assert.equal(el('HistorySave').disabled,true);assert.equal(el('RecordAction').hidden,true);el('RecordAction').onclick();assert.equal(el('History').open,false);
 const first={simpleDisplayMode:'hidden',snapshot:{prospective:true,estimator:'standard',target_hz:220,intent:'direct'}};state=first;refresh();assert.equal(el('History').hidden,false);assert.equal(el('History').open,false);
 assert.equal(el('RecordAction').hidden,false);assert.equal(el('RecordAction').disabled,false);
 el('RecordAction').onclick();assert.equal(el('History').open,true);assert.equal(calls.length,0);
 el('History').open=false;busy=true;refresh();el('RecordAction').onclick();assert.equal(el('History').open,false);busy=false;refresh();
 el('HistoryCondition').value=' あ・3秒 ';el('HistoryCondition').oninput();assert.equal(calls.length,0);
 busy=true;el('HistorySave').onclick();assert.equal(calls.length,0);busy=false;
 state={};el('HistorySave').onclick();assert.equal(calls.length,0);state=first;
 fail=true;el('HistorySave').onclick();assert.deepEqual(calls,[' あ・3秒 ']);assert.equal(el('HistoryStatus').textContent,'容量不足');assert.equal(el('HistorySave').disabled,false);assert.equal(scrolls,0);
 fail=false;el('HistorySave').onclick();assert.equal(el('HistoryStatus').textContent,'保存しました\n「保存した記録を見る」を押すと、今の記録を確認できます。');assert.equal(el('HistorySave').disabled,true);assert.equal(scrolls,1);assert.equal(opened.length,0);
 assert.equal(el('HistoryOpen').hidden,false);el('RecordAction').onclick();assert.deepEqual(opened,[['single','same-group']]);assert.equal(el('RecordAction').textContent,'保存した記録を見る');
 el('HistorySave').onclick();assert.equal(calls.length,2);
 state={...first};el('RecordAction').onclick();assert.equal(opened.length,1);refresh();assert.equal(el('RecordAction').textContent,'記録欄を開く（任意）');
 assert.equal(el('HistorySave').disabled,true);assert.equal(el('HistoryCondition').value,'');
 assert.equal(el('HistoryReuse').hidden,false);assert.equal(el('HistoryOpen').hidden,true);assert.equal(el('HistoryStatus').textContent,'');
 el('HistoryReuse').onclick();assert.equal(el('HistoryCondition').value,'あ・3秒');assert.equal(calls.length,2);
 assert.equal(el('HistorySave').disabled,false);
 // Partial/full, estimator, target, visible/hidden, unknown display, and
 // unsaved drafts cannot silently carry a name into the next recording.
 state={...first};scope=false;refresh();assert.equal(el('HistoryReuse').hidden,true);assert.equal(el('HistoryCondition').value,'');
 assert.match(el('HistoryScope').textContent,/録音全体/);
 scope=true;display='hidden';state={...first};refresh();assert.equal(el('HistoryReuse').hidden,true);
 display='visible';state={snapshot:{...first.snapshot,estimator:'high'},analysis:{sensitivity:.0025}};refresh();assert.equal(el('HistoryReuse').hidden,true);assert.match(el('HistoryScope').textContent,/小さい音/);
 state={snapshot:{...first.snapshot,target_hz:440}};refresh();assert.equal(el('HistoryReuse').hidden,true);
 state={...first,simpleDisplayMode:'visible'};refresh();assert.equal(el('HistoryReuse').hidden,true);assert.match(el('HistoryScope').textContent,/かんたん画面の表示：あり/);
 state={...first,simpleDisplayMode:null};refresh();assert.equal(el('HistoryReuse').hidden,true);

 display=null;state={...first};refresh();assert.equal(el('HistoryReuse').hidden,true);
 assert.equal(api.quickHistoryConditionBasis('quickPair',{snapshot:{prospective:true,estimator:'standard',phase:'middle',first:{target_hz:220},second:{target_hz:440}}},true,'visible'),null);
 const pairState={snapshot:{prospective:true,estimator:'standard',phase:'whole',first:{target_hz:220},second:{target_hz:440}}};
 assert.equal(api.quickHistoryConditionBasis('quickPair',pairState,true,'visible'),null);
 assert.notEqual(api.quickHistoryConditionBasis('quickPair',{...pairState,simpleDisplayMode:'visible'},true,'visible'),api.quickHistoryConditionBasis('quickPair',{...pairState,simpleDisplayMode:'hidden'},true,'visible'));
 assert.match(api.quickHistoryScopeText('quickPair',{...pairState,simpleDisplayMode:'visible'},true,'visible'),/かんたん画面の表示：あり/);

 state=null;refresh();assert.equal(el('History').hidden,true);el('HistorySave').onclick();assert.equal(calls.length,2);
}
console.log('PASS quick history: explicit save, current result, busy guard, write failure, repeated click and next result isolation');

// Quick history is a read-only view over the existing exact history groups.
// Separate estimator/goal/phase conditions never merge just because labels
// look alike. Older records cannot become a claim of certain pitch quality.
{
 const helpers=[
 between('function historyGroupKey(','function historyEstimator('),
 between('function historyGroups(','function historySummary('),
 between('function intervalHistoryGroupKey(','function intervalHistoryId('),
 between('function intervalHistoryGroups(','function intervalRepeatSummary('),
 between('function periodicHistoryGroupKey(','function newPeriodicHistoryEntry('),
 between('function periodicHistoryGroups(','function periodicRepeatSummary('),
 between('function glideHistoryGroupKey(','function newGlideHistoryEntry('),
 between('function glideHistoryGroups(','function glideRepeatSummary('),
 between('// BEGIN QUICK OBSERVATION HISTORY','// END QUICK OBSERVATION HISTORY'),
 between('// BEGIN QUICK HISTORY VIEW','// END QUICK HISTORY VIEW')
 ].join('\n');
 const {parseNote}=require('./target-practice-probe.cjs');
 const midi=f=>69+12*Math.log2(f/440),name=m=>['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][((Math.round(m)%12)+12)%12]+(Math.floor(Math.round(m)/12)-1);
 const h=new Function('name','midi','parseNote','PLAN_INTENTS','const HISTORY_LIMIT=1000;\n'+between('function exactHistoryKeys(','function canonicalHistoryEntry(')+helpers+'\nreturn {groups:quickHistoryGroups,row:quickHistoryRow,goal:quickHistoryRepeatGoal,page:quickHistoryPage,day:quickHistorySavedDay,canonical:canonicalObservation,canonicalGlide:canonicalGlideObservation,obsGroups:observationHistoryGroups,merge:mergeObservation,id:observationHistoryId}')(name,midi,parseNote,{direct:'音を合わせる'});
 const single=(id,date,estimator='config1')=>({id,saved_at:date,estimator,condition_key:'あ・3秒',plan_matched:true,measurement:{
  task:{target_hz:220,intent:'direct'},whole:{start_s:.2,end_s:2.8,status:'measured',signed_median_cent:-18,coverage_pct:100,recovered_s:0,wide_or_discontinuous:false,large_jump_count:0}}});
 const a=single('a','2026-12-27T00:00:00Z'),b=single('b','2026-12-28T00:00:00Z'),c=single('c','2026-12-29T00:00:00Z','config2');
 assert.deepEqual(h.goal('single',a),{kind:'single',notes:['A3']});
 assert.equal(h.goal('single',{...a,plan_matched:false}),null);
 for(const task of [{target_hz:220,intent:'steady'},{target_hz:220.00001,intent:'direct'}]){
  assert.equal(h.goal('single',{...a,measurement:{...a.measurement,task}}),null);
 }
 assert.equal(h.goal('single',null),null);
 const rows=h.groups('single',[a,b,c]);assert.equal(rows.length,2);
 assert.deepEqual(rows.map(r=>r.entries.map(e=>e.id)),[['c'],['b','a']]);
 assert.match(rows[0].label,/あ・3秒.*A3.*別の測定設定 1/);
 assert.match(rows[1].label,/別の測定設定 2/);
 // Local saved dates, not the UTC substring or a claim about recording date.
 const more=Array.from({length:12},(_,j)=>Object.freeze(single('d'+j,new Date(2026,11,j<5?29:28,12,59-j).toISOString())));
 Object.freeze(more);
 const original=JSON.stringify(more);
 const all=h.page(more);assert.deepEqual(all.days,[{key:'2026/12/29',count:5},{key:'2026/12/28',count:7}]);
 assert.deepEqual([all.page,all.pages,all.total,all.start,all.end],[0,3,12,0,5]);
 assert.deepEqual(h.page(more,'',1).entries.map(e=>e.id),['d5','d6','d7','d8','d9']);
 assert.deepEqual(h.page(more,'',2).entries.map(e=>e.id),['d10','d11']);
 const oldDay=h.page(more,'2026/12/28',1);assert.deepEqual([oldDay.page,oldDay.total,oldDay.start,oldDay.end],[1,7,5,7]);
 assert.deepEqual(oldDay.entries.map(e=>e.id),['d10','d11']);
 assert.equal(h.page(more,'2026/12/28',99).page,1);
 assert.equal(h.page(more,'2026/12/28',-2).page,0);
 assert.equal(h.page(more,'2026/12/28',NaN).page,0);
 const deleted=h.page(more.slice(0,5),'2026/12/28',1);
 assert.equal(deleted.reset,true);assert.equal(deleted.day,'');assert.equal(deleted.page,0);
 assert.equal(h.page([],'2026/12/28',1).total,0);
 const midnight=new Date(2026,11,29,0,1);assert.equal(h.day(midnight.toISOString()),'2026/12/29');
 assert.equal(h.day(new Date(midnight.getTime()-120000).toISOString()),'2026/12/28');
 assert.throws(()=>h.day('bad'));
 assert.equal(JSON.stringify(more),original);

 assert.match(h.row('single',a),/目標音より約 0.18 半音低い.*2.6秒/s);
 for(const change of [{coverage_pct:79},{recovered_s:.01},{wide_or_discontinuous:true},{large_jump_count:1},{signed_median_cent:600}]){
  const q={...a,measurement:{...a.measurement,whole:{...a.measurement.whole,...change}}};assert.match(h.row('single',q),/保留/);assert.doesNotMatch(h.row('single',q),/半音/);
 }
 assert.match(h.row('single',{...a,measurement:{...a.measurement,whole:{...a.measurement.whole,status:'insufficient'}}}),/十分に測れなかった/);
 const note={target_hz:220,start_s:.1,end_s:1.3,error_cent:12,spread90_cent:5,coverage_pct:100,large_jump_count:0,lower_period_reference_count:0,periodic_reference_count:0};
 const pair={id:'pair',saved_at:a.saved_at,condition_key:'あ・各1秒',estimator:'config1',phase:'whole',target_origin:'prospective_matched',first:note,second:{...note,target_hz:329.6275569128699,start_s:2,end_s:3,error_cent:-8}};
 assert.match(h.groups('interval',[pair])[0].label,/A3 → E4/);
 assert.match(h.row('interval',pair),/1音目：目標音より約 0.12 半音高い.*2音目：目標音より約 0.08 半音低い/s);
 assert.deepEqual(h.goal('interval',pair),{kind:'interval',notes:['A3','E4']});
 assert.equal(h.goal('interval',{...pair,target_origin:'retrospective'}),null);
 assert.equal(h.goal('interval',{...pair,second:{...pair.second,target_hz:330}}),null);
 const middle={...pair,id:'middle',phase:'middle'};assert.equal(h.goal('interval',middle),null);assert.equal(h.groups('interval',[pair,middle]).length,2);assert.match(h.row('interval',middle),/0.6秒.*0.5秒/);
 for(const change of [{coverage_pct:79},{periodic_reference_count:1},{lower_period_reference_count:null},{periodic_reference_count:null}]){
  assert.match(h.row('interval',{...pair,second:{...pair.second,...change}}),/保留/);
 }
 assert.match(h.row('interval',{...pair,second:{...pair.second,error_cent:null}}),/十分に測れなかった/);
 for(const e of [{...pair,first:{...pair.first,error_cent:600}},{...pair,first:{...pair.first,error_cent:-1200},second:{...pair.second,error_cent:null}}]){
  assert.match(h.row('interval',e),/大きく違う.*比較・数値表示は保留/);assert.doesNotMatch(h.row('interval',e),/半音/);
 }

 // The observation schema must not accept raw data, unsupported widths, malformed
 // display conditions, or overlapping ranges. Identical names are distinct when
 // estimator, reference note, or recorded display changes.
 const w={start_s:0,end_s:2,guide_rate_hz:5};
 const o={kind:'quick-periodic-observation-v1',id:h.id('session',w),session_id:'session',saved_at:'2026-12-29T00:00:00.000Z',
  condition_key:'あ・2秒',estimator:JSON.stringify(['test',48000,480,.005]),note:'A3',display:'visible',simple_display:'visible',
  window:w,crest:{count:8,support_pct:80,rate_hz:5,width_cent:100,fast_width:0},trough:{count:8,support_pct:80,rate_hz:5.1,width_cent:104,fast_width:0}};
 assert.deepEqual(h.canonical(o),o);assert.deepEqual(h.goal('periodic',o),{kind:'periodic',notes:['A3'],observation:true});assert.equal(h.goal('glide',o),null);assert.equal(h.goal('periodic',{...o,note:'wrong'}),null);assert.match(h.row('periodic',o),/揺れの速さ.*揺れの幅.*選んだ揺れのみ/s);
 const fast={...o,window:{...w,guide_rate_hz:7},crest:{...o.crest,count:12,support_pct:80,rate_hz:7.1,width_cent:null,fast_width:12},trough:{...o.trough,count:12,support_pct:80,rate_hz:7.2,width_cent:null,fast_width:12}};
 assert.deepEqual(h.canonical(fast),fast);assert.match(h.row('periodic',fast),/幅は表示を保留/);
 for(const bad of [{...o,audio:'data:private'}, {...o,display:'hidden'}, {...o,note:'invalid'}, {...o,id:'wrong'},
  {...o,estimator:JSON.stringify(['test',48000,480,.0025])},{...o,crest:{...o.crest,count:2}},
  {...o,crest:{...o.crest,support_pct:49}},{...o,crest:{...o.crest,width_cent:null}},
  {...fast,crest:{...fast.crest,width_cent:123}},{...fast,crest:{...fast.crest,fast_width:0}}])assert.throws(()=>h.canonical(bad));
 const other={...o,session_id:'second',id:h.id('second',w),estimator:JSON.stringify(['different',44100,441,.005])};
 const groupRows=h.obsGroups([o,other]);assert.equal(groupRows.length,2);assert.notEqual(groupRows[0].label,groupRows[1].label);
 const pack=entries=>({schema:'quick-periodic-observation-v1',entries});
 assert.deepEqual(h.merge([o],pack([o,other])),{entries:[o,other],added:1,skipped:1});
 assert.throws(()=>h.merge([o],pack([{...o,condition_key:'different'}])));
 const overlap={start_s:1,end_s:3,guide_rate_hz:5};
 assert.throws(()=>h.merge([o],pack([{...o,window:overlap,id:h.id('session',overlap)}])));
 console.log('PASS observation schema: strict fields, both widths or neither, supported rate, exact range, distinct settings, merge conflicts');
 const gw={start_s:.2,end_s:2.3};
 const gObs={kind:'quick-glide-observation-v1',id:h.id('glide',gw),session_id:'glide',saved_at:o.saved_at,
  condition_key:o.condition_key,estimator:o.estimator,notes:{first:'C4',second:'A3'},display:'visible',simple_display:'hidden',window:gw,change_cent:-299,duration_ms:521};
 assert.deepEqual(h.canonicalGlide(gObs),gObs);assert.deepEqual(h.goal('glide',gObs),{kind:'glide',notes:['C4','A3'],observation:true});assert.equal(h.goal('periodic',gObs),null);assert.equal(h.goal('glide',{...gObs,notes:{first:'A3',second:'A3'}}),null);assert.match(h.row('glide',gObs),/2.99 半音下がった.*中央80%.*C4 → A3/s);
 const gl=entries=>({schema:'quick-glide-observation-v1',entries});
 assert.deepEqual(h.merge([],gl([gObs]),'glide'),{entries:[gObs],added:1,skipped:0});
 assert.throws(()=>h.merge([gObs],pack([o]),'glide'));assert.throws(()=>h.merge([o],gl([gObs])));
 for(const bad of [{...gObs,frames:[]},{...gObs,notes:{first:'A3',second:'A3'}},{...gObs,change_cent:0},{...gObs,change_cent:Infinity},
  {...gObs,duration_ms:10},{...gObs,duration_ms:2500},{...gObs,window:{...gw,end_s:.3},id:h.id('glide',{...gw,end_s:.3})},
  {...gObs,display:'hidden',simple_display:'visible'}])assert.throws(()=>h.canonicalGlide(bad));
 console.log('PASS glide observation schema: signed movement, central time within exact span, distinct notes and display, wrong kind and malformed records rejected');
 const p1={observed_complete_cycles:8,support_fraction:.8,rate_median_hz:5,extent_median_cent:112,recovered_cycle_count:0,lower_period_overlap_count:0,width_comparison_cycles:8};
 const per={id:'p1',saved_at:a.saved_at,condition_key:'揺れ',estimator:'config1',cycle_measurement:'cycle',range_measurement:'range',width_policy:{test:true},target:{rate_hz:{min:4,max:6},extent_cent:{min:100,max:150}},target_origin:'prospective_matched',window:{start_s:0,end_s:2,guide_rate_hz:5},crest_to_crest:p1,trough_to_trough:{...p1,rate_median_hz:5.1,extent_median_cent:114}};
 assert.match(h.groups('periodic',[per])[0].label,/4〜6回\/秒.*1〜1.5半音幅/);
 assert.equal(h.goal('periodic',per),null);
 assert.match(h.row('periodic',per),/5.0 \/ 5.1.*1.12 \/ 1.14.*2.0秒/s);
 for(const [change,pattern] of [[{observed_complete_cycles:2},/十分に測れなかった/],[{support_fraction:.49},/十分に測れなかった/],[{recovered_cycle_count:1},/保留/],[{lower_period_overlap_count:null},/保留/],[{lower_period_overlap_count:1},/保留/]]){
  const message=h.row('periodic',{...per,trough_to_trough:{...per.trough_to_trough,...change}});assert.match(message,pattern);assert.doesNotMatch(message,/回\/秒/);
 }
 for(const changed of [{...per,window:{...per.window,guide_rate_hz:6}},{...per,trough_to_trough:{...per.trough_to_trough,width_comparison_cycles:7}},{...per,target:{...per.target,extent_cent:null}}]){
  const message=h.row('periodic',changed);assert.match(message,/回\/秒.*幅は.*保留/s);assert.doesNotMatch(message,/半音分/);
 }
 assert.equal(h.groups('periodic',[per,{...per,id:'p2',estimator:'config2'}]).length,2);
 const g={id:'g1',saved_at:a.saved_at,condition_key:'つなぐ',estimator:'config1',measurement:'glide',basis:'boundary',selection_kind:'selected_window',target:{change_cent:{min:100,max:300},duration_ms:{min:100,max:300},edge_hold_s:.1,edge_tolerance_cent:25},target_origin:'retrospective_or_changed',notes:{from_hz:220,to_hz:329.6275569128699},window:{start_s:0,end_s:2},status:'measured',change_cent:200,duration_ms:240,change_comparison:{status:'boundary_deferred'},time_comparison:{status:'within_observed_range'},note_width_conflict:false};
 assert.match(h.groups('glide',[g])[0].label,/A3 → E4.*1〜3半音の変化.*0.1〜0.3秒の移動/);
 assert.match(h.row('glide',g),/2.00 半音上がった.*0.24 秒.*目標との比較は保留/s);
 assert.match(h.row('glide',{...g,change_cent:-200}),/2.00 半音下がった/);
 assert.match(h.row('glide',{...g,note_width_conflict:true}),/目標音と移動幅の設定が異なる/);
 assert.doesNotMatch(h.row('glide',{...g,status:'missing_support',change_cent:null,duration_ms:null}),/半音/);
 assert.equal(h.goal('glide',g),null);
 assert.equal(h.groups('glide',[g,{...g,id:'g2',selection_kind:'center_bridge'}]).length,2);

}
console.log('PASS read-only quick history: exact groups, latest order, plain note values, insufficient/caution and phase separation');


// Optional live pitch text reads only the accepted pitch and is cleared
// immediately on a missing pitch, or when the recording stops.
{
 const draws=[],hosts=[],nodes={quickLivePitchPanel:{hidden:true},quickLivePitchText:{textContent:''},quickLiveHz:{textContent:''},quickLiveGraph:{id:'graph'}};
 for(const prefix of ['quick','quickPair','quickPeriodic'])nodes[prefix+'Mic']={append(panel){hosts.push([prefix,panel])}};
 const $=k=>nodes[k];
 const midi=f=>69+12*Math.log2(f/440),name=m=>['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][((Math.round(m)%12)+12)%12]+(Math.floor(Math.round(m)/12)-1);
 const a=new Function('$','name','midi','drawLiveGraph',between('// BEGIN QUICK LIVE PITCH','// END QUICK LIVE PITCH')+'\nreturn {text:quickLivePitchText,supported:quickLivePitchSupported,begin:quickLivePitchBegin,observe:quickLivePitchObserve,end:quickLivePitchEnd,graph:quickLiveGraphObserve,units:quickLivePitchUnits,mode:()=>recordedQuickPitchMode}')($,name,midi,(...args)=>draws.push(args));
 assert.match(a.text(220,220),/今の音：A3.*目標と同じ音名/s);
 assert.match(a.text(220*2**(1.2/12),220),/目標より高め/);
 assert.match(a.text(220*2**(-.7/12),220),/目標より低め/);
 assert.match(a.text(220*2**(-.3/12),220),/同じ音名/);
 for(const v of [NaN,Infinity,0,-1])assert.match(a.text(v,220),/確認中/);
 a.begin(false,220);assert.equal(a.mode(),'hidden');assert.equal(nodes.quickLivePitchPanel.hidden,true);a.observe({f:220,q:.99});assert.match(nodes.quickLivePitchText.textContent,/確認中/);
 a.begin(true,220);assert.equal(a.mode(),'visible');assert.equal(nodes.quickLivePitchPanel.hidden,false);a.observe({f:220,q:.99});assert.match(nodes.quickLivePitchText.textContent,/A3/);
 assert.equal(nodes.quickLiveHz.textContent,'220.0 Hz / 0.0 cent（目安）');
 assert.equal(hosts[0][0],'quick');assert.deepEqual(draws[0].slice(0,3),[nodes.quickLiveGraph,5,220]);assert.equal(draws[0][4],false);
 assert.equal(draws[0][3]({f:220,q:.94}),false);assert.equal(draws[0][3]({f:220,q:.95}),true);
 a.graph(0);a.graph(74);assert.equal(draws.length,2);a.graph(75);assert.equal(draws.length,3);

 a.observe({f:440,q:.96});assert.match(nodes.quickLivePitchText.textContent,/A4/);
 for(const q of [.8,.949999,NaN,Infinity,undefined,1.01]){
  assert.equal(a.supported({f:220,q}),false);a.observe({f:220,q});
  assert.match(nodes.quickLivePitchText.textContent,/はっきり測れません.*録音は続けられます/);
  assert.doesNotMatch(nodes.quickLivePitchText.textContent,/A3|A4/);assert.equal(nodes.quickLiveHz.textContent,'— Hz / — cent');
 }
 for(const q of [.95,.951,1]){
  assert.equal(a.supported({f:220,q}),true);a.observe({f:220,q});assert.match(nodes.quickLivePitchText.textContent,/A3/);
 }
 for(const f of [0,-1,NaN,Infinity])assert.equal(a.supported({f,q:1}),false);

 a.observe(null);assert.match(nodes.quickLivePitchText.textContent,/確認中/);
 a.end();assert.equal(nodes.quickLivePitchPanel.hidden,true);a.observe({f:220,q:.99});assert.match(nodes.quickLivePitchText.textContent,/確認中/);
 assert.equal(nodes.quickLiveHz.textContent,'— Hz / — cent');const nDraws=draws.length;a.graph(900);assert.equal(draws.length,nDraws);
 for(const prefix of ['quickPair','quickPeriodic']){
  a.begin(true,null,prefix);assert.equal(a.mode(),'visible');assert.equal(hosts.at(-1)[0],prefix);
  a.observe({f:220,q:.98});assert.match(nodes.quickLivePitchText.textContent,/今の音：A3/);assert.doesNotMatch(nodes.quickLivePitchText.textContent,/目標/);
  assert.match(nodes.quickLiveHz.textContent,/220.0 Hz/);a.end();
 }

}
console.log('PASS optional quick live pitch: accepted coarse values only, current label, low support, missing pitch, stop and hidden mode');

// Result graphs do not interpolate through absent or recovered frames,
// alter measurements, or pretend that a missing observation is a bad note.
{
 const {draw,bands,seek,pointer,starts}=new Function('midi','name','quickGlideEndpointWindows','quickPeriodicOptions',between('function quickReviewBand(','function renderQuickReviewGraph(')+'\nreturn {draw:drawQuickReviewGraph,bands:quickReviewGraphBands,seek:quickReviewSeekPosition,pointer:quickReviewPointerTime,starts:quickReviewStartChoices};')(hz=>69+12*Math.log2(hz/440),n=>String(n),glideWindows,periodicOptions);
 const calls=[],graphContext=new Proxy({},{
  get(o,k){return o[k]??((...args)=>calls.push([k,o.strokeStyle,o.fillStyle,...args]))},
  set(o,k,v){o[k]=v;return true}
 });
 const c={clientWidth:240,getContext:()=>graphContext,getBoundingClientRect:()=>({left:12,top:18,width:120,height:110})};
 const a={duration:.1,sampleRate:1000,hopSamples:10,frames:[
  {t:0,f:220},{t:.01,f:220},{t:.02,f:0},{t:.03,f:220},{t:.04,f:220,gapRecoveryHz:220},
  {t:.05,f:220},{t:.06,f:220},{t:.09,f:220},{t:.1,f:Infinity},{t:.11,f:220}
 ]},before=JSON.stringify(a);
 const r=draw(c,a);
 assert.deepEqual(r,{count:7,recovered:1,duration:.1});assert.equal(JSON.stringify(a),before);
 assert.equal(c.width,240);assert.equal(c.height,220);
 // CSS-scaled pointer maps only the plot, not the labels or margins.
 assert.equal(pointer(c,{clientX:12+20+48,clientY:18+50},4),2);
 for(const event of [{clientX:12+19,clientY:80},{clientX:12+117,clientY:80},{clientX:80,clientY:20},{clientX:80,clientY:120},{clientX:NaN,clientY:80}])
  assert.equal(pointer(c,event,4),null);
 assert.equal(seek(4,4),3.95);assert.equal(seek(.03,.03),0);assert.equal(seek(1.235,4),1.24);
 for(const n of [-1,Infinity,NaN,5])assert.equal(seek(n,4),null);
 calls.length=0;
 assert.deepEqual(draw(c,a,[],.03),r);
 const cursor=calls.filter(x=>x[1]==='#ffffff'&&['moveTo','lineTo'].includes(x[0]));
 assert.equal(cursor.length,2);assert.equal(cursor[0][3],40+(240-48)*.03/.1);assert.equal(cursor[0][3],cursor[1][3]);
 calls.length=0;draw(c,a);

 const path=calls.filter(x=>x[1]==='#38bdf8'&&['moveTo','lineTo'].includes(x[0]));
 assert.deepEqual(path.map(x=>x[0]),['moveTo','lineTo','moveTo','moveTo','lineTo','moveTo']);
 assert.equal(calls.filter(x=>x[0]==='fillRect'&&x[2]==='#fde047').length,1);
 assert.deepEqual(draw(c,{...a,frames:[{t:0,f:0},{t:.02,f:NaN}]}),{count:0,recovered:0,duration:.1});
 assert.equal(draw(c,{...a,hopSamples:0}),null);
 assert.equal(draw(c,{...a,duration:0}),null);
 calls.length=0;
 assert.deepEqual(draw(c,a,[{start_s:.01,end_s:.08,kind:'scope'},{start_s:.03,end_s:.04,kind:'edge'},{start_s:-1,end_s:2,kind:'scope'}]),r);
 assert.equal(calls.filter(x=>x[0]==='fillRect'&&x[2]==='#a78bfa40').length,1);
 assert.equal(calls.filter(x=>x[0]==='strokeRect'&&x[1]==='#a7f3d0').length,1);
 const range=(start_s,end_s,kind='scope')=>({start_s,end_s,kind});
 const m={task:range(.02,.09)},b={...a,targetPractice:m};
 assert.deepEqual(bands('quick',{analysis:b,measurement:m}),[range(.02,.09)]);
 assert.deepEqual(bands('quick',{analysis:b,measurement:{...m}}),[]);
 const q={mode:'glide',analysis:g,selection:gSel,snapshot:gSnap,endpoints:ends};
 const gb=bands('quickPair',q);assert.deepEqual(gb,[range(gSel.range.start_s,gSel.range.end_s),...glideWindows(g,gSel).map(w=>range(w.start_s,w.end_s,'edge'))]);
 const gapOnly=bands('quickPair',{mode:'glide',analysis:ga,selection:gs,snapshot:null,endpoints:ge});
 assert.deepEqual(gapOnly,glideWindows(ga,gs).map(w=>range(w.start_s,w.end_s,'edge')));
 assert.deepEqual(bands('quickPair',{...q,endpoints:[null,null],snapshot:null}),[]);
 const t={first:range(.01,.03),second:range(.05,.09),phase:'whole'},interval={task:t},ia={...a,targetIntervalPractice:interval};
 const pair={mode:'interval',analysis:ia,measurement:interval,selection:{reason:'selected',ranges:[t.first,t.second]}};
 assert.deepEqual(bands('quickPair',pair),[range(.01,.03),range(.05,.09)]);
 assert.deepEqual(bands('quickPair',{...pair,measurement:{...interval}}),[]);
 const pm={},pa={...a,periodicCycleDetail:pm},pr=range(.01,.08);
 const pq={analysis:pa,measurement:pm,selection:{reason:'selected',range:pr},snapshot:pr};
 assert.deepEqual(bands('quickPeriodic',pq),[pr]);
 assert.deepEqual(bands('quickPeriodic',{...pq,selection:{reason:'multiple'}}),[]);
 assert.deepEqual(bands('quickPeriodic',{...pq,snapshot:range(.02,.08)}),[]);
 assert.deepEqual(starts('quick',{analysis:b,measurement:m}),[{position:.02,label:'調べた範囲の先頭（約 0.02秒）'}]);
 assert.deepEqual(starts('quick',{analysis:b,measurement:{...m}}),[]);
 assert.deepEqual(starts('quickPair',pair).map(v=>v.position),[.01,.05]);
 assert.match(starts('quickPair',pair)[1].label,/2音目の範囲/);
 assert.deepEqual(starts('quickPair',q).map(v=>v.position),[seek(gSel.range.start_s,g.duration)]);
 const edgeQ={mode:'glide',analysis:ga,selection:gs,snapshot:null,endpoints:ge};
 assert.deepEqual(starts('quickPair',edgeQ).map(v=>v.position),gapOnly.map(v=>seek(v.start_s,ga.duration)));
 assert.ok(starts('quickPair',edgeQ).every(v=>/端の参考範囲/.test(v.label)));
 assert.deepEqual(starts('quickPeriodic',pq).map(v=>v.position),[.01]);
 const candidateQ={selection:{reason:'multiple'},analysis:{duration:5,periodicMotion:[
  {start_s:2.7,end_s:4.1,rate_hz:7.5,depth_cent:45},{start_s:.2,end_s:1.8,rate_hz:4.5,depth_cent:60},
  {start_s:4.5,end_s:6,rate_hz:4,depth_cent:60}
 ]}};
 const cBefore=JSON.stringify(candidateQ),choices=starts('quickPeriodic',candidateQ);
 assert.deepEqual(choices.map(v=>v.position),[.2,2.7]);
 assert.match(choices[0].label,/揺れ候補1/);assert.match(choices[1].label,/揺れ候補2/);
 assert.equal(JSON.stringify(candidateQ),cBefore);
 assert.deepEqual(starts('quickPeriodic',{...candidateQ,selection:{reason:'none'}}),[]);
 assert.deepEqual(starts('quick',{analysis:{...a,targetPractice:{task:range(.09,.10)}},measurement:null}),[]);
 console.log('PASS current review starts: exact scope and independent edge references, explicitly unselected original periodic candidates, no analysis mutation');

 console.log('PASS read-only simple review graph: whole recording, missing estimates break paths, recovered estimates distinct, no measurement mutation');
}

// Refuse mismatched or unseekable audio; an infinite native duration is
// valid only when the exact selected position is inside a seekable range.
{
 const canSeek=new Function(between('function quickAudioCanSeek(','async function quickListenRecording(')+'\nreturn quickAudioCanSeek;')();
 const source='blob:current',audio={src:source,currentSrc:source,readyState:1,duration:Infinity,seekable:{length:2,start:i=>[0,3][i],end:i=>[2,5][i]}};
 assert.equal(canSeek(audio,1.2,source),true);assert.equal(canSeek(audio,4.99,source),true);
 for(const n of [NaN,-1,2,2.1,5,Infinity])assert.equal(canSeek(audio,n,source),false);
 for(const bad of [{currentSrc:'blob:prior'},{src:'blob:prior'},{readyState:0},{duration:1},{seekable:{length:0}},{seekable:null}])
  assert.equal(canSeek({...audio,...bad},1.2,source),false);
 console.log('PASS selected playback position and native seek support guards');
}

// Recorded reference notes must be the validated recorded plan, not
// the edited next-trial input, guessed pitches, or a post-recording goal.
{
 const tones=new Function('parseNote',between('// BEGIN QUICK RESULT TONE','// END QUICK RESULT TONE')+'\nreturn quickResultToneChoices;')(n=>{
  if(n==='A3')return 220;if(n==='A4')return 440;throw Error('unknown note');
 });
 const plan={target_note:'A3',target_hz:220,intent:'direct',measurement:'declared-practice-plan-v1',tuning_a4_hz:440,declared_before_recording:true},q={note:'A3',analysis:{practicePlan:{...plan}}};
 assert.deepEqual(tones('single',q,plan),[{note:'A3',hz:220}]);
 assert.deepEqual(tones('single',{...q,note:'A4'},plan),[]);
 for(const p of [{...plan,target_hz:440},{...plan,target_note:'A4',target_hz:440},{...plan,declared_before_recording:false},{...plan,tuning_a4_hz:442},{...plan,intent:'vibrato'}])
  assert.deepEqual(tones('single',q,p),[]);
 const periodic={...plan,intent:'vibrato'},pq={note:'A3',analysis:{practicePlan:{...periodic}}};
 assert.deepEqual(tones('periodic',pq,periodic),[{note:'A3',hz:220}]);
 assert.deepEqual(tones('single',pq,periodic),[]);
 const pair={first_note:'A3',first_target_hz:220,second_note:'A4',second_target_hz:440,measurement:'declared-interval-plan-v1',tuning_a4_hz:440,declared_before_recording:true};
 const iq={mode:'interval',plan:pair,analysis:{intervalPracticePlan:{...pair}}};
 assert.deepEqual(tones('interval',iq,pair),[{note:'A3',hz:220},{note:'A4',hz:440}]);
 assert.deepEqual(tones('interval',iq,{...pair}),[]);
 assert.deepEqual(tones('interval',{...iq,analysis:{intervalPracticePlan:{...pair,second_target_hz:220}}},pair),[]);
 const glide={first_note:'A3',second_note:'A4'},gq={mode:'glide',plan:glide,analysis:{},prospective:true};
 assert.deepEqual(tones('glide',gq,glide),[{note:'A3',hz:220},{note:'A4',hz:440}]);
 assert.deepEqual(tones('glide',{...gq,prospective:false},glide),[]);
 assert.deepEqual(tones('glide',gq,{...glide}),[]);
 assert.deepEqual(tones('glide',gq,null),[]);
 console.log('PASS recorded reference choices: prospective identity, captured plan, finite supported frequencies, no guessed input');
}


// The advanced graph uses the same intrinsic plot margins for drawing and
// seeking. Include fractional CSS scaling, a 280-pixel intrinsic minimum,
// zoomed tail ranges, and taps on axes/outside the plot.
{
 const source=between('// BEGIN OFFLINE GRAPH SEEK','// END OFFLINE GRAPH SEEK');
 const seek=new Function(source+'\nreturn offlineGraphPointerTime;')();
 let cases=0;
 for(const cssWidth of [240,256,280,320,640,257.5])for(const cssHeight of [180,300,450]){
  const r={left:17.3,top:131.2,width:cssWidth,height:cssHeight},canvas={width:Math.max(280,Math.round(cssWidth)),height:300,getBoundingClientRect:()=>r};
  const event=(x,y)=>({clientX:r.left+x*r.width/canvas.width,clientY:r.top+y*r.height/canvas.height});
  for(const duration of [3,30,60])for(const viewSpan of [0,3,10,30])for(const start of [0,11,duration-2,duration+1]){
   const span=Math.min(duration,viewSpan||duration),begin=Math.max(0,Math.min(start,duration-span));
   for(const fraction of [0,.25,.5,.75,1]){
    const t=seek(canvas,event(40+(canvas.width-45)*fraction,100),duration,start,viewSpan);
    assert.ok(Number.isFinite(t)&&Math.abs(t-(begin+span*fraction))<1e-8);cases++;
   }
  }
  for(const [x,y] of [[5,100],[canvas.width-1,100],[80,281],[80,-1]])assert.equal(seek(canvas,event(x,y),60,57,3),null);
  for(const invalid of [0,NaN,Infinity])assert.equal(seek(canvas,event(100,100),invalid,0,0),null);
  assert.equal(seek(canvas,{clientX:NaN,clientY:100},60,0,0),null);
 }
 const seekHandler=between("$('offlineGraph').onclick=e=>","$('offlineRun').onclick");
 const canvas={width:280,height:300,getBoundingClientRect:()=>({left:16,top:20,width:256,height:300})},audio={src:'blob:fixture',currentTime:0};
 let draws=0,stops=0;
 new Function('$','offlineResult','detailSpan','detailStart','drawOffline','clipState','stopClip',source+'\n'+seekHandler)(id=>id==='offlineGraph'?canvas:id==='detailAudio'?audio:{clipReady:true},{duration:60},3,57,()=>draws++,{},()=>stops++);
 canvas.onclick({currentTarget:canvas,clientX:16+(40+(280-45)*.25)*256/280,clientY:100});
 assert.equal(audio.currentTime,57.75);assert.equal(draws,1);assert.equal(stops,1);
 canvas.onclick({currentTarget:canvas,clientX:18,clientY:100});
 assert.equal(audio.currentTime,57.75);assert.equal(draws,1);assert.equal(stops,1);
 console.log('PASS detailed graph seek: '+cases+' intrinsic/CSS positions, zoomed range, ignored axes and valid stop only');
}
