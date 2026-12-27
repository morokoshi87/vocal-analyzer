'use strict';
const assert=require('node:assert/strict');
const {octaveLocalEvidence:e,octaveSupported:s,octaveScanSchedule:plan,detectOctaveAlternatives:d,detectOctaveAlternativesAsync:da}=require('./octave-alternative-probe.cjs');
const sr=12000,N=sr*2;
let seed=0xab324164;const rand=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296};
const near=(a,b,t)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
let tested=0;
for(const f of [43,55,73,100,180,270,400,650,950]){
 for(const amp of [0,.07,.16,.24,.4,1]){
  const phi=rand()*6.28,theta=rand()*6.28;
  const x=Float32Array.from({length:N},(_,i)=>.15*(Math.sin(2*Math.PI*2*f*i/sr+phi)+amp*Math.sin(2*Math.PI*f*i/sr+theta))+.0001*(2*rand()-1));
  for(const offset of [-25,0,25]){
   const p=e(x,sr,1,f*2**(offset/1200));assert.ok(p);assert.ok(p.long_corr>.98,JSON.stringify(p));
   near(p.odd_energy_fraction,amp*amp/(1+amp*amp),f<=650?.016:.03);near(p.half_corr,(1-amp*amp)/(1+amp*amp),.045);
   if(amp===0||amp===.07||amp===1)assert.equal(s(p),false,JSON.stringify(p));
   if(amp===.16||amp===.24)assert.equal(s(p),true,JSON.stringify(p));
   tested++;
  }
 }
}
const tone=(f,a=0)=>Float32Array.from({length:N},(_,i)=>.18*(Math.sin(2*Math.PI*f*i/sr)+a*Math.sin(Math.PI*f*i/sr+.2)));
const frames=(f)=>Array.from({length:200},(_,i)=>({t:i/100,f}));
for(const f of [100,220,440,880]){
 assert.equal(d(tone(f),sr,frames(f)).events.length,0);
 const mixed=tone(f,.24),high=d(mixed,sr,frames(f)),low=d(mixed,sr,frames(f/2),.01,['lower','upper']);
 assert.equal(high.events.length,1,JSON.stringify(high));assert.equal(high.events[0].direction,'lower');
 assert.equal(d(mixed,sr,frames(f/2)).events.length,0,'upper-strong normal long-period measurements are not displayed as alerts');
 assert.equal(low.events.length,1,JSON.stringify(low));assert.equal(low.events[0].direction,'upper');
 near(high.events[0].lower_hz,f/2,2);near(low.events[0].upper_hz,f,4);
 assert.equal(d(mixed,sr,frames(f).map(q=>q.t>=.4&&q.t<1.5?{...q,f:null}:q)).events.length,2);
 const short=frames(f).map(q=>q.t>.9&&q.t<1.05?q:{...q,f:null});
 assert.equal(d(mixed,sr,short).events.length,0);
}
assert.equal(e(tone(220),sr,.001,110),null);
assert.equal(e(new Float32Array(N),sr,1,110),null);
const noise=Float32Array.from({length:N},()=>.04*(2*rand()-1));
assert.equal(d(noise,sr,frames(220)).events.length,0);
assert.throws(()=>plan([{t:0},{t:0}]));
assert.throws(()=>e(tone(220),sr,1,20));
(async()=>{
const x=tone(220,.24),f=frames(220),progress=[];
assert.deepEqual(await da(x,sr,f,.01,x=>progress.push(x)),d(x,sr,f));assert.equal(progress.at(-1),1);
console.log('PASS octave alternative waveform: '+tested+' known mixtures, pure controls, direction, duration, gaps, async equality');
})().catch(err=>{console.error(err);process.exitCode=1});
