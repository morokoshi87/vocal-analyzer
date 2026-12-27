'use strict';
const assert=require('node:assert/strict'),{periodAlternatives,estimate,localShape,straighten}=require('./local-period-probe.cjs');
const {synthFM,synthSourceFilter,knownMetrics}=require('./f0-dynamic-response-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const {reference,metrics}=require('./warped-vowel-compare.cjs');
const cents=(a,b)=>Math.abs(1200*Math.log2(a/b)),labels=['local1','local2','localWarp','curvatureWarp'];
function invariant(a,q){
  for(const k of labels){
    const rows=q.series[k];assert.equal(rows.length,a.frames.length);let n=0;
    rows.forEach((r,i)=>{
      const p=a.frames[i];assert.equal(r.t,p.t);assert.equal(Boolean(r.f),Boolean(p.f));
      if(!(p.f>=100&&p.f<=1000&&p.q>=.90&&!p.gapRecoveryHz&&!p.preSpectralHz))assert.equal(r.f,p.f);
      if(r.f!==p.f){n++;assert.ok(cents(r.f,p.f)<=50+1e-8)}
    });assert.equal(n,q.changed[k]);
  }
}
const sr=12000;
const pure=Float32Array.from({length:sr},(_,i)=>.2*Math.sin(2*Math.PI*220*i/sr));
assert.ok(cents(estimate(pure,sr,6000,223,2).f,220)<1);
assert.equal(estimate(pure,sr,0,220,2),null);
assert.equal(estimate(new Float32Array(sr),sr,6000,220,2),null);
assert.equal(localShape([],0),null);
assert.equal(straighten(pure,sr,0,220,{k:0,j:0}),null);
const rows=[];
for(const base of [120,246.94,493.88])for(const rate of [4.3,8.5,9.7])for(const extent of [60,270]){
  const s=synthSourceFilter({base,rate,extent,vowel:'i',seed:139,phaseOffset:1.45}),a=analyzePCM(s.x,s.sr),snapshot=JSON.stringify(a.frames),q=periodAlternatives(a,s.x,s.sr);
  invariant(a,q);assert.equal(JSON.stringify(a.frames),snapshot);
  const r=knownMetrics(a,{old:a.frames,...q.series},s.exact,rate);rows.push({extent,...r});
}
const mean=x=>x.reduce((s,v)=>s+v,0)/x.length;
const shared=rows.filter(r=>r.old.width!==null&&r.localWarp.width!==null);
assert.ok(shared.length>=15);
assert.ok(mean(shared.map(r=>Math.abs(r.localWarp.width-r.extent)))<mean(shared.map(r=>Math.abs(r.old.width-r.extent))));
for(const s of [synthFM({base:220,rate:4,extent:0,style:'noisier'}),{x:new Float32Array(sr*2),sr}, {x:Float32Array.from({length:sr*2},(_,i)=>i>sr*.9&&i<sr*1.2?0:.2*Math.sin(2*Math.PI*(i<sr?220:110)*i/sr)),sr}]){
  const a=analyzePCM(s.x,s.sr),q=periodAlternatives(a,s.x,s.sr);invariant(a,q);
}
const c=1200*Math.log2(220),q={time_s:[0,1,2,3],source_ref_cent:[[c,c,c,c],[c,c,c,c]],phase:.73,rate_hz:8,extent_cent:150};
assert.equal(reference(q,-.01),null);
const series=Array.from({length:301},(_,i)=>{const t=i/100;return {t,f:220*2**((75*Math.sin(2*Math.PI*8*t+.73))/1200)}});
const out=metrics(q,{old:series}).old;
assert.ok(out.mae<1e-9&&out.width_error<1e-8&&out.over600===0);
series[100].f=null;
const missing=metrics(q,{old:series}).old;assert.equal(missing.width,null);assert.equal(missing.voiced,out.voiced-1);
console.log('PASS local period probe: bounded no-missing changes, independent source-filter FM width, negative controls, analytic relative-reference metrics');
// End-to-end paired comparator accepts local generated PCM and an independent
// known reference with the same time grid; no fixtures from downloaded audio.
{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{run}=require('./paired-egg-compare.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pair-test-'));
  try{
    const extent=150,rate=8,s=synthFM({base:220,rate,extent,sr,duration:1.6});
    const b=Buffer.alloc(44+2*s.x.length);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
    b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(sr,24);b.writeUInt32LE(2*sr,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(s.x.length*2,40);
    for(let i=0;i<s.x.length;i++)b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,s.x[i]))*32767),44+i*2);
    const id='180-240-8-150',region={lo:180,hi:240};
    fs.writeFileSync(path.join(dir,id+'-mic.wav'),b);
    const csv='time_s,f0_hz\n'+Array.from({length:121},(_,i)=>{const t=(i+20)/100;return t+','+s.exact(t)}).join('\n')+'\n';
    for(const tag of ['direct','masked'])fs.writeFileSync(path.join(dir,id+'-'+tag+'.csv'),csv);
    fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({selected_regions:[region],conditions:[{id,rate,extent,region,n:121}]}));
    const r=run(dir);assert.equal(r.conditions,1);assert.equal(r.groups.fast.direct.reference_support,121);
    assert.ok(r.groups.fast.direct.curvatureWarp.voiced>100);
    assert.equal(r.groups.control.direct.reference_support,0);
    assert.equal(r.groups.fast.direct.curvatureWarp.voiced,r.groups.fast.masked.curvatureWarp.voiced);
    const p=require('./periodic-practice-probe.cjs').pairedGrid(dir);
    assert.equal(p.conditions,1);const m=p.rows[0].fixed.crest_to_crest;
    assert.ok(m.matched>4);assert.equal(m.width_deferred,m.app_cycles);
    assert.ok(m.rate_label_agree>=m.matched-1);
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
console.log('PASS paired comparator: local PCM, known independent F0, support counts and empty groups');
