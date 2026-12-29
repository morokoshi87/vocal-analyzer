'use strict';
// Research only: isolate the actual raw waveform gate, consecutive cells
// and lower-period anchors. Never change F0, or use a reference to select
// a candidate. Aggregate-only output from licensed isolated exercises.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
const {html,filesFor,referencesFor,readResampled,nearest,dist,voiced}=require('./quick-live-probe-input.cjs');
const {analyzePCM}=require('./reanalyze.cjs'),{quick,strict}=require('./quick-residual-support-probe.cjs');
const {chooseLowerCandidate,continuousLowerBlocks}=require('./octave-continuity-candidate.cjs');
const {findAlternative}=require('./higher-harmonic-selection-probe.cjs');
const start=html.indexOf('// BEGIN HIGHER HARMONIC ALTERNATIVES'),end=html.indexOf('// END HIGHER HARMONIC ALTERNATIVES');
assert.ok(start>=0&&end>start);
const {higherHarmonicFrameEvidence:rawApp,higherHarmonicAggregate:aggregate}=new Function(html.slice(start,end)+';return {higherHarmonicFrameEvidence,higherHarmonicAggregate}')();
// Instrument the actual released waveform gate, not a second threshold
// implementation. For diagnostic/error frames only; assert parity below.
function tracedSource(src){
 const changes=[
  ['function higherHarmonicFrameEvidence(x,sr,p){','function higherHarmonicFrameEvidence(x,sr,p,trace){'],
  ['if(power(k*low)<.10)continue;','const dominant=power(k*low),attempt={k,candidate:c.f,dominant,partials:[]};trace.push(attempt);if(dominant<.10)continue;'],
  ['if(v<.015||v<1.5*Math.max(power(f-.35*low),power(f+.35*low))||\n      v<.90*Math.max(power(f-.10*low),power(f+.10*low)))continue;',
   'const wide=v>=1.5*Math.max(power(f-.35*low),power(f+.35*low)),center=v>=.90*Math.max(power(f-.10*low),power(f+.10*low));attempt.partials.push({h,v,wide,center});if(v<.015||!wide||!center)continue;'],
  ['if(divisor===1)return {f:low,candidate:c.f,k,q:c.q,peak:strongest};','attempt.divisor=divisor;if(divisor===1)return {f:low,candidate:c.f,k,q:c.q,peak:strongest};']
 ];
 for(const [a,b] of changes){assert.equal(src.split(a).length,2,'Waveform source changed');src=src.replace(a,b)}
 return src;
}
// Non-released dominant-peak variants: keep all other released waveform,
// candidate and peak criteria exactly. No reference in the decision.
function dominantVariant(kind){
 const src=html.slice(start,end),find='if(power(k*low)<.10)continue;';
 assert.equal(src.split(find).length,2);
 const replacement={
  power05:'if(power(k*low)<.05)continue;',
  power025:'if(power(k*low)<.025)continue;',
  nearby:'if(Math.max(power(k*low),power((k-.1)*low),power((k-.05)*low),power((k+.05)*low),power((k+.1)*low))<.10)continue;',
  cents25:'if(Math.max(...[-25,-12.5,0,12.5,25].map(c=>power(k*low*2**(c/1200))))<.10)continue;',
  cents25floor:'if(power(k*low)<.025||Math.max(...[-25,-12.5,0,12.5,25].map(c=>power(k*low*2**(c/1200))))<.10)continue;'
 }[kind];
 assert.ok(replacement);
 return new Function(src.replace(find,replacement)+';return higherHarmonicFrameEvidence')();
}
const DOMINANT=Object.fromEntries(['power05','power025','nearby','cents25','cents25floor'].map(k=>[k,dominantVariant(k)]));
const tracedRaw=new Function(tracedSource(html.slice(start,end))+';return higherHarmonicFrameEvidence')();
function traceReason(p,x,sr,reference,expected,ratio){
 const attempts=[],got=tracedRaw(x,sr,p,attempts);assert.deepEqual(got,expected);
 const a=attempts.find(v=>v.k===ratio&&dist(v.candidate,reference)<=50);
 if(!a)return 'notReached';
 if(a.dominant<.10)return 'dominant';
 if(!a.partials.some(v=>v.v>=.015))return 'weakNonmultiple';
 if(!a.partials.some(v=>v.v>=.015&&v.wide))return 'widePeak';
 if(!a.partials.some(v=>v.v>=.015&&v.wide&&v.center))return 'centerPeak';
 if(a.divisor!==1)return 'sharedDivisor';
 return 'passed';
}
function anchor(frames,from,to,med){
 let n=0,run=0,longest=0;
 for(let z=Math.max(0,from);z<Math.min(frames.length,to);z++){
  const p=frames[z];
  if(p.f>0&&!p.gapRecoveryHz&&dist(p.f,med)<=75){n++;run++;longest=Math.max(run,longest)}else run=0;
 }
 return n>=12&&longest>=5;
}
function segments(frames,raw){
 assert.equal(frames.length,raw.length);
 const rows=[];
 for(let i=0;i<raw.length;){
  if(!raw[i]){i++;continue}
  let j=i+1;
  while(j<raw.length&&raw[j]&&raw[j].k===raw[i].k&&dist(raw[j].f,raw[j-1].f)<=35&&frames[j].t-frames[j-1].t<=.015)j++;
  const med=raw.slice(i,j).map(p=>p.f).sort((a,b)=>a-b)[Math.floor((j-i)/2)];
  rows.push({i,j,before:anchor(frames,i-40,i,med),after:anchor(frames,j,j+40,med)});
  i=j;
 }
 return rows;
}
function select(frames,raw,runs,rule,hop,duration){
 const chosen=raw.map(()=>null),events=[];
 for(const x of runs){
  if(x.j-x.i<rule.min||Number(x.before)+Number(x.after)<rule.anchors)continue;
  for(let i=x.i;i<x.j;i++)chosen[i]=raw[i];
  events.push({start_s:Math.max(0,frames[x.i].t-hop/2),end_s:Math.min(duration,frames[x.j-1].t+hop/2),frame_count:x.j-x.i,ratio:raw[x.i].k});
 }
 return {chosen,events};
}
// Predeclared probes: reproduce current rule, then remove ONE context
// restriction, increase required duration, or use two weaker partials.
const RULES=[
 {key:'current',cut:.015,partials:1,min:5,anchors:2},
 {key:'one_anchor',cut:.015,partials:1,min:5,anchors:1},
 {key:'long_one_anchor',cut:.015,partials:1,min:10,anchors:1},
 {key:'no_anchor',cut:.015,partials:1,min:5,anchors:0},
 {key:'long_no_anchor',cut:.015,partials:1,min:15,anchors:0},
 {key:'short_both',cut:.015,partials:1,min:3,anchors:2},
 {key:'weak_both',cut:.003,partials:1,min:5,anchors:2},
 {key:'weak_short_both',cut:.003,partials:1,min:3,anchors:2},
 {key:'weak_phase_both',cut:.003,partials:1,phaseGuard:true,min:5,anchors:2},
 {key:'two_weak_both',cut:.003,partials:2,min:5,anchors:2},
 {key:'two_weak_one',cut:.003,partials:2,min:5,anchors:1},
 {key:'two_weak_long_one',cut:.003,partials:2,min:10,anchors:1},
 {key:'two_weak_long_none',cut:.003,partials:2,min:15,anchors:0},
 {key:'dom05_both',cut:.015,partials:1,dominant:'power05',min:5,anchors:2},
 {key:'dom025_both',cut:.015,partials:1,dominant:'power025',min:5,anchors:2},
 {key:'dom05_short_both',cut:.015,partials:1,dominant:'power05',min:3,anchors:2},
 {key:'dom_nearby_both',cut:.015,partials:1,dominant:'nearby',min:5,anchors:2},
 {key:'dom_cents25_both',cut:.015,partials:1,dominant:'cents25',min:5,anchors:2},
 {key:'dom_cents25_floor_both',cut:.015,partials:1,dominant:'cents25floor',min:5,anchors:2}
];
const keyFor=r=>r.dominant??[String(r.cut),r.partials,!!r.phaseGuard].join('/');
const freshRule=()=>({events:0,points:0,refUnknown:0,refKnown:0,refNearCurrent:0,refLarge:0,largeCandidateNearRef:0,largeCandidateWrong:0,midDifference:0,
 baselineSupported:0,alternativeSupported:0,supportLost:0,supportGained:0,supportLostLargeReference:0,supportLostWithoutLargeKnown:0,supportLostUnknownReference:0});
