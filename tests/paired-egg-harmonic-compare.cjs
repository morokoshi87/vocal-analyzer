'use strict';
// Local aggregate comparison. No frame trajectories or source audio output.
const fs=require('node:fs'),path=require('node:path'),{readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{alignMutual,parseReference}=require('./pitch-compare.cjs'),{proposals,counts,options}=require('./higher-harmonic-selection-probe.cjs');
const dist=(a,b)=>Math.abs(1200*Math.log2(a/b));
function compare(folder){
 const manifest=JSON.parse(fs.readFileSync(path.join(folder,'manifest.json'),'utf8')),groups={};
 if(!Array.isArray(manifest.conditions)||manifest.conditions.length>1000)throw Error('Invalid manifest');
 for(const c of manifest.conditions){
  if(!/^[0-9]+-[0-9]+-h[357]-w(?:0\.0|0\.85|0\.97)$/.test(c.id)||![0,.85,.97].includes(c.weight))throw Error('Invalid local condition');
  const {x,sr}=readWav(path.join(folder,c.id+'.wav')),a=analyzePCM(x,sr),r=parseReference(fs.readFileSync(path.join(folder,c.id+'.csv'),'utf8'));
  const refs=new Map(alignMutual(a.frames,r).filter(p=>a.frames[p.i].t>=.55&&a.frames[p.i].t<=1.05).map(p=>[p.i,r[p.j].f]));
  const p=proposals(x,sr,a.frames,options.at(-1)),v=counts(a.frames,refs,p),g=groups[c.weight]??={conditions:0,events:0,physical_reference_warning_common:0,physical_reference_warning_old_outside50:0,physical_reference_warning_old_inside50:0,warning_candidate_median_within50:0};
  g.conditions++;g.events+=a.higherHarmonicAlternatives.events.length;
  for(const [k,z] of Object.entries(v))g[k]=(g[k]||0)+z;
  for(const [i,f] of refs){if(!(f>0&&a.frames[i].f>0))continue;const step=a.frames[i];
   const event=a.higherHarmonicAlternatives.events.find(e=>e.start_s<=step.t&&e.end_s>=step.t);
   if(!event)continue;
   g.physical_reference_warning_common++;
   if(dist(step.f,f)>50)g.physical_reference_warning_old_outside50++;else g.physical_reference_warning_old_inside50++;
   if(dist(event.alternative_candidate_hz,f)<=50)g.warning_candidate_median_within50++;
  }
 }
 return {kind:'filtered-acoustic-with-unchanged-egg-period-reference',groups};
}
if(require.main===module){if(process.argv.length!==3)throw Error('Expected local diagnostic folder');console.log(JSON.stringify(compare(process.argv[2]),null,2))}
module.exports={compare};
