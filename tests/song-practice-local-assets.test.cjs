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
 const {readLocalWaveInfo,readLocalMp3Info,readLocalAudioInfo,createLocalSongAssets,LOCAL_ASSET_LIMITS,planWaveWindow,materializeWaveWindow}=await import('../song-practice/local-assets.mjs');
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
 // Fixed MPEG header layouts (not decodable audio). Every frame must
 // fit; VBR changes the bitrate but never the rate or channel count.
 function mp3({count=10,version=3,stereo=false,vbr=false,tag=false}={}){
  const sampleRate=version===3?44100:version===2?22050:11025,spf=version===3?1152:576;
  const frames=[];
  for(let i=0;i<count;i++){
   const bi=vbr&&i%2?5:9,rate=version===3?(bi===5?64:128):(bi===5?40:80),pad=i%2;
   const b=Buffer.alloc(Math.floor(spf/8*rate*1000/sampleRate)+pad);
   b.writeUInt32BE((0xffe00000|(version<<19)|(1<<17)|(1<<16)|(bi<<12)|(pad<<9)|((stereo?0:3)<<6))>>>0);frames.push(b);
  }
  const tagBytes=Buffer.from([73,68,51,4,0,0,0,0,0,3,1,2,3]),endTag=Buffer.alloc(128);endTag.write('TAG');
  const all=tag?Buffer.concat([tagBytes,...frames,endTag]):Buffer.concat(frames);
  return all.buffer.slice(all.byteOffset,all.byteOffset+all.byteLength);
 }
 for(const version of [0,2,3])for(const stereo of [false,true])for(const vbr of [false,true])for(const tag of [false,true]){
  const bytes=mp3({version,stereo,vbr,tag}),info=readLocalAudioInfo(bytes);
  assert.equal(info.format,'mp3');assert.equal(info.channels,stereo?2:1);
  assert.equal(info.frames,10*(version===3?1152:576));assert.equal(info.start,tag?13:0);
  assert.equal(info.end,bytes.byteLength-(tag?128:0));
 }
 for(const edit of [v=>v.setUint8(0,0),v=>v.setUint8(2,0),v=>v.setUint8(418,0),
                    v=>v.setUint8(419,0),v=>v.setUint8(420,0)]){
  const b=mp3();edit(new DataView(b));assert.throws(()=>readLocalMp3Info(b));
 }
 assert.throws(()=>readLocalMp3Info(mp3().slice(0,-1)));
 assert.throws(()=>readLocalMp3Info(mp3({count:2300})),/60秒/);
 const badTag=mp3({tag:true});new DataView(badTag).setUint8(6,128);assert.throws(()=>readLocalMp3Info(badTag));
 const hint=mp3(),hv=new DataView(hint);hv.setUint32(21,0x58696e67);hv.setUint32(25,1);hv.setUint32(29,0xffffffff);
 assert.throws(()=>readLocalMp3Info(hint));
 const compressCtx={sampleRate:48000,trim:1000,async decodeAudioData(bytes){
  const i=readLocalAudioInfo(bytes);this.last=i;
  const length=Math.round(i.duration*this.sampleRate)-this.trim;
  return {length,duration:length/this.sampleRate,sampleRate:this.sampleRate,numberOfChannels:i.channels};
 }};
 const comp=createLocalSongAssets(compressCtx),compressed=file('fixture.mp3',mp3({tag:true}));
 await comp.load({mode:'mix',files:{mix:compressed}});assert.equal(compressCtx.last.start,0);
 const oldComp=comp.current;
 await assert.rejects(comp.load({mode:'separate',files:{accompaniment:compressed,vocal:compressed},commonOrigin:true}),/WAV/);
 compressCtx.trim=6000;await assert.rejects(comp.load({mode:'mix',files:{mix:compressed}}),/長さ/);
 assert.equal(comp.current,oldComp);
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
 // A long source is not read or decoded as a whole. Header/JUNK are
 // skipped; the exact selected payload is copied without resampling.
 const reads=[];
 function sliced(name,b){return {name,size:b.byteLength,arrayBuffer:()=>assert.fail('whole source read'),
  slice(begin,end){reads.push([begin,end]);return {arrayBuffer:async()=>b.slice(begin,end)}}}}
 for(const [rate,channels,bits,code] of [[8000,1,8,1],[8001,1,8,1],[44100,2,24,1],[48000,1,16,1],[48000,2,32,3],[96000,1,32,1]]){
  const normal=wav({frames:rate*3,rate,channels,bits,code}),v=new Uint8Array(normal);
  for(let i=44;i<v.length;i++)v[i]=(i*7)%251;
  // Insert an odd JUNK chunk between fmt/data. Padding and trailing
  // metadata are not audio payload.
  const container=new Uint8Array(v.length+12),cv=new DataView(container.buffer);
  container.set(v.subarray(0,36));container.set(Buffer.from('JUNK'),36);cv.setUint32(40,3,true);
  container.set(v.subarray(36),48);cv.setUint32(4,container.length-8,true);
  const source=sliced('math-window.wav',container.buffer),plan=await planWaveWindow(source,{startSeconds:1,lengthSeconds:1});
  assert.equal(plan.frames,rate);assert.equal(plan.offsetMs,1000);
  const crop=await materializeWaveWindow(source,plan),meta=readLocalWaveInfo(crop);
  assert.equal(meta.frames,rate);assert.equal(meta.code,code);assert.equal(meta.channels,channels);assert.equal(meta.bits,bits);
  const from=44+rate*channels*bits/8,to=from+rate*channels*bits/8;
  assert.deepEqual(new Uint8Array(crop,plan.headerSize,plan.length),v.slice(from,to));
  assert.ok(reads.every(([a,b])=>b-a<=Math.max(16,plan.length)));reads.length=0;
 }
 const longSource=sliced('long.wav',long);
 const oldLong=await a.load({mode:'mix',files:{mix:longSource},window:{startSeconds:60,lengthSeconds:1}});
 assert.equal(oldLong.snapshot.windowOffsetMs,60000);assert.equal(oldLong.snapshot.windowLengthMs,1000);assert.equal(oldLong.snapshot.durationMs,1000);
 assert.ok(reads.every(([begin,end])=>end-begin<=8000));assert.ok(reads.some(([begin,end])=>begin===44+60*8000&&end===44+61*8000));
 const heldLong=a.current,oldCalls=calls;reads.length=0;
 await assert.rejects(a.load({mode:'mix',files:{mix:longSource},window:{startSeconds:60,lengthSeconds:2}}),/長さ/);
 await assert.rejects(a.load({mode:'mix',files:{mix:longSource},window:{startSeconds:1.5,lengthSeconds:1}}),/1秒単位/);
 await assert.rejects(a.load({mode:'separate',files:{accompaniment:longSource,vocal:sliced('short.wav',wav())},commonOrigin:true,window:{startSeconds:60,lengthSeconds:1}}),/長さ/);
 await assert.rejects(a.load({mode:'mix',files:{mix:sliced('mp3',mp3())},window:{startSeconds:0,lengthSeconds:1}}),/WAV/);
 assert.equal(a.current,heldLong);assert.equal(calls,oldCalls);
 let release;const suspended={...longSource,slice:()=>({arrayBuffer:()=>new Promise(r=>release=r)})};
 const loadCancelled=a.load({mode:'mix',files:{mix:suspended},window:{startSeconds:60,lengthSeconds:1}});
 assert(a.cancel());release(long.slice(0,12));assert.deepEqual(await loadCancelled,{status:'cancelled'});assert.equal(a.current,heldLong);
 const truncated=long.slice(0,-1);await assert.rejects(planWaveWindow(sliced('cut.wav',truncated),{startSeconds:0,lengthSeconds:1}));
 assert.equal(a.current,heldLong);
 console.log('PASS local assets: bounded WAV preflight, atomic replacement, same-origin, errors, cancellation, decoded guard');
})().catch(e=>{console.error(e);process.exitCode=1});
