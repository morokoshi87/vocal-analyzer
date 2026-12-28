'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {files,midis,expected}=require('./proutskova-pitch-holdout-probe.cjs');
assert.deepEqual(Object.values(midis),[57,67,69,72,79]);
assert.equal(expected.length,20);
const d=fs.mkdtempSync(path.join(os.tmpdir(),'fixed-pitch-'));
try{
 const entries=expected.map(file=>{
  const b=Buffer.from('synthetic manifest fixture');
  fs.writeFileSync(path.join(d,file),b);
  return {file,sha256:crypto.createHash('sha256').update(b).digest('hex'),sample_rate:96000};
 });
 const m={source:'https://osf.io/download/cwquj/',files:entries};
 fs.writeFileSync(path.join(d,'manifest.json'),JSON.stringify(m));
 assert.equal(files(d).length,20);
 fs.writeFileSync(path.join(d,expected[0]),'different fixture');
 assert.throws(()=>files(d));
 fs.unlinkSync(path.join(d,expected[0]));
 assert.throws(()=>files(d));
}finally{fs.rmSync(d,{recursive:true,force:true})}
console.log('PASS fixed pitch holdout exact inventory, case-sensitive labels and manifest digests');
