'use strict';
// Aggregate-only check of the exact proposed-range preview. Existing
// full-range support and explicit selection are unchanged.
const assert=require('node:assert/strict'),path=require('node:path');
const {html,filesFor,readResampled}=require('./quick-live-probe-input.cjs');
const {analyzePCM}=require('./reanalyze.cjs'),{quick}=require('./quick-residual-support-probe.cjs');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i);return html.slice(i,j)};
const block=k=>between('// BEGIN '+k,'// END '+k);
const app=new Function([
 between('function centeredCandidates','function offlineFrame'),block('INPUT SUPPORT'),block('TARGET PRACTICE'),
 between('function historyEstimator(','function newHistoryEntry('),between('function octaveOverlap(','function formatOctaveNotice('),
 block('CLIP TARGET SNAPSHOT'),block('PRACTICE NEXT FOCUS'),block('QUICK PRACTICE SUPPORT'),
 between('function quickObservedValue(','function refreshQuickPractice('),
 'return {measureTargetPractice,clipTargetSnapshot,quickDetectedRange,quickProposedSnapshot,quickNextAction}'
].join('\n'))();
const fresh=()=>({count:0,wholeSupported:0,proposal:0,ready:0,stillHeld:0,readyCenter:null});
function measure(analysis,target,range){
 return app.measureTargetPractice(analysis.frames,{...range,target_hz:target,intent:'direct',hop_s:analysis.hopSamples/analysis.sampleRate});
}
function check(source,rate,target,out){
 const a=analyzePCM(source,rate,.005),plan={declared_before_recording:true,target_hz:target,intent:'direct',tuning_a4_hz:440};
 const analysis={...a,practicePlan:plan};
 const whole={start_s:0,end_s:a.duration,duration_s:a.duration},m=measure(analysis,target,whole);
 analysis.targetPractice=m;
 const snapshot=app.clipTargetSnapshot(analysis,whole),proposal=app.quickDetectedRange(analysis,snapshot),before=JSON.stringify(analysis);
 const q=quick(analysis,target),preview=app.quickProposedSnapshot(analysis,snapshot,proposal);
 assert.deepEqual(proposal,q.proposal);
 assert.equal(JSON.stringify(analysis),before);
 out.count++;out.wholeSupported+=+q.whole.measured*+!q.whole.uncertain;
 if(!proposal){assert.equal(preview,null);return {analysis,snapshot,proposal,preview}}
 out.proposal++;
 // The preview must be identical to the actual selected-range measurement.
 // It may be held, even when a range can be proposed.
 const actual=app.clipTargetSnapshot({...analysis,targetPractice:measure(analysis,target,proposal)},proposal);
 assert.deepEqual(actual,preview);assert.deepEqual(actual,q.selected);
 assert.equal(analysis.targetPractice,m);assert.equal(JSON.stringify(analysis),before);
 const eligible=!!(preview?.prospective&&preview.measured&&!preview.uncertain);
 const state={snapshot,analysis,proposal,proposalPreview:preview,note:'A3'};
 const result=app.quickNextAction(state,'target:center');
 assert.equal(result.kind,'detected');
 assert.equal(result.outcome.includes('測れた区間の結果を確認できます'),eligible);
 assert.equal(result.outcome.includes('見つかった区間だけでも'),!eligible);
 assert.match(result.text,/再録音は不要/);
 assert.equal(app.quickNextAction({...state,captureIssue:'録音異常'},'target:center').outcome.includes('測れた区間の結果を確認できます'),false);
 assert.equal(app.quickProposedSnapshot(analysis,snapshot,{...proposal,start_s:proposal.start_s+.1}),null);
 assert.equal(app.quickProposedSnapshot(analysis,{...snapshot,prospective:false},proposal),null);
 out[eligible?'ready':'stillHeld']++;
 if(eligible)out.readyCenter=Math.max(out.readyCenter??0,Math.abs(preview.center_cent));
 return {analysis,snapshot,proposal,preview,result};
}
function fixedInput(x,rate,kind){
 if(kind==='original')return x;
 const lead=kind==='long_margin'?1.5:.65,tail=kind==='long_margin'?1.2:.65,n=Math.round(lead*rate),m=Math.round(tail*rate);
 const y=new Float32Array(n+x.length+m);y.set(x,n);
 if(kind==='tap_margin'){
  // A brief, nonvocal tap before the isolated vowel. It may intentionally
  // make auto-proposal inappropriate; it is never called a voice.
  for(let i=0;i<Math.round(.012*rate);i++)y[Math.round(.15*rate)+i]=.025*Math.sin(.7*i)*Math.exp(-i/(rate*.002));
 }
 if(kind==='quiet_margin')for(let i=0;i<y.length;i++)y[i]*=.045;
 if(kind==='middle_gap')for(let i=n+Math.floor(x.length*.4);i<n+Math.floor(x.length*.6);i++)y[i]=0;
 if(kind==='noisy_margin'){
  let seed=0x53fb2185;for(let i=0;i<y.length;i++)if(i<n||i>=n+x.length){seed=(Math.imul(seed,1664525)+1013904223)>>>0;y[i]=.025*(2*seed/2**32-1)}
 }
 return y;
}
const kinds=['original','long_margin','tap_margin','quiet_margin','middle_gap','noisy_margin'];
function run(dirs){
 const out={},files=filesFor(dirs),notes={c1:60,e1:64,c:48,g:55};
 assert.equal(files.length,64);
 for(const f of files){
  const midi=notes[path.basename(f.file).split('_')[0]];assert.ok(Number.isInteger(midi));const target=440*2**((midi-69)/12);
  // Fixed single encoder rate; all variants derive from the same exercise,
  // not independent singers or naturally different performances.
  const rate=48000,x=readResampled(f.file,rate);
  for(const kind of kinds)check(fixedInput(x,rate,kind),rate,target,out[f.group+'/'+kind]??=fresh());
 }
 return out;
}
if(require.main===module)console.log(JSON.stringify(run(process.argv.slice(2)),null,2));
module.exports={check,fresh,fixedInput,kinds};
