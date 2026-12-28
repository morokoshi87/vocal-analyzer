'use strict';
// Fixed additional pitches from the same Proutskova singer, distinct note
// range, not independent singer or quality labels. Private aggregate only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {referencesFor,readResampled}=require('./quick-live-probe-input.cjs');
const {compare,fresh}=require('./octave-continuity-downstream-probe.cjs');
const {sweep,fresh:freshGate}=require('./quick-lower-gate-probe.cjs');
const midis={A3:57,G4:67,a4:69,c5:72,G5:79};
const expected=Object.keys(midis).flatMap(p=>['A','O'].flatMap(v=>['breathy','neutral'].map(m=>p+'_'+v+'_'+m+'.wav'))).sort();
function files(dir) {
 const names=fs.readdirSync(dir).filter(f=>f.endsWith('.wav')).sort();
 assert.deepEqual(names,expected);
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
 assert.equal(manifest.source,'https://osf.io/download/cwquj/');
 assert.deepEqual(manifest.files.map(f=>f.file).sort(),expected);
 const crypto=require('node:crypto');
 return names.map(name=>{
  const file=path.resolve(dir,name),entry=manifest.files.find(f=>f.file===name);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),entry.sha256);
  const pitch=name.split('_')[0];return {file,pitch,rate:entry.sample_rate,target:440*2**((midis[pitch]-69)/12)};
 });
}
function run(dir) {
 const input=files(dir),refs=referencesFor(input),groups=new Map();
 for(let i=0;i<input.length;i++){
  const f=input[i],r1=refs[2*i],r2=refs[2*i+1];
  for(const rate of [44100,48000]){
   const raw=readResampled(f.file,rate),key=f.pitch+'/'+rate;
   if(!groups.has(key))groups.set(key,{normal:fresh(),high:fresh(),gain8normal:fresh(),gain8high:fresh(),gates:freshGate()});
   const g=groups.get(key);
   compare(raw,rate,.005,r1,r2,f.target,g.normal);
   compare(raw,rate,.0025,r1,r2,f.target,g.high);
   sweep(raw,rate,r1,r2,f.target,g.gates);
   // Fixed level counterfactual, not a proposed automatic gain policy.
   // The native reference stays the same, and clipping is forbidden.
   const louder=Float32Array.from(raw,v=>v*8);
   assert.ok(!louder.some(v=>!Number.isFinite(v)||Math.abs(v)>1));
   compare(louder,rate,.005,r1,r2,f.target,g.gain8normal);
   compare(louder,rate,.0025,r1,r2,f.target,g.gain8high);
  }
 }
 for(const [key,g] of groups)console.log(JSON.stringify({key,...g}));
}
if(require.main===module){assert.equal(process.argv.length,3);run(process.argv[2])}
module.exports={files,midis,expected};
