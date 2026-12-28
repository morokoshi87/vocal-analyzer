'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {chooseLowerCandidate,continuousLowerBlocks,applyOctaveContinuityCandidate,correctOctaveContinuityAsync,OCTAVE_CORRECTION_ALGORITHM}=require('./octave-continuity-candidate.cjs');
const {runSupport,rejectNewJumpBlocks,waveCandidate}=require('./proutskova-c4-harmonic-probe.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const frame=(t,f=440)=>({t,f,q:.99,windowMs:16,candidates:[{f:220,q:.97,ms:32},{f:440,q:.99,ms:16}]});
const wave={long_corr:.97,half_corr:.9,odd_energy_fraction:.06,lower_hz:220};
test('precondition avoids waveform computation and candidate retains quality and window',()=>{
 let calls=0;const evidence=()=>{calls++;return wave};
 assert.equal(chooseLowerCandidate({...frame(0),candidates:[]},null,12000,evidence),null);
 assert.equal(chooseLowerCandidate({...frame(0),gapRecoveryHz:440},null,12000,evidence),null);
 assert.equal(calls,0);
 const p=frame(0),c=chooseLowerCandidate(p,null,12000,evidence);
 assert.equal(c,p.candidates[0]);assert.equal(c.f,waveCandidate(p,wave));assert.equal(calls,1);
 assert.equal(chooseLowerCandidate(p,null,12000,()=>({...wave,odd_energy_fraction:.001})),null);
});
test('exact five-frame continuity and whole-block boundary rejection agree with diagnostic',()=>{
 const arr=Array.from({length:10},(_,i)=>frame(i*.01,i<2||i>7?220:440));
 const options=arr.map((p,i)=>i>=2&&i<=7?p.candidates[0]:null);
 const f=options.map(c=>c?.f??null);
 const expect=()=>rejectNewJumpBlocks(arr,runSupport(arr,f,5));
 assert.deepEqual(continuousLowerBlocks(arr,options).map(c=>c?.f??null),expect());
 assert.equal(expect().filter(Boolean).length,6);
 arr[1].f=440;assert.equal(expect().filter(Boolean).length,0);
 assert.deepEqual(continuousLowerBlocks(arr,options).map(c=>c?.f??null),expect());
 arr[1].f=220;options[5]=null;f[5]=null;
 assert.deepEqual(continuousLowerBlocks(arr,options).map(c=>c?.f??null),expect());
 assert.equal(expect().filter(Boolean).length,0);
});
test('true high pure tone unchanged; old/new estimator IDs distinguish downstream results',()=>{
 const sr=44100,x=Float32Array.from({length:sr},(_,i)=>.2*Math.sin(2*Math.PI*440*i/sr));
 const a=analyzePCM(x,sr,.005,true,false),b=analyzePCM(x,sr);
 assert.equal(a.algorithm,'centered-yin-v7-rapid-gap-evidence');
 assert.equal(b.algorithm,'centered-yin-v8-octave-continuity');
 assert.equal(b.octaveCorrectionAlgorithm,OCTAVE_CORRECTION_ALGORITHM);assert.equal(b.octaveCorrectionCount,0);
 const old=analyzePCM(x,sr,.005,false);
 assert.equal(old.algorithm,'centered-yin-v6-harmonic-evidence');assert.equal(old.octaveCorrectionCount,undefined);
 const raw=structuredClone(b);delete raw.octaveCorrectionCount;delete raw.octaveCorrectionAlgorithm;raw.algorithm=a.algorithm;assert.deepEqual(raw,a);
});
test('wave-confirmed complete block updates chosen candidate and preserves provenance',()=>{
 const sr=12000,x=Float32Array.from({length:sr},(_,i)=>{
  const phase=2*Math.PI*220*i/sr;return .025*Math.sin(phase)+.18*Math.sin(2*phase)+.025*Math.sin(3*phase);
 });
 const frames=Array.from({length:7},(_,i)=>frame(.2+i*.01));
 const old=structuredClone(frames);
 assert.equal(applyOctaveContinuityCandidate(x,sr,frames),7);
 for(let i=0;i<frames.length;i++){
  const p=frames[i],q=old[i];
  assert.equal(p.f,220);assert.equal(p.q,.97);assert.equal(p.windowMs,32);
  assert.equal(p.preOctaveCorrectionHz,q.f);assert.equal(p.preOctaveCorrectionQ,q.q);assert.equal(p.preOctaveCorrectionWindowMs,q.windowMs);
  assert.equal(p.octaveCorrectionHz,220);assert.deepEqual(p.candidates,q.candidates);
 }
 const bad=structuredClone(old);bad[0].gapRecoveryHz=440;
 assert.equal(applyOctaveContinuityCandidate(x,sr,bad),0); // adjacent unchanged high period prevents a new jump
 assert.deepEqual(bad[0],{...old[0],gapRecoveryHz:440});
});
test('downstream probe computes both pipelines for two separated mathematical notes',()=>{
 const {compare,fresh}=require('./octave-continuity-downstream-probe.cjs');
 const sr=44100,frequency=t=>t<.8||t>=1.2?220:0;
 const x=Float32Array.from({length:2*sr},(_,i)=>frequency(i/sr)? .2*Math.sin(2*Math.PI*220*i/sr):0);
 const ref=Array.from({length:201},(_,i)=>[i*.01,frequency(i*.01)]),g=fresh();
 compare(x,sr,.005,ref,ref,220,g);
 assert.equal(g.correctedFrames,0);assert.equal(g.interval.selectionChanged,0);
 assert.equal(g.interval.before,1);assert.equal(g.interval.after,1);
 assert.equal(g.single.before,g.single.after);assert.equal(g.periodic.rateBefore,g.periodic.rateAfter);
 assert.equal(g.glide.changedObservation,0);assert.equal(g.candidate.newJumps,0);
});
test('advanced probe distinguishes corrected pitch from unchanged recording level',()=>{
 const {advanced,fresh}=require('./octave-continuity-downstream-probe.cjs');
 const sr=44100,x=Float32Array.from({length:sr*2},(_,i)=>{
  const phase=2*Math.PI*220*i/sr;return .025*Math.sin(phase)+.18*Math.sin(2*phase)+.025*Math.sin(3*phase);
 });
 const frames=Array.from({length:200},(_,i)=>frame(i*.01));
 const base={frames,sampleRate:12000,hopSamples:120,duration:2,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]}};
 const next={...base,frames:frames.map(p=>({...p,f:220})),octaveCorrectionCount:200};
 const ref=frames.map(p=>[p.t,220]),g=fresh().advanced;
 advanced(x,sr,base,next,ref,ref,220,g);
 assert.equal(g.holdGained,1);assert.equal(g.holdRefSupported,1);assert.equal(g.holdGainedRefUnsupported,0);
 assert.equal(g.holdWorseOver50ms,0);assert.equal(g.dynamicPitchGainedLarge,0);
});

