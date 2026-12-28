'use strict';
// Candidate-conditioned selection sensitivity on lawfully available
// isolated basic exercises, not songs or independent note/quality truth.
const fs=require('node:fs'),path=require('node:path');
const {analyzeFile}=require('./reanalyze.cjs'),{measureIntervalPractice:measure}=require('./interval-practice-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+1));
const {snapshot,pair,window}=new Function([between('function historyEstimator(','function newHistoryEntry('),between('// BEGIN CLIP INTERVAL SNAPSHOT','// END CLIP INTERVAL SNAPSHOT'),'return {snapshot:clipIntervalSnapshot,pair:clipIntervalPairStatus,window:clipIntervalWindow}'].join('\n'))();
const files=process.argv.slice(2);if(!files.length)throw Error('Supply authorized isolated exercise WAVs');
const rows=[],counts=[];
for(const [i,file] of files.entries()){
 const a=analyzeFile(file),centers=a.pitchCenters?.centers||[];
 let count=0;
 for(let j=1;j<centers.length;j++){
  const x=centers[j-1],y=centers[j];
  // Anchor choices are the app's own reference centers, fixed across
  // all variants to measure sensitivity only, not correctness.
  if(y.start_s<x.end_s||[x,y].some(c=>c.end_s-c.start_s<.12||c.center_hz<40||c.center_hz>2200))continue;
  count++;
  function take(shift,phase){
   const note=c=>({target_hz:c.center_hz,start_s:c.start_s+shift,end_s:c.end_s+shift});
   if(x.start_s+shift<0||y.end_s+shift>a.duration)return null;
   const m=measure(a.frames,{first:note(x),second:note(y),duration_s:a.duration,hop_s:a.hopSamples/a.sampleRate,phase},a.octaveAlternatives,a.periodicMotion);
   const q={...a,targetIntervalPractice:m},w=window(q);
   return w?snapshot(q,{...w,duration_s:w.end_s-w.start_s}):null;
  }
  for(const phase of ['whole','middle']){
   const p=take(0,phase);if(!p)continue;
   for(const shift of [-.04,.04,-.08,.08]){
    const q=take(shift,phase);if(!q)continue;
    const both=p.paired&&q.paired;
    rows.push({source:i,phase,shift,status:pair(p,q),both,delta:both?Math.abs(q.observed_interval_cent-p.observed_interval_cent):null,
      first:both?Math.abs(q.first.error_cent-p.first.error_cent):null,second:both?Math.abs(q.second.error_cent-p.second.error_cent):null});
   }
  }
 }
 counts.push(count);
}
const report=[];
for(const phase of ['whole','middle'])for(const shift of [.04,.08]){
 const a=rows.filter(x=>x.phase===phase&&Math.abs(x.shift)===shift),both=a.filter(x=>x.both),same=both.filter(x=>x.status==='same');
 const max=(x,k)=>x.length?Math.max(...x.map(z=>z[k])):null;
 report.push({phase,shift,n:a.length,paired:both.length,formalSame:same.length,held:a.filter(x=>x.status==='held').length,different:a.filter(x=>x.status==='different').length,
   intervalDeltaMax:max(both,'delta'),sameIntervalDeltaMax:max(same,'delta'),sameOver10:same.filter(x=>x.delta>10).length,
   individualDeltaMax:both.length?Math.max(max(both,'first'),max(both,'second')):null});
}
console.log(JSON.stringify({files:files.length,referencePairs:counts,report}));
