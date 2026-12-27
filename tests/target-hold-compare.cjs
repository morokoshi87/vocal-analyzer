// Aggregate paired estimates only, not ground-truth event accuracy.
const fs=require('node:fs');
const {load}=require('./pitch-center-probe.cjs');
const {parseNote}=require('./target-practice-probe.cjs');
const {measureTargetHold}=require('./target-hold-probe.cjs');
function stats(values){
  if(!values.length)return {n:0,mae:null,median_abs:null,max_abs:null};
  const sorted=values.map(Math.abs).sort((a,b)=>a-b),n=sorted.length;
  return {n,mae:sorted.reduce((a,b)=>a+b,0)/n,median_abs:(sorted[(n-1)>>1]+sorted[n>>1])/2,max_abs:sorted.at(-1)};
}
function compare(pairs,tolerance_cent,min_hold_s){
  let both=0,app_only=0,reference_only=0,neither=0;
  const first=[],last=[],relative=[],coverage=[];
  for(const {app,reference,target_hz} of pairs){
    const task={target_hz,start_s:0,end_s:app.duration,tolerance_cent,min_hold_s};
    const a=measureTargetHold(app.frames,{...task,hop_s:app.hopSamples/app.sampleRate}),b=measureTargetHold(reference,task);
    if(a.first_hold&&b.first_hold){
      both++;
      first.push(1000*(a.first_hold.start_s-b.first_hold.start_s));
      last.push(1000*(a.last_hold.end_s-b.last_hold.end_s));
      relative.push(1000*(a.first_hold_from_first_detected_s-b.first_hold_from_first_detected_s));
    }else if(a.first_hold)app_only++;
    else if(b.first_hold)reference_only++;
    else neither++;
    if(a.in_band_pct_of_voiced!==null&&b.in_band_pct_of_voiced!==null)coverage.push(a.in_band_pct_of_voiced-b.in_band_pct_of_voiced);
  }
  return {tolerance_cent,min_hold_s,pairs:pairs.length,both,app_only,reference_only,neither,
    first_start_ms:stats(first),last_end_ms:stats(last),relative_first_ms:stats(relative),voiced_in_band_pct_point:stats(coverage)};
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(!args.length||args.length%3)throw Error('Usage: node tests/target-hold-compare.cjs app.json reference.csv A3 [triples...]');
  const pairs=[];
  for(let i=0;i<args.length;i+=3)pairs.push({app:JSON.parse(fs.readFileSync(args[i],'utf8')),reference:load(args[i+1]),target_hz:parseNote(args[i+2])});
  const results=[];
  for(const tol of [25,50,100])for(const hold of [.1,.2,.3])results.push(compare(pairs,tol,hold));
  console.log(JSON.stringify({reference_kind:'independent_estimator_not_truth',results},null,2));
}
module.exports={compare};
