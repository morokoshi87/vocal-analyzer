'use strict';
// Shared fixed local audio selection and actual detector extraction.
// No audio or pitch series is written by this helper.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const begin=html.indexOf('function yinWindow('),end=html.indexOf('let markers=',begin);
if(begin<0||end<0)throw Error('Missing live block');
const make=new Function('$','midi','includeWindows','let points=[];'+html.slice(begin,end)+`
 return {run:(x,t,sr)=>{
  const raw=yin(x,sr),r=filterPitch(raw,t);points.push({t,f:r?.f||0});
  if(!r)return null;
  if(!includeWindows)return {f:r.f,q:r.q,mode:r.mode};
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
 if(JSON.stringify(actual)!==JSON.stringify(wanted.sort()))throw Error('Expected fixed isolated-vowel subset: '+group);
 return actual.map(f=>({file:path.resolve(dir,f),group}));
}
function filesFor(dirs){
 if(dirs.length!==3&&!(dirs.length===2&&dirs[0]==='--vocalset-only'))throw Error('Expected three fixed VQS dirs or --vocalset-only <dir>');
 return dirs[0]==='--vocalset-only'?subset(dirs[1],['f4','f6','f8','m3','m7','m10'].flatMap(s=>['a','u'].map(v=>s+'_long_straight_'+v+'.wav')),'vocalset'):[...subset(dirs[0],Array.from({length:4},(_,i)=>i+1).flatMap(n=>['c1','e1'].map(p=>p+'_a_normal_S'+n+'.wav')),'normal'),
 ...subset(dirs[1],Array.from({length:4},(_,i)=>i+5).flatMap(n=>['c1','e1'].map(p=>p+'_a_normal_S'+n+'.wav')),'normal'),
 ...subset(dirs[2],[3,7,8,9].flatMap(n=>['c','g'].flatMap(p=>['o','u'].flatMap(v=>['breathy','normal','pressed'].map(m=>p+'_'+v+'_'+m+'_S'+n+'.wav')))),'low')];
}
function referencesFor(files){
 const queries=files.flatMap(a=>[60,90].map(floor=>({wav:a.file,floor,ceiling:1600})));
 const refs=JSON.parse(execFileSync('python',[path.join(__dirname,'praat-reference-batch.py')],{input:JSON.stringify(queries),encoding:'utf8',maxBuffer:32*1024*1024}));
 if(refs.length!==queries.length)throw Error('Unexpected reference batch');
 return refs;
}
const cue=html.slice(html.indexOf('// BEGIN QUICK LIVE PITCH'),html.indexOf('// END QUICK LIVE PITCH'));
const displaySupports=new Function(cue+';return quickLivePitchSupported')();

function readResampled(file,rate){
 const b=execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',file,'-map','0:a:0','-af','pan=mono|c0=c0','-ar',String(rate),'-f','f32le','pipe:1'],{maxBuffer:16*1024*1024});
 return Float32Array.from({length:b.length/4},(_,i)=>b.readFloatLE(4*i));
}
function liveProbe(sensitivity,includeWindows=false){return make(()=>({value:String(sensitivity)}),f=>69+12*Math.log2(f/440),includeWindows)}
module.exports={html,voiced,dist,note,nearest,filesFor,referencesFor,displaySupports,readResampled,liveProbe};
