// Experimental guarded gap recovery, not part of the app.
const fs=require('node:fs'),path=require('node:path');
const {anchors,readWav}=require('./f0-gap-probe.cjs');
const {parseReference,compare}=require('./pitch-compare.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const src=html.slice(html.indexOf('function centeredCandidates'),html.indexOf('function offlineFrame'));
const {centeredCandidates,harmonicRatio,harmonicEvidence}=new Function(src+';return {centeredCandidates,harmonicRatio,harmonicEvidence}')();
const cents=(a,b)=>Math.abs(1200*Math.log2(a/b));

// Preserve the original phase-time model of the diagnostic, but include
// padding for the existing 50ms spectral partial check.
function warpSamples(x,sr,center,k){
 const pad=Math.ceil(sr*.026)+2, y=new Float32Array(2*pad+1);
 if(!Number.isFinite(k)||Math.abs(k)>10)return null;
 for(let j=-pad;j<=pad;j++){
  const u=j/sr;if(1+k*u<=0)return null;
  const pos=center+sr*(Math.abs(k)<1e-8?u:Math.log1p(k*u)/k),i=Math.floor(pos),d=pos-i;
  if(i<0||i+1>=x.length)return null;
  y[j+pad]=x[i]*(1-d)+x[i+1]*d;
 }
 return {y,pad};
}
function rms(x,center,half){
 if(center-half<0||center+half>=x.length)return 0;
 let e=0,m=0;for(let i=center-half;i<center+half;i++){e+=x[i]*x[i];m+=x[i];}
 const n=2*half;return Math.sqrt(Math.max(0,e/n-(m/n)**2));
}
function supported(y,sr,pad,c,all){
 for(const h of all){
  if(h.q<c.q-.04||!harmonicRatio(h.f,c.f))continue;
  const low=harmonicEvidence(y,sr,pad,h,[h,c]);
  if(!low||cents(low.f,c.f)>50)return false;
 }
 // A strong independent lower candidate can also show that this candidate
 // is merely a dominant harmonic. Don't let the prior override that evidence.
 const low=harmonicEvidence(y,sr,pad,c,all);
 return !low||cents(low.f,c.f)<=50;
}
function options(x,sr,center,anchor,gate){
 if(rms(x,center,Math.max(1,Math.round(sr*.005)))<gate)return [];
 const out=[];
 const stationary=[16,24].flatMap(ms=>centeredCandidates(x,sr,center,ms,60,2200,gate));
 for(const delta of [-2,-1,0,1,2]){
  const k=Math.max(-10,Math.min(10,anchor.k+delta)),w=warpSamples(x,sr,center,k);
  if(!w)continue;
  const groups=[16,24].map(ms=>centeredCandidates(w.y,sr,w.pad,ms,60,2200,gate));
  const all=groups.flat();
  for(const group of groups)for(const c of group){
   if(c.q<.82||cents(c.f,anchor.expected)>120||!supported(w.y,sr,w.pad,c,all))continue;
   const other=groups[c.ms===16?1:0].find(v=>v.q>=.82&&cents(v.f,c.f)<=35&&supported(w.y,sr,w.pad,v,all));
   const stationaryQ=Math.max(0,...stationary.filter(v=>cents(v.f,c.f)<=50).map(v=>v.q));
   out.push({...c,k,agreement:!!other,agreementQ:other?other.q:null,stationaryQ,warpAdvantage:c.q-stationaryQ,alignedSlope:k*anchor.k>0&&Math.abs(k)>=.8});
  }
 }
 return out;
}
function pick(options,expected,mode='guarded'){
 const a=options.filter(c=>mode==='guarded'||mode==='consensus'&&c.agreement||
  (mode==='strict'||mode==='rapid')&&c.agreement&&c.q>=.88&&c.agreementQ>=.85&&cents(c.f,expected)<=90&&(mode!=='rapid'||c.alignedSlope&&c.warpAdvantage>=.035));
 return a.sort((a,b)=>(cents(a.f,expected)+60*(1-a.q))-(cents(b.f,expected)+60*(1-b.q)))[0]||null;
}
function recover(x,sr,app,mode='rapid'){
 if(!['guarded','consensus','strict','rapid'].includes(mode))throw Error('Invalid recovery mode');
 const data=app.offlineAnalysis||app;if(!Array.isArray(data.frames)||!data.frames.length||!Number.isFinite(data.sampleRate)||Math.abs(sr-data.sampleRate)>1e-6)throw Error('PCM/analysis mismatch');
 const gate=data.sensitivity??.005;if(!(Number.isFinite(gate)&&gate>0))throw Error('Invalid sensitivity');
 if(Number.isFinite(data.duration)&&Math.abs(data.duration-x.length/sr)>.03)throw Error('Duration mismatch');
 const a=anchors(data.frames);let count=0;
 const frames=data.frames.map((f,i)=>{
  if(!a[i]||mode==='rapid'&&(Math.abs(a[i].k)<.8||a[i].gap_s>.101))return {...f};
  const candidate=pick(options(x,sr,Math.round(f.t*sr),a[i],gate),a[i].expected,mode);
  if(!candidate)return {...f};
  count++;
  return {...f,f:candidate.f,q:candidate.q,windowMs:candidate.ms,gapRecoveryHz:candidate.f,
   gapRecoveryQ:candidate.q,gapRecoverySlope:candidate.k,gapRecoveryConsensus:candidate.agreement};
 });
 return {...data,frames,recovery:{mode,count}};
}
function evaluate(x,sr,app,ref,kind){
 const baseline=compare([{app,reference:ref}],{referenceKind:kind}).pooled,out={baseline};
 for(const mode of ['guarded','consensus','strict','rapid']){
  const a=recover(x,sr,app,mode),s=compare([{app:a,reference:ref}],{referenceKind:kind}).pooled;
  out[mode]={added:a.recovery.count,referenceOnly:s.reference_only,appOnly:s.app_only,within50:s.within_50c,within10:s.within_10c,octave:s.octave_approx};
 }
 return out;
}
if(require.main===module){
 try{
  const [flag,kind,wav,j,csv]=process.argv.slice(2);
  if(flag!=='--reference-kind'||!['estimator','known','annotated'].includes(kind)||!csv)throw Error('Usage: node tests/f0-gap-recovery.cjs --reference-kind estimator|known|annotated input.wav app.json reference.csv');
  const {x,sr}=readWav(wav),app=JSON.parse(fs.readFileSync(j,'utf8')),ref=parseReference(fs.readFileSync(csv,'utf8'));
  console.log(JSON.stringify(evaluate(x,sr,app,ref,kind),null,2));
 }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={warpSamples,options,pick,recover,evaluate};
