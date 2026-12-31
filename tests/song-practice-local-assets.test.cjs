'use strict';
const assert=require('node:assert/strict');
function wav({frames=4800,rate=48000,channels=1,bits=16,code=1}={}){
 const n=frames*channels*bits/8,pad=n%2,b=new ArrayBuffer(44+n+pad),v=new DataView(b);
 const s=(i,x)=>{for(let j=0;j<x.length;j++)v.setUint8(i+j,x.charCodeAt(j))};
 s(0,'RIFF');v.setUint32(4,b.byteLength-8,true);s(8,'WAVE');s(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,code,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);
 v.setUint32(28,rate*channels*bits/8,true);v.setUint16(32,channels*bits/8,true);v.setUint16(34,bits,true);
 s(36,'data');v.setUint32(40,n,true);return b;
}
const file=(name,b)=>({name,size:b.byteLength,arrayBuffer:async()=>b.slice(0)});
(async()=>{
 const {readLocalWaveInfo,createLocalSongAssets,LOCAL_ASSET_LIMITS}=await import('../song-practice/local-assets.mjs');
 let calls=0,failAt=0,resolveDecode=null,delay=false,decodeWrong=false;
 const ctx={sampleRate:48000,async decodeAudioData(bytes){
  calls++;const i=readLocalWaveInfo(bytes);if(calls===failAt)throw Error('decode error');
  if(delay)await new Promise(r=>resolveDecode=r);
  const length=Math.round(i.duration*this.sampleRate);
  return {numberOfChannels:i.channels,sampleRate:this.sampleRate,length:decodeWrong?length+100:length,duration:length/this.sampleRate};
 }};
 for(const options of [{},{rate:44100,channels:2,bits:24},{bits:8,frames:101},{bits:32,code:3}]){
  const b=wav(options),i=readLocalWaveInfo(b);assert(i.duration>0&&i.frames>0);
 }
 for(const edit of [v=>v.setUint32(4,30,true),v=>v.setUint32(40,999999,true),v=>v.setUint16(20,17,true),v=>v.setUint16(22,8,true),v=>v.setUint32(28,4,true)]){
  const b=wav();edit(new DataView(b));assert.throws(()=>readLocalWaveInfo(b),TypeError);
 }
 const a=createLocalSongAssets(ctx),valid=file('a.wav',wav()),b=file('b.wav',wav({frames:2400}));
 await assert.rejects(a.load({mode:'mix',files:{mix:{...valid,size:LOCAL_ASSET_LIMITS.fileBytes+1,arrayBuffer:()=>assert.fail('read oversized')}}}));
 assert.equal(calls,0);
 await assert.rejects(a.load({mode:'separate',files:{accompaniment:valid,vocal:b}}),/同じ時刻/);
 assert.equal(calls,0);
 const first=await a.load({mode:'mix',files:{mix:valid}});
 assert.equal(first.status,'loaded');assert.equal(a.current,first.snapshot);assert.equal(a.current.durationMs,100);
 const old=a.current;
 await assert.rejects(a.load({mode:'separate',files:{accompaniment:valid,vocal:file('bad.wav',new ArrayBuffer(44))},commonOrigin:true}));
 assert.equal(a.current,old);assert.equal(calls,1); // both preflight before decode
 failAt=3;await assert.rejects(a.load({mode:'separate',files:{accompaniment:valid,vocal:b},commonOrigin:true}),/decode error/);
 assert.equal(a.current,old);assert.equal(calls,3);
 failAt=0;decodeWrong=true;await assert.rejects(a.load({mode:'mix',files:{mix:valid}}),/長さ/);decodeWrong=false;assert.equal(a.current,old);
 delay=true;const pending=a.load({mode:'mix',files:{mix:b}});await Promise.resolve();await Promise.resolve();
 assert.equal(a.busy,true);assert(a.cancel());assert(!a.cancel());assert.equal(a.clear(),false);
 await assert.rejects(a.load({mode:'mix',files:{mix:valid}}),/前の読み込み/);
 resolveDecode();assert.deepEqual(await pending,{status:'cancelled'});assert.equal(a.current,old);assert(!a.busy);delay=false;
 const pair=await a.load({mode:'separate',files:{accompaniment:valid,vocal:b},commonOrigin:true});
 assert.equal(pair.snapshot.durationMs,50);assert.deepEqual(pair.snapshot.tracks.map(x=>x.id),['accompaniment','vocal']);
 assert.equal(pair.snapshot.tracks[0].durationMs,100);assert.equal(pair.snapshot.commonOrigin,true);assert(Object.isFrozen(pair.snapshot.tracks));
 assert(a.clear());assert.equal(a.current.durationMs,0);assert.equal(a.current.tracks.length,0);
 let resumeRead;const slow={...valid,arrayBuffer:()=>new Promise(r=>resumeRead=r)};
 const countBefore=calls,reading=a.load({mode:'mix',files:{mix:slow}});
 assert(a.cancel());resumeRead(wav());assert.deepEqual(await reading,{status:'cancelled'});
 assert.equal(calls,countBefore);assert(!a.busy);assert.equal(a.current.mode,null);
 // Projection uses the actual resampling context, not just compressed/PCM
 // file byte size. A large two-track replacement must not decode at all.
 const big=file('short-stereo.wav',wav({frames:48000*60,channels:2}));
 const bigContext={sampleRate:96000,decodeAudioData:()=>assert.fail('decode despite projected cap')};
 const capped=createLocalSongAssets(bigContext);
 await assert.rejects(capped.load({mode:'separate',files:{accompaniment:big,vocal:big},commonOrigin:true}),/大きすぎ/);
 assert.equal(capped.current.mode,null);
 const pctx={sampleRate:48000,async decodeAudioData(bytes){const i=readLocalWaveInfo(bytes);return {length:i.frames,sampleRate:48000,duration:i.duration,numberOfChannels:i.channels}}};
 const peak=createLocalSongAssets(pctx);
 await peak.load({mode:'separate',files:{accompaniment:big,vocal:big},commonOrigin:true});
 const saved=peak.current;await assert.rejects(peak.load({mode:'mix',files:{mix:big}}),/大きすぎ/);
 assert.equal(peak.current,saved);
 // Reject a long PCM layout before browser decoding. The test buffer is
 // low-rate mono to avoid unnecessary allocation.
 const long=wav({frames:8000*61,rate:8000,bits:8});
 assert.throws(()=>readLocalWaveInfo(long),/60秒/);
 console.log('PASS local assets: bounded WAV preflight, atomic replacement, same-origin, errors, cancellation, decoded guard');
})().catch(e=>{console.error(e);process.exitCode=1});
