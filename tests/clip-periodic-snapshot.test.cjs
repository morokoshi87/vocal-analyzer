'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);assert.ok(x>=0&&y>x);return html.slice(x,y)};
const {clipPeriodicSnapshot:snapshot,clipPeriodicPairStatus:pair,measurePeriodicCycles:measure,measurePeriodicPractice:practice}=new Function([
 between('// BEGIN PERIODIC CYCLE\n','// END PERIODIC CYCLE\n'),
 between('// BEGIN PERIODIC PRACTICE\n','// END PERIODIC PRACTICE\n'),
 between('function historyEstimator(','function newHistoryEntry('),
 between('// BEGIN CLIP PERIODIC SNAPSHOT','// END CLIP PERIODIC SNAPSHOT'),
 'return {clipPeriodicSnapshot,clipPeriodicPairStatus,measurePeriodicCycles,measurePeriodicPractice};'
].join('\n'))();
const cfg={duration:4,algorithm:'centered-yin-v7-rapid-gap-evidence',sampleRate:12000,hopSamples:120,sensitivity:.005,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]}};
const frames=(rate=5,width=100)=>Array.from({length:401},(_,i)=>({t:i/100,f:220*2**(width/2*Math.sin(2*Math.PI*rate*i/100)/1200)}));
const make=(rate=5,width=100,start=.2,end=3.8,points=frames(rate,width),over={})=>({...cfg,...over,periodicCycleDetail:measure(points,{start_s:start,end_s:end,rate_hz:rate,depth_cent:width})});
const range=a=>{const w=a.periodicCycleDetail.window;return {start_s:w.start_s,end_s:w.end_s,duration_s:w.end_s-w.start_s}};
const take=a=>snapshot(a,range(a));
const a=make(),s=take(a);assert.ok(s);assert.equal(s.warning,'');assert.equal(s.start_s,.2);assert.equal(s.end_s,3.8);assert.equal(s.recording_duration_s,4);assert.ok(Object.isFrozen(s)&&Object.isFrozen(s.crest)&&Object.isFrozen(s.trough));
for(const basis of [s.crest,s.trough]){assert.ok(basis.count>14);assert.ok(basis.support_pct>80);assert.ok(Math.abs(basis.rate_hz-5)<.01);assert.ok(Math.abs(basis.observed_width_cent-100)<3);assert.equal(basis.fast_width,0)}
assert.equal(pair(s,take(make(5.2,150))),'same');
assert.equal(pair(s,take(make(5,100,.3,3.9))),'same');
assert.equal(pair(s,take(make(5,100,.2,3.81))),'same');
assert.equal(pair(s,take(make(5,100,.2,3.811))),'different');
assert.equal(pair(s,take(make(5,100,.2,3.8,frames(),{sensitivity:.003}))),'different');
assert.equal(snapshot(a,{...range(a),start_s:.201}),null);
assert.equal(snapshot(a,{...range(a),end_s:NaN}),null);
assert.equal(snapshot(a,{...range(a),duration_s:0}),null);
assert.equal(snapshot({...a,periodicCycleDetail:null},range(a)),null);
assert.equal(snapshot({...a,duration:3},range(a)),null);assert.equal(snapshot({...a,duration:undefined},range(a)),null);
assert.equal(pair(s,null),'missing');
const fast=take(make(8,140));assert.ok(fast.crest.count>20);assert.equal(fast.crest.fast_width,fast.crest.count);assert.equal(fast.trough.fast_width,fast.trough.count);
const empty=take(make(5,100,.2,3.8,[]));assert.equal(empty.crest.observed_width_cent,null);assert.equal(empty.crest.count,0);assert.equal(pair(s,empty),'held');
const sparse=take(make(5,100,.2,3.8,frames().filter(x=>x.t<1)));assert.match(sparse.warning,/支持時間/);
const recovered=take(make(5,100,.2,3.8,frames().map(x=>x.t===1?{...x,gapRecoveryHz:x.f}:x)));assert.match(recovered.warning,/急変補正/);assert.equal(pair(s,recovered),'held');
for(const over of [{octaveAlternatives:null},{higherHarmonicAlternatives:undefined},{octaveAlternatives:{events:[{start_s:1,end_s:1.3}]}},{higherHarmonicAlternatives:{events:[{start_s:1,end_s:1.3}]}}])assert.equal(pair(s,take(make(5,100,.2,3.8,frames(),over))),'held');
const target={rate_hz:{min:4,max:6},extent_cent:{min:50,max:150}};
const withTarget=(target,prospective)=>{const q=make();q.periodicCycleDetail.practiceTarget=practice(q.periodicCycleDetail,target,prospective?{measurement:'declared-periodic-plan-v1',target,declared_before_recording:true}:null,q.octaveAlternatives);return q};
const targetA=take(withTarget(target,true)),targetB=take(withTarget(target,false));
assert.equal(pair(targetA,targetB),'different');assert.equal(pair(targetB,s),'different');assert.equal(pair(targetB,take(withTarget({...target,rate_hz:{min:3,max:7}},false))),'different');
assert.equal(pair(targetA,take(withTarget(target,true))),'same');
const invalid=withTarget(target,true);invalid.periodicCycleDetail.practiceTarget.window.end_s-=.01;assert.equal(take(invalid),null);
a.periodicCycleDetail.crest_to_crest.rate_hz.median=99;assert.ok(s.crest.rate_hz<6);
assert.deepEqual(Object.keys(s.crest).sort(),['count','support_pct','rate_hz','observed_width_cent','recovered','fast_width'].sort());
assert.ok(!JSON.stringify(s).includes('"cycles"'));assert.ok(!JSON.stringify(s).includes('"frames"'));
console.log('PASS periodic A/B: exact interval, separate complete-cycle bases, explicit target/origin, held support and alternatives, fast width flags, immutable aggregate only');
