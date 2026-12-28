'use strict';
// Research-only synchronized MIC/EGG comparison. EGG-derived reference
// gaps are unknown, NEVER evidence of silence. No per-frame output.
const fs=require('node:fs');
const {readResampled,liveProbe,nearest,voiced,dist,note}=require('./quick-live-probe-input.cjs');
const {localCandidate,alternatives}=require('./quick-live-causal-probe.cjs');
const methods=['liveAll','live95','local95','dualHold','rescueLower','replaceLower','rescue30','rescueBoth','rescueBothStable','rescueBothFresh'];
function parseReference(text){
 const [header,...rows]=text.trimEnd().split(/\r?\n/);
 if(header!=='time_s,f0_hz'||!rows.length)throw Error('Expected EGG reference CSV');
 const ref=rows.map(row=>{
  const fields=row.split(',');
  if(fields.length!==2||!fields[0].trim())throw Error('Malformed reference row');
  const t=Number(fields[0]),f=fields[1].trim()?Number(fields[1]):null;
  if(!Number.isFinite(t)||t<0||(f!==null&&!voiced(f)))throw Error('Invalid reference row');
  return [t,f];
 });
 if(ref.some((p,i)=>i>0&&(p[0]<=ref[i-1][0]||Math.abs(p[0]-ref[i-1][0]-.010)>1e-6)))throw Error('Expected increasing 10ms EGG grid');
 return ref;
}
function stat(){return {supported:0,unknown:0,displayedOnUnknown:0,joint:0,held:0,large:0,sameNote:0,added:0,addedLarge:0,addedSameNote:0,newLarge:0,repairedLarge:0,sum:0}}
function observe(z,p,base,ref){
 if(!voiced(ref)){z.unknown++;if(voiced(p))z.displayedOnUnknown++;return}
 z.supported++;
 if(!voiced(p)){z.held++;return}
 z.joint++;
 const d=dist(p,ref),match=note(p)===note(ref);
 z.sum+=d;if(d>=600)z.large++;if(match)z.sameNote++;
 if(!voiced(base)){z.added++;if(d>=600)z.addedLarge++;if(match)z.addedSameNote++}
 else{
  const old=dist(base,ref);
  if(d>=600&&old<600)z.newLarge++;
  if(d<600&&old>=600)z.repairedLarge++;
 }
}
function table(){return Object.fromEntries(methods.map(m=>[m,stat()]))}
function group(f){
 return !voiced(f)?'unknown':f<140?'below140':f<180?'140-180':f<220?'180-220':'220plus';
}
function run(raw,rate,sense,gain,ref){
 const x=Float32Array.from(raw,v=>v*gain);
 if(x.some(v=>!Number.isFinite(v)||Math.abs(v)>1))throw Error('Fixed gain would clip/nonfinite');
 const live=liveProbe(sense),N=8192,hop=Math.round(rate*.02);
 const out={end:table(),center45:table(),center30:table(),endByPitch:{},endByMotion:{}};
 let recent=[];
 for(let end=N;end<=x.length;end+=hop){
  const t=end/rate,buffer=x.subarray(end-N,end);
  const r=live.run(buffer,t,rate);
  recent.push(r?.f??null);if(recent.length>3)recent.shift();
  if(t<.4||t>x.length/rate-.2)continue;
  const {p,lookback}=localCandidate(buffer,rate,sense),fresh=localCandidate(buffer,rate,sense,.030);
  const n=Math.round(rate*.010);let e=0,m=0;
  for(let i=buffer.length-n;i<buffer.length;i++){const v=buffer[i];e+=v*v;m+=v}
  const a=alternatives(r,p,fresh.p,recent,Math.sqrt(Math.max(0,e/n-(m/n)**2)),sense);
  const last=nearest(ref,t),c45=nearest(ref,t-lookback),c30=nearest(ref,t-fresh.lookback);
  const key=group(last),motion=!voiced(last)||!voiced(c45)?'unknown':dist(last,c45)>100?'over100':'within100';
  out.endByPitch[key]??=table();out.endByMotion[motion]??=table();
  for(const method of methods){
   for(const [tab,target] of [[out.end,last],[out.center45,c45],[out.center30,c30],[out.endByPitch[key],last],[out.endByMotion[motion],last]])
    observe(tab[method],a[method],a.live95,target);
  }
 }
 for(const tab of [out.end,out.center45,out.center30,...Object.values(out.endByPitch),...Object.values(out.endByMotion)])
  for(const z of Object.values(tab)){z.mae=z.joint?z.sum/z.joint:null;delete z.sum}
 return out;
}
if(require.main===module){
 const [mic,csv]=process.argv.slice(2);
 if(!mic||!csv||process.argv.length!==4)throw Error('Usage: node tests/quick-live-egg-probe.cjs local-mic.wav local-masked-egg.csv');
 const ref=parseReference(fs.readFileSync(csv,'utf8'));
 for(const rate of [44100,48000]){
  const raw=readResampled(mic,rate);
  if(Math.abs(ref.at(-1)[0]-raw.length/rate)>.011)throw Error('Reference and MIC duration mismatch');
  for(const gain of [.5,1,4])for(const sense of [.005,.0025])
   console.log(JSON.stringify({rate,gain,sense,...run(raw,rate,sense,gain,ref)}));
 }
}
module.exports={parseReference,observe,stat,run};
