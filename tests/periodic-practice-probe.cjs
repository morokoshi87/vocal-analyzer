'use strict';
// User-defined ranges, not a framework for classifying performance quality.
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const {measurePeriodicPractice,validatePeriodicTarget,periodicTargetsEqual,classifyPeriodicWidth,PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ}=new Function(
 html.slice(html.indexOf('// BEGIN PERIODIC PRACTICE\n'),html.indexOf('// END PERIODIC PRACTICE'))+
 ';return {measurePeriodicPractice,validatePeriodicTarget,periodicTargetsEqual,classifyPeriodicWidth,PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ}')();
const {measureCycles,matchCycles}=require('./periodic-cycle-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{parseReference}=require('./pitch-compare.cjs');
const TARGETS=[
 {name:'slow_broad',rate_hz:{min:3,max:4.5},extent_cent:{min:150,max:300}},
 {name:'mid',rate_hz:{min:5,max:6},extent_cent:{min:75,max:175}},
 {name:'fast_shallow',rate_hz:{min:7.5,max:10.5},extent_cent:{min:25,max:100}}
]; // Deliberately chosen numerical stress cases, NOT recommended limits.
function label(x,r){return x<r.min-1e-8?'below':x>r.max+1e-8?'above':'within'}
function report(app,ref){
  const out=Object.fromEntries(TARGETS.map(t=>[t.name,Object.fromEntries(['crest_to_crest','trough_to_trough'].map(b=>[b,{
    events:0,both_nonempty_events:0,app_cycles:0,ref_cycles:0,matched:0,width_matched:0,app_width_deferred:0,ref_width_deferred:0,app_width_boundary_deferred:0,ref_width_boundary_deferred:0,width_eligibility_disagree:0,rate_label_agree:0,width_label_agree:0,both_in_band_agree:0,
    ratelabel_disagree:0,widthlabel_disagree:0,app_in_rate:0,ref_in_rate:0,app_in_width:0,ref_in_width:0,app_in_both:0,ref_in_both:0,
    paired_app_both:0,paired_ref_both:0,joint_abs_count_delta_sum:0
  }]))]));
  for(const [i,e] of app.periodicMotion.entries()){
    const a={event_index:i,...measureCycles(app.frames,e)},b={event_index:i,...measureCycles(ref,e)};
    for(const target of TARGETS){
      const ra=measurePeriodicPractice(a,target,null,app.octaveAlternatives),rb=measurePeriodicPractice(b,target,null,null);
      for(const basis of ['crest_to_crest','trough_to_trough']){
        const x=ra[basis],y=rb[basis],r=out[target.name][basis],pairs=matchCycles(a[basis].cycles,b[basis].cycles,Math.min(.05,.3/e.rate_hz));
        r.events++;r.both_nonempty_events+=x.observed_complete_cycles>0&&y.observed_complete_cycles>0;
        r.app_cycles+=x.observed_complete_cycles;r.ref_cycles+=y.observed_complete_cycles;r.matched+=pairs.length;
        r.app_width_deferred+=x.width_deferred_fast_cycles;r.ref_width_deferred+=y.width_deferred_fast_cycles;r.app_width_boundary_deferred+=x.width_deferred_boundary_cycles;r.ref_width_boundary_deferred+=y.width_deferred_boundary_cycles;
        r.app_in_rate+=x.rate_hz.within;r.ref_in_rate+=y.rate_hz.within;r.app_in_width+=x.extent_cent.within;r.ref_in_width+=y.extent_cent.within;
        r.app_in_both+=x.joint.both_within;r.ref_in_both+=y.joint.both_within;r.joint_abs_count_delta_sum+=Math.abs(x.joint.both_within-y.joint.both_within);
        for(const [p,q] of pairs){
          const ar=label(p.rate_hz,target.rate_hz),br=label(q.rate_hz,target.rate_hz),aw=classifyPeriodicWidth(p.extent_cent,target.extent_cent),bw=classifyPeriodicWidth(q.extent_cent,target.extent_cent);
          r.rate_label_agree+=ar===br;r.ratelabel_disagree+=ar!==br;
          const lim=PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ,ae=e.rate_hz<lim&&p.rate_hz<lim&&aw!=='uncertain',be=e.rate_hz<lim&&q.rate_hz<lim&&bw!=='uncertain';
          r.width_eligibility_disagree+=ae!==be;
          if(!ae||!be)continue;
          r.width_matched++;r.width_label_agree+=aw===bw;r.widthlabel_disagree+=aw!==bw;
          const allA=ar==='within'&&aw==='within',allB=br==='within'&&bw==='within';
          r.both_in_band_agree+=allA===allB;r.paired_app_both+=allA;r.paired_ref_both+=allB;
        }
      }
    }
  }return out;
}
function combine(rows){
  const result={};
  for(const t of TARGETS){result[t.name]={};for(const basis of ['crest_to_crest','trough_to_trough']){
    const q={};for(const row of rows)for(const [k,v] of Object.entries(row[t.name][basis]))q[k]=(q[k]||0)+v;
    result[t.name][basis]={...q,rate_agreement_pct:q.matched?100*q.rate_label_agree/q.matched:null,
      width_agreement_pct:q.width_matched?100*q.width_label_agree/q.width_matched:null,joint_agreement_pct:q.width_matched?100*q.both_in_band_agree/q.width_matched:null};
  }}return result;
}
// Independent numeric stress grid: no music or user data. Known single FM
// target range is a measurement reference, never a training recommendation.
function knownGrid(){
 const {synthFM,synthSourceFilter}=require('./f0-dynamic-response-probe.cjs'),rows=[];
 for(const base of [110,220,440,880])for(const rate of [3.5,5.5,8,10])for(const extent of [50,150,300])for(const shape of ['harmonic','source']){
   const spec={base,rate,extent,phaseOffset:.91,seed:127,duration:4,sr:12000};
   const s=shape==='source'?synthSourceFilter({...spec,vowel:'i'}):synthFM({...spec,style:'dynamic'});
   const a=analyzePCM(s.x,s.sr),e=a.periodicMotion.filter(q=>q.start_s<=2&&q.end_s>=2).sort((p,q)=>(q.end_s-q.start_s)-(p.end_s-p.start_s))[0];
   const fixed={start_s:.4,end_s:3.6,rate_hz:rate,depth_cent:extent};
   const item={base,rate,extent,shape,has_candidate:!!e};
   for(const [type,event] of [['fixed',fixed],['detected',e]]){
     if(!event){item[type]=null;continue}
     const d=measureCycles(a.frames,event),out={};
     const ranges={
       broad:{rate_hz:{min:rate-.3,max:rate+.3},extent_cent:{min:extent*.8,max:extent*1.2}},
       tight:{rate_hz:{min:rate-.1,max:rate+.1},extent_cent:{min:extent*.95,max:extent*1.05}},
       below_actual:{rate_hz:{min:rate-.3,max:rate+.3},extent_cent:{min:extent*.85,max:extent*.95}}
     };
     for(const [k,target] of Object.entries(ranges)){
       const v=measurePeriodicPractice(d,target,null,a.octaveAlternatives);out[k]=Object.fromEntries(['crest_to_crest','trough_to_trough'].map(b=>{
         const z=v[b],raw=d[b].cycles,rateIn=c=>label(c.rate_hz,target.rate_hz)==='within',widthIn=c=>label(c.extent_cent,target.extent_cent)==='within';
         return [b,{n:z.observed_complete_cycles,raw_in_both:raw.filter(c=>rateIn(c)&&widthIn(c)).length,
           raw_width_in:raw.filter(widthIn).length,rate_in:z.rate_hz.within,width_comparison_cycles:z.width_comparison_cycles,
           width_deferred_fast_cycles:z.width_deferred_fast_cycles,width_deferred_boundary_cycles:z.width_deferred_boundary_cycles,compared_in_both:z.joint.both_within,compared_width_in:z.extent_cent.within}];
       }));
     }item[type]=out;
   }rows.push(item);
 }
 return {measurement:'periodic-practice-known-grid-v1',description:'Known imposed FM on synthesized waveforms; ranges only for measurement tests, not skill standards',rows};
}
// Same-time transformation of microphone and independent EGG (the paired
// generator documents its selection and license). The EGG-period estimate
// itself has finite temporal resolution; this is not natural singing truth.
function pairedGrid(dir,{gain=1,sensitivity=.005}={}){
 if(!Number.isFinite(gain)||gain<=0||gain>16||![.0025,.005,.008].includes(sensitivity))throw Error('Invalid gain/sensitivity');
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),rows=[];
 for(const item of manifest.conditions.filter(q=>q.rate>=8)){
   const {x:raw,sr}=readWav(path.join(dir,item.id+'-mic.wav')),x=gain===1?raw:Float32Array.from(raw,v=>v*gain);
   if(x.some(v=>Math.abs(v)>1))throw Error('Would clip');
   const a=analyzePCM(x,sr,sensitivity),ref=parseReference(fs.readFileSync(path.join(dir,item.id+'-direct.csv'),'utf8'));
   const e=a.periodicMotion.filter(q=>q.start_s<=.8&&q.end_s>=.8).sort((p,q)=>(q.end_s-q.start_s)-(p.end_s-p.start_s))[0];
   const target={rate_hz:{min:item.rate-.3,max:item.rate+.3},extent_cent:{min:item.extent*.8,max:item.extent*1.2}};
   const fixed={start_s:.2,end_s:1.4,rate_hz:item.rate,depth_cent:item.extent};
   const row={id:item.id,region:item.region.lo,rate:item.rate,extent:item.extent,detected:!!e};
   for(const [tag,event] of [['fixed',fixed],['detected_candidate',e]]){
     if(!event){row[tag]=null;continue}
     const ac=measureCycles(a.frames,event),ec=measureCycles(ref,event),ap=measurePeriodicPractice(ac,target,null,a.octaveAlternatives);
     row[tag]={};
     for(const b of ['crest_to_crest','trough_to_trough']){
       const p=ac[b],q=ec[b],m=matchCycles(p.cycles,q.cycles,Math.min(.05,.3/item.rate));
       const rateAgree=m.filter(([x,y])=>label(x.rate_hz,target.rate_hz)===label(y.rate_hz,target.rate_hz)).length;
       row[tag][b]={app_cycles:p.count,ref_cycles:q.count,matched:m.length,rate_label_agree:rateAgree,
          rate_abs_sum_hz:m.reduce((s,[x,y])=>s+Math.abs(x.rate_hz-y.rate_hz),0),width_abs_sum_cent:m.reduce((s,[x,y])=>s+Math.abs(x.extent_cent-y.extent_cent),0),
          app_rate_in:ap[b].rate_hz.within,width_deferred:ap[b].width_deferred_fast_cycles};
     }
   }rows.push(row)
 }
 return {measurement:'periodic-practice-paired-egg-v1',gain,sensitivity,conditions:rows.length,rows};
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args[0]==='--known-grid'&&args.length===1){console.log(JSON.stringify(knownGrid(),null,2));process.exit(0)}
 if(args[0]==='--paired-egg'&&args.length>=2&&(args.length-2)%2===0){
   const opts={};for(let i=2;i<args.length;i+=2){if(!['--gain','--sensitivity'].includes(args[i]))throw Error('Invalid option');opts[args[i].slice(2)]=Number(args[i+1])}
   console.log(JSON.stringify(pairedGrid(args[1],opts),null,2));process.exit(0)
 }
 if(!args.length||args.length%2)throw Error('Usage: node tests/periodic-practice-probe.cjs local.wav reference.csv [...]');
 const reports=[];let seconds=0;
 for(let i=0;i<args.length;i+=2){const {x,sr}=readWav(args[i]),a=analyzePCM(x,sr),ref=parseReference(fs.readFileSync(args[i+1],'utf8'));seconds+=x.length/sr;reports.push(report(a,ref))}
 console.log(JSON.stringify({measurement:'periodic-practice-range-v2',kind:'estimator agreement at same candidate window, not natural quality truth',targets:TARGETS,recordings:reports.length,seconds,totals:combine(reports),reports},null,2));
}
module.exports={measurePeriodicPractice,validatePeriodicTarget,periodicTargetsEqual,classifyPeriodicWidth,PERIODIC_WIDTH_MAX_RATE_EXCLUSIVE_HZ,TARGETS,report,combine,knownGrid,pairedGrid};
