'use strict';
// Local-only independent estimator comparison: agreement groups are not labels
// of correct or incorrect pitch. No per-frame or audio output.
const fs=require('node:fs');
const {readWav}=require('./f0-gap-probe.cjs');
const {parseReference,alignMutual}=require('./pitch-compare.cjs');
const {octaveScanSchedule,octaveFrameEvidence,octaveAggregate}=require('./octave-alternative-probe.cjs');
const cents=(a,b)=>1200*Math.log2(a/b);
function classify(a,b,c){
  if(!(a>0)||!(b>0)||!(c>0))return 'not_joint_voiced';
  if(Math.abs(cents(a,b))<=25&&Math.abs(cents(a,c))<=25)return 'all_within_25';
  if(cents(a,b)>=1100&&cents(a,b)<=1300&&cents(a,c)>=1100&&cents(a,c)<=1300)return 'app_octave_higher_than_both';
  if(cents(b,a)>=1100&&cents(b,a)<=1300&&cents(c,a)>=1100&&cents(c,a)<=1300)return 'app_octave_lower_than_both';
  if(Math.abs(Math.abs(cents(b,c))-1200)<=100)return 'floors_octave_disagree';
  return 'other';
}
const empty=()=>({sample_count:0,measured:0,lower_support:0,upper_support:0,lower_event:0,upper_event:0});
function evaluate(wav,json,ref40,ref60){
  const {x,sr}=readWav(wav),app=JSON.parse(fs.readFileSync(json,'utf8')),
    refs=[ref40,ref60].map(f=>parseReference(fs.readFileSync(f,'utf8')));
  const frames=app.frames;
  if(!Array.isArray(frames)||Math.abs(app.sampleRate-sr)>1e-6)throw Error('PCM/sample rate mismatch');
  const aligned=refs.map(r=>new Map(alignMutual(frames,r,6).map(({i,j})=>[i,r[j].f])));
  const start=performance.now(),samples=octaveScanSchedule(frames).map(i=>({i,t:frames[i].t,options:octaveFrameEvidence(x,sr,frames[i])})),
    summary=octaveAggregate(samples,x.length/sr,app.hopSamples/sr),groups={};
  for(const s of samples){
    const i=s.i,a=frames[i].f,b=aligned[0].get(i),c=aligned[1].get(i),k=classify(a,b,c);
    const g=groups[k]??(groups[k]=empty());g.sample_count++;
    if(s.options?.length)g.measured++;
    for(const p of s.options||[])if(p.supported){
      g[p.direction+'_support']++;
      if(summary.events.some(ev=>ev.direction===p.direction&&s.t>=ev.start_s&&s.t<=ev.end_s))g[p.direction+'_event']++;
    }
  }
  return {duration_s:x.length/sr,elapsed_s:(performance.now()-start)/1000,events:summary.events.length,lower_events:summary.events.filter(e=>e.direction==='lower').length,upper_events:summary.events.filter(e=>e.direction==='upper').length,groups};
}
function combine(reports){
  const out={recordings:reports.length,duration_s:0,elapsed_s:0,events:0,lower_events:0,upper_events:0,groups:{}};
  for(const r of reports){out.duration_s+=r.duration_s;out.elapsed_s+=r.elapsed_s;out.events+=r.events;out.lower_events+=r.lower_events;out.upper_events+=r.upper_events;
    for(const [k,g] of Object.entries(r.groups)){const a=out.groups[k]??(out.groups[k]=empty());for(const key of Object.keys(a))a[key]+=g[key]}}
  return out;
}
if(require.main===module){
  try{
    const args=process.argv.slice(2);if(!args.length||args.length%4)throw Error('Usage: node tests/octave-alternative-compare.cjs wav app.json ref40.csv ref60.csv [...]');
    const reports=[];for(let i=0;i<args.length;i+=4)reports.push(evaluate(...args.slice(i,i+4)));
    console.log(JSON.stringify(combine(reports),null,2));
  }catch(e){console.error(e.message);process.exitCode=1}
}
module.exports={classify,evaluate,combine};
