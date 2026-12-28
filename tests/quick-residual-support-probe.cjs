'use strict';
// Aggregate-only v8 diagnostic. Fixed authorized isolated vowel exercises,
// reference F0 only for evaluation; never for gate choice or correction.
// No audio, reference series, individual case labels or IDs are output.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {html,voiced,dist,nearest,note,filesFor,referencesFor,readResampled}=require('./quick-live-probe-input.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const {loadFiles,median}=require('./proutskova-c4-probe.cjs');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<=i)throw Error('App boundary');return html.slice(i,j)};
const block=k=>between('// BEGIN '+k,'// END '+k);
const {measureTargetPractice,clipTargetSnapshot,quickDetectedRange,quickCanRetryHigh,quickHeldReason,inputFrameEvidence}=new Function([
 between('function centeredCandidates','function offlineFrame'),
 block('INPUT SUPPORT'),block('TARGET PRACTICE'),between('function historyEstimator(','function newHistoryEntry('),
 between('function octaveOverlap(','function formatOctaveNotice('),block('CLIP TARGET SNAPSHOT'),block('QUICK PRACTICE SUPPORT'),
 'return {measureTargetPractice,clipTargetSnapshot,quickDetectedRange,quickCanRetryHigh,quickHeldReason,inputFrameEvidence}'
].join('\n'))();
const hz=m=>440*2**((m-69)/12);
const strict=(a,b,t)=>{const p=nearest(a,t),q=nearest(b,t);return voiced(p)&&voiced(q)&&dist(p,q)<=50?p:null};
const support=s=>!!s?.measured&&!s.uncertain;
const freshPoints=()=>({frames:0,reference:0,unknown:0,joint:0,missingReferenceVoiced:0,large:0,largeUp:0,largeDown:0,
 largeAlternateEvent:0,largeHigherEvent:0,largeNoAlternativeEvent:0,largeLowerAvailable:0,largeLowerQ95:0,largeCorrected:0,
 unknownDetected:0,missingReasons:{below_gate:0,edge:0,no_candidate:0,weak_candidate:0,unselected_candidate:0},missingHighEligible:0});
