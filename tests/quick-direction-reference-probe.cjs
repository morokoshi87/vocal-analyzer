'use strict';
// Aggregate-only validation of the actual quick single-note direction cue.
// Existing fixed isolated vowel exercises; 4 additional hypothetical goals
// per recording do not imply extra independent performances or intended notes.
const assert=require('node:assert/strict'),path=require('node:path');
const {html,filesFor,referencesFor,readResampled}=require('./quick-live-probe-input.cjs');
const {analyzePCM}=require('./reanalyze.cjs'),{quick,strict}=require('./quick-residual-support-probe.cjs');
const {measureTargetPractice}=require('./target-practice-probe.cjs');
const between=(a,b)=>{
 const i=html.indexOf(a),j=html.indexOf(b,i+1);
 assert.ok(i>=0&&j>i);return html.slice(i,j);
};
const direction=new Function(between('// BEGIN PRACTICE NEXT FOCUS','// END PRACTICE NEXT FOCUS')+'\n'+
 between('function quickObservedValue(','// The first visible next step follows')+'\nreturn quickPitchDirection')();
const fresh=()=>({count:0,supported:0,noDirection:0,up:0,down:0,refUnknown:0,refKnown:0,agreeDirection:0,refSmall:0,wrongSign:0,maxDifference:null});
const referenceFrames=(analysis,r1,r2)=>analysis.frames.map(p=>({t:p.t,f:strict(r1,r2,p.t)}));
function evaluateCase(a,reference,target,row){
 const q=quick(a,target),s=q.selected;
 // Prospective only in this explicitly hypothetical fixed goal test. The
 // external recording does not become a new real app-recorded trial.
 const d=direction({snapshot:s?{...s,prospective:true}:null,analysis:a},'target:center');
 row.count++;
 if(!q.supported){assert.equal(d,'');return}
 row.supported++;
 if(!d){row.noDirection++;return}
 assert.ok(d==='高い'||d==='低い');row[d==='高い'?'up':'down']++;
 const z=measureTargetPractice(reference,{...q.r,target_hz:target,intent:'direct',hop_s:a.hopSamples/a.sampleRate}).whole;
 if(z.status!=='measured'||z.coverage_pct<80){row.refUnknown++;return}
 row.refKnown++;
 const cent=z.signed_median_cent;
 row.maxDifference=Math.max(row.maxDifference??0,Math.abs(cent-s.center_cent));
 if((d==='高い'&&cent>=0)||(d==='低い'&&cent<=0)){row.wrongSign++;return}
 if(Math.abs(cent)<50)row.refSmall++;else row.agreeDirection++;
}
function run(dirs){
 assert.equal(dirs.length,3);
 const files=filesFor(dirs),refs=referencesFor(files),agg={};
 assert.equal(files.length,64);
 const notes={c1:60,e1:64,c:48,g:55};
 for(let i=0;i<files.length;i++){
  const f=files[i],prefix=path.basename(f.file).split('_')[0],nominal=notes[prefix],r1=refs[2*i],r2=refs[2*i+1];
  assert.ok(Number.isInteger(nominal));
  for(const rate of [44100,48000]){
   const a=analyzePCM(readResampled(f.file,rate),rate,.005),reference=referenceFrames(a,r1,r2);
   for(const offset of [-2,-1,0,1,2]){
    const target=440*2**((nominal+offset-69)/12),key=[f.group,rate,offset===0?'nominal':'hypothetical'].join('/');
    evaluateCase(a,reference,target,agg[key]??=fresh());
   }
  }
 }
 return agg;
}
if(require.main===module)console.log(JSON.stringify(run(process.argv.slice(2)),null,2));
module.exports={evaluateCase,fresh,referenceFrames,run};
