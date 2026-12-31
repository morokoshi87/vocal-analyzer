'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const {acquireAudioLease}=await import('../song-practice/audio-lease.mjs');
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const inline=html.split('// BEGIN AUDIO LEASE\n')[1].split('\n// END AUDIO LEASE')[0].trim();
 const module=fs.readFileSync(path.join(__dirname,'..','song-practice/audio-lease.mjs'),'utf8').split('export ')[1].trim();
 assert.equal(inline,module); // keep the basic single-file helper and preview in sync
 const unavailable=await acquireAudioLease(undefined);assert.equal(unavailable.status,'unsupported');
 let held=false,calls=0;
 const manager={request(name,options,fn){
  assert.equal(name,'vocal-analyzer-audio-v1');assert.deepEqual(options,{mode:'exclusive',ifAvailable:true});calls++;
  if(held)return Promise.resolve(fn(null));
  held=true;return Promise.resolve(fn({})).finally(()=>{held=false});
 }};
 const first=await acquireAudioLease(manager);assert.equal(first.status,'acquired');assert(held);
 assert.equal((await acquireAudioLease(manager)).status,'busy');first.release();first.release();
 await Promise.resolve();await Promise.resolve();assert(!held);
 const second=await acquireAudioLease(manager);assert.equal(second.status,'acquired');second.release();
 assert.equal(calls,3);
 assert.equal((await acquireAudioLease({request(){throw Error('unavailable')}})).status,'unavailable');
 assert.equal((await acquireAudioLease({request(){return Promise.reject(Error('unavailable'))}})).status,'unavailable');
 let grant;const late=await acquireAudioLease({request(_n,_o,fn){grant=fn;return Promise.resolve()}},5);
 assert.equal(late.status,'unavailable');await grant({}); // late grant self-releases
 console.log('PASS shared same-origin audio lease: no queue, exclusive holder, timeout/late callback, fallback and source parity');
})().catch(e=>{console.error(e);process.exitCode=1});
