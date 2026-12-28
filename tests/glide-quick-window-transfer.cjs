'use strict';
// Research only. Fixed lawful individual scale recordings, no song or audio
// output. Compare manual windows against actual simple selection on explicitly
// preselected crops and test anchor sensitivity without changing the app.
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {analyzePCM}=require('./reanalyze.cjs');
const {loadPraat}=require('./interval-review-reference.cjs');
const {selectWindows,independentCrossing,stationaryBlock,crossingTime,frozenSources}=require('./glide-independent-scale-windows.cjs');
const {referenceAgreement}=require('./glide-review-reference.cjs');
const {measureGlideObservation}=require('./glide-observation-core.cjs');
const {makeSnapshot,app}=require('./practice-feedback-material.cjs');
const EPS=1e-7;
function readPCM(file){
 const options={maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']};
 const data=JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-select_streams','a:0','-show_entries','stream=sample_rate','-of','json',file],options));
 const sr=Number(data.streams?.[0]?.sample_rate);
 if(!Number.isInteger(sr)||sr<8000||sr>192000)throw Error('Invalid source rate');
 const buf=execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',file,'-map','0:a:0','-af','pan=mono|c0=c0','-c:a','pcm_f32le','-f','f32le','pipe:1'],options);
 if(buf.length%4)throw Error('Truncated PCM');
 return {sr,pcm:Float32Array.from({length:buf.length/4},(_,i)=>buf.readFloatLE(i*4))};
}
function crop(pcm,sr,w,margin){
 // No gain, gap padding, timing or pitch changes. A margin can include nearby
 // unrelated F0; it is a fixed sensitivity contrast, not an optimized window.
 if(![0,.1].includes(margin))throw Error('Unexpected margin');
 const lo=Math.max(0,Math.round((w.start_s-margin)*sr)),hi=Math.min(pcm.length,Math.round((w.end_s+margin)*sr));
 if(hi<=lo)throw Error('Empty crop');
 const start=lo/sr,duration=(hi-lo)/sr;
 return {pcm:pcm.slice(lo,hi),target:{start_s:Math.max(0,w.start_s-start),end_s:Math.min(duration,w.end_s-start)}};
}
function stableAnchorApp(a,w,length){
 const frames=a.frames.map(p=>({t:p.t,hz:p.f}));
 const from=stationaryBlock(frames,w.start_s,w.start_s+length),to=stationaryBlock(frames,w.end_s-length,w.end_s);
 if(!from||!to)return {status:'anchor_unsupported',snapshot:null,rawReference:null};
 const width=to.center-from.center;
 if(Math.abs(width)<70||Math.abs(width)>1200)return {status:'anchor_change_outside',snapshot:null,rawReference:null};
 // App endpoints come from its OWN frames in the already frozen time windows.
 // No independent reference frequency, target note or timing is leaked in.
 const context={kind:'selected_window',anchor_kind:'center_anchors',start_s:w.start_s,end_s:w.end_s,from_cent:from.center,to_cent:to.center};
 const observation=measureGlideObservation(a.frames,context,a.octaveAlternatives,a.periodicMotion);
 const snapshot=app.glide({...a,glideObservation:observation},{start_s:w.start_s,end_s:w.end_s,duration_s:w.end_s-w.start_s});
 const rawReference=crossingTime(frames,{...w,centers:[[from.center],[to.center]]},0);
 return {status:observation.status,snapshot,rawReference};
}
function manual(a,w){
 const {start_s,end_s}=w;
 return makeSnapshot(a,{task:'glide',glide_start_s:start_s,glide_end_s:end_s}).snapshot;
}
function quick(a){
 const sel=app.glideSelect(a);
 return {sel,snapshot:app.glideSnap(a,sel)};
}
const measured=s=>s?.status==='measured',supported=s=>measured(s)&&!s.warning;
const stats=a=>a.length?{mean:a.reduce((x,y)=>x+y,0)/a.length,max:Math.max(...a)}:null;
const count=(m,k)=>m[k]=(m[k]||0)+1;
const fresh=()=>({n:0,measured:0,supported:0,status:{},warnings:{},joint_independent:0,joint_independent_supported:0,width:[],time:[],joint_manual:0,joint_manual_supported:0,new_support:0,lost_support:0,warning_removed_on_joint_measurement:0,warning_added_on_joint_measurement:0,manual_width:[],manual_time:[]});
function record(out,s,reason,ref,original){
 out.n++;out.measured+=+measured(s);out.supported+=+!!supported(s);
 count(out.status,s?.status||reason||'unavailable');
 for(const reason of (s?.warning||'').split('、').filter(Boolean))count(out.warnings,reason);
 if(ref&&measured(s)){out.joint_independent++;out.joint_independent_supported+=+supported(s);out.width.push(Math.abs(s.change_cent-ref.width));out.time.push(Math.abs(s.duration_ms-ref.time_ms))}
 if(measured(original)&&measured(s)){out.warning_removed_on_joint_measurement+=+(!!original.warning&&!s.warning);out.warning_added_on_joint_measurement+=+(!original.warning&&!!s.warning);out.joint_manual++;out.joint_manual_supported+=+(supported(s)&&supported(original));out.manual_width.push(Math.abs(s.change_cent-original.change_cent));out.manual_time.push(Math.abs(s.duration_ms-original.duration_ms))}
 out.new_support+=+(!!supported(s)&&!supported(original));out.lost_support+=+(!!supported(original)&&!supported(s));
}
function finish(r){
 const {width,time,manual_width,manual_time,...counts}=r;
 return {...counts,independent_width_difference_cent:stats(width),independent_time_difference_ms:stats(time),manual_width_difference_cent:stats(manual_width),manual_time_difference_ms:stats(manual_time)};
}
const grouping=()=>({windows:0,reference:0,reference_shared:0,baseline:fresh(),median_app_anchor:fresh(),app_raw_crossing_joint:0,app_raw_crossing_width:[],app_raw_crossing_time:[],anchor_paired:{measured:0,supported:0,old_width:[],old_time:[],new_width:[],new_time:[],old_supported_width:[],old_supported_time:[],new_supported_width:[],new_supported_time:[]},
 crops:Object.fromEntries([0,.1].map(m=>[String(m),{selected:0,full_range_selected:0,manual:fresh(),quick:fresh(),selection:{}}]))});
function run(files){
 const fixed=frozenSources(files),groups={};
 for(const {file,kind} of fixed){
  const {pcm,sr}=readPCM(file),duration=pcm.length/sr,refs=[loadPraat(file,60,1600),loadPraat(file,90,800)];
  const selection=[.1,.2].map(length=>({length,...selectWindows(refs,duration,length)}));
  const full=analyzePCM(pcm,sr);
  for(const {length,windows} of selection){
   const out=groups[length+'s:'+kind]??=grouping();
   for(const w of windows){
    const r=independentCrossing(refs,w),shared=referenceAgreement(refs,w),original=manual(full,w);
    out.windows++;out.reference+=+!!r;out.reference_shared+=+!!shared;
    record(out.baseline,original,null,r,original);
    const v=stableAnchorApp(full,w,length);
    record(out.median_app_anchor,v.snapshot,v.status,r,original);
    if(r&&measured(original)&&measured(v.snapshot)){
     const p=out.anchor_paired;p.measured++;
     const supportedPair=supported(original)&&supported(v.snapshot);
     p.supported+=+supportedPair;
     for(const [k,s] of [['old',original],['new',v.snapshot]]){
      const dw=Math.abs(s.change_cent-r.width),dt=Math.abs(s.duration_ms-r.time_ms);
      p[k+'_width'].push(dw);p[k+'_time'].push(dt);
      if(supportedPair){p[k+'_supported_width'].push(dw);p[k+'_supported_time'].push(dt)}
     }
    }
    if(r&&v.rawReference){out.app_raw_crossing_joint++;out.app_raw_crossing_width.push(Math.abs(v.rawReference.width-r.width));out.app_raw_crossing_time.push(Math.abs(v.rawReference.time_ms-r.time_ms))}
    for(const margin of [0,.1]){
     const c=crop(pcm,sr,w,margin),a=analyzePCM(c.pcm,sr),b=out.crops[margin],q=quick(a);
     const m=manual(a,c.target);
     record(b.manual,m,null,r,original);
     record(b.quick,q.snapshot,q.sel.reason,r,original);
     count(b.selection,q.sel.reason);b.selected+=+!!q.sel.range;
     // Can differ even if selected; do not claim it measured the same window.
     b.full_range_selected+=+(!!q.sel.range&&Math.abs(q.sel.range.start_s-c.target.start_s)<=.015&&Math.abs(q.sel.range.end_s-c.target.end_s)<=.015);
    }
   }
  }
 }
 return {scope:'fixed natural basic-scale transition windows; not intended glides, quality, physical truth, or the full practice task',
  variants:'original manual window; app-only anchor medians within separately frozen 100/200ms endpoints; exact crop and fixed 100ms outside crop; no gain or timing changes',
  groups:Object.fromEntries(Object.entries(groups).map(([k,r])=>{
   const {baseline,median_app_anchor,app_raw_crossing_width,app_raw_crossing_time,anchor_paired,crops,...other}=r;
   return [k,{...other,baseline:finish(baseline),median_app_anchor:finish(median_app_anchor),app_raw_crossing_width_difference_cent:stats(app_raw_crossing_width),app_raw_crossing_time_difference_ms:stats(app_raw_crossing_time),
    anchor_paired:Object.fromEntries(Object.entries(anchor_paired).map(([k,v])=>[k,Array.isArray(v)?stats(v):v])),
    crops:Object.fromEntries(Object.entries(crops).map(([m,{manual,quick,...c}])=>[m,{...c,manual:finish(manual),quick:finish(quick)}]))}];
  }))};
}
function selfTest(){
 const hz=c=>440*2**(c/1200),frames=Array.from({length:80},(_,i)=>({t:i*.01,f:hz(i<20?0:i>=40?200:10*(i-20))}));
 const w={start_s:0,end_s:.6},a={frames,duration:.8,periodicMotion:[],octaveAlternatives:{events:[]},algorithm:'centered-yin-v7-rapid-gap-evidence',sensitivity:.005,sampleRate:10000,hopSamples:100};
 // Test exact cropping and time-origin restoration (no actual source audio).
 const p=Float32Array.from({length:1000},(_,i)=>i/1000);
 const c=crop(p,1000,{start_s:.2,end_s:.4},.1);
 assert.equal(c.pcm.length,400);assert.equal(c.pcm[0],p[100]);assert.ok(Math.abs(c.target.start_s-.1)<EPS&&Math.abs(c.target.end_s-.3)<EPS);
 const clamped=crop(p,1000,{start_s:.02,end_s:.98},.1);assert.equal(clamped.pcm.length,1000);assert.equal(clamped.target.start_s,.02);
 const v=stableAnchorApp(a,w,.1);assert.equal(v.status,'measured');assert.ok(v.rawReference);
 const missing={...a,frames:frames.map((p,i)=>i<10?{...p,f:0}:p)};
 assert.equal(stableAnchorApp(missing,w,.1).status,'anchor_unsupported');
 const muted={...a,frames:frames.map(p=>({...p,f:hz(0)}))};assert.equal(stableAnchorApp(muted,w,.1).status,'anchor_change_outside');
 console.log('PASS fixed-crop and independent app-anchor contrast: source samples, time origin, clamps, anchor support and same-note hold');
}
if(require.main===module){try{if(process.argv[2]==='--self-test')selfTest();else console.log(JSON.stringify(run(process.argv.slice(2)),null,2))}catch(e){console.error('Window transfer diagnostic failed:',e.message);process.exitCode=1}}
module.exports={selfTest,crop,stableAnchorApp};
