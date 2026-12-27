'use strict';
// Aggregate-only research probe for individually authorized isolated vocal
// exercises from HFA's CC BY-NC 4.0 preview packs. No melody, demo, audio
// or frame-series output. File labels are performer intention, not truth.
const fs=require('node:fs'),path=require('node:path');
const {analyzeFile}=require('./reanalyze.cjs'),{parseReference,compare}=require('./pitch-compare.cjs');
const {measureGlideObservation:observe,edgeContext}=require('./glide-observation-core.cjs'),{expand}=require('./glide-edge-window-diagnostic.cjs');
const nominal={'HFA_OvertoneSinging_Sustain_A3_Interval_h5toh6.wav':220,'HFA_OvertoneSinging_Sustain_Bflat3_Interval_h6toh7.wav':440*2**(-11/12),'HFA_OvertoneSinging_Sustain_D4_Glissando_h3toh8.wav':440*2**(-7/12),'HFA_OvertoneSinging_Sustain_F3_Scale_h8_h9_h10.wav':440*2**(-16/12)};
const allowedSub=new Set(['HFA_SubhanrmonicPhonation_Sustain_D_OSound_AlternatingFryandStandard.wav','HFA_SubharmonicPhonation_Sustain_A_OSound.wav','HFA_SubharmonicPhonation_Sustain_E_CycleThroughvowelsAEIOU.wav','HFA_SubharmonicPhonation_Sustain_F_ESound.wav']);
const cent=(f,g)=>1200*Math.log2(f/g);
function nominalSummary(frames,target){
 if(!target)return null;
 const v=frames.filter(p=>p.f>0).map(p=>cent(p.f,target));
 return {total:frames.length,voiced:v.length,within50_of_nominal:v.filter(x=>Math.abs(x)<=50).length,
  octave_up_or_down:v.filter(x=>Math.abs(Math.abs(x)-1200)<=50).length,large_difference:v.filter(x=>Math.abs(x)>50).length};
}
function estimator(app,ref){
 const a=compare([{app,reference:ref}],{referenceKind:'estimator'}).pooled;
 return {aligned:a.aligned,common:a.app_reference_voiced,app_only:a.app_only,reference_only:a.reference_only,median_abs_cent:a.median_abs_cent,mean_abs_cent:a.mean_abs_cent,within_50c:a.within_50c,octave_approx:a.octave_approx};
}
function run(args){
 if(!args.length||args.length%3)throw Error('Expected isolated WAV + Praat40 + Praat60 pairs');
 const out=[];
 for(let i=0;i<args.length;i+=3){
  const file=args[i],name=path.basename(file),n=nominal[name]??null;
  if(!n&&!allowedSub.has(name))throw Error('File not in preselected isolated exercise set');
  const a=analyzeFile(file),ref40=parseReference(fs.readFileSync(args[i+1],'utf8')),ref60=parseReference(fs.readFileSync(args[i+2],'utf8'));
  const edges=(a.techniques||[]).map(edgeContext).filter(Boolean),meas=c=>observe(a.frames,c,a.octaveAlternatives,a.periodicMotion);
  out.push({name,duration_s:a.duration,f0_hz:{median:a.pitchSummary?.p50_hz??null,min:a.pitchSummary?.min_hz??null,max:a.pitchSummary?.max_hz??null},
   app_nominal:nominalSummary(a.frames,n),praat40_nominal:nominalSummary(ref40,n),praat60_nominal:nominalSummary(ref60,n),
   praat40:estimator(a,ref40),praat60:estimator(a,ref60),periodic_candidates:a.periodicMotion.length,
   lower_period_events:a.octaveAlternatives.events.filter(e=>e.direction==='lower').length,center_movements:a.pitchCenters.movements.length,
   old_edge_candidates:edges.length,old_edge_measured:edges.filter(c=>meas(c).status==='measured').length,
   expanded_edge_measured:edges.filter(c=>meas(expand(a,c,.12,true)).status==='measured').length});
 }
 return {measurement:'extended-vocal-source-pilot-v1',reference:'performer nominal label and Praat autocorrelation only; no acoustic or pedagogical gold standard',rows:out};
}
if(require.main===module)console.log(JSON.stringify(run(process.argv.slice(2)),null,2));
module.exports={nominalSummary,run};
