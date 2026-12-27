'use strict';
// Experimental diagnostic only: does not change the app, candidates, or F0.
// Use authorized isolated basic exercises / synthetic carriers only.
const {spec,analytic,template,synth,candidate}=require('./glide-observation-probe.cjs');
const {measureGlideObservation:observe}=require('./glide-observation-core.cjs');
const {loadDetector}=require('./technique-benchmark.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const detect=loadDetector(),path=require('path'),C=f=>1200*Math.log2(f/440),med=a=>{const b=[...a].sort((a,b)=>a-b);return (b[(b.length-1)>>1]+b[b.length>>1])/2};
function expand(a,c,cap=.12,centered=false){
 const f=a.frames,lo=f.findIndex(p=>p.t>=c.start_s-1e-8),hi=f.findLastIndex(p=>p.t<=c.end_s+1e-8);if(lo<0||hi<=lo)return c;
 const contiguous=(a,b)=>a?.f>0&&b?.f>0&&Math.abs(a.t-b.t)<=.015;
 let i=lo,j=hi;
 // Edge side: include adjacent continuous observations only, up to the
 // original detector's allowed 120 ms pre/post context.
 if(c.kind==='leading_reference'){
   while(i>0&&f[lo].t-f[i-1].t<=cap+1e-8&&contiguous(f[i],f[i-1]))i--;
   const anchor=med((centered?f.slice(Math.max(0,hi-1),hi+2).filter(p=>p.f>0):f.slice(Math.max(lo,hi-2),hi+1)).map(p=>C(p.f)));
   while(j+1<f.length&&f[j+1].t-f[hi].t<=cap+1e-8&&contiguous(f[j],f[j+1])&&Math.abs(C(f[j+1].f)-anchor)<=35)j++;
 }else{
   while(j+1<f.length&&f[j+1].t-f[hi].t<=cap+1e-8&&contiguous(f[j],f[j+1]))j++;
   const anchor=med((centered?f.slice(Math.max(0,lo-1),lo+2).filter(p=>p.f>0):f.slice(lo,Math.min(hi+1,lo+3))).map(p=>C(p.f)));
   while(i>0&&f[lo].t-f[i-1].t<=cap+1e-8&&contiguous(f[i],f[i-1])&&Math.abs(C(f[i-1].f)-anchor)<=35)i--;
 }
 return {...c,start_s:f[i].t,end_s:f[j].t};
}
function run(dir,hold,centered=false){
 const pcm=!!dir;
 const names=hold?['E_normal_180Hz.wav','O_breathy_260Hz.wav','AE_creaky_340Hz.wav']:['A_normal_120Hz.wav','I_breathy_220Hz.wav','U_creaky_320Hz.wav','A_whispery_160Hz.wav'];
 const cars=pcm?names.map(n=>template(path.join(dir,n))):(hold?[115,345]:[140,220,500]).map(base=>({base}));
 let candidates=0,total=0,rows=[];
 for(const car of cars)for(const extent of hold?[45,145,470]:[60,180,450])for(const d of hold?[.06,.17,.36]:[.08,.20,.45])for(const shape of hold?['early','late']:['linear','cosine'])for(const kind of ['leading','trailing']){
  total++;const s=spec(kind,car.base,extent,d,shape);
  let a;if(pcm){const {x,sr}=synth(s,car,hold?.008:0,317);a=analyzePCM(x,sr)}else{const frames=analytic(s);a={frames,techniques:detect(frames)}}
  const c=candidate(a,s);if(!c)continue;candidates++;
  const old=observe(a.frames,c,a.octaveAlternatives,a.periodicMotion),n=observe(a.frames,expand(a,c,.12,centered),a.octaveAlternatives,a.periodicMotion);
  const trueWidth=s.sign*s.extent,trueTime=s.truth.crossing_90_s-s.truth.crossing_10_s;
  rows.push({old,n,trueWidth,trueTime});
 }
 const mean=a=>a.length?a.reduce((a,b)=>a+b,0)/a.length:null;
 const both=rows.filter(r=>r.old.status==='measured'&&r.n.status==='measured');
 const summ=(x,k)=>({n:x.length,width:mean(x.map(r=>Math.abs(r[k].change_cent-r.trueWidth))),bad50:x.filter(r=>Math.abs(r[k].change_cent-r.trueWidth)>50).length,time:mean(x.map(r=>Math.abs(r[k].duration_10_90_s-r.trueTime)*1000)),bad20:x.filter(r=>Math.abs(r[k].duration_10_90_s-r.trueTime)>.02).length});
 return {pcm,hold,centered,total,candidates,old:summ(rows.filter(r=>r.old.status==='measured'),'old'),expanded:summ(rows.filter(r=>r.n.status==='measured'),'n'),commonOld:summ(both,'old'),commonNew:summ(both,'n'),lost:rows.filter(r=>r.old.status==='measured'&&r.n.status!=='measured').length,added:rows.filter(r=>r.old.status!=='measured'&&r.n.status==='measured').length};
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args[0]!=='--analytic'&&args[0]!=='--carrier')throw Error('Usage: --analytic [--holdout] [--centered] | --carrier local-folder [--holdout] [--centered]');
 console.log(JSON.stringify(run(args[0]==='--carrier'?args[1]:null,args.includes('--holdout'),args.includes('--centered')),null,2));
}
module.exports={expand,run};
