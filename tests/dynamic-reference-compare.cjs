'use strict';
// Research-only native WAV verification. Never uploads or writes audio.
// Calls the very same UI measurement on the browser-equivalent PCM and
// initial analysis. Output contains aggregate phase observations, not F0.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),{analyzePCM}=require('./reanalyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),a=html.indexOf('// BEGIN DYNAMIC REFERENCE CORE'),b=html.indexOf('// END DYNAMIC REFERENCE CORE');
const measure=new Function(html.slice(a,b)+';return dynamicReferenceMeasure')();
function decode(file){
 if(path.extname(file).toLowerCase()!=='.wav')throw Error('Local permitted WAV required');
 const rate=Number(execFileSync('ffprobe',['-v','error','-select_streams','a:0','-show_entries','stream=sample_rate','-of','csv=p=0',file],{encoding:'utf8'}).trim());
 const data=execFileSync('ffmpeg',['-v','error','-i',file,'-map','0:a:0','-af','pan=mono|c0=c0','-f','f32le','-'],{maxBuffer:130*1024*1024});
 if(data.length%4)throw Error('Truncated PCM');const pcm=new Float32Array(data.length/4);for(let i=0;i<pcm.length;i++)pcm[i]=data.readFloatLE(i*4);
 return {rate,pcm}
}
if(require.main===module){
 const files=process.argv.slice(2);if(!files.length)throw Error('Usage: node tests/dynamic-reference-compare.cjs /private/allowed/*.wav');
 const reports=[];
 for(let i=0;i<files.length;i++){
  const {rate,pcm}=decode(files[i]),analysis=analyzePCM(pcm,rate),duration=pcm.length/rate;
  // Fixed nonoverlapping 2s windows; NOT a claim of one note/technique.
  const rows=[];for(let s=.25;s+2<=duration-1e-8;s+=2){
   const m=measure(pcm,rate,analysis,{start_s:s,end_s:s+2},{});
   rows.push(m)
  }
  reports.push({file_index:i,rate,duration,rows});
 }
 console.log(JSON.stringify(reports));
}
module.exports={measure,decode};
