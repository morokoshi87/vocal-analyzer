'use strict';
// Aggregate-only stress comparison of fixed non-song harmonic gestures.
// All references are estimates, and nominal task labels are not frame truth.
const path=require('path'),{execFileSync}=require('child_process');
const root=__dirname+'/';
const {referencesFor,readResampled,voiced,dist,nearest}=require(root+'quick-live-probe-input.cjs');
const {quick,strict}=require(root+'quick-residual-support-probe.cjs');
const {analyzePCM}=require(root+'reanalyze.cjs');
function run(directory){
 const spectral=JSON.parse(execFileSync('python',[path.join(root,'hfa-overtone-spacing.py'),directory],{encoding:'utf8',maxBuffer:8*1024*1024,env:{...process.env,OPENBLAS_NUM_THREADS:'1'}}));
 const files=Object.keys(spectral).sort().map(f=>({file:path.join(directory,f),group:f.includes('Glissando')?'sweep':'interval',midi:{A3:57,B3:59,Bflat3:58,D4:62,G3:55}[f.split('_')[3]]}));
 const refs=referencesFor(files);
const stats={};
for(let i=0;i<files.length;i++){
 const f=files[i],target=440*2**((f.midi-69)/12);
 for(const rate of [44100,48000]){
  const pcm=readResampled(f.file,rate);
  for(const gate of [.005,.0025]){
   const a=analyzePCM(pcm,rate,gate),q=quick(a,target);
   const k=[f.group,rate,gate].join('/'),o=stats[k]??={recordings:0,frames:0,refKnown:0,refNearNominal:0,joint:0,large:0,largeNominalRef:0,appNearNominal:0,appDetected:0,octaveCorrected:0,supported:0,proposed:0,altLowerCount:0,higherCount:0,periodicCount:0,selectedRefKnown:0,selectedLarge:0,selectedAppKnown:0,specKnown:0,specNearNominal:0,specPraatJoint:0,specPraatLarge:0,specAppJoint:0,specAppLarge:0,bothRefKnown:0,bothRefAppJoint:0,bothRefAppLarge:0,bothRefAppLargeSupported:0,bothRefAppLargeHigher:0,bothRefAppLargeLower:0,appLargeOtherReference:0};
   o.recordings++;o.supported+=+q.supported;o.proposed+=+!!q.proposal;o.altLowerCount+=a.octaveAlternatives.events.filter(e=>e.direction==='lower').length;o.higherCount+=a.higherHarmonicAlternatives.events.length;
   o.periodicCount+=a.periodicMotion.length;
   for(const p of a.frames){
    const ref=strict(refs[2*i],refs[2*i+1],p.t),r=voiced(ref),v=voiced(p.f),inside=q.r.start_s<=p.t&&p.t<q.r.end_s;
    o.frames++;o.refKnown+=+r;o.appDetected+=+v;o.refNearNominal+=+(r&&dist(ref,target)<100);o.appNearNominal+=+(v&&dist(p.f,target)<100);o.octaveCorrected+=+!!p.octaveCorrectionHz;
    const spec=nearest(spectral[path.basename(f.file)],p.t),sp=voiced(spec);
    o.specKnown+=+sp;o.specNearNominal+=+(sp&&dist(spec,target)<100);
    if(r&&sp){o.specPraatJoint++;o.specPraatLarge+=+(dist(spec,ref)>=600)}
    if(v&&sp){o.specAppJoint++;o.specAppLarge+=+(dist(spec,p.f)>=600)}
    if(r&&sp&&dist(ref,spec)<=50){o.bothRefKnown++;if(v){o.bothRefAppJoint++;if(dist(ref,p.f)>=600){o.bothRefAppLarge++;o.bothRefAppLargeSupported+=+(inside&&q.supported);o.bothRefAppLargeHigher+=+(p.f>ref);o.bothRefAppLargeLower+=+(p.f<ref)}}}
    if(r&&v&&sp&&dist(ref,p.f)>=600&&dist(spec,p.f)<=50)o.appLargeOtherReference++;
    if(inside){o.selectedRefKnown+=+r;o.selectedAppKnown+=+v;}
    if(r&&v){o.joint++;if(dist(ref,p.f)>=600){o.large++;o.largeNominalRef+=+(dist(ref,target)<100);if(inside)o.selectedLarge++;}}
   }
  }
 }
}
return stats;
}
if(require.main===module){if(process.argv.length!==3)throw Error('Expected fixed local isolated exercise directory');console.log(JSON.stringify(run(process.argv[2]),null,2))}
module.exports={run};
