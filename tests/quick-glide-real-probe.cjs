'use strict';
// Aggregate-only diagnostic on authorized, local isolated voice exercises.
// Used with the fixed sources from glide-review-calibration.py. No download,
// case ID/F0 export, song material, or independent technique-quality claim.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {analyzeFile}=require('./reanalyze.cjs'),{loadPraat,referenceNote}=require('./interval-review-reference.cjs'),{parseNote}=require('./target-practice-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const between=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<=i)throw Error('App source changed');return html.slice(i,j)};
const block=k=>between('// BEGIN '+k,'// END '+k);
const {select,snapshot,render,observe,endpoints}=new Function([
 between('function historyEstimator(','function newHistoryEntry('),block('GLIDE OBSERVATION'),block('CLIP GLIDE SNAPSHOT'),block('TARGET PRACTICE'),block('CLIP TARGET SNAPSHOT'),
 between('function octaveOverlap(','function formatOctaveNotice('),
 block('PRACTICE NEXT FOCUS'),block('QUICK INTERVAL SUPPORT'),block('QUICK GLIDE SUPPORT'),
 'return {select:quickGlideSelection,snapshot:quickGlideSnapshot,render:quickGlideResultText,observe:measureGlideObservation,endpoints:quickGlideEndpoints}'
].join('\n'))();
const fresh=()=>({recordings:0,selection:{},status:{},supported:0,held:0,reference_agreed:0,joint_supported:0,max_width_difference_cent:null,max_time_difference_ms:null,endpoint_supported:0,endpoint_reference_agreed:0,endpoint_joint:0,max_endpoint_diff_cent:null});
function ref(series,range){
 const c={kind:'selected_window',anchor_kind:'observed_endpoints',start_s:range.start_s,end_s:range.end_s};
 const a=series.map(rows=>observe(rows.map(p=>({t:p.t,f:p.hz||null})),c));
 if(a.some(x=>x.status!=='measured')||Math.abs(a[0].change_cent-a[1].change_cent)>10||Math.abs(a[0].duration_10_90_s-a[1].duration_10_90_s)>.02)return null;
 return a;
}
function assess(wav,out,goal=null){
 const a=analyzeFile(wav),sel=select(a),snap=snapshot(a,sel);
 const ends=goal?endpoints(a,sel,goal):null;
 const text=render(snap,goal??{first_note:'指定なし',second_note:'指定なし'},sel.reason,ends);
 const supported=!!snap&&!snap.warning&&snap.status==='measured';
 if(supported!==text.includes('高さの変化：約')||supported!==text.includes('移動の時間：約'))throw Error('Rendering disagrees with snapshot');
 out.recordings++;out.selection[sel.reason]=(out.selection[sel.reason]??0)+1;
 const status=snap?.status??'unselected';out.status[status]=(out.status[status]??0)+1;
 out.supported+=+supported;out.held+=+!supported;
 const series=sel.range?[[60,1600],[90,800]].map(([f,h])=>loadPraat(wav,f,h)):null;
 const r=series?ref(series,sel.range):null;
 if(ends){
  for(const [i,e] of ends.entries()){
   const target=parseNote(i===0?goal.first_note:goal.second_note),w=i===0?{start_s:sel.range.start_s,end_s:sel.range.start_s+.3}:{start_s:sel.range.end_s-.3,end_s:sel.range.end_s};
   const valid=e?.measured&&!e.uncertain,ref=series.map(q=>referenceNote(q,w,target,'whole'));
   const agreed=ref.every(x=>x.median!==null)&&Math.abs(ref[0].median-ref[1].median)<=10;
   out.endpoint_supported+=+valid;out.endpoint_reference_agreed+=+agreed;
   if(valid&&agreed){out.endpoint_joint++;out.max_endpoint_diff_cent=Math.max(out.max_endpoint_diff_cent??0,...ref.map(x=>Math.abs(x.median-e.center_cent)))}
  }
 }
 out.reference_agreed+=+!!r;
 if(supported&&r){
  out.joint_supported++;
  out.max_width_difference_cent=Math.max(out.max_width_difference_cent??0,...r.map(x=>Math.abs(x.change_cent-snap.change_cent)));
  out.max_time_difference_ms=Math.max(out.max_time_difference_ms??0,...r.map(x=>Math.abs(x.duration_10_90_s*1000-snap.duration_ms)));
 }
}
function run(root,outdir){
 const groups={original_vqs:fresh(),time_mapped_vqs:fresh(),padded_time_map:fresh(),natural_boundary:fresh()};
 if(fs.existsSync(outdir))throw Error('Use new private output directory');
 fs.mkdirSync(outdir,{mode:0o700});
 for(let i=1;i<=4;i++){
  assess(path.join(root,'vqs',`c1_a_normal_S${i}.wav`),groups.original_vqs,{first_note:'C4',second_note:'C4'});
  const pair=i<=2?['B3','C#4']:['A#3','D4'];if(i%2===0)pair.reverse();
  const goal={first_note:pair[0],second_note:pair[1]};
  const derived=path.join(root,'derived',`warp-${i}.wav`);assess(derived,groups.time_mapped_vqs,goal);
  // Exact 0.6 seconds of digital zero before and after; no change to original.
  const p=path.join(outdir,`warp-${i}.wav`);
  execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',derived,'-af','adelay=600:all=1,apad=pad_dur=0.6','-c:a','pcm_s16le',p],{stdio:'ignore'});
  assess(p,groups.padded_time_map,goal);
 }
 for(const k of ['modal-soft','modal-onset','loft-transition','hmm'])assess(path.join(root,k+'.wav'),groups.natural_boundary);
 return {scope:'same all-pitch window conditional on app selection; VQS time maps artificial; HFA gestures not intended single glide; no natural glide or pedagogical ground truth',reference:'Praat AC at 60–1600 and 90–800 Hz, 10ms step; both same observer and agree within 10cent/20ms; no independent segmentation',groups};
}
if(require.main===module)try{
 if(process.argv.length!==4)throw Error('Usage: source output');
 console.log(JSON.stringify(run(process.argv[2],process.argv[3]),null,2));
}catch(e){console.error('Private quick glide validation failed: '+e.name);process.exitCode=1}
module.exports={run};
