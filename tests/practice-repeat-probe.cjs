// Equal weighting of repeated attempts; no grade, no "best take" selection.
// Grouping requires declared matching conditions, not inferred from F0.
const fs=require('node:fs');
const {measureTargetPractice,parseNote}=require('./target-practice-probe.cjs');
const {load}=require('./pitch-center-probe.cjs');
const INTENTS=['unspecified','direct','steady','scoop','fall','vibrato'];
const path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const a=html.indexOf('// BEGIN REPEAT SUMMARY'),b=html.indexOf('// END REPEAT SUMMARY');
if(a<0||b<=a)throw Error('Repeat summary implementation not found');
const {describeCenters,summarizeRepeats}=new Function(html.slice(a,b)+';return {describeCenters,summarizeRepeats}')();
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
