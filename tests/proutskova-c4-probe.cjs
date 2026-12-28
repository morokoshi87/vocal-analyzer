'use strict';
// Research-only noncommercial reference comparison on the fixed author's
// C4 isolated-vowel collection. Different device clips have unequal trim;
// compare within-recording references, not frame alignment between devices.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {html,voiced,dist,note,nearest,referencesFor,displaySupports,readResampled,liveProbe}=require('./quick-live-probe-input.cjs');
const {analyzePCM}=require('./reanalyze.cjs'),{measureTargetPractice}=require('./target-practice-probe.cjs');
const between=(a,b)=>{const x=html.indexOf(a),y=html.indexOf(b,x+1);if(x<0||y<=x)throw Error('App boundary');return html.slice(x,y)};
const {suggest,snapshot,allowHigh}=new Function([
 between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),
 between('// BEGIN CLIP TARGET SNAPSHOT','// END CLIP TARGET SNAPSHOT'),between('// BEGIN QUICK PRACTICE SUPPORT','// END QUICK PRACTICE SUPPORT'),
 'return {suggest:quickDetectedRange,snapshot:clipTargetSnapshot,allowHigh:quickCanRetryHigh}'
].join('\n'))();
const target=440*2**(-9/12),modes=['breathy','neutral','flow','pressed'],vowels=['A','E','I','O','U','OE','UE','AE','Y'];
function validManifest(m){
 const files=m?.files;
 if(!Array.isArray(files)||files.length!==103)throw Error('Expected fixed 103 microphone clips');
 if(files.some(f=>!['nd','olympus'].includes(f.device)||!/^\d{4}$/.test(f.take)||f.file!==f.device+'-'+f.take+'.wav'||f.nominal_note!=='C4'||!modes.includes(f.mode)||!vowels.includes(f.vowel)||!Number.isFinite(f.duration_s)||f.duration_s<1||f.duration_s>6||!/^[a-f0-9]{64}$/.test(f.sha256)))throw Error('Unexpected isolated exercise manifest');
 if(new Set(files.map(f=>f.file)).size!==103||new Set(files.map(f=>f.take)).size!==54||files.filter(f=>f.device==='nd').length!==52)throw Error('Unexpected fixed collection');
 const byTake=new Map();
 for(const f of files){
  if(byTake.has(f.take)&&byTake.get(f.take)!==f.mode+'/'+f.vowel)throw Error('Inconsistent take label');
  byTake.set(f.take,f.mode+'/'+f.vowel);
 }
 return files;
}
function median(xs){
 if(!xs.length)return null;
 xs=[...xs].sort((a,b)=>a-b);const n=xs.length;return n%2?xs[n>>1]:(xs[n/2-1]+xs[n/2])/2;
}
function quant(xs){
 if(!xs.length)return {mean:null,p95:null,max:null};
 xs=[...xs].sort((a,b)=>a-b);
 return {mean:xs.reduce((s,x)=>s+x,0)/xs.length,p95:xs[Math.ceil(xs.length*.95)-1],max:xs.at(-1)};
}
function stats(){return {frames:0,reference:0,referenceUnknown:0,joint:0,large:0,sameNote:0,onlyRef:0,displayUnknown:0,error:[]}}
function point(s,f,q60,q90){
 s.frames++;
 if(!voiced(q60)||!voiced(q90)||dist(q60,q90)>50){
  s.referenceUnknown++;if(voiced(f))s.displayUnknown++;return;
 }
 s.reference++;
 if(!voiced(f)){s.onlyRef++;return}
 const e=dist(f,q60);s.joint++;s.error.push(e);if(e>=600)s.large++;if(note(f)===note(q60))s.sameNote++;
}
function merge(s,q){
 if(!Array.isArray(s?.error)||!Array.isArray(q?.error))throw Error('Invalid reference aggregate');
 for(const k of Object.keys(s))if(k==='error'){for(const e of q.error)s.error.push(e)}else s[k]+=q[k];
}
function groupStats(){
 return {files:0,whole:0,proposed:0,selected:0,highEligible:0,heldReasons:{},offline:stats(),liveAll:stats(),live95:stats(),selectedFrames:stats(),selectedCenterErrors:[]};
}
function addCase(g,r){
 g.files++;g.whole+=r.q.whole;g.proposed+=r.q.proposed;g.selected+=r.q.supported;g.highEligible+=r.q.highEligible;
 if(!r.q.supported)g.heldReasons[r.q.reason]=(g.heldReasons[r.q.reason]||0)+1;
 for(const k in r.tables)merge(g[k],r.tables[k]);
 if(r.selectedRefCent!==null)g.selectedCenterErrors.push(Math.abs(r.selectedRefCent-r.q.center));
}
function take(a,r){
 a.targetPractice=measureTargetPractice(a.frames,{...r,target_hz:target,intent:'direct',hop_s:a.hopSamples/a.sampleRate});
 return snapshot(a,r);
}
function doQuick(a){
 const r={start_s:0,end_s:a.duration,duration_s:a.duration},whole=take(a,r),p=suggest(a,whole);
 const selected=p?take(a,p):whole;
 const supported=s=>!!s?.measured&&!s.uncertain;
 return {whole:supported(whole),proposed:!!p,supported:supported(selected),center:supported(selected)?selected.center_cent:null,
  highEligible:allowHigh(a,whole,p),reason:selected?.warning||'',scope:p||r};
}
function run(x,rate,gate,ref60,ref90){
 const a=analyzePCM(x,rate,gate,true,false),q=doQuick(a),live=liveProbe(gate),N=8192,hop=Math.round(rate*.02);
 const lo=x.length/rate/2-.4,hi=x.length/rate/2+.4;
 const tables={offline:stats(),liveAll:stats(),live95:stats(),selectedFrames:stats()};
 const referenceHz=[],appHz=[],selectionRef=[];
 const at=(s,f,t)=>point(s,f,nearest(ref60,t),nearest(ref90,t));
 for(const p of a.frames){
  if(q.supported&&p.t>=q.scope.start_s&&p.t<=q.scope.end_s){
   at(tables.selectedFrames,p.f,p.t);
   const a=nearest(ref60,p.t),b=nearest(ref90,p.t);
   if(voiced(a)&&voiced(b)&&dist(a,b)<=50)selectionRef.push(a);
  }
  if(p.t<lo||p.t>hi)continue;
  at(tables.offline,p.f,p.t);
  const p60=nearest(ref60,p.t),p90=nearest(ref90,p.t);
  if(voiced(p60)&&voiced(p90)&&dist(p60,p90)<=50)referenceHz.push(p60);
  if(voiced(p.f))appHz.push(p.f);
 }
 for(let end=N;end<=x.length;end+=hop){
  const t=end/rate,r=live.run(x.subarray(end-N,end),t,rate);
  if(t<lo||t>hi)continue;
  at(tables.liveAll,r?.f,t);at(tables.live95,displaySupports(r)?r.f:null,t);
 }
 const selectedRefCent=q.supported&&tables.selectedFrames.frames>0&&selectionRef.length/tables.selectedFrames.frames>=.8?1200*Math.log2(median(selectionRef)/target):null;
 return {q,tables,selectedRefCent,centerRef:referenceHz.length>=60?median(referenceHz):null,centerApp:appHz.length>=60?median(appHz):null};
}
function loadFiles(dir){
 const inputs=validManifest(JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8')));
 return inputs.map(a=>{
  const file=path.join(dir,a.file),digest=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if(digest!==a.sha256)throw Error('File does not match local manifest');
  return {...a,file};
 });
}
function main(dir,gainContrast=false){
 const files=loadFiles(dir),refs=referencesFor(files),results=[],groups=new Map();
 const get=key=>{
  if(!groups.has(key))groups.set(key,groupStats());
  return groups.get(key);
 };
 for(let i=0;i<files.length;i++){
  const f=files[i],x=readResampled(f.file,44100);
  if(Math.abs(x.length/44100-f.duration_s)>1/44100)throw Error('PCM duration mismatch');
  for(const gain of gainContrast?(f.device==='nd'?[1,4,8]:[1,.25]):[1])for(const gate of [.005,.0025]){
   const pcm=gain===1?x:Float32Array.from(x,v=>v*gain);
   if(pcm.some(v=>!Number.isFinite(v)||Math.abs(v)>1))throw Error('Fixed gain would clip');
   const r=run(pcm,44100,gate,refs[2*i],refs[2*i+1]);
   results.push({take:f.take,device:f.device,mode:f.mode,gate,gain,q:r.q,centerRef:r.centerRef,centerApp:r.centerApp});
   for(const mode of ['all',f.mode]){
    addCase(get([f.device,gate,mode,gain].join('/')),r);
   }
  }
 }
 for(const [key,g] of groups){
  for(const k of ['offline','liveAll','live95','selectedFrames']){g[k].errorSummary=quant(g[k].error);delete g[k].error}
  g.selectedCenterErrors={n:g.selectedCenterErrors.length,...quant(g.selectedCenterErrors)};
  console.log(JSON.stringify({key,...g}));
 }
 for(const device of ['nd','olympus'])for(const gain of gainContrast?(device==='nd'?[1,4,8]:[1,.25]):[1]){
  const normal=results.filter(r=>r.gate===.005&&r.device===device&&r.gain===gain);
  const high=new Map(results.filter(r=>r.gate===.0025&&r.device===device&&r.gain===gain).map(r=>[r.take,r]));
  const d={files:normal.length,normalSupported:0,highSupported:0,eligible:0,eligibleRescue:0,unofferedHighSupported:0,normalOnly:0,both:0};
  for(const n of normal){const h=high.get(n.take);d.normalSupported+=n.q.supported;d.highSupported+=h.q.supported;
   d.eligible+=n.q.highEligible;
   if(h.q.supported&&!n.q.supported){if(n.q.highEligible)d.eligibleRescue++;else d.unofferedHighSupported++}
   if(n.q.supported&&!h.q.supported)d.normalOnly++;
   if(n.q.supported&&h.q.supported)d.both++;
  }
  console.log(JSON.stringify({key:['retry',device,gain].join('/'),...d}));
 }
 for(const gate of [.005,.0025]){
  const nd=results.filter(r=>r.gate===gate&&r.device==='nd'&&r.gain===1),other=new Map(results.filter(r=>r.gate===gate&&r.device==='olympus'&&r.gain===1).map(r=>[r.take,r]));
  const a={pairs:0,bothSupported:0,ndOnly:0,olympusOnly:0,neitherSupported:0,selectedCenterDifferences:[],fixedCenterRefDifferences:[],fixedCenterAppDifferences:[]};
  for(const n of nd){
   const o=other.get(n.take);if(!o)continue;a.pairs++;
   if(n.q.supported&&o.q.supported){a.bothSupported++;a.selectedCenterDifferences.push(Math.abs(n.q.center-o.q.center))}
   else if(n.q.supported)a.ndOnly++;else if(o.q.supported)a.olympusOnly++;else a.neitherSupported++;
   if(voiced(n.centerRef)&&voiced(o.centerRef))a.fixedCenterRefDifferences.push(dist(n.centerRef,o.centerRef));
   if(voiced(n.centerApp)&&voiced(o.centerApp))a.fixedCenterAppDifferences.push(dist(n.centerApp,o.centerApp));
  }
  for(const k of ['selectedCenterDifferences','fixedCenterRefDifferences','fixedCenterAppDifferences'])a[k]={n:a[k].length,median:median(a[k]),...quant(a[k])};
  console.log(JSON.stringify({key:'paired-not-aligned/'+gate,...a}));
 }
}
if(require.main===module){
 if(process.argv.length!==3&&!(process.argv.length===4&&process.argv[3]==='--gain-contrast'))throw Error('Expected local prepared C4 folder [--gain-contrast]');
 main(process.argv[2],process.argv[3]==='--gain-contrast');
}
module.exports={validManifest,median,quant,point,stats,run,groupStats,addCase,loadFiles};
