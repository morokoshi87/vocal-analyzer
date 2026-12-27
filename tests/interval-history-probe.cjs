'use strict';
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function block(tag){const a=html.indexOf('// BEGIN '+tag+'\n'),b=html.indexOf('// END '+tag);if(a<0||b<=a)throw Error('Missing '+tag);return html.slice(a,b)}
const core=block('REPEAT SUMMARY')+block('PRACTICE HISTORY')+block('INTERVAL HISTORY');
const functions=new Function(core+';return {newIntervalHistoryEntry,appendIntervalHistory,canonicalIntervalHistoryEntry,validateIntervalHistory,readIntervalHistory,writeIntervalHistory,mergeIntervalHistory,intervalHistoryGroups,intervalHistoryGroupKey,intervalRepeatSummary,intervalHistoryDays,INTERVAL_HISTORY_KEY,INTERVAL_HISTORY_SCHEMA}')();
module.exports={...functions,block,core};
