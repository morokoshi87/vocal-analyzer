'use strict';
// Isolated browser fixture: two mathematical PCM step signals, not songs,
// voices or user media. Real OfflineAudioContext renders the routed samples.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const modules=new Set(['/song-practice/timeline.mjs','/song-practice/transport.mjs','/song-practice/local-assets.mjs','/song-practice/capture-window.mjs','/song-practice/capture-window-worklet.mjs','/song-practice/live-pitch.mjs']);
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Song transport math fixture</title>')}
 else if(modules.has(p)){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(fs.readFileSync(path.join(root,p.slice(1))))}
 else{res.writeHead(404);res.end()}
});
(async()=>{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  const context=await browser.newContext(),page=await context.newPage(),origin='http://127.0.0.1:'+server.address().port,errors=[],blocked=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await page.goto(origin+'/');
  const report=await page.evaluate(async()=>{
   const {createSongTransport}=await import('/song-practice/transport.mjs');
   const sr=48000,frames=sr*2;
   const step=(s,ch)=>.02*(1+Math.floor(s*10))*(ch===0?1:-1);
   function make(ctx,c){
    const b=ctx.createBuffer(2,sr,sr),samples=b.getChannelData(c);
    for(let i=0;i<samples.length;i++)samples[i]=step(i/sr,c);
    return b;
   }
   const cases=[],EPS=2e-5;
   // Distinct channels make a muted/incorrectly routed track detectable
   // without guessing its pitch or using any music.
   for(const rate of [.5,1,1.5])for(const loop of [false,true])for(const bVolume of [0,.4,1]){
    const ctx=new OfflineAudioContext(2,frames,sr),t=createSongTransport(ctx,[{id:'a',buffer:make(ctx,0),volume:.8},{id:'b',buffer:make(ctx,1),volume:bVolume}]);
    const anchor=t.start({clipStartMs:200,clipEndMs:600,rate,loop,contextStartSec:.1});
    const rendered=await ctx.startRendering(),r=[rendered.getChannelData(0),rendered.getChannelData(1)];
    let checked=0,maxError=0;
    for(let i=0;i<frames;i+=239){
     const sec=i/sr,p=t.position(sec);
     // Ignore only sample neighborhoods of scheduled discontinuities;
     // check all other locations against independently calculated values.
     const rel=(sec-.1)*rate;
     if(Math.abs(sec-.1)<.004||(!loop&&Math.abs(rel-.4)<.004))continue;
     const active=rel>=0&&(loop||rel<.4);
     const offset=active?.2+(loop?rel%.4:rel):0;
     if(active&&(Math.abs(offset*10-Math.round(offset*10))<.04))continue;
     const expected=active?[step(offset,0)*.8/2,step(offset,1)*bVolume/2]:[0,0];
     for(let c=0;c<2;c++){const e=Math.abs(r[c][i]-expected[c]);maxError=Math.max(maxError,e);if(e>EPS)throw Error('PCM gain/time mismatch '+JSON.stringify({rate,loop,bVolume,sec,offset,expected,observed:[r[0][i],r[1][i]],p}))}
     if(active&&Math.abs(p.songMs-offset*1000)>1e-5)throw Error('transport clock mismatch');
     checked++;
    }
    if(bVolume===0&&r[1].some(x=>x!==0))throw Error('Muted track leaked into digital output');
    cases.push({rate,loop,bVolume,checked,maxError});
   }
   // Native suspend/resume allows an actual seek/volume change and stop at
   // known render boundaries without relying on UI wall time or timers.
   const ctx=new OfflineAudioContext(2,sr,sr),t=createSongTransport(ctx,[{id:'a',buffer:make(ctx,0)},{id:'b',buffer:make(ctx,1)}]);
   t.start({clipStartMs:0,clipEndMs:1000,loop:true,contextStartSec:.02});
   let seekAt,stopAt,newStart;
   const seek=ctx.suspend(.24).then(async()=>{
    seekAt=ctx.currentTime;t.setVolume('b',0);
    newStart=seekAt+.04;t.start({clipStartMs:600,clipEndMs:900,loop:true,contextStartSec:newStart});
    await ctx.resume();
   });
   const stop=ctx.suspend(.65).then(async()=>{stopAt=ctx.currentTime;t.stop();await ctx.resume()});
   const output=await ctx.startRendering();await Promise.all([seek,stop]);
   const a=output.getChannelData(0),b=output.getChannelData(1),at=(r,s)=>r[Math.floor(s*sr)];
   if(!(Math.abs(at(a,.14)-step(.12,0)/2)<EPS&&Math.abs(at(b,.14)-step(.12,1)/2)<EPS))throw Error('Initial audio did not play');
   if(!(at(a,seekAt+.02)===0&&at(b,seekAt+.02)===0))throw Error('Prior group continued in seek gap');
   if(!(Math.abs(at(a,newStart+.05)-step(.65,0)/2)<EPS&&at(b,newStart+.05)===0))throw Error('Seek or remembered independent mute failed');
   if(!(a.slice(Math.ceil((stopAt+.005)*sr)).every(x=>x===0)&&b.slice(Math.ceil((stopAt+.005)*sr)).every(x=>x===0)))throw Error('Stop left audible digital samples');
   // Real File + native decoder: explicitly selected short WAVs only.
   // Distinct constant-valued mathematical channels; no music.
   const {createLocalSongAssets}=await import('/song-practice/local-assets.mjs');
   function wave(name,rate,duration,channel,amplitude){
    const n=Math.round(rate*duration),bytes=new ArrayBuffer(44+n*4),v=new DataView(bytes);
    const four=(at,x)=>{for(let i=0;i<x.length;i++)v.setUint8(at+i,x.charCodeAt(i))};
    four(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);four(8,'WAVE');four(12,'fmt ');v.setUint32(16,16,true);
    v.setUint16(20,1,true);v.setUint16(22,2,true);v.setUint32(24,rate,true);
    v.setUint32(28,rate*4,true);v.setUint16(32,4,true);v.setUint16(34,16,true);
    four(36,'data');v.setUint32(40,n*4,true);
    for(let i=0;i<n;i++)v.setInt16(44+i*4+channel*2,Math.round(amplitude*32768),true);
    return new File([bytes],name,{type:'audio/wav'});
   }
   const ac=new OfflineAudioContext(2,sr,sr),assets=createLocalSongAssets(ac);
   const f1=wave('a.wav',44100,.6,0,.25),f2=wave('b.wav',48000,.4,1,.125);
   const mixed=await assets.load({mode:'mix',files:{mix:f1}});
   const held=mixed.snapshot;let failed=0;
   for(const request of [
    {mode:'separate',files:{accompaniment:f1,vocal:f2}},
    {mode:'separate',files:{accompaniment:f1,vocal:new File([new Uint8Array(48)],'bad.wav')},commonOrigin:true}
   ]){try{await assets.load(request)}catch(e){failed++}if(assets.current!==held)throw Error('Failed import destroyed preceding audio')}
   if(failed!==2)throw Error('Bad input accepted');
   const pair=await assets.load({mode:'separate',files:{accompaniment:f1,vocal:f2},commonOrigin:true});
   if(Math.abs(pair.snapshot.durationMs-400)>0.05||pair.snapshot.tracks[0].buffer.sampleRate!==sr||
      Math.abs(pair.snapshot.tracks[0].durationMs-600)>0.05)throw Error('Decoded length/rate mismatch');
   const p=createSongTransport(ac,pair.snapshot.tracks.map(track=>({id:track.id,buffer:track.buffer,volume:track.id==='vocal'?0:1})));
   p.start({clipStartMs:100,clipEndMs:300,loop:false,contextStartSec:.05});
   const audio=await ac.startRendering(),playLeft=audio.getChannelData(0),playRight=audio.getChannelData(1);
   if(Math.abs(playLeft[Math.round(.15*sr)]-.125)>1e-5||playRight.some(x=>x!==0)||playLeft.slice(Math.round(.26*sr)).some(x=>x!==0))throw Error('Imported audio transport/mute/stop failed');
   if(!assets.clear()||assets.current.tracks.length)throw Error('Asset clear failed');
   // Native AudioWorklet with exact sample-frame windows and silent output.
   // Mathematical single tones only, no microphone or protected material.
   const {createCaptureWindow,createCaptureCollector,captureSongTime}=await import('/song-practice/capture-window.mjs');
   const {estimateLivePitch}=await import('/song-practice/live-pitch.mjs');
   const captured=[];
   for(const sampleRate of [44100,48000]){
    const n=sampleRate,ctx=new OfflineAudioContext(1,n,sampleRate);
    await ctx.audioWorklet.addModule('/song-practice/capture-window-worklet.mjs');
    const plan=createCaptureWindow({sampleRate,contextStartFrame:173,clipStartMs:200,clipEndMs:850}),collector=createCaptureCollector(plan);
    const node=new AudioWorkletNode(ctx,'vocal-analyzer-capture-window-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit',processorOptions:plan});
    const data=new Promise((resolve,reject)=>{
     node.onprocessorerror=()=>reject(Error('capture processor error'));
     node.port.onmessage=e=>{const m=e.data;
      if(m.type==='samples'){if(!collector.push(m))reject(Error('capture discontinuity'))}
      else if(m.type==='done'){const v=collector.finish(m.reason);if(!v)reject(Error('capture '+m.reason));else resolve(v)}
     };
    });
    const buffer=ctx.createBuffer(1,n,sampleRate),inData=buffer.getChannelData(0);
    for(let i=0;i<n;i++)inData[i]=.125*Math.sin(2*Math.PI*220*i/sampleRate);
    const source=ctx.createBufferSource();source.buffer=buffer;source.connect(node);node.connect(ctx.destination);source.start(0);
    const silent=await ctx.startRendering(),result=await Promise.race([data,new Promise((_,reject)=>setTimeout(()=>reject(Error('capture timeout')),2000))]);
    if(silent.getChannelData(0).some(v=>v!==0))throw Error('capture leaked input to output');
    if(result.pcm.length!==plan.frames||result.pcm.some((v,i)=>v!==inData[i+173]))throw Error('capture samples misaligned');
    if(captureSongTime(plan,173)!==200||captureSongTime(plan,plan.endFrame)!==null)throw Error('capture timeline mismatch');
    const measured=estimateLivePitch(result.pcm.slice(0,8192),sampleRate);
    if(!measured||measured.q<.95||Math.abs(1200*Math.log2(measured.f/220))>10)throw Error('capture pitch mismatch');
    captured.push({sampleRate,frames:result.pcm.length,firstFrame:173,hz:measured.f});
   }
   const missingCtx=new OfflineAudioContext(1,4800,48000);
   await missingCtx.audioWorklet.addModule('/song-practice/capture-window-worklet.mjs');
   const missingPlan=createCaptureWindow({sampleRate:48000,contextStartFrame:173,clipStartMs:0,clipEndMs:50});
   const missingNode=new AudioWorkletNode(missingCtx,'vocal-analyzer-capture-window-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],processorOptions:missingPlan});
   const missingData=new Promise(resolve=>{missingNode.port.onmessage=e=>{if(e.data?.type==='done')resolve(e.data.reason)}});
   missingNode.connect(missingCtx.destination);const missingOut=await missingCtx.startRendering();
   const missingReason=await Promise.race([missingData,new Promise((_,reject)=>setTimeout(()=>reject(Error('missing input timeout')),2000))]);
   if(missingReason!=='input-missing'||missingOut.getChannelData(0).some(v=>v!==0))throw Error('missing input must not produce an accepted recording');
   return {cases,seekAt,stopAt,newStart,captured,missingReason,imported:{rate:sr,durationMs:pair.snapshot.durationMs,firstMs:pair.snapshot.tracks[0].durationMs,failedPreserved:failed}};
  });
  // Fixed independent recorder probe, not production capture or musical
  // source. Record direct native MediaRecorder input; the guide playback
  // is scheduled on a separate AudioContext. Never claim exact frame sync.
  const media=await page.evaluate(async()=>{
   const {createSongTransport}=await import('/song-practice/transport.mjs');
   const {estimateLivePitch}=await import('/song-practice/live-pitch.mjs');
   const mime='audio/webm;codecs=opus';if(!MediaRecorder.isTypeSupported(mime))throw Error('Probe recorder format unsupported');
   const playback=new AudioContext({sampleRate:48000});await playback.resume();
   const make=hz=>{const b=playback.createBuffer(1,48000*3,48000),x=b.getChannelData(0);for(let i=0;i<x.length;i++)x[i]=.03*Math.sin(2*Math.PI*hz*i/48000);return b};
   const sources=[{id:'guide',buffer:make(137)},{id:'other',buffer:make(193)}];
   const bounded=(promise,ms,label)=>{let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),ms)})]).finally(()=>clearTimeout(timer))};
   const results=[];
   try{
    for(const [seconds,cancel] of [[.6,null],[1,'before'],[1,null],[1.5,'during'],[1.5,null]]){
     const input=new AudioContext({sampleRate:44100}),osc=input.createOscillator(),gain=input.createGain(),dst=input.createMediaStreamDestination();
     osc.frequency.value=261.625565;gain.gain.value=.12;osc.connect(gain);gain.connect(dst);osc.start();await input.resume();
     const track=dst.stream.getAudioTracks()[0],rec=new MediaRecorder(dst.stream,{mimeType:mime}),chunks=[];
     let startTime,stopTime,guideStart,naturalEnded=false,error=null,endedResolve;
     const natural=new Promise(r=>endedResolve=r);
     const guide=createSongTransport(playback,sources,{onPlaybackEnd:()=>{naturalEnded=true;endedResolve()}});
     const started=new Promise(r=>rec.addEventListener('start',()=>{startTime=playback.currentTime;r()},{once:true}));
     const stopped=new Promise(r=>rec.addEventListener('stop',()=>{stopTime=playback.currentTime;r()},{once:true}));
     rec.addEventListener('dataavailable',e=>{if(e.data.size)chunks.push(e.data)});
     rec.addEventListener('error',e=>{error=e.error?.name??'recorder error'});
     try{
      rec.start();await bounded(started,2000,'recorder start timeout');
      guideStart=playback.currentTime+.2;guide.start({clipStartMs:250,clipEndMs:250+seconds*1000,contextStartSec:guideStart});
      if(cancel){await new Promise(r=>setTimeout(r,cancel==='before'?30:400));guide.stop()}
      else await bounded(natural,Math.ceil((seconds+2)*1000),'reference finish timeout');
      rec.stop();await bounded(stopped,2000,'recorder stop timeout');track.stop();
      if(error||rec.state!=='inactive'||track.readyState!=='ended')throw Error('recorder did not stop');
      if(cancel){
       if(naturalEnded||guide.position().status!=='stopped')throw Error('cancel did not stop reference');
       results.push({seconds,cancel,discarded:true,stopped:true});continue;
      }
      const blob=new Blob(chunks,{type:mime});
      if(!blob.size||blob.size>1024*1024)throw Error('unexpected recorder bytes '+blob.size);
      const decoded=await playback.decodeAudioData(await blob.arrayBuffer()),raw=decoded.getChannelData(0);
      if(raw.length<8192||raw.some(v=>!Number.isFinite(v)))throw Error('invalid decoded capture');
      const first=Math.max(0,Math.floor((raw.length-8192)/2)),pitch=estimateLivePitch(raw.slice(first,first+8192),decoded.sampleRate);
      const expected=seconds+.2;
      if(decoded.duration<expected-.12||decoded.duration>expected+.45||!pitch||pitch.q<.95||Math.abs(pitch.f-261.625565)>2)
       throw Error('independent recorder bound failed '+JSON.stringify({seconds,expected,decoded:decoded.duration,pitch,startTime,guideStart,stopTime}));
      results.push({seconds,decodedSeconds:decoded.duration,referenceLeadMs:(guideStart-startTime)*1000,stopContextMs:(stopTime-startTime)*1000,hz:pitch.f,bytes:blob.size,stopped:true});
     }finally{
      guide.stop();if(rec.state!=='inactive')try{rec.stop()}catch{}track.stop();try{osc.stop()}catch{}await input.close();
     }
    }
   }finally{await playback.close()}
   return results;
  });
  assert.equal(media.filter(x=>!x.cancel).length,3);assert.equal(media.filter(x=>x.cancel&&x.discarded).length,2);
  console.log('PASS independent MediaRecorder guide probe (reference time only) '+JSON.stringify(media));
  assert.equal(report.cases.length,18);
  assert.ok(report.cases.every(x=>x.checked>250));assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  console.log('PASS native song transport '+JSON.stringify({cases:report.cases.length,samplesChecked:report.cases.reduce((s,x)=>s+x.checked,0),maxError:Math.max(...report.cases.map(x=>x.maxError)),seekAt:report.seekAt,stopAt:report.stopAt,newStart:report.newStart,imported:report.imported,captured:report.captured,missingReason:report.missingReason}));
  await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1});
