'use strict';
// Aggregate-only comparison of observed band time in fixed isolated vowels.
// Reference F0 is independent of the app but is not a truth label for singing.
const assert=require('node:assert/strict'),path=require('node:path');
const {html,filesFor,referencesFor,readResampled,voiced}=require('./quick-live-probe-input.cjs');
const {analyzePCM}=require('./reanalyze.cjs'),{quick,strict}=require('./quick-residual-support-probe.cjs');
const {measureSustainedRange:measure}=require('./sustained-range-core.cjs');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i);return html.slice(i,j)};
const block=k=>between('// BEGIN '+k,'// END '+k);
const nearTime=new Function([block('PRACTICE NEXT FOCUS'),block('SUSTAINED RANGE CORE'),
 between('function quickObservedValue(','// A half semitone is a conservative presentation guard'),
 'return quickNearTime'].join('\n'))();
const fresh=()=>({n:0,supported:0,refKnown:0,refUnknown:0,fullOverPoint1:0,sharedOverPoint1:0,fullOverPoint5:0,
 guardShiftOverPoint1:0,guardShiftCatchesFullOverPoint1:0,statusMismatch:0,totalOverPoint1:0,totalOverPoint5:0,
 maxFullDifference:null,maxSharedDifference:null,maxTotalDifference:null,maxSharedTotalDifference:null});
function evaluate(a,q,ref,midi,tol,out){
 out.n++;if(!q.supported)return;
 out.supported++;
 const task={...q.r,tolerance_cent:tol,min_hold_s:.5};
 const reference={...a,frames:ref};
 const appShared={...a,frames:a.frames.map((p,i)=>voiced(p.f)&&voiced(ref[i].f)?p:{...p,f:null})};
 const refShared={...a,frames:ref.map((p,i)=>voiced(p.f)&&voiced(a.frames[i].f)?p:{...p,f:null})};
 const r=measure(a,task),v=measure(reference,task),ac=measure(appShared,task),rc=measure(refShared,task);
 if(v.voiced_s/q.r.duration_s<.8){out.refUnknown++;return}
 out.refKnown++;
 const row=x=>x.notes.find(n=>n.note_midi===midi);
 const dur=x=>row(x)?.longest?.duration_s??0,total=x=>row(x)?.eligible_s??0;
 const full=Math.abs(dur(r)-dur(v)),shared=Math.abs(dur(ac)-dur(rc));
 const all=Math.abs(total(r)-total(v)),sharedTotal=Math.abs(total(ac)-total(rc));
 const guard=Math.abs(dur(r)-(row(r)?.inner_longest_s??0))>.100001;
 out.fullOverPoint1+=+(full>.100001);out.sharedOverPoint1+=+(shared>.100001);out.fullOverPoint5+=+(full>.500001);
 out.guardShiftOverPoint1+=+guard;out.guardShiftCatchesFullOverPoint1+=+(guard&&full>.100001);
 out.statusMismatch+=+((dur(r)>=.5-1e-8)!==(dur(v)>=.5-1e-8));
 out.totalOverPoint1+=+(all>.100001);out.totalOverPoint5+=+(all>.500001);
 for(const [k,n] of Object.entries({maxFullDifference:full,maxSharedDifference:shared,maxTotalDifference:all,maxSharedTotalDifference:sharedTotal}))out[k]=Math.max(out[k]??0,n);
}
function run(dirs,hypothetical=false){
 const files=filesFor(dirs),refs=referencesFor(files),out={};
 assert.equal(files.length,64);
 const notes={c1:60,e1:64,c:48,g:55};
 for(let i=0;i<files.length;i++){
  const f=files[i],midi=notes[path.basename(f.file).split('_')[0]],target=440*2**((midi-69)/12);assert.ok(Number.isInteger(midi));
  for(const rate of [44100,48000]){
   const a=analyzePCM(readResampled(f.file,rate),rate,.005),ref=a.frames.map(p=>({t:p.t,f:strict(refs[2*i],refs[2*i+1],p.t)}));
   for(const offset of hypothetical?[-2,-1,1,2]:[0]){
    const m=midi+offset,goal=target*2**(offset/12),q=quick(a,goal);
    // Explicitly hypothetical recorded-before goal, not an extra performance.
    const state={analysis:a,snapshot:q.selected?{...q.selected,prospective:true}:null,measurement:{task:{...q.r,target_hz:goal}}};
    const actual=nearTime(state);
    if(!q.supported)assert.equal(actual,null);
    else {const r=measure(a,{...q.r,tolerance_cent:50,min_hold_s:.5});assert.ok(Math.abs(actual-(r.notes.find(n=>n.note_midi===m)?.eligible_s??0))<1e-8);}
    for(const tol of [25,50])evaluate(a,q,ref,m,tol,out[[f.group,rate,tol].join('/')]??=fresh());
   }
  }
 }
 return out;
}
if(require.main===module){const args=process.argv.slice(2),hypothetical=args[0]==='--hypothetical';console.log(JSON.stringify(run(hypothetical?args.slice(1):args,hypothetical),null,2));}
module.exports={evaluate,fresh,run};
