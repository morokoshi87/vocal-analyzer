// Target-referenced measurement for a user-selected single-tone practice
// interval. Time phases are fixed by the requested interval, not inferred
// note/technique boundaries. No score or physiology inference.
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('// BEGIN TARGET PRACTICE\n'),end=html.indexOf('// END TARGET PRACTICE');
if(start<0||end<=start)throw Error('Target practice implementation not found');
const {measureTargetPractice,parseNote}=new Function(html.slice(start,end)+';return {measureTargetPractice,parseNote}')();
if(require.main===module){
  const [file,note,start,end,intent='unspecified']=process.argv.slice(2);
  if(!file||!note||start===undefined||end===undefined)throw Error('Usage: node tests/target-practice-probe.cjs app.json|ref.csv A3 start_s end_s [intent]');
  const {load}=require('./pitch-center-probe.cjs');
  console.log(JSON.stringify(measureTargetPractice(load(file),{target_hz:parseNote(note),start_s:Number(start),end_s:Number(end),intent}),null,2));
}
module.exports={measureTargetPractice,parseNote};
