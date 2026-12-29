'use strict';
// Aggregate-only independent comparator. Fixed lawful isolated VQS vowels
// (PDM 1.0), no songs, no user data or musical/quality truth. The interval
// and damage locations are constructed in advance, never chosen by app F0.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const {analyzePCM}=require('./reanalyze.cjs'),{loadPraat,referenceNote}=require('./interval-review-reference.cjs'),{parseNote}=require('./target-practice-probe.cjs'),{app}=require('./practice-feedback-material.cjs');
const DIGESTS={
 c1_a_normal_S1:'1eca2f07ea319d97a43efb17f7f48cbb76acd65552425dafd638ac455e2b2f6f',
 c1_a_normal_S2:'5b4d61bbb6b2829307dc58e24bafb00da02d300e9b7492b507bf536d48b872af',
 c1_a_normal_S3:'4fc66e17c7538b0cb3564bfece2fc0c34d965a590f0b83ff3c3447d6ac2f62ef',
 c1_a_normal_S4:'ab7bbb97af583b4d7af6d98a33c005f8200ea7281ae8de06c378433b8d5dbc65',
 c1_a_normal_S5:'21579a467a1d9904d92a653baa15d1089a780f67120953c8cd29c4cc2a3d08f8',
 c1_a_normal_S6:'60bcf1aa5e7ce02e683ac9a955272f806f300ccd3fcaa255caf791aae69ea844',
 c1_a_normal_S7:'27fb8e382f7d7af55ad4d05a193cbc11ada27cb4edf3b40105fc51d6ad80c9de',
 c1_a_normal_S8:'8cce22f93a2d6d45bf0d13dd3e449a75095f06349e9d385240645fdc30c9ac30',
 e1_a_normal_S1:'d2977948dea879891d0803017a56e86fa13012e2b20223b7d81e2a358f049513',
 e1_a_normal_S2:'8caf374d02a694737d95227e5b916b18e587cf1a3a855b9f70996eafcec0ac98',
 e1_a_normal_S3:'95b65e0583af20ef0f13612b41600b78adf789ca036498b4477c2d911d19bd2c',
 e1_a_normal_S4:'7d4d56d688d07c7916d4174743f6af17d1fa1e6556cd4eb62a98a1e3aac7428e',
 e1_a_normal_S5:'5bcd7ae73f76780f976db3f3734a60e6ae1c0fb77c717fc81da17b2f05000559',
 e1_a_normal_S6:'d1ddc0d46acbb5b42675dc17609526e9ce1249279b47b6a14ea813800c6278f1',
 e1_a_normal_S7:'6a597af35b8e05a0c495fd2e2ef6d7d2570912a187f21666b4b2756b81d3d47f',
 e1_a_normal_S8:'631caa65e0734245084e9716837c1a564c0da7f048da8a43ae5e00d9fd58228b'
};
function read(dir,name){
 const f=path.join(dir,name+'.wav'),b=fs.readFileSync(f);
 if(crypto.createHash('sha256').update(b).digest('hex')!==DIGESTS[name])throw Error('Unexpected fixed individual vowel');
 const opts={maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']};
 const sr=Number(JSON.parse(execFileSync('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-select_streams','a:0','-show_entries','stream=sample_rate','-of','json',f],opts)).streams?.[0]?.sample_rate);
 if(sr!==16000)throw Error('Unexpected fixed source rate');
 const pcm=execFileSync('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',f,'-map','0:a:0','-af','pan=mono|c0=c0','-c:a','pcm_f32le','-f','f32le','pipe:1'],opts);
 if(pcm.length%4||pcm.length/4<sr*1.5)throw Error('Invalid exercise duration');
 const start=Math.round((pcm.length/4-sr*1.5)/2);
 return Float32Array.from({length:sr*1.5},(_,i)=>pcm.readFloatLE((start+i)*4));
}
const VARIANTS=['gap_300ms','gap_600ms','noise_gap','first_hole','last_hole','quiet_first','quiet_last','noisy_outer'];
function stimulus(a,b,sr,kind,seed){
 if(a.length!==1.5*sr||b.length!==a.length||!VARIANTS.includes(kind))throw Error('Invalid fixed stimulus');
 const gap=kind==='gap_600ms'?.6:.3,margin=.2,first=Math.round(margin*sr),second=first+a.length+Math.round(gap*sr);
 const x=new Float32Array(second+b.length+first);
 x.set(a,first);x.set(b,second);
 const regions=[[first,first+a.length],[second,second+b.length]],scale=(lo,hi,g)=>{for(let i=lo;i<hi;i++)x[i]*=g};
 if(kind==='quiet_first')scale(...regions[0],.02);
 if(kind==='quiet_last')scale(...regions[1],.02);
 if(kind==='first_hole')scale(first+Math.round(.12*sr),first+Math.round(.24*sr),0);
 if(kind==='last_hole')scale(second+b.length-Math.round(.24*sr),second+b.length-Math.round(.12*sr),0);
 function noise(lo,hi){for(let i=lo;i<hi;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;x[i]=(seed/2**32*2-1)*.06}}
 if(kind==='noise_gap')noise(regions[0][1],second);
 if(kind==='noisy_outer')noise(0,first);
 return {x,regions:regions.map(([lo,hi])=>({start_s:lo/sr,end_s:hi/sr}))};
}
function writeWav(file,x,sr){
 const out=Buffer.alloc(44+x.length*4);out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);
 out.writeUInt32LE(16,16);out.writeUInt16LE(3,20);out.writeUInt16LE(1,22);out.writeUInt32LE(sr,24);out.writeUInt32LE(sr*4,28);out.writeUInt16LE(4,32);out.writeUInt16LE(32,34);
 out.write('data',36);out.writeUInt32LE(x.length*4,40);for(let i=0;i<x.length;i++)out.writeFloatLE(x[i],44+i*4);
 fs.writeFileSync(file,out,{mode:0o600});
}
const good=s=>!!s?.measured&&!s.uncertain;
const fresh=()=>({n:0,selection:{},path_measured:0,path_supported:0,gap_held:0,gap_either:0,gap_both:0,gap_first:0,gap_last:0,gap_reference:0,gap_joint:0,gap_joint_aligned:0,gap_support_outside_region:0,
 other_supported:0,other_support_outside_region:0,max_joint_diff_cent:null,max_aligned_joint_diff_cent:null});