test('browser asynchronous path is exact, yields on long frames and never mutates during scan',async()=>{
 const sr=12000,x=Float32Array.from({length:sr*3},(_,i)=>{
  const phase=2*Math.PI*220*i/sr;return .025*Math.sin(phase)+.18*Math.sin(2*phase)+.025*Math.sin(3*phase);
 });
 const before=Array.from({length:220},(_,i)=>frame(.2+i*.01));
 const sync=structuredClone(before),asyncFrames=structuredClone(before),progress=[];
 const n=applyOctaveContinuityCandidate(x,sr,sync);assert.equal(n,220);
 const m=await correctOctaveContinuityAsync(x,sr,asyncFrames,p=>{
  progress.push(p);if(p<1)assert.deepEqual(asyncFrames,before);
 });
 assert.equal(m,n);assert.deepEqual(asyncFrames,sync);assert.equal(progress.at(-1),1);
 assert.ok(progress.length>=7);assert.ok(progress.every((v,i)=>!i||v>progress[i-1]));
 const interrupted=structuredClone(before);
 await assert.rejects(correctOctaveContinuityAsync(x,sr,interrupted,p=>{if(p<1)throw Error('test interruption')}),/test interruption/);
 assert.deepEqual(interrupted,before);
});

test('detailed pitch summary explains corrected points but does not claim correctness',()=>{
 const {html}=require('./quick-live-probe-input.cjs');
 const start=html.indexOf('function renderPitchSummary()'),end=html.indexOf('// BEGIN PITCH CENTERS UI',start);
 const el={textContent:''};
 const ui=new Function('$','name','midi',html.slice(start,end)+`
 let offlineResult;return a=>{offlineResult=a;renderPitchSummary()};
 `)(()=>el,n=>String(n),f=>69+12*Math.log2(f/440));
 const p={pitchSummary:{detected:20, min_hz:220,max_hz:220,p05_hz:220,p95_hz:220,p50_hz:220,central_span_semitones:0,coverage_pct:95},gapRecoveryCount:0};
 ui(p);assert.doesNotMatch(el.textContent,/推定値を補正/);
 ui({...p,octaveCorrectionCount:0});assert.doesNotMatch(el.textContent,/推定値を補正/);
 ui({...p,octaveCorrectionCount:20});assert.match(el.textContent,/20点の推定値を補正/);assert.match(el.textContent,/録音も聞いて確認/);
 assert.match(el.textContent,/歌唱力を示すものではありません/);
});
test('actual offline handler has same output as CLI and keeps previous result on interrupted scan',async()=>{
 const {compare}=require('./octave-correction-browser-pcm-probe.cjs');
 const sr=44100,x=Float32Array.from({length:sr*3},(_,i)=>.14*Math.sin(2*Math.PI*330*i/sr));
 const r=await compare(x,sr,.005);
 assert.equal(r.corrected,0);assert.equal(r.frames,300);assert.ok(r.progress>=10);
});
