'use strict';
// Study-only diagnostic; run on explicitly authorized isolated scale
// exercises, not songs or mixed datasets. No audio/time/contour output.
// Selection uses only Praat AC at two settings, before application analysis.
// These are independently selected F0 transition windows, NOT annotated
// notes, stylistic glissandi, or correct technique.
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const {analyzeFile}=require('./reanalyze.cjs');
const {loadPraat}=require('./interval-review-reference.cjs');
const {referenceAgreement}=require('./glide-review-reference.cjs');
const {makeSnapshot}=require('./practice-feedback-material.cjs');
const STEP=.01, EPS=1e-7, cents=hz=>1200*Math.log2(hz/440);
const quantile=(a,q)=>{const b=[...a].sort((x,y)=>x-y),p=(b.length-1)*q,i=Math.floor(p);return b[i]+(b[Math.min(i+1,b.length-1)]-b[i])*(p-i)};
function stationaryBlock(ref,start,end){
 const f=ref.filter(p=>p.t>=start-EPS&&p.t<end-EPS&&p.hz>0&&Number.isFinite(p.hz)).map(p=>cents(p.hz));
 if(f.length*STEP+EPS<.8*(end-start)||f.length<2)return null;
 const spread=quantile(f,.9)-quantile(f,.1);
 return spread<=60?{center:quantile(f,.5),spread}:null;
}
function selectWindows(refs,duration,length){
 // Two predetermined, nonoverlapping block grids; no app F0 or intended pitch.
 if(refs.length!==2||![.1,.2].includes(length))throw Error('Two reference settings and fixed grid required');
 const blocks=[];
 for(let i=0;(i+1)*length<=duration+EPS;i++){
  const start=i*length,end=(i+1)*length,values=refs.map(r=>stationaryBlock(r,start,end));
  if(values.every(Boolean)&&Math.abs(values[0].center-values[1].center)<=15)blocks.push({i,start,end,centers:values.map(v=>v.center)});
 }
 const windows=[];let distant=0,same=0,outside=0;
 for(let i=1;i<blocks.length;i++){
  const a=blocks[i-1],b=blocks[i],d=a.centers.map((v,k)=>b.centers[k]-v);
  if(b.start-a.end>.35+EPS){distant++;continue}
  if(d.every(v=>Math.abs(v)<70)){same++;continue}
  if(d.some(v=>Math.abs(v)<70||Math.abs(v)>1200)||Math.sign(d[0])!==Math.sign(d[1])){outside++;continue}
  windows.push({start_s:a.start,end_s:b.end,centers:[a.centers,b.centers]});
 }
 return {blocks:blocks.length,windows,distant,same,outside};
}
function crossingTime(ref,w,index){
 const a=w.centers[0][index],b=w.centers[1][index],d=b-a;
 const points=ref.filter(p=>p.t>=w.start_s-EPS&&p.t<w.end_s-EPS);
 if(points.length<3||points[0].t-w.start_s>STEP+EPS||w.end_s-points.at(-1).t>STEP+EPS||
    points.some(p=>p.hz<=0||!Number.isFinite(p.hz)))return null;
 const times=[[],[]],levels=[.1,.9];
 for(let i=1;i<points.length;i++){
  const p=points[i-1],q=points[i],x=cents(p.hz),y=cents(q.hz);
  if(q.t-p.t>STEP+EPS||Math.abs(y-x)>100)return null;
  const u=(x-a)/d,v=(y-a)/d;
  for(let k=0;k<2;k++){
   const t=levels[k];
   // Both directions count, so a repeated crossing or bounce is uncertain.
   if(u<t&&v>=t||u>=t&&v<t)times[k].push(p.t+(q.t-p.t)*(t-u)/(v-u));
  }
 }
 if(times.some(t=>t.length!==1)||times[1][0]<=times[0][0])return null;
 return {width:d,time_ms:(times[1][0]-times[0][0])*1000};
}
function independentCrossing(refs,w){
 const c=refs.map((ref,i)=>crossingTime(ref,w,i));
 return c.every(Boolean)&&Math.abs(c[0].width-c[1].width)<=10&&Math.abs(c[0].time_ms-c[1].time_ms)<=20?c[0]:null;
}
const fresh=()=>({files:0,blocks:0,windows:0,distant:0,same:0,outside:0,app_measured:0,app_supported:0,reference_crossing:0,reference_shared:0,
 joint_crossing:0,joint_crossing_supported:0,joint_shared:0,joint_shared_supported:0,status:{},warning:{},
 cross_width:[],cross_time:[],shared_width:[],shared_time:[]});
