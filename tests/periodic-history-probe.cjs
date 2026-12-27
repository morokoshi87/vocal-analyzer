'use strict';
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function block(tag){const a=html.indexOf('// BEGIN '+tag+'\n'),b=html.indexOf('// END '+tag+'\n');if(a<0||b<=a)throw Error('Missing '+tag);return html.slice(a,b)}
const core=block('PERIODIC PRACTICE')+block('REPEAT SUMMARY')+block('PRACTICE HISTORY')+block('PERIODIC HISTORY');
const functions=new Function(core+';return {newPeriodicHistoryEntry,canonicalPeriodicHistoryEntry,appendPeriodicHistory,validatePeriodicHistory,readPeriodicHistory,writePeriodicHistory,mergePeriodicHistory,periodicHistoryGroupKey,periodicHistoryGroups,periodicRepeatSummary,periodicHistoryDays,PERIODIC_HISTORY_KEY,PERIODIC_HISTORY_SCHEMA}')();
module.exports={...functions,block,core};