function waveform(source,rate){
 const step=Math.max(1,Math.floor(rate/12000)),sr=rate/step,x=new Float32Array(Math.floor(source.length/step));
 for(let i=0;i<x.length;i++){let n=0;for(let j=0;j<step;j++)n+=source[i*step+j];x[i]=n/step}
 return {x,sr};
}
function overlaps(events,t){return (events??[]).some(e=>e.start_s<=t&&t<e.end_s)}
function point(out,p,ref,analysis,wave){
 out.frames++;if(!voiced(ref)){out.unknown++;out.unknownDetected+=+voiced(p.f);return}
 out.reference++;
 if(!voiced(p.f)){
  out.missingReferenceVoiced++;
  const e=inputFrameEvidence(wave.x,wave.sr,p,analysis.sensitivity);assert.ok(Object.hasOwn(out.missingReasons,e.reason));
  out.missingReasons[e.reason]++;out.missingHighEligible+=+(e.reason==='below_gate'&&e.highGateEligible);return;
 }
 out.joint++;
 if(dist(p.f,ref)<600)return;
 out.large++;out.largeUp+=+(p.f>ref);out.largeDown+=+(p.f<ref);
 const lo=overlaps(analysis.octaveAlternatives?.events?.filter(e=>e.direction==='lower'),p.t),hi=overlaps(analysis.higherHarmonicAlternatives?.events,p.t);
 out.largeAlternateEvent+=+lo;out.largeHigherEvent+=+hi;out.largeNoAlternativeEvent+=+(!lo&&!hi);
 out.largeLowerAvailable+=+(p.candidates??[]).some(c=>c.q>=.76&&c.f<p.f&&dist(c.f,ref)<=50);
 out.largeLowerQ95+=+(p.candidates??[]).some(c=>c.q>=.95&&c.f<p.f&&dist(c.f,ref)<=50);
 out.largeCorrected+=+!!p.octaveCorrectionHz;
}
function quick(a,target){
 const r={start_s:0,end_s:a.duration,duration_s:a.duration};
 const take=w=>{const measurement=measureTargetPractice(a.frames,{...w,target_hz:target,intent:'direct',hop_s:a.hopSamples/a.sampleRate});
  return clipTargetSnapshot({...a,targetPractice:measurement},w)};
 const whole=take(r),proposal=quickDetectedRange(a,whole),selected=proposal?take(proposal):whole;
 // The app requires the user's explicit acceptance of a proposed range.
 // Also account for the retry that can become available after acceptance.
 const initialOffer=quickCanRetryHigh(a,whole,proposal),postSelectOffer=!!proposal&&quickCanRetryHigh(a,selected,null);
 return {whole,proposal,selected,r:proposal??r,supported:support(selected),initialOffer,postSelectOffer,
  eligible:initialOffer||postSelectOffer,reason:quickHeldReason(selected,a)};
}
function reasons(s){
 const w=s?.warning??'';
 return {missing:w.includes('有効な音程不足')||w.includes('検出率'),wide:w.includes('幅が広い')||w.includes('跳躍'),
  target:w.includes('目標との差が大きい'),alternate:w.includes('別周期'),recovered:w.includes('急変補正')};
}
function supportedComparison(analysis,q,r1,r2,target){
 // Same selected range and weighted cells; a reference that is sparse or
 // disagrees remains unknown. No assumption about quality or true voicing.
 const frames=analysis.frames.map(p=>({t:p.t,f:strict(r1,r2,p.t)}));
 const m=measureTargetPractice(frames,{...q.r,target_hz:target,intent:'direct',hop_s:analysis.hopSamples/analysis.sampleRate}).whole;
 if(m.status!=='measured'||m.coverage_pct<80||!support(q.selected))return null;
 const center=Math.abs(q.selected.center_cent-m.signed_median_cent),width=Math.abs(q.selected.width_cent-m.spread90_cent);
 return {center,width,refCoverage:m.coverage_pct};
}
const freshResult=()=>({recordings:0,wholeSupported:0,rangeProposed:0,supported:0,held:0,
 heldReasons:{missing:0,wide:0,target:0,alternate:0,recovered:0},lowEligibleCases:0,heldLowEligibleCases:0,
 lowLevelTextHeld:0,lowLevelTextHidden:0,initialOffer:0,postSelectOffer:0,
 residualFiles:0,supportedResidualFiles:0,supportedResidualOutsideFiles:0,heldResidualFiles:0,
 full:freshPoints(),selectedSupported:freshPoints(),selectedHeld:freshPoints(),
 supportedReference:0,unknownReferenceSupported:0,centerOver50:0,centerOver600:0,widthOver50:0,maxCenter:null,maxWidth:null,
 supportedWithUnknownPitch:0});
function one(source,rate,gate,r1,r2,target,out){
 const a=analyzePCM(source,rate,gate),q=quick(a,target),w=waveform(source,rate);
 const p=freshPoints(),selected=freshPoints(),outside=freshPoints();
 for(const f of a.frames){
  const ref=strict(r1,r2,f.t);point(p,f,ref,a,w);
  const inside=q.r.start_s<=f.t&&f.t<q.r.end_s;
  point(inside?selected:outside,f,ref,a,w);
 }
 const merge=(a,b)=>{for(const k in a)if(typeof a[k]==='object')merge(a[k],b[k]);else a[k]+=b[k]};
 out.recordings++;out.wholeSupported+=+support(q.whole);out.rangeProposed+=+!!q.proposal;out.supported+=+q.supported;out.held+=+!q.supported;
 const low=a.inputSupport.below_gate_high_eligible_count*a.inputSupport.hop_s>=.1;
 const belowRatio=a.inputSupport.counts.below_gate/a.inputSupport.frame_count;
 out.lowEligibleCases+=+low;out.heldLowEligibleCases+=+(!q.supported&&low);
 if(!q.supported){
  const why=reasons(q.selected);for(const k in why)out.heldReasons[k]+=+why[k];
  if(belowRatio>=.2){if(q.reason.includes('音が小さい、または無音'))out.lowLevelTextHeld++;else out.lowLevelTextHidden++}
 }
 out.initialOffer+=+q.initialOffer;out.postSelectOffer+=+q.postSelectOffer;
 out.residualFiles+=+(p.large>0);out.supportedResidualFiles+=+(q.supported&&selected.large>0);
 out.supportedResidualOutsideFiles+=+(q.supported&&outside.large>0);out.heldResidualFiles+=+(!q.supported&&selected.large>0);
 merge(out.full,p);merge(q.supported?out.selectedSupported:out.selectedHeld,selected);
 const ref=supportedComparison(a,q,r1,r2,target);
 if(q.supported){
  out.supportedWithUnknownPitch+=+(selected.unknownDetected>0);
  if(ref){out.supportedReference++;out.centerOver50+=+(ref.center>50);out.centerOver600+=+(ref.center>=600);
   out.widthOver50+=+(ref.width>50);out.maxCenter=Math.max(out.maxCenter??0,ref.center);out.maxWidth=Math.max(out.maxWidth??0,ref.width)}
  else out.unknownReferenceSupported++;
 }
 return {a,q,ref,low};
}
function freshRetry(){return {pairs:0,normalSupported:0,highSupported:0,highOnly:0,normalOnly:0,
 offered:0,offeredHighOnly:0,offeredHighOnlyRef:0,offeredHighOnlyGoodCenter:0,offeredHighOnlyGoodWidth:0,
 notOfferedHighOnly:0,notOfferedHighOnlyRef:0,notOfferedHighOnlyGoodCenter:0,notOfferedHighOnlyGoodWidth:0,
 notOfferedHighOnlyLowEligible:0,notOfferedHighOnlyReasons:{missing:0,wide:0,target:0,alternate:0,recovered:0},
 relaxedOffer:0,relaxedOfferHighOnly:0,relaxedOfferRefGoodBoth:0,relaxedOfferRefUnknown:0,
 pairedSupported:0,pairedCenterWorse50:0,pairedWidthWorse50:0,pairedCenterBetter50:0,pairedWidthBetter50:0,
 frameAdded:0,frameAddedRefSupported:0,frameAddedCorrectNote:0,frameAddedLarge:0,frameLost:0,frameLostRefSupported:0,
 sharedRefSupported:0,sharedNewLarge:0,sharedFixedLarge:0}};
