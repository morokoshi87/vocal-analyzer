// Diagnostic for a user-selected target pitch and practice duration.
// Measures observed in-band support, not note boundaries, vocal onset,
// technique identity, or a normative quality score.
const {load}=require('./pitch-center-probe.cjs');
const {parseNote}=require('./target-practice-probe.cjs');

function measureTargetHold(frames,task){
  const {target_hz,start_s,end_s,hop_s=.01,tolerance_cent=50,min_hold_s=.2}=task||{};
  if(!Array.isArray(frames)||!Number.isFinite(target_hz)||target_hz<40||target_hz>2200||
    !Number.isFinite(start_s)||start_s<0||!Number.isFinite(end_s)||end_s<=start_s||
    !Number.isFinite(hop_s)||hop_s<=0||hop_s>.05||!Number.isFinite(tolerance_cent)||tolerance_cent<=0||tolerance_cent>600||
    !Number.isFinite(min_hold_s)||min_hold_s<2*hop_s||min_hold_s>10)throw Error('Invalid target hold settings');
  let last=-Infinity;
  for(const p of frames){
    if(!p||!Number.isFinite(p.t)||p.t<=last||p.t<0||(p.f!==null&&(!Number.isFinite(p.f)||p.f<0)))throw Error('Invalid pitch frames');
    last=p.t;
  }
  let observed=0,voiced=0,inBand=0,recovered=0,firstVoiced=null,lastVoiced=null,run=null,runs=[];
  const eps=1e-8;
  function finish(){if(run){runs.push({...run,duration_s:run.end_s-run.start_s});run=null}}
  for(let i=0;i<frames.length;i++){
    const p=frames[i],prev=frames[i-1],next=frames[i+1];
    const lo=Math.max(start_s,p.t-hop_s/2,prev?(prev.t+p.t)/2:-Infinity);
    const hi=Math.min(end_s,p.t+hop_s/2,next?(next.t+p.t)/2:Infinity);
    const w=hi-lo;if(w<=0)continue;
    observed+=w;
    if(p.f>0){
      voiced+=w;firstVoiced??=lo;lastVoiced=hi;
      if(Math.abs(1200*Math.log2(p.f/target_hz))<=tolerance_cent+eps){
        inBand+=w;
        const inferred=Number.isFinite(p.gapRecoveryHz);
        if(inferred)recovered+=w;
        if(run&&lo-run.end_s>eps)finish(); // Never span missing support.
        if(!run)run={start_s:lo,end_s:hi,frames:1,recovered_s:inferred?w:0};
        else{run.end_s=hi;run.frames++;if(inferred)run.recovered_s+=w}
        continue;
      }
    }
    finish();
  }
  finish();
  const qualifying=runs.filter(r=>r.duration_s>=min_hold_s-eps);
  const duration=end_s-start_s,first=qualifying[0]||null,final=qualifying.at(-1)||null;
  const longest=runs.reduce((a,b)=>a===null||b.duration_s>a.duration_s?b:a,null);
  const status=voiced<min_hold_s-eps?'insufficient_voiced_support':first?'supported':'no_supported_hold';
  return {measurement:'target-hold-support-v1',task:{target_hz,start_s,end_s,hop_s,tolerance_cent,min_hold_s},
    status,observed_s:observed,voiced_s:voiced,uncovered_s:Math.max(0,duration-observed),
    in_band_s:inBand,in_band_pct_of_selection:100*inBand/duration,
    in_band_pct_of_voiced:voiced>eps?100*inBand/voiced:null,in_band_recovered_s:recovered,
    first_detected_voiced_s:firstVoiced,last_detected_voiced_s:lastVoiced,
    first_hold:first,last_hold:final,longest_observed_run:longest,qualifying_count:qualifying.length,
    first_hold_from_first_detected_s:first&&firstVoiced!==null?first.start_s-firstVoiced:null,
    after_last_hold_to_last_detected_s:final&&lastVoiced!==null?lastVoiced-final.end_s:null};
}
if(require.main===module){
  const [file,note,start,end,tol='50',hold='.2']=process.argv.slice(2);
  if(!file||!note||start===undefined||end===undefined)throw Error('Usage: node tests/target-hold-probe.cjs app.json|ref.csv A3 start_s end_s [tolerance_cent min_hold_s]');
  console.log(JSON.stringify(measureTargetHold(load(file),{target_hz:parseNote(note),start_s:Number(start),end_s:Number(end),tolerance_cent:Number(tol),min_hold_s:Number(hold)}),null,2));
}
module.exports={measureTargetHold};
