'use strict';
const assert=require('node:assert/strict'),{measureCycles,matchCycles,compareCycles,combine}=require('./periodic-cycle-probe.cjs');
const near=(a,b,tol)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,JSON.stringify({a,b,tol}));
const frames=(fn,duration=4,shift=0)=>Array.from({length:Math.floor((duration-shift)*100)+1},(_,i)=>{const t=i/100+shift;return {t,f:220*2**(fn(t)/1200)}});
const event=(rate,depth,end=4)=>({start_s:0,end_s:end,rate_hz:rate,depth_cent:depth});
let stationary=0,maxRate=0,maxRelativeExtent=0;
for(const rate of [2.5,3,3.5,4,4.5,5,6,8,10,10.5])for(const extent of [25,50,100,200,300,400])for(const shift of [0,.003,.007]){
  const r=measureCycles(frames(t=>extent/2*Math.sin(2*Math.PI*rate*t+.3),4,shift),event(rate,extent));
  for(const side of ['crest_to_crest','trough_to_trough']){
    const p=r[side];assert.ok(p.count>=Math.floor(rate*4)-3);assert.ok(p.support_fraction>.66&&p.support_fraction<=1);
    near(p.rate_hz.median,rate,.04);near(p.extent_cent.median,extent,Math.max(.3,extent*.023));
    maxRate=Math.max(maxRate,Math.abs(p.rate_hz.median-rate));maxRelativeExtent=Math.max(maxRelativeExtent,Math.abs(p.extent_cent.median-extent)/extent);
    assert.ok(p.cycles.every((c,i)=>c.start_s<c.other_extremum_s&&c.other_extremum_s<c.end_s&&(!i||c.start_s>=p.cycles[i-1].end_s-1e-9)));
  }
  stationary++;
}
// Truth extrema independently sampled at 10kHz. These are the actual
// maxima/minima of the known curve, not its ideal sinusoidal phase extrema.
function truth(fn,duration,kind){
  const eps=.0001,a=[];let prev=fn(0),mid=fn(eps);
  for(let i=2;i<=Math.floor(duration/eps);i++){
    const t=i*eps,y=fn(t);
    if(mid>prev&&mid>=y)a.push({kind:'peak',t:t-eps,c:mid});
    if(mid<prev&&mid<=y)a.push({kind:'trough',t:t-eps,c:mid});
    prev=mid;mid=y;
  }
  const cycles=[];for(let i=0;i+2<a.length;i++){
    const [p,q,r]=a.slice(i,i+3);if(p.kind!==kind||q.kind===kind||r.kind!==kind)continue;
    const period=r.t-p.t,phase=(q.t-p.t)/period;
    cycles.push({start_s:p.t,end_s:r.t,mid_s:(p.t+r.t)/2,rate_hz:1/period,extent_cent:(kind==='peak'?1:-1)*(p.c+(r.c-p.c)*phase-q.c)});
  }return cycles;
}
const dynamic=[
 {r:3,d:300,f:t=>30*t+150*Math.sin(2*Math.PI*3*t+.2)}, // slow deep, drifting center
 {r:5,d:100,f:t=>-25*t+(30+15*t)*Math.sin(2*Math.PI*5*t+.4)}, // growing extent
 {r:5,d:120,f:t=>60*Math.sin(2*Math.PI*(4*t+.25*t*t)+.5)}, // accelerating
 {r:6,d:120,f:t=>60*Math.sin(2*Math.PI*(7*t-.25*t*t)-.5)}, // decelerating
 {r:3.5,d:180,f:t=>15*t+(100-12*t)*Math.sin(2*Math.PI*(3*t+.15*t*t)+.8)},
 {r:7,d:150,f:t=>(45+25*Math.sin(2*Math.PI*.55*t))*Math.sin(2*Math.PI*(6*t+.2*t*t)+.3)},
 {r:5,d:100,f:t=>50*Math.sin(2*Math.PI*5*t)+10*Math.sin(2*Math.PI*10*t+.4)}, // nonsinusoidal
 {r:8,d:100,f:t=>50*Math.sin(2*Math.PI*8*t)+6*Math.sin(2*Math.PI*16*t+.7)}
];
let dynamicMatches=0,dynamicRate=0,dynamicExtent=0,maxDynamicRate=0,maxDynamicExtent=0;
for(const c of dynamic)for(const shift of [0,.004]){
 const r=measureCycles(frames(c.f,4,shift),event(c.r,c.d));
 for(const [kind,side] of [['peak','crest_to_crest'],['trough','trough_to_trough']]){
  const t=truth(c.f,4,kind),pairs=matchCycles(r[side].cycles,t,.035);
  assert.ok(pairs.length>=Math.floor(t.length*.8));dynamicMatches+=pairs.length;
  for(const [a,b] of pairs){const rate=Math.abs(a.rate_hz-b.rate_hz),extent=Math.abs(a.extent_cent-b.extent_cent);
    near(a.rate_hz,b.rate_hz,.2);near(a.extent_cent,b.extent_cent,5);
    dynamicRate+=rate;dynamicExtent+=extent;maxDynamicRate=Math.max(maxDynamicRate,rate);maxDynamicExtent=Math.max(maxDynamicExtent,extent);
  }
 }
}
for(const fn of [()=>0,t=>15*t,t=>-25*t,t=>100*(t>2),t=>4*Math.sin(2*Math.PI*.3*t)]){
 const r=measureCycles(frames(fn),event(5,50));assert.equal(r.crest_to_crest.count,0);assert.equal(r.trough_to_trough.count,0);
}
// Dropouts and a discontinuity cannot be bridged. Dense random noise may
// still produce reversals if handed a false guide; this is not a detector.
const base=frames(t=>80*Math.sin(2*Math.PI*5*t));
for(const altered of [base.filter(p=>p.t<1.8||p.t>2.1),base.map(p=>p.t>1.8&&p.t<2.1?{...p,f:null}:p),base.map(p=>p.t>=2?{...p,f:p.f*2}:p)]){
 const r=measureCycles(altered,event(5,160));assert.ok(r.crest_to_crest.count>8);
 assert.ok(r.crest_to_crest.cycles.every(c=>!(c.start_s<2&&c.end_s>2)));
}
const recovered=measureCycles(base.map(p=>p.t>1&&p.t<1.1?{...p,gapRecoveryHz:p.f}:p),event(5,160));assert.ok(recovered.crest_to_crest.cycles.some(c=>c.recovered_frame_count>0));
const square=measureCycles(frames(t=>75*Math.tanh(5*Math.sin(2*Math.PI*5*t))),event(5,150));
assert.ok(square.crest_to_crest.count>10); // periodic two-state motion is not a vibrato diagnosis.
const empty=measureCycles([],event(5,50));assert.equal(empty.crest_to_crest.rate_hz.median,null);assert.equal(empty.crest_to_crest.rate_hz.sample_sd,null);
assert.throws(()=>measureCycles(base,{...event(5,50),rate_hz:0}));assert.throws(()=>measureCycles([...base,base[0]],event(5,50)));
const r=compareCycles({frames:base,periodicMotion:[event(5,160)]},base),s=combine([r]);assert.ok(s.matched>10);assert.equal(s.rate_mae_hz,0);assert.equal(s.extent_mae_cent,0);assert.equal(s.matched_cv_rate_mae_pctpoint,0);assert.equal(s.matched_cv_extent_mae_pctpoint,0);
const {analyzePCM}=require('./reanalyze.cjs');
let pcmCount=0;
for(const [rate,extent] of [[2.5,300],[3.5,200],[5,50],[5,200],[8,100],[10,200]]){
 const sr=12000;let phase=0;
 const pcm=Float32Array.from({length:sr*4},(_,i)=>{const t=i/sr,f=220*2**((extent/2*Math.sin(2*Math.PI*rate*t+.4))/1200);phase+=2*Math.PI*f/sr;return .16*Math.sin(phase)+.08*Math.sin(phase*2+.2)+.04*Math.sin(phase*3+.5)});
 const analysis=analyzePCM(pcm,sr);
 const candidates=analysis.periodicMotion;
 assert.ok(candidates.length,'candidate missing '+rate);
 const report=measureCycles(analysis.frames,candidates.reduce((a,b)=>a.duration_s>b.duration_s?a:b)).crest_to_crest;
 assert.ok(report.count>=Math.floor(rate*3)-2,JSON.stringify({rate,extent,count:report.count}));
 near(report.rate_hz.median,rate,.2);
 // High-rate PCM already suffers attenuation in the upstream F0 estimator.
 // This is a bounded regression diagnostic, not a claim of perceptual accuracy.
 near(report.extent_cent.median,extent,Math.max(8,extent*(rate>=9?.13:.09)));pcmCount++;
}
console.log(JSON.stringify({stationary,maxRate,maxRelativeExtent,dynamicMatches,dynamicRateMAE:dynamicRate/dynamicMatches,dynamicExtentMAE:dynamicExtent/dynamicMatches,maxDynamicRate,maxDynamicExtent,pcmCount}));
console.log('PASS per-cycle diagnostic: steady and time-varying known shapes, real PCM, dropouts, nonperiodic controls, ambiguity, matching and edge cases');

