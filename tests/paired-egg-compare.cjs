'use strict';
// Compare identical transformed microphone/EGG intervals, controlled by
// the EGG-only selection. Source audio and per-frame data remain local.
const fs=require('node:fs'),path=require('node:path');
const {readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{parseReference}=require('./pitch-compare.cjs');
const {alternatives,compareReference,combine}=require('./f0-dynamic-response-probe.cjs'),{periodAlternatives}=require('./local-period-probe.cjs');
const labels=['short16','guarded16','short12','local1','local2','localWarp','curvatureWarp'];
function run(dir,{sensitivity=.005,gain=1}={}){
  if(![.0025,.005,.008].includes(sensitivity)||!Number.isFinite(gain)||gain<=0||gain>16)throw Error("Invalid diagnostic sensitivity/gain");
  const input=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),rows=[];
  for(const item of input.conditions){
    const {x:raw,sr}=readWav(path.join(dir,item.id+'-mic.wav')),x=gain===1?raw:Float32Array.from(raw,v=>gain*v);
    if(x.some(v=>Math.abs(v)>1))throw Error('Fixed diagnostic gain would clip');
    const a=analyzePCM(x,sr,sensitivity);
    const s={...alternatives(a,x,sr).series,...periodAlternatives(a,x,sr).series};
    const r={id:item.id,rate:item.rate,extent:item.extent,region:item.region,n:item.n,support:{}};
    for(const tag of ['direct','masked']){
      const ref=parseReference(fs.readFileSync(path.join(dir,item.id+'-'+tag+'.csv'),'utf8'));
      r[tag]=compareReference(a,s,ref,labels);r.support[tag]=ref.filter(p=>p.f>0).length;
    }
    rows.push(r);
  }
  const groups=[['all',rows],['control',rows.filter(r=>r.rate===0)],['fast',rows.filter(r=>r.rate>=8)]];
  for(const r of input.selected_regions)groups.push([`${r.lo}-${r.hi}`,rows.filter(x=>x.region.lo===r.lo)]);
  return {measurement:'paired-egg-warp-reference-v1',sensitivity,gain,regions:input.selected_regions.length,conditions:rows.length,
    groups:Object.fromEntries(groups.map(([k,g])=>[k,Object.fromEntries(['direct','masked'].map(tag=>[tag,{reference_support:g.reduce((s,r)=>s+r.support[tag],0),points:g.reduce((s,r)=>s+r.n,0),...combine(g.map(r=>r[tag]),labels)}]))])),rows};
}
if(require.main===module){
  const [dir,...args]=process.argv.slice(2),options={};
  if(!dir||args.length%2)throw Error('Usage: node tests/paired-egg-compare.cjs local-output-directory [--gain 8] [--sensitivity .0025]');
  for(let i=0;i<args.length;i+=2){if(!['--gain','--sensitivity'].includes(args[i]))throw Error('Invalid option');options[args[i].slice(2)]=Number(args[i+1])}
  console.log(JSON.stringify(run(dir,options),null,2));
}
module.exports={run};
