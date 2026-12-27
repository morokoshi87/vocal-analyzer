const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function block(name){const a=html.indexOf('// BEGIN '+name+'\n'),b=html.indexOf('// END '+name);if(a<0||b<=a)throw Error('Missing measurement block '+name);return html.slice(a,b)}
const {measureIntervalPractice,parseNote}=new Function(block('TARGET PRACTICE')+block('INTERVAL PRACTICE')+';return {measureIntervalPractice,parseNote}')();
if(require.main===module){
  const [file,n1,a,b,n2,c,d,phase='whole']=process.argv.slice(2);
  if(!file||d===undefined)throw Error('Usage: node tests/interval-practice-probe.cjs analysis.json A3 start end B3 start end [whole|middle]');
  const x=JSON.parse(fs.readFileSync(file,'utf8')),analysis=x.offlineAnalysis||x;
  const task={first:{target_hz:parseNote(n1),start_s:Number(a),end_s:Number(b)},second:{target_hz:parseNote(n2),start_s:Number(c),end_s:Number(d)},duration_s:analysis.duration,hop_s:analysis.hopSamples/analysis.sampleRate,phase};
  console.log(JSON.stringify(measureIntervalPractice(analysis.frames,task,analysis.octaveAlternatives,analysis.periodicMotion),null,2));
}
module.exports={measureIntervalPractice,parseNote};