function run(dirA,dirB,oldRoot){
 const old=oldRoot?require(path.resolve(oldRoot,'tests','practice-feedback-material.cjs')).app:null;
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'va-glide-gap-')),groups={};let unchangedPaths=0;
 try{
  for(let n=1;n<=8;n++){
   const sr=16000,dir=n<=4?dirA:dirB,c=read(dir,'c1_a_normal_S'+n),e=read(dir,'e1_a_normal_S'+n),down=n%2===0;
   const plan={first_note:down?'E4':'C4',second_note:down?'C4':'E4'};
   for(const kind of VARIANTS){
    const {x,regions}=stimulus(down?e:c,down?c:e,sr,kind,12345+n),a=analyzePCM(x,sr),sel=app.glideSelect(a),s=app.glideSnap(a,sel),ends=app.glideEnds(a,sel,plan),ws=app.glideWindows(a,sel);
    if(sel.reason==='gap')assert.equal(app.glideCue(s,ends,{analysis:a,selection:sel,plan,recordedPlan:plan}),null);
    if(old){const oldSel=old.glideSelect(a);assert.deepEqual(sel,oldSel);assert.deepEqual(s,old.glideSnap(a,oldSel));unchangedPaths++}
    const q=groups[kind]??=fresh();q.n++;q.selection[sel.reason]=(q.selection[sel.reason]||0)+1;
    const pathMeasured=s?.status==='measured',pathSupported=pathMeasured&&!s.warning;q.path_measured+=+pathMeasured;q.path_supported+=+pathSupported;
    const gap=sel.reason==='gap';
    if(gap){assert.equal(sel.range,null);assert.equal(s,null);q.gap_held++;q.gap_either+=+!!ends?.some(good);q.gap_both+=+!!ends?.every(good);q.gap_first+=+good(ends?.[0]);q.gap_last+=+good(ends?.[1]);}
    const rendered=app.renderQuickGlide(plan,sel,s,ends,['録音を聞く','同じ2音でもう一度'],'');
    assert.equal(rendered.text.includes('高さの変化：約'),!!pathSupported);
    assert.equal(rendered.text.includes('移動の時間：約'),!!pathSupported);
    assert.equal(rendered.text.includes('端の高さ（参考）'),!!ends?.some(good));
    if(gap&&ends?.some(good))assert.match(rendered.text,/途中で音の高さを追えない.*最初と最後の0.3秒.*途中の移動/s);
    if(!ws||!ends)continue;
    // Reference medians are independently estimated on the same *selected*
    // windows. The constructed known time regions separately check that
    // reported references correspond to the intended source piece.
    const file=path.join(temp,'probe.wav');writeWav(file,x,sr);
    const refs=gap?[loadPraat(file,60,1600),loadPraat(file,90,800)]:null;
    for(let i=0;i<2;i++){
     const w=ws[i],ok=good(ends[i]),aligned=w.start_s>=regions[i].start_s-.03&&w.end_s<=regions[i].end_s+.03;
     if(!gap){q.other_supported+=+ok;q.other_support_outside_region+=+(ok&&!aligned);continue}
     if(ok&&!aligned)q.gap_support_outside_region++;
     const target=parseNote(i?plan.second_note:plan.first_note),r=refs.map(v=>referenceNote(v,w,target,'whole'));
     const agreed=r.every(v=>v.median!==null)&&Math.abs(r[0].median-r[1].median)<=10;
     q.gap_reference+=+agreed;
     if(ok&&agreed){q.gap_joint++;const d=Math.max(...r.map(v=>Math.abs(v.median-ends[i].center_cent)));q.max_joint_diff_cent=Math.max(q.max_joint_diff_cent??0,d);
      if(aligned){q.gap_joint_aligned++;q.max_aligned_joint_diff_cent=Math.max(q.max_aligned_joint_diff_cent??0,d)}
     }
    }
   }
  }
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
 return {scope:'eight fixed singers, 16 isolated sustained vowels concatenated in time, not natural glide or quality truth',criteria:'same fixed endpoint windows, both reference settings >=80% and median agreement <=10c; intended physical source region tolerance 30ms, no repair of gaps',unchangedPaths:old?unchangedPaths:null,groups};
}
if(require.main===module){try{if(process.argv.length<4||process.argv.length>5)throw Error('Usage: subset-S1-4 subset-S5-8 [prior checkout]');console.log(JSON.stringify(run(...process.argv.slice(2)),null,2))}catch(e){console.error('Gap endpoint probe failed:',e.message);process.exitCode=1}}
module.exports={run,stimulus,DIGESTS:Object.freeze(DIGESTS)};
