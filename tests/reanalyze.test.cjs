const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {analyzePCM}=require('./reanalyze.cjs');
const rate=48000;
const tone=Float32Array.from({length:rate},(_,i)=>.2*Math.sin(2*Math.PI*440*i/rate));
const result=analyzePCM(tone,rate);
assert.equal(result.frames.length,100);
assert.equal(result.sampleRate,12000);
assert.equal(result.hopSamples,120);
assert.ok(Math.abs(result.pitchSummary.p50_hz-440)<1);
assert.equal(result.techniques.length,0);
assert.equal(result.periodicMotionAlgorithm,"detrended-local-sinusoid-v1");
assert.deepEqual(result.periodicMotion,[]);
assert.equal(result.algorithm,'centered-yin-v8-octave-continuity');
assert.equal(result.gapRecoveryAlgorithm,'rapid-gap-warp-v1');assert.equal(result.gapRecoveryCount,0);
assert.equal(result.octaveCorrectionAlgorithm,'guarded-lower-period-continuity-v1');assert.equal(result.octaveCorrectionCount,0);
assert.equal(analyzePCM(new Float32Array(rate),rate).pitchSummary.detected,0);
assert.throws(()=>analyzePCM(new Float32Array(0),rate),/Empty/);
assert.throws(()=>analyzePCM(new Float32Array([NaN]),rate),/Nonfinite/);
assert.throws(()=>analyzePCM(tone,rate,NaN),/Invalid/);

// Stereo PCM WAV: first channel 440 Hz, second 880 Hz. Exercise actual CLI decode.
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vocal-reanalyze-'));
try{
  const wav=Buffer.alloc(44+rate*4);
  wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);wav.writeUInt16LE(4,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(rate*4,40);
  for(let i=0;i<rate;i++){
    wav.writeInt16LE(Math.round(tone[i]*32767),44+i*4);
    wav.writeInt16LE(Math.round(.2*Math.sin(2*Math.PI*880*i/rate)*32767),46+i*4);
  }
  const input=path.join(dir,'synthetic.wav');fs.writeFileSync(input,wav);
  const run=spawnSync(process.execPath,[path.join(__dirname,'reanalyze.cjs'),input,'--seconds','.5'],{encoding:'utf8',maxBuffer:16*1024*1024});
  assert.equal(run.status,0,run.stderr);
  const data=JSON.parse(run.stdout);
  assert.equal(data.frames.length,50);
  assert.equal(data.duration,.5);
  assert.ok(Math.abs(data.pitchSummary.p50_hz-440)<1);
  assert.equal(data.techniques.length,0);
  assert.deepEqual(data.periodicMotion,[]);
  assert.equal(data.gapRecoveryCount,0);
  const baseline=spawnSync(process.execPath,[path.join(__dirname,'reanalyze.cjs'),input,'--seconds','.5','--baseline'],{encoding:'utf8',maxBuffer:16*1024*1024});
  assert.equal(baseline.status,0,baseline.stderr);const previous=JSON.parse(baseline.stdout);
  assert.equal(previous.algorithm,'centered-yin-v6-harmonic-evidence');assert.equal(previous.gapRecoveryCount,undefined);
  assert.deepEqual(previous.frames,data.frames);
  const pre=spawnSync(process.execPath,[path.join(__dirname,'reanalyze.cjs'),input,'--seconds','.5','--pre-octave'],{encoding:'utf8',maxBuffer:16*1024*1024});
  assert.equal(pre.status,0,pre.stderr);const v7=JSON.parse(pre.stdout);
  assert.equal(v7.algorithm,'centered-yin-v7-rapid-gap-evidence');assert.equal(v7.octaveCorrectionCount,undefined);
  assert.deepEqual(v7.frames,data.frames);assert.equal(data.octaveCorrectionCount,0);
  const invalid=spawnSync(process.execPath,[path.join(__dirname,'reanalyze.cjs'),input,'--seconds','0'],{encoding:'utf8'});
  assert.notEqual(invalid.status,0);
  assert.equal(invalid.stdout,'');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('PASS offline PCM and stereo WAV CLI first-channel decode, tone, silence, bounded duration, invalid input');
