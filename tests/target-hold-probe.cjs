// Diagnostic for a user-selected target pitch and practice duration.
// Measures observed in-band support, not note boundaries, vocal onset,
// technique identity, or a normative quality score.
const {load}=require('./pitch-center-probe.cjs');
const {parseNote}=require('./target-practice-probe.cjs');

const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('// BEGIN TARGET HOLD\n'),end=html.indexOf('// END TARGET HOLD');
if(start<0||end<=start)throw Error('Target hold implementation not found');
const {measureTargetHold}=new Function(html.slice(start,end)+';return {measureTargetHold}')();
if(require.main===module){
  const [file,note,start,end,tol='50',hold='.2']=process.argv.slice(2);
  if(!file||!note||start===undefined||end===undefined)throw Error('Usage: node tests/target-hold-probe.cjs app.json|ref.csv A3 start_s end_s [tolerance_cent min_hold_s]');
  console.log(JSON.stringify(measureTargetHold(load(file),{target_hz:parseNote(note),start_s:Number(start),end_s:Number(end),tolerance_cent:Number(tol),min_hold_s:Number(hold)}),null,2));
}
module.exports={measureTargetHold};
