'use strict';
// Standalone development test: isolated local-only headless browser, synthetic
// single-frequency audio stream, no real microphone, accounts or external data.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright-core');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'));
const currentRelease=JSON.parse(fs.readFileSync(path.join(__dirname,'..','release-version.json'),'utf8')).version;
const nextRelease=currentRelease.split('.').map((n,i)=>i===2?Number(n)+1:n).join('.');
let offeredRelease=currentRelease,releaseRequests=0;
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html)}
 else if(pathname==='/release-version.json'){releaseRequests++;res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({version:offeredRelease}))}
 else{res.writeHead(404);res.end()}
});
// Exercise the real decoder and analysis with longer, deterministic input
// without waiting for 90 s of synthetic microphone capture. These fixtures
// are isolated mathematical tones, not recordings of a person or a song.
// The recording acquisition path is covered separately by native captures.
async function longRecordingSmoke(browser,port){
 const origin='http://127.0.0.1:'+port,context=await browser.newContext({viewport:{width:320,height:740},acceptDownloads:true});
 try{
  const page=await context.newPage(),errors=[],blocked=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{
   const request=r.request();if(request.url().startsWith(origin+'/'))return r.continue();
   blocked.push({url:request.url(),method:request.method(),type:request.resourceType()});return r.abort();
  });
  await page.addInitScript(()=>{
   const Native=window.AudioContext;window.__durationStarts=[];
   window.AudioContext=class extends Native{
    createBufferSource(){
     const n=super.createBufferSource(),start=n.start.bind(n);
     n.start=(...args)=>{window.__durationStarts.push(args);return start(...args)};return n
    }
   }
  });
  for(const seconds of [30,60]){
   await page.goto(origin+'/');await page.locator('#advancedWorkspace > summary').click();
   const input=await page.evaluate(seconds=>{
    const sr=48000,n=sr*seconds,bytes=new ArrayBuffer(44+n*2),v=new DataView(bytes);
    const four=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))};
    four(0,'RIFF');v.setUint32(4,36+n*2,true);four(8,'WAVE');four(12,'fmt ');v.setUint32(16,16,true);
    v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);
    v.setUint16(32,2,true);v.setUint16(34,16,true);four(36,'data');v.setUint32(40,n*2,true);
    let phase=0;
    for(let i=0;i<n;i++){
     const t=i/sr,b=t%5,hz=220*2**(b>=2&&b<4?35*Math.sin(2*Math.PI*5*t)/1200:0);
     phase+=2*Math.PI*hz/sr;const a=b<4?Math.max(0,Math.min(1,b/.03,(4-b)/.03))*.15:0;
     v.setInt16(44+2*i,Math.round(32767*a*(Math.sin(phase)+.25*Math.sin(2*phase))),true);
    }
    // Inject only the byte fixture at the completed-recording boundary.
    // Decode, high-density analysis, graph, export and playback are real.
    recordedBlob=new Blob([bytes],{type:'audio/wav'});window.__durationOriginal=recordedBlob;
    sessionId='duration-fixture-'+seconds;sessionMeta={sampleRate:sr};captureIssue='';
    url=URL.createObjectURL(recordedBlob);$('audio').src=url;
    return {size:recordedBlob.size,session:sessionId};
   },seconds);
   const start=Date.now();
   await page.locator('#offlineRun').click();
   await page.waitForFunction(()=>!$('offlineRun').disabled&&offlineResult&&$('offlineStatus').textContent.startsWith('完了'),{},{timeout:90000});
   const analyzeMs=Date.now()-start;
   const stats=await page.evaluate(()=>({duration:offlineResult.duration,frames:offlineResult.frames.length,detected:offlineResult.frames.filter(p=>Number.isFinite(p.f)&&p.f>0).length,
    periodic:offlineResult.periodicMotion.length,reported:offlineResult.inputSupport.frame_count,bytes:recordedBlob.size,original:recordedBlob===window.__durationOriginal,
    session:sessionId,issues:!!captureIssue,storage:localStorage.length}));
   assert.ok(Math.abs(stats.duration-seconds)<.01);
   assert.ok(Math.abs(stats.frames-seconds*100)<=1);assert.equal(stats.reported,stats.frames);
   assert.ok(stats.detected/stats.frames>.70&&stats.detected/stats.frames<.90); // fixture sanity, not a singing-quality criterion
   assert.equal(stats.bytes,input.size);assert.equal(stats.session,input.session);assert.equal(stats.original,true);assert.equal(stats.issues,false);assert.equal(stats.storage,0);
   // The intrinsic drawing width differs from the displayed width at
   // 320px. Tap a known plot coordinate on the whole recording using the
   // real graph, then repeat in the zoomed tail. Do not start playback.
   await page.waitForFunction(()=>$('detailAudio').readyState>=1,{},{timeout:10000});
   async function tapPlot(fraction,begin,span){
    const geometry=await page.evaluate(f=>{
     const canvas=$('offlineGraph'),r=canvas.getBoundingClientRect();
     return {x:(40+(canvas.width-45)*f)*r.width/canvas.width,y:100*r.height/canvas.height,plot:(canvas.width-45)*r.width/canvas.width};
    },fraction);
    await page.locator('#offlineGraph').click({position:{x:geometry.x,y:geometry.y}});
    const position=await page.evaluate(()=>({time:$('detailAudio').currentTime,paused:$('detailAudio').paused}));
    assert.ok(Math.abs(position.time-(begin+span*fraction))<=span/geometry.plot+.03,JSON.stringify({position,geometry,begin,span,fraction}));
    assert.equal(position.paused,true);
    return position.time;
   }
   const fullTap=await tapPlot(.25,0,seconds);
   // Move the real detail graph to the last 3 s and listen to a manually
   // selected 1.5 s section near the end, not the first samples.
   await page.locator('#detailZoom').selectOption('3');
   await page.locator('#detailPosition').evaluate(el=>{el.value=el.max;el.dispatchEvent(new Event('input',{bubbles:true}))});
   const view=await page.evaluate(()=>({start:detailStart,span:detailSpan,position:Number($('detailPosition').value),max:Number($('detailPosition').max),step:$('detailPosition').step,text:$('detailStats').textContent,bounds:$('offlineGraph').getBoundingClientRect().toJSON()}));
   const tailBegin=stats.duration-3;
   assert.ok(Math.abs(view.start-tailBegin)<.001,JSON.stringify({stats,view}));
   assert.equal(view.span,3);assert.ok(Math.abs(view.position-tailBegin)<.001);assert.equal(view.step,'any');
   assert.match(view.text,/秒.*検出/);assert.ok(view.bounds.left>=-1&&view.bounds.right<=321);
   const tailTap=await tapPlot(.5,tailBegin,3);
   await page.locator('#offlineGraph').click({position:{x:5,y:100}}); // y-axis label, not plot
   assert.ok(Math.abs(await page.locator('#detailAudio').evaluate(a=>a.currentTime)-tailTap)<.001);

   await page.locator('#clipListeningPanel > summary').click();
   await page.locator('#clipStart').fill(String(seconds-2.5));await page.locator('#clipEnd').fill(String(seconds-1));
   await page.locator('#clipPlay').click();await page.waitForFunction(()=>!!clipState?.nodes.length,{},{timeout:15000});
   const audible=await page.evaluate(()=>({start:window.__durationStarts.at(-1),original:clipState.audio===window.__durationOriginal,source:clipState.source}));
   assert.ok(Math.abs(audible.start[1]-(seconds-2.5))<1e-6);assert.ok(Math.abs(audible.start[2]-1.5)<1e-6);assert.equal(audible.original,true);assert.equal(audible.source,'current');
   await page.waitForFunction(()=>!clipState,{},{timeout:10000});
   const dl=page.waitForEvent('download');await page.locator('#offlineSave').click();
   const exported=JSON.parse(fs.readFileSync(await(await dl).path(),'utf8'));
   assert.equal(exported.frames.length,stats.frames);assert.equal(exported.duration,stats.duration);assert.equal(exported.inputSupport.frame_count,stats.frames);assert.equal(Object.hasOwn(exported,'captureIssue'),false);
   const after=await page.evaluate(()=>({same:recordedBlob===window.__durationOriginal,frames:offlineResult.frames.length,session:sessionId,storage:localStorage.length,exported:JSON.parse(jsonText()).offlineAnalysis.frames.length}));
   assert.deepEqual(after,{same:true,frames:stats.frames,session:input.session,storage:0,exported:stats.frames});
   assert.deepEqual(errors,[]);
   // The optional Drive panel is not opened here. Local practice and
   // longer recording analysis must not even request the identity script.
   assert.deepEqual(blocked,[]);

   console.log('PASS long recording decode/analysis/last-window playback/export',JSON.stringify({seconds,analyzeMs,...stats,playFrom:audible.start[1],playDuration:audible.start[2],fullTap,tailTap,viewport:320}));
  }
 }finally{await context.close()}
}
// Real DOM script loading, click activation, cancellation and retry with
// an isolated fake identity library. Never access an actual account/API.
async function driveIdentitySmoke(browser,port){
 const origin='http://127.0.0.1:'+port,context=await browser.newContext({viewport:{width:320,height:740}});
 try{
  const page=await context.newPage(),errors=[],unexpected=[];let libraryRequests=0;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{
   const req=r.request();
   if(req.url().startsWith(origin+'/'))return r.continue();
   if(req.url()==='https://accounts.google.com/gsi/client'&&req.method()==='GET'&&req.resourceType()==='script'){
    libraryRequests++;
    if(libraryRequests===1)return r.abort();
    return r.fulfill({status:200,contentType:'application/javascript',body:`
      window.__driveClients=[];window.__driveRequests=[];window.__driveRevoked=[];
      window.google={accounts:{oauth2:{
       initTokenClient(config){window.__driveClients.push(config);return {requestAccessToken(options){window.__driveRequests.push({options,active:navigator.userActivation.isActive})}}},
       revoke(token,callback){window.__driveRevoked.push(token);callback()}
      }}};
    `});
   }
   unexpected.push({url:req.url(),method:req.method()});return r.abort();
  });
  await page.goto(origin+'/');assert.equal(libraryRequests,0);
  await page.locator('#advancedWorkspace > summary').click();assert.equal(libraryRequests,0);
  assert.equal(await page.locator('#drivePanel').evaluate(d=>d.open),false);
  await page.locator('#drivePanel > summary').click();
  await page.waitForFunction(()=>$('driveStatus').textContent.includes('読み込めませんでした'));
  assert.equal(libraryRequests,1);assert.equal(await page.locator('#driveLogin').isEnabled(),true);
  // Loading/refreshing the library never triggers an OAuth request.
  await page.locator('#driveLogin').click();
  await page.waitForFunction(()=>$('driveStatus').textContent.includes('準備できました')&&!$('driveLogin').disabled);
  assert.equal(libraryRequests,2);assert.equal(await page.evaluate(()=>window.__driveRequests.length),0);
  await page.locator('#driveLogin').click();
  assert.deepEqual(await page.evaluate(()=>window.__driveRequests),[{options:{prompt:'select_account'},active:true}]);
  assert.equal(await page.locator('#driveLogin').isEnabled(),false);
  await page.evaluate(()=>window.__driveClients[0].error_callback({type:'popup_closed'}));
  assert.equal(await page.locator('#driveLogin').isEnabled(),true);assert.match(await page.locator('#driveStatus').innerText(),/接続画面を閉じました/);
  await page.locator('#driveLogin').click();await page.locator('#driveLogout').click();
  await page.evaluate(()=>window.__driveClients[1].callback({access_token:'stale-test-token',expires_in:3600}));
  assert.equal(await page.evaluate(()=>vaToken),'');assert.match(await page.locator('#driveStatus').innerText(),/中止/);
  assert.deepEqual(await page.evaluate(()=>window.__driveRevoked),[]);
  assert.equal(await page.locator('#driveLogin').isEnabled(),true);
  await page.locator('#drivePanel > summary').click();await page.locator('#drivePanel > summary').click();
  assert.equal(libraryRequests,2);assert.equal(await page.evaluate(()=>window.__driveRequests.length),2);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log('PASS real Chrome optional Drive library load, failed load and retry, user activation, popup close, stale cancellation, no real accounts or API');
 }finally{await context.close()}
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port,browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'})});let ctx,restoredContext;
 try{
  ctx=await browser.newContext();const page=await ctx.newPage(),errors=[];
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:'+port+'/')?r.continue():r.abort());
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   const Native=window.AudioContext;window.__testStarts=[];window.__testStops=0;window.__testPitches=[];window.__syntheticCount=0;window.__referenceToneHz=[];window.__referenceToneActive=0;window.__referenceToneMaxActive=0;
   window.AudioContext=class extends Native{
    createOscillator(){
     const n=super.createOscillator(),set=n.frequency.setValueAtTime.bind(n.frequency),start=n.start.bind(n);
     n.frequency.setValueAtTime=(f,t)=>{window.__referenceToneHz.push(f);return set(f,t)};
     n.start=(...args)=>{window.__referenceToneActive++;window.__referenceToneMaxActive=Math.max(window.__referenceToneMaxActive,window.__referenceToneActive);return start(...args)};
     n.addEventListener('ended',()=>window.__referenceToneActive--,{once:true});return n;
    }
    createBufferSource(){const n=super.createBufferSource(),start=n.start.bind(n),stop=n.stop.bind(n);n.start=(...args)=>{window.__testStarts.push(args);const x=n.buffer?.getChannelData(0),sr=n.buffer?.sampleRate;if(x&&sr){let crossings=0;const lo=Math.round(.3*sr),hi=Math.min(x.length,Math.round(.7*sr));for(let i=lo+1;i<hi;i++)if(x[i-1]<=0&&x[i]>0)crossings++;window.__testPitches.push(crossings/((hi-lo)/sr))}return start(...args)};n.stop=(...args)=>{window.__testStops++;return stop(...args)};return n}
   };
   // Only this isolated fixture substitutes an original basic 220Hz signal.
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
     const ac=new Native(),osc=ac.createOscillator(),gain=ac.createGain(),dest=ac.createMediaStreamDestination();
     const number=window.__syntheticCount++;osc.frequency.value=number===0?220:number===1?330:number===7?440:220;gain.gain.value=.12;osc.connect(gain);gain.connect(dest);await ac.resume();
     if(number>=2&&number<4&&!window.__quickFixture){const lfo=ac.createOscillator(),depth=ac.createGain();lfo.frequency.value=number===2?5:8;depth.gain.value=number===2?60:80;lfo.connect(depth);depth.connect(osc.detune);lfo.start()}
     if(number>=4&&number<6&&!window.__quickFixture){const begin=ac.currentTime;osc.detune.setValueAtTime(0,begin+.65);osc.detune.linearRampToValueAtTime(number===4?300:-300,begin+1.15);}
     if(window.__intervalWobble){
       const begin=ac.currentTime,lfo=ac.createOscillator(),depth=ac.createGain();
       osc.frequency.value=220;lfo.frequency.value=5;depth.gain.value=55;lfo.connect(depth);depth.connect(osc.detune);lfo.start();
       gain.gain.setValueAtTime(.12,begin+1.75);gain.gain.linearRampToValueAtTime(0,begin+1.8);
       osc.frequency.setValueAtTime(330,begin+1.9);
       gain.gain.setValueAtTime(0,begin+2.02);gain.gain.linearRampToValueAtTime(.12,begin+2.08);
     }else if(number>=6&&!window.__quickFixture){const begin=ac.currentTime,factor=number===6?1:2;
       osc.frequency.setValueAtTime(330*factor,begin+1.1);
       gain.gain.setValueAtTime(.12,begin+.8);gain.gain.linearRampToValueAtTime(0,begin+.85);gain.gain.setValueAtTime(0,begin+1.15);gain.gain.linearRampToValueAtTime(.12,begin+1.2);}
     if(['pair','pairBothOffset','pairSecondHigh','pairFar'].includes(window.__quickFixture)){
       const begin=ac.currentTime;osc.frequency.value=220*2**(window.__quickFixture==='pairFar'?1:window.__quickFixture==='pairBothOffset'?-100/1200:0);gain.gain.setValueAtTime(0,begin);
       gain.gain.setValueAtTime(.12,begin+.3);gain.gain.setValueAtTime(0,begin+1.45);
       osc.frequency.setValueAtTime(329.6275569*2**(window.__quickFixture==='pairFar'?1:window.__quickFixture==='pair'?0:100/1200),begin+1.65);
       gain.gain.setValueAtTime(.12,begin+2.05);gain.gain.setValueAtTime(0,begin+3.25);
     }else if(['periodicSlow','periodicFast','periodicMultiple'].includes(window.__quickFixture)){
       const begin=ac.currentTime,lfo=ac.createOscillator(),depth=ac.createGain();
       osc.frequency.value=220;lfo.frequency.value=window.__quickFixture==='periodicFast'?7.5:4.5;depth.gain.value=60;
       lfo.connect(depth);depth.connect(osc.detune);lfo.start();
       gain.gain.setValueAtTime(0,begin);gain.gain.setValueAtTime(.12,begin+.2);gain.gain.setValueAtTime(0,begin+3.25);
       if(window.__quickFixture==='periodicMultiple'){
        gain.gain.cancelScheduledValues(begin);gain.gain.setValueAtTime(0,begin);
        gain.gain.setValueAtTime(.12,begin+.2);gain.gain.setValueAtTime(0,begin+1.95);
        lfo.frequency.setValueAtTime(7.5,begin+2.1);
        gain.gain.setValueAtTime(.12,begin+2.40);gain.gain.setValueAtTime(0,begin+4.2);
       }
     }else if(['glide','glideGap','glideBothOffset','glideSecondHigh','glideHeldPeriodic'].includes(window.__quickFixture)){
       const begin=ac.currentTime,first=220*2**((window.__quickFixture==='glideBothOffset'?-100:window.__quickFixture==='glideHeldPeriodic'?-150:0)/1200),
        second=261.625565*2**(['glideBothOffset','glideSecondHigh','glideHeldPeriodic'].includes(window.__quickFixture)?100/1200:0);
       osc.frequency.setValueAtTime(first,begin);osc.frequency.setValueAtTime(first,begin+1.05);
       osc.frequency.exponentialRampToValueAtTime(second,begin+1.75);
       if(window.__quickFixture==='glideHeldPeriodic'){
        const lfo=ac.createOscillator(),depth=ac.createGain();lfo.frequency.value=5;depth.gain.value=20;lfo.connect(depth);depth.connect(osc.detune);lfo.start();
       }
       gain.gain.setValueAtTime(0,begin);gain.gain.setValueAtTime(.12,begin+.2);if(window.__quickFixture==='glideGap'){gain.gain.setValueAtTime(0,begin+1.3);gain.gain.setValueAtTime(.12,begin+1.7)}gain.gain.setValueAtTime(0,begin+3.05);
     }else if(window.__quickFixture==='octaveMargins'){
       const begin=ac.currentTime;osc.frequency.value=440;
       gain.gain.setValueAtTime(0,begin);gain.gain.setValueAtTime(.12,begin+.55);gain.gain.setValueAtTime(0,begin+1.95);
     }else if(['singleLow','singleHigh'].includes(window.__quickFixture)){osc.frequency.value=220*2**((window.__quickFixture==='singleLow'?-100:100)/1200)}else if(window.__quickFixture==='quiet'){osc.frequency.value=220;gain.gain.value=.0047}
     else if(window.__quickFixture==='zero'){gain.gain.value=0}
     else if(['noise','noiseThenQuiet'].includes(window.__quickFixture)){
       gain.gain.value=0;let seed=12345;const buffer=ac.createBuffer(1,ac.sampleRate,ac.sampleRate),data=buffer.getChannelData(0);
       for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=(seed/2**32*2-1)*.04}
       const noise=ac.createBufferSource();noise.buffer=buffer;noise.loop=true;noise.connect(dest);noise.start();if(window.__quickFixture==='noiseThenQuiet')noise.stop(ac.currentTime+.85);
     }
     else if(window.__quickFixture==='lowNoiseThenVoice'){
       const begin=ac.currentTime;osc.frequency.value=220;gain.gain.setValueAtTime(0,begin);
       gain.gain.setValueAtTime(.12,begin+3.0);gain.gain.setValueAtTime(0,begin+4.6);
       let seed=76543;const b=ac.createBuffer(1,Math.round(1.25*ac.sampleRate),ac.sampleRate),samples=b.getChannelData(0);
       for(let i=0;i<samples.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;samples[i]=(seed/2**32*2-1)*.008;}
       const source=ac.createBufferSource();source.buffer=b;source.connect(dest);source.start(begin+.25);
     }
     else if(window.__quickFixture){const begin=ac.currentTime;osc.frequency.value=220;gain.gain.setValueAtTime(0,begin);gain.gain.setValueAtTime(.12,begin+.65);gain.gain.setValueAtTime(0,begin+2.1)}
     osc.start();
     window.__syntheticContext=ac;return dest.stream;
   }});
  });
  await page.goto('http://127.0.0.1:'+port+'/');
  // First run the primary, simplified workflow at mobile width, without
  // opening the advanced controls or using any technical field.
  await page.setViewportSize({width:360,height:760});
  assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),false);
  assert.equal(await page.locator('#start').isVisible(),false);
  assert.equal(await page.locator('#quickStart').isVisible(),true);
  assert.equal(await page.locator('#quickMic').isVisible(),false);
  await page.waitForFunction(()=>releaseCheckedAt>0&&!releaseChecking);
  assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),false);
  const initialRequests=releaseRequests;
  await page.evaluate(()=>checkReleaseVersion());assert.equal(releaseRequests,initialRequests);
  offeredRelease='invalid';await page.evaluate(()=>checkReleaseVersion(true));
  assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),false);
  offeredRelease=nextRelease;await page.evaluate(()=>checkReleaseVersion(true));
  assert.match(await page.locator('#releaseUpdateText').innerText(),new RegExp('Ver\\.'+nextRelease.replace(/\./g,'\\.')));
  assert.equal(await page.locator('#releaseUpdateButton').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),0);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  assert.equal(await page.url(),'http://127.0.0.1:'+port+'/');
  offeredRelease=currentRelease;await page.evaluate(()=>checkReleaseVersion(true));assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),false);

  // A network or publication failure must not prevent already-loaded
  // local practice. Never treat an unavailable manifest as a new release.
  const manifestRoute='**/release-version.json?*';
  for(const response of ['offline','http-503','malformed-json','wrong-shape']){
   const handler=r=>response==='offline'?r.abort('internetdisconnected'):
    r.fulfill({status:response==='http-503'?503:200,contentType:'application/json',
     body:response==='malformed-json'?'{':JSON.stringify({version:nextRelease,unexpected:true})});
   await page.route(manifestRoute,handler);
   await page.evaluate(()=>checkReleaseVersion(true));
   assert.equal(await page.evaluate(()=>releaseChecking),false);
   assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),false);
   assert.equal(await page.locator('#quickStart').isEnabled(),true);
   assert.equal(await page.url(),'http://127.0.0.1:'+port+'/');
   await page.unroute(manifestRoute,handler);
  }
  console.log('PASS manifest network failure, 503, malformed JSON and extra fields do not disrupt the loaded practice page');

  // Two conflicting advanced goals: only an explicit tap may disable the
  // indicated checkbox, keeping the input values and the other goal.
  assert.equal(await page.locator('#quickGoalConflictPanel').isVisible(),false);
  await page.locator('#advancedWorkspace > summary').click();
  const priorPlanNote=await page.locator('#planNote').inputValue(),priorPlanIntent=await page.locator('#planIntent').inputValue();
  await page.locator('#planNote').fill('D4');await page.locator('#planIntent').selectOption('vibrato');await page.locator('#planEnabled').check();
  if(!await page.locator('#intervalPracticePanel').evaluate(el=>el.open))await page.locator('#intervalPracticePanel > summary').click();
  const priorIntervalNote=await page.locator('#intervalNote1').inputValue();
  await page.locator('#intervalNote1').fill('B3');await page.locator('#intervalPlanEnabled').check();
  await page.locator('#advancedWorkspace > summary').click();
  assert.equal(await page.locator('#quickGoalConflictPanel').isVisible(),true);
  assert.match(await page.locator('#quickGoalConflictText').innerText(),/単音目標.*2音の目標/);
  assert.equal(await page.locator('#planEnabled').isChecked(),true);assert.equal(await page.locator('#intervalPlanEnabled').isChecked(),true);
  const conflictBox=await page.locator('#quickGoalDisable').boundingBox();assert.ok(conflictBox.x>=-1&&conflictBox.x+conflictBox.width<=361);
  await page.locator('#quickGoalDisable').click();assert.equal(await page.locator('#planEnabled').isChecked(),false);
  assert.equal(await page.locator('#planNote').inputValue(),'D4');assert.equal(await page.locator('#planIntent').inputValue(),'vibrato');
  assert.equal(await page.locator('#intervalPlanEnabled').isChecked(),true);
  assert.match(await page.locator('#quickGoalDisable').innerText(),/2音の目標/);
  await page.locator('#quickGoalDisable').click();
  assert.equal(await page.locator('#intervalPlanEnabled').isChecked(),false);assert.equal(await page.locator('#intervalNote1').inputValue(),'B3');
  assert.equal(await page.locator('#quickGoalConflictPanel').isVisible(),false);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),0);assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.locator('#advancedWorkspace > summary').click();
  await page.locator('#planNote').fill(priorPlanNote);await page.locator('#planIntent').selectOption(priorPlanIntent);
  await page.locator('#intervalNote1').fill(priorIntervalNote);
  await page.locator('#advancedWorkspace > summary').click();
  console.log('PASS explicit one-at-a-time conflict resolution, mobile controls, values retained, no recording or storage');

  // Local whole-recording playback uses the same visible button to stop.
  async function playbackToggle(id){
   const before=await page.evaluate(()=>window.__syntheticCount);
   const control=page.locator('#'+id);
   assert.match(await control.innerText(),/録音を聞く/);
   await control.click();
   await page.waitForFunction(()=>!document.querySelector('#audio').paused);
   await page.waitForFunction(id=>document.querySelector('#'+id).textContent==='再生を止める',id);
   await control.click();
   await page.waitForFunction(()=>document.querySelector('#audio').paused);
   await page.waitForFunction(id=>document.querySelector('#'+id).textContent==='録音を聞く',id);
   assert.equal(await page.evaluate(()=>window.__syntheticCount),before);
  }
  async function liveGraphHasPitch(prefix){
   assert.equal(await page.locator('#quickLivePitchPanel').isVisible(),true);
   assert.equal(await page.locator('#quickLiveGraph').isVisible(),true);
   assert.equal(await page.locator('#quickLivePitchPanel').evaluate(el=>el.parentElement.id),prefix+'Mic');
   assert.equal(await page.locator('#quickLivePitch').isEnabled(),false);
   await page.waitForFunction(prefix=>{const m=document.getElementById(prefix+'MicLevel');return m.value===document.querySelector('#level').value},prefix);
   await page.waitForFunction(()=>{
    const c=document.querySelector('#quickLiveGraph'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    for(let i=0;i<a.length;i+=4)if(a[i+1]>140&&a[i]<110&&a[i+2]>55&&a[i+2]<190&&a[i+3]>180)return true;
    return false;
   });
   const graphBounds=await page.locator('#quickLiveGraph').boundingBox();
   assert.ok(graphBounds.x>=-1&&graphBounds.x+graphBounds.width<=361&&graphBounds.height>=180);
  }
  async function liveStopped(prefix){
   assert.equal(await page.locator('#quickLivePitchPanel').isVisible(),false);
   assert.equal(await page.locator('#quickLiveHz').textContent(),'— Hz / — cent');
   assert.equal(await page.locator('#'+prefix+'MicLevel').evaluate(el=>el.value),0);
  }
  await page.evaluate(()=>window.__quickFixture=true);
  assert.equal(await page.locator('#quickLivePitch').isChecked(),true);
  assert.equal(await page.locator('#quickLivePitchPanel').isVisible(),false);
  await page.locator('#quickLivePitch').check();
  await page.locator('#quickStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
  // New version can be discovered while a native capture is active.
  // A direct handler invocation must also refuse navigation while busy.
  offeredRelease=nextRelease;await page.evaluate(()=>checkReleaseVersion(true));
  assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),true);
  assert.equal(await page.locator('#releaseUpdateButton').isEnabled(),false);
  assert.match(await page.locator('#releaseUpdateText').innerText(),/録音や処理の終了後/);
  await page.evaluate(()=>$('releaseUpdateButton').onclick());
  assert.equal(await page.evaluate(()=>running),true);
  assert.equal(await page.url(),'http://127.0.0.1:'+port+'/');
  // Once the valid notice is known, a subsequently unavailable manifest
  // does not stop capture or force navigation.
  const abortManifest=r=>r.abort('internetdisconnected');
  await page.route(manifestRoute,abortManifest);
  await page.evaluate(()=>checkReleaseVersion(true));
  await page.unroute(manifestRoute,abortManifest);
  assert.equal(await page.evaluate(()=>running&&!releaseChecking),true);
  assert.equal(await page.locator('#releaseUpdateButton').isEnabled(),false);
  assert.equal(await page.locator('#quickCheck').isEnabled(),false);
  assert.equal(await page.locator('#quickMic').isVisible(),true);
  assert.match(await page.locator('#quickMic').innerText(),/マイクの音量.*声や周りの音の大きさ.*音程の判定ではありません.*無理に声を大きく/s);
  assert.equal(await page.locator('#quickLivePitch').isEnabled(),false);
  assert.equal(await page.locator('#quickLivePitchPanel').isVisible(),true);
  await Promise.all([page.waitForTimeout(2850),page.waitForFunction(()=>document.querySelector('#quickMicText').textContent.includes('音に反応しています')),page.waitForFunction(()=>document.querySelector('#quickLivePitchText').textContent.includes('A3'))]);
  await liveGraphHasPitch('quick');
  // Inject a boundary observation into the actual readout handler while
  // a native test recording is active. This checks DOM suppression, not
  // a claim that the synthetic microphone physically produced q=.94.
  const cueTransition=await page.evaluate(()=>{
   quickLivePitchObserve({f:220,q:.95});const shown=document.querySelector('#quickLivePitchText').textContent,hz=document.querySelector('#quickLiveHz').textContent;
   quickLivePitchObserve({f:330,q:.94});const held=document.querySelector('#quickLivePitchText').textContent,heldHz=document.querySelector('#quickLiveHz').textContent;
   return {shown,held,hz,heldHz};
  });
  assert.match(cueTransition.shown,/今の音：A3/);assert.match(cueTransition.held,/はっきり測れません.*録音は続けられます/);
  assert.doesNotMatch(cueTransition.held,/A3|E4/);assert.match(cueTransition.hz,/220.0 Hz/);assert.equal(cueTransition.heldHz,'— Hz / — cent');
  const liveBounds=await page.locator('#quickLivePitchPanel').evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));
  assert.ok(liveBounds.left>=-1&&liveBounds.right<=361);
  await page.locator('#quickStop').click();assert.equal(await page.locator('#quickMic').isVisible(),false);await liveStopped('quick');
  assert.equal(await page.locator('#quickLivePitchPanel').isVisible(),false);
  await page.waitForFunction(()=>!document.querySelector('#quickCheck').disabled);
  assert.equal(await page.locator('#releaseUpdateButton').isEnabled(),true);
  const completedBeforeNotice=await page.evaluate(()=>({session:sessionId,size:recordedBlob.size,history:JSON.stringify(localStorage)}));
  offeredRelease=currentRelease;await page.evaluate(()=>checkReleaseVersion(true));
  assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),false);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,size:recordedBlob.size,history:JSON.stringify(localStorage)})),completedBeforeNotice);
  console.log('PASS native recording continues through version discovery and manifest failure; explicit update re-enabled only after stop');
  await playbackToggle('quickListen');
  await page.locator('#quickListen').click();
  await page.waitForFunction(()=>document.querySelector('#quickListen').textContent==='再生を止める');
  await page.waitForFunction(()=>document.querySelector('#audio').ended,{},{timeout:10000});
  assert.equal(await page.locator('#quickListen').innerText(),'録音を聞く');
  assert.match(await page.locator('#quickStatus').innerText(),/再生が終わりました/);
  async function reviewGraph(prefix,keepOpen=false,scopeCount=1,edgeCount=0){
   const snap=()=>page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta),count:window.__syntheticCount,display:$('quickLivePitch').checked,storage:JSON.stringify(Object.entries(localStorage)),zoom:detailSpan,start:detailStart,audio:$('audio').src}));
   const before=await snap(),panel=page.locator('#'+prefix+'ReviewGraph'),canvas=page.locator('#'+prefix+'ReviewCanvas');
   assert.equal(await panel.isVisible(),true);assert.equal(await panel.evaluate(el=>el.open),false);
   // The scientific and privacy limitations remain visible; the unit
   // explanation is optional. The record control or held reason is
   // reachable before the optional graph, even on narrow screens.
   const notice=page.locator('#'+prefix+'ResultNotice'),help=page.locator('#'+prefix+'UnitHelp');
   assert.equal(await notice.isVisible(),true);
   assert.match(await notice.innerText(),/判定しません|判定ではありません/);
   assert.match(await notice.innerText(),/自動保存・外部送信は行いません/);
   assert.equal(await help.evaluate(el=>el.open),false);
   await help.locator('summary').click();assert.match(await help.innerText(),/0.5半音はその半分/);
   assert.equal(await notice.isVisible(),true);await help.locator('summary').click();
   const order=await page.evaluate(p=>{
    const graph=$(p+'ReviewGraph'),glide=p==='quickPair'&&$('quickMode').value==='glide',
     rec=$(glide?'quickGlideHistory':p+'History'),why=$(glide?'quickGlideSaveUnavailable':p+'SaveUnavailable');
    return {order:!!(rec.compareDocumentPosition(graph)&Node.DOCUMENT_POSITION_FOLLOWING)&&!!(why.compareDocumentPosition(graph)&Node.DOCUMENT_POSITION_FOLLOWING),
      available:!rec.hidden,held:!why.hidden,visible:$(p+'ResultNotice').getBoundingClientRect().width>0,helpBefore:!!($(p+'UnitHelp').compareDocumentPosition(rec)&Node.DOCUMENT_POSITION_FOLLOWING)};
   },prefix);
   assert.equal(order.order,true);assert.equal(order.helpBefore,true);assert.equal(order.visible,true);
   assert.notEqual(order.available,order.held);
   const noticeBounds=await notice.boundingBox();assert.ok(noticeBounds.x>=-1&&noticeBounds.x+noticeBounds.width<=361);
   await panel.locator('summary').click();
   await page.waitForFunction(({p,scope,edge})=>{const t=document.querySelector('#'+p+'ReviewGraphStatus').textContent;return t.includes('録音全体')&&t.includes(scope?'紫の帯':'帯はありません')&&t.includes('緑の枠')===edge},{p:prefix,scope:scopeCount>0,edge:edgeCount>0});
   assert.equal(await canvas.isVisible(),true);
   const b=await panel.evaluate(el=>quickReviewGraphBands(el.id.replace('ReviewGraph',''),el.quickGraph.result));
   assert.equal(b.filter(x=>x.kind==='scope').length,scopeCount);assert.equal(b.filter(x=>x.kind==='edge').length,edgeCount);
   const status=await page.locator('#'+prefix+'ReviewGraphStatus').innerText();
   if(scopeCount)assert.match(status,/紫の帯.*測定成功とは限りません/);else assert.match(status,/帯はありません/);
   if(edgeCount)assert.match(status,/緑の枠.*端の高さ/);else assert.doesNotMatch(status,/緑の枠/);
   const starts=page.locator('#'+prefix+'ReviewStarts'),optionCount=scopeCount||edgeCount||(prefix==='quickPeriodic'&&await page.locator('#quickPeriodicRangeWrap').isVisible()?await page.locator('#quickPeriodicRange option').count()-1:0);
   assert.equal(await starts.isVisible(),optionCount>0);
   if(optionCount){
    assert.equal(await starts.locator('option').count(),optionCount+1);
    assert.equal(await starts.isEnabled(),true);
    const bounds=await starts.boundingBox();assert.ok(bounds.x>=-1&&bounds.x+bounds.width<=361);
   }

   const pixel=await canvas.evaluate(c=>{const r=c.getBoundingClientRect(),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let blue=0,purple=0,green=0;for(let i=0;i<a.length;i+=4){
     if(!a[i+3])continue;
     if(a[i]===56&&a[i+1]===189&&a[i+2]===248)blue++;
     if(a[i]>145&&a[i]<195&&a[i+1]>100&&a[i+1]<160&&a[i+2]>230)purple++;
     if(a[i]>145&&a[i]<190&&a[i+1]>220&&a[i+2]>185&&a[i+2]<230)green++;
    }return {blue,purple,green,left:r.left,right:r.right}});
   assert.ok(pixel.blue>0&&pixel.left>=-1&&pixel.right<=361,JSON.stringify(pixel));
   assert.equal(pixel.purple>0,scopeCount>0,JSON.stringify(pixel));assert.equal(pixel.green>0,edgeCount>0,JSON.stringify(pixel));
   assert.deepEqual(await snap(),before);
   if(!keepOpen)await panel.locator('summary').click();
  }
  async function graphSeek(prefix,{play=false,open=true}={}){
   const panel=page.locator('#'+prefix+'ReviewGraph'),canvas=page.locator('#'+prefix+'ReviewCanvas');
   const slider=page.locator('#'+prefix+'ReviewSeek'),listen=page.locator('#'+prefix+'ReviewSeekListen'),status=page.locator('#'+prefix+'ReviewSeekStatus');
   if(open)await panel.locator('summary').click();
   await page.waitForFunction(p=>!document.querySelector('#'+p+'ReviewSeek').disabled,prefix);
   const snap=()=>page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta),count:window.__syntheticCount,storage:JSON.stringify(Object.entries(localStorage)),zoom:detailSpan,start:detailStart,audio:$('audio').src,clipStart:$('clipStart').value,clipEnd:$('clipEnd').value,detailTime:$('detailAudio').currentTime}));
   const before=await snap(),ct=await page.locator('#audio').evaluate(a=>a.currentTime);
   assert.equal(await listen.isEnabled(),false);
   const box=await canvas.boundingBox();
   await canvas.click({position:{x:10,y:70}});assert.equal(await listen.isEnabled(),false);
   // Graph selection is not an audio seek, capture, or playback request.
   await canvas.click({position:{x:40+(box.width-48)*.5,y:70}});
   assert.equal(await listen.isEnabled(),true);
   const pos=Number(await slider.inputValue()),duration=await page.evaluate(()=>offlineResult.duration);
   assert.ok(Math.abs(pos-duration/2)<.06,JSON.stringify({pos,duration,box}));
   assert.match(await status.innerText(),/選んだ位置：/);
   assert.ok(await canvas.evaluate(c=>{const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<a.length;i+=4)if(a[i]===255&&a[i+1]===255&&a[i+2]===255&&a[i+3]===255)n++;return n>100}));
   assert.equal(await page.locator('#audio').evaluate(a=>a.paused),true);
   assert.equal(await page.locator('#audio').evaluate(a=>a.currentTime),ct);
   // Keyboard-accessible slider changes the selection without moving the audio.
   const selected=+(duration*.35).toFixed(2);
   await slider.fill(String(selected));assert.equal(Number(await slider.inputValue()),selected);
   assert.equal(await page.locator('#audio').evaluate(a=>a.currentTime),ct);
   // Choose the actual observed scope start using the shortcut. This
   // must not seek the media or change the assessment.
   const starts=page.locator('#'+prefix+'ReviewStarts');
   if(await starts.isVisible()){
    const values=await panel.evaluate(el=>quickReviewStartChoices(el.id.replace('ReviewGraph',''),el.quickGraph.result));
    for(let i=0;i<values.length;i++){
     await starts.selectOption(String(i));assert.equal(Number(await slider.inputValue()),values[i].position);
     assert.match(await status.innerText(),new RegExp(values[i].position.toFixed(2).replace('.','\\.')+'秒'));
     assert.equal(await page.locator('#audio').evaluate(a=>a.currentTime),ct);
     assert.equal(await page.locator('#audio').evaluate(a=>a.paused),true);
    }
    await slider.fill(String(selected));assert.equal(Number(await slider.inputValue()),selected);
   }
   if(play){
    await page.waitForFunction(()=>{const a=$('audio');return a.readyState>=1&&a.seekable.length>0});
    const supported=await page.evaluate(({p,t})=>quickAudioCanSeek($('audio'),t,url),{p:prefix,t:selected});
    assert.equal(supported,true,JSON.stringify(await page.locator('#audio').evaluate(a=>({src:a.src,currentSrc:a.currentSrc,duration:a.duration,ranges:Array.from({length:a.seekable.length},(_,i)=>[a.seekable.start(i),a.seekable.end(i)]),readyState:a.readyState}))));
    await listen.click();
    await page.waitForFunction(()=>!$('audio').paused&&!$('audio').seeking);
    const actual=await page.locator('#audio').evaluate(a=>a.currentTime);
    assert.ok(actual>=selected-.08&&actual<selected+.8,JSON.stringify({actual,selected}));
    assert.equal(await listen.innerText(),'再生を止める');
    await listen.click();await page.waitForFunction(()=>$('audio').paused);
    assert.equal(await listen.innerText(),'選んだ位置から聞く');
    // Replay from the chosen position, then stop via the regular button.
    await listen.click();await page.waitForFunction(()=>!$('audio').paused&&!$('audio').seeking);
    assert.ok(await page.locator('#audio').evaluate(a=>a.currentTime)>=selected-.08);
    await page.locator('#'+prefix+'ReviewListen').click();await page.waitForFunction(()=>$('audio').paused);
    // Regular playback still starts from time zero.
    await page.locator('#'+prefix+'ReviewListen').click();await page.waitForFunction(()=>!$('audio').paused&&!$('audio').seeking);
    assert.ok(await page.locator('#audio').evaluate(a=>a.currentTime)<.8);
    await page.locator('#'+prefix+'ReviewListen').click();await page.waitForFunction(()=>$('audio').paused);
   }
   assert.deepEqual(await snap(),before);
   if(open)await panel.locator('summary').click();
  }
  async function previousResultFits(prefix){
   const prior=page.viewportSize();
   try{
    for(const size of [{width:320,height:760},{width:640,height:360}]){
     await page.setViewportSize(size);
     const r=await page.locator('#'+prefix+'PreviousResult').evaluate(el=>{
      const box=el.getBoundingClientRect();return {left:box.left,right:box.right,client:el.clientWidth,scroll:el.scrollWidth,height:box.height};
     });
     assert.ok(r.height>0&&r.left>=-1&&r.right<=size.width+1&&r.scroll<=r.client+1,prefix+' previous results clipped: '+JSON.stringify(r));
    }
   }finally{await page.setViewportSize(prior)}
  }
  async function recordedTones(prefix,notes,{graph=false,fromPlaying=false,compact=false}={}){
   const box=page.locator('#'+prefix+'RecordedTones'),status=page.locator('#'+prefix+'RecordedToneStatus');
   assert.equal(await box.isVisible(),true);
   const snap=()=>page.evaluate(p=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta),count:window.__syntheticCount,storage:JSON.stringify(Object.entries(localStorage)),zoom:detailSpan,start:detailStart,audio:$('audio').src,
    input:['quickNote','quickPairNote1','quickPairNote2','quickPeriodicNote','planNote','intervalNote1','intervalNote2'].map(k=>$(k).value),
    graph:{open:$(p+'ReviewGraph').open,position:$(p+'ReviewGraph').quickGraph?.position??null},clip:[$('clipStart').value,$('clipEnd').value]}),prefix);
   const before=await snap();assert.equal(before.graph.open,graph);
   if(compact){
    const prior=page.viewportSize();
    for(const size of [{width:320,height:640},{width:640,height:360}]){
     await page.setViewportSize(size);
     for(const id of [prefix+'RecordedTones',prefix+'RecordedTone1',...(notes.length===2?[prefix+'RecordedTone2']:[])]){
      const el=page.locator('#'+id),r=await el.boundingBox();assert.ok(r.x>=-1&&r.x+r.width<=size.width+1,id+' clipped '+JSON.stringify(r));
     }
    }
    await page.setViewportSize(prior);
   }
   if(fromPlaying){
    await page.locator('#'+prefix+'ReviewListen').click();await page.waitForFunction(()=>$('audio').paused===false);
   }
   for(let i=0;i<notes.length;i++){
    const [name,hz]=notes[i],button=page.locator('#'+prefix+'RecordedTone'+(i+1)),n=await page.evaluate(()=>window.__referenceToneHz.length);
    assert.match(await button.innerText(),new RegExp(name+' を聞く'));
    await button.click();
    await page.waitForFunction(()=>referenceToneBusy&&window.__referenceToneActive>0);
    assert.equal(await page.locator('#quickMode').isEnabled(),false);
    assert.equal(await page.locator('#'+prefix+'Start').isEnabled(),false);
    assert.equal(await button.isEnabled(),false);
    // A synthetic direct handler invocation during playback must also be
    // rejected, even though the physical button is already disabled.
    await page.evaluate(({p,i})=>$(p+'RecordedTone'+(i+1)).onclick(),{p:prefix,i});
    assert.equal(await page.locator('#audio').evaluate(a=>a.paused),true);
    if(notes.length===2)assert.equal(await page.locator('#'+prefix+'RecordedTone'+(2-i)).isEnabled(),false);
    if(graph){
     assert.equal(await page.locator('#'+prefix+'ReviewGraph').evaluate(e=>e.open),true);
     assert.equal(await page.locator('#'+prefix+'ReviewSeek').isEnabled(),false);
    }
    await page.waitForFunction(({p,name})=>!referenceToneBusy&&$(p+'RecordedToneStatus').textContent.includes(name+' を再生しました'),{p:prefix,name});
    assert.equal(await page.evaluate(()=>window.__referenceToneHz.length),n+1);
    assert.ok(Math.abs(await page.evaluate(()=>window.__referenceToneHz.at(-1))-hz)<.01);
    assert.equal(await page.evaluate(()=>window.__referenceToneActive),0);
    assert.equal(await page.evaluate(()=>window.__referenceToneMaxActive),1);
    assert.equal(await button.isEnabled(),true);
    assert.match(await status.innerText(),/録音時の見本音/);
    if(graph)assert.equal(await page.locator('#'+prefix+'ReviewSeek').isEnabled(),true);
   }
   assert.deepEqual(await snap(),before);
  }
  // Checking a result during review stops playback, with no extra capture.
  await page.locator('#quickListen').click();
  await page.waitForFunction(()=>!document.querySelector('#audio').paused);
  await page.locator('#quickCheck').click();
  assert.equal(await page.locator('#audio').evaluate(el=>el.paused),true);
  await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
  assert.match(await page.locator('#quickOutcome').innerText(),/十分に測れません.*失敗とは限りません/);
  assert.match(await page.locator('#quickOutcome').innerText(),/録音全体では.*測れた区間の結果を確認できます/);
  assert.equal(await page.locator('#targetStart').inputValue(),'0');
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  assert.match(await page.locator('#quickResult').innerText(),/録音時の目標音：A3/);
  assert.match(await page.locator('#quickResult').innerText(),/測れたのは約.*音が小さい、または無音/s);await reviewGraph('quick',true);
  assert.equal(await page.locator('#quickUseDetected').isVisible(),true);
  assert.equal(await page.locator('#quickListen').isVisible(),false);assert.equal(await page.locator('#quickReviewListen').isVisible(),true);
  await playbackToggle('quickReviewListen');await graphSeek('quick',{play:true,open:false});
  await page.locator('#quickNote').fill('D4');
  await recordedTones('quick',[['A3',220]],{graph:true,fromPlaying:true,compact:true});
  const failure=await page.evaluate(async()=>{
   const old=renderReferenceTone,r=$('quickReviewGraph').quickGraph,session=sessionId,blob=recordedBlob,analysis=offlineResult;
   try{renderReferenceTone=async()=>{throw Error('fixture output failure')};await $('quickRecordedTone1').onclick();}
   finally{renderReferenceTone=old;}
   return {busy:referenceToneBusy,open:$('quickReviewGraph').open,same:r===$('quickReviewGraph').quickGraph&&session===sessionId&&blob===recordedBlob&&analysis===offlineResult};
  });
  assert.deepEqual(failure,{busy:false,open:true,same:true});assert.match(await page.locator('#quickRecordedToneStatus').innerText(),/再生できませんでした/);
  assert.equal(await page.locator('#quickRecordedTone1').isEnabled(),true);assert.equal(await page.locator('#quickReviewSeek').isEnabled(),true);
  assert.equal(await page.locator('#quickNote').inputValue(),'D4');
  await page.locator('#quickNote').fill('A3');
  assert.match(await page.locator('#quickNextText').innerText(),/再録音は不要/);
  assert.equal(await page.locator('#quickRepeat').isVisible(),false);
  assert.equal(await page.locator('#quickHistory').isVisible(),false);assert.equal(await page.locator('#quickRecordAction').isVisible(),false);assert.match(await page.locator('#quickNextCard').innerText(),/ここで今回の練習を終えて大丈夫/);assert.match(await page.locator('#quickSaveUnavailable').innerText(),/記録できません/);
  // Explicit first action precedes measurement details on a narrow screen.
  assert.equal(await page.locator('#quickNextCard').evaluate(el=>el.getBoundingClientRect().bottom<document.querySelector('#quickFocus').getBoundingClientRect().top),true);
  await page.locator('#quickFocus').selectOption('target:near_time');
  assert.match(await page.locator('#quickResult').innerText(),/測れたのは約.*音が小さい、または無音/s);
  assert.equal(await page.locator('#quickRepeat').isVisible(),false);
  await page.locator('#quickFocus').selectOption('target:center');
  await page.locator('#quickUnitHelp > summary').click();
  assert.equal(await page.locator('#quickUnitHelp').evaluate(el=>el.open),true);
  await page.locator('#quickUseDetected').click();
  assert.equal(await page.locator('#quickUnitHelp').evaluate(el=>el.open),false);
  assert.equal(await page.locator('#quickReviewGraph').evaluate(el=>el.open),false);assert.equal(await page.locator('#quickReviewGraphStatus').textContent(),'');assert.equal(await page.locator('#quickReviewSeekListen').isEnabled(),false);assert.equal(await page.locator('#quickReviewSeekStatus').textContent(),'');
  assert.match(await page.locator('#quickScope').innerText(),/録音全体ではなく/);
  assert.match(await page.locator('#quickResult').innerText(),/見本の音/);
  assert.equal(await page.locator('#quickUseDetected').isVisible(),false);
  assert.equal(await page.locator('#quickRepeat').isVisible(),true);assert.match(await page.locator('#quickOutcome').innerText(),/1回の結果だけでは安定/);
  assert.match(await page.locator('#quickNextText').innerText(),/同じ音をもう一度/);
  await page.locator('#quickFocus').selectOption('target:near_time');
  assert.match(await page.locator('#quickResult').innerText(),/合計約 [0-9.]+ 秒.*連続して伸ばした時間ではありません.*履歴には保存されません/s);
  assert.match(await page.locator('#quickNextText').innerText(),/同じくらいの長さ.*長く伸ばす必要はありません/);
  assert.equal(await page.locator('#quickPreviousResult').isVisible(),false);
  assert.match(await page.locator('#quickScope').innerText(),/録音全体ではなく/);
  assert.equal(await page.locator('#quickRepeat').isVisible(),true);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  // Editing advanced measurement inputs invalidates the simple result
  // immediately, without changing the captured audio or recorded goal.
  const oldSingle=await page.evaluate(()=>{window.__quickOldBlob=recordedBlob;return {session:sessionId,count:window.__syntheticCount,goal:JSON.stringify(sessionMeta),frames:JSON.stringify(offlineResult.frames)}});
  await page.locator('#advancedWorkspace > summary').click();
  await page.locator('#targetStart').fill('0.25');
  assert.equal(await page.locator('#quickResultPanel').isVisible(),false);assert.equal(await page.locator('#quickReviewGraph').evaluate(el=>el.open),false);assert.equal(await page.locator('#quickRecordedTones').isVisible(),false);assert.equal(await page.locator('#quickRecordedTone1').isEnabled(),false);
  assert.equal(await page.locator('#quickHistorySave').isEnabled(),false);
  assert.match(await page.locator('#quickStatus').innerText(),/詳しい画面で測定条件を変更.*結果を見る/);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,count:window.__syntheticCount,goal:JSON.stringify(sessionMeta),frames:JSON.stringify(offlineResult.frames)})),oldSingle);
  assert.equal(await page.evaluate(()=>recordedBlob===window.__quickOldBlob),true);
  await page.locator('#targetAnalyze').click();assert.equal(await page.locator('#quickResultPanel').isVisible(),false);
  await page.locator('#advancedWorkspace > summary').click();
  await page.locator('#quickCheck').click();
  await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden);
  assert.equal(await page.locator('#quickUseDetected').isVisible(),true);
  await page.locator('#quickUseDetected').click();
  assert.match(await page.locator('#quickScope').innerText(),/録音全体ではなく/);
  assert.doesNotMatch(await page.locator('#quickStatus').innerText(),/詳しい画面で測定条件を変更/);
  assert.equal(await page.evaluate(()=>recordedBlob===window.__quickOldBlob&&sessionId),oldSingle.session);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),oldSingle.count);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.locator('#quickFocus').selectOption('target:width');
  assert.match(await page.locator('#quickResult').innerText(),/録音時の目標音：A3.*(揺れ|十分に測れません)/s);
  assert.match(await page.locator('#quickResult').innerText(),/測れた音の大部分|十分に測れません/);
  await page.locator('#quickHigher').click();
  assert.notEqual(await page.locator('#quickNote').inputValue(),'A3');
  assert.match(await page.locator('#quickResult').innerText(),/録音時の目標音：A3/);
  for(const id of ['quickPractice','quickStart','quickStop','quickCheck','quickNote','quickResultPanel','quickNextCard','quickNextText','quickRepeat','quickReviewListen','advancedWorkspace']){
   const r=await page.locator('#'+id).evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));
   assert.ok(r.left>=-1&&r.right<=361,id+' clipped: '+JSON.stringify(r));
  }
  assert.equal(await page.evaluate(()=>localStorage.length),0);assert.deepEqual(errors,[]);
  // Optional save reuses the existing schema and recorded goal, not the
  // edited target, and does not save audio or alter the advanced condition.
  assert.match(await page.locator('#quickNextCard').innerText(),/ここで今回の練習を終えて大丈夫/);
  assert.equal(await page.locator('#quickRecordAction').isVisible(),true);
  assert.equal(await page.locator('#quickResultHeading').innerText(),'今回の結果：1つの音を合わせる');
  const beforequickDirectSave=await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),stored:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount}));
  await page.locator('#quickRecordAction').click();
  assert.equal(await page.locator('#quickHistory').evaluate(el=>el.open),true);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),stored:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount})),beforequickDirectSave);
  assert.equal(await page.locator('#quickHistoryScope').isVisible(),true);
  assert.match(await page.locator('#quickHistoryScope').innerText(),/測れた区間だけ.*音程表示：あり/s);
  assert.match(await page.locator('#quickHistoryScope').innerText(),/かんたん画面の表示：あり/);
  assert.equal(await page.locator('#quickHistoryReuse').isVisible(),false);
  assert.equal(await page.locator('#quickHistorySave').isEnabled(),false);
  await page.locator('#quickHistoryCondition').fill('あ・3秒・検出区間');
  const beforeSaveMic=await page.evaluate(()=>window.__syntheticCount);
  const advancedCondition=await page.locator('#historyCondition').inputValue();
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  for(const id of ['quickHistory','quickHistoryCondition','quickHistorySave']){
   const r=await page.locator('#'+id).evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));
   assert.ok(r.left>=-1&&r.right<=361,id+' clipped: '+JSON.stringify(r));}
  await page.locator('#quickHistorySave').click();
  assert.match(await page.locator('#quickHistoryStatus').innerText(),/保存しました/);
  assert.match(await page.locator('#quickHistoryStatus').innerText(),/保存した記録を見る/);
  assert.equal(await page.locator('#quickHistoryOpen').isVisible(),true);
  const savedSingleLink=await page.locator('#quickHistoryOpen').boundingBox();assert.ok(savedSingleLink.y>=0&&savedSingleLink.y+savedSingleLink.height<=761);
  assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),false);

  assert.equal(await page.locator('#quickHistorySave').isEnabled(),false);
  assert.equal(await page.locator('#historyCondition').inputValue(),advancedCondition);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),beforeSaveMic);
  const savedSingle=await page.evaluate(()=>JSON.parse(localStorage.getItem('vocal-analyzer-practice-history-v1')).entries);
  assert.equal(savedSingle.length,1);assert.equal(savedSingle[0].condition_key,'あ・3秒・検出区間');
  assert.equal(savedSingle[0].measurement.task.target_hz,220);assert.equal(savedSingle[0].plan_matched,true);
  assert.equal(savedSingle[0].measurement.task.start_s>0,true);
  assert.deepEqual(Object.keys(savedSingle[0]).sort(),['condition_key','estimator','id','measurement','plan_matched','saved_at','session_id'].sort());
  assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),false);
  const savedSingleRaw=await page.evaluate(()=>localStorage.getItem('vocal-analyzer-practice-history-v1'));
  assert.equal(await page.locator('#quickRecordAction').innerText(),'保存した記録を見る');await page.locator('#quickRecordAction').click();
  assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),true);
  assert.equal(await page.locator('#quickHistoryKind').inputValue(),'single');
  assert.match(await page.locator('#quickHistoryGroup option:checked').innerText(),/あ・3秒・検出区間.*A3/);
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/最近1件（全1件）/);
  assert.match(await page.locator('#quickHistoryViewEntries').innerText(),/目標音.*調べた時間/s);
  assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),false);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),beforeSaveMic);
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-practice-history-v1')),savedSingleRaw);
  for(const id of ['quickHistoryView','quickHistoryKind','quickHistoryGroup','quickHistoryViewEntries','quickHistoryRepeat','quickHistoryViewClose']){
   const r=await page.locator('#'+id).evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));
   assert.ok(r.left>=-1&&r.right<=361,id+' clipped: '+JSON.stringify(r));}
  // Four practice types use the same read-only history. Seed only known
  // synthetic aggregate fixtures through the existing validated builders.
  for(const kind of ['periodic','glide']){
   await page.locator('#quickHistoryKind').selectOption(kind);
   assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/まだこの種類の記録はありません/);
   assert.equal(await page.locator('#quickHistoryDetails').isVisible(),true);
   assert.equal(await page.locator('#quickHistoryRepeatWrap').isVisible(),false);
  }
  await page.evaluate(()=>{
   const cfg={algorithm:'centered-yin-v7-rapid-gap-evidence',sampleRate:12000,hopSamples:120,sensitivity:.005,duration:3};
   const target={rate_hz:{min:4,max:6},extent_cent:{min:90,max:150}};
   const basis={count:8,support_fraction:.8,cycles:Array.from({length:8},(_,i)=>({start_s:.2+i*.2,end_s:.4+i*.2,mid_s:.3+i*.2,rate_hz:5,extent_cent:120,recovered_frame_count:0})),rate_hz:{median:5},extent_cent:{median:120}};
   const d={measurement:'local-extrema-cycle-v1',event_index:0,window:{start_s:.2,end_s:2.2,guide_rate_hz:5,guide_extent_cent:120},crest_to_crest:basis,trough_to_trough:basis};
   d.practiceTarget=measurePeriodicPractice(d,target,null,{events:[]});
   writePeriodicHistory(localStorage,[newPeriodicHistoryEntry({...cfg,periodicCycleDetail:d,octaveAlternatives:{events:[]}},'browser-fixture-periodic','試験の揺れ')]);
   const w={start_s:.2,end_s:2.2},session='browser-fixture-glide';
   const g=canonicalGlideHistoryEntry({id:glideHistoryId(session,w),session_id:session,saved_at:new Date().toISOString(),condition_key:'試験の移動',estimator:historyEstimator(cfg),
    measurement:'glide-practice-range-v1',basis:'observed_boundary_medians',selection_kind:'selected_window',
    target:{change_cent:{min:100,max:200},duration_ms:{min:100,max:300},edge_hold_s:.1,edge_tolerance_cent:25},
    target_origin:'retrospective_or_changed',notes:null,window:w,status:'measured',observation_status:'measured',change_cent:150,duration_ms:200,
    change_comparison:{value:150,guard_min:140,guard_max:160,status:'within_observed_range'},
    time_comparison:{value:200,guard_min:190,guard_max:210,status:'within_observed_range'},note_width_conflict:false});
   writeGlideHistory(localStorage,[g]);
  });
  const historyBefore=await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort()));
  // Separate target and observation stores: losing read access to one
  // never masks the other or makes a missing selected group look like a
  // different group. Synthetic documents only; restore exactly the fixture.
  async function independentHistoryStores(kind,observationKey,historyBefore){
   const targetKey='vocal-analyzer-'+kind+'-practice-history-v1',targetRaw=new Map(JSON.parse(historyBefore)).get(targetKey);
   assert.ok(targetRaw);
   const group=page.locator('#quickHistoryGroup'),status=page.locator('#quickHistoryViewStatus'),rows=page.locator('#quickHistoryViewEntries');
   const observationGroup=await group.inputValue(),obsRaw=await page.evaluate(k=>localStorage.getItem(k),observationKey);
   const snapshot=()=>page.evaluate(()=>({count:window.__syntheticCount,session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta),storage:JSON.stringify(Object.entries(localStorage).sort())}));
   const before=await snapshot();
   assert.ok(observationGroup.startsWith('observation:')&&obsRaw);
   // A malformed target document does not hide the valid observation.
   await page.evaluate(k=>{localStorage.setItem(k,'bad target document');refreshQuickHistoryView()},targetKey);
   assert.equal(await group.inputValue(),observationGroup);
   assert.match(await status.innerText(),/目標との比較記録を読み込めませんでした/);
   assert.match(await rows.innerText(),kind==='periodic'?/揺れの速さ/:/高さの変化/);
   assert.equal(await page.locator('#quickHistoryRepeatWrap').isVisible(),true);
   assert.equal(await page.evaluate(k=>localStorage.getItem(k),targetKey),'bad target document');
   assert.equal(await page.evaluate(k=>localStorage.getItem(k),observationKey),obsRaw);
   // The current observation fails; the normal target remains available
   // but is not silently selected or used as a replacement.
   await page.evaluate(({targetKey,targetRaw,observationKey})=>{
    localStorage.setItem(targetKey,targetRaw);localStorage.setItem(observationKey,'bad observation document');refreshQuickHistoryView()
   },{targetKey,targetRaw,observationKey});
   assert.equal(await group.inputValue(),'');
   assert.match(await status.innerText(),/観察記録を読み込めませんでした.*選んだ記録が見つからないか/s);
   assert.equal(await rows.locator('p').count(),0);
   assert.equal(await page.locator('#quickHistoryRepeatWrap').isVisible(),false);
   await page.evaluate(()=>refreshQuickHistoryView());assert.equal(await group.inputValue(),'');
   const targetGroup=await group.locator('option').evaluateAll(opts=>opts.find(o=>o.value)?.value);
   assert.ok(targetGroup&&!targetGroup.startsWith('observation:'));
   await group.selectOption(targetGroup);assert.match(await rows.innerText(),kind==='periodic'?/揺れの速さ：約 5.0/:/1.50 半音上がった/);
   assert.match(await status.innerText(),/観察記録を読み込めませんでした/);
   assert.equal(await page.evaluate(k=>localStorage.getItem(k),observationKey),'bad observation document');
   assert.equal(await page.evaluate(k=>localStorage.getItem(k),targetKey),targetRaw);
   // Recover the observation and delete just the viewed target group.
   await page.evaluate(({targetKey,observationKey,obsRaw})=>{
    localStorage.setItem(observationKey,obsRaw);localStorage.removeItem(targetKey);refreshQuickHistoryView()
   },{targetKey,observationKey,obsRaw});
   assert.equal(await group.inputValue(),'');assert.match(await status.innerText(),/選んだ記録が見つからないか/);
   assert.equal(await page.locator('#quickHistoryRepeatWrap').isVisible(),false);
   assert.doesNotMatch(await page.locator('#quickObservationStatus').textContent(),/読み込めません/);
   await group.selectOption(observationGroup);
   assert.doesNotMatch(await status.innerText(),/読み込めません/);
   assert.equal(await page.locator('#quickHistoryRepeatWrap').isVisible(),true);
   assert.deepEqual(await snapshot(),before);
  }

  for(const [kind,pattern,panel] of [['periodic',/揺れの速さ：約 5.0.*幅：約 1.20/s,'periodicHistoryPanel'],['glide',/1.50 半音上がった.*0.20 秒/s,'glideHistoryPanel']]){
   await page.locator('#quickHistoryKind').selectOption(kind);
   await page.locator('#quickHistoryKind').dispatchEvent('change');
   assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/最近1件（全1件）/);
   assert.match(await page.locator('#quickHistoryViewEntries').innerText(),pattern);
   assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),false);
   assert.equal(await page.locator('#quickHistoryRepeatWrap').isVisible(),false);
   const box=await page.locator('#quickHistoryDetails').boundingBox();
   assert.ok(box.x>=-1&&box.x+box.width<=361);
   await page.locator('#quickHistoryDetails').click();
   assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),true);
   assert.equal(await page.locator('#'+panel).evaluate(el=>el.open),true);
   await page.evaluate(()=>{document.getElementById('advancedWorkspace').open=false});
  }
  assert.equal(await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort())),historyBefore);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),beforeSaveMic);
  await page.locator('#quickHistoryKind').selectOption('single');
  assert.equal(await page.locator('#quickHistoryDetails').isVisible(),false);
  await page.locator('#quickHistoryBackup').click();
  assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),true);
  assert.equal(await page.locator('#historyOverviewPanel').evaluate(el=>el.open),true);
  assert.equal(await page.locator('#backupExportAll').isVisible(),true);
  const navBefore=await page.evaluate(()=>({kind:$('quickHistoryKind').value,group:$('quickHistoryGroup').value,day:$('quickHistoryDay').value,view:quickHistoryViewSelection,storage:JSON.stringify(Object.entries(localStorage).sort())}));
  await page.setViewportSize({width:320,height:760});
  for(const id of ['backupReturnQuickTop','backupReturnQuick']){
   const box=await page.locator('#'+id).boundingBox();assert.ok(box.x>=-1&&box.x+box.width<=321);
   await page.locator('#'+id).click();
   assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),true);
   await page.waitForFunction(()=>{const summary=$('quickHistoryView').querySelector('summary'),b=summary.getBoundingClientRect();return document.activeElement===summary&&b.top>=-1&&b.top<innerHeight});
   assert.deepEqual(await page.evaluate(()=>({kind:$('quickHistoryKind').value,group:$('quickHistoryGroup').value,day:$('quickHistoryDay').value,view:quickHistoryViewSelection,storage:JSON.stringify(Object.entries(localStorage).sort())})),navBefore);
   assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),true);
   assert.equal(await page.locator('#historyOverviewPanel').evaluate(el=>el.open),true);
  }
  await page.setViewportSize({width:360,height:760});
  assert.equal(await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort())),historyBefore);
  await page.evaluate(()=>{$('historyOverviewPanel').open=false});
  await page.locator('#advancedWorkspace > summary').click();
  await page.locator('#quickHistoryViewClose').click();
  assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),false);
  await page.evaluate(()=>{localStorage.clear();refreshHistory()}); // isolate following privacy probes
  await page.evaluate(()=>window.__syntheticContext?.close());
  // A denied single-note start consumes its pending explicit repeat, too.
  // The old recording and analysis remain available, with no new storage.
  await page.locator('#quickRepeat').click();
  const deniedSingle=await page.evaluate(async()=>{
   const old=navigator.mediaDevices.getUserMedia,session=sessionId,blob=recordedBlob,analysis=offlineResult,storage=JSON.stringify(Object.entries(localStorage));
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{throw Error('fixture denial')}});
   try{await $('quickStart').onclick()}finally{Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:old})}
   return {same:sessionId===session&&recordedBlob===blob&&offlineResult===analysis,pending:quickRepeatPending,running,storage:storage===JSON.stringify(Object.entries(localStorage))};
  });
  assert.deepEqual(deniedSingle,{same:true,pending:null,running:false,storage:true});
  // A real MediaStream was granted but recorder construction/start fails.
  // Use two injected browser API failures and one partial-start failure,
  // then verify the old playable source, full analysis and exports survive.
  for(const failure of ['construct','start','partial']){
   await page.locator('#quickRepeat').click();
   const result=await page.evaluate(async failure=>{
    const Native=window.MediaRecorder,AC=window.AudioContext,gum=navigator.mediaDevices.getUserMedia,session=sessionId,blob=recordedBlob,analysis=offlineResult,meta=sessionMeta,oldPoints=points,
     oldAudio=$('audio').src,oldDetail=$('detailAudio').src,oldSave=$('save').href,oldStorage=JSON.stringify(Object.entries(localStorage)),oldContext=ctx,oldStream=stream;
    let failedStream=null,failedContext=null,failedRecorder=null;
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async(...a)=>{failedStream=await gum(...a);return failedStream}});
    window.AudioContext=class extends AC{constructor(...a){super(...a);failedContext=this}};
    window.MediaRecorder=class extends Native{
     constructor(...a){if(failure==='construct')throw Error('fixture recorder constructor');super(...a);failedRecorder=this}
     start(...a){if(failure==='partial')super.start(...a);throw Error('fixture recorder start')}
    };
    try{await $('quickStart').onclick()}finally{window.MediaRecorder=Native;window.AudioContext=AC;Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:gum});await window.__syntheticContext?.close()}
    return {same:sessionId===session&&recordedBlob===blob&&offlineResult===analysis&&sessionMeta===meta&&points===oldPoints&&ctx===oldContext&&stream===oldStream,
     source:$('audio').src===oldAudio&&$('detailAudio').src===oldDetail&&$('save').href===oldSave,storage:oldStorage===JSON.stringify(Object.entries(localStorage)),
     released:failedStream?.getTracks().every(t=>t.readyState==='ended')&&failedContext?.state==='closed'&&(!failedRecorder||failedRecorder.state==='inactive'),
     pending:quickRepeatPending,running,ready:!$('quickStart').disabled,warning:$('quickStatus').textContent.includes('残っているのは前の録音')};
   },failure);
   assert.deepEqual(result,{same:true,source:true,storage:true,released:true,pending:null,running:false,ready:true,warning:true});
  }
  // The saved name remains an explicit convenience only for a new result
  // with the same measured scope, goal, estimator and feedback display.
  await page.locator('#quickRepeat').click();
  assert.ok(await page.evaluate(()=>!!quickRepeatPending));
  await page.locator('#quickStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
  await page.waitForTimeout(2850);
  await page.locator('#quickStop').click();
  await page.waitForFunction(()=>!document.querySelector('#quickCheck').disabled);
  await page.locator('#quickCheck').click();
  await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
  assert.equal(await page.locator('#quickUseDetected').isVisible(),true);
  await page.locator('#quickUseDetected').click();
  await page.locator('#quickHistory > summary').click();
  assert.equal(await page.locator('#quickHistoryCondition').inputValue(),'');
  assert.equal(await page.locator('#quickHistoryReuse').isVisible(),true);
  assert.equal(await page.locator('#quickHistorySave').isEnabled(),false);
  await page.locator('#quickHistoryReuse').click();
  assert.equal(await page.locator('#quickHistoryCondition').inputValue(),'あ・3秒・検出区間');
  assert.equal(await page.locator('#quickHistorySave').isEnabled(),true);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.evaluate(()=>window.__syntheticContext?.close());
  // A changed recording-time display setting must not be treated as a
  // comparable repetition even when the analysis/goal/scope stay the same.
  await page.locator('#quickRepeat').click();
  await page.locator('#advancedWorkspace > summary').click();
  await page.locator('#guideFeedback').selectOption('hidden');
  await page.locator('#advancedWorkspace > summary').click();
  assert.equal(await page.locator('#quickLivePitch').isEnabled(),false);
  await page.locator('#quickStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
  assert.equal(await page.locator('#quickLivePitchPanel').isVisible(),false);
  assert.equal(await page.locator('#quickMicLevel').isVisible(),true);
  await page.waitForFunction(()=>document.querySelector('#quickMicLevel').value>0);
  await page.waitForTimeout(2850);
  await page.locator('#quickStop').click();
  await page.waitForFunction(()=>!document.querySelector('#quickCheck').disabled);
  // Restoring display before review must not rewrite the captured condition.
  await page.locator('#advancedWorkspace > summary').click();
  await page.locator('#guideFeedback').selectOption('visible');
  await page.locator('#advancedWorkspace > summary').click();
  await page.locator('#quickCheck').click();
  await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
  assert.equal(await page.locator('#quickUseDetected').isVisible(),true);
  await page.locator('#quickUseDetected').click();
  await page.locator('#quickFocus').selectOption('target:center');
  assert.match(await page.locator('#quickPreviousResult').innerText(),/音程表示の設定が異なる.*直接比べない/);
  await previousResultFits('quick');
  await page.locator('#quickHistory > summary').click();
  assert.match(await page.locator('#quickHistoryScope').innerText(),/音程表示：なし/);
  assert.match(await page.locator('#quickHistoryScope').innerText(),/かんたん画面の表示：なし/);
  assert.equal(await page.locator('#quickHistoryReuse').isVisible(),false);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.evaluate(()=>window.__syntheticContext?.close());
  // A quieter independent single-note recording; retry uses this same blob,
  // does not record again, and restores the prior selected sensitivity.
  await page.evaluate(()=>window.__quickFixture='quiet');
  await page.locator('#quickFocus').selectOption('target:center');
  const beforeRepeat=await page.evaluate(()=>window.__syntheticCount);
  await page.locator('#quickRepeat').click();
  assert.equal(await page.locator('#quickNote').inputValue(),'A3');
  assert.match(await page.locator('#quickStatus').innerText(),/同じ音・同じ/);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),beforeRepeat);
  await page.locator('#quickLivePitch').uncheck();
  await page.locator('#quickStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
  assert.equal(await page.locator('#quickLivePitchPanel').isVisible(),false);
  assert.equal(await page.locator('#quickMicLevel').isVisible(),true);
  // Quiet input can still trigger the mic hint while the normal pitch gate holds.
  await Promise.all([page.waitForTimeout(1900),page.waitForFunction(()=>document.querySelector('#quickMicText').textContent.includes('音に反応しています'))]);
  await page.locator('#quickStop').click();assert.equal(await page.locator('#quickMic').isVisible(),false);
  await page.waitForFunction(()=>!document.querySelector('#quickCheck').disabled);
  await page.locator('#quickCheck').click();
  await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
  assert.equal(await page.locator('#quickRetryHigh').isVisible(),true);
  assert.match(await page.locator('#quickNextText').innerText(),/「録音を聞く」.*小さい音も調べる.*再録音は不要/s);
  assert.equal(await page.locator('#quickUseDetected').isVisible(),false);assert.equal(await page.locator('#quickRepeat').isVisible(),false);
  const recoveryBounds=await page.locator('#quickRetryHigh').evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));assert.ok(recoveryBounds.left>=-1&&recoveryBounds.right<=361);
  assert.match(await page.locator('#quickPreviousResult').innerText(),/今回は十分に測れず/);
  const micBefore=await page.evaluate(()=>window.__syntheticCount),senseBefore=await page.locator('#sens').inputValue();
  await page.locator('#quickRetryHigh').click();
  await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
  assert.equal(await page.locator('#quickRetryHigh').isVisible(),false);
  assert.match(await page.locator('#quickSensitivityNote').innerText(),/参考値/);
  assert.equal(await page.locator('#quickHistoryCondition').inputValue(),'');
  assert.equal(await page.locator('#quickHistoryReuse').isVisible(),false);
  // High sensitivity may become supported, but it is not comparable to the
  // previous standard-sensitivity and selected-span reference.
  assert.match(await page.locator('#quickPreviousResult').innerText(),/前回の参考値/);
  assert.match(await page.locator('#quickPreviousResult').innerText(),/直接比べない|十分に測れず/);
  assert.equal(await page.locator('#sens').inputValue(),senseBefore);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),micBefore);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.evaluate(()=>window.__syntheticContext?.close());

  await page.locator('#quickLivePitch').check();
  // Same three steps, now with a separate opt-in two-note exercise.
  assert.equal(await page.locator('#quickMode').isEnabled(),true);
  await page.locator('#quickMode').selectOption('interval');
  assert.equal(await page.locator('#quickStart').isVisible(),false);assert.equal(await page.locator('#quickPairStart').isVisible(),true);
  assert.equal(await page.locator('#planEnabled').isChecked(),false);
  assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),false);
  await page.locator('#quickPairNote2').fill('E4');
  const refMic=await page.evaluate(()=>window.__syntheticCount);
  await page.locator('#quickPairTone1').click();
  await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('1音目の見本を再生しました'));
  await page.locator('#quickPairTone2').click();
  await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('2音目の見本を再生しました'));
  assert.equal(await page.evaluate(()=>window.__syntheticCount),refMic);
  await page.evaluate(()=>window.__quickFixture='pair');
  await page.locator('#quickPairStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('録音中'));
  assert.equal(await page.locator('#quickMode').isEnabled(),false);
  assert.equal(await page.locator('#quickPairMic').isVisible(),true);assert.equal(await page.locator('#quickMic').isVisible(),false);
  await Promise.all([page.waitForTimeout(3730),page.waitForFunction(()=>document.querySelector('#quickPairMicText').textContent.includes('音に反応しています'))]);
  await liveGraphHasPitch('quickPair');
  await page.locator('#quickPairStop').click();assert.equal(await page.locator('#quickPairMic').isVisible(),false);await liveStopped('quickPair');
  await page.waitForFunction(()=>!document.querySelector('#quickPairCheck').disabled);
  offeredRelease=nextRelease;await page.evaluate(()=>checkReleaseVersion(true));
  assert.equal(await page.locator('#releaseUpdateButton').isEnabled(),true);
  // Keep the new version notice present across a real two-note analysis.
  // The user need not change focus or switch exercises to update afterward.
  await page.locator('#quickPairCheck').click();
  await page.waitForFunction(()=>!document.querySelector('#quickPairResultPanel').hidden,{},{timeout:20000});
  assert.equal(await page.locator('#releaseUpdateButton').isEnabled(),true);
  assert.match(await page.locator('#releaseUpdateText').innerText(),/今すぐ更新しなくても練習/);
  offeredRelease=currentRelease;await page.evaluate(()=>checkReleaseVersion(true));
  assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),false);
  assert.match(await page.locator('#quickPairResult').innerText(),/録音時の目標音：A3 → E4.*1音目：.*2音目：/s);
  assert.match(await page.locator('#quickPairScope').innerText(),/実際に2つの音/);
  assert.match(await page.locator('#quickPairNextText').innerText(),/同じ2音/);assert.equal(await page.locator('#quickPairListen').isVisible(),false);assert.equal(await page.locator('#quickPairReviewListen').isVisible(),true);
  await playbackToggle('quickPairReviewListen');await reviewGraph('quickPair',true,2);await graphSeek('quickPair',{open:false});
  await page.locator('#quickPairNote1').fill('B3');await page.locator('#quickPairNote2').fill('F4');
  await recordedTones('quickPair',[['A3',220],['E4',329.6275569]],{graph:true,compact:true});
  await page.locator('#quickPairNote1').fill('A3');await page.locator('#quickPairNote2').fill('E4');
  assert.equal(await page.locator('#quickPairNextCard').evaluate(el=>el.getBoundingClientRect().bottom<document.querySelector('#quickPairResult').getBoundingClientRect().top),true);
  assert.equal(await page.locator('#quickPairPreviousResult').isVisible(),false);
  await page.locator('#quickPairRepeat').click();
  assert.ok(await page.evaluate(()=>quickPairRepeatPending?.session===sessionId&&quickPairRepeatPending.snapshot===quickPairState.snapshot&&!('analysis' in quickPairRepeatPending)&&!('blob' in quickPairRepeatPending)));
  const oldPair=await page.evaluate(()=>{window.__quickOldBlob=recordedBlob;return {session:sessionId,count:window.__syntheticCount,goal:JSON.stringify(sessionMeta),frames:JSON.stringify(offlineResult.frames)}});
  await page.locator('#advancedWorkspace > summary').click();
  if(!await page.locator('#intervalPracticePanel').evaluate(el=>el.open))await page.locator('#intervalPracticePanel > summary').click();
  await page.locator('#intervalStart1').fill('0.25');
  assert.equal(await page.locator('#quickPairResultPanel').isVisible(),false);assert.equal(await page.locator('#quickPairReviewGraph').evaluate(el=>el.open),false);assert.equal(await page.evaluate(()=>quickPairRepeatPending),null);assert.equal(await page.locator('#quickPairPreviousResult').isVisible(),false);
  assert.equal(await page.locator('#quickPairHistorySave').isEnabled(),false);
  assert.match(await page.locator('#quickPairStatus').innerText(),/詳しい画面で測定条件を変更.*結果を見る/);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,count:window.__syntheticCount,goal:JSON.stringify(sessionMeta),frames:JSON.stringify(offlineResult.frames)})),oldPair);
  assert.equal(await page.evaluate(()=>recordedBlob===window.__quickOldBlob),true);
  await page.locator('#intervalAnalyze').click();assert.equal(await page.locator('#quickPairResultPanel').isVisible(),false);
  await page.locator('#advancedWorkspace > summary').click();
  await page.locator('#quickPairCheck').click();
  await page.waitForFunction(()=>!document.querySelector('#quickPairResultPanel').hidden);
  assert.match(await page.locator('#quickPairResult').innerText(),/録音時の目標音：A3 → E4.*1音目：.*2音目：/s);
  assert.equal(await page.evaluate(()=>recordedBlob===window.__quickOldBlob&&sessionId),oldPair.session);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),oldPair.count);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.locator('#quickPairHigher').click();
  assert.notEqual(await page.locator('#quickPairNote1').inputValue(),'A3');
  assert.match(await page.locator('#quickPairResult').innerText(),/A3 → E4/);
  const pairMic=await page.evaluate(()=>window.__syntheticCount);
  await page.locator('#quickPairRepeat').click();
  assert.equal(await page.locator('#quickPairNote1').inputValue(),'A3');assert.equal(await page.locator('#quickPairNote2').inputValue(),'E4');
  assert.equal(await page.evaluate(()=>window.__syntheticCount),pairMic);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  assert.ok(await page.evaluate(()=>!!quickPairRepeatPending));assert.equal(await page.locator('#quickPairPreviousResult').isVisible(),false);
  // Any next-note edit invalidates the explicit immediate repeat link.
  await page.locator('#quickPairNote1').fill('B3');assert.equal(await page.evaluate(()=>quickPairRepeatPending),null);
  await page.locator('#quickPairNote1').fill('A3');await page.locator('#quickPairRepeat').click();
  // Denied microphone start does not consume an old recording as a new
  // trial, and the repeat must be chosen again after the failure.
  const denial=await page.evaluate(async()=>{
   const old=navigator.mediaDevices.getUserMedia,session=sessionId,blob=recordedBlob;
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{throw Error('fixture denial')}});
   try{await $('quickPairStart').onclick()}finally{Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:old})}
   return {same:sessionId===session&&recordedBlob===blob,pending:quickPairRepeatPending,previous:quickPairPrevious,running};
  });
  assert.deepEqual(denial,{same:true,pending:null,previous:null,running:false});assert.equal(await page.locator('#quickPairPreviousResult').isVisible(),false);
  await page.locator('#quickPairRepeat').click();assert.ok(await page.evaluate(()=>!!quickPairRepeatPending));
  assert.match(await page.locator('#quickPairNextCard').innerText(),/ここで今回の練習を終えて大丈夫/);
  assert.equal(await page.locator('#quickPairRecordAction').isVisible(),true);
  assert.equal(await page.locator('#quickPairResultHeading').innerText(),'今回の結果：2つの音の間隔');
  const beforequickPairDirectSave=await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),stored:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount}));
  await page.locator('#quickPairRecordAction').click();
  assert.equal(await page.locator('#quickPairHistory').evaluate(el=>el.open),true);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),stored:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount})),beforequickPairDirectSave);
  assert.match(await page.locator('#quickPairHistoryScope').innerText(),/測れた2音の区間だけ/);
  assert.match(await page.locator('#quickPairHistoryScope').innerText(),/かんたん画面の表示：あり.*グラフを見る条件が違う場合は別の条件名/);
  assert.equal(await page.locator('#quickPairHistoryReuse').isVisible(),false);
  assert.equal(await page.locator('#quickPairHistorySave').isEnabled(),false);
  await page.locator('#quickPairHistoryCondition').fill('あ・各1秒');
  const advancedPairCondition=await page.locator('#intervalHistoryCondition').inputValue();
  await page.locator('#quickPairHistorySave').click();
  assert.match(await page.locator('#quickPairHistoryStatus').innerText(),/保存しました/);
  assert.match(await page.locator('#quickPairHistoryStatus').innerText(),/保存した記録を見る/);
  assert.equal(await page.locator('#quickPairHistoryOpen').isVisible(),true);
  const savedLink=await page.locator('#quickPairHistoryOpen').boundingBox();assert.ok(savedLink.y>=0&&savedLink.y+savedLink.height<=761);
  assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),false);

  assert.equal(await page.locator('#quickPairHistorySave').isEnabled(),false);
  assert.equal(await page.locator('#intervalHistoryCondition').inputValue(),advancedPairCondition);
  const savedPair=await page.evaluate(()=>readIntervalHistory(localStorage));
  assert.equal(savedPair.length,1);assert.equal(savedPair[0].condition_key,'あ・各1秒');assert.equal(savedPair[0].target_origin,'prospective_matched');
  assert.equal(await page.evaluate(()=>window.__syntheticCount),pairMic);
  const savedPairRaw=await page.evaluate(()=>localStorage.getItem('vocal-analyzer-interval-practice-history-v1'));
  assert.equal(await page.locator('#quickPairRecordAction').innerText(),'保存した記録を見る');await page.locator('#quickPairRecordAction').click();
  assert.equal(await page.locator('#quickHistoryKind').inputValue(),'interval');
  assert.match(await page.locator('#quickHistoryGroup option:checked').innerText(),/あ・各1秒.*A3 → E4/);
  assert.match(await page.locator('#quickHistoryViewEntries').innerText(),/1音目.*2音目.*調べた時間/s);
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-interval-practice-history-v1')),savedPairRaw);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),pairMic);
  assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),false);
  await page.locator('#quickHistoryViewClose').click();
  await page.evaluate(()=>{localStorage.clear();refreshIntervalHistory()});
  for(const id of ['quickPairPane','quickPairNote1','quickPairNote2','quickPairTone1','quickPairTone2','quickPairLower','quickPairHigher','quickPairStart','quickPairStop','quickPairCheck','quickPairResultPanel']){
   const r=await page.locator('#'+id).evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));
   assert.ok(r.left>=-1&&r.right<=361,id+' clipped: '+JSON.stringify(r));
  }
  await page.evaluate(()=>window.__syntheticContext?.close());
  for(const [fixture,n,dir] of [['pairBothOffset','1音目','高い'],['pairSecondHigh','2音目','低い']]){
   if(fixture==='pairSecondHigh')await page.locator('#quickLivePitch').uncheck();
   await page.evaluate(v=>window.__quickFixture=v,fixture);
   await page.locator('#quickPairStart').click();
   await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('録音中'));
   await page.waitForTimeout(3730);
   await page.locator('#quickPairStop').click();await page.waitForFunction(()=>!document.querySelector('#quickPairCheck').disabled);
   await page.locator('#quickPairCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickPairResultPanel').hidden,{},{timeout:20000});
   const msg=await page.locator('#quickPairNextText').innerText();
   const prev=await page.locator('#quickPairPreviousResult').innerText();
   assert.match(prev,/前回の参考値（前の録音）.*1音目：.*2音目：/s);assert.match(prev,/直接比べない|上達は判断できません/);
   assert.ok(await page.evaluate(()=>quickPairPrevious?.session===sessionId&&quickPairPrevious.reference.session!==sessionId&&quickPairRepeatPending===null));
   if(fixture==='pairSecondHigh'){assert.match(prev,/音程表示の設定が異なる.*直接比べない/);await page.locator('#quickLivePitch').check();}
   if(fixture==='pairSecondHigh')await previousResultFits('quickPair');
   assert.ok(msg.includes(n+'の見本')&&msg.includes('今回より'+dir+'音'),msg);
   assert.match(await page.locator('#quickPairOutcome').innerText(),/1回の結果だけでは上達/);
   const count=await page.evaluate(()=>window.__syntheticCount);
   await page.locator('#quickPairRepeat').click();
   assert.ok((await page.locator('#quickPairStatus').innerText()).includes(n+'は無理なく前回より'+dir+'音'));
   assert.equal(await page.locator('#quickPairNote1').inputValue(),'A3');assert.equal(await page.locator('#quickPairNote2').inputValue(),'E4');
   assert.equal(await page.evaluate(()=>window.__syntheticCount),count);assert.equal(await page.evaluate(()=>localStorage.length),0);
   await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  }
  console.log('PASS supported pair pitch direction and explicit previous result: distinct trial, display mismatch, invalidated input and denied start, no prior audio or storage');
  // A single uninterrupted pitch cannot become two expected notes. After
  // a held result, the same recording remains listenable, and no simple
  // history is created. The user may try the original goal again.
  await page.evaluate(()=>window.__quickFixture='single');
  await page.locator('#quickPairStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('録音中'));
  await page.waitForTimeout(2850);await page.locator('#quickPairStop').click();
  await page.waitForFunction(()=>!document.querySelector('#quickPairCheck').disabled);
  await page.locator('#quickPairCheck').click();
  await page.waitForFunction(()=>!document.querySelector('#quickPairResultPanel').hidden);
  assert.match(await page.locator('#quickPairResult').innerText(),/時間で分けて確認できません/);
  assert.match(await page.locator('#quickPairPreviousResult').innerText(),/前回との比較は保留/);assert.doesNotMatch(await page.locator('#quickPairPreviousResult').innerText(),/半音|前回の参考値/);
  assert.equal(await page.locator('#quickPairHistory').isVisible(),false);
  assert.match(await page.locator('#quickPairNextText').innerText(),/録音を聞く/);
  await playbackToggle('quickPairReviewListen');
  const heldCount=await page.evaluate(()=>window.__syntheticCount);
  await page.locator('#quickPairRepeat').click();
  assert.equal(await page.locator('#quickPairNote1').inputValue(),'A3');assert.equal(await page.locator('#quickPairNote2').inputValue(),'E4');
  assert.equal(await page.evaluate(()=>window.__syntheticCount),heldCount);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.evaluate(()=>window.__syntheticContext?.close());
  console.log('PASS advanced edits invalidate simple single/pair results, explicit same-recording recovery, and held pair cannot be saved as supported');
  // The user-facing large-target hold has two detected ranges. Its
  // existing history schema can record the trial with a visible caution;
  // not a supported/clean observation or a recording export.
  await page.evaluate(()=>window.__quickFixture='pairFar');
  await page.locator('#quickPairStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('録音中'));
  await page.waitForTimeout(3730);await page.locator('#quickPairStop').click();
  await page.waitForFunction(()=>!document.querySelector('#quickPairCheck').disabled);
  await page.locator('#quickPairCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickPairResultPanel').hidden,{},{timeout:20000});
  assert.match(await page.locator('#quickPairOutcome').innerText(),/2つの音の範囲は見つかりました.*比較は保留/);
  assert.match(await page.locator('#quickPairOutcome').innerText(),/結果を記録する.*比較を保留した記録を残せます/);
  assert.match(await page.locator('#quickPairResult').innerText(),/測定の誤りかは判断できません/);
  assert.doesNotMatch(await page.locator('#quickPairResult').innerText(),/2音の関係：|半音/);
  assert.equal(await page.locator('#quickPairPreviousResult').isVisible(),false);
  assert.match(await page.locator('#quickPairScope').innerText(),/実際に2つの音/);
  assert.match(await page.locator('#quickPairNextText').innerText(),/「両方低くする」「両方高くする」/);
  assert.doesNotMatch(await page.locator('#quickPairNextText').innerText(),/今回より(高い|低い)/);
  await playbackToggle('quickPairReviewListen');
  const farCount=await page.evaluate(()=>window.__syntheticCount);
  const farBefore=await page.evaluate(()=>{window.__farBlob=recordedBlob;return {session:sessionId,meta:JSON.stringify(sessionMeta),frames:JSON.stringify(offlineResult.frames)}});
  assert.equal(await page.locator('#quickPairHistory').isVisible(),true);
  await page.locator('#quickPairHistory > summary').click();
  assert.match(await page.locator('#quickPairHistoryScope').innerText(),/比較を保留した試行.*数値を表示せず.*注意のない試行の比較には含めません/s);
  assert.equal(await page.locator('#quickPairHistoryReuse').isVisible(),false);
  assert.equal(await page.locator('#quickPairHistorySave').isEnabled(),false);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.locator('#quickPairHistoryCondition').fill('あ・各1秒');
  await page.locator('#quickPairHistorySave').click();
  assert.match(await page.locator('#quickPairHistoryStatus').innerText(),/保存しました/);
  assert.equal(await page.locator('#quickPairHistorySave').isEnabled(),false);
  const farSummary=await page.evaluate(()=>{
   const rows=readIntervalHistory(localStorage),summary=intervalRepeatSummary(rows);
   return {count:rows.length,cautions:summary.caution_count,clean:summary.no_caution_paired.count,first:rows[0].first.error_cent,second:rows[0].second.error_cent,origin:rows[0].target_origin};
  });
  assert.equal(farSummary.count,1);assert.equal(farSummary.cautions,1);assert.equal(farSummary.clean,0);
  assert.ok(Math.abs(farSummary.first-1200)<20&&Math.abs(farSummary.second-1200)<20);
  assert.equal(farSummary.origin,'prospective_matched');
  offeredRelease=nextRelease;await page.evaluate(()=>checkReleaseVersion(true));
  assert.equal(await page.locator('#releaseUpdateButton').isVisible(),true);
  const beforeCancel=await page.evaluate(()=>JSON.stringify(localStorage));
  const dialog=page.waitForEvent('dialog'),clickUpdate=page.locator('#releaseUpdateButton').click();
  const updateDialog=await dialog;assert.match(updateDialog.message(),/今の録音.*消えます.*保存した練習記録は残ります/);
  await updateDialog.dismiss();await clickUpdate;
  assert.equal(await page.url(),'http://127.0.0.1:'+port+'/');
  assert.equal(await page.evaluate(()=>recordedBlob===window.__farBlob),true);
  assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),beforeCancel);
  offeredRelease=currentRelease;await page.evaluate(()=>checkReleaseVersion(true));assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),false);

  await page.locator('#quickPairHistoryOpen').click();
  assert.match(await page.locator('#quickHistoryViewEntries').innerText(),/大きく違う.*比較・数値表示は保留/);
  assert.doesNotMatch(await page.locator('#quickHistoryViewEntries').innerText(),/半音/);
  await page.locator('#quickHistoryViewClose').click();
  await page.locator('#quickPairRepeat').click();
  assert.match(await page.locator('#quickPairStatus').innerText(),/「両方低くする」「両方高くする」/);
  assert.equal(await page.locator('#quickPairNote1').inputValue(),'A3');assert.equal(await page.locator('#quickPairNote2').inputValue(),'E4');
  assert.equal(await page.evaluate(()=>window.__syntheticCount),farCount);
  assert.equal(await page.evaluate(()=>recordedBlob===window.__farBlob),true);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,meta:JSON.stringify(sessionMeta),frames:JSON.stringify(offlineResult.frames)})),farBefore);
  await page.evaluate(()=>{localStorage.clear();refreshIntervalHistory()});
  await page.evaluate(()=>window.__syntheticContext?.close());
  console.log('PASS two-range far-target hold can be explicitly saved as a caution, not clean data, same recording and goals, no numeric simple history');

  await page.locator('#quickMode').selectOption('single');
  assert.equal(await page.locator('#intervalPlanEnabled').isChecked(),false);
  assert.equal(await page.locator('#quickPairStart').isVisible(),false);
  assert.equal(await page.locator('#quickResultPanel').isVisible(),false);
  assert.equal(await page.evaluate(()=>localStorage.length),0);assert.deepEqual(errors,[]);
  // Each new pair fixture already closed its synthetic context above.
  console.log('PASS simplified two-note recording, all two ranges, recorded goal, repeat without mic, clear own goal, mobile width and privacy');
  // Third optional quick practice; rate and width are measured separately
  // and only one candidate at a time may be used. No universal ideal.
  await page.locator('#quickMode').selectOption('periodic');
  assert.equal(await page.locator('#quickStart').isVisible(),false);assert.equal(await page.locator('#quickPairStart').isVisible(),false);
  assert.equal(await page.locator('#quickPeriodicStart').isVisible(),true);
  const periodicRefMic=await page.evaluate(()=>window.__syntheticCount);
  await page.locator('#quickPeriodicTone').click();await page.waitForFunction(()=>document.querySelector('#quickPeriodicStatus').textContent.includes('見本の音を再生しました'));
  assert.equal(await page.evaluate(()=>window.__syntheticCount),periodicRefMic);
  async function quickPeriodicRecord(fixture){
   await page.evaluate(v=>window.__quickFixture=v,fixture);await page.locator('#quickPeriodicStart').click();
   await page.waitForFunction(()=>document.querySelector('#quickPeriodicStatus').textContent.includes('録音中'));
   assert.equal(await page.locator('#quickMode').isEnabled(),false);
   assert.equal(await page.locator('#quickPeriodicMic').isVisible(),true);
   await Promise.all([page.waitForTimeout(fixture==='periodicMultiple'?4550:3700),page.waitForFunction(()=>document.querySelector('#quickPeriodicMicText').textContent.includes('音に反応しています'))]);
   await liveGraphHasPitch('quickPeriodic');
   await page.locator('#quickPeriodicStop').click();assert.equal(await page.locator('#quickPeriodicMic').isVisible(),false);await liveStopped('quickPeriodic');
   await page.waitForFunction(()=>!document.querySelector('#quickPeriodicCheck').disabled);await page.locator('#quickPeriodicCheck').click();
   await page.waitForFunction(()=>!document.querySelector('#quickPeriodicResultPanel').hidden,{},{timeout:20000});
   assert.equal(await page.locator('#quickMode').isEnabled(),true);
  }
  await quickPeriodicRecord('periodicSlow');await reviewGraph('quickPeriodic');await graphSeek('quickPeriodic');
  assert.match(await page.locator('#quickPeriodicResult').innerText(),/録音時の見本音：A3.*1秒あたり約/s);
  assert.match(await page.locator('#quickPeriodicScope').innerText(),/録音全体の判定ではありません/);
  assert.match(await page.locator('#quickPeriodicNextText').innerText(),/揺れの速さ/);assert.equal(await page.locator('#quickPeriodicListen').isVisible(),false);
  await playbackToggle('quickPeriodicReviewListen');
  assert.equal(await page.locator('#quickPeriodicNextCard').evaluate(el=>el.getBoundingClientRect().bottom<document.querySelector('#quickPeriodicFocus').getBoundingClientRect().top),true);
  await page.locator('#quickPeriodicFocus').selectOption('width');assert.match(await page.locator('#quickPeriodicResult').innerText(),/半音分/);
  await page.locator('#quickPeriodicHigher').click();assert.notEqual(await page.locator('#quickPeriodicNote').inputValue(),'A3');
  assert.match(await page.locator('#quickPeriodicResult').innerText(),/録音時の見本音：A3/);
  await recordedTones('quickPeriodic',[['A3',220]],{compact:true});
  const periodicMic=await page.evaluate(()=>window.__syntheticCount);
  await page.locator('#quickPeriodicRepeat').click();assert.equal(await page.locator('#quickPeriodicNote').inputValue(),'A3');
  assert.equal(await page.evaluate(()=>window.__syntheticCount),periodicMic);
  assert.equal(await page.locator('#quickPeriodicPreviousResult').isVisible(),false);
  assert.ok(await page.evaluate(()=>quickObservationRepeatPending?.kind==='periodic'&&quickObservationRepeatPending.snapshot===quickPeriodicState.snapshot&&!('analysis' in quickObservationRepeatPending)&&!('blob' in quickObservationRepeatPending)));
  const observationKey='vocal-analyzer-quick-periodic-observation-v1';
  assert.equal(await page.locator('#quickPeriodicHistory').isVisible(),true);
  assert.match(await page.locator('#quickPeriodicNextCard').innerText(),/ここで今回の練習を終えて大丈夫/);
  assert.equal(await page.locator('#quickPeriodicRecordAction').isVisible(),true);
  assert.equal(await page.locator('#quickPeriodicResultHeading').innerText(),'今回の結果：音の揺れ（ビブラートなど）');
  const beforequickPeriodicDirectSave=await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),stored:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount}));
  await page.locator('#quickPeriodicRecordAction').click();
  assert.equal(await page.locator('#quickPeriodicHistory').evaluate(el=>el.open),true);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),stored:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount})),beforequickPeriodicDirectSave);
  await page.locator('#quickPeriodicHistoryCondition').fill('あ・3秒');
  await page.locator('#quickPeriodicHistorySave').click();
  assert.equal(await page.locator('#quickPeriodicHistorySave').isEnabled(),false);
  assert.equal(await page.locator('#quickPeriodicHistoryOpen').isVisible(),true);
  const firstObservation=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),observationKey);
  assert.equal(firstObservation.entries.length,1);assert.equal(firstObservation.entries[0].note,'A3');
  assert.ok(firstObservation.entries[0].crest.width_cent>0);
  assert.equal(await page.evaluate(()=>localStorage.length),1);
  assert.equal(await page.locator('#quickPeriodicRecordAction').innerText(),'保存した記録を見る');await page.locator('#quickPeriodicRecordAction').click();
  assert.equal(await page.locator('#quickHistoryKind').inputValue(),'periodic');
  assert.match(await page.locator('#quickHistoryGroup option:checked').innerText(),/観察記録（目標との比較なし）/);
  assert.match(await page.locator('#quickHistoryViewEntries').innerText(),/揺れの速さ.*揺れの幅.*選んだ揺れのみ/s);
  await independentHistoryStores('periodic',observationKey,historyBefore);
  assert.equal(await page.locator('#quickHistoryDetails').isVisible(),false);
  await page.locator('#quickPeriodicNote').fill('C4');
  const periodicRepeatBefore=await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta),count:window.__syntheticCount,display:$('quickLivePitch').checked}));
  assert.match(await page.locator('#quickHistoryRepeat').innerText(),/見本音/);
  await page.locator('#quickHistoryRepeat').click();
  assert.equal(await page.locator('#quickPeriodicNote').inputValue(),'A3');
  assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),false);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta),count:window.__syntheticCount,display:$('quickLivePitch').checked})),periodicRepeatBefore);
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),observationKey),firstObservation);
  await page.locator('#quickPeriodicDetails').click();assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),true);
  assert.equal(await page.locator('#periodicContextPanel').evaluate(el=>el.open),true);assert.equal(await page.locator('#periodicPlanEnabled').isChecked(),false);
  await page.locator('#advancedWorkspace > summary').click();
  await page.evaluate(()=>window.__syntheticContext?.close());
  // Choosing a saved history goal is not a repeat; explicitly link the current
  // supported result before the new fast (width-held) recording.
  assert.equal(await page.evaluate(()=>quickObservationRepeatPending),null);
  await page.locator('#quickPeriodicRepeat').click();assert.ok(await page.evaluate(()=>quickObservationRepeatPending?.kind==='periodic'));
  await quickPeriodicRecord('periodicFast');
  assert.match(await page.locator('#quickPeriodicResult').innerText(),/幅の表示を保留/);
  assert.match(await page.locator('#quickPeriodicPreviousResult').innerText(),/今回は揺れの幅を十分に測れません/);
  assert.doesNotMatch(await page.locator('#quickPeriodicPreviousResult').innerText(),/半音分|前回の参考値/);
  assert.equal(await page.locator('#quickPeriodicShowRate').isVisible(),true);assert.match(await page.locator('#quickPeriodicNextText').innerText(),/再録音は不要/);
  const fastCount=await page.evaluate(()=>window.__syntheticCount);await page.locator('#quickPeriodicShowRate').click();
  assert.equal(await page.locator('#quickPeriodicFocus').inputValue(),'rate');assert.match(await page.locator('#quickPeriodicResult').innerText(),/1秒あたり約/);assert.equal(await page.evaluate(()=>window.__syntheticCount),fastCount);
  assert.match(await page.locator('#quickPeriodicPreviousResult').innerText(),/前回の参考値.*1秒あたり約/s);
  await previousResultFits('quickPeriodic');
  assert.match(await page.locator('#quickPeriodicPreviousResult').innerText(),/直接比べない|良否や上達は判断しません/);
  assert.ok(await page.evaluate(()=>quickObservationPrevious?.session===sessionId&&quickObservationPrevious.reference.session!==sessionId&&quickObservationRepeatPending===null));
  assert.equal(await page.locator('#quickPeriodicRangeWrap').isVisible(),false);
  await page.locator('#quickPeriodicHistory > summary').click();
  await page.locator('#quickPeriodicHistoryCondition').fill('あ・3秒');
  await page.locator('#quickPeriodicHistorySave').click();
  const fastObservation=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),observationKey);
  assert.equal(fastObservation.entries.length,2);
  assert.equal(fastObservation.entries[1].crest.width_cent,null);assert.equal(fastObservation.entries[1].trough.width_cent,null);
  assert.ok(fastObservation.entries[1].crest.rate_hz>=6);
  await page.locator('#quickPeriodicHistoryOpen').click();
  assert.match(await page.locator('#quickHistoryViewEntries').innerText(),/揺れの幅は表示を保留/);
  await page.locator('#quickHistoryViewClose').click();
  // Isolate the existing multiple-candidate privacy checks from these two deliberate writes.
  await page.evaluate(k=>localStorage.removeItem(k),observationKey);
  console.log('PASS periodic observation save and view, slow width and fast width held, original history untouched');
  await page.evaluate(()=>window.__syntheticContext?.close());
  await page.locator('#quickPeriodicRepeat').click();assert.ok(await page.evaluate(()=>quickObservationRepeatPending?.kind==='periodic'));
  await quickPeriodicRecord('periodicMultiple');await reviewGraph('quickPeriodic',true,0);
  assert.match(await page.locator('#quickPeriodicPreviousResult').innerText(),/前回との比較は保留.*複数/);
  assert.doesNotMatch(await page.locator('#quickPeriodicPreviousResult').innerText(),/1秒あたり約/);
  assert.equal(await page.locator('#quickPeriodicHistory').isVisible(),false);
  assert.equal(await page.locator('#quickPeriodicRangeWrap').isVisible(),true);
  assert.equal(await page.locator('#quickPeriodicRange').inputValue(),'');
  assert.equal(await page.locator('#quickPeriodicRange option').count(),3);
  assert.equal(await page.locator('#quickPeriodicFocus').isVisible(),false);
  assert.equal(await page.locator('#quickPeriodicRepeat').isVisible(),false);
  assert.match(await page.locator('#quickPeriodicNextText').innerText(),/1区間ずつ.*再録音は不要/);
  assert.doesNotMatch(await page.locator('#quickPeriodicResult').innerText(),/1秒あたり約/);
  const multiBefore=await page.evaluate(()=>{
   window.__multiBlob=recordedBlob;window.__multiFrames=offlineResult.frames;
   return {count:window.__syntheticCount,session:sessionId,frames:JSON.stringify(offlineResult.frames),meta:JSON.stringify(sessionMeta),history:JSON.stringify(localStorage)};
  });
  const candidateStarts=page.locator('#quickPeriodicReviewStarts'),candidatePosition=await page.evaluate(()=>quickReviewStartChoices('quickPeriodic',quickPeriodicState)[1].position);
  const currentAudioTime=await page.locator('#audio').evaluate(a=>a.currentTime);
  await candidateStarts.selectOption('1');
  assert.equal(Number(await page.locator('#quickPeriodicReviewSeek').inputValue()),candidatePosition);
  assert.equal(await page.locator('#quickPeriodicRange').inputValue(),'');
  assert.equal(await page.evaluate(()=>!!offlineResult.periodicCycleDetail),false);
  assert.equal(await page.locator('#audio').evaluate(a=>a.currentTime),currentAudioTime);
  assert.equal(await page.locator('#audio').evaluate(a=>a.paused),true);
  assert.equal(await page.locator('#quickPeriodicHistory').isVisible(),false);
  await page.locator('#quickPeriodicRange').selectOption('0');
  assert.equal(await page.locator('#quickPeriodicReviewStarts').isEnabled(),false);
  assert.equal(await page.locator('#quickPeriodicPreviousResult').isVisible(),false);
  assert.equal(await page.evaluate(()=>quickObservationPrevious),null);
  assert.equal(await page.locator('#quickPeriodicReviewGraph').evaluate(el=>el.open),false);assert.equal(await page.locator('#quickPeriodicReviewGraphStatus').textContent(),'');
  const firstScope=await page.locator('#quickPeriodicScope').innerText();await reviewGraph('quickPeriodic',false,1);
  const firstBand=await page.evaluate(()=>quickReviewGraphBands('quickPeriodic',$('quickPeriodicReviewGraph').quickGraph.result));
  assert.equal(await page.locator('#quickPeriodicHistory').isVisible(),true);
  assert.match(await page.locator('#quickPeriodicResult').innerText(),/1秒あたり約 4\.[3-7] 回/);
  assert.equal(await page.locator('#quickPeriodicFocus').isVisible(),true);
  await page.locator('#quickPeriodicFocus').selectOption('width');
  assert.match(await page.locator('#quickPeriodicResult').innerText(),/半音分/);
  await page.locator('#quickPeriodicRange').selectOption('1');
  assert.notEqual(await page.locator('#quickPeriodicScope').innerText(),firstScope);await reviewGraph('quickPeriodic',false,1);
  assert.notDeepEqual(await page.evaluate(()=>quickReviewGraphBands('quickPeriodic',$('quickPeriodicReviewGraph').quickGraph.result)),firstBand);
  assert.match(await page.locator('#quickPeriodicResult').innerText(),/幅の表示を保留/);
  await page.locator('#quickPeriodicShowRate').click();
  assert.match(await page.locator('#quickPeriodicResult').innerText(),/1秒あたり約 7\.[3-7] 回/);
  assert.equal(await page.locator('#cycleCandidate').inputValue(),'1');
  await page.locator('#quickPeriodicRange').selectOption('');
  assert.equal(await page.locator('#quickPeriodicScope').isVisible(),false);await reviewGraph('quickPeriodic',false,0);
  assert.equal(await page.locator('#quickPeriodicHistory').isVisible(),false);
  assert.equal(await page.locator('#quickPeriodicFocus').isVisible(),false);
  assert.equal(await page.locator('#cycleCandidate').inputValue(),'');
  assert.equal(await page.evaluate(()=>!!offlineResult.periodicCycleDetail),false);
  await page.locator('#quickPeriodicRange').selectOption('0');
  assert.equal(await page.locator('#quickPeriodicScope').innerText(),firstScope);
  const multiAfter=await page.evaluate(()=>({count:window.__syntheticCount,session:sessionId,frames:JSON.stringify(offlineResult.frames),meta:JSON.stringify(sessionMeta),history:JSON.stringify(localStorage)}));
  assert.deepEqual(multiAfter,multiBefore);
  assert.equal(await page.evaluate(()=>recordedBlob===window.__multiBlob&&offlineResult.frames===window.__multiFrames),true);
  const rangeBox=await page.locator('#quickPeriodicRange').boundingBox();assert.ok(rangeBox.x>=-1&&rangeBox.x+rangeBox.width<=361);
  await page.locator('#quickPeriodicDetails').click();
  await page.locator('#cycleCandidate').selectOption('1');
  assert.equal(await page.locator('#quickPeriodicResultPanel').isVisible(),false);
  await page.locator('#advancedWorkspace > summary').click();
  console.log('PASS explicit periodic candidate choice: both rates, fast width held, clear choice, no automatic selection or recording/history/goal mutation, external change invalidation');
  for(const id of ['quickPeriodicPane','quickPeriodicNote','quickPeriodicTone','quickPeriodicStart','quickPeriodicStop','quickPeriodicCheck','quickPeriodicResultPanel','quickPeriodicDetails']){
   const r=await page.locator('#'+id).evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));
   assert.ok(r.left>=-1&&r.right<=361,id+' clipped: '+JSON.stringify(r));
  }
  await page.locator('#quickMode').selectOption('single');assert.equal(await page.locator('#planEnabled').isChecked(),false);
  assert.equal(await page.locator('#quickCheck').isEnabled(),false);assert.equal(await page.locator('#quickPeriodicStart').isVisible(),false);
  assert.equal(await page.evaluate(()=>localStorage.length),0);assert.deepEqual(errors,[]);
  await page.evaluate(()=>window.__syntheticContext?.close());
  console.log('PASS simplified periodic recording, speed and width isolation, fast width held, context link, captured note, mobile width and privacy');
  await page.locator('#quickMode').selectOption('glide');
  assert.equal(await page.locator('#quickPairStart').isVisible(),true);assert.match(await page.locator('#quickPairInstruction').innerText(),/息を切らずに/);
  await page.locator('#quickPairNote1').fill('A3');await page.locator('#quickPairNote2').fill('C4');
  await page.evaluate(()=>window.__quickFixture='glide');await page.locator('#quickPairStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('録音中'));
  assert.equal(await page.locator('#quickMode').isEnabled(),false);
  assert.equal(await page.locator('#quickPairMic').isVisible(),true);
  await Promise.all([page.waitForTimeout(3500),page.waitForFunction(()=>document.querySelector('#quickPairMicText').textContent.includes('音に反応しています'))]);
  await liveGraphHasPitch('quickPair');
  await page.locator('#quickPairStop').click();assert.equal(await page.locator('#quickPairMic').isVisible(),false);
  await page.waitForFunction(()=>!document.querySelector('#quickPairCheck').disabled);
  offeredRelease=nextRelease;await page.evaluate(()=>checkReleaseVersion(true));
  assert.equal(await page.locator('#releaseUpdateButton').isEnabled(),true);
  await page.locator('#quickPairCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickPairResultPanel').hidden,{},{timeout:20000});
  assert.equal(await page.locator('#releaseUpdateButton').isEnabled(),true);
  offeredRelease=currentRelease;await page.evaluate(()=>checkReleaseVersion(true));
  assert.equal(await page.locator('#releaseUpdatePanel').isVisible(),false);
  console.log('PASS explicit update button recovers after interval and glide analysis without changing exercise');
  assert.match(await page.locator('#quickPairResult').innerText(),/録音時の見本音：A3 → C4.*半音上がりました.*中央80%/s);await reviewGraph('quickPair',false,1,2);await graphSeek('quickPair',{play:true});
  await page.locator('#quickPairNote1').fill('G3');await page.locator('#quickPairNote2').fill('B3');
  await recordedTones('quickPair',[['A3',220],['C4',261.6255653]]);
  await page.locator('#quickPairNote1').fill('A3');await page.locator('#quickPairNote2').fill('C4');
  console.log('PASS all four result reference tones use the recorded notes, stop concurrent playback, retain graph selection and recording, mobile widths');
  assert.match(await page.locator('#quickPairScope').innerText(),/前後の測れなかった部分/);assert.match(await page.locator('#quickPairNextText').innerText(),/録音を聞く.*意図して高さ/s);
  await playbackToggle('quickPairReviewListen');
  assert.equal(await page.locator('#intervalPlanEnabled').isChecked(),false);assert.equal(await page.locator('#glideRangePlanEnabled').isChecked(),false);
  await page.locator('#quickPairHigher').click();assert.match(await page.locator('#quickPairResult').innerText(),/A3 → C4/);
  const glideRecordCount=await page.evaluate(()=>window.__syntheticCount);await page.locator('#quickPairRepeat').click();
  assert.ok(await page.evaluate(()=>quickObservationRepeatPending?.kind==='glide'&&quickObservationRepeatPending.snapshot===quickPairState.snapshot&&!('analysis' in quickObservationRepeatPending)));
  assert.equal(await page.locator('#quickPairPreviousResult').isVisible(),false);
  assert.equal(await page.locator('#quickPairNote1').inputValue(),'A3');assert.equal(await page.locator('#quickPairNote2').inputValue(),'C4');
  assert.equal(await page.evaluate(()=>window.__syntheticCount),glideRecordCount);
  for(const id of ['quickPairPane','quickPairInstruction','quickPairResultPanel']){
   const r=await page.locator('#'+id).evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));assert.ok(r.left>=-1&&r.right<=361,id+' clipped: '+JSON.stringify(r));}
  await page.locator('#quickMode').selectOption('interval');assert.equal(await page.locator('#quickPairCheck').isEnabled(),false);assert.equal(await page.locator('#quickPairResultPanel').isVisible(),false);assert.equal(await page.evaluate(()=>quickObservationRepeatPending),null);
  await page.locator('#quickMode').selectOption('glide');assert.equal(await page.locator('#quickPairResultPanel').isVisible(),true);
  const glideObsKey='vocal-analyzer-quick-glide-observation-v1';
  assert.equal(await page.locator('#quickGlideHistory').isVisible(),true);assert.equal(await page.locator('#quickGlideSaveUnavailable').isVisible(),false);assert.equal(await page.locator('#quickPairHistory').isVisible(),false);
  assert.equal(await page.locator('#quickGlideManualHelp').isVisible(),false);assert.equal(await page.locator('#glideQuickReviewGuide').isVisible(),false);
  assert.match(await page.locator('#quickPairNextCard').innerText(),/ここで今回の練習を終えて大丈夫/);
  assert.equal(await page.locator('#quickGlideRecordAction').isVisible(),true);
  assert.equal(await page.locator('#quickPairResultHeading').innerText(),'今回の結果：音をなめらかに移す');
  const beforequickGlideDirectSave=await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),stored:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount}));
  await page.locator('#quickGlideRecordAction').click();
  assert.equal(await page.locator('#quickGlideHistory').evaluate(el=>el.open),true);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),stored:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount})),beforequickGlideDirectSave);await page.locator('#quickGlideHistoryCondition').fill('あ・3秒');
  const beforeGlideObs=await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta)}));
  await page.locator('#quickGlideHistorySave').click();
  assert.equal(await page.locator('#quickGlideHistoryOpen').isVisible(),true);assert.equal(await page.locator('#quickGlideHistorySave').isEnabled(),false);
  const glideObs=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),glideObsKey);
  assert.equal(glideObs.entries.length,1);assert.deepEqual(glideObs.entries[0].notes,{first:'A3',second:'C4'});
  assert.ok(glideObs.entries[0].change_cent>280&&glideObs.entries[0].change_cent<320);assert.ok(glideObs.entries[0].duration_ms>0);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta)})),beforeGlideObs);
  assert.equal(await page.evaluate(()=>localStorage.length),1);
  assert.equal(await page.locator('#quickGlideRecordAction').innerText(),'保存した記録を見る');await page.locator('#quickGlideRecordAction').click();
  assert.equal(await page.locator('#quickHistoryKind').inputValue(),'glide');assert.match(await page.locator('#quickHistoryGroup option:checked').innerText(),/観察記録.*A3 → C4/);
  assert.match(await page.locator('#quickHistoryViewEntries').innerText(),/高さの変化.*中央80%.*目標に合ったかは判定しません/s);
  await independentHistoryStores('glide',glideObsKey,historyBefore);
  assert.equal(await page.locator('#quickHistoryDetails').isVisible(),false);
  await page.locator('#quickHistoryKind').selectOption('periodic');assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/まだこの種類の記録はありません/);
  await page.locator('#quickHistoryKind').selectOption('glide');assert.match(await page.locator('#quickHistoryViewEntries').innerText(),/A3 → C4/);
  await page.locator('#quickPairNote1').fill('G3');await page.locator('#quickPairNote2').fill('B3');
  assert.match(await page.locator('#quickHistoryRepeat').innerText(),/見本音/);
  await page.locator('#quickHistoryRepeat').click();
  assert.equal(await page.locator('#quickPairNote1').inputValue(),'A3');assert.equal(await page.locator('#quickPairNote2').inputValue(),'C4');
  assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),false);
  assert.deepEqual(await page.evaluate(()=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta)})),beforeGlideObs);
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),glideObsKey),glideObs);
  await page.evaluate(k=>localStorage.removeItem(k),glideObsKey);
  console.log('PASS simple glide observation save, exact prospective reference notes, separated history and kind switching, no recording or analysis change');
  assert.equal(await page.evaluate(()=>localStorage.length),0);assert.deepEqual(errors,[]);
  await page.evaluate(()=>window.__syntheticContext?.close());
  console.log('PASS simplified continuous glide, shared controls and isolated recording intent, no fake goal or history, mobile layout');
  console.log('PASS local recording play/stop/ended for all four simple tasks and no mic access during playback');
  // A missing section in the middle must never become a measured glide.
  // The exact fully supported beginning/end may still be shown separately.
  // Restoring a saved goal did not link the previous trial; repeat explicitly.
  assert.equal(await page.evaluate(()=>quickObservationRepeatPending),null);
  await page.locator('#quickPairRepeat').click();assert.ok(await page.evaluate(()=>quickObservationRepeatPending?.kind==='glide'));
  await page.evaluate(()=>window.__quickFixture='glideGap');
  await page.locator('#quickPairStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('録音中'));
  await page.waitForTimeout(3500);await page.locator('#quickPairStop').click();
  await page.waitForFunction(()=>!document.querySelector('#quickPairCheck').disabled);
  await page.locator('#quickPairCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickPairResultPanel').hidden,{},{timeout:20000});
  assert.match(await page.locator('#quickPairOutcome').innerText(),/時間は保留.*端の高さ/);
  assert.match(await page.locator('#quickPairPreviousResult').innerText(),/前回との比較は保留/);
  assert.doesNotMatch(await page.locator('#quickPairPreviousResult').innerText(),/半音|中央80%/);
  const heldGlide=await page.locator('#quickPairResult').innerText();
  assert.match(heldGlide,/途中で音の高さを追えない.*はじめの0.3秒.*おわりの0.3秒.*前後の測れなかった部分.*途中の移動/s);await reviewGraph('quickPair',false,0,2);
  await page.locator('#quickPairReviewGraph > summary').click();
  const edgeStarts=page.locator('#quickPairReviewStarts'),edgeChoice=await page.evaluate(()=>quickReviewStartChoices('quickPair',quickPairState)[1]);
  assert.match(await edgeStarts.locator('option').nth(2).innerText(),/端の参考範囲/);
  await edgeStarts.selectOption('1');assert.equal(+await page.locator('#quickPairReviewSeek').inputValue(),edgeChoice.position);
  assert.equal(await page.locator('#audio').evaluate(a=>a.paused),true);assert.equal(await page.locator('#quickGlideHistory').isVisible(),false);
  await page.locator('#quickPairReviewGraph > summary').click();

  assert.doesNotMatch(heldGlide,/高さの変化：約|移動の時間：約|測定保留/);
  assert.equal(await page.locator('#quickPairScope').isVisible(),false);
  assert.equal(await page.locator('#quickPairHistory').isVisible(),false);
  assert.equal(await page.locator('#quickGlideHistory').isVisible(),false);assert.match(await page.locator('#quickGlideSaveUnavailable').innerText(),/移動の大きさ・時間を十分に測れなかった/);assert.equal(await page.locator('#quickPairSaveUnavailable').isVisible(),false);
  assert.match(await page.locator('#quickPairNextText').innerText(),/録音を聞く.*何度も録り直す必要はありません/s);
  assert.doesNotMatch(await page.locator('#quickPairNextText').innerText(),/今回より[高低]い音/);
  assert.equal(await page.locator('#intervalPlanEnabled').isChecked(),false);assert.equal(await page.locator('#glideRangePlanEnabled').isChecked(),false);
  // A held glide may lead into the existing manual details, without
  // a new recording, auto-selected interval or change to the held result.
  const manualState=()=>({session:sessionId,analysis:JSON.stringify(offlineResult),meta:JSON.stringify(sessionMeta),storage:JSON.stringify(Object.entries(localStorage)),mic:window.__syntheticCount,fields:['glideCandidate','glideStart','glideEnd','glideFromNote','glideToNote','glideRangeWidthMin','glideRangeTimeMax'].map(id=>$(id).value)});
  const manualBefore=await page.evaluate(manualState);await page.setViewportSize({width:320,height:760});
  await page.locator('#quickGlideManualOpen').click();
  assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),true);
  assert.equal(await page.locator('#glidePanel').evaluate(el=>el.open),true);
  assert.equal(await page.locator('#glideQuickReviewGuide').isVisible(),true);
  assert.match(await page.locator('#glideQuickReviewGuide').innerText(),/かんたん練習の結果や記録には反映しません/);
  assert.deepEqual(await page.evaluate(manualState),manualBefore);
  for(const id of ['glideQuickReviewGuide','glideQuickReviewReturn','quickGlideManualOpen']){
   const b=await page.locator('#'+id).boundingBox();assert.ok(b.x>=-1&&b.x+b.width<=321,id);
  }
  await page.locator('#glideQuickReviewReturn').click();
  assert.equal(await page.locator('#quickGlideManualOpen').evaluate(el=>el===document.activeElement),true);
  assert.deepEqual(await page.evaluate(manualState),manualBefore);
  assert.equal(await page.locator('#quickPairResult').innerText(),heldGlide);
  // An explicit detailed measurement is separate; the original held quick
  // result and save restriction do not change even if a subset measures.
  await page.locator('#quickGlideManualOpen').click();
  await page.locator('#glideCandidate').selectOption('manual');await page.locator('#glideStart').fill('0.3');await page.locator('#glideEnd').fill('2.8');
  await page.locator('#glideAnalyze').click();assert.ok(await page.evaluate(()=>offlineResult.glideObservation));
  await page.locator('#glideQuickReviewReturn').click();
  assert.equal(await page.locator('#quickPairResult').innerText(),heldGlide);assert.equal(await page.locator('#quickGlideHistory').isVisible(),false);
  assert.equal(await page.evaluate(()=>localStorage.length),0);assert.equal(await page.evaluate(()=>window.__syntheticCount),manualBefore.mic);
  await page.locator('#quickMode').selectOption('interval');
  assert.equal(await page.locator('#quickGlideManualHelp').isVisible(),false);assert.equal(await page.locator('#glideQuickReviewGuide').isVisible(),false);
  await page.locator('#quickMode').selectOption('glide');
  await page.setViewportSize({width:360,height:760});
  await page.evaluate(()=>{$('advancedWorkspace').open=false});
  await playbackToggle('quickPairReviewListen');assert.equal(await page.evaluate(()=>localStorage.length),0);assert.deepEqual(errors,[]);
  await page.evaluate(()=>window.__syntheticContext?.close());
  console.log('PASS quick gap: separated endpoint references without path measurement, explicit scope, original playback, privacy');
  // Prospective note cues are independent of glide quality: when both
  // ends are clearly off, first note wins; when first is close, second.
  // A periodic path stays held even though the stable edges are observed.
  for(const [fixture,which,dir,held] of [
   ['glideBothOffset','1音目','高い',false],['glideSecondHigh','2音目','低い',false],['glideHeldPeriodic','1音目','高い',true]
  ]){
   if(await page.locator('#quickPairNote1').inputValue()!=='A3')await page.locator('#quickPairNote1').fill('A3');
   if(await page.locator('#quickPairNote2').inputValue()!=='C4')await page.locator('#quickPairNote2').fill('C4');
   await page.evaluate(v=>window.__quickFixture=v,fixture);
   await page.locator('#quickPairStart').click();
   await page.waitForFunction(()=>document.querySelector('#quickPairStatus').textContent.includes('録音中'));
   await page.waitForTimeout(3500);await page.locator('#quickPairStop').click();
   await page.waitForFunction(()=>!document.querySelector('#quickPairCheck').disabled);
   await page.locator('#quickPairCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickPairResultPanel').hidden,{},{timeout:20000});
   const outcome=await page.locator('#quickPairOutcome').innerText(),text=await page.locator('#quickPairNextText').innerText();
   assert.match(text,new RegExp(which+'.*今回より'+dir+'音'),fixture+' / '+outcome);
   assert.match(text,/録音を聞く/);
   assert.equal(await page.locator('#quickGlideHistory').isVisible(),!held);assert.equal(await page.locator('#quickGlideSaveUnavailable').isVisible(),held);
   if(fixture==='glideBothOffset')assert.equal(await page.locator('#quickPairPreviousResult').isVisible(),false);
   else if(fixture==='glideSecondHigh'){
    const prior=await page.locator('#quickPairPreviousResult').innerText();
    assert.match(prior,/前回の参考値.*高さの変化.*中央80%/s);
    await previousResultFits('quickPair');
    assert.match(prior,/直接比べない|良否や上達は判断しません/);
    assert.ok(await page.evaluate(()=>quickObservationPrevious?.session===sessionId&&quickObservationPrevious.reference.session!==sessionId));
   }else{assert.match(await page.locator('#quickPairPreviousResult').innerText(),/前回との比較は保留/);assert.doesNotMatch(await page.locator('#quickPairPreviousResult').innerText(),/半音|中央80%/);}
   if(held){assert.match(outcome,/時間は保留/);assert.match(text,/端の高さだけの参考/);assert.doesNotMatch(await page.locator('#quickPairResult').innerText(),/高さの変化：約|移動の時間：約/);}
   else assert.match(outcome,/移動時間を測れました/);
   const count=await page.evaluate(()=>window.__syntheticCount);
   await page.locator('#quickPairHigher').click();assert.match(await page.locator('#quickPairResult').innerText(),/A3 → C4/);
   assert.equal(await page.locator('#quickPairNextText').innerText(),text);
   await page.locator('#quickPairRepeat').click();assert.match(await page.locator('#quickPairStatus').innerText(),new RegExp(which+'.*前回より'+dir+'音'));
   assert.equal(await page.locator('#quickPairNote1').inputValue(),'A3');assert.equal(await page.locator('#quickPairNote2').inputValue(),'C4');
   assert.equal(await page.evaluate(()=>window.__syntheticCount),count);
   assert.equal(await page.locator('#quickPairHistory').isVisible(),false);
   assert.equal(await page.evaluate(()=>localStorage.length),0);assert.deepEqual(errors,[]);
   await page.evaluate(()=>window.__syntheticContext?.close());
  }
  console.log('PASS glide endpoint direction and explicit prior observation: supported path only, held suppresses prior values, no previous audio or storage');

  await page.locator('#quickMode').selectOption('single');
  // A separate real MediaRecorder fixture distinguishes no response and
  // noise; a mic response must not make an unsupported pitch look measured.
  for(const [fixture,expected] of [['zero','小さい'],['noise','音に反応しています'],['noiseThenQuiet','音に反応しています']]){
   await page.evaluate(v=>window.__quickFixture=v,fixture);
   await page.locator('#quickStart').click();
   await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
   await Promise.all([page.waitForTimeout(1600),page.waitForFunction(v=>document.querySelector('#quickMicText').textContent.includes(v),expected)]);
   if(fixture==='noiseThenQuiet')await page.waitForFunction(()=>document.querySelector('#quickMicText').textContent.includes('小さい'));
   assert.match(await page.locator('#quickMic').innerText(),/音程の判定ではありません/);
   const micBounds=await page.locator('#quickMic').evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}));
   assert.ok(micBounds.left>=-1&&micBounds.right<=361);
   await page.locator('#quickStop').click();assert.equal(await page.locator('#quickMic').isVisible(),false);
   await page.waitForFunction(()=>!document.querySelector('#quickCheck').disabled);
   await page.locator('#quickCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
   assert.match(await page.locator('#quickOutcome').innerText(),/十分に測れません/);
   await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  }
  console.log('PASS mic response hint for all quick modes, quiet and noise are not pitch success, zero and stop reset');
  // Microphone input and offline pitch support need not agree. A low
  // ambient input at the start, then quiet, then a stable isolated note.
  // This models a possible observed flow; not the user's actual recording.
  await page.evaluate(()=>{
   window.__quickFixture='lowNoiseThenVoice';window.__micTrace=[];
   const el=document.querySelector('#quickMicText');
   window.__micObserver=new MutationObserver(()=>window.__micTrace.push(el.textContent));
   window.__micObserver.observe(el,{childList:true,characterData:true,subtree:true});
  });
  await page.locator('#quickNote').fill('A3');
  await page.locator('#quickStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
  await page.waitForTimeout(5750);
  const trace=await page.evaluate(()=>{window.__micObserver.disconnect();return window.__micTrace});
  const transitions=['音に反応しています','小さい','音に反応しています','小さい'];
  let position=-1;
  for(const v of transitions){position=trace.findIndex((x,i)=>i>position&&x.includes(v));assert.ok(position>=0,'Mic transition missing '+v+': '+JSON.stringify(trace));}
  await page.locator('#quickStop').click();await page.waitForFunction(()=>!document.querySelector('#quickCheck').disabled);
  await page.locator('#quickCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
  assert.match(await page.locator('#quickOutcome').innerText(),/録音全体では.*測れた区間の結果を確認できます/);
  assert.equal(await page.locator('#quickUseDetected').isVisible(),true);
  assert.equal(await page.locator('#quickHistory').isVisible(),false);
  assert.equal(await page.locator('#targetStart').inputValue(),'0');
  const nRecordings=await page.evaluate(()=>window.__syntheticCount);
  await playbackToggle('quickReviewListen');await page.locator('#quickUseDetected').click();
  assert.match(await page.locator('#quickOutcome').innerText(),/音の高さを測れました/);
  assert.match(await page.locator('#quickScope').innerText(),/録音全体ではなく/);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),nRecordings);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  console.log('PASS quiet-margin recovery: initial low ambient input, quiet, same recording, supported preview, explicit selection');

  for(const [fixture,dir] of [['singleLow','高い'],['singleHigh','低い']]){
   await page.evaluate(v=>window.__quickFixture=v,fixture);
   await page.locator('#quickNote').fill('A3');
   await page.locator('#quickFocus').selectOption('target:center');
   await page.locator('#quickStart').click();
   await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
   await page.waitForTimeout(1800);
   await page.locator('#quickStop').click();await page.waitForFunction(()=>!document.querySelector('#quickCheck').disabled);
   await page.locator('#quickCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
   assert.match(await page.locator('#quickOutcome').innerText(),/1回の結果だけでは安定/);
   assert.ok((await page.locator('#quickNextText').innerText()).includes('今回より'+dir+'音'));
   await page.locator('#quickFocus').selectOption('target:width');
   assert.doesNotMatch(await page.locator('#quickNextText').innerText(),/今回より(高い|低い)音/);
   await page.locator('#quickFocus').selectOption('target:center');
   const count=await page.evaluate(()=>window.__syntheticCount);
   await page.locator('#quickRepeat').click();
   assert.ok((await page.locator('#quickStatus').innerText()).includes('前回より'+dir+'音'));
   assert.equal(await page.evaluate(()=>window.__syntheticCount),count);
   assert.equal(await page.evaluate(()=>localStorage.length),0);
   await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  }
  console.log('PASS single-note direction from supported declared goal, opposite signs, width and repeat, no scoring/storage/recapture');
  // Actual MediaRecorder: target A3, intentionally a basic 440 Hz signal
  // bracketed by quiet margins, not a voice or a failed exercise score.
  await page.evaluate(()=>window.__quickFixture='octaveMargins');
  await page.locator('#quickNote').fill('A3');
  await page.locator('#quickStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
  await page.waitForTimeout(2700);
  await page.locator('#quickStop').click();await page.waitForFunction(()=>!document.querySelector('#quickCheck').disabled);
  await page.locator('#quickCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
  const heldResult=await page.locator('#quickResult').innerText();
  assert.match(heldResult,/違う高さ.*測れたのは約.*音が小さい、または無音/s);
  assert.ok(heldResult.split('\n').length<=3,heldResult);
  assert.match(await page.locator('#quickOutcome').innerText(),/十分に測れません.*失敗とは限りません/);
  for(const id of ['quickUseDetected','quickRetryHigh','quickRepeat','quickHistory'])assert.equal(await page.locator('#'+id).isVisible(),false,id);
  const heldBounds=await page.locator('#quickResult').evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,width:window.innerWidth,textWidth:el.scrollWidth,clientWidth:el.clientWidth}));
  assert.ok(heldBounds.left>=-1&&heldBounds.right<=heldBounds.width+1&&heldBounds.textWidth<=heldBounds.clientWidth+1);
  await playbackToggle('quickReviewListen');
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  console.log('PASS held single-note result: target caution, partial support and low input in two compact paragraphs, playback and no saving');

  // Only this isolated negative fixture rejects mic permission and returns
  // zero audio chunks. Production browser tests above still use native
  // MediaRecorder and decode. Native phone hardware is not covered.
  await page.evaluate(()=>{
   window.__previousTestMic=navigator.mediaDevices.getUserMedia;
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{throw new DOMException('test denied','NotAllowedError')},configurable:true});
  });
  await page.locator('#quickStart').click();
  await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音を開始できません'));
  assert.equal(await page.locator('#quickStart').isEnabled(),true);assert.equal(await page.locator('#quickMic').isVisible(),false);
  assert.match(await page.locator('#quickStatus').innerText(),/残っているのは前の録音/);
  await page.locator('#quickNote').fill('A3');
  assert.match(await page.locator('#quickStatus').innerText(),/残っているのは前の録音/);
  await page.evaluate(()=>{
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:window.__previousTestMic,configurable:true});
   window.__quickFixture=true;
  });
  await page.locator('#quickStart').click();await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
  await page.waitForTimeout(2850);
  // Native recorder stops unexpectedly; retain actual decoded audio but
  // don't turn it into a normal completed exercise or clear its warning.
  await page.evaluate(()=>rec.stop());
  await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('途中で終了'));
  await page.locator('#quickCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
  assert.match(await page.locator('#quickOutcome').innerText(),/残った音声だけを調べました/);
  assert.match(await page.locator('#quickStatus').innerText(),/途中で終了/);
  if(await page.locator('#quickUseDetected').isVisible())await page.locator('#quickUseDetected').click();
  assert.equal(await page.locator('#quickHistory').isVisible(),false);
  assert.equal(await page.locator('#quickRepeat').isVisible(),false);
  await playbackToggle('quickReviewListen');
  assert.match(await page.locator('#quickStatus').innerText(),/途中で終了/);
  // The residual recording remains manually analyzable and playable in the
  // advanced workspace, but cannot enter normal measurement history/A-B.
  await page.evaluate(()=>{$('advancedWorkspace').open=true});
  assert.equal(await page.locator('#captureWarning').isVisible(),true);
  assert.match(await page.locator('#captureWarning').innerText(),/途中で終了/);
  await page.evaluate(()=>{
   $('targetNote').value='A3';$('targetIntent').value='steady';
   $('targetStart').value='.4';$('targetEnd').value='1.4';$('targetAnalyze').onclick();
   $('historyCondition').value='interrupted-fixture';$('targetClipCompare').onclick();
  });
  assert.ok(await page.evaluate(()=>!!offlineResult.targetPractice));
  assert.equal(await page.locator('#historySave').isEnabled(),false);
  assert.match(await page.locator('#historyCaptureWarning').innerText(),/録音に問題/);
  assert.equal(await page.locator('#clipPinMeasured').isEnabled(),false);
  assert.equal(await page.locator('#clipPlay').isEnabled(),true);
  assert.equal(await page.locator('#clipPin').isEnabled(),true);
  assert.match(await page.locator('#clipMeasurementStatus').innerText(),/録音に問題/);
  const provenance=await page.evaluate(()=>{
   const raw=JSON.parse(jsonText());$('historySave').disabled=false;$('historySave').onclick();$('clipPinMeasured').onclick();
   return {raw:raw.captureIssue,offline:raw.offlineAnalysis.captureIssue,storage:localStorage.length,measured:!!clipReference?.measurement};
  });
  assert.match(provenance.raw,/途中で終了/);assert.equal(provenance.offline,provenance.raw);
  assert.equal(provenance.storage,0);assert.equal(provenance.measured,false);
  await page.locator('#clipPin').click();assert.match(await page.locator('#clipRefStatus').innerText(),/録音に問題/);
  await page.locator('#clipRefClear').click();
  // A second analysis cannot wash away the warning; the next healthy audio
  // session does clear the capture-specific mark. Old history isn't touched.
  await page.locator('#offlineRun').click();await page.waitForFunction(()=>!$('offlineRun').disabled);
  assert.match(await page.locator('#captureWarning').innerText(),/途中で終了/);
  assert.match(await page.evaluate(()=>offlineResult.captureIssue),/途中で終了/);
  await page.evaluate(()=>{$('advancedWorkspace').open=false});
  await page.evaluate(()=>window.__syntheticContext?.close());
  // Native capture with a paused recorder, then a native stop that
  // throws after scheduling its final events. Resources must release
  // immediately, with residual audio only and no normal practice save.
  for(const failure of ['paused','throws-after-native-stop']){
   await page.locator('#quickStart').click();
   await page.waitForFunction(()=>running&&rec?.state==='recording');
   await page.waitForTimeout(1200);
   if(failure==='paused'){
    await page.evaluate(()=>rec.pause());await page.waitForFunction(()=>rec.state==='paused');
   }else await page.evaluate(()=>{const original=rec.stop.bind(rec);rec.stop=()=>{original();throw Error('fixture stop error')}});
   await page.locator('#quickStop').click();
   await page.waitForFunction(()=>!running&&stream.getTracks().every(t=>t.readyState==='ended')&&ctx.state==='closed');
   await page.waitForFunction(()=>$('quickStart').disabled===false);
   assert.ok(await page.evaluate(()=>recordedBlob?.size>0));
   assert.match(await page.locator('#quickStatus').innerText(),/録音の終了処理に失敗|録音が一時停止/);
   await page.locator('#quickCheck').click();await page.waitForFunction(()=>!document.querySelector('#quickResultPanel').hidden,{},{timeout:20000});
   assert.match(await page.locator('#quickOutcome').innerText(),/残った音声だけを調べました/);
   assert.equal(await page.locator('#quickHistory').isVisible(),false);
   assert.equal(await page.locator('#quickRepeat').isVisible(),false);
   assert.equal(await page.evaluate(()=>localStorage.length),0);
   await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  }
  // No final events at all: a bounded fallback releases a real stream,
  // rejects phantom audio, and ignores late callbacks even during next
  // recording. This fixture does not simulate successful audio encoding.
  await page.evaluate(()=>{
   window.__nativeRecorder=window.MediaRecorder;
   window.MediaRecorder=class {
    constructor(){this.mimeType='audio/webm';this.state='inactive'}
    start(){this.state='recording'}
    stop(){throw Error('fixture stop without final events')}
   };
  });
  await page.locator('#quickStart').click();await page.waitForFunction(()=>running);
  await page.evaluate(()=>{window.__lateCapture=[rec.ondataavailable,rec.onerror,rec.onstop]});
  await page.locator('#quickStop').click();
  await page.waitForFunction(()=>!running&&stream.getTracks().every(t=>t.readyState==='ended')&&ctx.state==='closed');
  await page.waitForFunction(()=>!$('quickStart').disabled,{},{timeout:8000});
  assert.equal(await page.evaluate(()=>recordedBlob),null);
  assert.match(await page.locator('#quickStatus').innerText(),/録音の終了処理に失敗/);
  assert.equal(await page.locator('#quickCheck').isEnabled(),false);
  assert.equal(await page.locator('#shareAudio').isEnabled(),false);
  await page.evaluate(()=>{window.MediaRecorder=window.__nativeRecorder;});
  await page.evaluate(()=>window.__syntheticContext?.close());
  await page.locator('#quickStart').click();await page.waitForFunction(()=>running);
  const stale=await page.evaluate(()=>{const c=rec,id=sessionId;const [data,error,stop]=window.__lateCapture;data({data:new Blob(['stale'])});error();stop();return rec===c&&sessionId===id&&running&&!captureIssue});
  assert.equal(stale,true);
  await page.waitForTimeout(1400);await page.locator('#quickStop').click();
  await page.waitForFunction(()=>!$('quickStart').disabled&&recordedBlob?.size>0);
  assert.equal(await page.evaluate(()=>captureIssue),'');
  assert.equal(await page.locator('#captureWarning').isVisible(),false);
  assert.match(await page.locator('#offlineStatus').textContent(),/録音できました/);
  assert.equal(await page.evaluate(()=>Object.hasOwn(JSON.parse(jsonText()),'captureIssue')),false);
  await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  console.log('PASS native pause/stop fault, bounded no-event recovery, real input release, stale callbacks and subsequent valid capture');
  // A native pause/resume or observed microphone mute can recover before
  // the user presses stop. The residual data must stay marked as such.
  // Mute/ended notifications are injected on a real local synthetic stream;
  // we do not claim to reproduce physical Android microphone interruption.
  for(const interruption of ['mute-recovered','pause-resume','ended-event']){
   await page.locator('#quickStart').click();await page.waitForFunction(()=>running&&rec?.state==='recording');
   await page.waitForTimeout(900);
   const previous=await page.evaluate(()=>sessionId);
   if(interruption==='mute-recovered'){
    await page.evaluate(()=>{const t=stream.getAudioTracks()[0];t.enabled=false;t.dispatchEvent(new Event('mute'));});
    await page.waitForFunction(()=>captureIssue.includes('マイクの入力'));
    assert.match(await page.locator('#quickStatus').innerText(),/マイクの入力/);
    await page.waitForTimeout(150);
    await page.evaluate(()=>{const t=stream.getAudioTracks()[0];t.enabled=true;t.dispatchEvent(new Event('unmute'));});
   }else if(interruption==='pause-resume'){
    await page.evaluate(()=>rec.pause());await page.waitForFunction(()=>captureIssue.includes('一時停止'));
    assert.match(await page.locator('#quickStatus').innerText(),/一時停止/);
    await page.evaluate(()=>rec.resume());await page.waitForFunction(()=>rec.state==='recording');
   }else{
    await page.evaluate(()=>{const t=stream.getAudioTracks()[0];t.stop();t.dispatchEvent(new Event('ended'))});
   }
   if(interruption!=='ended-event'){await page.waitForTimeout(900);await page.locator('#quickStop').click()}
   await page.waitForFunction(()=>!running&&stream.getTracks().every(t=>t.readyState==='ended')&&ctx.state==='closed'&&!$('quickStart').disabled);
   assert.equal(await page.evaluate(()=>sessionId),previous);
   assert.match(await page.locator('#quickStatus').innerText(),/マイクの入力|一時停止/);
   assert.ok(await page.evaluate(()=>recordedBlob?.size>0));
   await page.locator('#quickCheck').click();await page.waitForFunction(()=>!$('quickResultPanel').hidden,{},{timeout:20000});
   assert.match(await page.locator('#quickOutcome').innerText(),/残った音声だけを調べました/);
   assert.equal(await page.locator('#quickHistory').isVisible(),false);
   assert.equal(await page.evaluate(()=>localStorage.length),0);
   assert.ok(await page.evaluate(()=>JSON.parse(jsonText()).captureIssue===offlineResult.captureIssue));
   await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  }
  // A track already ended during preparation must not discard the last blob.
  const deadInput=await page.evaluate(async()=>{
   const old=navigator.mediaDevices.getUserMedia,id=sessionId,blob=recordedBlob,a=offlineResult;let failed;
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async(...args)=>{failed=await old(...args);failed.getTracks().forEach(t=>t.stop());return failed}});
   try{await $('quickStart').onclick();return {retained:id===sessionId&&blob===recordedBlob&&a===offlineResult,ended:failed.getTracks().every(t=>t.readyState==='ended'),running,disabled:$('quickStart').disabled}}
   finally{Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:old});await window.__syntheticContext?.close()}
  });
  assert.deepEqual(deadInput,{retained:true,ended:true,running:false,disabled:false});
  // The following valid recording must clear the capture-specific warning.
  await page.locator('#quickStart').click();await page.waitForFunction(()=>running&&rec?.state==='recording');
  await page.waitForTimeout(900);await page.locator('#quickStop').click();
  await page.waitForFunction(()=>recordedBlob?.size>0&&!$('quickStart').disabled);
  assert.equal(await page.evaluate(()=>captureIssue),'');
  await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  console.log('PASS observed track mute/recovery and ended, native pause/resume, unavailable input retains prior recording, next recording healthy');

  await page.evaluate(()=>{
   window.MediaRecorder=class {
    constructor(){this.mimeType='audio/webm';this.state='inactive'}
    start(){this.state='recording'}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob([])});queueMicrotask(()=>this.onstop())}
   };
   window.__quickFixture=true;
  });
  await page.locator('#quickStart').click();await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音中'));
  await page.locator('#quickStop').click();await page.waitForFunction(()=>document.querySelector('#quickStatus').textContent.includes('録音の音声データがありません'));
  assert.equal(await page.locator('#quickCheck').isEnabled(),false);assert.equal(await page.locator('#quickListen').isEnabled(),false);
  assert.equal(await page.locator('#shareAudio').isEnabled(),false);assert.equal(await page.locator('#audio').getAttribute('src'),null);
  assert.equal(await page.locator('#quickStart').isEnabled(),true);assert.equal(await page.locator('#quickResultPanel').isVisible(),false);assert.equal(await page.locator('#quickMic').isVisible(),false);
  await page.evaluate(()=>window.__syntheticContext?.close());assert.deepEqual(errors,[]);
  console.log('PASS denial and empty recording fault simulation, no stale audio or bogus result');




  // Preserve actual saved test recordings' aggregate history only; verify
  // a fresh page can read both exact historical groups without touching storage.
  await page.evaluate(({single,pair})=>{localStorage.setItem('vocal-analyzer-practice-history-v1',single);localStorage.setItem('vocal-analyzer-interval-practice-history-v1',pair)},{single:savedSingleRaw,pair:savedPairRaw});
  await page.reload();
  assert.equal(await page.locator('#quickPreviousResult').isVisible(),false);
  await page.locator('#quickHistoryView > summary').click();
  assert.match(await page.locator('#quickHistoryGroup option:checked').innerText(),/A3/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-practice-history-v1')),savedSingleRaw);
  // The user can browse a previous saved day and every page of the same
  // exact group. Populate from an actual synthetic-recording save, never
  // simulate measured values by editing them. Isolate a different estimator.
  assert.equal(await page.locator('#quickHistoryDayWrap').isVisible(),false);
  assert.equal(await page.locator('#quickHistoryPages').isVisible(),false);
  const manyRaw=await page.evaluate(raw=>{
   const doc=JSON.parse(raw),source=doc.entries[0],key='vocal-analyzer-practice-history-v1';
   const make=(n,day,other=false)=>{
    const e=structuredClone(source),t=e.measurement.task;
    e.session_id='day-fixture-'+n;e.id=JSON.stringify([e.session_id,t.start_s,t.end_s]);
    e.saved_at=new Date(2026,11,day,12,n).toISOString();
    if(other){const estimator=JSON.parse(e.estimator);estimator[0]='other-test-estimator';e.estimator=JSON.stringify(estimator)}
    return e;
   };
   doc.entries=[...Array.from({length:7},(_,i)=>make(i,28)),...Array.from({length:5},(_,i)=>make(i+7,29)),make(12,27,true)];
   const next=JSON.stringify(doc);localStorage.setItem(key,next);refreshQuickHistoryView();return next;
  },savedSingleRaw);
  const savedMic=await page.evaluate(()=>window.__syntheticCount);
  assert.equal(await page.locator('#quickHistoryDayWrap').isVisible(),true);
  assert.equal(await page.locator('#quickHistoryDay option').count(),3);
  assert.equal(await page.locator('#quickHistoryGroup option').count(),2);
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/最近5件（全12件）/);
  assert.equal(await page.locator('#quickHistoryViewEntries > p').count(),5);
  for(const id of ['quickHistoryDay','quickHistoryPrev','quickHistoryNext']){
   const bounds=await page.locator('#'+id).evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,width:window.innerWidth}));
   assert.ok(bounds.left>=-1&&bounds.right<=bounds.width+1,id+' clipped: '+JSON.stringify(bounds));
  }
  await page.locator('#quickHistoryNext').click();
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/6〜10件目（全12件）/);
  await page.locator('#quickHistoryNext').click();
  assert.equal(await page.locator('#quickHistoryNext').isDisabled(),true);
  assert.equal(await page.locator('#quickHistoryViewEntries > p').count(),2);
  await page.locator('#quickHistoryDay').selectOption('2026/12/28');
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/2026\/12\/28 に保存した記録：1〜5件目（全7件）/);
  await page.locator('#quickHistoryNext').click();
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/6〜7件目（全7件）/);
  await page.evaluate(()=>refreshQuickHistoryView());
  assert.equal(await page.locator('#quickHistoryDay').inputValue(),'2026/12/28');
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/6〜7件目/);
  const group=await page.locator('#quickHistoryGroup').inputValue();
  // Explicit result shortcut resets date/page, ordinary refresh above does not.
  await page.evaluate(key=>openQuickHistoryView('single',key),group);
  assert.equal(await page.locator('#quickHistoryDay').inputValue(),'');
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/最近5件（全12件）/);
  assert.equal(await page.locator('#quickHistoryPrev').isDisabled(),true);
  await page.locator('#quickHistoryDay').selectOption('2026/12/28');
  await page.locator('#quickHistoryNext').click();
  await page.locator('#quickHistoryPrev').click();
  assert.equal(await page.locator('#quickHistoryPrev').isDisabled(),true);
  const otherGroupKey=await page.locator('#quickHistoryGroup option').evaluateAll(opts=>opts.find(o=>!o.selected).value);
  await page.locator('#quickHistoryGroup').selectOption(otherGroupKey);
  assert.equal(await page.locator('#quickHistoryDayWrap').isVisible(),false);
  assert.equal(await page.locator('#quickHistoryPages').isVisible(),false);
  await page.locator('#quickHistoryGroup').selectOption(group);
  assert.equal(await page.locator('#quickHistoryDay').inputValue(),'');
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-practice-history-v1')),manyRaw);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),savedMic);
  await page.locator('#quickHistoryDay').selectOption('2026/12/28');
  await page.evaluate(raw=>{const doc=JSON.parse(raw);doc.entries=doc.entries.filter(e=>quickHistorySavedDay(e.saved_at)!=='2026/12/28');localStorage.setItem('vocal-analyzer-practice-history-v1',JSON.stringify(doc));refreshQuickHistoryView()},manyRaw);
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/選んだ保存日の記録がなくなった/);
  assert.equal(await page.locator('#quickHistoryDay').inputValue(),'');
  await page.evaluate(raw=>{localStorage.setItem('vocal-analyzer-practice-history-v1',raw);refreshQuickHistoryView()},savedSingleRaw);
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-practice-history-v1')),savedSingleRaw);
  await page.locator('#quickHistoryKind').selectOption('interval');
  assert.match(await page.locator('#quickHistoryGroup option:checked').innerText(),/A3 → E4/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-interval-practice-history-v1')),savedPairRaw);
  // Repeat a historical target, not an audio recording or condition name.
  const repeatMic=await page.evaluate(()=>window.__syntheticCount);
  const priorPlan=await page.locator('#planNote').inputValue();
  const priorPair=await page.locator('#intervalNote1').inputValue();
  await page.locator('#quickHistoryRepeat').click();
  assert.equal(await page.locator('#quickMode').inputValue(),'interval');
  assert.equal(await page.locator('#quickPairNote1').inputValue(),'A3');
  assert.equal(await page.locator('#quickPairNote2').inputValue(),'E4');
  assert.match(await page.locator('#quickPairStatus').innerText(),/前に保存した目標音/);
  assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),false);
  assert.equal(await page.locator('#quickPairHistoryCondition').inputValue(),'');
  assert.equal(await page.locator('#intervalNote1').inputValue(),priorPair);
  assert.equal(await page.locator('#intervalPlanEnabled').isChecked(),false);
  await page.locator('#quickHistoryView > summary').click();
  await page.locator('#quickHistoryKind').selectOption('single');
  await page.locator('#quickHistoryRepeat').click();
  assert.equal(await page.locator('#quickMode').inputValue(),'single');
  assert.equal(await page.locator('#quickNote').inputValue(),'A3');
  assert.match(await page.locator('#quickStatus').innerText(),/前に保存した目標音/);
  assert.equal(await page.locator('#quickHistoryCondition').inputValue(),'');
  assert.equal(await page.locator('#planNote').inputValue(),priorPlan);
  assert.equal(await page.locator('#planEnabled').isChecked(),false);
  assert.equal(await page.evaluate(()=>window.__syntheticCount),repeatMic);
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-practice-history-v1')),savedSingleRaw);
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-interval-practice-history-v1')),savedPairRaw);
  await page.locator('#quickHistoryView > summary').click();
  await page.locator('#quickHistoryKind').selectOption('interval');
  // An invalidated selection must never silently fall back to another goal.
  await page.evaluate(()=>{localStorage.removeItem('vocal-analyzer-interval-practice-history-v1');$('quickHistoryRepeat').onclick()});
  assert.equal(await page.locator('#quickMode').inputValue(),'single');
  assert.equal(await page.locator('#quickHistoryRepeatWrap').isVisible(),false);
  await page.evaluate(raw=>{localStorage.setItem('vocal-analyzer-interval-practice-history-v1',raw);refreshQuickHistoryView()},savedPairRaw);
  // Corrupt data is reported, not erased or silently scored.
  await page.evaluate(()=>{localStorage.setItem('vocal-analyzer-interval-practice-history-v1','bad');refreshQuickHistoryView()});
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/読み込めません/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('vocal-analyzer-interval-practice-history-v1')),'bad');
  await page.evaluate(()=>{localStorage.clear();refreshQuickHistoryView();refreshHistory();refreshIntervalHistory()});
  assert.match(await page.locator('#quickHistoryViewStatus').innerText(),/まだこの種類の記録はありません/);
  await page.locator('#quickHistoryViewClose').click();
  assert.equal(await page.locator('#advancedWorkspace').evaluate(el=>el.open),false);
  await page.setViewportSize({width:1280,height:720});
  await page.locator('#advancedWorkspace > summary').click();
  assert.equal(await page.locator('#start').isVisible(),true);
  console.log('PASS simplified quick one-note recording, actual reanalysis, explanation, narrow viewport, advanced opt-in, no storage');
  // Explore an educational reference before the recording. Merely opening
  // the guide and selecting an example must not mutate the goal or record.
  await page.locator('#guideTask').selectOption('periodic');
  await page.locator('#guideEvidence > summary').click();
  assert.match(await page.locator('#guideEvidenceText').innerText(),/浅い／深い/);
  await page.locator('#guidePrepare').click();
  assert.equal(await page.locator('#periodicCyclePanel').evaluate(el=>el.open),true);
  assert.equal(await page.locator('#periodicExamplesPanel').evaluate(el=>el.open),true);
  await page.locator('#periodicContextPanel > summary').click();
  await page.locator('#periodicContextGenre').selectOption('enka');
  await page.locator('#periodicContextPurpose').selectOption('sadness');
  assert.match(await page.locator('#periodicContextSummary').innerText(),/演歌/);
  assert.match(await page.locator('#periodicContextSummary').innerText(),/悲しみ/);
  assert.match(await page.locator('#periodicContextSummary').innerText(),/組合せ未検証/);
  assert.ok(await page.locator('#periodicContextSources a').count()>0);
  await page.locator('#periodicContextGenre').selectOption('pop');
  await page.locator('#periodicContextPurpose').selectOption('joy');
  assert.match(await page.locator('#periodicContextSummary').innerText(),/喜び/);
  assert.equal(await page.locator('#periodicRateMin').inputValue(),'');
  assert.equal(await page.locator('#periodicPlanEnabled').isChecked(),false);

  await page.locator('#periodicExample').selectOption('deep_slow');
  assert.equal(await page.locator('#periodicRateMin').inputValue(),'');
  assert.equal(await page.locator('#periodicPlanEnabled').isChecked(),false);
  await page.locator('#periodicExampleApply').click();
  assert.equal(await page.locator('#periodicRateMin').inputValue(),'3.5');
  assert.equal(await page.locator('#periodicWidthMax').inputValue(),'180');
  assert.equal(await page.locator('#periodicPlanEnabled').isChecked(),false);
  await page.locator('#periodicExample').selectOption('shallow_fast');
  assert.match(await page.locator('#periodicExamplePreview').innerText(),/幅の比較を保留/);
  assert.equal(await page.locator('#periodicRateMin').inputValue(),'3.5');
  assert.equal(await page.evaluate(()=>window.__syntheticCount),0);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  await page.locator('#guideTask').selectOption('steady');
  await page.locator('#guidePrepare').click();await page.locator('#start').click();
  assert.equal(await page.locator('#periodicExampleApply').isEnabled(),false);
  assert.equal(await page.locator('#periodicContextGenre').isEnabled(),false);
  assert.equal(await page.locator('#periodicContextPurpose').isEnabled(),false);
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('測定中'));
  await page.waitForTimeout(1600);await page.locator('#stop').click();
  await page.waitForFunction(()=>document.querySelector('#exportStatus').textContent.includes('保存可能'));
  await page.locator('#offlineRun').click();
  await page.waitForFunction(()=>document.querySelector('#offlineStatus').textContent.includes('完了'),{},{timeout:20000});
  await page.locator('#clipListeningPanel > summary').click();
  await page.locator('#clipStart').fill('.2');await page.locator('#clipStart').press('Tab');
  await page.locator('#clipEnd').fill('.5');await page.locator('#clipEnd').press('Tab');
  assert.equal(await page.locator('#clipPlay').isEnabled(),true);
  await page.locator('#clipPlay').click();
  await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('終了'),{},{timeout:10000});
  const one=await page.evaluate(()=>window.__testStarts);assert.equal(one.length,1);assert.equal(one[0][1],.2);assert.ok(Math.abs(one[0][2]-.3)<1e-8);
  await page.locator('#clipRepeat').selectOption('3');await page.locator('#clipPlay').click();
  await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('終了'),{},{timeout:10000});
  const all=await page.evaluate(()=>window.__testStarts);assert.equal(all.length,4);assert.ok(Math.abs(all[2][0]-all[1][0]-.65)<1e-8);
  await page.locator('#clipPlay').click();await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('再生中'));await page.locator('#clipStop').click();
  assert.match(await page.locator('#clipStatus').innerText(),/停止/);assert.equal(await page.locator('#clipPlay').isEnabled(),true);
  assert.equal(await page.evaluate(()=>localStorage.length),0);assert.deepEqual(errors,[]);
  // Save only the synthetic recording's summary, export local JSON and test
  // a second isolated browser context's category-level restoration. No cloud
  // website, external upload, actual microphone or user data.
  await page.locator('#rangePracticePanel > summary').click();
  await page.locator('#rangePracticeSingle').check();await page.locator('#rangePracticeEffort').selectOption('easy');
  await page.locator('#rangePracticeCondition').fill('synthetic smoke');
  await page.locator('#rangePracticeSave').click();
  await page.waitForFunction(()=>document.querySelector('#rangePracticeSaveStatus').textContent.includes('保存しました'));
  await page.locator('#historyOverviewPanel summary').click();
  await page.waitForFunction(()=>document.querySelector('#backupSummary-steady').textContent.includes('1件'));
  const dp=page.waitForEvent('download');await page.locator('#backupExport').click();const download=await dp;
  const file=await download.path(),bytes=fs.readFileSync(file),doc=JSON.parse(bytes.toString('utf8'));
  assert.equal(doc.schema,'practice-history-backup-v1');assert.equal(doc.histories.steady.entries.length,1);
  assert.equal(doc.histories.steady.entries[0].condition_key,'synthetic smoke');assert.ok(!bytes.toString().includes('"frames"'));
  // Actual browser export and explicit one-kind import of a v2 backup.
  // Seed only the original isolated exercise summaries captured above.
  const beforeSeven=await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort()));
  await page.evaluate(({observationKey,glideObsKey,firstObservation,glideObs})=>{
   localStorage.setItem(observationKey,JSON.stringify(firstObservation));localStorage.setItem(glideObsKey,JSON.stringify(glideObs));refreshHistoryOverview()
  },{observationKey,glideObsKey,firstObservation,glideObs});
  assert.match(await page.locator('#backupSummary-periodicObservation').innerText(),/1件/);
  assert.match(await page.locator('#backupSummary-glideObservation').innerText(),/1件/);
  const sevenDownload=page.waitForEvent('download');await page.locator('#backupExportAll').click();
  const sevenFile=await (await sevenDownload).path(),sevenBytes=fs.readFileSync(sevenFile),sevenDoc=JSON.parse(sevenBytes.toString('utf8'));
  assert.equal(sevenDoc.schema,'practice-history-backup-v2');
  assert.deepEqual(sevenDoc.histories,{...doc.histories,periodicObservation:firstObservation,glideObservation:glideObs});
  assert.ok(!sevenBytes.toString().includes('"frames"')&&!sevenBytes.toString().includes('"audio"'));
  await page.evaluate(k=>localStorage.removeItem(k),observationKey);
  const beforeSevenRestore=await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort()));
  await page.locator('#backupFile').setInputFiles({name:'seven.json',mimeType:'application/json',buffer:sevenBytes});
  await page.waitForFunction(()=>document.querySelector('#backupStatus').textContent.includes('確認完了'));
  assert.match(await page.locator('#backupPreview').innerText(),/揺れの観察記録：1件.*移動の観察記録：1件/s);
  assert.equal(await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort())),beforeSevenRestore);
  await page.locator('#backupKind').selectOption('periodicObservation');
  // Return from an advanced-only backup with a loaded file. The preview,
  // selected restore kind and recording stay available without writing.
  const navState=await page.evaluate(()=>{window.__backupNav={draft:historyBackupDraft,file:$('backupFile').files[0],blob:recordedBlob,analysis:offlineResult,session:sessionId};$('quickHistoryView').open=false;return {preview:$('backupPreview').textContent,status:$('backupStatus').textContent,kind:$('backupKind').value}});
  await page.locator('#backupReturnQuick').click();
  assert.deepEqual(await page.evaluate(()=>({preview:$('backupPreview').textContent,status:$('backupStatus').textContent,kind:$('backupKind').value})),navState);
  assert.equal(await page.evaluate(()=>historyBackupDraft===window.__backupNav.draft&&$('backupFile').files[0]===window.__backupNav.file&&recordedBlob===window.__backupNav.blob&&offlineResult===window.__backupNav.analysis&&sessionId===window.__backupNav.session),true);
  assert.equal(await page.locator('#quickHistoryView').evaluate(el=>el.open),true);
  assert.equal(await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort())),beforeSevenRestore);
  await page.locator('#backupRestore').click();
  assert.match(await page.locator('#backupStatus').innerText(),/1件追加/);
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),observationKey),firstObservation);
  assert.equal(await page.evaluate(k=>JSON.stringify(Object.entries(localStorage).filter(([x])=>x!==k).sort()),observationKey),beforeSevenRestore);
  await page.locator('#backupRestore').click();assert.match(await page.locator('#backupStatus').innerText(),/0件追加、重複 1件/);
  await page.locator('#backupFile').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:bytes});
  await page.waitForFunction(()=>historyBackupDraft?.schema==='practice-history-backup-v1'&&!historyBackupLoading&&document.querySelector('#backupStatus').textContent.includes('確認完了'));
  // Inspect the native option property directly: Playwright's general
  // actionability check does not reliably report disabled option elements.
  const legacyOptions=await page.evaluate(()=>({
   periodic:$('backupOptionPeriodicObservation').disabled,glide:$('backupOptionGlideObservation').disabled,
   selected:$('backupKind').value,preview:$('backupPreview').textContent
  }));
  assert.deepEqual({periodic:legacyOptions.periodic,glide:legacyOptions.glide,selected:legacyOptions.selected},{periodic:true,glide:true,selected:'steady'});
  assert.doesNotMatch(legacyOptions.preview,/観察記録/);
  await page.evaluate(({observationKey,glideObsKey})=>{
   localStorage.removeItem(observationKey);localStorage.removeItem(glideObsKey);refreshHistoryOverview()
  },{observationKey,glideObsKey});
  assert.equal(await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort())),beforeSeven);
  console.log('PASS real Chrome seven-kind local backup and individual restore, explicit old format compatibility');

  // A retains the original 220Hz test recording while a new 330Hz test
  // recording becomes B. This confirms actual selected source identity,
  // not pitch grading. Neither reference nor its audio reaches storage.
  await page.locator('#clipRepeat').selectOption('1');
  // Explicitly measure the very same listening interval before pinning.
  assert.equal(await page.locator('#clipPinMeasured').isEnabled(),false);
  await page.locator('#targetNote').fill('A3');await page.locator('#targetIntent').selectOption('steady');
  await page.locator('#targetStart').fill('.2');await page.locator('#targetEnd').fill('.5');
  await page.locator('#targetAnalyze').click();await page.locator('#targetClipCompare').click();
  assert.equal(await page.locator('#clipPinMeasured').isEnabled(),true);
  await page.locator('#clipPinMeasured').click();assert.match(await page.locator('#clipMeasurementStatus').innerText(),/参照A：A3/);
  assert.match(await page.locator('#clipMeasurementHeading').innerText(),/A\/B計測要約/);assert.equal(await page.locator('#clipMeasurementHelp').evaluate(e=>e.open),false);
  const beforeFocus=await page.evaluate(()=>localStorage.length);
  await page.locator('#clipFocusPanel > summary').click();
  await page.locator('#clipFocusSelect').selectOption('target:center');
  assert.match(await page.locator('#clipFocusStatus').innerText(),/同じ録音内/);
  assert.match(await page.locator('#clipFocusStatus').innerText(),/次の試行/);
  assert.match(await page.locator('#guideFocusHint').innerText(),/目標との高さの差/);
  assert.equal(await page.evaluate(()=>localStorage.length),beforeFocus);


  assert.match(await page.locator('#clipRefStatus').innerText(),/現在の録音/);
  const countBefore=await page.evaluate(()=>window.__testStarts.length);
  await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('測定中'));
  assert.equal(await page.locator('#clipRefPlay').isEnabled(),false);
  assert.equal(await page.locator('#clipFocusSelect').isEnabled(),false);
  await page.waitForTimeout(1600);await page.locator('#stop').click();
  await page.waitForFunction(()=>document.querySelector('#exportStatus').textContent.includes('保存可能'));
  assert.match(await page.locator('#clipRefStatus').innerText(),/以前の録音/);
  assert.equal(await page.locator('#clipPlay').isEnabled(),false);
  await page.locator('#clipRefPlay').click();
  await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('終了'),{},{timeout:10000});
  const ap=await page.evaluate(()=>window.__testPitches.at(-1));assert.ok(ap>180&&ap<260,'old source: '+ap);
  await page.locator('#offlineRun').click();await page.waitForFunction(()=>document.querySelector('#offlineStatus').textContent.includes('完了'),{},{timeout:20000});
  await page.locator('#clipStart').fill('.4');await page.locator('#clipStart').press('Tab');
  await page.locator('#clipEnd').fill('.7');await page.locator('#clipEnd').press('Tab');
  await page.locator('#targetNote').fill('A3');await page.locator('#targetIntent').selectOption('steady');
  await page.locator('#targetStart').fill('.4');await page.locator('#targetEnd').fill('.7');await page.locator('#targetAnalyze').click();
  await page.locator('#targetClipCompare').click();
  const comparison=await page.locator('#clipMeasurementStatus').innerText();
  assert.match(comparison,/参照A：A3/);assert.match(comparison,/現在B：A3/);assert.match(comparison,/比較保留/);assert.match(comparison,/目標との差が大きい/);
  assert.match(await page.locator('#clipFocusStatus').innerText(),/観測の注意あり/);assert.doesNotMatch(await page.locator('#clipFocusStatus').innerText(),/参照A：/);
  // Both measurements retained independently; the actual two recordings have
  // intentionally different F0. No claim that different-pitch B is better.
  assert.match(comparison,/中央値 \+?[0-9.]+ cent/);
  await page.locator('#targetNote').fill('E4');await page.locator('#targetAnalyze').click();
  assert.match(await page.locator('#clipMeasurementStatus').innerText(),/異なります/);
  await page.locator('#clipPlay').click();await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('終了'),{},{timeout:10000});
  const bp=await page.evaluate(()=>window.__testPitches.at(-1));assert.ok(bp>280&&bp<380,'new source: '+bp);
  assert.equal(await page.evaluate(()=>window.__testStarts.length),countBefore+2);
  await page.locator('#clipRefClear').click();assert.match(await page.locator('#clipRefStatus').innerText(),/なし/);
  assert.equal(await page.evaluate(()=>localStorage.length),1);assert.deepEqual(errors,[]);
  console.log('PASS actual Chrome previous/current recording A/B: two independent synthetic sources, no persistent reference');
  // Actual recorder + synthetic plain FM, first slow then fast. Confirm
  // the measured-source path independently of the earlier single note.
  async function periodicRecording(){
   await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('測定中'));
   assert.equal(await page.locator('#clipPinPeriodic').isEnabled(),false);
   await page.waitForTimeout(3200);await page.locator('#stop').click();
   await page.waitForFunction(()=>document.querySelector('#exportStatus').textContent.includes('保存可能'));
   await page.locator('#offlineRun').click();await page.waitForFunction(()=>document.querySelector('#offlineStatus').textContent.includes('完了'),{},{timeout:20000});
   await page.waitForFunction(()=>document.querySelector('#cycleCandidate').options.length>1,{},{timeout:5000});
   await page.locator('#cycleCandidate').selectOption('0');await page.locator('#cycleAnalyze').click();
   await page.locator('#periodicClipCompare').click();
   assert.equal(await page.locator('#clipPinPeriodic').isEnabled(),true);
  }
  await periodicRecording();
  await page.locator('#clipPinPeriodic').click();const pa=await page.locator('#clipMeasurementStatus').innerText();
  assert.match(pa,/参照A：周期計測/);assert.match(pa,/山→山.*完全周期/);assert.match(pa,/谷→谷.*完全周期/);
  const paEnd=await page.locator('#clipEnd').inputValue();
  await page.locator('#clipEnd').fill(String(+paEnd-.05));assert.equal(await page.locator('#clipPinPeriodic').isEnabled(),false);
  await page.locator('#clipUsePeriodic').click();assert.equal(await page.locator('#clipPinPeriodic').isEnabled(),true);
  await periodicRecording();
  const pb=await page.locator('#clipMeasurementStatus').innerText();assert.match(pb,/参照A：周期計測/);assert.match(pb,/現在B：周期計測/);assert.match(pb,/幅比較保留/);
  assert.match(await page.locator('#clipRefStatus').innerText(),/以前の録音/);
  const priorCount=await page.evaluate(()=>window.__testStarts.length);
  await page.locator('#clipRefPlay').click();await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('再生中'));await page.locator('#clipStop').click();
  await page.locator('#clipPlay').click();await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('再生中'));await page.locator('#clipStop').click();
  assert.equal(await page.evaluate(()=>window.__testStarts.length),priorCount+2);
  await page.locator('#clipRefClear').click();assert.equal(await page.evaluate(()=>localStorage.length),1);
  assert.deepEqual(errors,[]);
  console.log('PASS actual Chrome periodic A/B: measured FM intervals, mismatch refusal, old/new source playback and fast width hold');
  // Two more original, isolated tones with opposite directed pitch glides.
  await page.setViewportSize({width:390,height:844});
  await page.locator('#guideTask').selectOption('glide');await page.locator('#guidePrepare').click();
  async function glideRecording(){
   await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('測定中'));
   assert.equal(await page.locator('#clipPinGlide').isEnabled(),false);
   await page.waitForTimeout(2400);await page.locator('#stop').click();
   await page.waitForFunction(()=>document.querySelector('#exportStatus').textContent.includes('保存可能'));
   await page.locator('#offlineRun').click();await page.waitForFunction(()=>document.querySelector('#offlineStatus').textContent.includes('完了'),{},{timeout:20000});
   await page.locator('#glideStart').fill('.2');await page.locator('#glideEnd').fill('2');
   await page.locator('#glideAnalyze').click();assert.equal(await page.locator('#guideCompare').isEnabled(),true);await page.locator('#guideCompare').click();
   assert.equal(await page.locator('#clipPinGlide').isEnabled(),true);
  }
  await glideRecording();await page.locator('#clipPinGlide').click();
  const ga=await page.locator('#clipMeasurementStatus').innerText();
  assert.match(ga,/参照A：音程移動/);assert.match(ga,/計測基準：区間両端3点/);assert.match(ga,/符号付き幅 \+([23][0-9]{2})\.[0-9]cent/);
  await page.locator('#clipEnd').fill('1.9');assert.equal(await page.locator('#clipPinGlide').isEnabled(),false);
  await page.locator('#clipUseGlide').click();assert.equal(await page.locator('#clipPinGlide').isEnabled(),true);
  await glideRecording();
  const gb=await page.locator('#clipMeasurementStatus').innerText();
  assert.match(gb,/参照A：音程移動/);assert.match(gb,/現在B：音程移動/);assert.match(gb,/符号付き幅 -([23][0-9]{2})\.[0-9]cent/);
  assert.match(gb,/移動方向.*異なります/);
  await page.locator('#clipFocusSelect').selectOption('glide:time');assert.match(await page.locator('#clipFocusStatus').innerText(),/A\/Bの比較を保留/);
  // Check the new controls and summary in narrow mobile-size layouts
  // without using the user's physical device or a real microphone.
  for(const width of [390,360]){
   await page.setViewportSize({width,height:844});
   for(const id of ['guideCompare','glideClipCompare','clipUseGlide','clipPinGlide','clipMeasurementStatus','clipFocusPanel','clipFocusSelect','clipFocusStatus']){
    const bounds=await page.locator('#'+id).evaluate(e=>({left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,visible:e.getBoundingClientRect().width>0,scroll:e.scrollWidth,client:e.clientWidth}));
    assert.ok(bounds.visible&&bounds.left>=-1&&bounds.right<=width+1,id+' clipped horizontally at '+width+': '+JSON.stringify(bounds));
    if(['clipMeasurementStatus','clipFocusStatus'].includes(id))assert.ok(bounds.scroll<=bounds.client+1,'summary horizontal overflow '+width);
   }
  }
  const nG=await page.evaluate(()=>window.__testStarts.length);
  await page.locator('#clipRefPlay').click();await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('再生中'));await page.locator('#clipStop').click();
  await page.locator('#clipPlay').click();await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('再生中'));await page.locator('#clipStop').click();
  assert.equal(await page.evaluate(()=>window.__testStarts.length),nG+2);
  await page.locator('#clipRefClear').click();assert.equal(await page.evaluate(()=>localStorage.length),1);assert.deepEqual(errors,[]);
  console.log('PASS actual Chrome directed glide A/B: exact selected interval, opposite directions, old/current audio playback and privacy');
  await page.locator('#guideTask').selectOption('interval');await page.locator('#guidePrepare').click();
  async function intervalRecording(){
   await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('測定中'));
   assert.equal(await page.locator('#clipPinInterval').isEnabled(),false);
   await page.waitForTimeout(2450);await page.locator('#stop').click();
   await page.waitForFunction(()=>document.querySelector('#exportStatus').textContent.includes('保存可能'));
   await page.locator('#offlineRun').click();await page.waitForFunction(()=>document.querySelector('#offlineStatus').textContent.includes('完了'),{},{timeout:20000});
   await page.locator('#intervalNote1').fill('A3');await page.locator('#intervalNote2').fill('E4');
   await page.locator('#intervalStart1').fill('.2');await page.locator('#intervalEnd1').fill('.7');
   await page.locator('#intervalStart2').fill('1.4');await page.locator('#intervalEnd2').fill('2.1');
   await page.locator('#intervalPhase').selectOption('middle');await page.locator('#intervalAnalyze').click();
   assert.equal(await page.locator('#guideCompare').isEnabled(),true);await page.locator('#guideCompare').click();
   assert.equal(await page.locator('#clipPinInterval').isEnabled(),true);
  }
  await intervalRecording();await page.locator('#clipPinInterval').click();
  const ia=await page.locator('#clipMeasurementStatus').innerText();
  assert.match(ia,/参照A：2音比較 各音の中央50%/);assert.match(ia,/1音目 A3/);assert.match(ia,/2音目 E4/);assert.match(ia,/間.*再生のみ・計測の対象外/);
  await page.locator('#clipEnd').fill('1.8');assert.equal(await page.locator('#clipPinInterval').isEnabled(),false);
  await page.locator('#clipUseInterval').click();assert.equal(await page.locator('#clipPinInterval').isEnabled(),true);
  await intervalRecording();
  const ib=await page.locator('#clipMeasurementStatus').innerText();assert.match(ib,/参照A：2音比較/);assert.match(ib,/現在B：2音比較/);
  assert.match(ib,/同方向に大きくずれている/);assert.match(ib,/比較保留/);
  await page.locator('#clipFocusSelect').selectOption('interval:spacing');assert.match(await page.locator('#clipFocusStatus').innerText(),/観測の注意あり/);
  const nI=await page.evaluate(()=>window.__testStarts.length);
  await page.locator('#clipRefPlay').click();await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('再生中'));await page.locator('#clipStop').click();
  await page.locator('#clipPlay').click();await page.waitForFunction(()=>document.querySelector('#clipStatus').textContent.includes('再生中'));await page.locator('#clipStop').click();
  assert.equal(await page.evaluate(()=>window.__testStarts.length),nI+2);
  for(const id of ['intervalClipCompare','clipUseInterval','clipPinInterval','clipMeasurementHeading','clipMeasurementStatus']){
    const bounds=await page.locator('#'+id).evaluate(e=>({left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,visible:e.getBoundingClientRect().width>0,scroll:e.scrollWidth,client:e.clientWidth}));
    assert.ok(bounds.visible&&bounds.left>=-1&&bounds.right<=361,id+' clipped horizontally: '+JSON.stringify(bounds));
    if(id==='clipMeasurementStatus')assert.ok(bounds.scroll<=bounds.client+1);
  }
  await page.locator('#clipRefClear').click();assert.equal(await page.evaluate(()=>localStorage.length),1);assert.deepEqual(errors,[]);
  console.log('PASS actual Chrome 2-note A/B: middle phases, uninterrupted audio gap, common octave shift held, guide and narrow viewport');
  // An independent elementary two-note exercise with deliberate periodic
  // motion. Both centers are observed, but the focus remains held and no
  // comparison or score is created. Test at actual mobile browser width.
  await page.evaluate(()=>window.__intervalWobble=true);
  await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('測定中'));
  await page.waitForTimeout(3950);await page.locator('#stop').click();
  await page.waitForFunction(()=>document.querySelector('#exportStatus').textContent.includes('保存可能'));
  await page.locator('#offlineRun').click();await page.waitForFunction(()=>document.querySelector('#offlineStatus').textContent.includes('完了'),{},{timeout:20000});
  await page.locator('#intervalNote1').fill('A3');await page.locator('#intervalNote2').fill('E4');
  await page.locator('#intervalStart1').fill('.2');await page.locator('#intervalEnd1').fill('1.6');
  await page.locator('#intervalStart2').fill('2.2');await page.locator('#intervalEnd2').fill('3.7');
  await page.locator('#intervalPhase').selectOption('whole');await page.locator('#intervalAnalyze').click();await page.locator('#guideCompare').click();
  await page.locator('#clipFocusSelect').selectOption('interval:spacing');
  const wobble=await page.locator('#clipFocusStatus').innerText();
  assert.match(wobble,/現在B：今回の測定参考値（評価・比較は保留）/);
  assert.match(wobble,/2音の高さは測れました/);assert.doesNotMatch(wobble,/参照A：/);
  assert.equal(await page.evaluate(()=>localStorage.length),1);assert.deepEqual(errors,[]);
  console.log('PASS actual Chrome periodic-overlap interval observation remains separate from held advice and comparison');

  restoredContext=await browser.newContext();const other=await restoredContext.newPage();const otherErrors=[];
  other.on('pageerror',e=>otherErrors.push(e.message));await other.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:'+port+'/')?r.continue():r.abort());
  await other.goto('http://127.0.0.1:'+port+'/');await other.locator('#advancedWorkspace > summary').click();await other.locator('#historyOverviewPanel summary').click();
  await other.waitForFunction(()=>document.querySelector('#backupSummary-steady').textContent.includes('0件'));
  assert.match(await other.locator('#backupSummary-steady').innerText(),/0件/);
  await other.locator('#backupFile').setInputFiles({name:'synthetic-only.json',mimeType:'application/json',buffer:bytes});
  await other.waitForFunction(()=>document.querySelector('#backupStatus').textContent.includes('確認完了'));
  assert.match(await other.locator('#backupSummary-steady').innerText(),/0件/);
  await other.locator('#backupKind').selectOption('steady');await other.locator('#backupRestore').click();
  assert.match(await other.locator('#backupStatus').innerText(),/1件追加/);
  assert.match(await other.locator('#backupSummary-steady').innerText(),/1件/);
  await other.locator('#backupRestore').click();assert.match(await other.locator('#backupStatus').innerText(),/0件追加、重複 1件/);
  assert.equal(await other.evaluate(()=>localStorage.length),1);assert.deepEqual(otherErrors,[]);
  console.log('PASS isolated actual browser synthetic history export, preview, single-category restore and duplicate rejection');
  // An explicit update with only local saved history (no unsaved recording)
  // navigates on the same origin and does not delete the stored record.
  const oldLocal=await other.evaluate(()=>localStorage.getItem('vocal-analyzer-practice-history-v1'));
  offeredRelease=nextRelease;await other.evaluate(()=>checkReleaseVersion(true));
  await other.locator('#releaseUpdateButton').click();
  await other.waitForURL(url=>url.searchParams.get('v')===nextRelease);
  assert.equal(new URL(other.url()).origin,'http://127.0.0.1:'+port);
  assert.equal(await other.evaluate(()=>localStorage.getItem('vocal-analyzer-practice-history-v1')),oldLocal);
  assert.deepEqual(otherErrors,[]);
  offeredRelease=currentRelease;
  console.log('PASS version notice only for newer manifest, throttled fetch, explicit safe same-origin reload/cancel and local history preserved');

  // Local reviewer sheet is accessible without accounts or network; the
  // only audio here is an isolated mathematical tone for the media fixture.
  const os=require('node:os'),{pathToFileURL}=require('node:url'),{renderReviewer,RESPONSE}=require('./practice-feedback-reviewer.cjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'va-reviewer-browser-')),reviewContext=await browser.newContext({acceptDownloads:true});
  try{
   const sr=16000,n=sr/2,wav=Buffer.alloc(44+n*2);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
   wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sr,24);wav.writeUInt32LE(sr*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(n*2,40);
   for(let i=0;i<n;i++)wav.writeInt16LE(Math.round(6000*Math.sin(2*Math.PI*220*i/sr)),44+i*2);
   const alias='Q-111111111111',tag='a'.repeat(24);
   fs.writeFileSync(path.join(dir,alias+'-B.wav'),wav);
   const blind=renderReviewer({stage:'blind',tag,responseSchema:RESPONSE,cases:[{alias,task:'単音の練習、架空の試験',hasA:false,axes:[['target:center','目標との音の高さの差']]}]});
   const cue=renderReviewer({stage:'cue',tag:'b'.repeat(24),responseSchema:RESPONSE,cases:[{alias,task:'単音の練習、架空の試験',hasA:false,card:'架空の助言',guide:'計測結果は参考値',ranges:''}]});
   fs.writeFileSync(path.join(dir,'blind.html'),blind);fs.writeFileSync(path.join(dir,'cue.html'),cue);
   const rp=await reviewContext.newPage(),rErrors=[];rp.on('pageerror',e=>rErrors.push(e.message));
   await rp.route(/^https?:\/\//,r=>r.abort());
   await rp.setViewportSize({width:360,height:780});
   await rp.goto(pathToFileURL(path.join(dir,'blind.html')).href);
   await rp.locator('audio').evaluate(a=>a.load());
   await rp.waitForFunction(()=>document.querySelector('audio').readyState>=1,{},{timeout:10000});
   assert.ok((await rp.locator('audio').evaluate(a=>a.duration))>0);
   await rp.locator('#save').click();assert.match(await rp.locator('#status').innerText(),/未回答/);
   await rp.locator('input[value="judgeable"]').check();await rp.locator('input[value="target:center"]').check();
   const dl=rp.waitForEvent('download');await rp.locator('#save').click();
   const ans=JSON.parse(fs.readFileSync(await (await dl).path(),'utf8'));assert.equal(ans.schema,RESPONSE);assert.equal(ans.stage,'blind');assert.deepEqual(ans.records[0].focus,['target:center']);
   await rp.goto(pathToFileURL(path.join(dir,'cue.html')).href);assert.match(await rp.locator('section').innerText(),/架空の助言/);
   await rp.locator('input[value="needs_revision"]').check();await rp.locator('#save').click();assert.match(await rp.locator('#status').innerText(),/説明が必要/);
   await rp.locator('textarea').fill('仮の修正理由');
   const dc=rp.waitForEvent('download');await rp.locator('#save').click();const second=JSON.parse(fs.readFileSync(await (await dc).path(),'utf8'));
   assert.equal(second.records[0].judgment,'needs_revision');assert.equal(second.records[0].comment,'仮の修正理由');
   assert.equal(await rp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.deepEqual(rErrors,[]);
   console.log('PASS local offline reviewer browser: separate stages, WAV loading, incomplete response rejection, JSON download and mobile width');
  }finally{await reviewContext.close();fs.rmSync(dir,{recursive:true,force:true})}

  await driveIdentitySmoke(browser,port);
  await longRecordingSmoke(browser,port);
  console.log('PASS actual local Chromium MediaRecorder, decode, Web Audio source playback/finish, repeats, cancellation, no storage or external access');
  console.log('source starts',all.length, 'stops',await page.evaluate(()=>window.__testStops));
 }finally{if(restoredContext)await restoredContext.close();if(ctx)await ctx.close();await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
