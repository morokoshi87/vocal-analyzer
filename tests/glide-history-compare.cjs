'use strict';
// Local, aggregate-only verification of history serialization and equal trial
// weighting for a filtered/warped authorized paired acoustic+EGG exercise.
// Physical contact-period observations are not singing-skill annotations.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{analyzePCM}=require('./reanalyze.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{parseReference}=require('./pitch-compare.cjs'),{measureGlidePracticeRange:measure}=require('./glide-observation-core.cjs'),{meta}=require('./glide-practice-range-probe.cjs');
const {newGlideHistoryEntry:make,validateGlideHistory:validate,mergeGlideHistory:merge,glideHistoryGroups:groups,glideRepeatSummary:summary,GLIDE_HISTORY_SCHEMA:schema}=require('./glide-history-probe.cjs');
function compare(folder,gain=8){
 const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8')),app=[],ref=[],byTask=new Map(),date=new Date('2026-01-01T00:00:00Z');
 for(const c of manifest.conditions){
  if(!['interior_up','interior_down'].includes(c.kind))continue;
  if(!/^\d+-\d+-interior_(up|down)-\d+-\d+(\.\d+)?$/.test(c.id))throw Error('Invalid diagnostic file name');
  const {x,sr}=readWav(path.join(folder,c.id+'-mic.wav')),a=analyzePCM(Float32Array.from(x,v=>v*gain),sr),r=parseReference(fs.readFileSync(path.join(folder,c.id+'-masked.csv'),'utf8'));
  const w={start_s:c.start_s-.18,end_s:c.end_s+.18},sign=c.kind==='interior_up'?1:-1,width=sign*c.extent,time=1000*(Math.acos(-.8)-Math.acos(.8))/Math.PI*(c.end_s-c.start_s);
  // Round the known target time, not the measured value, so independent
  // source regions with the same imposed task have exactly the same group.
  const ms=Math.round(time*1000)/1000,t={change_cent:{min:width-30,max:width+30},duration_ms:{min:Math.max(30,ms-30),max:ms+30},edge_hold_s:.1,edge_tolerance_cent:25};
  const task=[c.kind,c.extent,c.end_s-c.start_s].join('-'),label='artificial paired task '+c.kind+'-'+c.extent+'-'+ms,plan={measurement:'declared-glide-practice-plan-v1',declared_before_recording:true,target:t};
  const rr={...meta,algorithm:'egg-only-period-reference',sensitivity:.005,duration:c.duration_s,frames:r,glidePracticePlan:plan};
  a.glidePracticePlan=plan;
  for(const [analysis,arr] of [[a,app],[rr,ref]]){
   const result=measure(analysis.frames,w,t,analysis);analysis.glideObservation={kind:'selected_window',window:w,practice_range:result};
   arr.push(make(analysis,c.id,label,date));
  }
 }
 for(const arr of [app,ref]){assert.deepEqual(validate(JSON.parse(JSON.stringify({schema,entries:arr}))),arr);assert.equal(merge(arr,{schema,entries:arr}).skipped,arr.length)}
 const ga=[...groups(app).values()],gr=[...groups(ref).values()],matching=new Map(gr.map(g=>[g[0].condition_key,g]));
 const v={recordings:app.length,groups:ga.length,app_measured:0,ref_measured:0,app_width_comparable:0,ref_width_comparable:0,app_time_comparable:0,ref_time_comparable:0,
   paired_measured:0,paired_width_status_agrees:0,paired_time_status_agrees:0,paired_width_comparable:0,paired_time_comparable:0,group_median_common:0,group_width_median_abs_diff:0,group_time_median_abs_diff:0,group_width_rate_common:0,group_time_rate_common:0};
 for(const g of ga){const h=matching.get(g[0].condition_key);if(!h)throw Error('Unmatched group');
  const a=summary(g),b=summary(h);v.app_measured+=a.measured_count;v.ref_measured+=b.measured_count;
  for(const [axis,k] of [['width','change_goal'],['time','time_goal']]){v['app_'+axis+'_comparable']+=a[k].comparable;v['ref_'+axis+'_comparable']+=b[k].comparable;
   v['group_'+axis+'_rate_common']+=Number(a[k].within_pct!==null&&b[k].within_pct!==null)}
  if(a.change.median!==null&&b.change.median!==null){v.group_median_common++;v.group_width_median_abs_diff+=Math.abs(a.change.median-b.change.median);v.group_time_median_abs_diff+=Math.abs(a.time.median-b.time.median)}
 }
 for(let i=0;i<app.length;i++){const a=app[i],b=ref[i];if(a.status==='measured'&&b.status==='measured'){v.paired_measured++;v.paired_width_status_agrees+=Number(a.change_comparison.status===b.change_comparison.status);v.paired_time_status_agrees+=Number(a.time_comparison.status===b.time_comparison.status);v.paired_width_comparable+=Number(a.change_comparison.status!=='boundary_deferred'&&b.change_comparison.status!=='boundary_deferred');v.paired_time_comparable+=Number(a.time_comparison.status!=='boundary_deferred'&&b.time_comparison.status!=='boundary_deferred')}}
 v.group_width_median_abs_diff=v.group_median_common?v.group_width_median_abs_diff/v.group_median_common:null;v.group_time_median_abs_diff=v.group_median_common?v.group_time_median_abs_diff/v.group_median_common:null;
 return v;
}
if(require.main===module){if(process.argv.length<3)throw Error('Expected private paired exercise folder');console.log(JSON.stringify(compare(process.argv[2],Number(process.argv[3]||8)),null,2))}
module.exports={compare};
