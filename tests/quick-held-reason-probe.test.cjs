'use strict';
// Actual UI text extracted independently of the measurement algorithm.
// Original mathematical tones only; no quality label or personal audio.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {analyzePCM}=require('./reanalyze.cjs'),{quick}=require('./quick-residual-support-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const begin=html.indexOf('function quickHeldReason('),end=html.indexOf('// END QUICK PRACTICE SUPPORT',begin);
assert.ok(begin>=0&&end>begin);
const reason=new Function(html.slice(begin,end)+';return quickHeldReason')();
const flags=[
 ['目標との差が大きい（中央値±600cent以上）','違う高さ'],
 ['幅が広い・跳躍あり','大きな変化'],
 ['別周期候補あり','一つに絞れない'],
 ['急変補正あり','途中に音程を十分に追えなかった']
];
const observation={duration:2,inputSupport:{frame_count:200,counts:{below_gate:40}}};
for(let m=0;m<16;m++)for(const coverage of [false,true])for(const low of [false,true])for(const part of [false,true]){
 const active=flags.filter((_,i)=>m&(1<<i)),warning=[coverage?'検出率80%未満':'',...active.map(f=>f[0])].filter(Boolean).join('、');
 const s={warning,coverage_pct:coverage?60:90,duration_s:part?1.25:2};
 const a={...observation,inputSupport:{frame_count:200,counts:{below_gate:low?40:39}}},raw=JSON.stringify([s,a]);
 const z=reason(s,a);
 assert.ok(z&&z.split('\n').length<=2,JSON.stringify({s,a,z}));
 for(const f of active.slice(0,2))assert.ok(z.includes(f[1]),JSON.stringify({s,z,f}));
 assert.equal(z.includes('音が小さい、または無音'),low,JSON.stringify({s,a,z}));
 assert.equal(z.includes('測れたのは約60%'),coverage);
 if(coverage)assert.ok(z.includes(part?'選んだ区間のうち':'録音のうち'));
 if(low)assert.ok(z.includes(part?'録音全体には':'録音には'));
 if(!active.length&&!coverage)assert.match(z,/情報が足りません/);
 assert.doesNotMatch(z,/不合格|失敗|声が小さすぎ|声を大きく/);
 assert.equal(JSON.stringify([s,a]),raw);
}
for(const c of [-1,201,NaN,40.1]){
 const z=reason({warning:'検出率80%未満',coverage_pct:60},{duration:2,inputSupport:{frame_count:200,counts:{below_gate:c}}});
 assert.doesNotMatch(z,/音が小さい、または無音/);
}
assert.match(reason(null,observation),/情報が足りません/);
let total=0,held=0,lowHeld=0,shown=0;
for(const rate of [44100,48000])for(const kind of ['steady','wrongOctave','jump','drift','wobble','differentNote'])for(const edge of [.2,.38,.55])for(const small of [0,.001,.0047]){
 const duration=2.4;let phase=0;
 const x=Float32Array.from({length:Math.round(duration*rate)},(_,i)=>{
  const t=i/rate,amp=t<edge||t>duration-edge?small:.12;
  const cents=kind==='wrongOctave'?1200:kind==='jump'?(t<1.2?-300:300):kind==='drift'?300*(t-1.2):kind==='wobble'?180*Math.sin(2*Math.PI*5*t):kind==='differentNote'?700:0;
  phase+=2*Math.PI*220*2**(cents/1200)/rate;
  return amp*Math.sin(phase);
 });
 const a=analyzePCM(x,rate,.005),q=quick(a,220);total++;
 if(q.supported)continue;held++;
 const low=a.inputSupport.counts.below_gate/a.inputSupport.frame_count>=.2;
 if(!low)continue;lowHeld++;
 assert.match(q.reason,/測れたのは約.*音が小さい、または無音/s);
 if(kind==='jump')assert.match(q.reason,/大きな変化/);
 else assert.match(q.reason,/違う高さ/);
 assert.equal(q.proposal,null);assert.equal(q.eligible,false);
 assert.ok(q.reason.split('\n').length<=2);
 shown++;
}
assert.deepEqual({total,held,lowHeld,shown},{total:108,held:54,lowHeld:36,shown:36});
console.log('PASS held explanation: 128 combinations, scope and invalid count guards, 108 original signals; all 36 low-input held cases show both cautions');
