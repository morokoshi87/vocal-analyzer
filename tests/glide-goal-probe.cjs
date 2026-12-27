'use strict';
// Local isolated exercises only. Goals are deliberately defined by the
// experiment, not professional quality ratings. Independent true phase
// trajectory or selective synchronized EGG is the comparison reference.
const fs=require('node:fs'),path=require('node:path');
const {measureGlideGoals:goals,glideContexts}=require('./glide-observation-core.cjs');
const {spec,analytic,template,synth,contextFixed}=require('./glide-observation-probe.cjs');
const {analyzePCM,analyzeFile}=require('./reanalyze.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{parseReference}=require('./pitch-compare.cjs');
const C=(a,b)=>1200*Math.log2(a/b),F=(a,c)=>a*2**(c/1200),nearest=f=>F(440,Math.round(C(f,440)/100)*100);
const mean=a=>a.length?a.reduce((a,b)=>a+b,0)/a.length:null,med=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?(b[(b.length-1)>>1]+b[b.length>>1])/2:null};
const statusCounts=a=>a.reduce((n,s)=>(n[s]=(n[s]||0)+1,n),{});
function task(s,offset=0,tol=25,hold=.1){
 const from=s.kind==='leading'?null:F(s.base,offset),to=s.kind==='trailing'?null:F(s.base,s.sign*s.extent+offset);
 return {from_hz:from,to_hz:to,tolerance_cent:tol,min_hold_s:hold,hop_s:.01};
}
function goalWindow(s){
 const r=contextFixed(s,'observed_endpoints');
 // The single-target leading/trailing exercises need support at only the
 // steady end, not a fictitious steady starting/ending pitch.
 if(s.kind!=='leading')r.start_s=s.start-.16;
 if(s.kind!=='trailing')r.end_s=s.end+.16;
 return r;
}
function evaluated(s,frames,offline){
 const w=goalWindow(s),correct=task(s),wrong=task(s,100);
 if(offline?.sampleRate){correct.hop_s=wrong.hop_s=offline.hopSamples/offline.sampleRate}
 const a=goals(frames,w,correct,offline),b=goals(frames,w,wrong,offline);
 const targets=[a.from,a.to].filter(Boolean),wrongTargets=[b.from,b.to].filter(Boolean);
 return {kind:s.kind,width:s.extent,d:s.d,shape:s.shape,targets,wrongTargets,
  target_timing:a.target_timing,target_timing_status:a.target_timing_status,
  duration_truth:s.truth.crossing_90_s-s.truth.crossing_10_s};
}
function grid(dir=null,holdout=false){
 const rows=[],carriers=dir?(holdout?['E_normal_180Hz.wav','O_breathy_260Hz.wav','AE_creaky_340Hz.wav']:['A_normal_120Hz.wav','I_breathy_220Hz.wav','U_creaky_320Hz.wav','A_whispery_160Hz.wav']).map(n=>template(path.join(dir,n))):
  (holdout?[115,345]:[140,220,500]).map(base=>({base}));
 for(const car of carriers)for(const extent of holdout?[75,155,390]:[60,180,450])for(const d of holdout?[.065,.18,.37]:[.08,.20,.45])
 for(const shape of holdout?['early','late']:['linear','cosine'])for(const kind of ['leading','trailing','interior_up','interior_down']){
  const s=spec(kind,car.base,extent,d,shape);
  if(dir){const {x,sr}=synth(s,car,holdout?.008:0,317),a=analyzePCM(x,sr);rows.push(evaluated(s,a.frames,a))}
  else rows.push(evaluated(s,analytic(s)));
 }
 return rows;
}
function summary(rows){
 const target=rows.flatMap(r=>r.targets),wrong=rows.flatMap(r=>r.wrongTargets),measured=rows.filter(r=>r.target_timing_status==='measured');
 return {conditions:rows.length,correct_endpoints:statusCounts(target.map(t=>t.status)),wrong_endpoints:statusCounts(wrong.map(t=>t.status)),
  supported_correct_mae_cent:mean(target.filter(x=>x.signed_median_cent!==null).map(x=>Math.abs(x.signed_median_cent))),
  supported_wrong_mae_cent:mean(wrong.filter(x=>x.signed_median_cent!==null).map(x=>Math.abs(x.signed_median_cent+100))),
  timing:statusCounts(rows.map(r=>r.target_timing_status)),measured:measured.length,
  duration_mae_ms:mean(measured.map(r=>1000*Math.abs(r.duration_truth-r.target_timing.duration_10_90_s)))};
}
function paired(dir,gain=1){
 const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),rows=[];
 for(const q of m.conditions){
  // Only independent EGG observations determine the two target notes; no
  // acoustic estimate is used to choose them. Pick nearest tempered pitch to
  // reference median at the pre/post plateau and compare deliberately wrong
  // notes one semitone up. No inference when EGG has no endpoint support.
  const ref=parseReference(fs.readFileSync(path.join(dir,q.id+'-direct.csv'),'utf8'));
  const {x,sr}=readWav(path.join(dir,q.id+'-mic.wav')),a=analyzePCM(Float32Array.from(x,v=>v*gain),sr);
  const w={kind:'selected_window',anchor_kind:'observed_endpoints',start_s:q.kind==='leading'?.04:q.start_s-.16,end_s:q.kind==='trailing'?1.56:q.end_s+.16};
  const rMedian=(a,b)=>med(ref.filter(p=>p.t>=a-1e-8&&p.t<=b+1e-8&&p.f>0).map(p=>p.f));
  const from=q.kind==='leading'?null:rMedian(w.start_s,w.start_s+.1),to=q.kind==='trailing'?null:rMedian(w.end_s-.1,w.end_s);
  if(q.kind!=='leading'&&from===null||q.kind!=='trailing'&&to===null)continue;
  for(const offset of [0,100]){
   const task={from_hz:from===null?null:F(nearest(from),offset),to_hz:to===null?null:F(nearest(to),offset),min_hold_s:.1,tolerance_cent:50,hop_s:.01};
   const reference=goals(ref,w,task),app=goals(a.frames,w,{...task,hop_s:a.hopSamples/a.sampleRate},a);
   rows.push({id:q.id,kind:q.kind,offset,app,reference});
  }
 }
 return {measurement:'glide-goal-paired-egg-diagnostic-v1',gain,summary:comparison(rows)};
}
function comparison(rows){
 const out={};
 for(const offset of [0,100]){
  const a=rows.filter(r=>r.offset===offset),p=a.flatMap(r=>['from','to'].filter(k=>r.app[k]&&r.reference[k]).map(k=>[r.app[k],r.reference[k]]));
  const both=p.filter(([a,b])=>a.signed_median_cent!==null&&b.signed_median_cent!==null);
  const t=a.filter(r=>r.app.target_timing_status==='measured'&&r.reference.target_timing_status==='measured');
  out[offset]={conditions:a.length,endpoints:p.length,app_status:statusCounts(p.map(x=>x[0].status)),reference_status:statusCounts(p.map(x=>x[1].status)),
   common_endpoint_count:both.length,common_status_agreement:both.filter(([a,b])=>a.status===b.status).length,
   confusion:statusCounts(both.map(([a,b])=>b.status+' -> '+a.status)),
   endpoint_median_mae_cent:mean(both.map(([a,b])=>Math.abs(a.signed_median_cent-b.signed_median_cent))),
   timing_app:statusCounts(a.map(r=>r.app.target_timing_status)),timing_ref:statusCounts(a.map(r=>r.reference.target_timing_status)),
   timing_common:t.length,timing_mae_ms:mean(t.map(r=>1000*Math.abs(r.app.target_timing.duration_10_90_s-r.reference.target_timing.duration_10_90_s)))};
 }
 return out;
}
function natural(args){
 if(!args.length||args.length%2)throw Error('Expected local WAV and reference CSV pairs');
 let duration=0,contexts=0,selected=0;const rows=[];
 for(let j=0;j<args.length;j+=2){
  const a=analyzeFile(args[j]),ref=parseReference(fs.readFileSync(args[j+1],'utf8'));duration+=a.duration;
  const options=glideContexts(a);contexts+=options.length;
  for(const w of options){
   const rMedian=(lo,hi)=>med(ref.filter(p=>p.t>=lo-1e-8&&p.t<=hi+1e-8&&p.f>0).map(p=>p.f));
   const from=w.kind==='leading_reference'?null:rMedian(w.start_s,Math.min(w.end_s,w.start_s+.1));
   const to=w.kind==='trailing_reference'?null:rMedian(Math.max(w.start_s,w.end_s-.1),w.end_s);
   if(w.kind!=='leading_reference'&&from===null||w.kind!=='trailing_reference'&&to===null)continue;
   const targets=[from,to].filter(x=>x!==null).map(nearest);
   if(targets.some(x=>x<40||x>2000))continue;
   selected++;
   for(const offset of [0,100]){
    const task={from_hz:from===null?null:F(nearest(from),offset),to_hz:to===null?null:F(nearest(to),offset),min_hold_s:.1,tolerance_cent:50,hop_s:.01};
    rows.push({offset,reference:goals(ref,w,task),app:goals(a.frames,w,{...task,hop_s:a.hopSamples/a.sampleRate},a)});
   }
  }
 }
 return {measurement:'glide-goal-natural-candidate-diagnostic-v1',files:args.length/2,duration_s:duration,contexts,selected,summary:comparison(rows)};
}
if(require.main===module){
 const a=process.argv.slice(2);
 if(a[0]==='--paired-egg')console.log(JSON.stringify(paired(a[1],Number(a[2]||1)),null,2));
 else if(a[0]==='--natural')console.log(JSON.stringify(natural(a.slice(1)),null,2));
 else if(a[0]==='--analytic'||a[0]==='--carrier')console.log(JSON.stringify(summary(grid(a[0]==='--carrier'?a[1]:null,a.includes('--holdout'))),null,2));
 else throw Error('Usage: --analytic [--holdout] | --carrier local-folder [--holdout] | --paired-egg local-folder 1|8 | --natural local.wav ref.csv [...]');
}
module.exports={task,goalWindow,evaluated,grid,summary,paired,natural};
