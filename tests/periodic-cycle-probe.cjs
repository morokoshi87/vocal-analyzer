'use strict';
// Measurement-only diagnostic: per-cycle pitch excursions inside an already
// selected periodic candidate. It is not a vibrato/trill classifier or grade.
// Light quadratic smoothing + hysteretic reversal, no fill across bad frames.
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const begin=html.indexOf('// BEGIN PERIODIC CYCLE\n'),end=html.indexOf('// END PERIODIC CYCLE');
if(begin<0||end<=begin)throw Error('Missing cycle measurement implementation');
const measureCycles=new Function(html.slice(begin,end)+';return measurePeriodicCycles')();
function describe(x){
  if(!x.length)return {cv_pct:null};
  const mean=x.reduce((s,v)=>s+v,0)/x.length;
  return {cv_pct:x.length>1&&mean>0?100*Math.sqrt(x.reduce((s,v)=>s+(v-mean)**2,0)/(x.length-1))/mean:null};
}
// Same fixed app candidate event/ranges on both estimators, mutual nearest
// midpoint matching, one-to-one. Not an independent event segmentation truth.
function matchCycles(a,b,tolerance){
  function best(x,list){let index=-1,d=tolerance+1e-9;for(let i=0;i<list.length;i++){const v=Math.abs(x.mid_s-list[i].mid_s);if(v<d-1e-10){d=v;index=i}}return index}
  const pairs=[];for(let i=0;i<a.length;i++){const j=best(a[i],b);if(j>=0&&best(b[j],a)===i)pairs.push([a[i],b[j]])}
  return pairs;
}
function compareCycles(app,reference){
  if(!Array.isArray(app.frames)||!Array.isArray(app.periodicMotion)||!Array.isArray(reference))throw Error('Expected analyzed frames and periodic candidates');
  const totals={events:app.periodicMotion.length,app_events_with_cycles:0,ref_events_with_cycles:0,both_events_with_cycles:0,app_cycles:0,ref_cycles:0,matched:0,rate_abs_sum:0,extent_abs_sum:0,center_time_abs_sum:0,max_extent_error:0,
    app_slow_deep_events:0,app_slow_deep_cycles:0,matched_slow_deep_cycles:0,slow_deep_rate_abs_sum:0,slow_deep_extent_abs_sum:0,
    app_events_ge3:0,app_events_ge5:0,ref_events_ge3:0,both_events_ge3:0,matched_events_ge3:0,app_recovered_cycles:0,app_octave_overlap_cycles:0,
    matched_cv_rate_abs_sum:0,matched_cv_extent_abs_sum:0,rate_errors_over_half_hz:0,extent_errors_over_50_cent:0};
  for(const e of app.periodicMotion){
    const a=measureCycles(app.frames,e).crest_to_crest,b=measureCycles(reference,e).crest_to_crest;
    const pairs=matchCycles(a.cycles,b.cycles,Math.min(.05,.3/e.rate_hz));
    totals.app_events_with_cycles+=a.count>0;totals.ref_events_with_cycles+=b.count>0;totals.both_events_with_cycles+=a.count>0&&b.count>0;
    totals.app_cycles+=a.count;totals.ref_cycles+=b.count;totals.matched+=pairs.length;
    totals.app_events_ge3+=a.count>=3;totals.app_events_ge5+=a.count>=5;totals.ref_events_ge3+=b.count>=3;totals.both_events_ge3+=a.count>=3&&b.count>=3;
    totals.app_recovered_cycles+=a.cycles.filter(c=>c.recovered_frame_count>0).length;
    totals.app_octave_overlap_cycles+=a.cycles.filter(c=>app.octaveAlternatives?.events?.some(q=>q.direction==='lower'&&q.start_s<c.end_s&&q.end_s>c.start_s)).length;
    if(pairs.length>=3){totals.matched_events_ge3++;
      const cv=(i,k)=>describe(pairs.map(p=>p[i][k])).cv_pct;
      totals.matched_cv_rate_abs_sum+=Math.abs(cv(0,'rate_hz')-cv(1,'rate_hz'));
      totals.matched_cv_extent_abs_sum+=Math.abs(cv(0,'extent_cent')-cv(1,'extent_cent'));
    }
    const slow=e.rate_hz<4.5&&e.depth_cent>=100;
    if(slow){totals.app_slow_deep_events++;totals.app_slow_deep_cycles+=a.count;totals.matched_slow_deep_cycles+=pairs.length}
    for(const [x,y] of pairs){
      const rate=Math.abs(x.rate_hz-y.rate_hz),extent=Math.abs(x.extent_cent-y.extent_cent);
      totals.rate_abs_sum+=rate;totals.extent_abs_sum+=extent;totals.rate_errors_over_half_hz+=rate>.5;totals.extent_errors_over_50_cent+=extent>50;totals.center_time_abs_sum+=Math.abs(x.mid_s-y.mid_s);totals.max_extent_error=Math.max(totals.max_extent_error,extent);
      if(slow){totals.slow_deep_rate_abs_sum+=rate;totals.slow_deep_extent_abs_sum+=extent}
    }
  }return totals;
}
function combine(reports){
  const total={};for(const r of reports)for(const [k,v] of Object.entries(r))total[k]=k==='max_extent_error'?Math.max(total[k]||0,v):(total[k]||0)+v;
  const div=(v,n)=>n?v/n:null;
  return {...total,rate_mae_hz:div(total.rate_abs_sum,total.matched),extent_mae_cent:div(total.extent_abs_sum,total.matched),
    center_time_mae_ms:div(1000*total.center_time_abs_sum,total.matched),matched_cv_rate_mae_pctpoint:div(total.matched_cv_rate_abs_sum,total.matched_events_ge3),matched_cv_extent_mae_pctpoint:div(total.matched_cv_extent_abs_sum,total.matched_events_ge3),slow_deep_rate_mae_hz:div(total.slow_deep_rate_abs_sum,total.matched_slow_deep_cycles),slow_deep_extent_mae_cent:div(total.slow_deep_extent_abs_sum,total.matched_slow_deep_cycles)};
}
if(require.main===module){
  const fs=require('node:fs'),{load}=require('./pitch-center-probe.cjs'),args=process.argv.slice(2);
  if(!args.length||args.length%2)throw Error('Usage: node tests/periodic-cycle-probe.cjs app.json reference.csv [app.json reference.csv ...]');
  const files=[];for(let i=0;i<args.length;i+=2){const x=JSON.parse(fs.readFileSync(args[i],'utf8'));files.push(compareCycles(x.offlineAnalysis||x,load(args[i+1])))}
  console.log(JSON.stringify({measurement:'local-extrema-cycle-v1',reference_kind:'estimator; same fixed candidate window and guide rate/extent',recordings:files.length,totals:combine(files),files},null,2));
}
module.exports={measureCycles,matchCycles,compareCycles,combine};
