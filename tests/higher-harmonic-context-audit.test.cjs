'use strict';
const assert=require('node:assert/strict'),{RULES,segments,select,fresh,evaluate}=require('./higher-harmonic-context-audit.cjs');
const make=(a,b,f=1000)=>Array.from({length:150},(_,i)=>({t:i*.01,f:i<a||i>=b?200:f,q:.99}));
const cand=f=>({f,candidate:f,k:5,q:.99,peak:.02});
const rawAt=(a,b)=>Array.from({length:150},(_,i)=>i>=a&&i<b?cand(200):null);
const rule=k=>RULES.find(r=>r.key===k);
function check(frames,raw,expected){
 const runs=segments(frames,raw);
 const before=JSON.stringify([frames,raw,runs]);
 for(const key of ['current','one_anchor','long_one_anchor','no_anchor','long_no_anchor']){
  const x=select(frames,raw,runs,rule(key),.01,1.5);
  assert.equal(x.chosen.filter(Boolean).length,expected[key]??0,key);
  assert.equal(x.events.reduce((n,e)=>n+e.frame_count,0),expected[key]??0);
 }
 assert.equal(JSON.stringify([frames,raw,runs]),before);
}
check(make(50,68),rawAt(50,68),{current:18,one_anchor:18,long_one_anchor:18,no_anchor:18,long_no_anchor:18});
const noAfter=make(50,150);
check(noAfter,rawAt(50,68),{one_anchor:18,long_one_anchor:18,no_anchor:18,long_no_anchor:18});
check(make(0,150),rawAt(50,68),{no_anchor:18,long_no_anchor:18});
check(make(50,54),rawAt(50,54),{});
check(make(50,55),rawAt(50,55),{current:5,one_anchor:5,no_anchor:5});
const split=rawAt(50,61);split[55]=null;
check(make(50,61),split,{current:10,one_anchor:10,no_anchor:10}); // 2 distinct 5-frame runs with anchors
const phase=rawAt(50,60);phase[54]={...phase[54],k:4};phase[55]=null;
assert.deepEqual(segments(make(50,60),phase).map(x=>x.j-x.i),[4,1,4]);
const gap=make(50,68);for(let i=59;i<gap.length;i++)gap[i].t+=.02;
assert.deepEqual(segments(gap,rawAt(50,68)).map(x=>x.j-x.i),[9,9]);
const guarded=make(50,68);for(let i=68;i<guarded.length;i++)guarded[i].gapRecoveryHz=200;
check(guarded,rawAt(50,68),{one_anchor:18,long_one_anchor:18,no_anchor:18,long_no_anchor:18});
const sr=12000,f=205,d=.9;
function pcm(mixed){return Float32Array.from({length:sr*d},(_,i)=>{
 const t=i/sr,ph=2*Math.PI*f*t,blend=Math.max(0,Math.min(1,(t-.31)/.02,(.59-t)/.02));
 return .17*((1-blend)*Math.sin(ph)+blend*(Math.sin(5*ph+.4)+(mixed?.24*Math.sin(4*ph+.8):0)));
})}
for(const mixed of [false,true]){
 const a=fresh();evaluate(pcm(mixed),sr,t=>t>=.35&&t<=.55?(mixed?f:f*5):null,f,a);
 assert.equal(a.recordings,1);
 assert.equal(a.rules.current.baselineSupported,a.rules.current.alternativeSupported);
 assert.equal(a.rules.current.supportLost,0);assert.equal(a.rules.current.supportGained,0);
 assert.equal(a.rules.current.refNearCurrent+a.rules.current.refLarge+a.rules.current.midDifference,a.rules.current.refKnown);
 if(mixed){assert.ok(a.rules.current.largeCandidateNearRef>0)}
 else for(const r of Object.values(a.rules))assert.equal(r.refNearCurrent,0);
}
console.log('PASS higher harmonic context audit: raw groups, anchors, boundaries, gap recovery, known harmonic/true high PCM, no mutation and current-rule parity');
