'use strict';
// Independent synthetic holdout of the frozen edge-window expansion.
// Original, isolated pitch exercises, not a singing-quality reference.
// No audio, F0 trajectories, or reference sequences are written to disk.
const {measureGlideObservation:observe,edgeContext}=require('./glide-observation-core.cjs');
const {expand}=require('./glide-edge-window-diagnostic.cjs');
const {loadDetector}=require('./technique-benchmark.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const detect=loadDetector(),clip=x=>Math.max(0,Math.min(1,x)),C=f=>1200*Math.log2(f/440);
const curves={
 smooth5:x=>x*x*x*(10+x*(-15+6*x)),
 skew:x=>x*x*(2-x),
};
function inverse(shape,p){let a=0,b=1;for(let i=0;i<60;i++){const m=(a+b)/2;if(curves[shape](m)<p)a=m;else b=m}return (a+b)/2}
function spec(kind,base,width,d,shape){
 const on=.123,off=1.723,sign=kind==='leading'?1:-1;
 const start=kind==='leading'?on+.043:off-.033-d,end=start+d;
 const exact=t=>base*2**(sign*width*curves[shape](clip((t-start)/d))/1200);
 return {kind,base,width,d,shape,on,off,start,end,duration:1.9,sign,exact,
  truth:{width:sign*width,time:d*(inverse(shape,.9)-inverse(shape,.1))}};
}
function analytic(s,modifier=t=>s.exact(t)){
 return Array.from({length:190},(_,i)=>{const t=i/100;return {t,f:t<s.on||t>s.off?null:modifier(t)}});
}
function synth(s,flavor=0){
 const sr=12000,x=new Float32Array(Math.round(s.duration*sr));let phase=.193,seed=916729;
 for(let i=0;i<x.length;i++){
  const t=i/sr;phase=(phase+s.exact(t)/sr)%1;seed=(1664525*seed+1013904223)>>>0;
  if(t<s.on||t>s.off)continue;
  const envelope=Math.min(1,(t-s.on)/.018,(s.off-t)/.018)*(s.amplitude?s.amplitude(t):1);
  const harmonic=flavor===0?.18*Math.sin(2*Math.PI*phase)+.08*Math.sin(4*Math.PI*phase+.7)+.03*Math.sin(6*Math.PI*phase+1.1):
     .08*Math.sin(2*Math.PI*phase)+(.15+.04*Math.sin(2*Math.PI*.8*t))*Math.sin(4*Math.PI*phase+.2)+.06*Math.sin(6*Math.PI*phase-.7)+.019*Math.sin(10*Math.PI*phase);
  x[i]=envelope*(harmonic+.004*(seed/2**32*2-1));
 }
 return {x,sr};
}
function options(a,s){const type=s.kind==='leading'?'しゃくり候補':'フォール候補';return (a.techniques||[]).filter(e=>e.type===type).map(edgeContext).filter(Boolean)}
function evaluate(a,s,match=true){
 const all=options(a,s),ctx=match?all.find(c=>c.start_s<=(s.start+s.end)/2&&c.end_s>=(s.start+s.end)/2):all[0];
 if(!ctx)return {kind:s.kind,candidate:false};
 const z=expand(a,ctx,.12,true),old=observe(a.frames,ctx,a.octaveAlternatives,a.periodicMotion),next=observe(a.frames,z,a.octaveAlternatives,a.periodicMotion);
 return {kind:s.kind,candidate:true,old,next,truth:s.truth};
}
function grid(pcm=false,part=0,parts=1){
 let i=0;const out=[];
 for(const base of [105,305,780])for(const width of [85,125,280,630])for(const d of [.075,.135,.265,.525])for(const shape of ['smooth5','skew'])for(const kind of ['leading','trailing']){
  if((i++%parts)!==part)continue;
  const s=spec(kind,base,width,d,shape);let a;
  if(pcm){const {x,sr}=synth(s,shape==='skew'?1:0);a=analyzePCM(x,sr)}
  else {const frames=analytic(s);a={frames,techniques:detect(frames)}}
  out.push({base,width,d,shape,...evaluate(a,s)});
 }
 return out;
}
function controls(pcm=false){
 const out=[];
 for(const base of [155,375])for(const kind of ['leading','trailing'])for(const control of ['step','isolated_spike','steady_vibrato','dropout','short_extra_move','large_extra_move','late_reversal','initial_or_final_jump']){
  const s=spec(kind,base,300,.235,'smooth5'),exact=s.exact;
  const lead=kind==='leading',q=lead?s.end:s.start,sign=s.sign;
  const time=t=>lead?t-q:q-t;
  const add=(t,c)=>exact(t)*2**(c/1200);
  if(control==='step')s.exact=t=>base*2**(sign*300*(t<(s.start+s.end)/2?0:1)/1200);
  if(control==='isolated_spike')s.exact=t=>base*2**(400*Math.max(0,1-Math.abs(t-(s.start+s.end)/2)/.009)/1200);
  if(control==='steady_vibrato')s.exact=t=>base*2**((95*Math.sin(2*Math.PI*5.5*t))/1200);
  if(control==='dropout')s.amplitude=t=>Math.abs(t-(s.start+s.end)/2)<.028?0:1;
  if(control==='short_extra_move')s.exact=t=>add(t,sign*(lead?1:-1)*28*clip((time(t)-.04)/.06));
  if(control==='large_extra_move')s.exact=t=>add(t,sign*(lead?1:-1)*110*clip((time(t)-.04)/.06));
  if(control==='late_reversal')s.exact=t=>add(t,sign*(lead?-1:1)*125*Math.max(0,1-Math.abs(time(t)-.06)/.045));
  if(control==='initial_or_final_jump')s.exact=t=>add(t,sign*(lead?-1:1)*450*(lead?t<s.start-.018:t>s.end+.015));
  let a;if(pcm){const {x,sr}=synth(s,1);a=analyzePCM(x,sr)}else{
   const frames=analytic(s,t=>control==='dropout'&&s.amplitude(t)===0?null:s.exact(t));a={frames,techniques:detect(frames)};
  }
  out.push({base,control,...evaluate(a,s,false)});
 }
 return out;
}
function summary(rows){
 const positive=rows.filter(x=>x.candidate),common=positive.filter(x=>x.old.status==='measured'&&x.next.status==='measured');
 const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
 const stats=(x,k)=>({n:x.length,width_mae:mean(x.map(r=>Math.abs(r[k].change_cent-r.truth.width))),time_mae_ms:mean(x.map(r=>1000*Math.abs(r[k].duration_10_90_s-r.truth.time))),
  bad50:x.filter(r=>Math.abs(r[k].change_cent-r.truth.width)>50).length,bad20:x.filter(r=>Math.abs(r[k].duration_10_90_s-r.truth.time)>.02).length});
 return {total:rows.length,candidates:positive.length,old:stats(positive.filter(r=>r.old.status==='measured'),'old'),next:stats(positive.filter(r=>r.next.status==='measured'),'next'),
  commonOld:stats(common,'old'),commonNext:stats(common,'next'),
  lost:positive.filter(r=>r.old.status==='measured'&&r.next.status!=='measured').length,added:positive.filter(r=>r.old.status!=='measured'&&r.next.status==='measured').length};
}
function controlSummary(rows){
 const out={};
 for(const r of rows){const g=out[r.control]??={cases:0,candidates:0,old_measured:0,new_measured:0,new_only:0,old_only:0,changes:[]};g.cases++;
  if(r.candidate){g.candidates++;const old=r.old.status==='measured',n=r.next.status==='measured';g.old_measured+=Number(old);g.new_measured+=Number(n);g.new_only+=Number(!old&&n);g.old_only+=Number(old&&!n);
   if(old&&n)g.changes.push({base:r.base,kind:r.kind,width_delta:r.next.change_cent-r.old.change_cent,time_delta_ms:1000*(r.next.duration_10_90_s-r.old.duration_10_90_s)});
  }
 }
 return out;
}
if(require.main===module){
 const mode=process.argv[2];
 if(mode==='--analytic'||mode==='--pcm')console.log(JSON.stringify(summary(grid(mode==='--pcm')),null,2));
 else if(mode==='--controls'||mode==='--pcm-controls')console.log(JSON.stringify(controlSummary(controls(mode==='--pcm-controls')),null,2));
 else throw Error('Usage: --analytic | --pcm | --controls | --pcm-controls');
}
module.exports={spec,analytic,synth,evaluate,grid,controls,summary,controlSummary};
