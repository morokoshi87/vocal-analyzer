'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {prepare,verifyPackage,SCHEMA}=require('./practice-feedback-material.cjs'),{blindSheet,validateBundle}=require('./practice-feedback-review.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'va-study-test-')),src=path.join(tmp,'src');
fs.mkdirSync(src);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function wav(file,rate,extent){
 // Known isolated mathematical exercise, not a melody or simulated expert.
 const sr=16000,n=sr*3,b=Buffer.alloc(44+n*2);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 let phase=0;for(let i=0;i<n;i++){const f=220*2**(extent*Math.sin(2*Math.PI*rate*i/sr)/1200);phase+=2*Math.PI*f/sr;b.writeInt16LE(Math.round(8000*Math.sin(phase)),44+i*2)}
 fs.writeFileSync(path.join(src,file),b);
}
wav('straight.wav',0,0);wav('slow.wav',4.5,45);wav('fast.wav',7.5,45);
const row=(case_id,file,task,focus_key,group,stratum='representative',over={})=>({
 case_id,file,task,focus_key,singer_group:'s-'+group,source_group:'o-'+group,split:'development',stratum,
 context:'固定された練習課題',target_note:task==='target'?'A3':null,intent:task==='target'?'steady':null,start_s:.1,end_s:2.8,gain:1,compare_original:false,...over
});
const spec={schema:SCHEMA,records:[
 row('case-a','straight.wav','target','target:center','a'),
 row('case-b','straight.wav','target','target:width','a','boundary',{gain:.01,compare_original:true}),
 row('case-c','slow.wav','periodic','periodic:crest_rate','b'),
 row('case-d','fast.wav','periodic','periodic:crest_width','c','boundary'),
 row('case-e','straight.wav','periodic','periodic:trough_rate','a','boundary',{context:'揺れを意図しない対照'}),
 {case_id:'case-r',repeat_of:'case-a'}
]};
try{
 const out=path.join(tmp,'out'),summary=prepare(spec,src,out);
 assert.equal(summary.primary,5);assert.equal(summary.repeats,1);
 const manifest=read(path.join(out,'manifest.json')),cues=read(path.join(out,'cues.json'));
 assert.equal(validateBundle(manifest,cues),true);assert.equal(verifyPackage(out).verified,6);
 assert.equal(manifest.records[0].material_sha256,manifest.records.at(-1).material_sha256);
 assert.equal(cues.records[0].presentation_sha256,cues.records.at(-1).presentation_sha256);
 const got=Object.fromEntries(cues.records.map(r=>[r.case_id,r.app_status]));
 assert.equal(got['case-a'],'single');assert.equal(got['case-b'],'held');assert.equal(got['case-c'],'single');assert.equal(got['case-d'],'held');assert.equal(got['case-e'],'held');
 const task=read(path.join(out,'blind','case-a','task.json'));
 assert.deepEqual(Object.keys(task).sort(),['task','context','target_note','intent','recording_relation'].sort());
 assert.doesNotMatch(JSON.stringify(task),/focus_key|app_status|source_group|split|representative|case-a/);
 const present=id=>read(path.join(out,'cue',id,'presentation.json'));
 assert.match(present('case-a').focus_card,/現在B：.*cent/);
 assert.match(present('case-b').focus_card,/保留/);
 assert.match(present('case-d').focus_card,/保留/);
 assert.equal(present('case-e').current_measurement_range,null);
 assert.ok(present('case-c').current_measurement_range.duration_s>0);
 assert.ok(fs.existsSync(path.join(out,'blind','case-b','A.wav')));
 assert.ok(!fs.existsSync(path.join(out,'blind','case-a','A.wav')));
 assert.equal(blindSheet(manifest,'rater-one').records.length,6);
 assert.doesNotMatch(JSON.stringify(summary),/case-|singer_group|source_group|source_sha256/);
 const bad=(f)=>{const copy=structuredClone(spec);f(copy);const p=path.join(tmp,'bad');assert.throws(()=>prepare(copy,src,p));assert.ok(!fs.existsSync(p));};
 bad(s=>s.records[1].split='holdout'); // same origin even with different gain
 bad(s=>s.records[1].source_group='different');bad(s=>s.records[1].singer_group='different');
 bad(s=>s.records[0].file='../not-allowed.wav');bad(s=>s.records[0].end_s=4);bad(s=>s.records[0].gain=2);
 bad(s=>s.records[0].compare_original=true);bad(s=>s.records[3].focus_key='target:center');
 bad(s=>s.records[5].repeat_of='missing');
 assert.throws(()=>prepare(spec,src,out));
 const cuePath=path.join(out,'cue','case-a','presentation.json'),orig=fs.readFileSync(cuePath);
 fs.appendFileSync(cuePath,' ');assert.throws(()=>verifyPackage(out),/material changed/);fs.writeFileSync(cuePath,orig);
 const audio=path.join(out,'blind','case-a','B.wav');fs.appendFileSync(audio,'x');assert.throws(()=>verifyPackage(out),/material changed/);
 const cli=path.join(__dirname,'practice-feedback-material.cjs'),specPath=path.join(tmp,'spec.json'),cliOut=path.join(tmp,'cli');
 fs.writeFileSync(specPath,JSON.stringify({schema:SCHEMA,records:[spec.records[0]]}));
 const r=spawnSync(process.execPath,[cli,specPath,src,cliOut],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).primary,1);
 const v=spawnSync(process.execPath,[cli,'verify',cliOut],{encoding:'utf8'});assert.equal(v.status,0,v.stderr);assert.equal(JSON.parse(v.stdout).verified,1);
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log('PASS private practice-feedback material: actual capture, independent blind/cue, source leakage, held states, repeat and file hash verification');
