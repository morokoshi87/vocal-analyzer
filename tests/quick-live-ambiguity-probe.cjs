'use strict';
// Local-only diagnostic: inspect the existing live detector's accepted
// frequency, its two causal window estimates and separately estimated F0.
// No waveform, per-frame sequence, target-conditioned gating or quality
// judgement is written. This is a comparison of estimators, not truth.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {analyzePCM}=require('./reanalyze.cjs');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const begin=html.indexOf('function yinWindow('),end=html.indexOf('let markers=',begin);
if(begin<0||end<0)throw Error('Missing live block');
const make=new Function('$','midi','let points=[];'+html.slice(begin,end)+`
 return {run:(x,t,sr)=>{
  const raw=yin(x,sr),r=filterPitch(raw,t);points.push({t,f:r?.f||0});
  if(!r)return null;
  // Mirror the two actual YIN windows independently, without changing
  // the accepted live value or allowing either alternative to select F0.
  const step=Math.max(1,Math.floor(sr/12000)),y=new Float32Array(Math.floor(x.length/step));
  for(let i=0;i<y.length;i++){let v=0;for(let j=0;j<step;j++)v+=x[i*step+j];y[i]=v/step}
  sr/=step;
  return {f:r.f,q:r.q,mode:r.mode,fast:yinWindow(y,sr,100,2200,.20,12),slow:yinWindow(y,sr,40,2200,.19,30)};
 }};
`);
const voiced=f=>Number.isFinite(f)&&f>0,dist=(a,b)=>Math.abs(1200*Math.log2(a/b));
const note=f=>Math.round(69+12*Math.log2(f/440));
function nearest(rows,t){
 let lo=0,hi=rows.length;while(lo<hi){let m=(lo+hi)>>1;if(rows[m][0]<t)lo=m+1;else hi=m}
 const a=rows[lo-1],b=rows[lo],q=!a?b:!b?a:Math.abs(t-a[0])<=Math.abs(t-b[0])?a:b;
 return q&&Math.abs(q[0]-t)<=.006?q[1]:null;
}
function subset(dir,wanted,group){
 const actual=fs.readdirSync(dir).filter(f=>f.endsWith('.wav')).sort();
 if(JSON.stringify(actual)!==JSON.stringify(wanted.sort()))throw Error('Expected fixed VQS subset: '+group);
 return actual.map(f=>({file:path.resolve(dir,f),group}));
}
const dirs=process.argv.slice(2);if(dirs.length!==3&&!(dirs.length===2&&dirs[0]==='--vocalset-only'))throw Error('Expected three fixed VQS dirs or --vocalset-only <dir>');
const files=dirs[0]==='--vocalset-only'?subset(dirs[1],['f4','f6','f8','m3','m7','m10'].flatMap(s=>['a','u'].map(v=>s+'_long_straight_'+v+'.wav')),'vocalset'):[...subset(dirs[0],Array.from({length:4},(_,i)=>i+1).flatMap(n=>['c1','e1'].map(p=>p+'_a_normal_S'+n+'.wav')),'normal'),
 ...subset(dirs[1],Array.from({length:4},(_,i)=>i+5).flatMap(n=>['c1','e1'].map(p=>p+'_a_normal_S'+n+'.wav')),'normal'),
 ...subset(dirs[2],[3,7,8,9].flatMap(n=>['c','g'].flatMap(p=>['o','u'].flatMap(v=>['breathy','normal','pressed'].map(m=>p+'_'+v+'_'+m+'_S'+n+'.wav')))),'low')];