function retry(out,n,h,r1,r2){
 out.pairs++;out.normalSupported+=+n.q.supported;out.highSupported+=+h.q.supported;
 const only=!n.q.supported&&h.q.supported;out.highOnly+=+only;out.normalOnly+=+(n.q.supported&&!h.q.supported);
 const offered=n.q.eligible;out.offered+=+offered;
 // Counterfactual: show the OPTIONAL retry whenever nothing is supported
 // and >=.1s of below-normal-gate frames would be eligible at high. The
 // high result still uses the unchanged strict support rules.
 const relaxed=!n.q.supported&&n.low&&!offered;
 out.relaxedOffer+=+relaxed;
 if(relaxed&&only){out.relaxedOfferHighOnly++;out.relaxedOfferRefGoodBoth+=+!!(h.ref&&h.ref.center<=50&&h.ref.width<=50);out.relaxedOfferRefUnknown+=+!h.ref}
 if(only){
  const k=offered?'offered':'notOffered';out[k+'HighOnly']++;
  if(h.ref){out[k+'HighOnlyRef']++;out[k+'HighOnlyGoodCenter']+=+(h.ref.center<=50);out[k+'HighOnlyGoodWidth']+=+(h.ref.width<=50)}
  if(!offered){out.notOfferedHighOnlyLowEligible+=+n.low;const why=reasons(n.q.selected);for(const key in why)out.notOfferedHighOnlyReasons[key]+=+why[key]}
 }
 if(n.q.supported&&h.q.supported&&n.ref&&h.ref){
  out.pairedSupported++;
  out.pairedCenterWorse50+=+(h.ref.center-n.ref.center>50);out.pairedWidthWorse50+=+(h.ref.width-n.ref.width>50);
  out.pairedCenterBetter50+=+(n.ref.center-h.ref.center>50);out.pairedWidthBetter50+=+(n.ref.width-h.ref.width>50);
 }
 assert.equal(n.a.frames.length,h.a.frames.length);
 for(let i=0;i<n.a.frames.length;i++){
  const a=n.a.frames[i],b=h.a.frames[i],r=strict(r1,r2,a.t);assert.equal(a.t,b.t);
  if(!voiced(a.f)&&voiced(b.f)){
   out.frameAdded++;
   if(voiced(r)){out.frameAddedRefSupported++;out.frameAddedCorrectNote+=+(note(b.f)===note(r));out.frameAddedLarge+=+(dist(b.f,r)>=600)}
  }else if(voiced(a.f)&&!voiced(b.f)){out.frameLost++;out.frameLostRefSupported+=+voiced(r)}
  else if(voiced(a.f)&&voiced(b.f)&&voiced(r)){
   out.sharedRefSupported++;
   const aa=dist(a.f,r)>=600,bb=dist(b.f,r)>=600;out.sharedNewLarge+=+(!aa&&bb);out.sharedFixedLarge+=+(aa&&!bb);
  }
 }
}
function targets(f,r1){
 if(f.nominal_note==='C4')return hz(60);
 if(f.group==='vocalset'){
  // No intended note label. Rounded independent reference median is a
  // hypothetical target for diagnostic comparison only, not ground truth.
  const m=median(r1.filter(p=>voiced(p[1])).map(p=>p[1]));if(!voiced(m))throw Error('No reference median');
  return hz(note(m));
 }
 const prefix=path.basename(f.file).split('_')[0];
 const expected={c1:60,e1:64,c:48,g:55,g1:67,a1:69};
 if(!Object.hasOwn(expected,prefix))throw Error('Unknown nominal exercise pitch');
 return hz(expected[prefix]);
}
function run(files,variants){
 const refs=referencesFor(files),groups=new Map();
 for(let i=0;i<files.length;i++){
  const f=files[i],r1=refs[2*i],r2=refs[2*i+1],target=targets(f,r1);
  for(const [rate,gain] of variants(f)){
   const x=readResampled(f.file,rate),y=gain===1?x:Float32Array.from(x,v=>v*gain);
   if(y.some(v=>!Number.isFinite(v)||Math.abs(v)>1))throw Error('Fixed gain clips');
   const key=[f.device??f.group,rate,gain].join('/');
   if(!groups.has(key))groups.set(key,{normal:freshResult(),high:freshResult(),retry:freshRetry()});
   const g=groups.get(key),n=one(y,rate,.005,r1,r2,target,g.normal),h=one(y,rate,.0025,r1,r2,target,g.high);retry(g.retry,n,h,r1,r2);
  }
 }
 for(const [key,g] of groups)console.log(JSON.stringify({key,...g}));
}
function high(dir){
 const actual=fs.readdirSync(dir).filter(f=>f.endsWith('.wav')).sort(),expected=[1,2,3,4,5,6,7,8,10].flatMap(n=>['g1','a1'].flatMap(p=>['o','u'].flatMap(v=>['breathy','normal','pressed'].map(m=>p+'_'+v+'_'+m+'_S'+n+'.wav')))).sort();
 assert.deepEqual(actual,expected);return actual.map(f=>({file:path.resolve(dir,f),group:'high'}));
}
function synthetic(){
 // Known mathematical single-note source plus deterministic white noise.
 // No source pitch is assigned to the pure-noise and two-source controls.
 for(const rate of [44100,48000])for(const kind of ['single','trueHigh','noiseOnly','twoSources']){
  const g={normal:freshResult(),high:freshResult(),retry:freshRetry()};
  const amps=kind==='noiseOnly'?[0]:[.0047,.007,.014];
  for(const amp of amps)for(const noise of [.001,.003,.006]){
   let seed=0x19a4a4d3;const f=kind==='trueHigh'?440:220;
   const x=Float32Array.from({length:rate*2},(_,i)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const t=i/rate,noisy=noise*(2*seed/4294967296-1);
    return amp*Math.sin(2*Math.PI*f*t)+(kind==='twoSources'?amp*Math.sin(2*Math.PI*311.127*t+.7):0)+noisy;
   });
   const ref=Array.from({length:201},(_,i)=>[i*.01,kind==='single'||kind==='trueHigh'?f:null]);
   const n=one(x,rate,.005,ref,ref,220,g.normal),h=one(x,rate,.0025,ref,ref,220,g.high);retry(g.retry,n,h,ref,ref);
  }
  console.log(JSON.stringify({key:['synthetic',rate,kind].join('/'),...g}));
 }
}
if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--synthetic'&&!args.length)synthetic();
 else if(mode==='--c4'&&args.length===1)run(loadFiles(args[0]),f=>f.device==='nd'?[[44100,1],[44100,8]]:[[44100,1],[44100,.25]]);
 else if(mode==='--holdout')run(filesFor(args),()=>[[44100,1],[48000,1]]);
 else if(mode==='--high'&&args.length===1)run(high(args[0]),()=>[[44100,1],[48000,1]]);
 else throw Error('Expected fixed local --c4, --holdout, --high or --synthetic inputs');
}
module.exports={one,retry,freshResult,freshRetry,quick,supportedComparison,strict,point,freshPoints};
