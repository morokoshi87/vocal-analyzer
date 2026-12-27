'use strict';
// Compare ONLY isolated synthetic shapes and authorized isolated exercise
// recordings. The reference for real singing is another F0 estimator, not
// independent technique or subjective quality ground truth.
const fs=require('node:fs'),path=require('node:path');
const {measureGlideObservation:observe,edgeContext,centerContext}=require('./glide-observation-core.cjs');
const {readStereo8k,sourcePeriod}=require('./openglot-known-source-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const {detectCenters}=require('./pitch-center-probe.cjs'),{loadDetector}=require('./technique-benchmark.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{parseReference}=require('./pitch-compare.cjs');
const detect=loadDetector(),clip=x=>Math.max(0,Math.min(1,x)),C=f=>1200*Math.log2(f/440);
const shapes={linear:x=>x,cosine:x=>.5-.5*Math.cos(Math.PI*x),late:x=>x*x,early:x=>1-(1-x)**2};
const inv={linear:x=>x,cosine:x=>Math.acos(1-2*x)/Math.PI,late:Math.sqrt,early:x=>1-Math.sqrt(1-x)};
function spec(kind,base,extent,d,shape){
  const pos=kind==='leading'?{on:.18,off:1.85,start:.20,end:.20+d,sign:1}:kind==='trailing'?{on:.18,off:1.85,start:1.82-d,end:1.82,sign:-1}:{on:.18,off:1.85,start:.79,end:.79+d,sign:kind==='interior_up'?1:-1};
  const {on,off,start,end,sign}=pos;
  const exact=t=>base*2**(sign*extent*shapes[shape](clip((t-start)/d))/1200);
  return {...pos,base,extent,d,shape,kind,duration:2.1,exact,truth:{from_cent:C(base),to_cent:C(base)+sign*extent,
    start_s:start,end_s:end,crossing_10_s:start+d*inv[shape](.1),crossing_90_s:start+d*inv[shape](.9)}};
}
function analytic(s){
  return Array.from({length:211},(_,i)=>{const t=i/100;return {t,f:t<s.on-1e-8||t>s.off+1e-8?null:s.exact(t)}});
}
function template(file){
  const {mic,flow,sr}=readStereo8k(file),m=/_(\d+)Hz\.wav$/.exec(file),nominal=Number(m?.[1]);
  const source=sourcePeriod(flow,sr,nominal);if(!source?.exact_repeat)throw Error('Expected exact source periodicity');
  const lag=source.lag_samples,start=800-lag,period=Float64Array.from(mic.slice(start,start+lag));
  // Check local acoustic cycle similarity, not exact due to filter transient.
  let diff=0,power=0;for(let i=0;i<lag;i++){diff+=(mic[start+i+lag]-period[i])**2;power+=period[i]**2}
  const rel=Math.sqrt(diff/power);
  if(!Number.isFinite(rel)||rel>.03)throw Error('Unstable acoustic carrier');
  const mean=period.reduce((n,v)=>n+v,0)/lag;for(let i=0;i<lag;i++)period[i]-=mean;
  const peak=period.reduce((m,v)=>Math.max(m,Math.abs(v)),0);for(let i=0;i<lag;i++)period[i]*=.4/peak;
  return {base:source.f,period,relative_repeat_error:rel};
}
function synth(s,carrier,noise=0,seed=819){
  const sr=12000,x=new Float32Array(Math.round(s.duration*sr));let phase=.27,rand=seed>>>0;
  for(let i=0;i<x.length;i++){
    const t=i/sr;phase=(phase+s.exact(t)/sr)%1;rand=(1664525*rand+1013904223)>>>0;
    if(t<s.on||t>s.off)continue;
    let wave;if(carrier){const pos=phase*carrier.period.length,j=Math.floor(pos),fraction=pos-j;
      wave=carrier.period[j]*(1-fraction)+carrier.period[(j+1)%carrier.period.length]*fraction}
    else wave=.18*Math.sin(2*Math.PI*phase)+.07*Math.sin(4*Math.PI*phase+.4)+.04*Math.sin(6*Math.PI*phase);
    const envelope=Math.min(1,(t-s.on)/.015,(s.off-t)/.015)*(s.amplitude?s.amplitude(t):1);
    x[i]=envelope*(wave+noise*(rand/2**32*2-1));
  }return {x,sr};
}
function contextFixed(s,anchor='center_anchors'){
 return {kind:'selected_window',anchor_kind:anchor,start_s:s.kind==='leading'?s.on+.01:s.start-.12,end_s:s.kind==='trailing'?s.off-.01:s.end+.12,from_cent:s.truth.from_cent,to_cent:s.truth.to_cent};
}
function candidate(a,s){
  let options=[];
  if(s.kind==='leading'||s.kind==='trailing'){
    const wanted=s.kind==='leading'?'しゃくり候補':'フォール候補';
    options=(a.techniques||[]).filter(e=>e.type===wanted).map(edgeContext).filter(Boolean);
  }else options=(a.pitchCenters?.movements||[]).map(e=>centerContext(e,a.pitchCenters.centers)).filter(Boolean);
  // The middle of the known synthetic transition selects the existing
  // context, not its anchor values. No candidate means missed support.
  return options.find(e=>e.start_s<=(s.start+s.end)/2&&e.end_s>=(s.start+s.end)/2)||null;
}
function row(s,a){
 const e=candidate(a,s),fixed=contextFixed(s),observed=contextFixed(s,'observed_endpoints');
 return {kind:s.kind,extent:s.extent,d:s.d,shape:s.shape,base:s.base,truth:s.truth,
  fixed:observe(a.frames,fixed,a.octaveAlternatives,a.periodicMotion),
  observed:observe(a.frames,observed,a.octaveAlternatives,a.periodicMotion),
  detected:e?observe(a.frames,e,a.octaveAlternatives,a.periodicMotion):null};
}
function analyticGrid(holdout=false){
 const rows=[];
 for(const base of holdout?[115,345]:[140,220,500])for(const extent of holdout?[45,145,470]:[60,180,450])for(const d of holdout?[.06,.17,.36]:[.08,.20,.45])for(const shape of holdout?['early','late']:['linear','cosine'])for(const kind of ['leading','trailing','interior_up','interior_down']){
  const s=spec(kind,base,extent,d,shape),frames=analytic(s);rows.push(row(s,{frames,techniques:detect(frames),pitchCenters:detectCenters(frames)}));
 }return rows;
}
function carrierGrid(dir,holdout=false){
 const names=holdout?['E_normal_180Hz.wav','O_breathy_260Hz.wav','AE_creaky_340Hz.wav']:['A_normal_120Hz.wav','I_breathy_220Hz.wav','U_creaky_320Hz.wav','A_whispery_160Hz.wav'];
 const rows=[];
 for(const name of names){
  const car=template(path.join(dir,name));
  for(const extent of holdout?[75,155,390]:[60,180,450])for(const d of holdout?[.065,.18,.37]:[.08,.20,.45])for(const shape of holdout?['early','late']:['linear','cosine'])for(const kind of ['leading','trailing','interior_up','interior_down']){
   const s=spec(kind,car.base,extent,d,shape),{x,sr}=synth(s,car,holdout?.008:0,2197);
   rows.push({carrier:name,relative_repeat_error:car.relative_repeat_error,...row(s,analyzePCM(x,sr))});
  }
 }return rows;
}
function controls(){
 const cases=[];
 for(const base of [110,220,440]){
  const s=spec('interior_up',base,200,.2,'linear'),start=s.start,end=s.end;
  for(const kind of ['flat','step','gap','octave_spike','overshoot','reversal','near_steady_drift']){
   const fn=t=>{
    if(kind==='flat')return base;
    if(kind==='step')return base*2**((t<start+.1?0:200)/1200);
    if(kind==='gap')return s.exact(t);
    if(kind==='octave_spike')return s.exact(t)*(Math.abs(t-start-.1)<.004?2:1);
    if(kind==='overshoot')return base*2**((200*clip((t-start)/.14)+90*Math.max(0,1-Math.abs(t-start-.13)/.04))/1200);
    if(kind==='reversal')return base*2**((200*clip((t-start)/.2)+80*Math.sin(2*Math.PI*clip((t-start)/.2)))/1200);
    return base*2**((8*(t-.5))/1200);
   };
   const frames=Array.from({length:211},(_,i)=>{const t=i/100;return {t,f:t<s.on||t>s.off||kind==='gap'&&t>start+.07&&t<start+.13?null:fn(t)}});
   const c=contextFixed(s,'observed_endpoints');
   cases.push({kind,base,result:observe(frames,c),fixed_anchor:observe(frames,contextFixed(s))});
  }
 }return cases;
}
function pcmControls(dir){
 const rows=[];
 for(const name of ['A_normal_120Hz.wav','I_breathy_220Hz.wav','U_creaky_320Hz.wav']){
  const car=template(path.join(dir,name)),base=car.base;
  for(const kind of ['flat','step','small_gap','long_gap','low_level','am_only','periodic','octave_jump','overshoot']){
   const s=spec('interior_up',base,200,.20,'linear'),from=s.start,end=s.end,exact=s.exact;
   if(kind==='flat'||kind==='am_only')s.exact=()=>base;
   else if(kind==='step')s.exact=t=>base*2**((t<from+.1?0:200)/1200);
   else if(kind==='octave_jump')s.exact=t=>base*(t<from+.1?1:2);
   else if(kind==='periodic')s.exact=t=>base*2**((90*Math.sin(2*Math.PI*5.1*(t-from)))/1200);
   else if(kind==='overshoot')s.exact=t=>base*2**((200*clip((t-from)/.14)+90*Math.max(0,1-Math.abs(t-from-.13)/.04))/1200);
   if(kind==='small_gap'||kind==='long_gap'||kind==='low_level'){
    const half=kind==='small_gap'?.015:.055;
    s.amplitude=t=>Math.abs(t-from-.1)<half?(kind==='low_level'?.002:0):1;
   }else if(kind==='am_only')s.amplitude=t=>.025+.975*(1+Math.cos(2*Math.PI*7*t))/2;
   const {x,sr}=synth(s,car,0);
   for(const sensitivity of [.005,.0025]){
    const a=analyzePCM(x,sr,sensitivity),ctx=contextFixed(s,'observed_endpoints'),g=observe(a.frames,ctx,a.octaveAlternatives,a.periodicMotion);
    const actual=[...a.techniques.map(edgeContext).filter(Boolean),...(a.pitchCenters?.movements||[]).map(e=>centerContext(e,a.pitchCenters.centers)).filter(Boolean)].map(e=>observe(a.frames,e,a.octaveAlternatives,a.periodicMotion));
    rows.push({name,kind,sensitivity,actual_count:actual.length,actual_measured:actual.filter(x=>x.status==='measured').length,actual_status:actual.map(x=>x.status),fixed:g});
   }
  }
 }return rows;
}
function summarize(rows){
 const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
 return Object.fromEntries(['fixed','observed','detected'].map(tag=>{
  const n={};let matched=0;const a=[],b=[],d=[],width=[];
  for(const r of rows){
   const o=r[tag],status=o?.status||'no_candidate';n[status]=(n[status]||0)+1;
   if(status!=='measured')continue;matched++;
   a.push(1000*Math.abs(o.crossing_10_s-r.truth.crossing_10_s));b.push(1000*Math.abs(o.crossing_90_s-r.truth.crossing_90_s));
   d.push(1000*Math.abs(o.duration_10_90_s-(r.truth.crossing_90_s-r.truth.crossing_10_s)));
   width.push(Math.abs(o.change_cent-(r.truth.to_cent-r.truth.from_cent)));
  }return [tag,{conditions:rows.length,matched,status:n,start_mae_ms:mean(a),end_mae_ms:mean(b),duration_mae_ms:mean(d),width_mae_cent:mean(width),
    start_over20ms:a.filter(v=>v>20).length,end_over20ms:b.filter(v=>v>20).length,width_over50cent:width.filter(v=>v>50).length}];
 }));
}
function real(args){
 const rows=[];let seconds=0;
 for(let i=0;i<args.length;i+=2){
  const {x,sr}=readWav(args[i]),a=analyzePCM(x,sr),f=parseReference(fs.readFileSync(args[i+1],'utf8'));seconds+=x.length/sr;
  const contexts=[...a.techniques.map(edgeContext).filter(Boolean),...(a.pitchCenters?.movements||[]).map(e=>centerContext(e,a.pitchCenters.centers)).filter(Boolean)];
  for(const e of contexts){
   // Same selected window and same app anchors for both; estimator agreement,
   // NOT independent annotation/segmentation accuracy or reference pitch truth.
   const endpoints={...e,anchor_kind:'observed_endpoints'};
   rows.push({kind:e.kind,app:observe(a.frames,e,a.octaveAlternatives,a.periodicMotion),reference:observe(f,e),app_endpoints:observe(a.frames,endpoints,a.octaveAlternatives,a.periodicMotion),reference_endpoints:observe(f,endpoints)});
  }
 }return {recordings:args.length/2,seconds,rows};
}
function pairedEgg(dir,gain){
 if(![1,8].includes(gain))throw Error('Use diagnostic gain 1 or 8');
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),rows=[];
 for(const q of manifest.conditions){
  const {x:raw,sr}=readWav(path.join(dir,q.id+'-mic.wav')),x=gain===1?raw:Float32Array.from(raw,v=>v*gain);
  if(x.some(v=>Math.abs(v)>1))throw Error('Would clip');
  const a=analyzePCM(x,sr),f=parseReference(fs.readFileSync(path.join(dir,q.id+'-direct.csv'),'utf8'));
  const kind=q.kind==='leading'?'leading_reference':q.kind==='trailing'?'trailing_reference':'center_bridge';
  const e={kind,anchor_kind:'observed_endpoints',start_s:q.kind==='leading'?.04:q.start_s-.12,end_s:q.kind==='trailing'?1.56:q.end_s+.12};
  const c=candidate(a,{kind:q.kind,start:q.start_s,end:q.end_s}),endpoints=c?{...c,anchor_kind:'observed_endpoints'}:null;
  const pair=e=>({kind:e.kind,app:observe(a.frames,e,a.octaveAlternatives,a.periodicMotion),reference:observe(f,e),
   app_endpoints:observe(a.frames,{...e,anchor_kind:'observed_endpoints'},a.octaveAlternatives,a.periodicMotion),reference_endpoints:observe(f,{...e,anchor_kind:'observed_endpoints'})});
  rows.push({region:q.region.lo,kind,extent:q.extent,duration:q.end_s-q.start_s,fixed:pair(e),detected:c?pair(c):null});
 }
 return {measurement:'directed-pitch-bridge-paired-egg-v1',gain,conditions:rows.length,detected_conditions:rows.filter(r=>r.detected).length,
  fixed:realSummary(rows.map(r=>r.fixed)),detected:realSummary(rows.map(r=>r.detected).filter(Boolean)),rows};
}
function realSummary(rows){
 const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
 return Object.fromEntries(['leading_reference','trailing_reference','center_bridge'].map(kind=>{
  const a=rows.filter(r=>r.kind===kind),app={},ref={},paired=a.filter(r=>r.app.status==='measured'&&r.reference.status==='measured'),endpoint=a.filter(r=>r.app_endpoints.status==='measured'&&r.reference_endpoints.status==='measured');
  for(const r of a){app[r.app.status]=(app[r.app.status]||0)+1;ref[r.reference.status]=(ref[r.reference.status]||0)+1}
  return [kind,{cases:a.length,app,ref,common:paired.length,start_mae_ms:mean(paired.map(r=>1000*Math.abs(r.app.crossing_10_s-r.reference.crossing_10_s))),
   end_mae_ms:mean(paired.map(r=>1000*Math.abs(r.app.crossing_90_s-r.reference.crossing_90_s))),
   duration_mae_ms:mean(paired.map(r=>1000*Math.abs(r.app.duration_10_90_s-r.reference.duration_10_90_s))),
   width_mae_cent:kind==='center_bridge'?null:mean(paired.map(r=>Math.abs(r.app.change_cent-r.reference.change_cent))),
   observed_endpoint_common:endpoint.length,observed_endpoint_width_mae_cent:mean(endpoint.map(r=>Math.abs(r.app_endpoints.change_cent-r.reference_endpoints.change_cent)))}];
 }));
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args[0]==='--paired-egg'){console.log(JSON.stringify(pairedEgg(args[1],Number(args[2])),null,2));process.exit(0)}
 if(args[0]==='--pcm-controls'){console.log(JSON.stringify({rows:pcmControls(args[1])},null,2));process.exit(0)}
 if(args[0]==='--controls'){console.log(JSON.stringify({rows:controls()},null,2));process.exit(0)}
 if(args[0]==='--analytic'||args[0]==='--carrier'){
  const holdout=args.includes('--holdout'),rows=args[0]==='--analytic'?analyticGrid(holdout):carrierGrid(args[1],holdout);
  console.log(JSON.stringify({measurement:'directed-pitch-bridge-v1',conditions:rows.length,groups:Object.fromEntries(['all','leading','trailing','interior_up','interior_down','short','long'].map(k=>[k,summarize(rows.filter(r=>k==='all'||r.kind===k||k==='short'&&r.d<=.08||k==='long'&&r.d>=.36))])),rows},null,2));
 }else if(args.length&&args.length%2===0){const r=real(args);console.log(JSON.stringify({...r,groups:realSummary(r.rows)},null,2))}
 else throw Error('Usage: --analytic [--holdout] | --carrier local-folder [--holdout] | --controls | local.wav ref.csv [...]');
}
module.exports={spec,analytic,template,synth,contextFixed,candidate,row,controls,pcmControls,summarize,realSummary};
