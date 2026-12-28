'use strict';
// Extract the released correction and its waveform evidence. References,
// realistic inputs and the earlier independent diagnostic remain separate.
const {html}=require('./quick-live-probe-input.cjs');
function block(name){
 const a=html.indexOf('// BEGIN '+name),b=html.indexOf('// END '+name,a);
 if(a<0||b<=a)throw Error('Missing block: '+name);return html.slice(a,b);
}
module.exports=new Function(block('OCTAVE ALTERNATIVES')+block('OCTAVE CONTINUITY CORRECTION')+`
 return {chooseLowerCandidate:chooseOctaveLowerCandidate,continuousLowerBlocks:continuousOctaveLowerBlocks,
  applyOctaveContinuityCandidate:correctOctaveContinuity,correctOctaveContinuityAsync,OCTAVE_CORRECTION_ALGORITHM};
`)();
