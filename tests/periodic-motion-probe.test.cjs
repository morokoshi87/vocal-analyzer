const assert=require('node:assert/strict');
const {fitPeriodicWindow,detectPeriodicMotion}=require('./periodic-motion-probe.cjs');
function frames(fn,duration=2.4,hop=.01){return Array.from({length:Math.round(duration/hop)+1},(_,i)=>{let t=i*hop,c=fn(t,i);return {t,f:c===null?null:220*2**(c/1200)};});}
const cents=rows=>rows.map(p=>({t:p.t,c:1200*Math.log2(p.f/440)}));
const f=fitPeriodicWindow(cents(frames(t=>120*t+57*Math.sin(2*Math.PI*5.6*t),.65)),4.5,10.5);
assert.ok(f.r2>.99999);
assert.ok(Math.abs(f.rate_hz-5.6)<.001&&Math.abs(f.full_extent_cent-114)<.001);
assert.ok(Math.abs(f.center_slope_cent_per_s-120)<.001);

// Analytic signals, deliberately not copies of reference recordings or songs.
// Include slow/shallow, deep, fast and drifting centers.
const cases=[
  [3.2,40,45],[2.8,65,-60],[4.2,30,120],[5.7,365,160],
  [6.3,280,-180],[8.7,48,15],[9.7,360,-35],
];
for(const [rate,width,slope] of cases){
  const x=frames((t,i)=>slope*t+width/2*Math.sin(2*Math.PI*rate*t+.37)+2*Math.sin(i*1.231));
  const a=detectPeriodicMotion(x);
  assert.equal(a.length,1,JSON.stringify({rate,width,a}));
  assert.equal(a[0].type,'周期的音程変動候補');
  assert.ok(Math.abs(a[0].rate_hz-rate)<=.10,JSON.stringify(a));
  assert.ok(Math.abs(a[0].depth_cent-width)<Math.max(4,width*.04),JSON.stringify(a));
  assert.ok(a[0].duration_s>2);
}
const negatives=[
  frames(()=>null),frames(()=>0),frames(t=>95*t),frames(t=>100*Math.min(1,t/.4)),
  frames(t=>t<.9?0:500),frames(t=>[0,150,-80,90,-180,70][Math.min(5,Math.floor(t/.4))]),
  frames(t=>200*Math.exp(-((t-1)**2)/.06)),
  frames((t,i)=>35*Math.sin(i*1.987)+19*Math.sin(i*.73)),
];
for(const a of negatives)assert.deepEqual(detectPeriodicMotion(a),[]);
const g=detectPeriodicMotion(frames(t=>t>.95&&t<1.45?null:80*Math.sin(2*Math.PI*6*t)));
assert.equal(g.length,2);assert.ok(g[0].end_s<=.95&&g[1].start_s>=1.45);
// Two target tones alternating are also periodic acoustically. A waveform-only
// measurement must not claim that either this or a sinusoid is a singing technique.
const trill=detectPeriodicMotion(frames(t=>Math.tanh(4*Math.sin(2*Math.PI*5.5*t))*110));
assert.ok(trill.length);assert.ok(trill.every(e=>e.type==='周期的音程変動候補'));
console.log('PASS periodic motion fit, slow/shallow/deep/fast drift, nonperiodic negatives, silence boundary and ambiguous repeated tones');

// Fixed after initial parameter selection: independent analytic conditions.
// Keep for regression; not an expert technique label or reusable blind evaluation.
let seed=0x6e175b29;
const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
const between=(a,b)=>a+(b-a)*random();
function varied(fn,duration=2.7){
  const base=between(110,540);
  return Array.from({length:Math.round(duration/.01)+1},(_,i)=>({t:i*.01,f:base*2**(fn(i*.01)/1200)}));
}
let extentError=0,rateError=0;
for(let i=0;i<36;i++){
  const rate=between(2.8,9.8),width=between(35,420),slope=between(-170,170),phase=between(0,2*Math.PI),duration=between(1.5,3.3),noise=Math.min(12,width*.10);
  const events=detectPeriodicMotion(varied(t=>slope*t+width/2*Math.sin(rate*2*Math.PI*t+phase)+between(-noise,noise),duration));
  assert.equal(events.length,1);
  extentError+=Math.abs(events[0].depth_cent-width);
  rateError+=Math.abs(events[0].rate_hz-rate);
}
assert.ok(extentError/36<2&&rateError/36<.03);
for(let i=0;i<36;i++){
  const slope=between(-220,220),noise=between(2,25),p=between(.5,1.3),w=between(.12,.4),height=between(-180,180);
  const fn=[t=>slope*t,t=>slope*t+height*Math.exp(-((t-p)**2)/(w*w)),t=>slope*t+height*Math.min(1,Math.max(0,(t-p)/w))][i%3];
  assert.deepEqual(detectPeriodicMotion(varied(t=>fn(t)+between(-noise,noise))),[]);
}
console.log('PASS 36 varied positive and 36 varied nonperiodic analytic regression cases');
