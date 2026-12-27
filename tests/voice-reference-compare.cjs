'use strict';
// Local isolated voiced exercises only. The Python driver supplies independent
// Praat-supported native windows; no audio/individual results are published.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {voiceRefSpectrum,voiceRefH1H2,voiceRefMeasure}=require('./voice-reference-core.cjs'),{analyzePCM}=require('./reanalyze.cjs');
function decode(file){const opts={maxBuffer:64*1024*1024,stdio:['ignore','pipe','pipe']},probe=JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-select_streams','a:0','-show_entries','stream=sample_rate','-of','json',file],opts).toString()),rate=Number(probe.streams[0].sample_rate);const bytes=execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',file,'-map','0:a:0','-af','pan=mono|c0=c0','-c:a','pcm_f32le','-f','f32le','pipe:1'],opts);return {rate,pcm:Float32Array.from({length:bytes.length/4},(_,i)=>bytes.readFloatLE(i*4))}}
function compare(folder,plans,withApp){const rows=[];for(const row of plans){const file=path.resolve(folder,row.file);if(path.dirname(file)!==path.resolve(folder)||path.extname(file).toLowerCase()!=='.wav'||!fs.statSync(file).isFile())throw Error('Expected local WAV');const {rate,pcm}=decode(file);if(rate!==row.rate)throw Error('Mismatched rate');
 const extract=(t,width)=>pcm.subarray(Math.round((t-width/2)*rate),Math.round((t+width/2)*rate));
 // Input times here are positive; half-sample ties at 16kHz with fixed plan
 // should coincide. Numeric tolerance is independently checked below.
 const band=row.base.map(([t])=>voiceRefSpectrum(extract(t,.30),rate));const h1=row.harmonic.map(([t,f])=>voiceRefH1H2(extract(t,.06),rate,f));
 let app=null;
 if(withApp){const a=analyzePCM(pcm,rate),duration=pcm.length/rate,halfwidth=Math.min(duration*.25,2.45),range={start_s:duration/2-halfwidth,end_s:duration/2+halfwidth};const t=performance.now(),m=voiceRefMeasure(pcm,rate,a,range);app={m,wall_ms:performance.now()-t};}
 rows.push({file:row.file,band,h1,app});}return rows}
if(require.main===module){const [folder,planfile,flag]=process.argv.slice(2);if(!folder||!planfile)throw Error('Usage: node tests/voice-reference-compare.cjs localfolder plan.json [--app]');console.log(JSON.stringify(compare(folder,JSON.parse(fs.readFileSync(planfile,'utf8')),flag==='--app')))}
module.exports={compare,decode};
