'use strict';
// Diagnose the extreme harmonic-emphasis misses using unchanged synchronous
// EGG as a *selective physical-period* reference; no modification to F0.
const fs=require('node:fs'),path=require('node:path'),{readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{alignMutual,parseReference}=require('./pitch-compare.cjs'),{partialEvidence}=require('./higher-harmonic-reachability-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),a=html.indexOf('// BEGIN HIGHER HARMONIC ALTERNATIVES'),b=html.indexOf('// END HIGHER HARMONIC ALTERNATIVES');
const evidence=new Function(html.slice(a,b)+';return higherHarmonicFrameEvidence')();
const dist=(a,b)=>Math.abs(1200*Math.log2(a/b));
function probe(folder){
 const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8')),groups={};
 if(!Array.isArray(manifest.conditions)||manifest.conditions.length>1000)throw Error('Invalid manifest');
 for(const c of manifest.conditions){
  if(!/^[0-9]+-[0-9]+-h[357]-w(?:0\.0|0\.85|0\.97)$/.test(c.id))throw Error('Unexpected condition');
  const {x,sr}=readWav(path.join(folder,c.id+'.wav')),a=analyzePCM(x,sr),r=parseReference(fs.readFileSync(path.join(folder,c.id+'.csv'),'utf8'));
  const v=groups[c.weight]??={conditions:0,common:0,within50:0,ratio3to8:0,low_candidate_any:0,low_candidate_q76:0,low_candidate_q90:0,low_candidate_q_difference:0,forced_spectral_ge003:0,forced_spectral_ge015:0,frame_evidence_near:0,context_warning_near:0,ratios:{}};
  v.conditions++;
  for(const {i,j} of alignMutual(a.frames,r)){
   const p=a.frames[i],f=r[j].f;if(p.t<.55||p.t>1.05||!(p.f>0&&f>0))continue;
   v.common++;if(dist(p.f,f)<=50){v.within50++;continue}
   const k=Math.round(p.f/f);if(k<3||k>8||dist(p.f,k*f)>50)continue;
   v.ratio3to8++;v.ratios[k]=(v.ratios[k]||0)+1;
   const near=(p.candidates||[]).filter(q=>dist(q.f,f)<=50);
   v.low_candidate_any+=Number(near.length>0);
   v.low_candidate_q76+=Number(near.some(q=>q.q>=.76));
   v.low_candidate_q90+=Number(near.some(q=>q.q>=.90&&q.f>=100));
   v.low_candidate_q_difference+=Number(near.some(q=>q.q>=.90&&q.f>=100&&q.q>=p.q-.04));
   // The EGG reference is supplied on purpose: this is a forced spectrum
   // inspection, not a blind algorithm or a proposed warning.
   const e=partialEvidence(x,sr,p.t,f,k);v.forced_spectral_ge003+=Number(e?.peak>=.003);v.forced_spectral_ge015+=Number(e?.peak>=.015);
   const a0=evidence(x,sr,p);v.frame_evidence_near+=Number(a0&&dist(a0.candidate,f)<=50);
   v.context_warning_near+=Number(a.higherHarmonicAlternatives.events.some(e=>e.start_s<=p.t&&e.end_s>=p.t&&dist(e.alternative_candidate_hz,f)<=50));
  }
 }
 return {measurement:'paired-egg-harmonic-reachability-v1',groups};
}
if(require.main===module){if(process.argv.length!==3)throw Error('Expected private diagnostic folder');console.log(JSON.stringify(probe(process.argv[2]),null,2))}
module.exports={probe};
