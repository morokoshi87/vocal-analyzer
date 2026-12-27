'use strict';
// Fixed independent known F0 contours, elementary synthetic signals, and
// optionally paired locally transformed real exercise with EGG-only reference.
const fs=require('node:fs'),path=require('node:path'),{measureGlidePracticeRange:measure,glideContexts}=require('./glide-observation-core.cjs'),{spec,analytic,synth}=require('./glide-observation-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{parseReference}=require('./pitch-compare.cjs');
const meta={sampleRate:12000,hopSamples:120,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]},periodicMotion:[]};
const goal=(s)=>{const value=s.sign*s.extent,time=1000*(s.truth.crossing_90_s-s.truth.crossing_10_s);return {change_cent:{min:value-20,max:value+20},duration_ms:{min:Math.max(30,time-25),max:time+25},edge_hold_s:.1,edge_tolerance_cent:25}};
const window=s=>({start_s:s.start-.18,end_s:s.end+.18});
function run(pcm=false){
 const rows=[];
 for(const base of pcm?[137,251,489]:[137,251,489])for(const extent of pcm?[55,250,600]:[55,120,250,600])for(const d of pcm?[.11,.29,.52]:[.08,.17,.35,.52])for(const shape of pcm?['cosine','early']:['linear','cosine','late'])for(const kind of ['interior_up','interior_down']){
  const s=spec(kind,base,extent,d,shape);let a;
  if(pcm){const p=synth(s,null,.001,0x7bc983);a=analyzePCM(p.x,p.sr)}else a={...meta,frames:analytic(s)};
  const w=window(s),g=goal(s),r=measure(a.frames,w,g,a),truth={width:s.sign*s.extent,time:1000*(s.truth.crossing_90_s-s.truth.crossing_10_s)};
  const wrong={...g,change_cent:{min:g.change_cent.min+100,max:g.change_cent.max+100},duration_ms:{min:g.duration_ms.min+100,max:g.duration_ms.max+100}};
  const bad=measure(a.frames,w,wrong,a);
  rows.push({kind,base,extent,d,shape,truth,r,bad});
 }
 return rows;
}
function aggregate(rows){
 let a={conditions:rows.length,measured:0,width_within:0,time_within:0,width_boundary:0,time_boundary:0,width_other:0,time_other:0,wrong_width_within:0,wrong_time_within:0,width_mae:0,time_mae:0,deferred:{}};
 for(const {r,bad,truth} of rows){
  if(r.status!=='measured'){a.deferred[r.status]=(a.deferred[r.status]||0)+1;continue}
  a.measured++;a.width_mae+=Math.abs(r.change_cent-truth.width);a.time_mae+=Math.abs(r.duration_ms-truth.time);
  for(const [axis,k] of [['width','change_comparison'],['time','time_comparison']]){
   const status=r[k].status;a[axis+(status==='within_observed_range'?'_within':status==='boundary_deferred'?'_boundary':'_other')]++;
   a['wrong_'+axis+'_within']+=Number(bad[k].status==='within_observed_range');
  }
 }
 a.width_mae=a.measured?a.width_mae/a.measured:null;a.time_mae=a.measured?a.time_mae/a.measured:null;return a;
}
function paired(folder,gain=8){
 const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8')),rows=[];
 for(const c of manifest.conditions){
  // Independent fixed exercise positions, not selected from app F0.
  if(!['interior_up','interior_down'].includes(c.kind))continue;
  const {x,sr}=readWav(path.join(folder,c.id+'-mic.wav')),a=analyzePCM(Float32Array.from(x,v=>v*gain),sr);
  const ref=parseReference(fs.readFileSync(path.join(folder,c.id+'-masked.csv'),'utf8'));
  const w={start_s:c.start_s-.18,end_s:c.end_s+.18},sign=c.kind==='interior_up'?1:-1,width=sign*c.extent,time=1000*(Math.acos(-.8)-Math.acos(.8))/Math.PI*(c.end_s-c.start_s);
  const target={change_cent:{min:width-30,max:width+30},duration_ms:{min:Math.max(30,time-30),max:time+30},edge_hold_s:.1,edge_tolerance_cent:25};
  const r=measure(a.frames,w,target,a),q=measure(ref,w,target,meta);
  rows.push({r,q});
 }
 const out={conditions:rows.length,app_measured:0,egg_measured:0,common:0,width_agrees:0,time_agrees:0,width_mae:0,time_mae:0,app_only:0,egg_only:0,neither:0};
 for(const {r,q} of rows){const a=r.status==='measured',b=q.status==='measured';out.app_measured+=Number(a);out.egg_measured+=Number(b);
  if(a&&b){out.common++;out.width_agrees+=Number(r.change_comparison.status===q.change_comparison.status);out.time_agrees+=Number(r.time_comparison.status===q.time_comparison.status);out.width_mae+=Math.abs(r.change_cent-q.change_cent);out.time_mae+=Math.abs(r.duration_ms-q.duration_ms)}
  else if(a)out.app_only++;else if(b)out.egg_only++;else out.neither++;
 }
 out.width_mae=out.common?out.width_mae/out.common:null;out.time_mae=out.common?out.time_mae/out.common:null;return out;
}
function real(args){
 if(!args.length||args.length%3)throw Error('Expected local exercise WAV and two reference CSV files');
 const out={recordings:0,duration_s:0,contexts:0,app_measured:0,ref40_measured:0,ref60_measured:0,app_ref40_common:0,app_ref60_common:0,app_deferred:{},ref40_deferred:{},ref60_deferred:{}};
 for(let i=0;i<args.length;i+=3){
  const {x,sr}=readWav(args[i]),a=analyzePCM(x,sr),r40=parseReference(fs.readFileSync(args[i+1],'utf8')),r60=parseReference(fs.readFileSync(args[i+2],'utf8'));
  out.recordings++;out.duration_s+=a.duration;
  for(const c of glideContexts(a).filter(x=>x.kind==='center_bridge')){
   const goal={change_cent:{min:-7200,max:7200},duration_ms:{min:30,max:30000},edge_hold_s:.1,edge_tolerance_cent:25};
   const z=measure(a.frames,c,goal,a),p=measure(r40,c,goal,meta),q=measure(r60,c,goal,meta);
   out.contexts++;
   for(const [k,r] of [['app',z],['ref40',p],['ref60',q]])if(r.status==='measured')out[k+'_measured']++;else out[k+'_deferred'][r.status]=(out[k+'_deferred'][r.status]||0)+1;
   out.app_ref40_common+=Number(z.status==='measured'&&p.status==='measured');out.app_ref60_common+=Number(z.status==='measured'&&q.status==='measured');
  }
 }
 return out;
}
if(require.main===module){const args=process.argv.slice(2);console.log(JSON.stringify(args[0]==='--paired'?paired(args[1],Number(args[2]||8)):args[0]==='--real'?real(args.slice(1)):{analytic:aggregate(run(false)),pcm:aggregate(run(true))},null,2))}
module.exports={meta,goal,window,run,aggregate,paired,real};
