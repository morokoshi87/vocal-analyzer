// Measurement only: local pitch centers are not note labels or grades.
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('// BEGIN PITCH CENTERS'),end=html.indexOf('// END PITCH CENTERS');
if(start<0||end<=start)throw Error('Pitch center measurement not found in index.html');
const {detectPitchCenters:detectCenters,detectPitchCentersAsync,flagPitchCenterContext:flagPeriodicContext}=new Function(html.slice(start,end)+'\nreturn {detectPitchCenters,detectPitchCentersAsync,flagPitchCenterContext}')();
function load(file){
  const raw=fs.readFileSync(file,'utf8');
  if(file.endsWith('.csv')){
    const [header,...lines]=raw.trim().split(/\r?\n/);
    if(header!=='time_s,f0_hz')throw Error('Expected time_s,f0_hz CSV');
    return lines.map(l=>{const [t,f]=l.split(',');if(!t||f===undefined||f==='')throw Error('Missing CSV value');return {t:Number(t),f:Number(f)}});
  }
  const x=JSON.parse(raw);return (x.offlineAnalysis||x).frames;
}
if(require.main===module){
  if(!process.argv[2])throw Error('Usage: node tests/pitch-center-probe.cjs input.json|reference.csv');
  const frames=load(process.argv[2]);
  const {detectPeriodicMotion}=require('./periodic-motion-probe.cjs');
  console.log(JSON.stringify(detectCenters(frames,detectPeriodicMotion(frames)),null,2));
}
module.exports={detectCenters,detectPitchCentersAsync,load,flagPeriodicContext};