function record(out,s,cross,shared){
 const measured=s.status==='measured',supported=measured&&!s.warning;
 out.app_measured+=+measured;out.app_supported+=+supported;
 out.reference_crossing+=+!!cross;out.reference_shared+=+!!shared;
 out.status[s.status]=(out.status[s.status]||0)+1;
 for(const w of s.warning.split('、').filter(Boolean))out.warning[w]=(out.warning[w]||0)+1;
 for(const [k,r] of [['crossing',cross],['shared',shared]]){
  if(!measured||!r)continue;
  out['joint_'+k]++;out['joint_'+k+'_supported']+=+supported;
  const prefix=k==='crossing'?'cross':'shared';
  out[prefix+'_width'].push(Math.abs(s.change_cent-r.width));out[prefix+'_time'].push(Math.abs(s.duration_ms-r.time_ms));
 }
}
function finish(out){
 const stat=a=>a.length?{mean:a.reduce((x,y)=>x+y,0)/a.length,max:Math.max(...a)}:null;
 const {cross_width,cross_time,shared_width,shared_time,...counts}=out;
 return {...counts,cross_width_difference_cent:stat(cross_width),cross_time_difference_ms:stat(cross_time),
 shared_width_difference_cent:stat(shared_width),shared_time_difference_ms:stat(shared_time)};
}
// All eight source files were explicitly frozen before analysis. Original
// VocalSet CC BY 4.0 (Wilkins/Seetharaman/Wahl/Pardo, DOI 10.5281/zenodo.1442513);
// fixed official F2 blobs and fixed derivative scales only.
const SOURCES=new Map([
 ['adfc175b465b06a63c33a9981667445ac0b0e762','straight_control'],
 ['ba919c8a6da035d780cd3a36d2aed3c2e8bd6493','vibrato_scale'],
 ['2839cde15998e700305688c2d4cf90966b8edcd60d2d4e5ae34d2b335afcade8','vibrato_scale'],
 ['3343412a3b862e94db7b576535814c6f37124162a618745845ae273115400e79','vibrato_scale'],
 ['1dbeb595ad22c0eb92645569edeee31d225fbe3aaa929de101add354638bd355','vibrato_scale'],
 ['6194410893436242e0292a209229624ff54a2173e152f8ab688dfd5c8359369d','vibrato_scale'],
 ['391a03e0f2811f4d1454dddf33ee9f23c11901d0a5f07faf6d68e2f6fdc423b1','vibrato_scale'],
 ['bb4b0b8396ee075adf8392e8547e9d3459646489f0a5e7ce9bc1710d371dc758','vibrato_scale'],
]);
function frozenSources(files){
 if(files.length!==SOURCES.size)throw Error('Exactly eight fixed individual exercises required');
 const seen=new Set();
 return files.map(file=>{
  const b=fs.readFileSync(file),sha256=crypto.createHash('sha256').update(b).digest('hex'),
    blob=crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
  const sha=SOURCES.has(sha256)?sha256:SOURCES.has(blob)?blob:null;
  if(!sha||seen.has(sha))throw Error('Source is unrecognized or duplicated');
  seen.add(sha);return {file,kind:SOURCES.get(sha)};
 });
}
function run(files){
 const fixed=frozenSources(files),reports=new Map();
 for(const {file,kind} of fixed){
  const refs=[loadPraat(file,60,1600),loadPraat(file,90,800)];
  // Duration comes from WAV metadata, not app F0 or candidate selection.
  const {execFileSync}=require('node:child_process');
  const duration=Number(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',file],{encoding:'utf8'}));
  if(!Number.isFinite(duration)||duration<=0)throw Error('Missing duration');
  const selected=[.1,.2].map(length=>({length,...selectWindows(refs,duration,length)}));
  const a=analyzeFile(file);
  for(const {length,blocks,windows,distant,same,outside} of selected){
   // Group based on frozen source hashes, never app output.
   const key=length+'s:'+kind,out=reports.get(key)||fresh();reports.set(key,out);
   out.files++;out.blocks+=blocks;out.windows+=windows.length;out.distant+=distant;out.same+=same;out.outside+=outside;
   for(const w of windows){
    const crossing=independentCrossing(refs,w),shared=referenceAgreement(refs,w);
    const s=makeSnapshot(a,{task:'glide',glide_start_s:w.start_s,glide_end_s:w.end_s}).snapshot;
    record(out,s,crossing,shared);
   }
  }
 }
 return {scope:'natural scale exercise reference-conditioned transitions, not note boundaries, intended glides, quality or physical truth',
  selection:'fixed 100/200ms grids; both AC settings >=80% support, p90-p10 <=60c, median agreement <=15c; consecutive eligible blocks <=350ms gap, both signed change 70-1200c',
  reference:'independent stable-block centered crossing and shared app observation method on Praat separately; both AC settings width <=10c and time <=20ms disagreement',
  reports:Object.fromEntries([...reports.entries()].map(([k,v])=>[k,finish(v)]))};
}
function selfTest(){
 // Fixed mathematical isolated note levels and a continuous transition, not music.
 const hz=c=>440*2**(c/1200);
 const curve=Array.from({length:80},(_,i)=>{const t=i*.01+.005;return {t,hz:hz(t<.2?0:t>=.4?200:1000*(t-.2))}});
 const refs=[curve,curve.map(x=>({...x,hz:x.hz*2**(3/1200)}))];
 const sel=selectWindows(refs,.8,.2);
 assert.equal(sel.windows.length,1);
 const c=independentCrossing(refs,sel.windows[0]);assert.ok(c);assert.ok(Math.abs(c.width-200)<1e-8);assert.ok(Math.abs(c.time_ms-160)<1e-8);
 const gap=curve.map((p,i)=>i===30?{...p,hz:0}:p);
 assert.equal(independentCrossing([curve,gap],sel.windows[0]),null);
 const descending=curve.map(p=>({...p,hz:hz(-cents(p.hz))})),downRefs=[descending,descending];
 const down=selectWindows(downRefs,.8,.2);
 assert.equal(down.windows.length,1);assert.ok(Math.abs(independentCrossing(downRefs,down.windows[0]).width+200)<1e-8);
 assert.equal(independentCrossing([curve,curve.map((p,i)=>i===25?{...p,hz:hz(0)}:p)],sel.windows[0]),null);
 const jump=curve.map(p=>({...p,hz:hz(p.t<.3?0:200)}));
 assert.equal(independentCrossing([jump,jump],sel.windows[0]),null);
 const offset=curve.map(p=>({...p,hz:p.hz*2**(40/1200)}));
 assert.equal(selectWindows([curve,offset],.8,.2).windows.length,0);
 assert.throws(()=>frozenSources([]),/Exactly eight/);
 console.log('PASS independent fixed reference windows: known isolated transition, missing support, jump, reference disagreement');
}
if(require.main===module){try{if(process.argv[2]==='--self-test')selfTest();else console.log(JSON.stringify(run(process.argv.slice(2)),null,2))}catch(e){console.error('Scale transition diagnostic failed:',e.message);process.exitCode=1}}
module.exports={selfTest,selectWindows,independentCrossing,stationaryBlock,crossingTime,frozenSources};
