'use strict';
// OPENGLOT Repository I (Alku et al., Speech Communication 107, 38–47,
// DOI 10.1016/j.specom.2019.01.005). Research-use fixture, not singing
// or a perceptual voice-quality ground truth. Local synthetic WAVs only.
const fs=require('node:fs'),path=require('node:path'),{analyzePCM}=require('./reanalyze.cjs');
function readStereo8k(file){
 const b=fs.readFileSync(file);if(b.length<44||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE'||b.readUInt32LE(4)+8!==b.length)throw Error('Invalid RIFF');
 let format=null,data=null;
 for(let i=12;i+8<=b.length;){
  const id=b.toString('ascii',i,i+4),n=b.readUInt32LE(i+4),start=i+8,end=start+n;if(end>b.length)throw Error('Truncated RIFF chunk');
  if(id==='fmt '){if(n<16)throw Error('Truncated fmt');format=[b.readUInt16LE(start),b.readUInt16LE(start+2),b.readUInt32LE(start+4),b.readUInt16LE(start+14)]}
  if(id==='data')data=b.subarray(start,end);
  i=end+n%2;
 }
 if(JSON.stringify(format)!=='[1,2,8000,16]'||!data||data.length!==1600*4)throw Error('Expected Repository I stereo PCM16, 8kHz, 0.2s');
 return {sr:8000,mic:Float32Array.from({length:1600},(_,i)=>data.readInt16LE(4*i)/32768),
  flow:Float32Array.from({length:1600},(_,i)=>data.readInt16LE(4*i+2)/32768)};
}
// Determine independently the source's repeat period, anchored only to a
// broad neighborhood of the nominal generator frequency. The source is
// synthetic, so no EGG-derived voicing or clinical claim is needed.
function sourcePeriod(flow,sr,nominal){
 const lo=Math.max(2,Math.floor(sr/nominal*.8)),hi=Math.ceil(sr/nominal*1.2),rows=[];
 for(let lag=lo;lag<=hi;lag++){
  let a=0,b=0,aa=0,bb=0,ab=0,n=0;
  for(let i=320;i<1280-lag;i++){const x=flow[i],y=flow[i+lag];a+=x;b+=y;aa+=x*x;bb+=y*y;ab+=x*y;n++}
  const d=Math.sqrt((aa-a*a/n)*(bb-b*b/n)),q=d>0?(ab-a*b/n)/d:null;
  rows.push({lag,q});
 }
 let i=0;for(let j=1;j<rows.length;j++)if(rows[j].q!==null&&(rows[i].q===null||rows[j].q>rows[i].q))i=j;
 if(i===0||i===rows.length-1||rows[i].q===null||rows[i].q<.9)return null;
 const a=rows[i-1].q,b=rows[i].q,c=rows[i+1].q,den=a-2*b+c;
 if(![a,b,c].every(Number.isFinite)||!(den<0))return null;
 const lag=rows[i].lag;let exactRepeat=true;for(let j=320;j<1280-lag;j++)if(flow[j]!==flow[j+lag]){exactRepeat=false;break}
 return {f:sr/(exactRepeat?lag:lag+.5*(a-c)/den),q:b,lag_samples:lag,exact_repeat:exactRepeat};
}
function measure(mic,sr,nominal,source,sensitivity=.005){
 const a=analyzePCM(mic,sr,sensitivity),rows=a.frames.filter(p=>p.t>=.04-1e-8&&p.t<=.16+1e-8);
 const out={frames:rows.length,detected:0,abs_nominal_sum:0,abs_source_sum:0,within10:0,within50:0,octave:0,source_supported:0,source_within10:0,source_within50:0,max_source_error:0,max_nominal_error:0,candidates:a.periodicMotion.length};
 for(const p of rows){
  if(!p.f)continue;
  const err=Math.abs(1200*Math.log2(p.f/nominal));out.detected++;out.abs_nominal_sum+=err;out.within10+=err<=10;out.within50+=err<=50;out.octave+=Math.abs(err-1200)<=50;out.max_nominal_error=Math.max(out.max_nominal_error,err);
  if(source){const error=Math.abs(1200*Math.log2(p.f/source.f));out.source_supported++;out.abs_source_sum+=error;out.source_within10+=error<=10;out.source_within50+=error<=50;out.max_source_error=Math.max(out.max_source_error,error)}
 }return out;
}
function summarize(rows,tag){
 const z={clips:rows.length,source_clips:rows.filter(r=>r.source).length,exact_source_repeat_clips:rows.filter(r=>r.source?.exact_repeat).length,ceil_nominal_period_clips:rows.filter(r=>r.source?.lag_samples===Math.ceil(8000/r.nominal)).length,source_within10:0,source_within50:0,source_vs_nominal_abs_sum:0};
 for(const r of rows){if(r.source)z.source_vs_nominal_abs_sum+=Math.abs(1200*Math.log2(r.source.f/r.nominal));
  for(const [k,v] of Object.entries(r[tag]))z[k]=k.startsWith('max_')?Math.max(z[k]||0,v):(z[k]||0)+v}
 return {...z,nominal_mae:z.detected?z.abs_nominal_sum/z.detected:null,source_mae:z.source_supported?z.abs_source_sum/z.source_supported:null,source_nominal_mae:z.source_clips?z.source_vs_nominal_abs_sum/z.source_clips:null};
}
function run(dir){
 const rows=[];
 for(const f of fs.readdirSync(dir).filter(x=>x.endsWith('.wav')).sort()){
  const m=/^(AE|A|E|I|O|U)_(normal|breathy|creaky|whispery)_(\d+)Hz\.wav$/.exec(f);
  if(!m||Number(m[3])<100||Number(m[3])>360||Number(m[3])%20)throw Error('Unexpected Repository I filename');
  const {mic,flow,sr}=readStereo8k(path.join(dir,f)),nominal=Number(m[3]),source=sourcePeriod(flow,sr,nominal);
  rows.push({vowel:m[1],mode:m[2],nominal,source,standard:measure(mic,sr,nominal,source),high:measure(mic,sr,nominal,source,.0025)});
 }
 const groups={all:rows};for(const mode of ['normal','breathy','whispery','creaky'])groups[mode]=rows.filter(x=>x.mode===mode);
 return {measurement:'openglot-known-source-probe-v1',source:'OPENGLOT Repository I synthetic vowels, acoustic channel 1, glottal flow channel 2',groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,{standard:summarize(v,'standard'),high:summarize(v,'high')}]))};
}
if(require.main===module){const dir=process.argv[2];if(!dir)throw Error('Usage: node tests/openglot-known-source-probe.cjs local-repository-I-wav-folder');console.log(JSON.stringify(run(dir),null,2))}
module.exports={readStereo8k,sourcePeriod,measure,run};
