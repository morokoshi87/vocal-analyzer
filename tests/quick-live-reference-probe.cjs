'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
// Reproduce the natural sustained-vowel live-cue diagnostic using only
// locally supplied, fixed, lawful VQS single-vowel exercise files.
// Outputs aggregate counts/errors only, never PCM or pitch sequences.
// Use: node tests/quick-live-reference-probe.cjs /private/vqs1 /private/vqs2
// Requires FFmpeg and the pinned praat-parselmouth from regression.yml.
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const start=html.indexOf('function yinWindow('),end=html.indexOf('let markers=',start);
if(start<0||end<0)throw Error('missing live block');
const body=html.slice(start,end),make=new Function('$','midi','let points=[];'+body+';return {run:(x,t,sr)=>{const r=filterPitch(yin(x,sr),t);points.push({t,f:r?.f||0});return r?.f||0}}');
const cents=(a,b)=>Math.abs(1200*Math.log2(a/b)),note=f=>Math.round(69+12*Math.log2(f/440));
function nearest(rows,t){let lo=0,hi=rows.length;while(lo<hi){let m=(lo+hi)>>1;if(rows[m][0]<t)lo=m+1;else hi=m}const a=rows[lo-1],b=rows[lo];const q=!a?b:!b?a:Math.abs(t-a[0])<=Math.abs(t-b[0])?a:b;return q&&Math.abs(q[0]-t)<=.006?q[1]:null}
const agg=new Map();
const group=(key)=>{if(!agg.has(key))agg.set(key,{files:0,frames:0,referenceVoiced:0,joint:0,onlyLive:0,onlyRef:0,error:[],wrong:0,noteMatch:0,displayJoint:0,displayOnlyRef:0,displayOnlyLive:0,displayError:[],displayWrong:0,displayNoteMatch:0});return agg.get(key)};
const dirs=process.argv.slice(2);if(dirs.length!==2)throw Error('Expected two fixed local VQS subset directories');
const input=dirs.flatMap((d,j)=>{
 const wanted=Array.from({length:4},(_,i)=>i+1+j*4).flatMap(n=>['c1','e1'].map(p=>p+'_a_normal_S'+n+'.wav')).sort();
 const actual=fs.readdirSync(d).filter(f=>f.endsWith('.wav')).sort();
 if(JSON.stringify(actual)!==JSON.stringify(wanted))throw Error('Expected fixed 8 exercise files in each subset');
 return wanted.map(f=>path.resolve(d,f));
});
for(const f of input){
 const csv=execFileSync('python',[root+'/tests/praat-reference.py',f,'--floor','60','--ceiling','1600'],{encoding:'utf8',stdio:['ignore','pipe','ignore']});
 const ref=csv.trim().split('\n').slice(1).map(x=>x.split(',').map(Number));
 for(const rate of [44100,48000]){
  const b=execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',f,'-map','0:a:0','-af','pan=mono|c0=c0','-ar',String(rate),'-f','f32le','pipe:1'],{maxBuffer:16*1024*1024});
  const x=Float32Array.from({length:b.length/4},(_,i)=>b.readFloatLE(4*i));
  for(const sensitivity of [.005,.0025])for(const interval of [0,.06,.1,.15,.3]){
   const a=group(rate+'/'+sensitivity+'/'+interval);a.files++;
   const live=make(()=>({value:String(sensitivity)}),f=>69+12*Math.log2(f/440));
   let since=null,display=0;const N=8192,hop=Math.round(rate*.02);
   for(let end=N;end<=x.length;end+=hop){
    const t=end/rate,p=live.run(x.subarray(end-N,end),t,rate);
    if(!(p>0)){display=0;since=null}
    else if(since===null||t-since>=interval-1e-10){display=p;since=t}
    // Fixed interior time support and comparison at frame end: includes causal delay.
    if(t<.4||t>x.length/rate-.2)continue;
    const q=nearest(ref,t);if(q===null)continue;
    a.frames++;if(q>0)a.referenceVoiced++;
    if(p>0&&q>0){const e=cents(p,q);a.error.push(e);a.joint++;if(note(p)===note(q))a.noteMatch++;if(e>=600)a.wrong++}
    else if(p>0)a.onlyLive++;else if(q>0)a.onlyRef++;
    if(display>0&&q>0){const e=cents(display,q);a.displayError.push(e);a.displayJoint++;if(note(display)===note(q))a.displayNoteMatch++;if(e>=600)a.displayWrong++}
    else if(display>0)a.displayOnlyLive++;else if(q>0)a.displayOnlyRef++;
   }
  }
 }
}
const summarize=xs=>{const sorted=xs.sort((a,b)=>a-b);return {mae:xs.reduce((a,b)=>a+b,0)/xs.length,p95:sorted[Math.ceil(xs.length*.95)-1],max:sorted.at(-1)}};
for(const [key,a] of agg){const {error,displayError,...counts}=a;console.log(JSON.stringify({condition:key,...counts,immediate:summarize(error),heldDisplay:summarize(displayError)}))}
