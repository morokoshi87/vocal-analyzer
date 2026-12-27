'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {sourcePeriod,measure,readStereo8k,run}=require('./openglot-known-source-probe.cjs');
const sr=8000,n=1600,base=220;
const x=Float32Array.from({length:n},(_,i)=>.3*Math.sin(2*Math.PI*base*i/sr)+.08*Math.sin(4*Math.PI*base*i/sr));
const flow=Float32Array.from({length:n},(_,i)=>.3+.2*Math.sin(2*Math.PI*base*i/sr));
const s=sourcePeriod(flow,sr,base);
assert.ok(s&&Math.abs(s.f-base)<.1);assert.equal(sourcePeriod(new Float32Array(n),sr,base),null);
const m=measure(x,sr,base,s);assert.equal(m.frames,13);assert.equal(m.detected,13);assert.ok(m.abs_nominal_sum/m.detected<1);
const dd=fs.mkdtempSync(path.join(os.tmpdir(),'openglot-known-fixture-'));
try{
 const b=Buffer.alloc(44+4*n);
 b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*4,40);
 for(let i=0;i<n;i++){b.writeInt16LE(Math.round(x[i]*32768),44+i*4);b.writeInt16LE(Math.round(flow[i]*32768),46+i*4)}
 const file=path.join(dd,'A_normal_220Hz.wav');fs.writeFileSync(file,b);
 const decoded=readStereo8k(file);assert.equal(decoded.sr,sr);assert.ok(Math.abs(decoded.flow[3]-flow[3])<.0001&&Math.abs(decoded.mic[3]-x[3])<.0001);
 const r=run(dd);assert.equal(r.groups.all.standard.clips,1);assert.equal(r.groups.normal.standard.within10,13);assert.equal(r.groups.creaky.standard.nominal_mae,null);
 fs.writeFileSync(file,b.subarray(0,-1));assert.throws(()=>readStereo8k(file),/RIFF/);
}finally{fs.rmSync(dd,{recursive:true,force:true})}
console.log('PASS OPENGLOT diagnostic: stereo channels, source period, F0 counts, invalid PCM');
