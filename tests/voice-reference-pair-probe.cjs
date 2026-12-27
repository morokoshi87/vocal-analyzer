'use strict';
// Local isolated VQS vowel exercises only. Concatenate matched same vowel/pitch
// clips as a diagnostic of A/B selection and context, not a natural recording.
const path=require('node:path'),fs=require('node:fs'),{decode}=require('./voice-reference-compare.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{voiceRefMeasure,voiceRefCompare}=require('./voice-reference-core.cjs');
const folder=path.resolve(process.argv[2]||'');const files=fs.readdirSync(folder).filter(f=>/^(c1|e1|c|g)_(a|i|o|u)_breathy_S(?:[1-9]|10)\.wav$/.test(f));
const range=(pcm,sr,offset=0)=>({start_s:offset+pcm.length/sr*.25,end_s:offset+pcm.length/sr*.75});
const out={pairs:0,same_pitch_separate:0,same_pitch_combined:0,common_comparison:0,combined_only:0,separate_only:0,delta:{band:[],h1_h2:[],rms:[]},combined_status:{}};
for(const f of files){
 const g=f.replace('_breathy_','_pressed_');if(!fs.existsSync(path.join(folder,g)))continue;
 const x=decode(path.join(folder,f)),y=decode(path.join(folder,g));if(x.rate!==y.rate)throw Error('Unequal rates');const sr=x.rate,silence=Math.round(sr*.5),offset=(x.pcm.length+silence)/sr,z=new Float32Array(x.pcm.length+silence+y.pcm.length);z.set(x.pcm);z.set(y.pcm,x.pcm.length+silence);
 const a=voiceRefMeasure(x.pcm,sr,analyzePCM(x.pcm,sr),range(x.pcm,sr)),b=voiceRefMeasure(y.pcm,sr,analyzePCM(y.pcm,sr),range(y.pcm,sr));b.range=range(y.pcm,sr,offset);const separate=voiceRefCompare(a,b,true);
 const whole=analyzePCM(z,sr),aa=voiceRefMeasure(z,sr,whole,range(x.pcm,sr)),bb=voiceRefMeasure(z,sr,whole,range(y.pcm,sr,offset)),combined=voiceRefCompare(aa,bb,true);out.pairs++;
 const cs=combined.status==='observed_difference',ss=separate.status==='observed_difference';out.same_pitch_separate+=ss;out.same_pitch_combined+=cs;out.common_comparison+=cs&&ss;out.combined_only+=cs&&!ss;out.separate_only+=ss&&!cs;out.combined_status[combined.status]=(out.combined_status[combined.status]||0)+1;
 for(const k of Object.keys(out.delta))if(Number.isFinite(separate[k])&&Number.isFinite(combined[k]))out.delta[k].push(Math.abs(separate[k]-combined[k]));
}
for(const k of Object.keys(out.delta)){const a=out.delta[k];out.delta[k]={common:a.length,mae:a.length?a.reduce((s,x)=>s+x,0)/a.length:null,max:a.length?Math.max(...a):null}}
console.log(JSON.stringify(out,null,2));