const queries=files.flatMap(a=>[60,90].map(floor=>({wav:a.file,floor,ceiling:1600})));
const refs=JSON.parse(execFileSync('python',[path.join(__dirname,'praat-reference-batch.py')],{input:JSON.stringify(queries),encoding:'utf8',maxBuffer:32*1024*1024}));
if(refs.length!==queries.length)throw Error('Unexpected reference batch');
const cue=html.slice(html.indexOf('// BEGIN QUICK LIVE PITCH'),html.indexOf('// END QUICK LIVE PITCH'));
const displaySupports=new Function(cue+';return quickLivePitchSupported')();
const gates={
 none:()=>false,q90:r=>r.q<.90,q95:r=>!displaySupports(r),q98:r=>r.q<.98,
 split35:(r,d)=>d!==null&&d>=35,split100:(r,d)=>d!==null&&d>=100,split600:(r,d)=>d!==null&&d>=600,
 requireBoth:(r,d)=>d===null,split600OrQ95:(r,d)=>r.q<.95||d!==null&&d>=600,
 recentJump:(r,d,previous)=>previous!==null&&dist(r.f,previous)>=600
};
const counts=new Map();
function group(subset,rate,sensitivity){
 const key=[subset,rate,sensitivity].join('/');
 if(!counts.has(key))counts.set(key,{key,files:0,frames:0,live:0,joint60:0,only60:0,onlyLive:0,large60:0,largeFiles:0,largeRunMax:0,largeRunCount:0,largeFast:0,largeSlow:0,largeRef90Agree:0,largeRef90Absent:0,largeOfflineAgrees60:0,largeOfflineAgreesLive:0,largeShift20:0,largeShift40:0,strictJoint:0,strictLarge:0,strictNoteMatch:0,gates:Object.fromEntries(Object.keys(gates).map(k=>[k,{held:0,strictHeld:0,strictLargeHeld:0,strictOtherHeld:0,strictNoteMatchHeld:0,large60Held:0}]))});
 return counts.get(key);
}
for(let fi=0;fi<files.length;fi++){
 const {file,group:kind}=files[fi],ref60=refs[fi*2],ref90=refs[fi*2+1];
 for(const rate of [44100,48000]){
  const b=execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',file,'-map','0:a:0','-af','pan=mono|c0=c0','-ar',String(rate),'-f','f32le','pipe:1'],{maxBuffer:16*1024*1024});
  const x=Float32Array.from({length:b.length/4},(_,i)=>b.readFloatLE(4*i));
  for(const sense of [.005,.0025]){
   const off=analyzePCM(x,rate,sense).frames.map(p=>[p.t,p.f||0]);
   const a=group(kind,rate,sense);a.files++;
   const live=make(()=>({value:String(sense)}),f=>69+12*Math.log2(f/440)),N=8192,hop=Math.round(rate*.02);
   let previous=null,largeRun=0,largeFile=false;
   for(let end=N;end<=x.length;end+=hop){
    const t=end/rate,r=live.run(x.subarray(end-N,end),t,rate),prev=previous;previous=r?.f??null;
    if(t<.4||t>x.length/rate-.2)continue;
    const q=nearest(ref60,t),q90=nearest(ref90,t),of=nearest(off,t);
    if(q===null)continue;
    a.frames++;if(r)a.live++;
    const large=!!r&&voiced(q)&&dist(r.f,q)>=600;
    if(r&&voiced(q))a.joint60++;else if(r)a.onlyLive++;else if(voiced(q))a.only60++;
    if(large){
     a.large60++;largeFile=true;if(largeRun===0)a.largeRunCount++;largeRun++;a.largeRunMax=Math.max(a.largeRunMax,largeRun);
     if(r.mode==='12ms')a.largeFast++;else if(r.mode==='30ms')a.largeSlow++;
     if(voiced(q90)&&dist(q,q90)<=50)a.largeRef90Agree++;if(!voiced(q90))a.largeRef90Absent++;
     if(voiced(of)&&dist(q,of)<=50)a.largeOfflineAgrees60++;if(voiced(of)&&dist(r.f,of)<=50)a.largeOfflineAgreesLive++;
     for(const [dt,k] of [[.02,'largeShift20'],[.04,'largeShift40']]){const p=nearest(ref60,t-dt);if(voiced(p)&&dist(r.f,p)>=600)a[k]++}
    }else largeRun=0;
    if(!r)continue;
    const strict=voiced(q)&&voiced(q90)&&dist(q,q90)<=50;
    const same=strict&&note(r.f)===note(q);
    if(strict){a.strictJoint++;if(large)a.strictLarge++;if(same)a.strictNoteMatch++}
    const split=r.fast&&r.slow?dist(r.fast.f,r.slow.f):null;
    for(const [k,gate] of Object.entries(gates))if(gate(r,split,prev)){
     const g=a.gates[k];g.held++;if(large)g.large60Held++;
     if(strict){g.strictHeld++;if(large)g.strictLargeHeld++;else g.strictOtherHeld++;if(same)g.strictNoteMatchHeld++}
    }
   }
   if(largeFile)a.largeFiles++;
  }
 }
}
for(const a of counts.values())console.log(JSON.stringify(a));
