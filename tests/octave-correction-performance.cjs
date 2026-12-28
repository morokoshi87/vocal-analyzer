'use strict';
// Optional local compute stress, not a device/browser speed claim. Original
// mathematical single-note controls; no external decoder or microphone.
const assert=require('node:assert/strict');
const {applyOctaveContinuityCandidate,correctOctaveContinuityAsync}=require('./octave-continuity-candidate.cjs');
async function run(){
 const sr=12000,secs=30,x=Float32Array.from({length:sr*secs},(_,i)=>{
  const phase=2*Math.PI*220*i/sr;return .025*Math.sin(phase)+.18*Math.sin(2*phase)+.025*Math.sin(3*phase);
 });
 const frames=Array.from({length:2960},(_,i)=>({t:.2+i*.01,f:440,q:.99,windowMs:16,candidates:[{f:220,q:.97,ms:32},{f:440,q:.99,ms:16}]}));
 const a=structuredClone(frames),b=structuredClone(frames);
 let begin=performance.now(),n=applyOctaveContinuityCandidate(x,sr,a),syncMs=performance.now()-begin;
 let ticks=0,largest=0,previous=performance.now();begin=previous;
 const m=await correctOctaveContinuityAsync(x,sr,b,()=>{
  const t=performance.now();largest=Math.max(largest,t-previous);previous=t;ticks++;
 });
 const asyncMs=performance.now()-begin;
 assert.equal(n,2960);assert.equal(m,n);assert.deepEqual(a,b);
 const long=Array.from({length:30000},(_,i)=>({t:i*.01,f:null,q:null,windowMs:null,candidates:[]}));
 let idleTicks=0,now=performance.now();const no=await correctOctaveContinuityAsync(new Float32Array(sr*300),sr,long,()=>idleTicks++);assert.equal(no,0);
 return {scope:'isolated node CPU, no decode or phone timing',corrected30s:n,syncMs,asyncMs,ticks,maxTickIntervalMs:largest,noCandidate300sMs:performance.now()-now,idleTicks};
}
if(require.main===module)run().then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.name);process.exitCode=1});
module.exports={run};
