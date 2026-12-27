'use strict';
const assert=require('node:assert/strict');
const {alternatives,shortCandidate,localMotion,synthFM,synthSourceFilter,knownMetrics}=require('./f0-dynamic-response-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const abs=(x,y)=>Math.abs(1200*Math.log2(x/y));
const variants=['short16','guarded16','short12'];
let n=0;const records=[];
function checkInvariant(a,q){
  for(const k of variants){
    const v=q.series[k];assert.equal(v.length,a.frames.length);
    let num=0;
    v.forEach((p,i)=>{
      const old=a.frames[i];
      assert.equal(p.t,old.t);
      if(!old.f||old.q<.90||old.preSpectralHz||old.gapRecoveryHz)assert.equal(p.f,old.f);
      if(p.f!==old.f){num++;assert.ok(old.f>0&&p.f>0);assert.ok(abs(p.f,old.f)<=(k==='short12'?60:50)+1e-8);}
    });
    assert.equal(num,q.switched[k]);
  }
}
const mock={f:220,q:.96,candidates:[{f:220,q:.97,ms:32},{f:221,q:.955,ms:16},{f:440,q:.99,ms:16},{f:219,q:.88,ms:16}]};
assert.equal(shortCandidate(mock).f,221);
assert.equal(shortCandidate({...mock,candidates:[mock.candidates[2]]}),null);
assert.equal(localMotion([],0),false);
// Independent FM base pitches/rates/extents/phases/noise seed not used to
// choose the initial candidate rule. Include shallow, broad, fast, low/high.
for(const base of [92.5,146.83,311.13,622.25])for(const rate of [3.2,7.3,9.4])for(const extent of [75,260]){
  const spec={base,rate,extent,style:'noisier',phaseOffset:1.17,seed:613,sr:12000};
  const s=synthFM(spec),a=analyzePCM(s.x,s.sr),previous=JSON.stringify(a.frames),q=alternatives(a,s.x,s.sr);
  assert.equal(JSON.stringify(a.frames),previous);checkInvariant(a,q);
  const r=knownMetrics(a,q.series,s.exact,rate);records.push({spec,...r});
  for(const k of variants){
    assert.equal(r[k].coverage,r.old.coverage);
    assert.ok(r[k].octave<=r.old.octave+1,JSON.stringify({spec,k,old:r.old.octave,new:r[k].octave}));
    assert.ok(r[k].mae!==null&&r[k].mae<=r.old.mae+1.5,JSON.stringify({spec,k,old:r.old.mae,new:r[k].mae}));
  }n++;
}
const mean=(a)=>a.reduce((s,x)=>s+x,0)/a.length;
for(const k of variants){
  assert.ok(mean(records.map(x=>x[k].mae))<mean(records.map(x=>x.old.mae)),k+' should improve aggregate known FM');
}
const sr=12000,duration=2.5;
function render(fn,style,seed=123){
  let phase=0,r=seed,pcm=Float32Array.from({length:sr*duration},(_,i)=>{
    const t=i/sr,f=fn(t);phase+=2*Math.PI*(f||220)/sr;r=(1664525*r+1013904223)>>>0;const noise=r/2**32*2-1;
    if(style==='noise')return .15*noise;
    if(!f)return 0;
    if(style==='only2')return .2*Math.sin(phase*2)+.025*Math.sin(phase)+.04*Math.sin(phase*3+.3);
    if(style==='AM')return (.12+.08*Math.sin(2*Math.PI*8*t))*Math.sin(phase)+.07*Math.sin(2*phase+.1)+.01*noise;
    if(style==='evolving')return (.02+.14*(1+Math.sin(2*Math.PI*6*t))/2)*Math.sin(phase)+.16*Math.sin(2*phase+.5)+.1*Math.sin(3*phase)+.02*noise;
    return .2*Math.sin(phase)+.07*Math.sin(2*phase+.2)+.014*noise;
  });return pcm;
}
const controls=[];
for(const base of [55,82.4,110,220,440,880,1760])for(const style of ['base','AM','evolving','only2'])controls.push({name:'steady',base,style,fn:()=>base});
for(const base of [110,220,440,880])for(const change of [200,500,-300])controls.push({name:'glide',base,style:'evolving',fn:t=>base*2**((change*Math.max(0,Math.min(1,(t-.8)/.5)))/1200)});
for(const base of [110,220,440])controls.push({name:'step',base,style:'base',fn:t=>base*(t<1.2?1:2**(3/12))});
for(const base of [110,220,440])controls.push({name:'gap',base,style:'base',fn:t=>t>.9&&t<1.4?null:base});
controls.push({name:'silence',style:'base',fn:()=>null},{name:'noise',style:'noise',fn:()=>null});
const controlResults=[];
for(const c of controls){
  const pcm=render(c.fn,c.style),a=analyzePCM(pcm,sr),q=alternatives(a,pcm,sr);
  checkInvariant(a,q);
  const record={name:c.name,base:c.base,style:c.style};
  for(const k of ['old',...variants]){
    const rows=q.series[k].filter(p=>p.t>=.25&&p.t<=2.25&&p.f>0&&c.fn(p.t)>0);
    const errors=rows.map(p=>abs(p.f,c.fn(p.t)));
    record[k]={mae:errors.length?mean(errors):null,n:errors.length,octave:errors.filter(e=>e>600).length};
  }
  for(const k of variants){
    assert.equal(record[k].n,record.old.n);
    if(record.old.mae!==null){
      assert.ok(record[k].mae<=record.old.mae+3,JSON.stringify({name:c.name,base:c.base,style:c.style,k,old:record.old.mae,new:record[k].mae}));
      assert.ok(record[k].octave<=record.old.octave+1);
    }
  }controlResults.push(record);
}
const sourceFilterResults=[];
for(const [base,rate,extent,vowel] of [[110,8,100,'a'],[110,10,300,'u'],[220,8,300,'i'],[220,10,100,'a'],[440,8,300,'a'],[440,10,300,'u']]){
 const s=synthSourceFilter({base,rate,extent,vowel}),a=analyzePCM(s.x,s.sr),q=alternatives(a,s.x,s.sr);checkInvariant(a,q);
 const r=knownMetrics(a,q.series,s.exact,rate);sourceFilterResults.push(r);
 for(const k of variants){assert.equal(r[k].coverage,r.old.coverage);assert.ok(r[k].mae<=r.old.mae+.5);assert.ok(r[k].octave<=r.old.octave+1)}
}
const groups={known:records,controls:controlResults,sourceFilter:sourceFilterResults};
const summary=Object.fromEntries(Object.entries(groups).map(([g,rows])=>[g,Object.fromEntries(['old',...variants].map(k=>[k,{mae:mean(rows.filter(r=>r[k].mae!==null).map(r=>r[k].mae)),octaves:rows.reduce((s,r)=>s+r[k].octave,0)}]))]));
console.log(JSON.stringify({n,controls:controls.length,sourceFilter:sourceFilterResults.length,summary}));
console.log('PASS temporal-response alternatives: independent FM, steady and nonperiodic controls, no new missing values, bounded candidate changes, no input mutation');
