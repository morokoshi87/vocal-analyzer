'use strict';
// Diagnostic temporal-resolution alternatives anchored to the existing
// fully tracked F0 path. They do not create F0 during missingness, choose
// a new octave, or modify the input analysis. No musical quality labels.
const fs=require('node:fs'),path=require('node:path');
const {analyzePCM}=require('./reanalyze.cjs'),{fitCenter,windows,supported}=require('./periodic-center-probe.cjs');
const {alignMutual,parseReference}=require('./pitch-compare.cjs'),{readWav}=require('./f0-gap-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const source=html.slice(html.indexOf('function centeredCandidates'),html.indexOf('// A shorter period'));
const centeredCandidates=new Function(source+';return centeredCandidates')();
const absCents=(a,b)=>Math.abs(1200*Math.log2(a/b));
function shortCandidate(p,ms=16,limit=50){
  return (p.candidates||[]).filter(c=>c.ms===ms&&absCents(c.f,p.f)<=limit&&c.q>=.90&&c.q>=p.q-.04)
    .sort((a,b)=>absCents(a.f,p.f)-absCents(b.f,p.f))[0]||null;
}
function localMotion(frames,i){
  // Used only by the separately named guarded variant. Entire 5-frame
  // neighborhood must be voiced and continuous. This is not a technique label.
  if(i<2||i+2>=frames.length)return false;
  const rows=frames.slice(i-2,i+3);
  if(rows.some(p=>!(p.f>0)||p.q<.90||p.gapRecoveryHz||p.preSpectralHz))return false;
  for(let j=1;j<rows.length;j++)if(rows[j].t-rows[j-1].t>.015||absCents(rows[j].f,rows[j-1].f)>100)return false;
  const f=rows.map(p=>p.f);
  return absCents(Math.max(...f),Math.min(...f))>=20;
}
function alternatives(analysis,x,sr){
  const frames=analysis.frames,series={old:[],initial:[],baseline:[],tracked:[],short16:[],guarded16:[],short12:[]};
  const switched={short16:0,guarded16:0,short12:0};
  frames.forEach((p,i)=>{
    let f=p.f,g=p.f,h=p.f;
    series.old.push({t:p.t,f:p.f});series.initial.push({t:p.t,f:p.initialHz});
    series.baseline.push({t:p.t,f:p.baselineHz});series.tracked.push({t:p.t,f:p.gapRecoveryHz?null:(p.preSpectralHz??p.f)});
    if(p.f>0&&p.q>=.90&&!p.gapRecoveryHz&&!p.preSpectralHz){
      const c=shortCandidate(p);
      if(p.windowMs===32&&c){f=c.f;if(localMotion(frames,i))h=c.f}
      if(p.f>=170&&c){
        const d=centeredCandidates(x,sr,Math.round(p.t*sr),12,100,2200,analysis.sensitivity||.005)
          .filter(v=>absCents(v.f,p.f)<=60&&absCents(v.f,c.f)<=35&&v.q>=.90&&v.q>=p.q-.04)
          .sort((u,v)=>absCents(u.f,c.f)-absCents(v.f,c.f))[0];
        g=d?d.f:f;
      }else g=f;
    }
    for(const [k,v] of [['short16',f],['guarded16',h],['short12',g]]){if(v!==p.f)switched[k]++;series[k].push({t:p.t,f:v})}
  });
  return {series,switched};
}
function synthFM({base,rate,extent,style='base',phaseOffset=.4,seed=3,sr=12000,duration=3}){
  let phase=0,rand=seed>>>0;
  const exact=t=>base*2**((extent/2*Math.sin(2*Math.PI*rate*t+phaseOffset))/1200);
  const x=Float32Array.from({length:Math.round(sr*duration)},(_,i)=>{
    const t=i/sr;phase+=2*Math.PI*exact(t)/sr;rand=(1664525*rand+1013904223)>>>0;
    const noise=(rand/2**32*2-1);
    if(style==='upper')return .055*Math.sin(phase)+.25*Math.sin(2*phase+.3)+.13*Math.sin(3*phase+.5)+.08*Math.sin(4*phase-.5);
    if(style==='dynamic')return (.03+.09*(1+Math.sin(2*Math.PI*3.1*t))/2)*Math.sin(phase)+.17*Math.sin(2*phase+.3)+.05*Math.sin(3*phase+.4)+.012*noise;
    if(style==='noisier')return .12*Math.sin(phase)+.04*Math.sin(2*phase+.6)+.08*Math.sin(3*phase-.8)+.03*noise;
    return .16*Math.sin(phase)+.08*Math.sin(2*phase+.2)+.04*Math.sin(3*phase+.5);
  });return {x,exact,sr};
}
// Independent pulse excitation + causal resonator cascade: a simple
// source-filter stress condition, not a realistic singer or voice-quality model.
function synthSourceFilter({base,rate,extent,vowel='a',phaseOffset=.73,seed=819,sr=12000,duration=3}){
  const formants={a:[[720,100],[1200,140],[2500,220]],i:[[300,80],[2200,120],[3000,220]],u:[[320,80],[850,110],[2300,180]]}[vowel];
  if(!formants)throw Error('Invalid vowel-shaped filter');
  const states=formants.map(([f,b])=>({r:Math.exp(-Math.PI*b/sr),w:2*Math.PI*f/sr,y1:0,y2:0}));
  const exact=t=>base*2**((extent/2*Math.sin(2*Math.PI*rate*t+phaseOffset))/1200);
  let phase=.2,last=0,rand=seed>>>0;
  const x=Float32Array.from({length:Math.round(sr*duration)},(_,i)=>{
    const t=i/sr;phase=(phase+exact(t)/sr)%1;
    const flow=phase<.45?.5*(1-Math.cos(Math.PI*phase/.45)):phase<.66?Math.cos(Math.PI/2*(phase-.45)/.21):0;
    let y=flow-last;last=flow;
    // Causal all-pole formant filters, preserving source phase reference but
    // not assuming acoustic instantaneous-frequency at each harmonic is identical.
    for(const q of states){
      const next=(1-q.r)*y+2*q.r*Math.cos(q.w)*q.y1-q.r*q.r*q.y2;
      q.y2=q.y1;q.y1=next;y=next;
    }
    return y*(.9+.1*Math.sin(2*Math.PI*2.1*t));
  });
  const peak=x.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
  for(let i=0;i<x.length;i++){rand=(1664525*rand+1013904223)>>>0;x[i]=.35*x[i]/Math.max(peak,1e-9)+.004*(rand/2**32*2-1)}
  return {x,exact,sr};
}
function stageCounts(a,start=.4,end=2.6){
  const frames=a.frames.filter(p=>p.t>=start&&p.t<=end);
  return {count:frames.length,tracked_16:frames.filter(p=>p.windowMs===16&&!p.gapRecoveryHz).length,
    tracked_32:frames.filter(p=>p.windowMs===32&&!p.gapRecoveryHz).length,refined_spectral:frames.filter(p=>p.preSpectralHz).length,
    recovered:frames.filter(p=>p.gapRecoveryHz).length};
}
function knownMetrics(analysis,series,exact,rate,start=.4,end=2.6){
  const results={};
  for(const [k,v] of Object.entries(series)){
    const core=v.filter(p=>p.t>=start&&p.t<=end),valid=core.filter(p=>p.f>0);
    const err=valid.map(p=>absCents(p.f,exact(p.t))),fit=fitCenter(v,start,end,rate);
    results[k]={coverage:core.length?valid.length/core.length:null,mae:err.length?err.reduce((s,x)=>s+x,0)/err.length:null,octave:err.filter(e=>e>600).length,width:fit?.extent_cent??null};
  }return results;
}
function compareReference(a,series,ref,labels=['short16','guarded16','short12']){
  const pairs=alignMutual(a.frames,ref,6),details={};
  for(const k of labels){
    const result={voiced:0,changed:0,changed_abs_delta_cent:0,old_abs_sum:0,new_abs_sum:0,old_changed_abs_sum:0,new_changed_abs_sum:0,
      old_within10:0,new_within10:0,old_within50:0,new_within50:0,old_octave:0,new_octave:0,improved1c:0,worse1c:0,worse10c:0,worse25c:0,max_worsening:0,
      periodic_windows:0,old_width_abs_sum:0,new_width_abs_sum:0};
    for(const {i,j} of pairs){
      const orig=a.frames[i].f,v=series[k][i].f,y=ref[j].f;if(!orig||!v||!y)continue;
      const o=absCents(orig,y),n=absCents(v,y);
      result.voiced++;result.old_abs_sum+=o;result.new_abs_sum+=n;result.old_within10+=o<=10;result.new_within10+=n<=10;
      result.old_within50+=o<=50;result.new_within50+=n<=50;result.old_octave+=Math.abs(o-1200)<=50;result.new_octave+=Math.abs(n-1200)<=50;
      if(v!==orig){result.changed++;result.changed_abs_delta_cent+=absCents(v,orig);result.old_changed_abs_sum+=o;result.new_changed_abs_sum+=n;
        result.improved1c+=o-n>1;result.worse1c+=n-o>1;result.worse10c+=n-o>10;result.worse25c+=n-o>25;result.max_worsening=Math.max(result.max_worsening,n-o)}
    }
    for(const w of windows(a.periodicMotion)){
      const old=fitCenter(a.frames,w.start_s,w.end_s,w.rate_hz),next=fitCenter(series[k],w.start_s,w.end_s,w.rate_hz),r=fitCenter(ref,w.start_s,w.end_s,w.rate_hz);
      if(!supported(old)||!supported(next)||!supported(r))continue;
      result.periodic_windows++;result.old_width_abs_sum+=Math.abs(old.extent_cent-r.extent_cent);result.new_width_abs_sum+=Math.abs(next.extent_cent-r.extent_cent);
    }details[k]=result;
  }return details;
}
function combine(rows,labels=['short16','guarded16','short12']){
  const result={};
  for(const label of labels){
    const q={};for(const r of rows)for(const [k,v] of Object.entries(r[label]))q[k]=k==='max_worsening'?Math.max(q[k]||0,v):(q[k]||0)+v;
    const div=(x,n)=>n?x/n:null;
    result[label]={...q,old_mae:div(q.old_abs_sum,q.voiced),new_mae:div(q.new_abs_sum,q.voiced),old_changed_mae:div(q.old_changed_abs_sum,q.changed),new_changed_mae:div(q.new_changed_abs_sum,q.changed),old_width_mae:div(q.old_width_abs_sum,q.periodic_windows),new_width_mae:div(q.new_width_abs_sum,q.periodic_windows)};
  }return result;
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(args[0]==='--grid'){
    const rows=[];
    for(const base of [80,110,220,440,880])for(const rate of [2.5,4,6,8,10])for(const extent of [50,200,400])for(const style of ['base','upper','dynamic']){
      const spec={base,rate,extent,style},s=synthFM(spec),a=analyzePCM(s.x,s.sr),q=alternatives(a,s.x,s.sr);
      rows.push({...spec,stages:stageCounts(a),switched:q.switched,...knownMetrics(a,q.series,s.exact,rate)});
    }console.log(JSON.stringify({measurement:'f0-dynamic-response-probe-v1',kind:'known FM',rows},null,2));
  }else if(args[0]==='--source-filter-grid'){
    const rows=[];for(const base of [110,220,440])for(const rate of [4,8,10])for(const extent of [100,300])for(const vowel of ['a','i','u']){
      const spec={base,rate,extent,vowel},s=synthSourceFilter(spec),a=analyzePCM(s.x,s.sr),q=alternatives(a,s.x,s.sr);
      rows.push({...spec,stages:stageCounts(a),switched:q.switched,...knownMetrics(a,q.series,s.exact,rate)});
    }console.log(JSON.stringify({measurement:'f0-dynamic-response-probe-v1',kind:'known pulse source with causal resonators',rows},null,2));
  }else{
    if(!args.length||args.length%2)throw Error('Usage: node tests/f0-dynamic-response-probe.cjs --grid | --source-filter-grid | local.wav reference.csv [local.wav reference.csv ...]');
    const rows=[];for(let i=0;i<args.length;i+=2){const {x,sr}=readWav(args[i]),a=analyzePCM(x,sr),q=alternatives(a,x,sr),ref=parseReference(fs.readFileSync(args[i+1],'utf8'));
      rows.push(compareReference(a,q.series,ref))}
    console.log(JSON.stringify({measurement:'f0-dynamic-response-probe-v1',kind:'estimator agreement',recordings:rows.length,totals:combine(rows),rows},null,2));
  }
}
module.exports={shortCandidate,localMotion,alternatives,synthFM,synthSourceFilter,stageCounts,knownMetrics,compareReference,combine};
