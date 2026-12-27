'use strict';
// Local PCM diagnosis, using precisely the application gate and final frame path.
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const {inputFrameEvidence,measureInputSupport,measureSensitivityChange,candidateWindowLevel,centeredCandidates}=new Function(
  html.slice(html.indexOf('function centeredCandidates'),html.indexOf('function trackOffline'))+
  ';return {inputFrameEvidence,measureInputSupport,measureSensitivityChange,candidateWindowLevel,centeredCandidates}')();
const {analyzePCM}=require('./reanalyze.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{parseReference,alignMutual}=require('./pitch-compare.cjs');
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
function compareLevels(x,sr,reference){
  const analyses=[.008,.005,.0025].map(g=>analyzePCM(x,sr,g)),result={};
  for(const a of analyses){
    const r={joint:0,reference_only:0,app_on_unknown:0,paired_unknown:0,unpaired_reference:reference.length,reference_missing_reasons:{},mae:null,within50:0,octave:0,high_eligible_reference_only:0},
      errors=[],pairs=alignMutual(a.frames,reference,6);
    r.unpaired_reference-=pairs.length;
    for(const {i,j} of pairs){
      const p=a.frames[i],f=reference[j].f;
      if(f>0){
        if(p.f>0){const e=Math.abs(1200*Math.log2(p.f/f));r.joint++;errors.push(e);r.within50+=e<=50;r.octave+=Math.abs(e-1200)<=50}
        else{
          r.reference_only++;const evidence=inputFrameEvidence(x,sr,p,a.sensitivity);
          r.reference_missing_reasons[evidence.reason]=(r.reference_missing_reasons[evidence.reason]||0)+1;
          if(evidence.reason==='below_gate'&&a.sensitivity>.0025&&evidence.highGateEligible)r.high_eligible_reference_only++;
        }
      }else{r.paired_unknown++;r.app_on_unknown+=p.f>0}
    }
    r.mae=mean(errors);result[String(a.sensitivity)]={...r,input_support:a.inputSupport};
  }
  const [,std,high]=analyses;let recovered=0,lost=0,changed=0,recoveredEligible=0,eligible=0,recoveredNotEligible=0;
  let eligibleReference=0,recoveredEligibleReference=0,refNew=0,refLost=0;
  for(let i=0;i<std.frames.length;i++){
    const p=std.frames[i],q=high.frames[i];
    if(!p.f&&q.f)recovered++;
    if(p.f&&!q.f)lost++;
    if(p.f&&q.f&&p.f!==q.f)changed++;
    const e=inputFrameEvidence(x,sr,p,std.sensitivity),can=e.reason==='below_gate'&&e.highGateEligible;
    eligible+=can;recoveredEligible+=can&&q.f>0;recoveredNotEligible+=!can&&!p.f&&q.f>0;
  }
  for(const {i,j} of alignMutual(std.frames,reference,6)){
    if(!(reference[j].f>0))continue;
    const p=std.frames[i],q=high.frames[i],e=inputFrameEvidence(x,sr,p,std.sensitivity),can=e.reason==='below_gate'&&e.highGateEligible;
    eligibleReference+=can;recoveredEligibleReference+=can&&q.f>0;
    refNew+=!p.f&&q.f>0;refLost+=p.f>0&&!q.f;
  }
  return {result,sensitivity_change:measureSensitivityChange(x,sr,std,high),standard_to_high:{recovered,lost,changed,eligible,recoveredEligible,recoveredNotEligible,eligibleReference,recoveredEligibleReference,refNew,refLost}};
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(!args.length||args.length%2)throw Error('Usage: node tests/input-support-probe.cjs local.wav reference.csv [...]');
  const rows=[];
  for(let i=0;i<args.length;i+=2){
    const {x,sr}=readWav(args[i]),ref=parseReference(fs.readFileSync(args[i+1],'utf8'));
    rows.push({input_index:i/2,...compareLevels(x,sr,ref)});
  }
  console.log(JSON.stringify({measurement:'input-support-v1',reference_kind:'estimator or selective EGG reference; unavailable/nonvoiced reference points are not necessarily negative truth',rows},null,2));
}
module.exports={inputFrameEvidence,measureInputSupport,measureSensitivityChange,candidateWindowLevel,centeredCandidates,compareLevels};
