'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);assert.ok(x>=0&&y>x);return html.slice(x,y)};
const {clipIntervalSnapshot:snapshot,clipIntervalPairStatus:pair,clipIntervalWindow:window,measureIntervalPractice:measure}=new Function([
 between('// BEGIN TARGET PRACTICE','// END TARGET PRACTICE'),
 between('// BEGIN INTERVAL PRACTICE\n','// END INTERVAL PRACTICE\n'),
 between('function historyEstimator(','function newHistoryEntry('),
 between('// BEGIN CLIP INTERVAL SNAPSHOT','// END CLIP INTERVAL SNAPSHOT'),
 'return {clipIntervalSnapshot,clipIntervalPairStatus,clipIntervalWindow,measureIntervalPractice};'
].join('\n'))();
const cfg={duration:3,algorithm:'centered-yin-v7-rapid-gap-evidence',sampleRate:12000,hopSamples:120,sensitivity:.005,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]},periodicMotion:[]};
const task={first:{target_hz:220,start_s:.2,end_s:1.0},second:{target_hz:330,start_s:1.6,end_s:2.4},duration_s:3,hop_s:.01,phase:'whole'};
const frames=(e1=0,e2=0,shift=0)=>Array.from({length:301},(_,i)=>({t:i/100,f:i/100<1.3+shift?220*2**(e1/1200):330*2**(e2/1200)}));
const make=(points=frames(),t=task,over={})=>{const a={...cfg,...over};a.targetIntervalPractice=measure(points,t,a.octaveAlternatives,a.periodicMotion);return a};
const range=a=>{const w=window(a);return {...w,duration_s:w.end_s-w.start_s}};
const take=a=>snapshot(a,range(a)),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);
const a=make(frames(30,-20)),s=take(a);assert.ok(s&&Object.isFrozen(s)&&Object.isFrozen(s.first)&&Object.isFrozen(s.second));assert.equal(s.warning,false);
near(s.first.error_cent,30);near(s.second.error_cent,-20);near(s.interval_error_cent,-50);near(s.gap_s,.6);
const common=take(make(frames(1200,1200)));near(common.interval_error_cent,0);assert.equal(common.common_shift,true);assert.equal(common.warning,true);assert.equal(pair(s,common),'held');
const offset=take(make(frames(35,35)));near(offset.interval_error_cent,0);near(offset.first.error_cent,35);near(offset.second.error_cent,35);assert.equal(pair(s,offset),'same');
const mid=take(make(frames(),{...task,phase:'middle'}));near(mid.start_s,.4);near(mid.end_s,2.2);near(mid.first.duration_s,.4);near(mid.second.duration_s,.4);near(mid.gap_s,1);
assert.equal(pair(s,mid),'different');assert.equal(snapshot(make(frames(),{...task,phase:'middle'}),range(a)),null);
const translate=(d1,d2)=>({...task,first:{...task.first,start_s:task.first.start_s+d1,end_s:task.first.end_s+d1},second:{...task.second,start_s:task.second.start_s+d2,end_s:task.second.end_s+d2}});
assert.equal(pair(s,take(make(frames(0,0,.1),translate(.1,.1)))),'same'); // same durations and gap
assert.equal(pair(s,take(make(frames(),translate(0,.011)))),'different');
assert.equal(pair(s,take(make(frames(),translate(0,.01)))),'same');
assert.equal(pair(s,take(make(frames(),{...task,first:{...task.first,end_s:1.02},second:{...task.second,start_s:1.62}}))),'different');
const plan={measurement:'declared-interval-plan-v1',declared_before_recording:true,tuning_a4_hz:440,first_target_hz:220,second_target_hz:330};
assert.equal(pair(s,take(make(frames(),task,{intervalPracticePlan:plan}))),'different');
assert.equal(pair(s,take(make(frames(),task,{sensitivity:.003}))),'different');
assert.equal(pair(s,take(make(frames(),{...task,second:{...task.second,target_hz:340}}))),'different');
const missing=frames().map(p=>p.t<1.1?{...p,f:null}:p),partial=take(make(missing));assert.equal(partial.first.measured,false);assert.equal(partial.second.measured,true);assert.equal(partial.interval_error_cent,null);assert.equal(pair(s,partial),'held');
const recovered=frames().map(p=>p.t===.6?{...p,gapRecoveryHz:p.f}:p);assert.match(take(make(recovered)).first.warning,/急変補正/);
for(const over of [{octaveAlternatives:null},{higherHarmonicAlternatives:null},{periodicMotion:null},{higherHarmonicAlternatives:{events:[{start_s:.5,end_s:.7}]}},{octaveAlternatives:{events:[{direction:'lower',start_s:1.8,end_s:2.0}]}},{periodicMotion:[{start_s:1.8,end_s:2.0}]}])assert.equal(pair(s,take(make(frames(),task,over))),'held');
// The intervening sound is audible context only. It must not contribute to
// the selected note observations or warnings.
const gap=frames().map(p=>p.t>1.02&&p.t<1.58?{...p,f:900,gapRecoveryHz:900}:p);
const gapEvidence={higherHarmonicAlternatives:{events:[{start_s:1.1,end_s:1.3}]},periodicMotion:[{start_s:1.1,end_s:1.3}]};
const g=take(make(gap,task,gapEvidence));assert.equal(g.warning,false);near(g.interval_error_cent,0);assert.equal(pair(s,g),'same');
assert.equal(snapshot(a,{...range(a),start_s:.21}),null);assert.equal(snapshot(a,{...range(a),duration_s:.1}),null);assert.equal(pair(s,null),'missing');
const stale=make();stale.targetIntervalPractice.first.start_s+=.01;assert.equal(window(stale),null);
a.targetIntervalPractice.first.signed_median_cent=999;near(s.first.error_cent,30);
assert.ok(Object.values(s.first).every(v=>v===null||typeof v!=='object'));assert.ok(!JSON.stringify(s).includes('"frames"'));
console.log('PASS 2-note A/B: exact phase windows, gap heard not measured, separate absolute/relative errors, interval preserved under common shift, condition/coverage holds and immutable aggregate');
