'use strict';
// Experimental harmonic-ratio reachability, read-only diagnostics. A longer
// candidate period and a resolved partial are not a pitch or voice-quality
// ground truth. No automatic correction, no raw frame or audio output.
const fs=require('node:fs'),path=require('node:path');
const {readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{parseReference,alignMutual}=require('./pitch-compare.cjs');
const cents=(a,b)=>1200*Math.log2(a/b);
function ratio(high,low){const r=high/low,k=Math.round(r);return k>=3&&k<=8&&Math.abs(cents(r,k))<=50?k:0}
function partialEvidence(x,sr,t,lower,k){
 const n=Math.round(sr*.06),start=Math.round(t*sr)-Math.floor(n/2);if(start<0||start+n>x.length||lower<60||k<3||k>8)return null;
 const y=new Float64Array(n);let sw=0,e=0,mean=0;
 for(let i=0;i<n;i++){const w=.5-.5*Math.cos(2*Math.PI*i/(n-1));sw+=w;mean+=w*x[start+i]}mean/=sw;
 for(let i=0;i<n;i++){const w=.5-.5*Math.cos(2*Math.PI*i/(n-1)),v=x[start+i]-mean;y[i]=w*v;e+=w*v*v}
 if(e<=1e-12)return null;
 function power(f){let re=0,im=0,c=1,s=0,d=2*Math.PI*f/sr,dc=Math.cos(d),ds=Math.sin(d);
  for(const v of y){re+=v*c;im+=v*s;const a=c*dc-s*ds;s=s*dc+c*ds;c=a}
  return 2*(re*re+im*im)/(sw*e);
 }
 let peak=0,partials=0,dominant=power(k*lower);
 for(let h=1;h<=12&&h*lower<sr*.42;h++){
  if(h%k===0)continue;
  const f=h*lower,p=power(f),near=Math.max(power(f-.35*lower),power(f+.35*lower));
  if(p>=.0001&&p>=1.5*near){peak=Math.max(peak,p);partials++}
 }
 return {peak,partials,dominant};
}
function synth(){
 const rows=[];const sr=12000,n=1800,t=.075;
 for(const lower of [130,220,300])for(const k of [3,4,5,6,7,8])for(const a of [0,.03,.08,.15,.35])for(const kind of ['harmonic','inharmonic']){
  const x=Float32Array.from({length:n},(_,i)=>.22*(Math.sin(2*Math.PI*k*lower*i/sr+.27)+a*Math.sin(2*Math.PI*(k-1)*lower*(kind==='inharmonic'?1.07:1)*i/sr+.41)));
  rows.push({lower,k,a,kind,evidence:partialEvidence(x,sr,t,lower,k)});
 }
 const out={};
 for(const kind of ['harmonic','inharmonic'])for(const a of [0,.03,.08,.15,.35]){
  const r=rows.filter(v=>v.kind===kind&&v.a===a);
  out[kind+'-'+a]={n:r.length,peak_ge_003:r.filter(v=>v.evidence.peak>=.003).length,peak_ge_01:r.filter(v=>v.evidence.peak>=.01).length,peak_ge_015:r.filter(v=>v.evidence.peak>=.015).length};
 }
 return {conditions:rows.length,interpretation:'Synthetic forced selected harmonic and independently supplied lower candidate; tests only spectral evidence, not end-to-end candidate retrieval',groups:out};
}
const note={'HFA_OvertoneSinging_Sustain_D4_Glissando_h3toh8.wav':440*2**(-7/12),'HFA_OvertoneSinging_Sustain_A3_Interval_h5toh6.wav':220,'HFA_OvertoneSinging_Sustain_F3_Scale_h8_h9_h10.wav':440*2**(-16/12)};
function reachability(file,p40,p60){
 const name=path.basename(file),target=note[name];if(!target)throw Error('Unselected isolated exercise');
 const {x,sr}=readWav(file),a=analyzePCM(x,sr),r40=parseReference(fs.readFileSync(p40,'utf8')),r60=parseReference(fs.readFileSync(p60,'utf8'));
 const b40=new Map(alignMutual(a.frames,r40).map(p=>[p.i,r40[p.j].f])),b60=new Map(alignMutual(a.frames,r60).map(p=>[p.i,r60[p.j].f]));
 const groups={concordant_lower:0,concordant_voiced:0,other_large:0,high_integer_disagreement:0,ratios:{},candidate_supported:0,raw_candidate_present:0,initial_near_reference:0,harmonic_evidence_near_reference:0,baseline_near_reference:0,partial_total:0,peak_ge_003:0,peak_ge_01:0,peak_ge_015:0,by_ratio:{}};
 for(const [i,p] of a.frames.entries()){
  const f=b40.get(i),g=b60.get(i);if(!(p.f>0&&f>0&&g>0&&Math.abs(cents(f,g))<=25))continue;
  groups.concordant_voiced++;
  if(Math.abs(cents(f,target))>75||Math.abs(cents(g,target))>75)continue;
  groups.concordant_lower++;
  if(Math.abs(cents(p.f,f))<=50)continue;
  const k=ratio(p.f,Math.sqrt(f*g));if(!k){groups.other_large++;continue}
  const n=groups.by_ratio[k]??={n:0,candidate_supported:0,partial_total:0,peak_ge_003:0,peak_ge_01:0,peak_ge_015:0};
  n.n++;groups.high_integer_disagreement++;groups.ratios[k]=(groups.ratios[k]||0)+1;
  const near=x=>Number.isFinite(x)&&x>0&&Math.abs(cents(x,Math.sqrt(f*g)))<=50;
  groups.initial_near_reference+=Number(near(p.initialHz));groups.harmonic_evidence_near_reference+=Number(near(p.harmonicEvidenceHz));groups.baseline_near_reference+=Number(near(p.baselineHz));
  const available=(p.candidates||[]).filter(c=>near(c.f));
  groups.raw_candidate_present+=Number(available.length>0);
  const best=available.filter(c=>c.q>=.76).sort((a,b)=>b.q-a.q)[0];if(!best)continue;
  groups.candidate_supported++;n.candidate_supported++;
  const q=partialEvidence(x,sr,p.t,best.f,k);if(!q)continue;
  groups.partial_total++;n.partial_total++;
  for(const [key,cut] of [['peak_ge_003',.003],['peak_ge_01',.01],['peak_ge_015',.015]])if(q.peak>=cut){groups[key]++;n[key]++}
 }
 return {name,groups};
}
if(require.main===module){
 const args=process.argv.slice(2);if(args[0]==='--synthetic')console.log(JSON.stringify(synth(),null,2));
 else {if(!args.length||args.length%3)throw Error('Expected selected WAV + reference40 + reference60');const out=[];for(let i=0;i<args.length;i+=3)out.push(reachability(...args.slice(i,i+3)));console.log(JSON.stringify({measurement:'higher-harmonic-reachability-v1',rows:out},null,2))}
}
module.exports={partialEvidence,synth,reachability};
