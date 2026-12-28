'use strict';
// Research only: distinguish relative observed widths from absolute target
// classifications. Same-source mathematical FM, never a singing-quality score.
const {analyzePCM}=require('./reanalyze.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs');
const {synthFM,synthSourceFilter}=require('./f0-dynamic-response-probe.cjs');
const bases=[90,175,385,700],rates=[4.3,6.7,8.3,9.4],widths=[55,65,75,145];
const styles=['base','upper','dynamic','noisier','source_a','source_u'];
const key=(b,r,w,s)=>[b,r,w,s].join(',');
const measurements=new Map(),acc=[];
for(const base of bases)for(const rate of rates)for(const extent of widths)for(const style of styles){
 const settings={base,rate,extent,phaseOffset:.83,seed:9137,sr:12000,duration:3};
 const source=style.startsWith('source_')?synthSourceFilter({...settings,vowel:style.slice(7)}):synthFM({...settings,style});
 const a=analyzePCM(source.x,source.sr);
 const e=a.periodicMotion.filter(q=>q.start_s<=1.5&&q.end_s>=1.5).sort((x,y)=>(y.end_s-y.start_s)-(x.end_s-x.start_s))[0];
 let observed=null;
 if(e){
  const m=measureCycles(a.frames,e).crest_to_crest;
  if(m.count>=5&&m.support_fraction>=.65&&Number.isFinite(m.extent_cent?.median)&&Number.isFinite(m.rate_hz?.median))
   observed={width:m.extent_cent.median,rate:m.rate_hz.median,coverage:m.support_fraction};
 }
 measurements.set(key(base,rate,extent,style),observed);
}
function compare(a,b,truth){
 const x=measurements.get(a),y=measurements.get(b);
 if(!x||!y||Math.abs(x.rate-y.rate)>.5)return {truth,held:true};
 return {truth,held:false,estimate:y.width-x.width};
}
for(const base of bases)for(const rate of rates){
 for(const [w1,w2] of [[55,145],[65,75]]){
  const kind=w2-w1===90?'contrast90':'contrast10';
  for(const sa of styles)for(const sb of styles){
   acc.push({...compare(key(base,rate,w1,sa),key(base,rate,w2,sb),w2-w1),kind:(sa===sb?'same_':'cross_')+kind,rate});
  }
 }
 for(const w of widths)for(let i=0;i<styles.length;i++)for(let j=i+1;j<styles.length;j++)
  acc.push({...compare(key(base,rate,w,styles[i]),key(base,rate,w,styles[j]),0),kind:'same_width_cross_profile',rate});
}
const quant=(a,p)=>{if(!a.length)return null;a=[...a].sort((x,y)=>x-y);const i=(a.length-1)*p,j=Math.floor(i);return a[j]+(a[Math.min(j+1,a.length-1)]-a[j])*(i-j)};
const report=[];
for(const rate of rates)for(const kind of new Set(acc.map(x=>x.kind))){
 const a=acc.filter(x=>x.rate===rate&&x.kind===kind),x=a.filter(z=>!z.held),raw=x.map(z=>z.estimate),err=x.map(z=>Math.abs(z.estimate-z.truth));
 report.push({rate,kind,n:a.length,supported:x.length,held:a.length-x.length,positive:x.filter(z=>z.estimate>0).length,negative:x.filter(z=>z.estimate<0).length,abs_error_median:quant(err,.5),abs_error_p90:quant(err,.9),abs_error_max:quant(err,1),difference_min:quant(raw,0),difference_max:quant(raw,1),abs_difference_over_10:x.filter(z=>Math.abs(z.estimate)>10).length});
}
console.log(JSON.stringify({measurements:measurements.size,supported:[...measurements.values()].filter(Boolean).length,report}));
