// Local-only F0 candidate diagnosis on previously unvoiced frames.
// Reference-labelled candidate reachability is NOT a validated recovery algorithm.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {parseReference,compare}=require('./pitch-compare.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const source=html.slice(html.indexOf('function centeredCandidates'),html.indexOf('// A shorter period'));
if(!source.includes('d[k]>.24')||!source.includes('return out.slice(0,8)'))throw Error('Candidate diagnostic no longer matches app');
const base=new Function(source+';return centeredCandidates')();
const relaxed=new Function(source.replace('d[k]>.24','d[k]>.60').replace('return out.slice(0,8)','return out')+';return centeredCandidates')();
const dist=(a,b)=>Math.abs(1200*Math.log2(a/b));

function readWav(file){
 const loc=path.resolve(file);if(!fs.statSync(loc).isFile()||path.extname(loc).toLowerCase()!=='.wav')throw Error('Input must be local WAV');
 const opts={maxBuffer:256*1024*1024,stdio:['ignore','pipe','pipe']};
 const rate=Number(JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-select_streams','a:0','-show_entries','stream=sample_rate','-of','json',loc],opts)).streams?.[0]?.sample_rate);
 if(!Number.isInteger(rate)||rate<8000||rate>192000)throw Error('Unsupported sample rate');
 const b=execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',loc,'-map','0:a:0','-af','pan=mono|c0=c0','-f','f32le','pipe:1'],opts);
 if(!b.length||b.length%4)throw Error('Invalid PCM');
 const step=Math.max(1,Math.floor(rate/12000)),x=new Float32Array(Math.floor(b.length/4/step));
 for(let i=0;i<x.length;i++){let v=0;for(let j=0;j<step;j++)v+=b.readFloatLE(4*(i*step+j));x[i]=v/step;}
 return {x,sr:rate/step};
}
function nearest(a,b){let j=0;return a.map(p=>{while(j+1<b.length&&Math.abs(b[j+1].t-p.t)<Math.abs(b[j].t-p.t))j++;return j;});}
// Local model f(t)=f0 exp(k*t); integrate phase to u=(exp(k*t)-1)/k.
// Evaluate original waveform at t=log(1+k*u)/k so its pitch is locally stationary.
// Unlike a reference interpolation, this transform still needs waveform support.
function warpedCandidates(x,sr,center,ms,min,k,gate=.005){
 if(!Number.isFinite(k)||Math.abs(k)>10)throw Error('Invalid normalized pitch slope');
 if(Math.abs(k)<1e-8)return base(x,sr,center,ms,min,2200,gate);
 const pad=Math.round(sr*ms/2000)+Math.ceil((Math.ceil(sr/min)+1)/2)+1;
 const warped=new Float32Array(2*pad+1);
 for(let j=-pad;j<=pad;j++){
  const u=j/sr;if(1+k*u<=0)return [];
  const pos=center+sr*Math.log1p(k*u)/k,i=Math.floor(pos),d=pos-i;
  if(i<0||i+1>=x.length)return [];
  warped[j+pad]=x[i]*(1-d)+x[i+1]*d;
 }
 return base(warped,sr,pad,ms,min,2200,gate);
}
function anchors(frames){
 const result=Array(frames.length).fill(null);
 for(let i=0;i<frames.length;){
  if(frames[i].f>0){i++;continue;}
  let j=i;while(j<frames.length&&!(frames[j].f>0))j++;
  const a=frames[i-1],b=frames[j];
  if(a?.f>0&&b?.f>0&&a.q>=.76&&b.q>=.76){
   const dt=b.t-a.t,k=Math.log(b.f/a.f)/dt;
   if(dt<=.151&&dt>0&&dist(a.f,b.f)<=600&&Math.abs(k)<=10)
    for(let v=i;v<j;v++)result[v]={k,expected:a.f*Math.exp(k*(frames[v].t-a.t)),gap_s:dt};
  }
  i=j;
 }
 return result;
}
function selectCandidate(candidates,expected,threshold=.82){
 const choices=candidates.filter(v=>v.q>=threshold&&dist(v.f,expected)<=120);
 return choices.sort((a,b)=>(dist(a.f,expected)+60*(1-a.q))-(dist(b.f,expected)+60*(1-b.q)))[0]||null;
}
function candidateOptions(x,sr,c,a,gate){
 const short=base(x,sr,c,12,60,2200,gate);
 let warped=[];
 for(const delta of [-2,-1,0,1,2]){
  const k=Math.max(-10,Math.min(10,a.k+delta));
  for(const ms of [16,24])warped.push(...warpedCandidates(x,sr,c,ms,60,k,gate).map(v=>({...v,k})));
 }
 return {short,warped};
}
const specs=[[12,60],[16,60],[20,60],[24,60],[32,60],[48,60],[64,60],[16,100],[32,40]];
function diagnose(x,sr,app,ref,referenceKind){
 // Validate inputs with established comparison code before using the same mutual matching.
 const stats=compare([{app,reference:ref}],{referenceKind,maxDeltaMs:6}).pooled;
 const data=app.offlineAnalysis||app,frames=data.frames,gate=data.sensitivity??.005;
 if(!Number.isFinite(gate)||gate<=0||!Number.isFinite(data.sampleRate)||Math.abs(sr-data.sampleRate)>1e-6)throw Error('PCM and analysis sample rate/sensitivity mismatch');
 if(Number.isFinite(data.duration)&&Math.abs(data.duration-x.length/sr)>.03)throw Error('PCM and analysis duration mismatch');
 const ar=nearest(frames,ref),ra=nearest(ref,frames),aInfo=anchors(frames);
 const out={reference_kind:referenceKind,missing:0,neither:0,edge32ms:0,belowGate32ms:0,existingUnknown:0,existingEmpty:0,existingNear:0,existingOther:0,
  bySpec:Object.fromEntries(specs.map(s=>[s,{nearQ76:0,nearQ65:0,nearQ50:0,extraQ76:0,extraQ65:0}])),
  anchored:{missing:0,neither:0,priorNear50:0,shortReachable:0,warpedReachable:0,shortSelected:0,shortNear50:0,warpedSelected:0,warpedNear50:0,shortOnNeither:0,warpedOnNeither:0}};
 const rms=[],speeds=[];
 function quant(v){const a=[...v].sort((a,b)=>a-b);return a.length?[.1,.5,.9].map(p=>a[Math.min(a.length-1,Math.floor(a.length*p))]):null;}
 for(let i=0;i<frames.length;i++){
  const p=frames[i],j=ar[i],r=ref[j];if(ra[j]!==i||Math.abs(r.t-p.t)>.00600000001||p.f>0||r.f===null)continue;
  const target=r.f>0;out[target?'missing':'neither']++;
  const c=Math.round(p.t*sr),half=Math.round(sr*.016),hi=Math.ceil(sr/40);
  if(target){
   if(!Array.isArray(p.candidates))out.existingUnknown++;
   else if(!p.candidates.length)out.existingEmpty++;
   else if(p.candidates.some(v=>v.q>=.76&&dist(v.f,r.f)<=50))out.existingNear++;
   else out.existingOther++;
   if(c-half-Math.ceil((hi+1)/2)<0||c+half+Math.ceil((hi+1)/2)>=x.length)out.edge32ms++;
   else{
    let a=0,b=0;for(let k=c-half;k<c+half;k++){a+=x[k]**2;b+=x[k];}
    const drms=Math.sqrt(Math.max(0,a/(2*half)-(b/(2*half))**2));rms.push(drms);
    if(drms<gate)out.belowGate32ms++;
   }
   const l=ref[j-1],h=ref[j+1];if(l?.f>0&&h?.f>0)speeds.push(dist(l.f,h.f)/(h.t-l.t));
  }
  for(const [ms,min] of specs){
   const can=relaxed(x,sr,c,ms,min,2200,gate),s=out.bySpec[[ms,min]];
   if(target){const q=Math.max(0,...can.filter(v=>dist(v.f,r.f)<=50).map(v=>v.q));
    if(q>=.76)s.nearQ76++;if(q>=.65)s.nearQ65++;if(q>=.50)s.nearQ50++;
   }else{if(can.some(v=>v.q>=.76))s.extraQ76++;if(can.some(v=>v.q>=.65))s.extraQ65++;}
  }
  const a=aInfo[i];if(!a)continue;
  const s=out.anchored;s[target?'missing':'neither']++;
  const {short,warped}=candidateOptions(x,sr,c,a,gate);
  const shortChoice=selectCandidate(short,a.expected),warpChoice=selectCandidate(warped,a.expected);
  if(target){
   if(dist(a.expected,r.f)<=50)s.priorNear50++;
   if(short.some(v=>v.q>=.82&&dist(v.f,r.f)<=50))s.shortReachable++;
   if(warped.some(v=>v.q>=.82&&dist(v.f,r.f)<=50))s.warpedReachable++;
   if(shortChoice){s.shortSelected++;if(dist(shortChoice.f,r.f)<=50)s.shortNear50++;}
   if(warpChoice){s.warpedSelected++;if(dist(warpChoice.f,r.f)<=50)s.warpedNear50++;}
  }else{if(shortChoice)s.shortOnNeither++;if(warpChoice)s.warpedOnNeither++;}
 }
 if(out.missing!==stats.reference_only||out.neither!==stats.neither)throw Error('Alignment mismatch');
 out.missingRMS=quant(rms);out.missingSlopeCentPerSec=quant(speeds);return out;
}
if(require.main===module){
 try{
  const [flag,kind,wav,json,csv]=process.argv.slice(2);
  if(flag!=='--reference-kind'||!['estimator','annotated','known'].includes(kind)||!csv)throw Error('Usage: node tests/f0-gap-probe.cjs --reference-kind estimator|annotated|known input.wav app.json reference.csv');
  const {x,sr}=readWav(wav),app=JSON.parse(fs.readFileSync(json,'utf8')),ref=parseReference(fs.readFileSync(csv,'utf8'));
  console.log(JSON.stringify(diagnose(x,sr,app,ref,kind),null,2));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={warpedCandidates,anchors,selectCandidate,candidateOptions,diagnose,readWav};
