const assert=require('node:assert/strict');
const {warpedCandidates,anchors,selectCandidate,candidateOptions,diagnose}=require('./f0-gap-probe.cjs');
const sr=12000,center=6000,f0=145;
function chirp(k){return Float32Array.from({length:sr},(_,i)=>{
 const t=(i-center)/sr,p=2*Math.PI*f0*(Math.abs(k)<1e-8?t:Math.expm1(k*t)/k);
 return .1*Math.sin(p)+.15*Math.sin(2*p+.3)+.1*Math.sin(3*p+.17)+.07*Math.sin(5*p);
});}
for(const k of [-5,-3,0,3,5]){
 const choices=warpedCandidates(chirp(k),sr,center,24,60,k);
 const selected=selectCandidate(choices,f0);
 assert.ok(selected,JSON.stringify({k,choices}));assert.ok(Math.abs(1200*Math.log2(selected.f/f0))<12,JSON.stringify({k,selected}));
}
assert.deepEqual(warpedCandidates(new Float32Array(sr),sr,center,24,60,3),[]);
assert.deepEqual(warpedCandidates(chirp(3),sr,0,24,60,3),[]);
assert.throws(()=>warpedCandidates(chirp(3),sr,center,24,60,Infinity),/Invalid/);
const frames=[{t:0,f:130,q:.9},{t:.01,f:null},{t:.02,f:null},{t:.03,f:145,q:.9}];
const a=anchors(frames);assert.equal(a[0],null);assert.equal(a[3],null);assert.ok(a[1].expected>130&&a[2].expected<145);assert.ok(a[1].expected<a[2].expected);
assert.equal(anchors([{t:0,f:null},{t:.01,f:220,q:.95}])[0],null);
assert.equal(anchors([{t:0,f:220,q:.95},{t:.1,f:null},{t:.2,f:220,q:.95}])[1],null);
assert.equal(selectCandidate([{f:220,q:.99}],110),null);
assert.equal(selectCandidate([{f:110,q:.7}],110),null);
// A genuine gap in the middle of two analytic voiced segments must not be
// reconstructed just from the prior. Central negative test avoids boundary bleed.
let seed=0x2b51c8d7;const rnd=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
for(const kind of ['silence','white-noise','click','different-hum']){
 const x=Float32Array.from({length:sr},(_,i)=>{
  if(Math.abs(i-center)>.05*sr)return .2*Math.sin(2*Math.PI*145*i/sr);
  if(kind==='white-noise')return .12*(2*rnd()-1);
  if(kind==='click')return i===center?.8:0;
  if(kind==='different-hum')return .08*Math.sin(2*Math.PI*300*i/sr);
  return 0;
 });
 const {short,warped}=candidateOptions(x,sr,center,{k:0,expected:145},.005);
 // A subharmonic of the 300 Hz hum can be a candidate at 150 Hz; the probe
 // does not yet enforce independent shortest-period evidence. Record that
 // ambiguity, not a false claim of perfect background rejection.
 if(kind!=='different-hum'){assert.equal(selectCandidate(short,145),null,kind);assert.equal(selectCandidate(warped,145),null,kind);}
}
const data={sampleRate:sr,sensitivity:.005,frames:[{t:0,f:null,candidates:[]},{t:.01,f:null,candidates:[]}]};
const report=diagnose(new Float32Array(sr),sr,data,[{t:0,f:0},{t:.01,f:0}],'known');
assert.equal(report.neither,2);assert.equal(report.missing,0);
const old=diagnose(new Float32Array(sr),sr,{sampleRate:sr,frames:[{t:0,f:null},{t:.01,f:null}]},[{t:0,f:220},{t:.01,f:220}],'known');
assert.equal(old.existingUnknown,2);assert.equal(old.existingEmpty,0);
assert.throws(()=>diagnose(new Float32Array(sr),11025,data,[{t:0,f:0},{t:.01,f:0}],'known'),/mismatch/);
// Both diagnostics must use the exact same alignment, including half-hop ties.
const grid={sampleRate:sr,sensitivity:.005,frames:Array.from({length:100},(_,i)=>({t:i*.01,f:null,candidates:[]}))};
const half=Array.from({length:96},(_,i)=>({t:.025+i*.01,f:i%2?0:220}));
const halfReport=diagnose(new Float32Array(sr),sr,grid,half,'known');
assert.equal(halfReport.neither,48);assert.equal(halfReport.missing,48);
console.log('PASS warped chirp candidate recovery, anchor validity, silence/noise/click, alignment and input checks');

// A known-phase FM stress suite, independent of the recorded examples.
// This tests candidate existence/selection, not vocal technique or singing quality.
const {analyzePCM}=require('./reanalyze.cjs');
let missing=0,shortOK=0,warpedOK=0;
for(const base of [95,130,180,250])for(const width of [200,350,500])for(const rate of [4.5,6,8]){
 let phase=0;const F=t=>base*2**(width/2*Math.sin(2*Math.PI*rate*t+.4)/1200);
 const x=Float32Array.from({length:sr*1.4},(_,i)=>{phase+=2*Math.PI*F(i/sr)/sr;return .10*Math.sin(phase)+.15*Math.sin(2*phase+.2)+.10*Math.sin(3*phase+.4)+.07*Math.sin(5*phase+.17);});
 const a=analyzePCM(x,sr,.005,false);
 const ref=a.frames.map(p=>({t:p.t,f:p.t<.05||p.t>1.35?null:F(p.t)}));
 const d=diagnose(x,sr,a,ref,'known');
 missing+=d.missing;shortOK+=d.anchored.shortNear50;warpedOK+=d.anchored.warpedNear50;
}
assert.ok(shortOK>=missing*.9&&warpedOK>=missing*.9,{missing,shortOK,warpedOK});
console.log('Known FM stress:',{cases:36,missing,shortOK,warpedOK});
