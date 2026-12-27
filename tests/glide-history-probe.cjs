'use strict';
const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function block(tag){const a=html.indexOf('// BEGIN '+tag+'\n'),b=html.indexOf('// END '+tag+'\n');if(a<0||b<=a)throw Error('Missing '+tag);return html.slice(a,b)}
const core=block('GLIDE OBSERVATION')+block('PRACTICE HISTORY')+block('GLIDE HISTORY');
const funcs=new Function(core+';return {newGlideHistoryEntry,canonicalGlideHistoryEntry,appendGlideHistory,validateGlideHistory,readGlideHistory,writeGlideHistory,mergeGlideHistory,glideHistoryGroupKey,glideHistoryGroups,glideRepeatSummary,glideHistoryDays,GLIDE_HISTORY_KEY,GLIDE_HISTORY_SCHEMA}')();
module.exports={...funcs,block,core};