// A second reference comparator uses actual independent analytic extrema;
// native adjacent-swing and local-time-interpolated full widths are distinct.
const vsRef=require('./vibratoscope-reference-probe.cjs');
const analytic=vsRef.truth(t=>60*Math.sin(2*Math.PI*5*t+.3),2);
assert.ok(analytic.length>12);
for(const c of analytic){near(c.rate,5,.01);near(c.local,120,.01);near(c.adjacent,120,.01);}
const asymmetric=vsRef.truth(t=>vsRef.shape('drifting',3.4,120,.83,t),3);
assert.ok(asymmetric.some(q=>Math.abs(q.local-q.adjacent)>.1));
console.log('PASS independent contour reference truth: stationary width and distinct drifting/asymmetric definitions');
const pairedRef=require('./paired-periodic-reference-probe.cjs');
assert.equal(pairedRef.GRID.length,16);
assert.deepEqual(pairedRef.GRID.map(([r])=>r).filter((r,i,a)=>a.indexOf(r)===i),[0,4,5.5,6,8,10]);
const pairedInput=pairedRef.input(base,event(5,160));
assert.ok(pairedInput.frames.every(p=>p.t>=.2-1e-8&&p.t<=1.4+1e-8));
assert.ok(pairedInput.frames.length>=120);
assert.deepEqual(pairedInput.app,measureCycles(base.filter(p=>p.t>=.2-1e-8&&p.t<=1.4+1e-8),event(5,160)));
console.log('PASS paired fixed grid and unchanged cycle function with exact shared input window');

// Paired reference CLI versions and dual-reference mode are explicit.
// Default/serial retain the original v2.1.1 and conflicting flags fail.
assert.deepEqual(pairedRef.parseArgs(['warp','mic','ref']),['warp','mic','ref',{serial:false,version:'2.1.1',compare22:null}]);
assert.deepEqual(pairedRef.parseArgs(['warp','mic','ref','--serial','--reference-2.2']),['warp','mic','ref',{serial:true,version:'2.2.0',compare22:null}]);
assert.deepEqual(pairedRef.parseArgs(['warp','mic','ref','--compare-reference-2.2','ref22','--serial']),['warp','mic','ref',{serial:true,version:'2.1.1',compare22:'ref22'}]);
for(const flags of [['--reference-2.2','--reference-2.2'],['--compare-reference-2.2'],['--compare-reference-2.2','--serial'],['--compare-reference-2.2','ref22','--reference-2.2'],['--unknown']])
 assert.throws(()=>pairedRef.parseArgs(['warp','mic','ref',...flags]),/Usage/);
console.log('PASS paired reference CLI: original default, explicit separate versions, duplicate/conflicting/unknown flags rejected');
