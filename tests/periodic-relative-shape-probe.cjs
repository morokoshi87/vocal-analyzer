'use strict';
// Independent shape stress: same true peak-to-peak cents may have different
// temporal shapes. Fixed isolated artificial tones; no singer-quality labels.
const {analyzePCM}=require('./reanalyze.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs');
const bases=[110,330,660],rates=[4.3,7.5,9.4],widths=[55,65,75,145];
const frac=x=>x-Math.floor(x);
const shapes={
 sine:p=>Math.sin(2*Math.PI*p),
 triangular:p=>1-4*Math.abs(frac(p)-.5),
 skew:p=>{const z=frac(p);return z<.22?-1+2*z/.22:1-2*(z-.22)/.78},
 sharp:p=>{const s=Math.sin(2*Math.PI*p);return Math.sign(s)*Math.abs(s)**6},
 flat:p=>Math.max(-1,Math.min(1,1.8*Math.sin(2*Math.PI*p)))
};
const ks=Object.keys(shapes),sr=12000,duration=3,results=new Map(),id=(a,b,c,d)=>[a,b,c,d].join(',');
for(const base of bases)for(const rate of rates)for(const width of widths)for(const k of ks){
 let phase=.41;
 const x=Float32Array.from({length:sr*duration},(_,i)=>{
  const t=i/sr,cent=width/2*shapes[k](t*rate+.193);
  phase+=2*Math.PI*base*2**(cent/1200)/sr;
  return .16*Math.sin(phase)+.08*Math.sin(2*phase+.2)+.04*Math.sin(3*phase+.5);
 });
 const a=analyzePCM(x,sr);
 const e=a.periodicMotion.filter(q=>q.start_s<=1.5&&q.end_s>=1.5).sort((q,r)=>(r.end_s-r.start_s)-(q.end_s-q.start_s))[0];
 let v=null;
 if(e){
  const m=measureCycles(a.frames,e).crest_to_crest;
  if(m.count>=5&&m.support_fraction>=.65&&Number.isFinite(m.extent_cent?.median)&&Number.isFinite(m.rate_hz?.median))
    {const phases=m.cycles.map(c=>c.other_extremum_phase).sort((a,b)=>a-b);v={width:m.extent_cent.median,rate:m.rate_hz.median,phase:(phases[(phases.length-1)>>1]+phases[phases.length>>1])/2};}
 }
 results.set(id(base,rate,width,k),v);
}
const rows=[];
for(const base of bases)for(const rate of rates){
 for(const [a,b] of [[55,145],[65,75]]) for(const p of ks)for(const q of ks){
  const x=results.get(id(base,rate,a,p)),y=results.get(id(base,rate,b,q));
  rows.push({rate,kind:p===q?'same_shape_'+(b-a):'cross_shape_'+(b-a),truth:b-a,delta:x&&y&&Math.abs(x.rate-y.rate)<=.5?y.width-x.width:null});
 }
 for(const w of widths)for(let i=0;i<ks.length;i++)for(let j=i+1;j<ks.length;j++){
  const x=results.get(id(base,rate,w,ks[i])),y=results.get(id(base,rate,w,ks[j]));
  rows.push({rate,kind:'same_true_width_cross_shape',truth:0,phaseDifference:x&&y?Math.abs(x.phase-y.phase):null,delta:x&&y&&Math.abs(x.rate-y.rate)<=.5?y.width-x.width:null});
 }
}
const quant=(a,p)=>{if(!a.length)return null;a=[...a].sort((x,y)=>x-y);const i=(a.length-1)*p,j=Math.floor(i);return a[j]+(a[Math.min(j+1,a.length-1)]-a[j])*(i-j)};
const report=[];
for(const rate of rates)for(const kind of new Set(rows.map(x=>x.kind))){
 const a=rows.filter(x=>x.rate===rate&&x.kind===kind),b=a.filter(x=>x.delta!==null),v=b.map(x=>x.delta),err=b.map(x=>Math.abs(x.delta-x.truth));
 report.push({rate,kind,n:a.length,supported:b.length,positive:b.filter(x=>x.delta>0).length,negative:b.filter(x=>x.delta<0).length,min_delta:quant(v,0),max_delta:quant(v,1),mae:err.length?err.reduce((a,b)=>a+b,0)/err.length:null,max_abs_error:quant(err,1),large_false_difference:b.filter(x=>x.truth===0&&Math.abs(x.delta)>10).length,
 same_width_phase_close:b.filter(x=>x.truth===0&&x.phaseDifference!==null&&x.phaseDifference<=.05).length,false_difference_at_close_phase:b.filter(x=>x.truth===0&&x.phaseDifference!==null&&x.phaseDifference<=.05&&Math.abs(x.delta)>10).length});
}
console.log(JSON.stringify({measurements:results.size,supported:[...results.values()].filter(Boolean).length,report}));
