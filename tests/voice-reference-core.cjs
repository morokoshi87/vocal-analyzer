'use strict';
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function block(name){const a=html.indexOf('// BEGIN '+name),b=html.indexOf('// END '+name);if(a<0||b<=a)throw Error('missing '+name);return html.slice(a,b)}
module.exports={block,...new Function(block('VOICE REFERENCE CORE')+';return {voiceRefSpectrum,voiceRefH1H2,voiceRefMeasure,voiceRefCompare,voiceRefRange}')()};
