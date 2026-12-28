'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);assert.ok(x>=0&&y>x);return html.slice(x,y)};
const {clipTargetSnapshot:snapshot,clipTargetPairStatus:pair,measureTargetPractice:measure}=new Function([
 between('// BEGIN TARGET PRACTICE','// END TARGET PRACTICE'),
 between('function historyEstimator(','function newHistoryEntry('),
 between('function octaveOverlap(','function formatOctaveNotice('),
 between('// BEGIN CLIP TARGET SNAPSHOT','// END CLIP TARGET SNAPSHOT'),
 'return {clipTargetSnapshot,clipTargetPairStatus,measureTargetPractice};'
].join('\n'))();
const cfg={algorithm:'centered-yin-v7-rapid-gap-evidence',sampleRate:12000,hopSamples:120,sensitivity:.005};
const task={target_hz:220,intent:'steady',start_s:.2,end_s:1.2,hop_s:.01};
const range=t=>({start_s:t.start_s,end_s:t.end_s,duration_s:t.end_s-t.start_s});
const analytic=(cent=0)=>Array.from({length:201},(_,i)=>({t:i/100,f:220*2**((typeof cent==='function'?cent(i):cent)/1200)}));
const analysis=(frames=analytic(),t=task,over={})=>({...cfg,targetPractice:measure(frames,t),...over});
const take=(frames,t=task,over)=>snapshot(analysis(frames,t,over),range(t));
const a=take(analytic(30)),b=take(analytic(-20),{...task,start_s:.4,end_s:1.4});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);
near(a.center_cent,30);near(a.abs_cent,30);near(a.width_cent,0);near(b.center_cent,-20);near(b.abs_cent,20);
assert.equal(pair(a,b),'same');assert.ok(Object.isFrozen(a));assert.ok(!Object.values(a).some(v=>typeof v==='object'));
const differentIntent=take(analytic(),{...task,intent:'vibrato'});
const differentTarget=take(analytic(),{...task,target_hz:230});
const differentEstimator=take(analytic(),task,{sensitivity:.003});
const newEstimator=take(analytic(),task,{algorithm:'centered-yin-v8-octave-continuity'});
assert.equal(pair(a,newEstimator),'different');
const differentPlan=take(analytic(),task,{practicePlan:{declared_before_recording:true,target_hz:220,intent:'steady',tuning_a4_hz:440}});
for(const x of [differentIntent,differentTarget,differentEstimator,differentPlan,take(analytic(),{...task,end_s:1.3})])assert.equal(pair(a,x),'different');
assert.equal(pair(a,take(analytic(),{...task,end_s:1.21})),'same'); // within one hop
assert.equal(pair(a,take(analytic(),{...task,end_s:1.211})),'different');
assert.equal(pair(a,null),'missing');assert.equal(snapshot(analysis(),{...range(task),end_s:1.1}),null);
assert.equal(snapshot({...analysis(),targetPractice:undefined},range(task)),null);
assert.equal(snapshot(analysis(),{...range(task),start_s:NaN}),null);
assert.equal(snapshot(analysis(analytic(),task,{sampleRate:24000}),range(task)),null);
const blocked=analytic().map((p,i)=>i>=45&&i<75?{...p,f:null}:p);
const insufficient=analytic().map((p,i)=>i>=30&&i<105?{...p,f:null}:p);
const recovered=analytic().map((p,i)=>i===60?{...p,gapRecoveryHz:220}:p);
const alternatives={events:[{start_s:.5,end_s:.7,direction:'lower'}]};
const outsideAlternatives={events:[{start_s:1.3,end_s:1.6,direction:'lower'}]};
const held=[take(blocked),take(insufficient),take(recovered),take(analytic(i=>i<70?0:1200)),take(analytic(1200)),take(analytic(-1200)),take(analytic(),task,{octaveAlternatives:alternatives}),take(analytic(),task,{higherHarmonicAlternatives:alternatives}),take(analytic(),task,{octaveAlternatives:null})];
for(const x of held){assert.equal(x.uncertain,true);assert.equal(pair(a,x),'held')}
assert.match(held[0].warning,/検出率80%未満/);assert.match(held.at(-1).warning,/参考計測を取得できず/);assert.match(take(analytic(1200)).warning,/目標との差が大きい/);
near(held[0].coverage_pct,70);assert.equal(held[0].measured,true);assert.equal(held[1].measured,false);assert.equal(held[1].center_cent,null);
assert.equal(pair(a,take(analytic(),task,{octaveAlternatives:outsideAlternatives})),'same');
const frozen=analysis(analytic(12)),save=snapshot(frozen,range(task));frozen.targetPractice.whole.signed_median_cent=99;near(save.center_cent,12);
assert.deepEqual(Object.keys(save).sort(),['target_hz','intent','hop_s','duration_s','estimator','prospective','coverage_pct','measured','center_cent','abs_cent','width_cent','uncertain','warning'].sort());
console.log('PASS A/B scalar snapshot: known center/error/width, exact selection, condition mismatches, missing support, recovery, large jumps and alternatives held; immutable aggregate only');
