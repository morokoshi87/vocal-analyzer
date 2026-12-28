'use strict';
// Exploratory diagnostics on the existing, fixed, synchronized MIC/EGG
// non-musical vowel time transforms. Not a new threshold, app change, or
// natural-glide and technique-quality ground truth. No per-case output.
const fs=require('node:fs'),path=require('node:path');
const repo=path.resolve(__dirname,'..'),req=p=>require(path.join(repo,'tests',p));
const {readWav}=req('f0-gap-probe.cjs'),{parseReference}=req('pitch-compare.cjs'),{analyzePCM}=req('reanalyze.cjs');
const {measureGlideObservation:observe,measureGlidePracticeRange:measure}=req('glide-observation-core.cjs');
const html=fs.readFileSync(path.join(repo,'index.html'),'utf8');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<=i)throw Error('App source boundary changed');return html.slice(i,j)};
const block=k=>between('// BEGIN '+k,'// END '+k);
const {select,snap}=new Function([between('function historyEstimator(','function newHistoryEntry('),block('GLIDE OBSERVATION'),block('CLIP GLIDE SNAPSHOT'),block('QUICK INTERVAL SUPPORT'),block('QUICK GLIDE SUPPORT'),'return {select:quickGlideSelection,snap:clipGlideSnapshot}'].join('\n'))();
const referenceMeta={algorithm:'egg-cycle-reference',sampleRate:12000,hopSamples:120,sensitivity:1,octaveAlternatives:{events:[]},higherHarmonicAlternatives:{events:[]},periodicMotion:[],duration:1.6};
const bases=[0,.1,.2,.3],fresh=()=>({cases:0,unselected:0,app_supported:0,egg_direct_supported:0,egg_masked_supported:0,egg_agreed:0,joint_supported:0,app_only:0,egg_only:0,app_status:{},egg_status:{},max_width_diff_cent:null,max_time_diff_ms:null,app_added:0,app_lost:0});
function item(a,w,hold){
 const c={kind:'selected_window',anchor_kind:'observed_endpoints',start_s:w.start_s,end_s:w.end_s};
 const observation=observe(a.frames,c,a.octaveAlternatives,a.periodicMotion);
 if(hold){
  // Wide numeric target is a diagnostic setting only; comparisons/goal status
  // never enter these results. Existing .1/.2/.3s + 25c boundary rules.
  const target={change_cent:null,duration_ms:{min:30,max:30000},edge_hold_s:hold,edge_tolerance_cent:25};
  const r=measure(a.frames,c,target,a);observation.practice_range=r;
 }
 const s=snap({...a,glideObservation:observation},{...w,duration_s:w.end_s-w.start_s});
 const valid=s?.status==='measured'&&!s.warning;
 return {valid,status:s?.status??'snapshot_unavailable',reason:s?.warning??'',width:s?.change_cent,time:s?.duration_ms};
}
function record(out,a,d,m,baseline){
 out.cases++;out.app_supported+=+a.valid;out.egg_direct_supported+=+d.valid;out.egg_masked_supported+=+m.valid;
 out.app_status[a.valid?'measured':a.status==='measured'?'warning':a.status]=(out.app_status[a.valid?'measured':a.status==='measured'?'warning':a.status]??0)+1;
 out.egg_status[m.valid?'measured':m.status==='measured'?'warning':m.status]=(out.egg_status[m.valid?'measured':m.status==='measured'?'warning':m.status]??0)+1;
 const agreed=d.valid&&m.valid&&Math.abs(d.width-m.width)<=10&&Math.abs(d.time-m.time)<=20;
 out.egg_agreed+=+agreed;out.joint_supported+=+(a.valid&&agreed);out.app_only+=+(a.valid&&!agreed);out.egg_only+=+(!a.valid&&agreed);
 out.app_added+=+(!baseline.valid&&a.valid);out.app_lost+=+(baseline.valid&&!a.valid);
 if(a.valid&&agreed){
  out.max_width_diff_cent=Math.max(out.max_width_diff_cent??0,Math.abs(a.width-d.width),Math.abs(a.width-m.width));
  out.max_time_diff_ms=Math.max(out.max_time_diff_ms??0,Math.abs(a.time-d.time),Math.abs(a.time-m.time));
 }
}
function run(folder){
 folder=fs.realpathSync(folder);if(folder===repo||folder.startsWith(repo+path.sep))throw Error('Use private path outside repository');
 const spec=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8'));
 if(spec.conditions.length!==48||spec.conditions.some(c=>!['interior_up','interior_down'].includes(c.kind)||![85,235,430].includes(c.extent)||![.18,.34].includes(c.duration_s===1.6?+(c.end_s-c.start_s).toFixed(2):0)))throw Error('Expected fixed holdout set');
 const out={}; 
 for(const gain of [1,8]){
  const rows=out[gain]={};
  for(const mode of ['quick_all','fixed_wide','fixed_injection'])rows[mode]=Object.fromEntries(bases.map(h=>[h,fresh()]));
  for(const q of spec.conditions){
   const {x,sr}=readWav(path.join(folder,q.id+'-mic.wav'));if(x.some(v=>Math.abs(v*gain)>1))throw Error('Would clip');
   const a=analyzePCM(Float32Array.from(x,v=>v*gain),sr);
   const d={...referenceMeta,frames:parseReference(fs.readFileSync(path.join(folder,q.id+'-direct.csv'),'utf8'))};
   const m={...referenceMeta,frames:parseReference(fs.readFileSync(path.join(folder,q.id+'-masked.csv'),'utf8'))};
   const windows={quick_all:select(a).range,fixed_wide:{start_s:.04,end_s:1.55},fixed_injection:{start_s:q.start_s-.18,end_s:q.end_s+.18}};
   for(const [mode,w] of Object.entries(windows)){
    if(!w){for(const o of Object.values(rows[mode])){o.cases++;o.unselected++}continue}
    const baseline=item(a,w,0);
    for(const hold of bases)record(rows[mode][hold],hold?item(a,w,hold):baseline,item(d,w,hold),item(m,w,hold),baseline);
   }
  }
 }
 return {scope:'48 fixed MIC/EGG time transformations, single original speaker; no natural glide or quality truth. Same app/EGG window, short fixed injection window uses known injection position, never user automatic selection. EGG direct/masked share source; masks may reject; 10cent/20ms agreement is diagnostic only.',out};
}
if(require.main===module)try{console.log(JSON.stringify(run(process.argv[2]),null,2))}catch(e){console.error(e.message);process.exitCode=1}
