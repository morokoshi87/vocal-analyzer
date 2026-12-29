'use strict';
// Local, fixed isolated-vowel time transformations. Conditional on detected
// windows; neither independent boundaries nor natural technique/quality truth.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const {parseReference}=require('./pitch-compare.cjs'),{nearest}=require('./quick-live-probe-input.cjs');
const {measureCycles}=require('./periodic-cycle-probe.cjs'),{observations,agreed}=require('./quick-periodic-real-probe.cjs');
const {app}=require('./practice-feedback-material.cjs');
const sourceBlob='932dbcb98cddcf2b8fa88603645e2a377315581b';
const fresh=()=>({recordings:0,multiple:0,single:0,other:0,options:0,speed:0,width:0,speed_joint:0,width_joint:0,both_speed:0,both_speed_joint:0,max_speed_difference_hz:null,max_width_difference_cent:null});
function add(a,ref,out){
 out.recordings++;
 const initial=app.periodicSelect(a);
 if(initial.reason!=='multiple'){out[initial.range?'single':'other']++;return}
 assert.equal(initial.range,null);out.multiple++;
 const options=app.periodicOptions(a),before=JSON.stringify(a.periodicMotion),frames=a.frames;
 let both=0,bothJoint=0;
 for(const q of options){
  assert.deepEqual(app.periodicSelect(a,q.index),q);
  const event=a.periodicMotion[q.index],detail={event_index:q.index,...measureCycles(a.frames,event)};
  const snap=app.periodic({...a,periodicCycleDetail:detail},q.range);
  assert.ok(snap);out.options++;
  const supported=app.periodicSupported(snap,'rate'),width=app.periodicSupported(snap,'width'),bases=[snap.crest,snap.trough];
  out.speed+=+supported;out.width+=+width;both+=+supported;
  const refs=ref.map(f=>observations(measureCycles(f,event),event));
  if(supported&&agreed(refs[0].speed,refs[1].speed,.2)){
   out.speed_joint++;bothJoint++;
   out.max_speed_difference_hz=Math.max(out.max_speed_difference_hz??0,...refs.flatMap(r=>r.speed.map((v,i)=>Math.abs(v-bases[i].rate_hz))));
  }
  if(width&&agreed(refs[0].width,refs[1].width,10)){
   out.width_joint++;
   out.max_width_difference_cent=Math.max(out.max_width_difference_cent??0,...refs.flatMap(r=>r.width.map((v,i)=>Math.abs(v-bases[i].observed_width_cent))));
  }
 }
 out.both_speed+=+(options.length>=2&&both===options.length);
 out.both_speed_joint+=+(options.length>=2&&bothJoint===options.length);
 assert.equal(a.frames,frames);assert.equal(JSON.stringify(a.periodicMotion),before);
 assert.equal(app.periodicSelect(a).reason,'multiple');
}
function run(dir,source){
 const raw=fs.readFileSync(source),sha=crypto.createHash('sha1').update('blob '+raw.length+'\0').update(raw).digest('hex');
 assert.equal(sha,sourceBlob);
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
 assert.equal(manifest.source_blob,sourceBlob);assert.equal(manifest.conditions.length,64);
 const verified=name=>{
  const p=path.join(dir,name);assert.equal(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),manifest.artifacts[name]);return p;
 };
 const groups={};
 for(const [lo,hi] of [[110,140],[140,180],[180,220],[220,280]]){
  const input=r=>{
   const id=[lo,hi,r,150].join('-');assert.equal(manifest.conditions.filter(c=>c.id===id&&c.rate===r&&c.extent===150).length,1);
   const {x,sr}=readWav(verified(id+'-mic.wav'));assert.ok(Math.abs(x.length/sr-1.6)<=1/sr);
   const refs=['direct','masked'].map(k=>parseReference(fs.readFileSync(verified(id+'-'+k+'.csv'),'utf8')).map(p=>[p.t,p.f]));
   return {x,sr,refs};
  };
  for(const [r1,r2] of [[4,5.5],[5.5,8]]){
   const first=input(r1),second=input(r2);assert.equal(first.sr,second.sr);
   for(const gap of [0,.4])for(const gain of [1,8]){
    const sr=first.sr,offset=first.x.length+Math.round(gap*sr),x=new Float32Array(offset+second.x.length);
    x.set(first.x);x.set(second.x,offset);for(let i=0;i<x.length;i++){x[i]*=gain;assert.ok(Number.isFinite(x[i])&&Math.abs(x[i])<=1)}
    const a=analyzePCM(x,sr),refs=first.refs.map((r,i)=>{
     const series=r.concat(second.refs[i].map(([t,f])=>[t+offset/sr,f]));
     return a.frames.map(p=>({t:p.t,f:nearest(series,p.t)}));
    });
    add(a,refs,groups[[r1,r2,gap,gain].join('/') ]??=fresh());
   }
  }
 }
 return {scope:'fixed single isolated vowel; two derived time transforms; same detected candidate windows and cycle computation on EGG direct/masked',groups};
}
if(require.main===module)try{
 if(process.argv.length!==4)throw Error('Usage: node quick-periodic-range-reference-probe.cjs balanced-dir fixed-source.wav');
 console.log(JSON.stringify(run(...process.argv.slice(2)),null,2));
}catch{console.error('Fixed isolated-vowel diagnostic failed');process.exitCode=1}
module.exports={fresh,add,run};
