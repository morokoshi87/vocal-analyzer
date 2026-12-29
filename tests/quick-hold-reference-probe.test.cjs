'use strict';
const assert=require('node:assert/strict'),{html}=require('./quick-live-probe-input.cjs');
const {evaluate,fresh}=require('./quick-hold-reference-probe.cjs');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i);return html.slice(i,j)};
const block=k=>between('// BEGIN '+k,'// END '+k);
const app=new Function([block('PRACTICE NEXT FOCUS'),block('SUSTAINED RANGE CORE'),block('QUICK PRACTICE SUPPORT'),
 between('function quickObservedValue(','// A half semitone is a conservative presentation guard'),
 'return {quickNearTime,quickNearTimeText,quickPreviousText}'].join('\n'))();
const target=220,midi=57,hz=c=>target*2**(c/1200);
const make=(frames,duration=frames.length*.01)=>({frames,duration,hopSamples:120,sampleRate:12000,sensitivity:.005,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]}});
const grid=(n,f)=>Array.from({length:n},(_,i)=>({t:(i+.5)*.01,f:f(i)}));
const state=(a,range={start_s:0,end_s:a.duration})=>({analysis:a,measurement:{task:{...range,target_hz:target}},snapshot:{target_hz:target,duration_s:range.end_s-range.start_s,prospective:true,measured:true,uncertain:false,center_cent:0,width_cent:0},note:'A3'});
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,[a,b]);
const separated=make(grid(300,i=>i<100||i>=200?target:hz(70)));
const s=state(separated),before=JSON.stringify(s);close(app.quickNearTime(s),2);assert.equal(JSON.stringify(s),before);
assert.match(app.quickNearTimeText(s),/合計約 2.0 秒.*連続して伸ばした時間ではありません。.*履歴には保存されません/s);
// Same total as two seconds straight, not the one second longest run.
close(app.quickNearTime(state(make(grid(300,i=>i<200?target:hz(70))))),2);
close(app.quickNearTime(state(separated,{start_s:.5,end_s:2.5})),1);
for(const c of [-50,50,-51,51,100])close(app.quickNearTime(state(make(grid(100,()=>hz(c))))),0);
for(const c of [-49.99,49.99,0])close(app.quickNearTime(state(make(grid(100,()=>hz(c))))),1);
const sparse=make(grid(300,i=>i<150?target:null));close(app.quickNearTime(state(sparse)),1.5);
const tiny=make(grid(100,i=>i<3?target:hz(70)));assert.match(app.quickNearTimeText(state(tiny)),/0.1秒未満/);
const longer=make(grid(4000,i=>i<1234?target:hz(70)));close(app.quickNearTime(state(longer)),12.34);
const guarded=make(grid(200,()=>target));guarded.frames[50].gapRecoveryHz=target;guarded.octaveAlternatives.events=[{direction:'lower',start_s:1,end_s:1.2}];guarded.higherHarmonicAlternatives.events=[{start_s:1.1,end_s:1.3}];close(app.quickNearTime(state(guarded)),1.69);
for(const rejected of [
 {...s,captureIssue:'issue'},{...s,proposal:{}},{...s,analysis:{...separated,sensitivity:.0025}},
 {...s,snapshot:{...s.snapshot,prospective:false}},{...s,snapshot:{...s.snapshot,uncertain:true}},
 {...s,snapshot:{...s.snapshot,measured:false}},{...s,measurement:null},{...s,snapshot:{...s.snapshot,duration_s:10}},
 state({...separated,octaveAlternatives:null}),state(make(grid(100,()=>null)))
]){assert.equal(app.quickNearTime(rejected),null);assert.match(app.quickNearTimeText(rejected),/十分に測れたときだけ/)}
assert.equal(app.quickPreviousText({snapshot:s.snapshot},s,'target:near_time'),'');
// Independent oracle: on-target 1+1 vs reference .95+1.05 (equal total,
// different longest); explicit uncertainty rather than inventing a zero.
const q={supported:true,r:{start_s:0,end_s:3,duration_s:3}},out=fresh();
evaluate(separated,q,grid(300,i=>i<95||i>=195?target:hz(70)),midi,50,out);
assert.equal(out.refKnown,1);close(out.maxTotalDifference,0);close(out.maxFullDifference,.05);
evaluate(separated,q,grid(300,i=>i<100?target:null),midi,50,out);assert.equal(out.refUnknown,1);
evaluate(separated,{...q,supported:false},[],midi,50,out);assert.equal(out.n,3);assert.equal(out.supported,2);
console.log('PASS quick near-target time: separated/continuous, midpoint, range, gaps, other periods, unknown, history, independent totals');
// Through the actual F0 estimator: an elementary isolated-note exercise
// with two separated target regions, not a composed or copied melody.
const {analyzePCM}=require('./reanalyze.cjs'),{quick}=require('./quick-residual-support-probe.cjs');
for(const rate of [12000,44100]){
 const pcm=new Float32Array(rate*3);let phase=0;
 for(let i=0;i<pcm.length;i++){const t=i/rate;phase+=2*Math.PI*hz(t>=1&&t<2?100:0)/rate;pcm[i]=.14*Math.sin(phase)+.04*Math.sin(2*phase)}
 const a=analyzePCM(pcm,rate,.005),q=quick(a,target);
 assert.ok(q.supported,q.selected);
 const value=app.quickNearTime({analysis:a,snapshot:{...q.selected,prospective:true},measurement:{task:{...q.r,target_hz:target}}});
 assert.ok(Math.abs(value-2)<.15,value);
}
console.log('PASS actual PCM separated target regions at 12k/44.1k');
