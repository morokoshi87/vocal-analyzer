'use strict';
// Isolated browser fixture: two mathematical PCM step signals, not songs,
// voices or user media. Real OfflineAudioContext renders the routed samples.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright-core');
const {inflateSync}=require('node:zlib'),crypto=require('node:crypto'),longMp3=require('./fixtures/song-long-mp3-math.json');
const root=path.resolve(__dirname,'..');
const modules=new Set(['/song-practice/timeline.mjs','/song-practice/transport.mjs','/song-practice/local-assets.mjs','/song-practice/capture-window.mjs','/song-practice/capture-window-worklet.mjs','/song-practice/live-pitch.mjs','/song-practice/guide-recorder.mjs','/song-practice/audio-lease.mjs','/song-practice/capture-level.mjs','/song-practice/native-mp3-preview.mjs','/song-practice/native-guide-capture.mjs']);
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
   // Real native crop decode: distinguish the selected portion from the
   // preceding samples, both channels, and aligned source rates.
   function longWindowWave(name,rate,channel,code=1){
    const length=62*rate,block=code===3?8:4,bytes=new ArrayBuffer(44+length*block),v=new DataView(bytes);
    const tag=(o,x)=>{for(let i=0;i<x.length;i++)v.setUint8(o+i,x.charCodeAt(i))};
    tag(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);
    v.setUint16(20,code,true);v.setUint16(22,2,true);v.setUint32(24,rate,true);v.setUint32(28,rate*block,true);
    v.setUint16(32,block,true);v.setUint16(34,code===3?32:16,true);tag(36,'data');v.setUint32(40,length*block,true);
    for(let i=0;i<length;i++){const x=i<60*rate?-.0625:i<61*rate?.25:.0625;
     if(code===3)v.setFloat32(44+i*block+channel*4,x,true);else v.setInt16(44+i*block+channel*2,x*32768,true)}
    return new File([bytes],name,{type:'audio/wav'});
   }
   const cropContext=new OfflineAudioContext(2,8000,8000),cropAssets=createLocalSongAssets(cropContext);
   const cropFile1=longWindowWave('long-pcm.wav',8000,0),cropFile2=longWindowWave('long-float.wav',8000,1,3);
   const crop=await cropAssets.load({mode:'separate',files:{accompaniment:cropFile1,vocal:cropFile2},commonOrigin:true,window:{startSeconds:60,lengthSeconds:1}});
   if(crop.snapshot.windowOffsetMs!==60000||Math.abs(crop.snapshot.durationMs-1000)>.05)throw Error('Window timing mismatch');
   for(let c=0;c<2;c++){
    const b=crop.snapshot.tracks[c].buffer;
    const selected=b.getChannelData(c),other=b.getChannelData(1-c);
    // Native PCM16 normalization is decoder-dependent (here 8192/32767),
    // compare to a separately constructed short WAV, not a guessed scale.
    const expected=c===0?(await cropContext.decodeAudioData(await wave('independent-short.wav',8000,1,0,.25).arrayBuffer())).getChannelData(0):new Float32Array(8000).fill(.25);
    if(selected.length!==expected.length||selected.some((x,i)=>x!==expected[i])||other.some(x=>x!==0))throw Error('Window PCM mismatch '+JSON.stringify({channel:c,rate:b.sampleRate,centre:selected[4000],first:selected[0],last:selected[selected.length-1],silentCentre:other[4000]}));
   }
   const cropHeld=cropAssets.current;
   try{await cropAssets.load({mode:'mix',files:{mix:cropFile1},window:{startSeconds:62,lengthSeconds:1}});throw Error('Accepted out-of-range window')}catch(e){if(cropAssets.current!==cropHeld||!String(e.message).includes('長さ'))throw e}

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
  // Native independent guide recorder core; no production UI or microphone
  // permission, only synthetic mathematical input streams on separate clocks.
  const guided=await page.evaluate(async()=>{
   const {createSongTransport}=await import('/song-practice/transport.mjs');
   const {createIndependentGuideRecorder,GUIDE_CAPTURE_METHOD}=await import('/song-practice/guide-recorder.mjs');
   const {estimateLivePitch}=await import('/song-practice/live-pitch.mjs');
   const ctx=new AudioContext({sampleRate:48000});await ctx.resume();
   const make=hz=>{const b=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate),x=b.getChannelData(0);for(let i=0;i<x.length;i++)x[i]=.03*Math.sin(2*Math.PI*hz*i/ctx.sampleRate);return b};
   const tracks=[{id:'guide',buffer:make(137)},{id:'other',buffer:make(193)}];
   let input=null,stream=null,guide=null,state='',message='',scheduled=0,denied=false,late=false,grant=null,scheduleFail=false;
   const results=[],observations=[];
   async function makeStream(){
    input=new AudioContext({sampleRate:44100});const osc=input.createOscillator(),gain=input.createGain(),dst=input.createMediaStreamDestination();
    osc.frequency.value=261.625565;gain.gain.value=.12;osc.connect(gain);gain.connect(dst);osc.start();await input.resume();stream=dst.stream;return stream;
   }
   const rec=createIndependentGuideRecorder({context:ctx,locks:navigator.locks,
    getStream(){if(denied)throw new DOMException('fixture denied','NotAllowedError');if(late)return new Promise(resolve=>{grant=()=>makeStream().then(resolve)});return makeStream()},
    scheduleGuide(opts){
     if(scheduleFail)throw Error('fixture schedule failure');
     guide=createSongTransport(ctx,tracks,{onPlaybackEnd:opts.onEnded});guide.start(opts);scheduled++;
     const chosen=guide;return ()=>{chosen.stop()};
    },
    onState(s,m){state=s;message=m},onPitch(p){if(p.hz)observations.push(p.hz)},onResult(r){results.push(r)}
   });
   async function until(test,label){const end=performance.now()+6000;while(!test()){if(performance.now()>end)throw Error(label+' '+state+' '+message);await new Promise(r=>setTimeout(r,15))}}
   async function closeInput(){if(input&&input.state!=='closed')await input.close();input=null}
   async function released(){return !(await navigator.locks.query()).held.some(l=>l.name==='vocal-analyzer-audio-v1')}
   const run=[];
   try{
    for(const [ms,cancel,manual] of [[600,null,false],[1000,'prepare',true],[1000,null,true],[1500,'during',false],[1500,null,false]]){
     const before=results.length,oldScheduled=scheduled;
     await rec.start({clipStartMs:250,clipEndMs:250+ms,partId:'lead',manualStart:manual});
     if(manual){await until(()=>rec.ready,'prepare');if(scheduled!==oldScheduled)throw Error('started while waiting');
      if(cancel==='prepare'){rec.cancel();await until(()=>!rec.busy,'cancel prepared');if(results.length!==before||scheduled!==oldScheduled||!(await released()))throw Error('prepared cancel kept data or lock');await closeInput();run.push({ms,cancel:true});continue}
      rec.confirmStart();
     }
     await until(()=>state==='recording'||!rec.busy,'record state');
     if(state!=='recording')throw Error('start failed '+message);
     if(await navigator.locks.request('vocal-analyzer-audio-v1',{ifAvailable:true},l=>!!l))throw Error('recording lease not held');
     if(cancel){await new Promise(r=>setTimeout(r,400));rec.cancel();await until(()=>!rec.busy,'cancel during');
      if(results.length!==before||guide.position().status!=='stopped')throw Error('cancellation retained audio or output');run.push({ms,cancel:true});
     }else{
      await until(()=>!rec.busy,'completion');
      if(state!=='complete'||results.length!==before+1)throw Error('guided completion '+message);
      const r=results.at(-1),raw=r.buffer.getChannelData(0),offset=Math.max(0,Math.floor((raw.length-8192)/2));
      const measured=estimateLivePitch(raw.slice(offset,offset+8192),r.buffer.sampleRate);
      if(r.method!==GUIDE_CAPTURE_METHOD||!r.blob.size||!measured||measured.q<.95||Math.abs(measured.f-261.625565)>2)throw Error('decoded input mismatch');
      run.push({ms,duration:r.buffer.duration,hz:measured.f,lead:r.referenceLeadMs,bytes:r.blob.size,channels:r.buffer.numberOfChannels});
     }
     if(stream.getAudioTracks()[0].readyState!=='ended'||!(await released()))throw Error('capture input or lock not released');
     await closeInput();
    }
    const before=results.length;denied=true;await rec.start({clipStartMs:0,clipEndMs:1000});await until(()=>!rec.busy,'permission failure');denied=false;
    if(results.length!==before||!(await released()))throw Error('permission failure retained data');
    late=true;const pending=rec.start({clipStartMs:0,clipEndMs:1000});await until(()=>!!grant,'late grant');rec.cancel();await grant();await pending;late=false;
    if(stream.getAudioTracks()[0].readyState!=='ended'||results.length!==before||!(await released()))throw Error('late grant activated canceled job');await closeInput();
    scheduleFail=true;await rec.start({clipStartMs:0,clipEndMs:1000});await until(()=>!rec.busy,'output fail');scheduleFail=false;
    if(results.length!==before||stream.getAudioTracks()[0].readyState!=='ended'||!(await released()))throw Error('output failure retained data');
    if(!observations.some(x=>Math.abs(x-261.625565)<2))throw Error('no live math input observation');
    return {run,observations:observations.length,denialLateAndOutputHeld:true};
   }finally{rec.cancel();await closeInput();await ctx.close()}
  });
  assert.equal(guided.run.filter(x=>!x.cancel).length,3);assert.equal(guided.run.filter(x=>x.cancel).length,2);
  console.log('PASS independent guide recorder core (approximate timing) '+JSON.stringify(guided));
  const mp3s=Object.entries(longMp3.fixtures).map(([name,f])=>{
   const data=inflateSync(Buffer.from(f.zlibBase64,'base64'));assert.equal(data.length,f.bytes);assert.equal(crypto.createHash('sha256').update(data).digest('hex'),f.sha256);
   return {name:name+'.mp3',bytes:[...data]};
  });
  const nativeReport=await page.evaluate(async fixtures=>{
   const {createNativeMp3Preview}=await import('/song-practice/native-mp3-preview.mjs');
   const sleep=ms=>new Promise(r=>setTimeout(r,ms));
   const wait=async(check,ms=7000)=>{const end=performance.now()+ms;while(!check()){if(performance.now()>end)throw Error('timeout');await sleep(25)}};
   const states=[],created=[],revoked=[],elements=[],results=[];
   const urls={createObjectURL(file){const url=URL.createObjectURL(file);created.push(url);return url},revokeObjectURL(url){revoked.push(url);URL.revokeObjectURL(url)}};
   const preview=createNativeMp3Preview({urls,createAudio:()=>{const el=new Audio();elements.push(el);return el},onState:(state,detail)=>states.push({state,...detail})});
   const free=()=>navigator.locks.request('vocal-analyzer-audio-v1',{ifAvailable:true},l=>!!l);
   // Resolving the Web Locks callback releases asynchronously. Assert
   // immediate media pause separately, then bounded lock availability.
   const waitFree=async()=>{const end=performance.now()+1000;while(!await free()){if(performance.now()>end)throw Error('audio lease not released');await sleep(25)}};

   try{
    for(const f of fixtures){
     const file=new File([Uint8Array.from(f.bytes)],f.name,{type:'audio/mpeg'});
     // If the production helper accidentally reads the entire source
     // through its File API rather than a tiny header slice, fail.
     Object.defineProperty(file,'arrayBuffer',{value(){throw Error('whole-file JS read')}});
     const data=await preview.prepare(file);
     if(data.duration<64||data.duration>66||!preview.current.paused||!await free())throw Error('metadata / autoplay');
     const before=states.length;
     const start=await preview.play(61,62);
     if(await free())throw Error('lease not held');
     await wait(()=>!preview.playing);
     const ending=states.slice(before).find(e=>e.state==='ended');
     if(!ending||Math.abs(start.position-61)>.2||Math.abs(ending.position-62)>.2||!preview.current.paused)throw Error('play range '+JSON.stringify({start,ending,current:preview.current}));
     await waitFree();results.push({name:f.name,duration:data.duration,start:start.position,end:ending.position});
     await preview.play(0,.8);preview.stop();if(!preview.current.paused||preview.playing)throw Error('manual stop '+JSON.stringify(preview.current));await waitFree();
     // Busy lock is nonqueued, and invalid range / file replacement
     // must preserve the previous valid source.
     await navigator.locks.request('vocal-analyzer-audio-v1',async()=>{let rejected=false;try{await preview.play(1,2)}catch{rejected=true}if(!rejected||preview.playing)throw Error('busy play')});
     await sleep(100);if(preview.playing)throw Error('unexpected retry');
     const beforeName=preview.current.name;
     for(const bad of [new File([new Uint8Array(10)],'invalid.mp3'),new File([Uint8Array.of(73,68,51,4,0,0,0,0,0,0)],'broken.mp3')]){
      let rejected=false;try{await preview.prepare(bad)}catch{rejected=true}if(!rejected||preview.current.name!==beforeName)throw Error('invalid replaced old source');
     }
     let rejected=false;try{await preview.play(64,100)}catch{rejected=true}if(!rejected)throw Error('bad range');
    }
    // Deliberately delay the small header read to exercise a user
    // cancellation before object-URL creation. Old source stays loaded.
    const oldName=preview.current.name,slow=new File([Uint8Array.from(fixtures[0].bytes)],'slow.mp3');
    const slice=slow.slice.bind(slow);let finishHeader;
    Object.defineProperty(slow,'slice',{value(...args){return {arrayBuffer:()=>new Promise(resolve=>{finishHeader=()=>slice(...args).arrayBuffer().then(resolve)})}}});
    const preparing=preview.prepare(slow).then(()=>false,()=>true);
    await wait(()=>!!finishHeader);preview.stop();finishHeader();
    if(!await preparing||preview.current.name!==oldName||preview.busy)throw Error('cancelled source changed');
    // Simulate a tab becoming hidden during listening using a separate
    // document-like event source, without real microphone or external media.
    const visibility=new EventTarget();visibility.hidden=false;
    const visibilityPreview=createNativeMp3Preview({doc:visibility,urls,createAudio:()=>{const el=new Audio();elements.push(el);return el}});
    try{await visibilityPreview.prepare(new File([Uint8Array.from(fixtures[0].bytes)],'visible.mp3'));
     await visibilityPreview.play(1,2);visibility.hidden=true;visibility.dispatchEvent(new Event('visibilitychange'));
     if(visibilityPreview.playing||!visibilityPreview.current.paused)throw Error('hidden did not pause');await waitFree();
    }finally{visibilityPreview.close()}
   }finally{preview.close()}
   if(created.length!==new Set(revoked).size||revoked.length!==created.length||elements.some(el=>!el.paused))throw Error('resource cleanup '+JSON.stringify({created:created.length,revoked:revoked.length}));
   await waitFree();return {results,created:created.length,revoked:revoked.length};
  },mp3s);
  console.log('PASS long native MP3 local-file listening probe (media positions only) '+JSON.stringify(nativeReport));

  // Unlinked native-media capture pilot. The independent synthetic input
  // must survive compression without taking the local MP3 into the recording.
  const nativeCapture=await page.evaluate(async fixtures=>{
   const {createNativeGuideCapture,NATIVE_GUIDE_METHOD}=await import('/song-practice/native-guide-capture.mjs');
   const {estimateLivePitch}=await import('/song-practice/live-pitch.mjs');
   const sleep=ms=>new Promise(r=>setTimeout(r,ms));
   const wait=async(check,ms=6000)=>{const end=performance.now()+ms;while(!check()){if(performance.now()>end)throw Error('timeout '+state);await sleep(20)}};
   const doc=new EventTarget();doc.hidden=false;
   const created=[],revoked=[],elements=[],streams=[],contexts=[],runs=[];
   let state='',permission='',grant=null,playMode='',lastResult=null;
   const urls={createObjectURL(f){const url=URL.createObjectURL(f);created.push(url);return url},revokeObjectURL(url){revoked.push(url);URL.revokeObjectURL(url)}};
   async function makeStream(){
    const ctx=new AudioContext({sampleRate:44100}),osc=ctx.createOscillator(),gain=ctx.createGain(),dst=ctx.createMediaStreamDestination();
    contexts.push(ctx);osc.frequency.value=261.625565;gain.gain.value=.12;osc.connect(gain);gain.connect(dst);osc.start();await ctx.resume();
    streams.push(dst.stream);return dst.stream;
   }
   const capture=createNativeGuideCapture({doc,urls,getStream(){
    if(permission==='denied')throw new DOMException('denied','NotAllowedError');
    if(permission==='late')return new Promise(resolve=>{grant=async()=>resolve(await makeStream())});
    return makeStream();
   },createAudio(){
    const el=new Audio();elements.push(el);
    if(playMode==='denied')el.play=()=>Promise.reject(new DOMException('not allowed','NotAllowedError'));
    return el;
   },createDecodeContext(){const ctx=new AudioContext({sampleRate:48000});contexts.push(ctx);return ctx},onState:s=>{state=s}});
   const free=()=>navigator.locks.request('vocal-analyzer-audio-v1',{ifAvailable:true},l=>!!l);
   async function clean(){
    if(capture.busy||elements.some(el=>!el.paused)||streams.some(s=>s.getTracks().some(t=>t.readyState!=='ended'))||!await free())
     throw Error('native capture leaked resources');
    for(const ctx of contexts)if(ctx.state!=='closed')await ctx.close();
    if(created.length!==revoked.length||new Set(revoked).size!==created.length)throw Error('native capture URL leak');
   }
   function file(f){const source=new File([Uint8Array.from(f.bytes)],f.name,{type:'audio/mpeg'});Object.defineProperty(source,'arrayBuffer',{value(){throw Error('whole-file JS read')}});return source}
   const attempt=(source,a=61,b=62)=>capture.start(source,a,b).then(r=>{lastResult=r;return {ok:true,r}},e=>({ok:false,error:e.message}));
   try{
    for(const f of fixtures){
     const pending=attempt(file(f));await wait(()=>state==='recording'||!capture.busy);
     if(!capture.busy||await free())throw Error('capture lease missing');
     const {ok,r,error}=await pending;if(!ok)throw Error('native capture failed '+error);
     const raw=r.buffer.getChannelData(0),offset=Math.max(0,Math.floor((raw.length-8192)/2)),pitch=estimateLivePitch(raw.slice(offset,offset+8192),r.buffer.sampleRate);
     if(r.method!==NATIVE_GUIDE_METHOD||'referenceLeadMs' in r||!r.blob.size||Math.abs(r.seekPosition-61)>.2||Math.abs(r.mediaEndPosition-62)>.2||
       !pitch||pitch.q<.95||Math.abs(pitch.f-261.625565)>2)throw Error('native capture observation mismatch');
     runs.push({file:f.name,start:r.seekPosition,end:r.mediaEndPosition,eventDelayMs:r.mediaPlayingEventDelayMs,duration:r.buffer.duration,hz:pitch.f,bytes:r.blob.size});
     await clean();
    }
    const before=lastResult,source=file(fixtures[0]);
    async function mustFail(p,label){
     const r=await p;if(r.ok||lastResult!==before)throw Error(label+' replaced prior result');
     await clean();return r.error;
    }
    const failures={};
    await navigator.locks.request('vocal-analyzer-audio-v1',async()=>{const r=await attempt(source);if(r.ok||lastResult!==before)throw Error('busy allowed');failures.busy=r.error});
    await clean();
    permission='denied';failures.permission=await mustFail(attempt(source),'permission');permission='';
    playMode='denied';failures.play=await mustFail(attempt(source),'play');playMode='';
    permission='late';state='';const delayed=attempt(source);await wait(()=>!!grant);capture.cancel();
    const cancelled=await delayed;if(cancelled.ok||lastResult!==before)throw Error('late permission retained');
    await grant();await wait(()=>streams.at(-1)?.getTracks().every(t=>t.readyState==='ended'));
    await clean();permission='';failures.late=cancelled.error;
    for(const mode of ['cancel','pause','hidden']){
     state='';const pending=attempt(source,61,63);await wait(()=>state==='recording'||!capture.busy);
     if(!capture.busy)throw Error('capture failed before '+mode);
     if(mode==='cancel')capture.cancel();
     else if(mode==='pause')elements.at(-1).pause();
     else{doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'))}
     failures[mode]=await mustFail(pending,mode);doc.hidden=false;
    }
    failures.invalid=await mustFail(attempt(new File([new Uint8Array(10)],'broken.mp3')),'header');
    state='';const retry=await attempt(source);if(!retry.ok||lastResult===before)throw Error('valid retry failed '+retry.error);
    await clean();return {runs,failures,retry:true,urls:created.length};
   }finally{capture.cancel();for(const ctx of contexts)if(ctx.state!=='closed')await ctx.close()}
  },mp3s);
  assert.equal(nativeCapture.runs.length,2);assert.equal(Object.keys(nativeCapture.failures).length,8);
  console.log('PASS native MP3 independent capture pilot (event/position hints only) '+JSON.stringify(nativeCapture));

  assert.equal(report.cases.length,18);
  assert.ok(report.cases.every(x=>x.checked>250));assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  console.log('PASS native song transport '+JSON.stringify({cases:report.cases.length,samplesChecked:report.cases.reduce((s,x)=>s+x.checked,0),maxError:Math.max(...report.cases.map(x=>x.maxError)),seekAt:report.seekAt,stopAt:report.stopAt,newStart:report.newStart,imported:report.imported,captured:report.captured,missingReason:report.missingReason}));
  await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1});
