'use strict';
// Aggregate-only width disagreement diagnosis. A jointly supported Praat
// comparison is not physical pitch truth, and neither spread nor tails are
// singing quality. Same explicitly selected range; no target-fitting crop.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {voiced,dist,referencesFor,readResampled}=require('./quick-live-probe-input.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const {loadFiles}=require('./proutskova-c4-probe.cjs');
const {quick,strict,supportedComparison}=require('./quick-residual-support-probe.cjs');
const hz=m=>440*2**((m-69)/12);
// Reproduce the weighted cell rule independently, for alternate quantiles
// only. Use the same interval and cap each cell at the nominal hop.
function weighted(frames,r,hop){
 const out=[];
 for(let i=0;i<frames.length;i++){
  const p=frames[i],prev=frames[i-1],next=frames[i+1];
  if(!voiced(p.f))continue;
  const lo=Math.max(r.start_s,p.t-hop/2,prev?(prev.t+p.t)/2:-Infinity),
   hi=Math.min(r.end_s,p.t+hop/2,next?(next.t+p.t)/2:Infinity);
  if(hi>lo)out.push({c:1200*Math.log2(p.f),w:hi-lo});
 }
 out.sort((a,b)=>a.c-b.c);const weight=out.reduce((s,p)=>s+p.w,0);
 const q=p=>{if(!weight)return null;let z=0;
  for(let i=0;i<out.length;i++){z+=out[i].w;if(Math.abs(z-p*weight)<1e-9&&i+1<out.length)return (out[i].c+out[i+1].c)/2;if(z>=p*weight)return out[i].c}
  return out.at(-1).c};
 return {count:out.length,coverage:weight/r.duration_s*100,outer:weight?q(.95)-q(.05):null,inner:weight?q(.9)-q(.1):null};
}
const fresh=()=>({recordings:0,supported:0,reference:0,outerMismatch50:0,outerMismatch100:0,innerMismatch50:0,
 outerMismatchMax:null,innerMismatchMax:null,mismatchJointReference:0,mismatchJointStill50:0,mismatchJointMax:null,
 mismatchTrimReference:0,mismatchTrimStill50:0,mismatchTrimMax:null,mismatchAppTailOver50:0,mismatchRefTailOver50:0,
 mismatchKnownFrames:0,mismatchKnownOver50:0,mismatchKnownOver100:0,mismatchKnownOver600:0,mismatchUnknownAppFrames:0,
 mismatchCommonCovered:0,mismatchAppLowQ:0,mismatchErrorLowQ:0,
 flags:Object.fromEntries([25,50,75,100].map(v=>[v,{held:0,mismatchHeld:0,otherHeld:0}]))});
