'use strict';
// Measurement-only comparison. Every variant uses the SAME existing candidate
// window and guide; neither replaces F0 nor rescues missing frames. Direct EGG
// is a selective physical period estimate, Praat is another estimator, and
// neither establishes natural singing quality.
const fs=require('node:fs'),path=require('node:path');
const {analyzePCM}=require('./reanalyze.cjs'),{readWav}=require('./f0-gap-probe.cjs');
const {measureCycles,matchCycles}=require('./periodic-cycle-probe.cjs');
const {alternatives,synthFM,synthSourceFilter}=require('./f0-dynamic-response-probe.cjs');
const {periodAlternatives}=require('./local-period-probe.cjs');
const {parseReference}=require('./pitch-compare.cjs');
const {classifyPeriodicWidth,PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ}=require('./periodic-practice-probe.cjs');
const {reference:warpReference}=require('./warped-vowel-compare.cjs');
const BASIS=['crest_to_crest','trough_to_trough'];
const LABELS=['old','short16','guarded16','short12','local1','local2','localWarp','curvatureWarp','oldRaw','localWarpRaw'];
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const src=html.slice(html.indexOf('// BEGIN PERIODIC CYCLE\n'),html.indexOf('// END PERIODIC CYCLE'));
const rawSrc=src.replace(/function smoothRun\(run\)\{[\s\S]*?\n\}\n\/\/ Quadratic interpolation/,'function smoothRun(run){return [run.slice(2,-2)]}\n// Quadratic interpolation');
if(rawSrc===src)throw Error('Missing smoothing stage');
const rawCycles=new Function(rawSrc+';return measurePeriodicCycles')();

