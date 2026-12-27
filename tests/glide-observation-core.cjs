'use strict';
// Same measurement implementation as the HTML, used by local diagnostics.
const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const a=html.indexOf('// BEGIN GLIDE OBSERVATION\n'),b=html.indexOf('// END GLIDE OBSERVATION\n');
if(a<0||b<=a)throw Error('Missing glide observation implementation');
const core=html.slice(a,b);
const functions=new Function(core+';return {measureGlideObservation,edgeContext,centerContext,glideContexts,manualGlideContext,measureGlideGoals,glideGoalPlan,validateGlidePracticeTarget,glidePracticeTargetsEqual,measureGlidePracticeRange}')();
module.exports={...functions,core};
