'use strict';
// Synthetic-only regression of the A/B warning against stable octave errors.
// The independent source F0 is fixed per pair; only signal profile changes.
// Do not infer real-world singer behavior, quality, or exact error bounds.
const assert=require('node:assert/strict'),path=require('node:path');
const {analyzePCM}=require('./reanalyze.cjs');
const {measureTargetPractice}=require('./target-practice-probe.cjs');
const fs=require('node:fs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+1));
const {snap,pair}=new Function([between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),between('// BEGIN CLIP TARGET SNAPSHOT','// END CLIP TARGET SNAPSHOT'),'return {snap:clipTargetSnapshot,pair:clipTargetPairStatus}'].join('\n'))();
const sr=12000,duration=2.5,range={start_s:.4,end_s:2.1,duration_s:1.7};
const profiles={
 baseline:(p,t,n)=>.14*Math.sin(p)+.07*Math.sin(2*p+.2)+.035*Math.sin(3*p+.8),
 low:(p,t,n)=>.008*Math.sin(p)+.004*Math.sin(2*p+.2)+.002*Math.sin(3*p+.8),
 variable:(p,t,n)=>(.015+.12*(.5+.5*Math.sin(2*Math.PI*2.3*t)))*Math.sin(p)+.04*Math.sin(2*p+.2)+.02*Math.sin(3*p+.8),
 harmonic:(p,t,n)=>.012*Math.sin(p)+.14*Math.sin(2*p+.2)+.10*Math.sin(3*p+.8),
 even:(p,t,n)=>.004*Math.sin(p)+.14*Math.sin(2*p+.2)+.07*Math.sin(4*p+.8),
 noisy:(p,t,n)=>.14*Math.sin(p)+.07*Math.sin(2*p+.2)+.035*Math.sin(3*p+.8)+.07*n,
 clipped:(p,t,n)=>Math.max(-.10,Math.min(.10,.14*Math.sin(p)+.07*Math.sin(2*p+.2)+.035*Math.sin(3*p+.8))),
 tremolo:(p,t,n)=>(.002+.15*(.5+.5*Math.sin(2*Math.PI*3*t)))*Math.sin(p)
};
function source(base,extent,profile){
 let phase=.37,seed=734512;const exact=t=>base*2**((extent/2*Math.sin(2*Math.PI*5*t+.23))/1200);
 const x=Float32Array.from({length:sr*duration},(_,i)=>{const t=i/sr;phase+=2*Math.PI*exact(t)/sr;seed=(1664525*seed+1013904223)>>>0;return profiles[profile](phase,t,seed/2**31-1)});
 return {x,exact};
}
const out=[];
for(const base of [110,220,440])for(const extent of [0,60,160]){
 let a;
 for(const profile of Object.keys(profiles)){
  const {x,exact}=source(base,extent,profile),analysis=analyzePCM(x,sr),task={target_hz:base,intent:extent?'vibrato':'steady',...range,hop_s:analysis.hopSamples/analysis.sampleRate};
  analysis.targetPractice=measureTargetPractice(analysis.frames,task);const b=snap(analysis,range);
  if(!a)a=b;
  const valid=analysis.frames.filter(p=>p.f>0&&p.t>=range.start_s&&p.t<=range.end_s);
  const mae=valid.length?valid.reduce((s,p)=>s+Math.abs(1200*Math.log2(p.f/exact(p.t))),0)/valid.length:null;
  const oct=valid.filter(p=>Math.abs(1200*Math.log2(p.f/exact(p.t)))>=600).length;
  out.push({base,extent,profile,coverage:b.coverage_pct,center:b.center_cent,width:b.width_cent,center_delta:b.center_cent!==null&&a.center_cent!==null?b.center_cent-a.center_cent:null,width_delta:b.width_cent!==null&&a.width_cent!==null?b.width_cent-a.width_cent:null,pair:pair(a,b),mae,oct,alt:analysis.octaveAlternatives.events.length,high:analysis.higherHarmonicAlternatives.events.length});
 }
}
const other=out.filter(x=>x.profile!=='even'),ambiguous=out.filter(x=>x.profile==='even');
assert.equal(out.length,72);assert.equal(ambiguous.length,9);
for(const x of ambiguous){
 assert.ok(Math.abs(x.center_delta)>=1000,'fixture should expose a stable octave error');
 assert.equal(x.pair,'held','stable octave error or different note must not be presented as a clean comparison');
}
for(const x of other){assert.ok(Number.isFinite(x.center_delta)&&Math.abs(x.center_delta)<15);assert.ok(Number.isFinite(x.width_delta)&&Math.abs(x.width_delta)<15);assert.equal(x.oct,0)}
console.log('PASS synthetic A/B profile matrix: 9 even-harmonic octave ambiguities held even without a jump or alternative flag; estimates not auto-corrected');
console.log(JSON.stringify(Object.keys(profiles).map(profile=>{const rows=out.filter(x=>x.profile===profile);return {profile,n:rows.length,held:rows.filter(x=>x.pair==='held').length,max_center_delta_cent:Math.max(...rows.map(x=>Math.abs(x.center_delta))),max_width_delta_cent:Math.max(...rows.map(x=>Math.abs(x.width_delta))),max_mae_cent:Math.max(...rows.map(x=>x.mae)),octave_error_frames:rows.reduce((s,x)=>s+x.oct,0)}})));
