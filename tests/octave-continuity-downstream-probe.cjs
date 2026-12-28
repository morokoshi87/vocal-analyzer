'use strict';
// Local, aggregate-only counterfactual. Recompute every downstream measure
// from the same PCM after the research correction; no app/CLI or stored data
// change. Reference is used only for evaluation, never to choose F0.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {html,voiced,dist,nearest,filesFor,referencesFor,readResampled}=require('./quick-live-probe-input.cjs');
const {analyzePCM}=require('./reanalyze.cjs'),{applyOctaveContinuityCandidate}=require('./octave-continuity-candidate.cjs');
const {waveCandidate,runSupport,rejectNewJumpBlocks,variantStats,variantPoint,continuity}=require('./proutskova-c4-harmonic-probe.cjs');
const {loadFiles,median}=require('./proutskova-c4-probe.cjs');
const {measureCycles}=require('./periodic-cycle-probe.cjs');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<=i)throw Error('App block missing');return html.slice(i,j)};
const block=k=>between('// BEGIN '+k,'// END '+k);
const measure=new Function([
 between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),
 block('OCTAVE ALTERNATIVES'),block('PERIODIC PRACTICE'),block('TARGET HOLD'),block('TARGET PRACTICE'),block('VOICE REFERENCE CORE'),block('DYNAMIC REFERENCE CORE'),block('INTERVAL PRACTICE'),block('GLIDE OBSERVATION'),
 block('CLIP TARGET SNAPSHOT'),block('CLIP INTERVAL SNAPSHOT'),block('CLIP GLIDE SNAPSHOT'),block('CLIP PERIODIC SNAPSHOT'),
 block('PRACTICE NEXT FOCUS'),block('QUICK PRACTICE SUPPORT'),block('QUICK INTERVAL SUPPORT'),block('QUICK GLIDE SUPPORT'),block('QUICK PERIODIC SUPPORT'),
 'return {octaveLocalEvidence,measureTargetHold,voiceRefMeasure,dynamicReferenceMeasure,measureTargetPractice,measureIntervalPractice,clipTargetSnapshot,quickDetectedRange,quickCanRetryHigh,quickIntervalRanges,clipIntervalSnapshot,clipIntervalWindow,quickGlideSelection,quickGlideSnapshot,quickPeriodicSelection,clipPeriodicSnapshot,quickPeriodicSupported}'
].join('\n'))();
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function strictRef(a,b,t){const p=nearest(a,t),q=nearest(b,t);return voiced(p)&&voiced(q)&&dist(p,q)<=50?p:null}
function refCenter(a,b,r,hop,target){
 const vals=[];let count=0;
 for(let t=Math.ceil(r.start_s/hop)*hop;t<r.end_s;t+=hop){count++;const f=strictRef(a,b,t);if(voiced(f))vals.push(1200*Math.log2(f/target))}
 if(count<5||vals.length/count<.8)return null;
 return median(vals);
}
function single(a,target){
 const r={start_s:0,end_s:a.duration,duration_s:a.duration};
 const take=w=>measure.clipTargetSnapshot({...a,targetPractice:measure.measureTargetPractice(a.frames,{...w,target_hz:target,intent:'direct',hop_s:a.hopSamples/a.sampleRate})},w);
 const whole=take(r),proposal=measure.quickDetectedRange(a,whole),s=proposal?take(proposal):whole;
 return {supported:!!s?.measured&&!s.uncertain,s,r:proposal??r,highEligible:measure.quickCanRetryHigh(a,whole,proposal)};
}
function interval(a,target){
 const sel=measure.quickIntervalRanges(a);
 if(!sel.ranges)return {sel,supported:false,s:null};
 const [f,s]=sel.ranges,task={first:{...f,target_hz:target},second:{...s,target_hz:target},duration_s:a.duration,hop_s:a.hopSamples/a.sampleRate,phase:'whole'};
 const aa={...a,targetIntervalPractice:measure.measureIntervalPractice(a.frames,task,a.octaveAlternatives,a.periodicMotion)};
 const w=measure.clipIntervalWindow(aa),snap=measure.clipIntervalSnapshot(aa,{...w,duration_s:w.end_s-w.start_s});
 return {sel,supported:!!snap?.paired&&!snap.warning,s:snap};
}
function periodic(a){
 const sel=measure.quickPeriodicSelection(a);
 if(!sel.range)return {sel,rate:false,width:false,s:null};
 const detail={event_index:sel.index,...measureCycles(a.frames,a.periodicMotion[sel.index])};
 const s=measure.clipPeriodicSnapshot({...a,periodicCycleDetail:detail},sel.range);
 return {sel,rate:measure.quickPeriodicSupported(s,'rate'),width:measure.quickPeriodicSupported(s,'width'),s};
}
function glide(a){
 const sel=measure.quickGlideSelection(a),s=measure.quickGlideSnapshot(a,sel);
 return {sel,supported:!!s&&!s.warning&&s.status==='measured',s};
}
function fresh(){
 return {recordings:0,correctedRecordings:0,correctedFrames:0,referenceUnknownChanged:0,evidenceComparisons:0,
  pitchSummaryChanged:0,techniquesChanged:0,periodicMotionChanged:0,pitchCentersChanged:0,lowerEvidenceChanged:0,higherEvidenceChanged:0,
  original:variantStats(),candidate:variantStats(),
  single:{before:0,after:0,gained:0,lost:0,referenceGained:0,gainedErrorOver50:0,gainedErrorOver600:0,gainedMaxError:null,
   pairedReference:0,pairedWorseOver10:0,pairedBetterOver10:0,beforeLargeCenter:0,afterLargeCenter:0,warningChanged:0,rangeChanged:0},
  interval:{selectionChanged:0,before:0,after:0},periodic:{selectionChanged:0,rateBefore:0,rateAfter:0,widthBefore:0,widthAfter:0},
  glide:{selectionChanged:0,before:0,after:0,changedObservation:0},
  advanced:{correctedRecordings:0,holdChanged:0,holdGained:0,holdLost:0,holdRefSupported:0,holdGainedRefUnsupported:0,holdWorseOver50ms:0,
   spectral:{band:{gained:0,lost:0,referenceGained:0,maxGainedDifferenceDb:null},rms:{gained:0,lost:0,referenceGained:0,maxGainedDifferenceDb:null},h1_h2:{gained:0,lost:0,referenceGained:0,maxGainedDifferenceDb:null}},
   dynamicPitchGained:0,dynamicPitchLost:0,dynamicPitchGainedRef:0,dynamicPitchGainedLarge:0,dynamicPitchGainedMaxCent:null},timingMs:{baseline:0,candidate:0}};
}
function advanced(x,rate,base,next,r1,r2,target,out){
 if(!next.octaveCorrectionCount)return;
 out.correctedRecordings++;
 const hop=base.hopSamples/base.sampleRate;
 const rf=base.frames.map(p=>({t:p.t,f:strictRef(r1,r2,p.t)}));
 const ref={...base,frames:rf,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]}};
 // Fixed whole recording for target hold, fixed centered <=1.5 s for
 // spectral and dynamic metrics, independent of candidate or target fit.
 const task={target_hz:target,start_s:0,end_s:base.duration,hop_s:hop,tolerance_cent:50,min_hold_s:.2};
 const h=[base,next,ref].map(a=>measure.measureTargetHold(a.frames,task));
 const okay=m=>m.status==='supported';
 out.holdChanged+=+!eq(h[0],h[1]);out.holdGained+=+(!okay(h[0])&&okay(h[1]));out.holdLost+=+(okay(h[0])&&!okay(h[1]));
 const refStrong=h[2].voiced_s/base.duration>=.8;
 if(refStrong){
  out.holdRefSupported+=+okay(h[2]);out.holdGainedRefUnsupported+=+(!okay(h[0])&&okay(h[1])&&!okay(h[2]));
  out.holdWorseOver50ms+=+(Math.abs(h[1].in_band_s-h[2].in_band_s)-Math.abs(h[0].in_band_s-h[2].in_band_s)>.05);
 }
 const len=Math.min(1.5,base.duration),start=(base.duration-len)/2,range={start_s:start,end_s:start+len};
 if(len>=.6){
  const s=[base,next,ref].map(a=>measure.voiceRefMeasure(x,rate,a,range));
  const supported=v=>Number.isFinite(v);
  for(const k of ['band','rms','h1_h2']){
   const [a,b,r]=s.map(m=>m[k]?.median_db),g=out.spectral[k];
   if(!supported(a)&&supported(b)){g.gained++;if(supported(r)){g.referenceGained++;g.maxGainedDifferenceDb=Math.max(g.maxGainedDifferenceDb??0,Math.abs(b-r))}}
   if(supported(a)&&!supported(b))g.lost++;
  }
 }
 if(len>=1){
  const d=[base,next,ref].map(a=>measure.dynamicReferenceMeasure(x,rate,a,range,{}));
  for(const k of ['phase_level_dbfs','relative','bins_dbfs','near_clip_windows','low_numeric_windows','status','agc'])assert.deepEqual(d[0][k],d[1][k]);
  for(const k of ['early','middle','late']){
   const [a,b,r]=d.map(m=>m.phase_pitch[k].median_hz);
   if(!voiced(a)&&voiced(b)){out.dynamicPitchGained++;if(voiced(r)){const e=dist(b,r);out.dynamicPitchGainedRef++;out.dynamicPitchGainedLarge+=+(e>=600);out.dynamicPitchGainedMaxCent=Math.max(out.dynamicPitchGainedMaxCent??0,e)}}
   if(voiced(a)&&!voiced(b))out.dynamicPitchLost++;
  }
 }
}
function compare(x,rate,gate,r1,r2,target,stats){
 const t0=performance.now(),base=analyzePCM(x,rate,gate),t1=performance.now();
 const next=analyzePCM(x,rate,gate,true,applyOctaveContinuityCandidate),t2=performance.now();
 stats.recordings++;stats.timingMs.baseline+=Math.round(t1-t0);stats.timingMs.candidate+=Math.round(t2-t1);
 stats.correctedFrames+=next.octaveCorrectionCount;stats.correctedRecordings+=+(next.octaveCorrectionCount>0);
 assert.deepEqual(next.inputSupport,base.inputSupport);
 const step=Math.max(1,Math.floor(rate/12000)),sr=rate/step,y=new Float32Array(Math.floor(x.length/step));
 for(let i=0;i<y.length;i++){let sum=0;for(let j=0;j<step;j++)sum+=x[i*step+j];y[i]=sum/step}
 // Independent reproduction of earlier research, over full recording rather
 // than only center windows. Verify the optimized integration is exact.
 const raw=base.frames.map(p=>p.gapRecoveryHz||!voiced(p.f)||p.f/2<40||p.f/2>1100?null:waveCandidate(p,measure.octaveLocalEvidence(y,sr,p.t,p.f/2)));
 const expected=rejectNewJumpBlocks(base.frames,runSupport(base.frames,raw,5));
 assert.deepEqual(next.frames.map(p=>p.octaveCorrectionHz??null),expected);
 for(let i=0;i<base.frames.length;i++){
  const p=base.frames[i],q=next.frames[i],ref=strictRef(r1,r2,p.t),replacement=expected[i];stats.evidenceComparisons++;
  if(replacement){
   assert.equal(q.preOctaveCorrectionHz,p.f);assert.equal(q.preOctaveCorrectionQ,p.q);assert.equal(q.preOctaveCorrectionWindowMs,p.windowMs);
   assert.ok(p.candidates.some(c=>c.f===q.f&&c.q===q.q&&c.ms===q.windowMs));
   stats.referenceUnknownChanged+=+!voiced(ref);
  }else assert.deepEqual(q,p);
  variantPoint(stats.original,p,null,ref);variantPoint(stats.candidate,p,replacement,ref);
  if(i){const prior=base.frames[i-1],rr=strictRef(r1,r2,prior.t);continuity(stats.original,prior,p,null,null,rr,ref);
   continuity(stats.candidate,prior,p,expected[i-1],replacement,rr,ref)}
 }
 for(const k of ['pitchSummary','techniques','periodicMotion','pitchCenters'])stats[k+'Changed']+=+!eq(base[k],next[k]);
 stats.lowerEvidenceChanged+=+!eq(base.octaveAlternatives,next.octaveAlternatives);
 stats.higherEvidenceChanged+=+!eq(base.higherHarmonicAlternatives,next.higherHarmonicAlternatives);
 const a=single(base,target),b=single(next,target),s=stats.single;
 s.before+=+a.supported;s.after+=+b.supported;s.gained+=+(!a.supported&&b.supported);s.lost+=+(a.supported&&!b.supported);
 s.warningChanged+=+(a.s?.warning!==b.s?.warning);s.rangeChanged+=+!eq(a.r,b.r);
 const ra=refCenter(r1,r2,a.r,base.hopSamples/base.sampleRate,target),rb=refCenter(r1,r2,b.r,next.hopSamples/next.sampleRate,target);
 const ea=a.s?.measured&&ra!==null?Math.abs(ra-a.s.center_cent):null,eb=b.s?.measured&&rb!==null?Math.abs(rb-b.s.center_cent):null;
 if(a.supported&&ea!==null)s.beforeLargeCenter+=+(ea>=600);
 if(b.supported&&eb!==null)s.afterLargeCenter+=+(eb>=600);
 if(!a.supported&&b.supported&&eb!==null){s.referenceGained++;s.gainedErrorOver50+=+(eb>50);s.gainedErrorOver600+=+(eb>=600);s.gainedMaxError=Math.max(s.gainedMaxError??0,eb)}
 if(a.supported&&b.supported&&ea!==null&&eb!==null){s.pairedReference++;s.pairedWorseOver10+=+(eb-ea>10);s.pairedBetterOver10+=+(ea-eb>10)}
 const ai=interval(base,target),bi=interval(next,target);stats.interval.selectionChanged+=+!eq(ai.sel,bi.sel);stats.interval.before+=+ai.supported;stats.interval.after+=+bi.supported;
 const ap=periodic(base),bp=periodic(next);stats.periodic.selectionChanged+=+!eq(ap.sel,bp.sel);stats.periodic.rateBefore+=+ap.rate;stats.periodic.rateAfter+=+bp.rate;stats.periodic.widthBefore+=+ap.width;stats.periodic.widthAfter+=+bp.width;
 const ag=glide(base),bg=glide(next);stats.glide.selectionChanged+=+!eq(ag.sel,bg.sel);stats.glide.before+=+ag.supported;stats.glide.after+=+bg.supported;
 const strip=s=>{if(!s)return s;const {estimator,...m}=s;return m};
 stats.glide.changedObservation+=+!eq(strip(ag.s),strip(bg.s));
 advanced(x,rate,base,next,r1,r2,target,stats.advanced);
}
function runFiles(files,variants){
 const refs=referencesFor(files),groups=new Map();
 for(let i=0;i<files.length;i++){
  const f=files[i],r1=refs[2*i],r2=refs[2*i+1];
  // Fixed declared C4 for the C4 set; otherwise rounded reference median
  // only for a counterfactual single-note snapshot comparison, not a claim
  // about what the singer intended (especially the changing exercises).
  const med=median(r1.filter(p=>voiced(p[1])).map(p=>p[1])),target=f.nominal_note==='C4'?440*2**(-9/12):med?440*2**(Math.round(12*Math.log2(med/440))/12):220;
  for(const [rate,gain,gate] of variants(f)){
   const x=readResampled(f.file,rate),y=gain===1?x:Float32Array.from(x,v=>v*gain);
   if(y.some(v=>!Number.isFinite(v)||Math.abs(v)>1))throw Error('Fixed gain clips');
   const key=[f.device??f.group,rate,gain,gate].join('/');
   if(!groups.has(key))groups.set(key,fresh());
   compare(y,rate,gate,r1,r2,target,groups.get(key));
  }
 }
 for(const [key,g] of groups)console.log(JSON.stringify({key,...g}));
}
function dynamic(dirs){
 const wanted=[['f2_scales_vibrato_a(1).wav','f2_scales_straight_e.wav','f2_long_trill_a.wav','f2_long_trillo_a.wav'],['F3','F7','F9','M1','M5','M9'].map(s=>s+' scale.wav')];
 if(dirs.length!==2)throw Error('Two fixed exercise dirs required');
 return dirs.flatMap((d,i)=>{
  const actual=fs.readdirSync(d).filter(f=>f.endsWith('.wav')).sort();
  assert.deepEqual(actual,[...wanted[i]].sort());
  return actual.map(f=>({file:path.resolve(d,f),group:i?'scale':'f2'}));
 });
}
function synthetic(){
 // Mathematical exercises, never repertoire. Unambiguous time-varying
 // source frequency; silence has no reference. No singing-quality labels.
 for(const rate of [44100,48000])for(const kind of ['steady','trueHigh','up8','down8','gapUp8','periodic','glide']){
  const g=fresh();
  for(const base of [130.8128,220,330])for(const weak of [false,true]){
   const exact=t=>{
    if(kind==='trueHigh')return base*2;
    if(kind==='gapUp8'&&t>=1&&t<1.4)return 0;
    if(kind==='up8'||kind==='gapUp8')return t<(kind==='gapUp8'?1.4:1.2)?base:base*2;
    if(kind==='down8')return t<1.2?base*2:base;
    if(kind==='periodic')return base*2**(80*Math.sin(2*Math.PI*5*t)/1200);
    if(kind==='glide')return base*2**(Math.max(0,Math.min(1,(t-.8)/.8))*2/12);
    return base;
   };
   let phase=.3;const x=Float32Array.from({length:Math.round(rate*2.4)},(_,i)=>{
    const t=i/rate,f=exact(t);if(!f)return 0;phase+=2*Math.PI*f/rate;
    return (weak?.025:.10)*Math.sin(phase)+(weak?.18:.08)*Math.sin(2*phase+.3)+.025*Math.sin(3*phase+.2);
   });
   const reference=Array.from({length:241},(_,i)=>[i*.01,exact(i*.01)]);
   compare(x,rate,.005,reference,reference,base,g);
  }
  console.log(JSON.stringify({key:'synthetic/'+rate+'/'+kind,...g}));
 }
}
if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--synthetic'&&!args.length)synthetic();
 else if(mode==='--c4'&&args.length===1)runFiles(loadFiles(args[0]),f=>f.device==='nd'?[[44100,1,.005],[44100,1,.0025],[44100,8,.005]]:[[44100,1,.005],[44100,1,.0025],[44100,.25,.005]]);
 else if(mode==='--high'&&args.length===1){
  const actual=fs.readdirSync(args[0]).filter(f=>f.endsWith('.wav')).sort(),
   expected=[1,2,3,4,5,6,7,8,10].flatMap(n=>['g1','a1'].flatMap(p=>['o','u'].flatMap(v=>['breathy','normal','pressed'].map(m=>p+'_'+v+'_'+m+'_S'+n+'.wav')))).sort();
  assert.deepEqual(actual,expected);
  runFiles(actual.map(f=>({file:path.resolve(args[0],f),group:'high'})),()=>[[44100,1,.005],[48000,1,.005]]);
 }
 else if(mode==='--holdout')runFiles(filesFor(args),()=>[[44100,1,.005],[48000,1,.005]]);
 else if(mode==='--dynamic')runFiles(dynamic(args),()=>[[44100,1,.005],[48000,1,.005]]);
 else if(mode==='--egg'&&args.length===2){
  const ref=require('./quick-live-egg-probe.cjs').parseReference(fs.readFileSync(args[1],'utf8')),x=readResampled(args[0],44100);
  if(Math.abs(ref.at(-1)[0]-x.length/44100)>.011)throw Error('Physical reference duration mismatch');
  for(const gain of [1,4]){const g=fresh();compare(Float32Array.from(x,v=>v*gain),44100,.005,ref,ref,220,g);console.log(JSON.stringify({key:'egg/'+gain,...g}))}
 }else throw Error('Expected fixed local --c4, --holdout, --high, --dynamic, --egg or --synthetic inputs');
}
module.exports={compare,fresh,advanced};
