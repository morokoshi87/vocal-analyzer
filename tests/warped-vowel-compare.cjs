'use strict';
// Local-only measurement against imposed relative modulation. Neither the
// underlying source consensus nor the transformed sound is natural vibrato truth.
const fs=require('node:fs'),path=require('node:path');
const {readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const {alternatives}=require('./f0-dynamic-response-probe.cjs'),{fitCenter}=require('./periodic-center-probe.cjs');
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
function reference(q,t){
  const ts=q.time_s;if(t<ts[0]||t>ts.at(-1))return null;
  let i=0,j=ts.length-1;while(j-i>1){const m=(i+j)>>1;if(ts[m]<=t)i=m;else j=m}
  const d=(t-ts[i])/(ts[j]-ts[i]),lerp=a=>a[i]+d*(a[j]-a[i]);
  const c=q.source_ref_cent.map(lerp);
  // Time-map derivative is analytic, not a pitch estimate on transformed PCM.
  const imposed=q.extent_cent/2*Math.sin(2*Math.PI*q.rate_hz*t+q.phase);
  return {source:mean(c),source1:c[0],source2:c[1],imposed};
}
function metrics(q,series,start=q.duration_s===.7?.1:q.duration_s===1.6?.2:.4,end=q.duration_s===.7?.6:q.duration_s===1.6?1.4:2.1){
  const results={};
  for(const [k,v] of Object.entries(series)){
    const rows=v.filter(p=>p.t>=start-1e-9&&p.t<=end+1e-9),relative=[],errors=[],e1=[],e2=[],signed=[];
    for(const p of rows){
      const r=reference(q,p.t);
      if(!(p.f>0)||!r){relative.push({t:p.t,f:null});continue}
      const cent=1200*Math.log2(p.f),delta=cent-r.source;
      relative.push({t:p.t,f:440*2**(delta/1200)});
      signed.push(delta-r.imposed);errors.push(Math.abs(delta-r.imposed));
      e1.push(Math.abs(cent-r.source1-r.imposed));e2.push(Math.abs(cent-r.source2-r.imposed));
    }
    const fit=q.rate_hz>0?fitCenter(relative,start,end,q.rate_hz):null;
    results[k]={n:rows.length,voiced:errors.length,mae:mean(errors),mae_floor60:mean(e1),mae_floor40:mean(e2),
      bias:mean(signed),over600:errors.filter(x=>x>600).length,
      width:fit?.extent_cent??null,width_error:fit?Math.abs(fit.extent_cent-q.extent_cent):null,
      residual:fit?.residual_rms_cent??null,r2:fit?.fit_r2??null};
  }
  return results;
}
function totals(rows,labels){
  return Object.fromEntries(labels.map(k=>{
    const valid=rows.filter(r=>r[k].mae!==null),joint=rows.filter(r=>r.old.width_error!==null&&r[k].width_error!==null);
    return [k,{conditions:valid.length,voiced:rows.reduce((s,r)=>s+r[k].voiced,0),n:rows.reduce((s,r)=>s+r[k].n,0),
      old_mae:mean(valid.map(r=>r.old.mae)),mae:mean(valid.map(r=>r[k].mae)),mae_floor60:mean(valid.map(r=>r[k].mae_floor60)),mae_floor40:mean(valid.map(r=>r[k].mae_floor40)),
      over600:rows.reduce((s,r)=>s+r[k].over600,0),width_joint:joint.length,
      old_width_mae:mean(joint.map(r=>r.old.width_error)),width_mae:mean(joint.map(r=>r[k].width_error)),
      improved_01:valid.filter(r=>r.old.mae-r[k].mae>.1).length,worsened_01:valid.filter(r=>r[k].mae-r.old.mae>.1).length}];
  }));
}
function run(folder,extra=false){
  const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8')),rows=[];
  for(const item of manifest)for(const stem of item.conditions){
    const {x,sr}=readWav(path.join(folder,stem+'.wav')),q=JSON.parse(fs.readFileSync(path.join(folder,stem+'.json'),'utf8'));
    const a=analyzePCM(x,sr),r=alternatives(a,x,sr);
    const series=extra?{...r.series,...require('./local-period-probe.cjs').periodAlternatives(a,x,sr).series}:r.series;
    rows.push({input_index:item.input_index,name:item.name,rate:q.rate_hz,extent:q.extent_cent,base:q.region.median_hz,...metrics(q,series)});
  }
  const labels=['old','short16','guarded16','short12',...(extra?['local1','local2','localWarp','curvatureWarp']:[])];
  return {measurement:'warped-vowel-relative-fm-v1',source_count:manifest.length,selected:manifest.filter(p=>p.selection).length,conditions:rows.length,
    groups:Object.fromEntries([['all',rows],['control',rows.filter(r=>r.rate===0)],['fm',rows.filter(r=>r.rate>0)],
      ['fast',rows.filter(r=>r.rate>=8)],['shallow',rows.filter(r=>r.extent===50)],['low',rows.filter(r=>r.base<220)]].map(([k,v])=>[k,totals(v,labels)])),rows};
}
if(require.main===module){
  const [folder,extra]=process.argv.slice(2);if(!folder)throw Error('Usage: node tests/warped-vowel-compare.cjs local-output-folder [--local-period]');
  console.log(JSON.stringify(run(folder,extra==='--local-period'),null,2));
}
module.exports={reference,metrics,totals,run};