function exactCycles(event,rate,extent,phase){
  // Leave the same two 10ms edge samples unavailable as in the application.
  // Analytic extrema, NOT a smoothed estimate from the 100Hz grid.
  const start=event.start_s+.03,end=event.end_s-.03;
  return Object.fromEntries(BASIS.map((b,i)=>{
    const offset=((i?1.5:.5)*Math.PI-phase)/(2*Math.PI);
    const out=[];
    for(let k=Math.ceil(start*rate-offset-1e-9);(k+offset+1)/rate<=end+1e-9;k++){
      const t=(k+offset)/rate;
      out.push({start_s:t,end_s:t+1/rate,mid_s:t+.5/rate,rate_hz:rate,extent_cent:extent});
    }
    return [b,{cycles:out}];
  }));
}
function candidate(a,t){return a.periodicMotion.filter(e=>e.start_s<=t&&e.end_s>=t).sort((p,q)=>(q.end_s-q.start_s)-(p.end_s-p.start_s))[0]}
function paths(a,x,sr){
  const s={...alternatives(a,x,sr).series,...periodAlternatives(a,x,sr).series};
  // Preserve original flags, exact times, and missingness. No mutation.
  return Object.fromEntries(LABELS.map(k=>{
    const key=k==='oldRaw'?'old':k==='localWarpRaw'?'localWarp':k;
    const series=s[key];
    if(series.length!==a.frames.length)throw Error('Unexpected number of frames');
    return [k,a.frames.map((p,i)=>{
      const q=series[i];
      if(q.t!==p.t||Boolean(q.f)!==Boolean(p.f))throw Error('Changed support');
      return {...p,f:q.f};
    })]
  }));
}
function evaluate(paths,event,ref){
  const out={};
  const limit=Math.min(.05,.3/event.rate_hz);
  for(const basis of BASIS){
    const r=ref[basis].cycles,byLabel={};
    const measured=Object.fromEntries(LABELS.map(k=>[k,(k.endsWith('Raw')?rawCycles:measureCycles)(paths[k],event)[basis].cycles]));
    const baseline=new Map(matchCycles(measured.old,r,limit).map(([p,q])=>[q,p]));
    for(const k of LABELS){
      const m=measured[k],pairs=matchCycles(m,r,limit);
      const t={n:m.length,reference:r.length,matched:pairs.length,common:0,new_only:0,old_only:0,abs_width:0,signed_width:0,abs_rate:0,common_old_width:0,common_new_width:0,worse10c:0,worse25c:0,
        common_old_tight:0,common_tight:0,common_old_broad:0,common_broad:0,common_old_low_false:0,common_low_false:0,common_old_high_false:0,common_high_false:0,
        old_cycle_support:measured.old.length,app_width_eligible_75:0,app_width_eligible_65:0,app_width_eligible_6:0,app_width_eligible_55:0,app_wrong_low_75:0,app_wrong_low_65:0,app_wrong_low_6:0,app_wrong_low_55:0};
      const range=(p,q,lo,hi,tol)=>Math.abs(p.rate_hz-q.rate_hz)<=tol+1e-8&&p.extent_cent>=lo*q.extent_cent-1e-8&&p.extent_cent<=hi*q.extent_cent+1e-8;
      for(const [p,q] of pairs){
        const e=Math.abs(p.extent_cent-q.extent_cent);
        t.abs_width+=e;t.signed_width+=p.extent_cent-q.extent_cent;t.abs_rate+=Math.abs(p.rate_hz-q.rate_hz);
        const old=baseline.get(q);if(!old){t.new_only++;continue}
        // Candidate illustrative sensitivity band: NOT a calibrated confidence
        // interval. It can only withhold a boundary label, never certify truth.
        // The actual reference is evaluated separately; compare same cycles.
        if(k==='old'){
          const lim=PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ,fast=event.rate_hz>=lim||p.rate_hz>=lim;
          for(const [id,lo,hi] of [['tight',.95,1.05],['broad',.8,1.2],['low',.85,.95],['high',1.05,1.15]]){
            const range={min:lo*q.extent_cent,max:hi*q.extent_cent};
            const status=fast?'fast':classifyPeriodicWidth(p.extent_cent,range);
            const actual=q.extent_cent<range.min?'below':q.extent_cent>range.max?'above':'within',tag='policy_'+id;
            for(const nm of ['fast','uncertain','within','below','above'])t[tag+'_'+nm]=(t[tag+'_'+nm]||0)+(nm===status);
            t[tag+'_wrong']=(t[tag+'_wrong']||0)+(!['fast','uncertain'].includes(status)&&status!==actual);
          }
          t.width_error_over_5=(t.width_error_over_5||0)+(e>5);
          t.width_error_over_10=(t.width_error_over_10||0)+(e>10);
          for(const [mn,mult] of [[5,.05],[8,.08],[10,.10],[15,.12]]){
            const margin=Math.max(mn,mult*p.extent_cent);
            const tag='band_'+mn;
            t[tag+'_outside_reference']=(t[tag+'_outside_reference']||0)+(e>margin);
            for(const [id,lo,hi] of [['tight',.95,1.05],['broad',.8,1.2],['low',.85,.95],['high',1.05,1.15]]){
              const low=lo*q.extent_cent,high=hi*q.extent_cent;
              const status=p.extent_cent+margin<low?'below':p.extent_cent-margin>high?'above':p.extent_cent-margin>=low&&p.extent_cent+margin<=high?'within':'uncertain';
              const truth=q.extent_cent<low?'below':q.extent_cent>high?'above':'within';
              const prefix=tag+'_'+id;
              t[prefix+'_within']=(t[prefix+'_within']||0)+(status==='within');
              t[prefix+'_uncertain']=(t[prefix+'_uncertain']||0)+(status==='uncertain');
              t[prefix+'_wrong']=(t[prefix+'_wrong']||0)+(status!=='uncertain'&&status!==truth);
            }
          }
        }

        const o=Math.abs(old.extent_cent-q.extent_cent);
        for(const [key,cut] of [['75',7.5],['65',6.5],['6',6],['55',5.5]]){
          if(event.rate_hz<cut&&old.rate_hz<cut){
            t['app_width_eligible_'+key]++;
            t['app_wrong_low_'+key]+=range(old,q,.85,.95,.3);
          }
        }
        t.common++;t.common_old_width+=o;t.common_new_width+=e;t.worse10c+=e-o>10;t.worse25c+=e-o>25;
        for(const [nm,lo,hi,tol] of [['tight',.95,1.05,.1],['broad',.8,1.2,.3],['low_false',.85,.95,.3],['high_false',1.05,1.15,.3]]){
          t['common_old_'+nm]+=range(old,q,lo,hi,tol);t['common_'+nm]+=range(p,q,lo,hi,tol);
        }
      }
      t.old_only=baseline.size-t.common;byLabel[k]=t;
    }
    out[basis]=byLabel;
  }
  return out;
}
function summarize(rows){
  return Object.fromEntries(BASIS.map(b=>[b,Object.fromEntries(LABELS.map(k=>{
    const n={};for(const r of rows)if(r)for(const [key,value] of Object.entries(r[b][k]))n[key]=(n[key]||0)+value;
    const div=(v,d)=>d?v/d:null;
    return [k,{...n,width_mae:div(n.abs_width,n.matched),signed_width_mean:div(n.signed_width,n.matched),rate_mae:div(n.abs_rate,n.matched),
      common_old_mae:div(n.common_old_width,n.common),common_new_mae:div(n.common_new_width,n.common)}];
  }))]));
}
function knownGrid(second=false,boundary=false,holdout=false){
  const rows=[];
  const bases=holdout?[90,175,385,700]:second?[85,150,330,660]:[110,220,440,880],rates=holdout?[3.1,4.8,5.8,6.2]:boundary?[5,5.5,6,6.5,7,7.4]:second?[4.2,7.4,7.6,9.4]:[3.5,5.5,8,10],widths=holdout?[25,95,380]:second?[35,110,250]:[50,150,300];
  for(const base of bases)for(const rate of rates)for(const extent of widths)for(const shape of ['harmonic','source']){
    const spec={base,rate,extent,phaseOffset:holdout?2.61:second?1.81:.91,seed:holdout?701:second?419:127,duration:4,sr:12000};
    const s=shape==='source'?synthSourceFilter({...spec,vowel:holdout?'a':second?'u':'i'}):synthFM({...spec,style:holdout?'upper':second?'noisier':'dynamic'});
    const a=analyzePCM(s.x,s.sr),p=paths(a,s.x,s.sr),fixed={start_s:.4,end_s:3.6,rate_hz:rate,depth_cent:extent},e=candidate(a,2);
    rows.push({base,rate,extent,shape,detected:!!e,
      fixed:evaluate(p,fixed,exactCycles(fixed,rate,extent,spec.phaseOffset)),
      detected_candidate:e?evaluate(p,e,exactCycles(e,rate,extent,spec.phaseOffset)):null,
      // The true sampled F0 isolates losses in cycle extraction itself.
      sampled:e?evaluate(Object.fromEntries(LABELS.map(k=>[k,a.frames.map(q=>({t:q.t,f:s.exact(q.t)}))])),e,exactCycles(e,rate,extent,spec.phaseOffset)):null});
  }
  return rows;
}
// Independent non-sinusoidal/changing-rate signals, plus deliberately
// nonperiodic/weak and alternating high-harmonic controls. Dense oracle
// extrema are derived from the known generated F0, not acoustic estimates.
function denseCycles(exact,event){
  const step=.0005,peaks=[],troughs=[],c=t=>1200*Math.log2(exact(t));
  const start=event.start_s+.03,end=event.end_s-.03;
  for(let i=Math.ceil(start/step)+1;i*step<end-step;i++){
    const t=i*step,lo=c(t-step),mid=c(t),hi=c(t+step);
    const peak=mid>lo&&mid>=hi,down=mid<lo&&mid<=hi;
    if(!peak&&!down)continue;
    const den=lo-2*mid+hi,d=.5*(lo-hi)/den;
    const z={t:t+d*step,c:mid+.25*(hi-lo)*d,kind:peak?'peak':'trough'};
    (peak?peaks:troughs).push(z);
  }
  const extrema=[...peaks,...troughs].sort((a,b)=>a.t-b.t);
  return Object.fromEntries(BASIS.map((b,i)=>{
    const kind=i?'trough':'peak',v=i?-1:1,cycles=[];
    for(let j=0;j+2<extrema.length;j++){
      const [a,h,z]=extrema.slice(j,j+3);if(a.kind!==kind||h.kind===kind||z.kind!==kind)continue;
      const dt=z.t-a.t,phase=(h.t-a.t)/dt,extent=v*(a.c+(z.c-a.c)*phase-h.c);
      if(dt<1/12||dt>1/2.2||phase<.12||phase>.88||extent<4)continue;
      cycles.push({start_s:a.t,end_s:z.t,mid_s:(a.t+z.t)/2,rate_hz:1/dt,extent_cent:extent});
    }return [b,{cycles}];
  }));
}
function dynamicGrid(){
  const rows=[],sr=12000,duration=4;
  for(const base of [100,185,410,760])for(const rate of [5.2,8.4,9.6])for(const extent of [65,210])for(const kind of ['asymmetric','changing']){
    const exact=t=>{
      const p=2*Math.PI*(rate*t+(kind==='changing'?.35*Math.sin(2*Math.PI*.4*t):0))+.51;
      const e=extent*(kind==='changing'?(1+.22*Math.sin(2*Math.PI*.7*t)):1);
      return base*2**((20*(t-2)+e/2*Math.sin(p+(kind==='asymmetric'?.32*Math.sin(p):0)))/1200);
    };
    let phase=.2,rand=633;
    const x=Float32Array.from({length:sr*duration},(_,i)=>{
      const t=i/sr;phase+=2*Math.PI*exact(t)/sr;rand=(1664525*rand+1013904223)>>>0;
      return .11*Math.sin(phase)+(.06+.035*Math.sin(2*Math.PI*1.7*t))*Math.sin(2*phase+.3)+.03*Math.sin(3*phase)+.015*(rand/2**32*2-1);
    });
    const a=analyzePCM(x,sr),p=paths(a,x,sr),fixed={start_s:.4,end_s:3.6,rate_hz:rate,depth_cent:extent},e=candidate(a,2);
    rows.push({base,rate,extent,kind,detected:!!e,fixed:evaluate(p,fixed,denseCycles(exact,fixed)),
      detected_candidate:e?evaluate(p,e,denseCycles(exact,e)):null});
  }return rows;
}
function negativeGrid(){
  const rows=[],sr=12000,duration=3;
  for(const base of [110,220,440,880])for(const kind of ['straight','glide','am','alternating_harmonics','noise']){
    let phase=.3,rand=79;
    const x=Float32Array.from({length:sr*duration},(_,i)=>{
      const t=i/sr,f=base*2**((kind==='glide'?90*(t-1.5):0)/1200);
      phase+=2*Math.PI*f/sr;rand=(1664525*rand+1013904223)>>>0;const n=rand/2**32*2-1;
      const a=(1+Math.sin(2*Math.PI*8.3*t))/2;
      if(kind==='noise')return .15*n;
      if(kind==='am')return (.015+.22*a)*(.7*Math.sin(phase)+.3*Math.sin(2*phase))+.006*n;
      if(kind==='alternating_harmonics')return (.02+.16*a)*Math.sin(phase)+(.19-.16*a)*Math.sin(2*phase+.2)+.006*n;
      return .16*Math.sin(phase)+.03*Math.sin(2*phase)+.006*n;
    });
    const a=analyzePCM(x,sr),p=paths(a,x,sr);
    const fixed={start_s:.4,end_s:2.6,rate_hz:8.3,depth_cent:25};
    const measure=(key,e)=>(key.endsWith('Raw')?rawCycles:measureCycles)(p[key],e);
    rows.push({base,kind,candidates:a.periodicMotion.length,actual:Object.fromEntries(LABELS.map(k=>[k,BASIS.map(b=>a.periodicMotion.reduce((n,e)=>n+measure(k,e)[b].count,0))])),
      fixed:Object.fromEntries(LABELS.map(k=>[k,BASIS.map(b=>measure(k,fixed)[b].count)]))});
  }return rows;
}
function pairedGrid(dir,gain){
  if(![1,8].includes(gain))throw Error('Use diagnostic gain 1 or 8');
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),rows=[];
  for(const item of manifest.conditions.filter(q=>q.rate>=8)){
    const {x:raw,sr}=readWav(path.join(dir,item.id+'-mic.wav')),x=gain===1?raw:Float32Array.from(raw,v=>v*gain);
    if(x.some(v=>Math.abs(v)>1))throw Error('Would clip');
    const a=analyzePCM(x,sr),p=paths(a,x,sr),ref=parseReference(fs.readFileSync(path.join(dir,item.id+'-direct.csv'),'utf8'));
    const e=candidate(a,.8),fixed={start_s:.2,end_s:1.4,rate_hz:item.rate,depth_cent:item.extent};
    rows.push({region:item.region.lo,rate:item.rate,extent:item.extent,detected:!!e,
      fixed:evaluate(p,fixed,measureCycles(ref,fixed)),detected_candidate:e?evaluate(p,e,measureCycles(ref,e)):null});
  }return rows;
}
function warpedGrid(dir){
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),rows=[];
  for(const item of manifest)for(const stem of item.conditions){
    const q=JSON.parse(fs.readFileSync(path.join(dir,stem+'.json'),'utf8'));if(!q.rate_hz)continue;
    const {x,sr}=readWav(path.join(dir,stem+'.wav')),a=analyzePCM(x,sr),p=paths(a,x,sr);
    // Subtract only the identical independent source consensus from every
    // acoustic series AFTER running the estimators. This isolates imposed FM.
    // References do not participate in selecting the candidate or variant.
    const rel=Object.fromEntries(LABELS.map(k=>[k,p[k].map(z=>{const r=warpReference(q,z.t);return {...z,f:z.f>0&&r?440*2**((1200*Math.log2(z.f)-r.source)/1200):null}})]));
    const e=candidate(a,q.duration_s/2),fixed={start_s:.2,end_s:q.duration_s-.2,rate_hz:q.rate_hz,depth_cent:q.extent_cent};
    rows.push({source:item.input_index,rate:q.rate_hz,extent:q.extent_cent,base:q.region.median_hz,detected:!!e,
      fixed:evaluate(rel,fixed,exactCycles(fixed,q.rate_hz,q.extent_cent,q.phase)),
      detected_candidate:e?evaluate(rel,e,exactCycles(e,q.rate_hz,q.extent_cent,q.phase)):null});
  }return rows;
}
function realGrid(args){
  const rows=[];
  for(let i=0;i<args.length;i+=2){
    const {x,sr}=readWav(args[i]),a=analyzePCM(x,sr),p=paths(a,x,sr),ref=parseReference(fs.readFileSync(args[i+1],'utf8'));
    for(const e of a.periodicMotion)rows.push({rate:e.rate_hz,extent:e.depth_cent,detected:true,detected_candidate:evaluate(p,e,measureCycles(ref,e))});
  }return rows;
}
function report(rows){
  const groups={all:rows,slow:rows.filter(r=>r.rate<7.5),fast:rows.filter(r=>r.rate>=7.5)};
  return Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{conditions:v.length,detected:v.filter(r=>r.detected).length,
    fixed:summarize(v.map(r=>r.fixed)),detected_candidate:summarize(v.map(r=>r.detected_candidate)),sampled:summarize(v.map(r=>r.sampled))}]));
}
if(require.main===module){
  const args=process.argv.slice(2);let rows;
  if(args[0]==='--known')rows=knownGrid(args[1]==='--independent'||args[1]==='--boundary',args[1]==='--boundary',args[1]==='--holdout');
  else if(args[0]==='--dynamic')rows=dynamicGrid();
  else if(args[0]==='--negative'){console.log(JSON.stringify({measurement:'periodic-width-negative-v1',rows:negativeGrid()},null,2));process.exit(0)}
  else if(args[0]==='--paired'&&args.length===3)rows=pairedGrid(args[1],Number(args[2]));
  else if(args[0]==='--warped'&&args.length===2)rows=warpedGrid(args[1]);
  else if(args.length&&args.length%2===0)rows=realGrid(args);
  else throw Error('Usage: --known [--independent] | --paired dir 1|8 | --warped dir | local.wav ref.csv [...]');
  console.log(JSON.stringify({measurement:'periodic-width-alternatives-v1',description:'Measurement comparison only; no clinical, technique or quality judgment',groups:report(rows),rows},null,2));
}
module.exports={exactCycles,denseCycles,candidate,paths,evaluate,summarize,report,LABELS,BASIS};