const fresh=()=>({recordings:0,frames:0,joint:0,correctWithin50:0,large:0,multiple2:0,multiple3to8:0,otherLarge:0,
 lowerPresent:0,lowerQ95:0,refCorrectOtherLowerQ95:0,octaveWaveChoice:0,octaveBlockChoice:0,
 higherEligibleRef:0,higherRawRef:0,higherRawWrong:0,higherRawRefShort:0,higherRawRefNoAnchor:0,higherRawRefOneAnchor:0,higherRawRefBothAnchors:0,
 higherEventLarge:0,lowerEventLarge:0,noEventLarge:0,ratios:{},waveGateReasons:{ineligible:0,notReached:0,dominant:0,weakNonmultiple:0,widePeak:0,centerPeak:0,sharedDivisor:0,passed:0},rules:Object.fromEntries(RULES.map(x=>[x.key,freshRule()]))});
function waveform(pcm,rate){
 const step=Math.max(1,Math.floor(rate/12000)),sr=rate/step,x=new Float32Array(Math.floor(pcm.length/step));
 for(let i=0;i<x.length;i++){let v=0;for(let j=0;j<step;j++)v+=pcm[i*step+j];x[i]=v/step}
 return {x,sr};
}
function classify(a,target,ref,raws,out,wave){
 const {frames}=a,{x,sr}=wave,hop=a.hopSamples/a.sampleRate,duration=x.length/sr;
 assert.equal(frames.length,ref.length);
 const base=quick(a,target),raw=raws.get('0.015/1/false'),runs=segments(frames,raw),byIndex=new Map(),allRuns=new Map();
 for(const [key,values] of raws)allRuns.set(key,key==='0.015/1/false'?runs:segments(frames,values));
 for(const r of runs)for(let i=r.i;i<r.j;i++)byIndex.set(i,r);
 const oct=frames.map(p=>chooseLowerCandidate(p,x,sr)),blocks=continuousLowerBlocks(frames,oct);
 out.recordings++;out.frames+=frames.length;
 for(let i=0;i<frames.length;i++){
  const p=frames[i],r=ref[i];
  if(!voiced(p.f)||!voiced(r))continue;
  out.joint++;
  if(dist(p.f,r)<=50){
   out.correctWithin50++;
   if(p.candidates.some(c=>c.f<p.f&&dist(c.f,r)>=600&&c.q>=.95))out.refCorrectOtherLowerQ95++;
  }
  if(dist(p.f,r)<600)continue;
  out.large++;
  const k=Math.round(p.f/r),ratio=k>=2&&dist(p.f,k*r)<=50?k:0;
  if(ratio===2)out.multiple2++;else if(ratio>=3&&ratio<=8)out.multiple3to8++;else out.otherLarge++;
  out.ratios[String(ratio)]=(out.ratios[String(ratio)]??0)+1;
  const candidates=p.candidates.filter(c=>c.f<p.f&&dist(c.f,r)<=50);
  out.lowerPresent+=+(candidates.length>0);out.lowerQ95+=+candidates.some(c=>c.q>=.95&&c.q>=p.q-.04);
  out.octaveWaveChoice+=+!!(oct[i]&&dist(oct[i].f,r)<=50);out.octaveBlockChoice+=+!!(blocks[i]&&dist(blocks[i].f,r)<=50);
  const higher=a.higherHarmonicAlternatives.events.some(e=>e.start_s<=p.t&&p.t<e.end_s),lower=a.octaveAlternatives.events.some(e=>e.direction==='lower'&&e.start_s<=p.t&&p.t<e.end_s);
  out.higherEventLarge+=+higher;out.lowerEventLarge+=+lower;out.noEventLarge+=+(!higher&&!lower);
  if(ratio>=3&&ratio<=8){
   const eligible=!p.gapRecoveryHz&&p.q>=.76&&candidates.some(c=>c.q>=.90&&c.q>=p.q-.04&&c.f>=100&&dist(p.f,ratio*c.f)<=50);
   out.higherEligibleRef+=+eligible;
   const z=raw[i];
   out.waveGateReasons[eligible?traceReason(p,x,sr,r,z,ratio):'ineligible']++;
   if(!z)continue;
   if(dist(z.f,r)>50){out.higherRawWrong++;continue}
   out.higherRawRef++;
   const run=byIndex.get(i);
   if(run.j-run.i<5)out.higherRawRefShort++;
   else if(run.before&&run.after)out.higherRawRefBothAnchors++;
   else if(run.before||run.after)out.higherRawRefOneAnchor++;
   else out.higherRawRefNoAnchor++;
  }
 }
 for(const rule of RULES){
  const rawKey=keyFor(rule),values=raws.get(rawKey),rs=allRuns.get(rawKey),result=select(frames,values,rs,rule,hop,duration),s=out.rules[rule.key];
  if(rule.key==='current'){
   const actual=aggregate(frames,raw,duration,hop);
   assert.deepEqual(actual.events.map(({start_s,end_s,frame_count,ratio})=>({start_s,end_s,frame_count,ratio})),result.events);
   assert.deepEqual(actual,a.higherHarmonicAlternatives);
  }
  s.events+=result.events.length;
  for(let i=0;i<frames.length;i++){
   const z=result.chosen[i],r=ref[i],p=frames[i];if(!z)continue;
   s.points++;
   if(!voiced(p.f)||!voiced(r)){s.refUnknown++;continue}
   s.refKnown++;
   if(dist(p.f,r)<=50)s.refNearCurrent++;
   else if(dist(p.f,r)>=600){s.refLarge++;if(dist(z.f,r)<=50)s.largeCandidateNearRef++;else s.largeCandidateWrong++}
   else s.midDifference++;
  }
  // Evaluate warning-only effect at the actual quick entry point, not a
  // pitch replacement. Existing events are retained even if a new rule
  // is not a strict superset. Current comparison exactly matches.
  const additions=rule.key==='current'?[]:result.events.filter(e=>!a.higherHarmonicAlternatives.events.some(v=>v.start_s===e.start_s&&v.end_s===e.end_s&&v.ratio===e.ratio));
  const variant=additions.length?quick({...a,higherHarmonicAlternatives:{...a.higherHarmonicAlternatives,events:[...a.higherHarmonicAlternatives.events,...additions]}},target):base;
  s.baselineSupported+=+base.supported;s.alternativeSupported+=+variant.supported;
  if(base.supported&&!variant.supported){
   s.supportLost++;
   let n=0,large=0,total=0;
   for(let i=0;i<frames.length;i++){
    const p=frames[i],r=ref[i];
    if(p.t<base.r.start_s||p.t>=base.r.end_s)continue;
    total++;
    if(voiced(p.f)&&voiced(r)){n++;large+=+(dist(p.f,r)>=600)}
   }
   if(large)s.supportLostLargeReference++;
   else if(total&&n/total>=.8)s.supportLostWithoutLargeKnown++;
   else s.supportLostUnknownReference++;
  }
  if(!base.supported&&variant.supported)s.supportGained++;
 }
}
function evaluate(pcm,rate,refProvider,target,out){
 const a=analyzePCM(pcm,rate,.005),wave=waveform(pcm,rate),{x,sr}=wave;
 const raws=new Map();
 for(const rule of RULES){
  const key=keyFor(rule);
  if(!raws.has(key))raws.set(key,a.frames.map(p=>DOMINANT[key]?DOMINANT[key](x,sr,p):key==='0.015/1/false'?rawApp(x,sr,p):findAlternative(x,sr,p,{cut:rule.cut,centered:true,minPartials:rule.partials,phaseGuard:!!rule.phaseGuard})));
 }
 classify(a,target,a.frames.map(p=>refProvider(p.t)),raws,out,wave);
}
function hfa(directory){
 const spec=JSON.parse(execFileSync('python',[path.join(__dirname,'hfa-overtone-spacing.py'),directory],{encoding:'utf8',maxBuffer:8*1024*1024,env:{...process.env,OPENBLAS_NUM_THREADS:'1'}}));
 const files=Object.keys(spec).sort().map(f=>({file:path.join(directory,f),group:f.includes('Glissando')?'sweep':'interval',midi:{A3:57,B3:59,Bflat3:58,D4:62,G3:55}[f.split('_')[3]]}));
 const refs=referencesFor(files),out={};
 for(let i=0;i<files.length;i++){
  const f=files[i],target=440*2**((f.midi-69)/12),r1=refs[2*i],r2=refs[2*i+1];
  for(const rate of [44100,48000]){
   const k=f.group+'/'+rate;
   evaluate(readResampled(f.file,rate),rate,t=>{const r=strict(r1,r2,t),s=nearest(spec[path.basename(f.file)],t);return voiced(r)&&voiced(s)&&dist(r,s)<=50?r:null},target,out[k]??=fresh());
  }
 }
 return out;
}
function vqs(dirs,high=false){
 let files;
 if(high){
   const dir=dirs[0],actual=fs.readdirSync(dir).filter(f=>f.endsWith('.wav')).sort(),expected=[1,2,3,4,5,6,7,8,10].flatMap(n=>['g1','a1'].flatMap(p=>['o','u'].flatMap(v=>['breathy','normal','pressed'].map(m=>p+'_'+v+'_'+m+'_S'+n+'.wav')))).sort();
   assert.deepEqual(actual,expected);files=actual.map(f=>({file:path.resolve(dir,f),group:'high'}));
 }else files=filesFor(dirs);
 const refs=referencesFor(files),out={};
 const notes={c1:60,e1:64,c:48,g:55,g1:67,a1:69};
 for(let i=0;i<files.length;i++){
  const f=files[i],midi=notes[path.basename(f.file).split('_')[0]];
  assert.ok(Number.isInteger(midi));
  for(const rate of [44100,48000]){
   const k=f.group+'/'+rate;
   evaluate(readResampled(f.file,rate),rate,t=>strict(refs[2*i],refs[2*i+1],t),440*2**((midi-69)/12),out[k]??=fresh());
  }
 }
 return out;
}
// Different fixed pitch/recording chain, still one Proutskova performer.
function proutskova(directory){
 const {files}=require('./proutskova-pitch-holdout-probe.cjs');
 const input=files(directory),refs=referencesFor(input),out={};
 for(let i=0;i<input.length;i++){
  const f=input[i],r1=refs[2*i],r2=refs[2*i+1];
  for(const rate of [44100,48000]){
   const pcm=readResampled(f.file,rate);
   for(const gain of [1,8]){
    const source=Float32Array.from(pcm,v=>v*gain);
    assert.ok(!source.some(v=>!Number.isFinite(v)||Math.abs(v)>1));
    const key=rate+'/'+gain;
    evaluate(source,rate,t=>strict(r1,r2,t),f.target,out[key]??=fresh());
   }
  }
 }
 return out;
}
// Independent fixed mathematical controls. The central region is not an
// original song: a single sinusoid or harmonic stack, with optional change
// in dominance. Mixed/detuned conditions have NO labelled single F0.
function synthetic(){
 const out={};let seed=0x2c879a51;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32};
 const kinds=['harmonic','weak_harmonic','pure_high','high_stack','detuned','two_sources','dropout'];
 for(const f of [149,221,277])for(const k of [3,5,7])for(const context of ['both','one','none'])for(const kind of kinds){
  if(k*f>=2130)continue;
  const rate=12000,duration=1.23,start=context==='none'?.08:.39,end=context==='both'?.79:1.15;
  const p=random()*2*Math.PI,q=random()*2*Math.PI,r=random()*2*Math.PI,
    w=kind==='weak_harmonic'?.035+.025*random():.16+.13*random(),noise=.001+.002*random();
  const pcm=Float32Array.from({length:Math.round(duration*rate)},(_,i)=>{
   const t=i/rate,ph=2*Math.PI*f*t,mix=context==='none'?1:Math.max(0,Math.min(1,(t-start)/.025,context==='both'?(end-t)/.025:1)),outer=Math.sin(ph+p),high=Math.sin(k*ph+q);
   let v=high;
   if(kind==='harmonic'||kind==='weak_harmonic')v+=w*Math.sin((k-1)*ph+r)+w*.7*Math.sin((k-2)*ph+p);
   if(kind==='high_stack')v+=.22*Math.sin(2*k*ph+r);
   if(kind==='detuned')v+=w*Math.sin((k-1)*ph*1.017+r)+w*.7*Math.sin((k-2)*ph*.986+p);
   if(kind==='two_sources')v+=w*Math.sin(ph*1.038+r)+w*.7*Math.sin(2*ph*1.038+p);
   if(kind==='dropout')v=0;
   return .16*((1-mix)*outer+mix*v)+noise*(2*random()-1);
  });
  const reference=t=>{
   if(context!=='none'&&(t<start-.035||(context==='both'&&t>end+.035)))return f;
   if(context!=='none'&&(t<start+.055||(context==='both'&&t>end-.055)))return null;
   if(kind==='harmonic'||kind==='weak_harmonic')return f;
   if(kind==='pure_high'||kind==='high_stack')return k*f;
   return null;
  };
  evaluate(pcm,rate,reference,f,out[kind+'/'+context]??=fresh());
 }
 return out;
}
if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--hfa'&&args.length===1)console.log(JSON.stringify(hfa(args[0]),null,2));
 else if(mode==='--vqs'&&args.length===3)console.log(JSON.stringify(vqs(args),null,2));
 else if(mode==='--vqs-high'&&args.length===1)console.log(JSON.stringify(vqs(args,true),null,2));
 else if(mode==='--proutskova'&&args.length===1)console.log(JSON.stringify(proutskova(args[0]),null,2));
 else if(mode==='--synthetic'&&!args.length)console.log(JSON.stringify(synthetic(),null,2));
 else throw Error('Expected --hfa <dir>, --vqs <three fixed dirs>, --vqs-high <dir>, --proutskova <dir>, or --synthetic');
}
module.exports={RULES,segments,select,fresh,classify,evaluate,synthetic,traceReason};
