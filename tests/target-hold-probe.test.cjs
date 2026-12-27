const assert=require('node:assert/strict');
const {measureTargetHold:measure}=require('./target-hold-probe.cjs');
const task={target_hz:220,start_s:0,end_s:2,hop_s:.01,tolerance_cent:50,min_hold_s:.2};
const data=(fn,hop=.01)=>Array.from({length:Math.floor(2/hop)+1},(_,i)=>{const t=i*hop,c=fn(t);return {t,f:c===null?null:220*2**(c/1200)}});
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
let r=measure(data(()=>0),task);
assert.equal(r.status,'supported');near(r.first_hold.start_s,0);near(r.last_hold.end_s,2);near(r.in_band_pct_of_voiced,100);
for(const c of [-50,50]){r=measure(data(()=>c),task);near(r.in_band_s,2)}
for(const c of [-1200,-50.1,50.1,1200]){r=measure(data(()=>c),task);assert.equal(r.status,'no_supported_hold');assert.equal(r.first_hold,null);near(r.in_band_s,0)}
r=measure(data(t=>t<.3?null:t<.6?-200:t>=1.7?-250:0),task);
near(r.first_hold.start_s,.595);near(r.last_hold.end_s,1.695);near(r.first_detected_voiced_s,.295);
near(r.first_hold_from_first_detected_s,.3);near(r.after_last_hold_to_last_detected_s,.305);
r=measure(data(t=>t>=.5&&t<.6?0:100),task);
assert.equal(r.first_hold,null);near(r.longest_observed_run.duration_s,.1);
r=measure(data(()=>0).filter(x=>x.t<.9||x.t>1.1),task);
assert.equal(r.qualifying_count,2);near(r.uncovered_s,.21);assert.ok(r.in_band_s<2);near(r.first_hold.end_s,.895);
r=measure(data(t=>t>=.9&&t<=1.1?null:0),task);
assert.equal(r.qualifying_count,2);near(r.uncovered_s,0);near(r.voiced_s,1.79);
r=measure(data(t=>120*Math.sin(2*Math.PI*6*t)),task);
assert.equal(r.status,'no_supported_hold');assert.ok(r.in_band_pct_of_voiced>20);assert.ok(r.in_band_pct_of_voiced<40);
r=measure(data(t=>0).map(p=>({...p,gapRecoveryHz:p.t<1?220:undefined})),task);
near(r.in_band_recovered_s,.995);
r=measure(data(()=>null),task);assert.equal(r.status,'insufficient_voiced_support');assert.equal(r.in_band_pct_of_voiced,null);
r=measure(data(()=>0,.02),{...task,hop_s:.02,start_s:.205,end_s:1.805});near(r.first_hold.start_s,.205);near(r.first_hold.end_s,1.805);
r=measure(data(t=>t<.45?-100:0).filter(p=>p.t<.6||p.t>.70000001),task);
assert.equal(r.qualifying_count,1);near(r.first_hold.start_s,.705);
for(const t of [{target_hz:0},{tolerance_cent:0},{min_hold_s:.001},{end_s:0},{hop_s:.1}])assert.throws(()=>measure(data(()=>0),{...task,...t}));
for(const input of [[{t:0,f:NaN}],[{t:0,f:220},{t:0,f:220}],[{t:-1,f:220}],[{t:0,f:-1}],[null]])assert.throws(()=>measure(input,task));
// All longer UI duration presets are observations, not inferred success.
const sustained=Array.from({length:601},(_,i)=>({t:i/100,f:220}));
for(const h of [.5,1,2,3,5]){
 const long=measure(sustained,{...task,start_s:0,end_s:6,min_hold_s:h});
 assert.equal(long.status,'supported');near(long.first_hold.duration_s,6);
 const interrupted=measure(sustained.map(p=>p.t>=2.4&&p.t<3.6?{...p,f:null}:p),{...task,start_s:0,end_s:6,min_hold_s:h});
 assert.equal(interrupted.status,h===5?'insufficient_voiced_support':h===3?'no_supported_hold':'supported');
 assert.ok(interrupted.longest_observed_run.duration_s<2.5);
}
console.log('target hold: exact support, clip, octave, gaps, brief crossing, periodic, no voice and input checks passed');

// Fixed independent generated PCM for analytic crossing-time validation.
const {analyzePCM}=require('./reanalyze.cjs');
const measureTargetHold=measure;
const sr=24000,duration=1.6;
let seed=0x17ad248e;
const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
let results=[];
for(let i=0;i<36;i++){
  const target=85+rand()*415,depth=130+rand()*270,ramp=.15+rand()*.30,release=.15+rand()*.22;
  const a=.14+rand()*.05,b=a+ramp,c=1.05+rand()*.08,d=c+release,dir=i%2===0?1:-1;
  const cent=t=>t<a?-dir*depth:t<b?-dir*depth*(b-t)/ramp:t<c?0:t<d?-dir*depth*(t-c)/release:-dir*depth;
  const signal=new Float32Array(Math.round(sr*duration));
  let phase=rand()*2*Math.PI;
  for(let j=0;j<signal.length;j++){
    const t=j/sr, f=target*2**(cent(t)/1200);
    phase+=2*Math.PI*f/sr;
    const env=Math.max(0,Math.min(1,(t-.04)/.03,(duration-.05-t)/.03));
    signal[j]=env*.15*(Math.sin(phase)+.27*Math.sin(2*phase+.4)+.13*Math.sin(3*phase+1.2))+.0005*(rand()-.5);
  }
  const x=analyzePCM(signal,sr);
  const task={target_hz:target,start_s:0,end_s:duration,hop_s:x.hopSamples/x.sampleRate,tolerance_cent:50,min_hold_s:.2};
  const r=measureTargetHold(x.frames,task),truthStart=b-ramp*50/depth,truthEnd=c+release*50/depth;
  const first=r.first_hold?.start_s,last=r.last_hold?.end_s;
  results.push({first:first===undefined?null:Math.abs(first-truthStart)*1000,last:last===undefined?null:Math.abs(last-truthEnd)*1000,target,depth,ramp,release,i});
}
assert.equal(results.length,36);
for(const result of results){assert.ok(result.first!==null&&result.first<=15,JSON.stringify(result));assert.ok(result.last!==null&&result.last<=15,JSON.stringify(result))}
console.log('36 independent harmonic PCM target approaches/exits: starts and ends within 15ms of analytic band crossings');
const {compare}=require('./target-hold-compare.cjs');
const aFrames=data(()=>0),bFrames=data(()=>0);
const paired=(a,b)=>({app:{duration:2,hopSamples:100,sampleRate:10000,frames:a},reference:b,target_hz:220});
const meta=compare([paired(aFrames,bFrames),paired(aFrames,data(()=>100)),paired(data(()=>100),bFrames),paired(data(()=>100),data(()=>100))],50,.2);
assert.equal(meta.both,1);assert.equal(meta.app_only,1);assert.equal(meta.reference_only,1);assert.equal(meta.neither,1);
near(meta.first_start_ms.mae,0);near(meta.last_end_ms.mae,0);
assert.equal(compare([paired(data(()=>100),data(()=>100))],50,.2).first_start_ms.mae,null);
