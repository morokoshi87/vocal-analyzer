// Equal weighting of repeated attempts; no grade, no "best take" selection.
// Grouping requires declared matching conditions, not inferred from F0.
const fs=require('node:fs');
const {measureTargetPractice,parseNote}=require('./target-practice-probe.cjs');
const {load}=require('./pitch-center-probe.cjs');
const INTENTS=['unspecified','direct','steady','scoop','fall','vibrato'];
const median=a=>{
  if(!a.length)return null;
  const b=[...a].sort((x,y)=>x-y),n=b.length;
  return (b[(n-1)>>1]+b[n>>1])/2;
};
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
function describeCenters(a){
  const center=median(a),avg=mean(a);
  return {count:a.length,signed_mean_cent:avg,signed_median_cent:center,
    mean_abs_center_error_cent:mean(a.map(Math.abs)),
    median_abs_center_error_cent:median(a.map(Math.abs)),
    sample_sd_cent:a.length>=2?Math.sqrt(a.reduce((s,v)=>s+(v-avg)**2,0)/(a.length-1)):null,
    median_abs_deviation_between_trials_cent:a.length>=2?median(a.map(x=>Math.abs(x-center))):null,
    range_cent:a.length>=2?Math.max(...a)-Math.min(...a):null};
}
function summarizeRepeats(trials,options){
  const {condition_key,estimator,phase='middle'}=options||{};
  if(!Array.isArray(trials)||!trials.length||trials.length>1000||typeof condition_key!=='string'||!condition_key.trim()||
      typeof estimator!=='string'||!estimator.trim()||!['whole','early','middle','late'].includes(phase))throw Error('Invalid repeat group');
  const seen=new Set(),first=trials[0]?.measurement?.task;
  if(!first||!Number.isFinite(first.target_hz)||first.target_hz<40||first.target_hz>2200||!INTENTS.includes(first.intent))throw Error('Invalid target task');
  const attempts=[];
  for(const trial of trials){
    const {id,measurement,condition_key:key,estimator:source}=trial||{};
    if(typeof id!=='string'||!id.trim()||seen.has(id))throw Error('Duplicate or invalid attempt identifier');
    seen.add(id);
    if(key!==condition_key||source!==estimator||measurement?.measurement!=='target-practice-phases-v1'||
        measurement.task?.target_hz!==first.target_hz||measurement.task?.intent!==first.intent)throw Error('Incompatible task or estimator');
    const p=measurement[phase];
    if(!p||!['measured','insufficient'].includes(p.status)||!Number.isFinite(p.coverage_pct)||p.coverage_pct<0||p.coverage_pct>100+1e-6||
      !Number.isFinite(p.start_s)||!Number.isFinite(p.end_s)||p.end_s<=p.start_s||!Number.isFinite(p.voiced_s)||p.voiced_s<0)throw Error('Invalid phase measurement');
    let c=null,warning=null,within=null,width=null;
    if(p.status==='measured'){
      c=p.signed_median_cent;warning=p.wide_or_discontinuous;
      within=p.median_deviation_cent;width=p.spread90_cent;
      if(!Number.isFinite(c)||typeof warning!=='boolean'||!Number.isFinite(within)||within<0||!Number.isFinite(width)||width<0)throw Error('Invalid measured summary');
    }
    attempts.push({id,status:p.status,center_error_cent:c,wide_or_discontinuous:warning,
      within_trial_mad_cent:within,within_trial_spread90_cent:width,coverage_pct:p.coverage_pct,
      phase_duration_s:p.end_s-p.start_s,voiced_s:p.voiced_s});
  }
  const measured=attempts.filter(a=>a.status==='measured'),noWarning=measured.filter(a=>!a.wide_or_discontinuous);
  const centers=v=>describeCenters(v.map(x=>x.center_error_cent));
  return {measurement:'target-repeat-summary-v1',condition_key,estimator,phase,
    task:{target_hz:first.target_hz,intent:first.intent},attempt_count:attempts.length,
    measured_count:measured.length,insufficient_count:attempts.length-measured.length,
    warning_count:measured.length-noWarning.length,
    all_measured:centers(measured),no_wide_jump_warning_subset:centers(noWarning),
    median_within_trial_mad_cent:median(measured.map(a=>a.within_trial_mad_cent)),
    median_within_trial_spread90_cent:median(measured.map(a=>a.within_trial_spread90_cent)),
    median_coverage_pct:median(attempts.map(a=>a.coverage_pct)),
    median_phase_duration_s:median(attempts.map(a=>a.phase_duration_s)),attempts};
}
function addSelection(selections,path,start,end){
  if(typeof path!=='string'||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start)throw Error('Invalid trial interval');
  const ranges=selections.get(path)||[];
  if(ranges.some(r=>Math.min(r.end,end)-Math.max(r.start,start)>1e-8))throw Error('Overlapping selections from the same recording');
  ranges.push({start,end});selections.set(path,ranges);
}
function buildTrials(entries,options){
  const {target_hz,intent,condition_key,estimator}=options;
  return entries.map(({id,frames,start_s,end_s,hop_s})=>({id,condition_key,estimator,
    measurement:measureTargetPractice(frames,{target_hz,intent,start_s,end_s,hop_s})}));
}
if(require.main===module){
  const [note,intent,phase,key,source,...args]=process.argv.slice(2);
  if(!note||!INTENTS.includes(intent)||!phase||!key||!source||!args.length||args.length%3)throw Error('Usage: node tests/practice-repeat-probe.cjs A3 steady middle condition_id estimator_id file.json|ref.csv start_s end_s [triples...]');
  const entries=[];
  const selections=new Map();
  for(let i=0;i<args.length;i+=3){
    const file=args[i];
    addSelection(selections,fs.realpathSync(file),Number(args[i+1]),Number(args[i+2]));
    const raw=file.endsWith('.csv')?null:JSON.parse(fs.readFileSync(file,'utf8'));
    const json=raw?.offlineAnalysis||raw;
    entries.push({id:String(i/3+1),frames:load(file),start_s:Number(args[i+1]),end_s:Number(args[i+2]),
      hop_s:json?.sampleRate&&json?.hopSamples?json.hopSamples/json.sampleRate:.01});
  }
  const options={target_hz:parseNote(note),intent,condition_key:key,estimator:source,phase};
  console.log(JSON.stringify(summarizeRepeats(buildTrials(entries,options),options),null,2));
}
module.exports={describeCenters,summarizeRepeats,buildTrials,addSelection};
