'use strict';
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('// BEGIN OCTAVE ALTERNATIVES\n'),end=html.indexOf('// END OCTAVE ALTERNATIVES');
if(start<0||end<=start)throw Error('Octave evidence core not found');
module.exports=new Function(html.slice(start,end)+';return {octaveLocalEvidence,octaveSupported,octaveFrameEvidence,octaveScanSchedule,octaveAggregate,detectOctaveAlternatives,detectOctaveAlternativesAsync}')();
