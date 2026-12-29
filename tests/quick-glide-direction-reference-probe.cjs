'use strict';
// Fixed isolated-exercise references, NOT natural glide or quality truth.
// Reference samples never choose a cue or the measurement interval.
// Emit aggregates only; no recordings or per-frame sequences are published.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const {app}=require('./practice-feedback-material.cjs'),{readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const {parseReference}=require('./pitch-compare.cjs'),{measureTargetPractice}=require('./target-practice-probe.cjs');
const {filesFor,referencesFor,readResampled,nearest,voiced,dist}=require('./quick-live-probe-input.cjs'),{strict}=require('./quick-residual-support-probe.cjs');
const {DIGESTS}=require('./quick-glide-gap-endpoint-probe.cjs');
const midi=f=>69+12*Math.log2(f/440),hz=m=>440*2**((m-69)/12),note=m=>['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][((m%12)+12)%12]+(Math.floor(m/12)-1);
const freshCue=()=>({count:0,selectedRefKnown:0,selectedRefUnknown:0,pairRefKnown:0,pairRefUnknown:0,wrongSign:0,referenceBelowGuard:0,referenceWrongEdgeRelation:0,referenceRelationSignWrong:0,referenceRelationUnder50:0,referenceWide:0,maxReferenceWidth:null,maxRelationDifference:null,maxDifference:null});
const fresh=()=>({recordings:0,selected:0,pathSupported:0,goals:0,distinct:0,endsBoth:0,widthStableBoth:0,cue:0,noCue:0,supported:freshCue(),held:freshCue()});
const good=e=>!!e?.measured&&!e.uncertain;
function analyzeOne(pcm,rate,refProvider,first,second,out,offsets=[-1,0,1]){
 const analysis=analyzePCM(pcm,rate,.005),selection=app.glideSelect(analysis),snapshot=app.glideSnap(analysis,selection),windows=app.glideWindows(analysis,selection);
 const refs=analysis.frames.map(p=>({t:p.t,f:refProvider(p.t)}));
 const pathSupported=!!snapshot&&!snapshot.warning&&snapshot.status==='measured';
 out.recordings++;out.selected+=+!!selection.range;out.pathSupported+=+pathSupported;
 const before=JSON.stringify(analysis);
 for(const x of offsets)for(const y of offsets){
  out.goals++;
  const n1=first+x,n2=second+y;if(n1===n2)continue;out.distinct++;
  const plan=Object.freeze({first_note:note(n1),second_note:note(n2)}),endpoints=app.glideEnds(analysis,selection,plan);
  if(endpoints?.every(good)){out.endsBoth++;out.widthStableBoth+=+endpoints.every(e=>e.width_cent<=50);}
  // Explicit hypothetical recorded-before plan; not a claim the real
  // singer chose these notes. Original UI uses the actual trial object.
  const context={analysis,selection,plan,recordedPlan:plan};
  const cue=app.glideCue(snapshot,endpoints,context),action=app.glideAction(snapshot,endpoints,context);
  if(!cue){out.noCue++;assert.doesNotMatch(action.text,/今回より[高低]い音/);continue}
  assert.ok(action.text.includes(cue.note)&&action.text.includes('今回より'+cue.direction+'音'));
  assert.equal(cue.pathSupported,pathSupported);
  if(!cue.pathSupported)assert.match(action.outcome,/時間は保留/);
  assert.equal(app.glideCue(snapshot,endpoints,{...context,captureIssue:'録音異常'}),null);
  assert.equal(app.glideCue(snapshot,endpoints,{...context,recordedPlan:{...plan}}),null);
  const c=out[cue.pathSupported?'supported':'held'];out.cue++;c.count++;
  const ref=endpoints.map((e,i)=>measureTargetPractice(refs,{...windows[i],target_hz:e.target_hz,hop_s:analysis.hopSamples/analysis.sampleRate,intent:'unspecified'}).whole);
  const ok=r=>r.status==='measured'&&r.coverage_pct>=80;
  const selected=ref[cue.index],edge=endpoints[cue.index],limit=cue.pathSupported?50:100;
  if(ok(selected)){
   c.selectedRefKnown++;const d=selected.signed_median_cent;
   c.maxDifference=Math.max(c.maxDifference??0,Math.abs(d-edge.center_cent));
   c.wrongSign+=+(Math.sign(d)!==Math.sign(edge.center_cent));c.referenceBelowGuard+=+(Math.abs(d)<limit);
  }else c.selectedRefUnknown++;
  if(ref.every(ok)){
   c.pairRefKnown++;
   const goal=1200*Math.log2(endpoints[1].target_hz/endpoints[0].target_hz);
   const observed=goal+ref[1].signed_median_cent-ref[0].signed_median_cent;
   c.referenceWrongEdgeRelation+=+(Math.sign(observed)!==Math.sign(goal)||Math.abs(observed)<50);
   c.referenceRelationSignWrong+=+(Math.sign(observed)!==Math.sign(goal));c.referenceRelationUnder50+=+(Math.abs(observed)<50);
   c.maxRelationDifference=Math.max(c.maxRelationDifference??0,Math.abs(observed-(goal+endpoints[1].center_cent-endpoints[0].center_cent)));
   c.referenceWide+=+ref.some(v=>v.spread90_cent>50);c.maxReferenceWidth=Math.max(c.maxReferenceWidth??0,...ref.map(v=>v.spread90_cent));
  }else c.pairRefUnknown++;
 }
 assert.equal(JSON.stringify(analysis),before);
}
function egg(dir){
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')),cases=manifest.conditions,expected=[];
 for(const [lo,hi] of [[110,140],[140,180],[180,220],[220,280]])for(const extent of [85,235,430])for(const duration of [.18,.34])for(const kind of ['interior_up','interior_down'])expected.push(lo+'-'+hi+'-'+kind+'-'+extent+'-'+duration);
 assert.deepEqual(cases.map(c=>c.id).sort(),expected.sort());
 const out={};
 for(const c of cases){
  assert.ok(c.kind==='interior_up'&&c.sign===1||c.kind==='interior_down'&&c.sign===-1);
  assert.equal(c.id,c.region.lo+'-'+c.region.hi+'-'+c.kind+'-'+c.extent+'-'+Number((c.end_s-c.start_s).toFixed(2)));
  const f=path.join(dir,c.id),{x:raw,sr}=readWav(f+'-mic.wav'),
   r1=parseReference(fs.readFileSync(f+'-direct.csv','utf8')).map(p=>[p.t,p.f]),r2=parseReference(fs.readFileSync(f+'-masked.csv','utf8')).map(p=>[p.t,p.f]);
  const center=Math.sqrt(c.region.lo*c.region.hi),first=Math.round(midi(center)-c.sign*c.extent/200),second=Math.round(midi(center)+c.sign*c.extent/200);
  for(const gain of [1,8]){
   const pcm=Float32Array.from(raw,v=>v*gain);assert.ok(!pcm.some(v=>Math.abs(v)>1));
   analyzeOne(pcm,sr,t=>strict(r1,r2,t),first,second,out[gain+'/'+c.extent]??=fresh());
  }
 }
 return out;
}
function vqs(dir1,dir2,lowDir=null){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'va-glide-dir-')),files=[];
 try{
  const specs=[],sources=[];
  if(lowDir){
   // Fixed separate low-register/mother-vowel holdout: all 16 normal
   // phonation exercises in the already pinned 48-member PDM subset.
   const low=filesFor([dir1,dir2,lowDir]).filter(x=>x.group==='low'&&path.basename(x.file).includes('_normal_'));
   assert.equal(low.length,16);
   for(const x of low){const id=path.basename(x.file,'.wav');sources.push({file:x.file,id,p:id.split('_')[0]})}
  }else for(let j=1;j<=8;j++)for(const p of ['c1','e1']){
   const id=p+'_a_normal_S'+j,file=path.resolve(j<=4?dir1:dir2,id+'.wav');
   assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),DIGESTS[id]);
   sources.push({file,id,p});
  }
  for(const {file,id,p} of sources)for(const sign of [-1,1]){
   const dest=path.join(temp,id+'_'+sign+'.wav');specs.push([file,dest,sign]);files.push({file:dest,p,sign});
  }
  const code=`import json,sys,importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("transform",Path(sys.argv[1]))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
for src,dest,sign in json.load(sys.stdin):m.transform(Path(src),Path(dest),sign*235,.30)`;
  execFileSync('python',['-c',code,path.join(__dirname,'glide-review-calibration.py')],{input:JSON.stringify(specs),encoding:'utf8'});
  files.sort((a,b)=>a.file.localeCompare(b.file));const references=referencesFor(files),out={};
  for(let i=0;i<files.length;i++){
   const c=files[i],nominal={c1:60,e1:64,c:48,g:55}[c.p],first=nominal-c.sign,second=nominal+c.sign;
   for(const rate of [44100,48000]){
    analyzeOne(readResampled(c.file,rate),rate,t=>strict(references[2*i],references[2*i+1],t),first,second,out[rate+'/'+c.p]??=fresh());
   }
  }
  return out;
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
}
if(require.main===module){
 const [mode,...args]=process.argv.slice(2);
 if(mode==='--egg'&&args.length===1)console.log(JSON.stringify(egg(args[0]),null,2));
 else if(mode==='--vqs'&&args.length===2)console.log(JSON.stringify(vqs(...args),null,2));
 else if(mode==='--vqs-low'&&args.length===3)console.log(JSON.stringify(vqs(...args),null,2));
 else throw Error('Expected --egg <fixed transform dir>, --vqs <two fixed VQS dirs>, or --vqs-low <three fixed VQS dirs>');
}
module.exports={analyzeOne,fresh};
