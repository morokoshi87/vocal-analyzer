const assert=require('node:assert/strict');
const {options,pick,recover}=require('./f0-gap-recovery.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const {recoverRapidPitchGaps,recoverRapidPitchGapsAsync}=new Function(html.slice(html.indexOf('function centeredCandidates'),html.indexOf('function detectTechniques'))+';return {recoverRapidPitchGaps,recoverRapidPitchGapsAsync}')();
const sr=12000,center=6000,f0=145;
function chirp(k){
 return Float32Array.from({length:sr},(_,i)=>{
  const t=(i-center)/sr,p=2*Math.PI*f0*(k?Math.expm1(k*t)/k:t);
  return .06*Math.sin(p)+.13*Math.sin(2*p+.3)+.08*Math.sin(3*p)+.12*Math.sin(5*p)+.1*Math.sin(7*p);
 });
}
for(const k of [-6,-4,4,6]){
 const x=chirp(k),a=options(x,sr,center,{k,expected:f0},.005),p=pick(a,f0,'rapid');
 assert.ok(p&&Math.abs(1200*Math.log2(p.f/f0))<12,JSON.stringify({k,p}));
 const frames=[{t:.49,f:f0*Math.exp(-.01*k),q:.95},{t:.5,f:null,q:null},{t:.51,f:f0*Math.exp(.01*k),q:.95}];
 const r=recover(x,sr,{sampleRate:sr,sensitivity:.005,frames},'rapid');
 assert.equal(r.recovery.count,1);assert.deepEqual(r.frames[0],frames[0]);assert.deepEqual(r.frames[2],frames[2]);assert.equal(frames[1].f,null);
 assert.ok(Math.abs(1200*Math.log2(r.frames[1].f/f0))<12);
}
// No interpolation from anchors alone, and no insertion of a false subharmonic.
// The negative stationary tone examples include exact and near multiples of
// the predicted pitch. This is not a general voice/background classifier.
let seed=0x5c1e76fa;function rnd(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;}
for(const k of [-5,-3,-1,1,3,5]){
 for(const kind of ['silence','noise','click',145,220,290,300,435]){
  const x=Float32Array.from({length:sr},(_,i)=>{
   if(Math.abs(i-center)>.05*sr)return .2*Math.sin(2*Math.PI*f0*i/sr);
   if(kind==='noise')return .12*(2*rnd()-1);
   if(kind==='click')return i===center?.8:0;
   return typeof kind==='number'?.08*Math.sin(2*Math.PI*kind*i/sr):0;
  });
  assert.equal(pick(options(x,sr,center,{k,expected:f0},.005),f0,'rapid'),null,JSON.stringify({k,kind}));
 }
}
assert.equal(recover(chirp(4),sr,{sampleRate:sr,frames:[{t:.4,f:100,q:.95},{t:.5,f:null},{t:.6,f:200,q:.95}]},'rapid').recovery.count,0);
assert.equal(recover(chirp(4),sr,{sampleRate:sr,frames:[{t:.5,f:null},{t:.51,f:150,q:.95}]},'rapid').recovery.count,0);
assert.throws(()=>recover(chirp(4),sr,{sampleRate:sr,frames:[{t:.5,f:null}]},'bad'),/Invalid/);
console.log('PASS rapid gap recovery, exact old-frame preservation, 48 stationary/noise/click negatives, unanchored rejection');

// Predeclared analytic grid, separate from recorded development data.
// Time-varying phases and harmonic envelopes, with modest additive noise.
let stats={cases:0,missing:0,added:0,within50:0,octaveErrors:0},asyncCase=null;
for(const f0 of [95,125,165,235])for(const width of [260,420,540])for(const rate of [4.3,6.4,8.3]){
 const duration=1.8,phase0=2*Math.PI*rnd(),noise=.006,formants=[{f:650,b:280},{f:1350,b:480}];
 let phase=0;const f=t=>f0*2**(width/2*Math.sin(2*Math.PI*rate*t+phase0)/1200);
 const x=Float32Array.from({length:sr*duration},(_,i)=>{
  const hz=f(i/sr);phase+=2*Math.PI*hz/sr;let value=.025*Math.sin(phase);
  for(let h=2;h<=10;h++){
   let amp=.09*formants.reduce((s,a)=>s+Math.exp(-(((h*hz-a.f)/a.b)**2)),0)/Math.sqrt(h);
   value+=amp*Math.sin(h*phase+h*.41);
  }
  return value+noise*(2*rnd()-1);
 });
 const a=analyzePCM(x,sr,.005,false),r=recover(x,sr,a,'rapid');stats.cases++;
 const actual=a.frames.map(f=>({...f}));
 assert.equal(recoverRapidPitchGaps(x,sr,actual,.005),r.recovery.count);
 assert.deepEqual(actual,r.frames);
 if(r.recovery.count>=16&&!asyncCase)asyncCase={x,a,r};
 for(let i=0;i<a.frames.length;i++){
  assert.ok(a.frames[i].f===null||r.frames[i].f===a.frames[i].f);
  if(a.frames[i].t<.05||a.frames[i].t>duration-.05||a.frames[i].f>0)continue;
  stats.missing++;
  if(r.frames[i].f>0){
   stats.added++;const error=Math.abs(1200*Math.log2(r.frames[i].f/f(a.frames[i].t)));
   if(error<=50)stats.within50++;if(Math.abs(error-1200)<=50)stats.octaveErrors++;
  }
 }
}
assert.ok(stats.missing>0&&stats.added>0,JSON.stringify(stats));
assert.ok(stats.within50/stats.added>=.9&&stats.octaveErrors===0,JSON.stringify(stats));
console.log('Known FM with evolving harmonic amplitudes:',stats);

(async()=>{
 assert.ok(asyncCase);const {x,a,r}=asyncCase,actual=a.frames.map(f=>({...f})),progress=[];
 assert.equal(await recoverRapidPitchGapsAsync(x,sr,actual,.005,t=>progress.push(t)),r.recovery.count);
 assert.deepEqual(actual,r.frames);assert.ok(progress.length);
 const full=analyzePCM(x,sr);assert.equal(full.gapRecoveryCount,r.recovery.count);assert.deepEqual(full.frames,r.frames);
 console.log('PASS app and frozen diagnostic equality, async processing, default PCM integration');
})().catch(e=>{console.error(e);process.exitCode=1;});