function compare(x,rate,gate,r1,r2,target,o){
 const analysis=analyzePCM(x,rate,gate),q=quick(analysis,target);o.recordings++;
 if(!q.supported)return;o.supported++;
 const refComparison=supportedComparison(analysis,q,r1,r2,target);
 if(!refComparison)return;o.reference++;
 const frames=analysis.frames,rf=frames.map(p=>({t:p.t,f:strict(r1,r2,p.t)})),hop=analysis.hopSamples/analysis.sampleRate;
 const app=weighted(frames,q.r,hop),ref=weighted(rf,q.r,hop);
 assert.ok(Math.abs(app.outer-q.selected.width_cent)<1e-7);
 assert.ok(Math.abs(refComparison.width-Math.abs(app.outer-ref.outer))<1e-7);
 const difference=refComparison.width,inner=Math.abs(app.inner-ref.inner),bad=difference>50;
 o.outerMismatch50+=+bad;o.outerMismatch100+=+(difference>100);o.innerMismatch50+=+(inner>50);
 o.outerMismatchMax=Math.max(o.outerMismatchMax??0,difference);o.innerMismatchMax=Math.max(o.innerMismatchMax??0,inner);
 for(const [k,g] of Object.entries(o.flags)){if(app.outer-app.inner>Number(k)){g.held++;g.mismatchHeld+=+bad;g.otherHeld+=+!bad}}
 if(!bad)return;
 o.mismatchAppTailOver50+=+(app.outer-app.inner>50);o.mismatchRefTailOver50+=+(ref.outer-ref.inner>50);
 // Restrict both to identical observed time cells, rather than silently
 // treating one side's missing points as correct/incorrect.
 const aj=frames.map((p,i)=>({...p,f:voiced(rf[i].f)?p.f:null})),rj=rf.map((p,i)=>({...p,f:voiced(frames[i].f)?p.f:null}));
 const aw=weighted(aj,q.r,hop),rw=weighted(rj,q.r,hop);assert.ok(Math.abs(aw.coverage-rw.coverage)<1e-8);
 if(aw.coverage>=80&&aw.count>=5){
  o.mismatchJointReference++;const e=Math.abs(aw.outer-rw.outer);o.mismatchJointStill50+=+(e>50);o.mismatchJointMax=Math.max(o.mismatchJointMax??0,e);
 }
 if(q.r.duration_s>=.7){
  const trim={start_s:q.r.start_s+.15,end_s:q.r.end_s-.15,duration_s:q.r.duration_s-.3},
   a=weighted(frames,trim,hop),b=weighted(rf,trim,hop);
  if(a.coverage>=80&&b.coverage>=80&&a.count>=5&&b.count>=5){
   const e=Math.abs(a.outer-b.outer);o.mismatchTrimReference++;o.mismatchTrimStill50+=+(e>50);o.mismatchTrimMax=Math.max(o.mismatchTrimMax??0,e);
  }
 }
 for(let i=0;i<frames.length;i++){
  const p=frames[i],v=rf[i].f;if(p.t<q.r.start_s||p.t>=q.r.end_s||!voiced(p.f))continue;
  if(!voiced(v)){o.mismatchUnknownAppFrames++;continue}
  o.mismatchKnownFrames++;const e=dist(p.f,v);
  o.mismatchKnownOver50+=+(e>50);o.mismatchKnownOver100+=+(e>100);o.mismatchKnownOver600+=+(e>=600);
  o.mismatchAppLowQ+=+(p.q<.95);o.mismatchErrorLowQ+=+(e>50&&p.q<.95);
 }
 o.mismatchCommonCovered+=+(aw.coverage>=80);
}
function run(files,variants){
 const refs=referencesFor(files),groups=new Map();
 for(let i=0;i<files.length;i++){
  const f=files[i],target=f.device==='nd'?hz(60):hz(path.basename(f.file).startsWith('g1_')?67:69);
  for(const [rate,gain,gate] of variants){
   const x=readResampled(f.file,rate),y=gain===1?x:Float32Array.from(x,v=>v*gain);
   if(y.some(v=>!Number.isFinite(v)||Math.abs(v)>1))throw Error('Fixed gain clips');
   const k=[f.device??'high',rate,gain,gate].join('/');if(!groups.has(k))groups.set(k,fresh());
   compare(y,rate,gate,refs[2*i],refs[2*i+1],target,groups.get(k));
  }
 }
 for(const [key,g] of groups)console.log(JSON.stringify({key,...g}));
}
function high(dir){
 const actual=fs.readdirSync(dir).filter(f=>f.endsWith('.wav')).sort(),expected=[1,2,3,4,5,6,7,8,10].flatMap(n=>['g1','a1'].flatMap(p=>['o','u'].flatMap(v=>['breathy','normal','pressed'].map(m=>p+'_'+v+'_'+m+'_S'+n+'.wav')))).sort();
 assert.deepEqual(actual,expected);return actual.map(f=>({file:path.resolve(dir,f)}));
}
if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--nd'&&args.length===1)run(loadFiles(args[0]).filter(f=>f.device==='nd'),[[44100,8,.005]]);
 else if(mode==='--high'&&args.length===1)run(high(args[0]),[[44100,1,.005],[44100,1,.0025],[48000,1,.005],[48000,1,.0025]]);
 else throw Error('Expected fixed local --nd C4 or --high VQS dir');
}
module.exports={weighted,compare,fresh};
