'use strict';
const assert=require('node:assert/strict');
(async()=>{
 const {createSongTransport}=await import('../song-practice/transport.mjs');
 class P{constructor(){this.values=[]}setValueAtTime(...a){this.values.push(a)}}
 class Gain{constructor(){this.gain=new P();this.disconnected=false}connect(t){this.to=t}disconnect(){this.disconnected=true}}
 class Source extends Gain{constructor(c){super();this.c=c;this.playbackRate=new P();this.starts=[];this.stops=[]}start(...a){if(this.c.failIndex===this.c.sources.indexOf(this))throw Error('injected');this.starts.push(a)}stop(...a){this.stops.push(a)}}
 class Context{constructor(){this.currentTime=10;this.state='running';this.sources=[];this.gains=[];this.destination={}}createGain(){const x=new Gain;this.gains.push(x);return x}createBufferSource(){const x=new Source(this);this.sources.push(x);return x}}
 const c=new Context,t=createSongTransport(c,[{id:'a',buffer:{duration:2},volume:.8},{id:'b',buffer:{duration:3},volume:0}]);
 assert.equal(t.durationMs,2000);assert.equal(t.position().status,'idle');
 const a=t.start({clipStartMs:200,clipEndMs:1000,rate:1.25,loop:false});
 assert.deepEqual(c.sources.map(s=>s.starts[0]),[[10.05,.2],[10.05,.2]]);
 assert.equal(c.sources[0].stops[0][0],c.sources[1].stops[0][0]);assert(Math.abs(c.sources[0].stops[0][0]-10.69)<1e-9);
 assert.equal(c.gains[0].gain.values[0][0],.5);
 assert.equal(c.gains[1].gain.values[0][0],.8);assert.equal(c.gains[2].gain.values[0][0],0);
 assert.equal(t.position(10.04).status,'not-started');
 assert(Math.abs(t.position(10.25).songMs-450)<1e-6);
 assert.equal(t.position(10.69).status,'ended');
 t.setVolume('b',1);assert.deepEqual(c.gains[2].gain.values.at(-1),[1,10]);
 assert.throws(()=>t.setVolume('b',1.1));assert.throws(()=>t.setVolume('z',1));assert.throws(()=>t.start({clipEndMs:2100}));
 assert.equal(c.sources[0].disconnected,false);
 // A partial scheduled start fails without cancelling the preceding valid
 // playback. Both failed-group nodes are disconnected.
 c.failIndex=3;
 assert.throws(()=>t.start({clipStartMs:0,clipEndMs:500,loop:true}),/injected/);
 assert.equal(c.sources[0].disconnected,false);
 assert.equal(c.sources[2].disconnected,true);assert.equal(c.sources[3].disconnected,true);
 c.failIndex=-1;
 const b=t.start({clipStartMs:500,clipEndMs:1000,loop:true,contextStartSec:10.1});
 assert(c.sources.slice(0,2).every(s=>s.disconnected));
 assert.equal(c.sources[4].loop,true);assert.equal(c.sources[4].loopStart,.5);assert.equal(c.sources[4].loopEnd,1);
 assert.equal(c.gains.at(-1).gain.values[0][0],1); // remembered volume
 c.sources[0].onended();c.sources[1].onended();
 assert.equal(c.sources[4].disconnected,false);assert.equal(t.position(10.6).pass,1);
 c.currentTime=10.25;assert.equal(t.stop(),true);assert(c.sources.slice(4).every(s=>s.disconnected));
 assert.equal(t.position().status,'stopped');assert.equal(t.stop(),false);
 assert.throws(()=>createSongTransport(c,[{id:'a',buffer:{duration:1}},{id:'a',buffer:{duration:1}}]));
 assert.throws(()=>createSongTransport(c,[{id:'a',buffer:{duration:1},volume:-1}]));
 assert.throws(()=>t.start({contextStartSec:10}));
 assert.throws(()=>t.start({rate:2}));
 console.log('PASS song transport mock: common start/stop, independent gain, seek, loop, failure/old event isolation');
})().catch(e=>{console.error(e);process.exitCode=1});
