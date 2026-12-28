'use strict';
// Local-only diagnostic of the simple periodic screen on authorized isolated
// voice exercises. Never load a song, publish audio, or imply technique truth.
const fs=require('node:fs'),path=require('node:path');
const {analyzeFile}=require('./reanalyze.cjs'),{measureCycles}=require('./periodic-cycle-probe.cjs'),{app}=require('./practice-feedback-material.cjs');
const {loadPraat}=require('./interval-review-reference.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const i=html.indexOf('// BEGIN QUICK PERIODIC SUPPORT'),j=html.indexOf('// END QUICK PERIODIC SUPPORT',i);
if(i<0||j<=i)throw Error('Quick periodic support unavailable');
const select=new Function(html.slice(i,j)+'\nreturn quickPeriodicSelection')();
const fresh=()=>({recordings:0,selection:{},speed_displayed:0,width_displayed:0,width_held_fast:0,snapshot_warning:0,
 speed_reference_agreed:0,width_reference_agreed:0,speed_joint:0,width_joint:0,max_speed_difference_hz:null,max_width_difference_cent:null});
function observations(detail,event){
 const q=[detail.crest_to_crest,detail.trough_to_trough];
 if(q.some(x=>x.count<3||x.support_fraction<.5||x.cycles.some(c=>c.recovered_frame_count>0)))return {speed:null,width:null};
 return {speed:q.map(x=>x.rate_hz.median),width:event.rate_hz<6&&q.every(x=>x.cycles.every(c=>c.rate_hz<6))?q.map(x=>x.extent_cent.median):null};
}
function agreed(a,b,max){
 return Array.isArray(a)&&Array.isArray(b)&&a.length===2&&b.length===2&&a.every((v,i)=>Number.isFinite(v)&&Number.isFinite(b[i])&&Math.abs(v-b[i])<=max);
}
function add(out,analysis,reference){
 out.recordings++;
 const sel=select(analysis);out.selection[sel.reason]=(out.selection[sel.reason]??0)+1;
 if(!sel.range)return;
 const event=analysis.periodicMotion[sel.index];
 analysis.periodicCycleDetail={event_index:sel.index,...measureCycles(analysis.frames,event)};
 const snap=app.periodic(analysis,sel.range);
 if(!snap)throw Error('Actual snapshot missing');
 const both=[snap.crest,snap.trough],speed=!snap.warning;
 const width=speed&&both.every(x=>x.fast_width===0&&x.rate_hz<6);
 out.speed_displayed+=+speed;out.width_displayed+=+width;out.snapshot_warning+=+!!snap.warning;
 out.width_held_fast+=+(speed&&!width);
 if(!reference)return;
 // Same app-defined event interval, guide rate, prominence and post-F0
 // calculation on separate Praat F0. Not independent event boundaries or
 // ground truth. Both Praat settings must support the relevant statistic.
 const refs=reference.map(frames=>observations(measureCycles(frames,event),event));
 const speedRef=agreed(refs[0].speed,refs[1].speed,.2),widthRef=agreed(refs[0].width,refs[1].width,10);
 out.speed_reference_agreed+=+speedRef;out.width_reference_agreed+=+widthRef;
 if(speed&&speedRef){
  out.speed_joint++;out.max_speed_difference_hz=Math.max(out.max_speed_difference_hz??0,...refs.flatMap(r=>r.speed.map((v,i)=>Math.abs(v-both[i].rate_hz))));
 }
 if(width&&widthRef){
  out.width_joint++;out.max_width_difference_cent=Math.max(out.max_width_difference_cent??0,...refs.flatMap(r=>r.width.map((v,i)=>Math.abs(v-both[i].observed_width_cent))));
 }
}
function run(args){
 const [mode,...dirs]=args;if(!['--reference','--app-only'].includes(mode)||!dirs.length)throw Error('Usage');
 const groups={};
 for(const d of dirs){
  const out=fresh(),files=fs.readdirSync(d).filter(f=>f.endsWith('.wav')).sort();
  if(!files.length)throw Error('Expected private WAV controls');
  for(const name of files){
   const p=path.join(d,name),a=analyzeFile(p);
   const ref=mode==='--reference'&&select(a).range?[loadPraat(p,60,1600),loadPraat(p,90,800)].map(q=>q.map(x=>({t:x.t,f:x.hz>0?x.hz:null}))):null;
   add(out,a,ref);
  }
  groups['group'+(Object.keys(groups).length+1)]=out;
 }
 return {scope:'isolated exercise controls, single candidate only; conditional on app event windows',reference:mode==='--reference'?'one independent estimator at two settings; same cycle calculation; agreement within .2Hz/10cent for both bases; not truth':null,groups};
}
if(require.main===module)try{console.log(JSON.stringify(run(process.argv.slice(2)),null,2))}catch{console.error('Private periodic diagnostic failed');process.exitCode=1}
module.exports={fresh,add,agreed,observations,run};
