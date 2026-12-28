'use strict';
// Independent original elementary two-note signals, not songs. "Truth"
// refers to the programmed central anchor pitches, not audible intonation,
// technique, score boundaries or quality. The selection may include transients.
const {analyzePCM}=require('./reanalyze.cjs'),{measureIntervalPractice:measure}=require('./interval-practice-probe.cjs');
const sr=12000,clip=x=>Math.max(0,Math.min(1,x)),cos=x=>(1-Math.cos(Math.PI*clip(x)))/2;
const meta={sampleRate:sr,hopSamples:120,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]},periodicMotion:[]};
const rows=[];
const profiles=['flat','scoop_second','fall_first','matching_edges','opposite_edges','broad_second'];
for(const base of [110,220,440])for(const delta of [-300,200])for(const duration of [.24,.5,.9])for(const gap of [0,.12])for(const profile of profiles){
 const start=.25,mid=start+duration,second=mid+gap,end=second+duration,T=end+.25;
 const f1=base,f2=base*2**(delta/1200),e1=20,e2=-15,truth=e2-e1;
 const edge=(n,t)=>{
  const atStart=(c,w)=>c*(1-cos(t/w)),atEnd=(c,w)=>c*cos((t-(duration-w))/w);
  if(profile==='flat')return 0;
  if(profile==='scoop_second')return n===2?atStart(-100,Math.min(.13,duration*.6)):0;
  if(profile==='fall_first')return n===1?atEnd(-120,Math.min(.16,duration*.7)):0;
  if(profile==='matching_edges')return atStart(-90,Math.min(.14,duration*.45))+atEnd(-70,Math.min(.12,duration*.45));
  if(profile==='opposite_edges')return n===1?atEnd(95,Math.min(.18,duration*.7)):atStart(-100,Math.min(.18,duration*.7));
  return n===2?atStart(-160,duration*.8):0;
 };
 const pitch=t=>t<start||t>=end||t>=mid&&t<second?null:t<mid?f1*2**((e1+edge(1,t-start))/1200):f2*2**((e2+edge(2,t-second))/1200);
 const frames=Array.from({length:Math.ceil(T*100)},(_,i)=>({t:i/100,f:pitch(i/100)}));
 let phase=.41;const pcm=Float32Array.from({length:Math.ceil(T*sr)},(_,i)=>{
  const t=i/sr,f=pitch(t);if(f===null)return 0;phase+=2*Math.PI*f/sr;
  const env=gap===0?Math.min(clip((t-start)/.01),clip((end-t)/.01)):t<mid?Math.min(clip((t-start)/.01),clip((mid-t)/.01)):Math.min(clip((t-second)/.01),clip((end-t)/.01));
  return env*(.16*Math.sin(phase)+.07*Math.sin(2*phase+.3)+.03*Math.sin(3*phase+.5));
 });
 for(const [input,a] of [['analytic',{...meta,frames,duration:T}],['pcm',analyzePCM(pcm,sr)]]){
  for(const shift of [-.04,0,.04]){
   const task={first:{target_hz:f1,start_s:start+shift,end_s:mid+shift},second:{target_hz:f2,start_s:second+shift,end_s:end+shift},duration_s:a.duration,hop_s:a.hopSamples/a.sampleRate};
   // use freshly selected phases; high-level hold check is intentionally
   // separate from the existing measurement, which reports observations.
   for(const phase of ['whole','middle']){
    const m=measure(a.frames,{...task,phase},a.octaveAlternatives,a.periodicMotion),paired=m.signed_interval_error_cent!==null;
    const held=!paired||m.status==='measured_with_caution'||m.octave_evidence_status!=='measured'||m.periodic_evidence_status!=='measured'||
      !Array.isArray(a.higherHarmonicAlternatives?.events)||[m.first,m.second].some(p=>p.coverage_pct<80||p.recovered_s>1e-8||
       a.higherHarmonicAlternatives?.events?.some(e=>e.start_s<p.end_s&&e.end_s>p.start_s));
    rows.push({input,profile,delta,base,gap,duration,shift,phase,paired,held,error:paired?m.signed_interval_error_cent-truth:null,
      firstError:m.first.signed_median_cent===null?null:m.first.signed_median_cent-e1,secondError:m.second.signed_median_cent===null?null:m.second.signed_median_cent-e2,
      phaseDelta:m.phase_sensitivity.middle_minus_whole_cent});
   }
  }
 }
}
const median=x=>{if(!x.length)return null;const s=[...x].sort((a,b)=>a-b);return (s[(s.length-1)>>1]+s[s.length>>1])/2};
const report=[];
for(const input of ['analytic','pcm'])for(const phase of ['whole','middle'])for(const profile of profiles){
 const a=rows.filter(x=>x.input===input&&x.phase===phase&&x.profile===profile),b=a.filter(x=>!x.held),err=b.map(x=>Math.abs(x.error));
 report.push({input,phase,profile,n:a.length,paired:a.filter(x=>x.paired).length,notHeld:b.length,medianAbsError:median(err),maxAbsError:err.length?Math.max(...err):null,
   over25:b.filter(x=>Math.abs(x.error)>25).length,over25_smallPhaseDelta:b.filter(x=>Math.abs(x.error)>25&&Math.abs(x.phaseDelta)<=10).length,
   maxIndividualError:b.length?Math.max(...b.flatMap(x=>[Math.abs(x.firstError),Math.abs(x.secondError)])):null});
}
const selection=[];
for(const input of ['analytic','pcm'])for(const phase of ['whole','middle']){
 const a=rows.filter(x=>x.input===input&&x.phase===phase&&x.shift===0),pairs=[];
 for(const x of a)for(const y of rows.filter(y=>y.input===x.input&&y.phase===x.phase&&y.profile===x.profile&&y.delta===x.delta&&y.base===x.base&&y.gap===x.gap&&y.duration===x.duration&&y.shift!==0)){
  if(!x.held&&!y.held)pairs.push(Math.abs(y.error-x.error))
 }
 selection.push({input,phase,pairs:pairs.length,over15:pairs.filter(x=>x>15).length,max:pairs.length?Math.max(...pairs):null});
}
console.log(JSON.stringify({signals:rows.length/6,observations:rows.length,report,selection}));
