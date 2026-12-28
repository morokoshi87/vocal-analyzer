'use strict';
// Research-only original C4 isolated vowels. Diagnose the stages of the
// existing estimates; no target-conditioned correction or per-frame output.
const {html,voiced,dist,note,nearest,filesFor,referencesFor,displaySupports,readResampled,liveProbe}=require('./quick-live-probe-input.cjs');
const {localCandidate,alternatives}=require('./quick-live-causal-probe.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const {loadFiles}=require('./proutskova-c4-probe.cjs');
const start=html.indexOf('// BEGIN OCTAVE ALTERNATIVES'),end=html.indexOf('// END OCTAVE ALTERNATIVES',start);
const {octaveLocalEvidence,octaveSupported}=new Function(html.slice(start,end)+';return {octaveLocalEvidence,octaveSupported}')();
function signed(a,b){return 1200*Math.log2(a/b)}
function near(a,b,tol=50){return voiced(a)&&voiced(b)&&dist(a,b)<=tol}
function direction(f,ref){
 if(!voiced(f)||!voiced(ref))return 'missing';
 const d=signed(f,ref);
 if(Math.abs(d)<600)return 'notLarge';
 if(Math.abs(d-1200)<=100)return 'upOctave';
 if(Math.abs(d+1200)<=100)return 'downOctave';
 return d>0?'otherUp':'otherDown';
}
function strictReference(ref60,ref90,t){
 const a=nearest(ref60,t),b=nearest(ref90,t);
 return near(a,b)?a:null;
}
function directionCounts(){return {missing:0,notLarge:0,upOctave:0,downOctave:0,otherUp:0,otherDown:0}}
function stageStats(){return {directions:directionCounts(),referenceUnknown:0,reference:0,large:0,largeInitialGood:0,largeLocalGood:0,largeAnyReachable:0,
 largeCandidate95:0,largeHarmonicGood:0,largeTrackGood:0,largeFlagged:0,largeFlagNear:0,largeDirectWave:0,largeDirectWaveNear:0,
 goodFlagged:0,goodDirectWave:0,largeWaveMeasured:0,largeWaveLongCorr:0,largeWaveHalfCorr:0,largeWaveOddVerySmall:0,largeWaveOddAbove:0,
 missingReachable:0,largeFiles:0,maxLargeRun:0}};
function offlinePoint(s,p,ref,events,wave){
 if(!voiced(ref)){s.referenceUnknown++;return false}
 s.reference++;const k=direction(p.f,ref);s.directions[k]++;
 const candidates=p.candidates||[],reachable=candidates.some(c=>c.q>=.76&&near(c.f,ref));
 if(k==='missing'){if(reachable)s.missingReachable++;return false}
 const flag=events.filter(e=>p.t>=e.start_s&&p.t<e.end_s),wv=octaveSupported(wave);
 if(k==='notLarge'){if(flag.length)s.goodFlagged++;if(wv)s.goodDirectWave++;return false}
 s.large++;if(near(p.initialHz,ref))s.largeInitialGood++;if(near(p.baselineHz,ref))s.largeLocalGood++;
 if(reachable)s.largeAnyReachable++;if(candidates.some(c=>c.q>=.95&&near(c.f,ref)))s.largeCandidate95++;
 if(near(p.harmonicEvidenceHz,ref))s.largeHarmonicGood++;if(near(p.preSpectralHz??p.f,ref))s.largeTrackGood++;
 if(flag.length)s.largeFlagged++;if(flag.some(e=>near(e.lower_hz??e.alternative_candidate_hz,ref)))s.largeFlagNear++;
 if(wv)s.largeDirectWave++;if(wv&&near(wave.lower_hz,ref))s.largeDirectWaveNear++;
 if(wave){s.largeWaveMeasured++;if(wave.long_corr>=.94)s.largeWaveLongCorr++;if(wave.half_corr>=.80)s.largeWaveHalfCorr++;
  if(wave.odd_energy_fraction<.01)s.largeWaveOddVerySmall++;if(wave.odd_energy_fraction>.15)s.largeWaveOddAbove++;}
 return true;
}
// Diagnostic alternative only. Existing accepted estimate remains unchanged;
// a lower candidate needs its own high periodicity and resolved odd energy.
function waveCandidate(p,w){
 if(!voiced(p?.f)||!octaveSupported(w)||!Number.isFinite(p.q))return null;
 const options=(p.candidates||[]).filter(c=>c.q>=.95&&c.q>=p.q-.04&&near(c.f,w.lower_hz)&&near(2*c.f,p.f));
 options.sort((a,b)=>b.q-a.q||dist(a.f,w.lower_hz)-dist(b.f,w.lower_hz));
 return options[0]?.f??null;
}
function runSupport(frames,values,min){
 if(frames.length!==values.length)throw Error('Misaligned research series');
 const out=new Array(values.length).fill(null);
 for(let i=0;i<values.length;){
  if(!voiced(values[i])){i++;continue}
  let j=i+1;
  while(j<values.length&&voiced(values[j])&&frames[j].t-frames[j-1].t<=.015&&near(values[j],values[j-1],35))j++;
  if(j-i>=min)for(let k=i;k<j;k++)out[k]=values[k];
  i=j;
 }
 return out;
}
// Reject a complete proposed block when changing it would introduce a
// new >=600c boundary between adjacent observed frames. No reference is
// used here. Existing large jumps may be removed, so real transitions
// still need independent checks before considering a production change.
function rejectNewJumpBlocks(frames,proposed){
 if(frames.length!==proposed.length)throw Error('Misaligned candidates');
 const out=proposed.slice();
 for(let i=0;i<out.length;){
  if(!voiced(proposed[i])){i++;continue}
  let j=i+1;
  while(j<out.length&&voiced(proposed[j])&&frames[j].t-frames[j-1].t<=.015)j++;
  let reject=false;
  for(let k=Math.max(1,i);k<=Math.min(j,frames.length-1);k++){
   const a=frames[k-1],b=frames[k];if(b.t-a.t>.015||!voiced(a.f)||!voiced(b.f))continue;
   const af=k-1>=i&&k-1<j?proposed[k-1]:a.f,bf=k>=i&&k<j?proposed[k]:b.f;
   if(dist(a.f,b.f)<600&&dist(af,bf)>=600){reject=true;break}
  }
  if(reject)for(let k=i;k<j;k++)out[k]=null;
  i=j;
 }
 return out;
}
function variantStats(){return {changed:0,unknownChanged:0,large:0,repaired:0,newLarge:0,correctNoteLost:0,correctNoteGained:0,joint:0,absErrorSum:0,jumps:0,newJumps:0,newJumpsRefStable:0,removedJumps:0,removedJumpsRefChanging:0}}
function variantPoint(s,p,replacement,ref){
 const base=p.f,change=voiced(replacement),f=change?replacement:base;
 if(!voiced(ref)){if(change)s.unknownChanged++;return}
 if(!voiced(base)||!voiced(f))return;
 s.joint++;if(change)s.changed++;
 const before=dist(base,ref),after=dist(f,ref);
 s.absErrorSum+=after;if(after>=600)s.large++;
 if(before>=600&&after<600)s.repaired++;
 if(before<600&&after>=600)s.newLarge++;
 if(note(base)===note(ref)&&note(f)!==note(ref))s.correctNoteLost++;
 if(note(base)!==note(ref)&&note(f)===note(ref))s.correctNoteGained++;
}
function continuity(s,previous,current,pastAlt,nowAlt,pastRef,nowRef){
 if(!previous||current.t-previous.t>.015||!voiced(previous.f)||!voiced(current.f))return;
 const before=dist(previous.f,current.f)>=600,after=dist(pastAlt??previous.f,nowAlt??current.f)>=600;
 if(after)s.jumps++;
 if(after&&!before){s.newJumps++;if(voiced(pastRef)&&voiced(nowRef)&&dist(pastRef,nowRef)<600)s.newJumpsRefStable++}
 if(before&&!after){s.removedJumps++;if(voiced(pastRef)&&voiced(nowRef)&&dist(pastRef,nowRef)>=600)s.removedJumpsRefChanging++}
}
function displayStats(){return {strict:0,unknown:0,displayed:0,large:0,correctNote:0,allDirections:directionCounts(),q95Directions:directionCounts(),
 largeFastNear:0,largeSlowNear:0,largeLocal45Near:0,largeLocal30Near:0,largeOfflineNear:0,
 gates:Object.fromEntries(['q98','dualHold','bothLowerEvidence'].map(k=>[k,{largeHeld:0,correctNoteHeld:0,otherHeld:0,unknownHeld:0}]))}}
function holdChoices(r,a,b,alt){
 const high=displaySupports(r);
 const supportedLow=p=>!!(displaySupports(p)&&p.harmonicEvidenceHz&&near(p.f,r.f/2));
 return {q98:high&&r.q<.98,dualHold:high&&!voiced(alt.dualHold),
  bothLowerEvidence:high&&supportedLow(a)&&supportedLow(b)&&near(a.f,b.f)};
}
function livePoint(s,r,ref,a,b,alt,off){
 const choices=holdChoices(r,a,b,alt);
 if(!voiced(ref)){s.unknown++;for(const k in choices)if(choices[k])s.gates[k].unknownHeld++;return}
 s.strict++;s.allDirections[direction(r?.f,ref)]++;
 const base=displaySupports(r)?r.f:null;
 const d=direction(base,ref);s.q95Directions[d]++;
 if(!voiced(base))return;
 s.displayed++;const big=d!=='notLarge',same=note(base)===note(ref);
 if(big){
  s.large++;if(near(r.fast?.f,ref))s.largeFastNear++;if(near(r.slow?.f,ref))s.largeSlowNear++;
  if(near(a?.f,ref))s.largeLocal45Near++;if(near(b?.f,ref))s.largeLocal30Near++;if(near(off,ref))s.largeOfflineNear++;
 }
 if(same)s.correctNote++;
 for(const k in choices)if(choices[k])s.gates[k][big?'largeHeld':same?'correctNoteHeld':'otherHeld']++;
}
function run(x,rate,gate,ref60,ref90,lo=x.length/rate/2-.4,hi=x.length/rate/2+.4){
 const a=analyzePCM(x,rate,gate,true,false),st=stageStats(),ds=displayStats();
 const step=Math.max(1,Math.floor(rate/12000)),sr=rate/step,y=new Float32Array(Math.floor(x.length/step));
 for(let i=0;i<y.length;i++){let sum=0;for(let j=0;j<step;j++)sum+=x[i*step+j];y[i]=sum/step}
 const events=[...a.octaveAlternatives.events,...a.higherHarmonicAlternatives.events];let consecutive=0;
 const widths=a.frames.map(p=>voiced(p.f)&&p.f/2>=40&&p.f/2<=1100?octaveLocalEvidence(y,sr,p.t,p.f/2):null);
 const raw=a.frames.map((p,i)=>waveCandidate(p,widths[i]));
 const noRecovered=runSupport(a.frames,raw.map((f,i)=>a.frames[i].gapRecoveryHz?null:f),5);
 const candidates={baseline:raw.map(()=>null),raw,run3:runSupport(a.frames,raw,3),run5:runSupport(a.frames,raw,5),run8:runSupport(a.frames,raw,8),run5NoRecovered:noRecovered,run5SafeBlock:rejectNewJumpBlocks(a.frames,noRecovered)};
 const variants=Object.fromEntries(Object.keys(candidates).map(k=>[k,variantStats()]));
 for(let i=0;i<a.frames.length;i++){
  const p=a.frames[i];if(p.t<lo||p.t>hi)continue;
  const q=strictReference(ref60,ref90,p.t);
  if(offlinePoint(st,p,q,events,widths[i])){consecutive++;st.maxLargeRun=Math.max(st.maxLargeRun,consecutive)}
  else consecutive=0;
  for(const k in variants){
   variantPoint(variants[k],p,candidates[k][i],q);
   const prev=a.frames[i-1];
   if(prev&&prev.t>=lo)continuity(variants[k],prev,p,candidates[k][i-1],candidates[k][i],strictReference(ref60,ref90,prev.t),q);
  }
 }
 if(st.large)st.largeFiles=1;
 const off=a.frames.map(p=>[p.t,p.f]),N=8192,hop=Math.round(rate*.02),live=liveProbe(gate,true);
 for(let end=N;end<=x.length;end+=hop){
  const t=end/rate,buffer=x.subarray(end-N,end),r=live.run(buffer,t,rate);
  if(t<lo||t>hi)continue;
  const {p}=localCandidate(buffer,rate,gate),b=localCandidate(buffer,rate,gate,.030).p;
  const alt=alternatives(r,p,b,[],0,gate);
  livePoint(ds,r,strictReference(ref60,ref90,t),p,b,alt,nearest(off,t));
 }
 return {offline:st,live:ds,variants};
}
function combine(a,b){
 for(const k of Object.keys(a)){
  if(typeof a[k]==='object')combine(a[k],b[k]);
  else if(k==='maxLargeRun')a[k]=Math.max(a[k],b[k]);
  else a[k]+=b[k];
 }
}
function overall(){return {files:0,offline:stageStats(),live:displayStats(),variants:Object.fromEntries(['baseline','raw','run3','run5','run8','run5NoRecovered','run5SafeBlock'].map(k=>[k,variantStats()]))}}
function main(dir){
 const files=loadFiles(dir),refs=referencesFor(files),groups=new Map();
 for(let i=0;i<files.length;i++){
  const f=files[i],raw=readResampled(f.file,44100);
  for(const [gain,gate] of f.device==='nd'?[[1,.005],[1,.0025],[8,.005]]:[[1,.005],[1,.0025],[.25,.005]]){
   const x=gain===1?raw:Float32Array.from(raw,v=>gain*v);
   if(x.some(v=>!Number.isFinite(v)||Math.abs(v)>1))throw Error('Fixed gain clips');
   const r=run(x,44100,gate,refs[2*i],refs[2*i+1]);
   for(const mode of ['all',f.mode]){
    const k=[f.device,gain,gate,mode].join('/');
    if(!groups.has(k))groups.set(k,overall());
    const g=groups.get(k);g.files++;combine(g.offline,r.offline);combine(g.live,r.live);combine(g.variants,r.variants);
   }
  }
 }
 for(const [key,g] of groups)console.log(JSON.stringify({key,...g}));
}
function synthetic(){
 // Mathematical basic-note controls, not melodies, no artistic samples.
 for(const rate of [44100,48000])for(const kind of ['steadyLow','trueHigh','up8','down8','gapUp8','envelopeChange']){
  const g=overall();
  for(const base of [110,130.8128,220,330,440])for(const weak of [false,true]){
   const exact=t=>{
    if(kind==='trueHigh')return base*2;
    if(kind==='gapUp8'&&t>=.95&&t<1.05)return 0;
    if(kind==='up8'||kind==='gapUp8')return t<(kind==='gapUp8'?1.05:1)?base:base*2;
    if(kind==='down8')return t<1?base*2:base;
    return base;
   };
   let phase=.3;
   const x=Float32Array.from({length:rate*2},(_,i)=>{
    const t=i/rate,f=exact(t);if(!f)return 0;phase+=2*Math.PI*f/rate;
    if(kind==='trueHigh')return .18*Math.sin(phase)+.025*Math.sin(2*phase);
    const w=kind==='envelopeChange'?Math.max(0,Math.min(1,(t-.92)/.08)):weak?1:0;
    return (.10-.075*w)*Math.sin(phase)+(.08+.10*w)*Math.sin(2*phase+.3)+(.025+.015*w)*Math.sin(3*phase+.2);
   });
   const ref=Array.from({length:201},(_,i)=>[i*.01,exact(i*.01)]);
   const r=run(x,rate,.005,ref,ref,.4,1.8);g.files++;combine(g.offline,r.offline);combine(g.live,r.live);combine(g.variants,r.variants);
  }
  console.log(JSON.stringify({key:['synthetic',rate,kind].join('/'),...g}));
 }
}
function holdout(args,dynamic=false){
 // Separate, already-lawful fixed VQS/VocalSet collections; no new data
 // or label selection, no reference/target information in the candidate.
 let files;
 if(dynamic){
  const fs=require('node:fs'),path=require('node:path');
  const wanted=[['f2_scales_vibrato_a(1).wav','f2_scales_straight_e.wav','f2_long_trill_a.wav','f2_long_trillo_a.wav'],['F3','F7','F9','M1','M5','M9'].map(s=>s+' scale.wav')];
  if(args.length!==2)throw Error('Expected two fixed isolated exercise dirs');
  files=args.flatMap((d,i)=>{
   const actual=fs.readdirSync(d).filter(f=>f.endsWith('.wav')).sort();
   if(JSON.stringify(actual)!==JSON.stringify([...wanted[i]].sort()))throw Error('Unexpected fixed exercise subset');
   return actual.map(f=>({file:path.resolve(d,f),group:i?'scale':'f2'}));
  });
 }else files=filesFor(args);
 const refs=referencesFor(files),groups=new Map();
 for(let i=0;i<files.length;i++)for(const rate of [44100,48000]){
  const f=files[i],x=readResampled(f.file,rate);
  const r=run(x,rate,.005,refs[2*i],refs[2*i+1],.4,x.length/rate-.2),key=['holdout',f.group,rate].join('/');
  if(!groups.has(key))groups.set(key,overall());
  const g=groups.get(key);g.files++;combine(g.offline,r.offline);combine(g.live,r.live);combine(g.variants,r.variants);
 }
 for(const [key,g] of groups)console.log(JSON.stringify({key,...g}));
}
function pairedEgg(mic,csv){
 const fs=require('node:fs'),{parseReference}=require('./quick-live-egg-probe.cjs');
 const ref=parseReference(fs.readFileSync(csv,'utf8')),x=readResampled(mic,44100);
 if(Math.abs(ref.at(-1)[0]-x.length/44100)>.011)throw Error('Reference and MIC duration mismatch');
 for(const gain of [1,4]){
  const y=Float32Array.from(x,v=>v*gain);if(y.some(v=>!Number.isFinite(v)||Math.abs(v)>1))throw Error('Fixed gain clips');
  // One selective physical-channel reference, passed twice only to reuse
  // the alignment routine; not two independent reference methods.
  console.log(JSON.stringify({key:'paired-egg/'+gain,...run(y,44100,.005,ref,ref,.4,y.length/44100-.2)}));
 }
}
if(require.main===module){
 if(process.argv[2]==='--dynamic-holdout')holdout(process.argv.slice(3),true);
 else if(process.argv[2]==='--holdout')holdout(process.argv.slice(3));
 else if(process.argv[2]==='--paired-egg'&&process.argv.length===5)pairedEgg(process.argv[3],process.argv[4]);
 else if(process.argv.length===3){if(process.argv[2]==='--synthetic')synthetic();else main(process.argv[2])}
 else throw Error('Expected fixed local C4 folder, --synthetic, --holdout fixed-vqs-dirs/--vocalset-only dir, or --paired-egg local-mic.wav local-egg.csv');
}
module.exports={direction,stageStats,offlinePoint,displayStats,holdChoices,livePoint,run,combine,waveCandidate,runSupport,variantStats,variantPoint,continuity,rejectNewJumpBlocks};
