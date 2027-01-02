'use strict';
// Isolated mobile-width UI test with explicit local WAV Files. No real
// microphone, song recording, account, storage or external requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright-core');
const crypto=require('node:crypto');
const mathMp3=require('./fixtures/song-math-mp3.json');
const longMp3=require('./fixtures/song-long-mp3-math.json'),{inflateSync}=require('node:zlib');
function mp3Fixture(name){
 const f=mathMp3.fixtures[name.replace('.mp3','')],buffer=Buffer.from(f.base64,'base64');
 assert.equal(buffer.length,f.bytes);assert.equal(crypto.createHash('sha256').update(buffer).digest('hex'),f.sha256);
 return {name,mimeType:'audio/mpeg',buffer};
}
const root=path.resolve(__dirname,'..');
const routes=new Set(['/song-practice/prep.html','/song-practice/prep.mjs','/song-practice/timeline.mjs','/song-practice/transport.mjs','/song-practice/local-assets.mjs','/song-practice/audio-lease.mjs','/song-practice/manual-timeline.mjs','/song-practice/manual-view.mjs','/song-practice/basic-demo.mjs','/song-practice/silent-recorder.mjs','/song-practice/capture-window.mjs','/song-practice/capture-window-worklet.mjs','/song-practice/live-pitch.mjs','/song-practice/midi-reference.mjs','/song-practice/phrase-reference.mjs','/song-practice/take-reference.mjs','/song-practice/trace-offset.mjs','/song-practice/reference-backup.mjs','/song-practice/take-wave.mjs','/song-practice/take-store.mjs','/song-practice/recorded-pitch.mjs','/song-practice/recorded-pitch-worker.mjs','/song-practice/recorded-pitch-view.mjs','/song-practice/recorded-clip.mjs','/song-practice/capture-level.mjs','/song-practice/recorded-comparison.mjs','/song-practice/take-backup.mjs','/song-practice/guide-recorder.mjs','/song-practice/reference-candidates.mjs','/song-practice/expression-goal.mjs','/song-practice/self-review.mjs','/song-practice/native-mp3-preview.mjs','/song-practice/native-guide-capture.mjs','/song-practice/native-take-metadata.mjs','/song-practice/native-history-view.mjs','/song-practice/favorite-sequence-view.mjs','/song-practice/native-pitch-observation.mjs','/song-practice/native-live-trace.mjs','/song-practice/native-reference-view.mjs','/song-practice/native-reference-data.mjs']);
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(routes.has(p)){res.writeHead(200,{'Content-Type':p.endsWith('.html')?'text/html; charset=utf-8':'text/javascript'});let content=fs.readFileSync(path.join(root,p.slice(1)));if(p.endsWith('prep.html')&&new URL(req.url,'http://localhost').searchParams.has('stale'))content=content.toString().replace(/data-preview-schema="[^"]*"/,'data-preview-schema="old"');res.end(content)}
 else if(p==='/'||p==='/index.html'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(fs.readFileSync(path.join(root,'index.html')))}
 else if(p==='/release-version.json'){res.writeHead(200,{'Content-Type':'application/json'});res.end(fs.readFileSync(path.join(root,'release-version.json')))}
 else if(p==='/song-practice/preview-version.json'){res.writeHead(200,{'Content-Type':'application/json'});res.end(fs.readFileSync(path.join(root,'song-practice/preview-version.json')))}
 else{res.writeHead(404);res.end()}
});
function wav(name,seconds,hz){
 const rate=48000,n=Math.round(rate*seconds),b=Buffer.alloc(44+n*2);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);
 b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(800*Math.sin(2*Math.PI*hz*i/rate)),44+i*2);
 return {name,mimeType:'audio/wav',buffer:b};
}
(async()=>{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
  const context=await browser.newContext({viewport:{width:320,height:720}}),page=await context.newPage(),origin='http://127.0.0.1:'+server.address().port,errors=[],blocked=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await page.addInitScript(()=>{
   window.__audioEvents={contexts:0,starts:0,stops:0,gains:[],startArgs:[],stopArgs:[]};
   // Record only timing/termination metadata for a strict-capture failure,
   // never PCM samples or user audio. The app retains its own message handler.
   window.__captureTestTrace=[];window.__captureTestContexts=[];
   const NativeWorklet=window.AudioWorkletNode;
   window.AudioWorkletNode=class extends NativeWorklet{
    constructor(...a){super(...a);const plan=a[2]?.processorOptions,diag={planned:plan?.frames??null,first:plan?.contextStartFrame??null,received:0,last:null,reason:null};window.__captureTestTrace.push(diag);window.__captureTestContexts.push(a[0]);
     this.port.addEventListener('message',e=>{const m=e.data;if(m?.type==='samples'){diag.received+=m.samples?.length??0;diag.last=m.frame}else if(m?.type==='done')diag.reason=m.reason});
    }
   };
   const Native=window.AudioContext;
   window.AudioContext=class extends Native{
    constructor(...a){super(...a);window.__audioEvents.contexts++}
    createBufferSource(){const s=super.createBufferSource(),start=s.start.bind(s),stop=s.stop.bind(s);s.start=(...a)=>{window.__audioEvents.starts++;window.__audioEvents.startArgs.push(a);return start(...a)};s.stop=(...a)=>{window.__audioEvents.stops++;window.__audioEvents.stopArgs.push(a);return stop(...a)};return s}
    createGain(){const g=super.createGain(),set=g.gain.setValueAtTime.bind(g.gain);g.gain.setValueAtTime=(v,t)=>{window.__audioEvents.gains.push(v);return set(v,t)};return g}
   };
  });
  await page.goto(origin+'/song-practice/prep.html');
  const $=id=>page.locator('#'+id),visible=async(id,expected)=>assert.equal(await $(id).isVisible(),expected);
  const events=()=>page.evaluate(()=>window.__audioEvents);
  assert.equal((await events()).contexts,0);await visible('controls',false);await visible('playSection',false);
  assert.match(await $('practiceEntry').textContent(),/練習方法を選ぶ.*別のプレイヤー.*手元のMP3.*音源なし.*詳しい音源準備/s);
  await $('goToSavedTakes').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'historyHubStart');
  assert.equal(await $('nativeMp3Setup').evaluate(e=>e.open),false);
  assert.equal(await $('nativeHistoryPanel').isVisible(),true);assert.equal(await $('openArchive').isVisible(),true);
  await $('goToPracticeEntry').click();assert.equal(await page.evaluate(()=>document.activeElement.id),'importHeading');
  assert.equal((await events()).contexts,0);assert.equal((await events()).starts,0);
  await $('ownSource').locator('summary').click();
  await $('mixFile').setInputFiles(wav('fixture-mix.wav',.8,137));
  assert.equal((await events()).contexts,0);await visible('controls',false);
  await $('load').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('準備ができました'));
  assert.equal((await events()).starts,0);await visible('controls',true);await visible('playSection',true);
  assert.match(await $('tracks').textContent(),/fixture-mix/);
  assert.equal(await $('rangeEnd').inputValue(),'0.8');
  await $('rangeStart').fill('0.7');await $('rangeEnd').fill('0.6');await $('play').click();
  assert.match(await $('playStatus').textContent(),/範囲を確認/);assert.equal((await events()).starts,0);
  await $('rangeStart').fill('0.1');await $('rangeEnd').fill('0.7');await $('loop').check();await $('play').click();
  await page.waitForFunction(()=>window.__audioEvents.starts===1);
  await $('stop').click();assert.match(await $('position').textContent(),/停止中/);
  // A two-track request without explicit common origin must preserve mix.
  await $('sourceMode').selectOption('separate');await visible('separateFields',true);
  await $('accompanimentFile').setInputFiles(wav('fixture-accomp.wav',.9,157));
  await $('vocalFile').setInputFiles(wav('fixture-voice.wav',.6,241));
  await $('load').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('同じ時刻'));
  assert.match(await $('tracks').textContent(),/fixture-mix/);
  await $('commonOrigin').check();await $('load').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('準備ができました'));
  assert.match(await $('tracks').textContent(),/fixture-accomp/);assert.match(await $('tracks').textContent(),/fixture-voice/);
  const preparedEnd=Number(await $('rangeEnd').inputValue());
  // Real decode can round down by a sample when resampling. The UI floors
  // to milliseconds so the default end never exceeds the available buffer.
  assert.ok(preparedEnd>=.599&&preparedEnd<=.6);assert.equal((await events()).starts,1);
  // Explicit volume change before playback, then independent track starts.
  await page.locator('input[data-track-id="vocal"]').evaluate(el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}))});
  await $('loop').check();await $('play').click();await page.waitForFunction(()=>window.__audioEvents.starts===3);assert((await events()).gains.includes(0));
  await $('stop').click();assert.equal(await $('stop').isDisabled(),true);
  // Invalid replacement must not destroy the previous audio/volume.
  await $('sourceMode').selectOption('mix');
  await $('mixFile').setInputFiles({name:'malformed.wav',mimeType:'audio/wav',buffer:Buffer.alloc(44)});
  await $('load').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('読み込めません'));
  assert.match(await $('tracks').textContent(),/fixture-accomp/);assert.equal(await page.locator('input[data-track-id="vocal"]').inputValue(),'0');
  assert.equal((await events()).starts,3);
  // A second page runs the actual basic-practice recording handler. Use
  // a local mathematical MediaStream, not a real microphone.
  const base=await context.newPage();
  base.on('pageerror',e=>errors.push(e.message));
  await base.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await base.addInitScript(()=>{
   window.__micCalls=0;window.__micDenied=false;
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
    window.__micCalls++;
    if(window.__micDenied)throw new DOMException('fixture denied','NotAllowedError');
    if(window.__syntheticContext)await window.__syntheticContext.close();
    const ac=new AudioContext(),osc=ac.createOscillator(),gain=ac.createGain(),dest=ac.createMediaStreamDestination();
    osc.frequency.value=220;gain.gain.value=.12;osc.connect(gain);gain.connect(dest);osc.start();await ac.resume();
    window.__syntheticContext=ac;return dest.stream;
   }});
  });
  await base.goto(origin+'/');
  assert.equal(await base.locator('#openSongPractice').getAttribute('target'),'_blank');
  assert.equal(await base.locator('#openSongPractice').getAttribute('rel'),'noopener noreferrer');
  assert.equal(await $('openBasicPractice').getAttribute('target'),'_blank');
  const noLease=()=>page.waitForFunction(async()=>!(await navigator.locks.query()).held.some(l=>l.name==='vocal-analyzer-audio-v1'));
  // Preview playing blocks basic capture before requesting a microphone.
  await $('play').click();await page.waitForFunction(()=>window.__audioEvents.starts===5);
  await $('openBasicPractice').click();assert.match(await $('openBasicPracticeStatus').textContent(),/終えてから/);
  await base.locator('#quickStart').click();await base.waitForFunction(()=>document.getElementById('quickStatus').textContent.includes('別のタブ'));
  assert.equal(await base.evaluate(()=>window.__micCalls),0);
  await $('stop').click();await noLease();
  // Basic capture owns the same lock. Preview cannot play until capture
  // stops; a blocked request is never queued to auto-start afterward.
  await base.locator('#quickStart').click();await base.waitForFunction(()=>running);
  await base.locator('#openSongPractice').click();assert.match(await base.locator('#openSongPracticeStatus').textContent(),/終えてから/);assert.equal(await base.evaluate(()=>running),true);
  assert.equal(await base.evaluate(()=>window.__micCalls),1);
  await $('play').click();await page.waitForFunction(()=>document.getElementById('playStatus').textContent.includes('別のタブ'));
  assert.equal((await events()).starts,5);
  await base.waitForTimeout(250);await base.locator('#quickStop').click();
  await base.waitForFunction(()=>!running&&recordedBlob&&rec===null);await noLease();
  assert.equal((await events()).starts,5); // no auto-retry
  const old=await base.evaluate(()=>{window.__oldRecording=recordedBlob;return sessionId});
  await $('play').click();await page.waitForFunction(()=>window.__audioEvents.starts===7);
  await base.locator('#quickStart').click();await base.waitForFunction(()=>document.getElementById('quickStatus').textContent.includes('別のタブ'));
  assert.equal(await base.evaluate(()=>recordedBlob===window.__oldRecording),true);
  assert.equal(await base.evaluate(()=>sessionId),old);
  assert.equal(await base.evaluate(()=>window.__micCalls),1);
  await $('stop').click();await noLease();
  await base.evaluate(()=>window.__micDenied=true);await base.locator('#quickStart').click();
  await base.waitForFunction(()=>window.__micCalls===2&&!document.getElementById('start').disabled);await noLease();
  assert.equal(await base.evaluate(()=>recordedBlob===window.__oldRecording),true);
  // Natural ending must return the lease even when the preview is on
  // another tab; a later basic acquisition can proceed.
  await $('loop').uncheck();await $('rangeStart').fill('0');await $('rangeEnd').fill('0.2');await $('play').click();
  await page.waitForFunction(()=>window.__audioEvents.starts===9);await noLease();
  await base.evaluate(()=>window.__micDenied=false);await base.locator('#quickStart').click();await base.waitForFunction(()=>running);
  await base.locator('#quickStop').click();await base.waitForFunction(()=>!running&&rec===null);await noLease();
  await base.evaluate(()=>window.__syntheticContext?.close());
  const baseSession=await base.evaluate(()=>{window.__modeLinkBlob=recordedBlob;return sessionId});
  const songTabEvent=context.waitForEvent('page');await base.locator('#openSongPractice').click();
  const songTab=await songTabEvent;await songTab.waitForLoadState('domcontentloaded');await songTab.locator('#loadDemo').waitFor();
  assert.equal(new URL(songTab.url()).pathname,'/song-practice/prep.html');assert.equal(await songTab.locator('#referenceSection').isVisible(),false);
  assert.equal(await songTab.evaluate(()=>window.opener),null);
  assert.equal(await base.evaluate(()=>recordedBlob===window.__modeLinkBlob),true);assert.equal(await base.evaluate(()=>sessionId),baseSession);
  await songTab.close();await base.close();

  // The native MP3 decoder receives actual locally encoded mathematical
  // signals, not fake frame payloads. Test CBR and VBR / MPEG2, mono/stereo.
  for(const [name,args] of [['cbr.mp3',['-b:a','128k','-ar','44100','-ac','2']],['vbr.mp3',['-q:a','4','-ar','22050','-ac','1']]]){
   await $('mixFile').setInputFiles(mp3Fixture(name));await $('load').click();
   await page.waitForFunction(()=>/準備ができました|読み込めません/.test(document.querySelector('#status').textContent));
   assert.match(await $('status').textContent(),/準備ができました/);
   assert.match(await $('tracks').textContent(),new RegExp(name.replace('.','\\.')));
   const end=Number(await $('rangeEnd').inputValue());assert.ok(end>=1.1&&end<=1.35,end);
  }
  // Manual reference data: fixed voices, exact crossing, phrase sync,
  // invalid edits do not replace prior data. Only user-entered math targets.
  await visible('referenceSection',true);
  await $('referenceEditor').locator(':scope > summary').click();
  async function entry(part,start,end,midi){
   await $('editPart').selectOption(part);await $('noteStart').fill(start);await $('noteEnd').fill(end);await $('notePitch').selectOption(midi);await $('addNote').click();
  }
  await entry('lead','0','0.3','69');await entry('upper','0','0.3','72');
  await entry('lead','0.3','0.8','72');await entry('upper','0.3','0.8','69');
  assert.equal(await page.locator('#pitchChart [data-part]').count(),4);
  await $('targetPart').selectOption('upper');
  assert.equal(await page.locator('#pitchChart [data-part="upper"][data-selected="true"]').count(),2);
  assert.equal(await page.locator('#pitchChart [data-part="lead"][data-selected="false"]').count(),2);
  await $('onlySelectedPart').check();
  assert.equal(await page.locator('#pitchChart [data-part="upper"]').count(),2);
  assert.equal(await page.locator('#pitchChart [data-part="lead"]').count(),0);
  assert.match(await $('partLegend').textContent(),/上ハモ/);assert.match(await $('manualRows').textContent(),/主旋律/);
  await $('onlySelectedPart').uncheck();assert.equal(await page.locator('#pitchChart [data-part]').count(),4);
  await entry('upper','0.1','0.4','70');assert.match(await $('manualStatus').textContent(),/重なって/);
  assert.equal(await page.locator('#pitchChart [data-part]').count(),4);
  await $('phraseStart').fill('0.3');await $('phraseEnd').fill('0.8');await $('phraseText').fill('区間2');await $('addPhrase').click();
  await $('phraseStart').fill('0');await $('phraseEnd').fill('0.3');await $('phraseText').fill('区間1');await $('addPhrase').click();
  assert.equal(await $('phrasePickerPanel').isVisible(),true);
  const beforePicker=(await events()).starts;
  await $('phrasePicker').selectOption({label:'区間1（0.000〜0.300秒）'});
  assert.equal(await $('rangeStart').inputValue(),'0');assert.equal(await $('rangeEnd').inputValue(),'0.3');
  assert.match(await $('phrasePickerStatus').textContent(),/まだ始めていません/);
  assert.equal(await $('previousPracticePhrase').isDisabled(),true);
  await $('nextPracticePhrase').click();assert.equal(await $('rangeStart').inputValue(),'0.3');assert.equal(await $('rangeEnd').inputValue(),'0.8');
  assert.equal(await $('nextPracticePhrase').isDisabled(),true);await $('previousPracticePhrase').click();
  assert.equal(await $('rangeStart').inputValue(),'0');assert.equal(await $('rangeEnd').inputValue(),'0.3');
  assert.equal((await events()).starts,beforePicker);

  await $('rangeStart').fill('0.35');await $('rangeEnd').fill('0.7');await $('loop').check();await $('play').click();
  await page.waitForFunction(()=>document.querySelector('#currentPhrase').textContent==='フレーズ：区間2');
  assert.equal(await $('currentTarget').textContent(),'上ハモ：A4');assert.equal(await $('phrasePicker').isDisabled(),true);assert.equal(await page.locator('#pitchChart [data-cursor]').getAttribute('visibility'),'visible');
  const hideSongPage=()=>page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden});
  await hideSongPage();await noLease();assert.equal(await $('stop').isDisabled(),true);
  assert.match(await $('playStatus').textContent(),/画面を離れたため再生を止め/);
  assert.equal(await page.locator('#pitchChart [data-cursor]').getAttribute('visibility'),'hidden');
  assert.equal(await page.locator('#pitchChart [data-part]').count(),2);assert.equal(await $('manualRows').locator('li').count(),6);
  const afterHide=await events();
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.querySelector('#play').click();delete document.hidden});
  assert.equal((await events()).starts,afterHide.starts);await noLease();
  // Hide in the same task as the click, while audio-lock acquisition is pending.
  await page.evaluate(()=>{document.querySelector('#play').click();Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden});
  await noLease();assert.equal((await events()).starts,afterHide.starts);
  assert.equal(await $('stop').isDisabled(),true);
  // A refused replacement keeps the selected voice and all annotations.
  await $('mixFile').setInputFiles(wav('replacement.wav',.9,137));
  page.once('dialog',dialog=>dialog.dismiss());await $('load').click();
  assert.equal(await page.locator('#pitchChart [data-part]').count(),2);assert.equal(await $('manualRows').locator('li').count(),6);assert.equal(await $('targetPart').inputValue(),'upper');
  await $('mixFile').setInputFiles({name:'bad.wav',mimeType:'audio/wav',buffer:Buffer.alloc(44)});
  page.once('dialog',dialog=>dialog.accept());await $('load').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('読み込めません'));
  assert.equal(await page.locator('#pitchChart [data-part]').count(),2);assert.equal(await $('manualRows').locator('li').count(),6);
  page.once('dialog',dialog=>dialog.accept());
  await $('clear').click();await visible('controls',false);await visible('playSection',false);assert.match(await $('readyText').textContent(),/ありません/);
  const beforeDemo=(await events()).starts;
  await $('loadDemo').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('サンプルの準備ができました'));
  assert.equal((await events()).starts,beforeDemo);assert.equal(await $('ownSource').evaluate(el=>el.open),false);
  assert.match(await $('tracks').textContent(),/上ハモの見本音/);assert.match(await $('tracks').textContent(),/主旋律の見本音/);
  assert.equal(await page.locator('#pitchChart [data-part]').count(),4);await visible('demoActions',true);assert.match(await $('demoPracticeTip').textContent(),/見本音だけを聞いてから2つの見本音/);
  await $('targetPart').selectOption('upper');await $('demoSolo').click();
  assert.equal(await page.locator('input[data-track-id="vocal"]').inputValue(),'0');
  assert.equal(await page.locator('input[data-track-id="accompaniment"]').inputValue(),'100');
  assert.equal((await events()).starts,beforeDemo);
  await $('rangeStart').fill('1.1');await $('rangeEnd').fill('1.6');await $('loop').check();await $('play').click();
  await page.waitForFunction(()=>document.querySelector('#currentTarget').textContent==='上ハモ：C4');
  assert.match(await $('currentPhrase').textContent(),/音を伸ばす/);await $('stop').click();
  await $('targetPart').selectOption('lower');await $('demoSolo').click();
  assert.match(await $('playStatus').textContent(),/下ハモの見本音はありません/);
  await $('demoBoth').click();assert.equal(await page.locator('input[data-track-id="vocal"]').inputValue(),'100');
  // A refused demo replacement preserves the existing target and volume.
  page.once('dialog',dialog=>dialog.dismiss());await $('loadDemo').click();
  assert.equal(await $('targetPart').inputValue(),'lower');
  await $('ownSource').locator('summary').click();await $('mixFile').setInputFiles(wav('after-demo.wav',.9,137));
  page.once('dialog',dialog=>dialog.accept());await $('load').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('音源の準備ができました'));
  await visible('demoActions',false);assert.equal(await page.locator('#pitchChart [data-part]').count(),0);
  assert.equal(await $('targetPart').inputValue(),'lead');
  // External player mode requires no source file. It is a local time
  // window, not an inferred transcription of any song.
  await $('externalSetup').locator('summary').click();await $('externalStart').fill('32');await $('externalLength').fill('2');
  await $('externalSongLabel').fill(' 数学曲A ');
  await $('prepareExternal').click();assert.match(await $('readyText').textContent(),/曲名：数学曲A.*32〜34秒/);
  assert.equal(await $('externalSongLabel').inputValue(),'数学曲A');
  await $('externalSongLabel').fill('数学曲B（準備前の入力）');
  assert.match(await $('recordSelectionSummary').textContent(),/曲名：数学曲A/);
  assert.equal(await $('goToRange').isVisible(),true);await $('goToRange').click();
  assert.match(await $('rangeSummary').textContent(),/32.000〜34.000秒/);
  assert.match(await $('recordSelectionSummary').textContent(),/主旋律・32.000〜34.000秒/);
  await $('rangeEnd').fill('1.5');assert.match(await $('recordSelectionSummary').textContent(),/32.000〜33.500秒/);
  await $('rangeEnd').fill('0');assert.match(await $('recordSelectionSummary').textContent(),/練習範囲が決まっていません/);
  await $('rangeEnd').fill('2');assert.match(await $('recordModeGuide').textContent(),/別プレイヤー/);

  assert.equal(await $('play').isDisabled(),true);assert.equal(await page.locator('#pitchChart [data-part]').count(),0);
  await $('referenceEditor').locator(':scope > summary').click();
  await entry('lead','0','2','57');
  await $('phraseStart').fill('0');await $('phraseEnd').fill('2');await $('phraseText').fill('数学単音の持続');await $('addPhrase').click();
  // Native Web Audio MediaStream from a local oscillator. No physical mic.
  await page.evaluate(()=>{
   window.__songMicCalls=0;window.__songMicDeny=false;window.__songMicDeferred=false;
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
    window.__songMicCalls++;
    if(window.__songMicDeny)throw new DOMException('fixture denied','NotAllowedError');
    const create=async()=>{
     const ac=new AudioContext(),osc=ac.createOscillator(),gain=ac.createGain(),dest=ac.createMediaStreamDestination();
     osc.frequency.value=window.__songMicHz??220;gain.gain.value=.12;osc.connect(gain);gain.connect(dest);osc.start();await ac.resume();
     window.__songInputContext=ac;window.__songStream=dest.stream;return dest.stream;
    };
    if(window.__songMicDeferred)return new Promise(resolve=>window.__grantSongMic=()=>create().then(resolve));
    return create();
   }});
  });
  const startsBeforeCapture=(await events()).starts;
  await $('recordSong').click();await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.startsWith('録音中'));
  await page.waitForFunction(()=>document.querySelectorAll('#pitchChart [data-input-hz]').length>0);
  await page.waitForFunction(()=>document.querySelector('#recordInputLevel').value>0&&document.querySelector('#recordInputProgress').value>0);
  assert.equal(await $('recordLevelPanel').isVisible(),true);assert.match(await $('recordLevelText').textContent(),/入力あり/);
  assert.match(await $('recordElapsed').textContent(),/2.0秒/);
  assert.match(await $('livePitchText').textContent(),/A3/);
  assert.match(await $('currentPhrase').textContent(),/数学単音の持続/);
  assert.equal(await $('targetPart').isDisabled(),true);
  assert.equal(await $('prepareExternal').isDisabled(),true);
  assert.equal(await page.evaluate(async()=>navigator.locks.request('vocal-analyzer-audio-v1',{ifAvailable:true},l=>!!l)),false);
  await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.includes('録音が終わりました'));
  assert.equal(await $('recordLevelPanel').isVisible(),false);
  assert.equal(await $('recordInputLevel').evaluate(e=>e.value),0);assert.equal(await $('recordInputProgress').evaluate(e=>e.value),0);
  assert.equal(await page.evaluate(()=>window.__songStream.getAudioTracks()[0].readyState),'ended');
  await noLease();assert.equal(await $('listenTake').isDisabled(),false);
  assert.equal((await events()).starts,startsBeforeCapture); // capture has no BufferSource monitor
  const points=await page.locator('#pitchChart [data-input-hz]').count();assert.ok(points>5);
  assert.match(await $('takeStatus').textContent(),/2\.00秒/);
  // Separate offline worker: actual captured mathematical tone, no new
  // microphone call, no change to live trace or original audio.
  await $('recordedPitchPanel').locator(':scope > summary').click();
  await $('analyzeRecordedPitch').click();
  await page.waitForFunction(()=>document.querySelector('#recordedPitchStatus').textContent.includes('調べました'));
  assert.equal(await $('recordedPitchChart').isVisible(),true);
  const offlineN=Number(await $('recordedPitchChart').getAttribute('data-detected')),offlineTotal=Number(await $('recordedPitchChart').getAttribute('data-total'));
  assert.ok(offlineN>170&&offlineTotal>=199&&offlineTotal<=201);
  assert.ok(await page.locator('#recordedPitchChart [data-recorded-target]').count()>0);
  assert.equal(await page.locator('#pitchChart [data-input-hz]').count(),points);
  assert.match(await $('recordedPitchCounts').textContent(),/歌の上手さではありません/);
  assert.equal(await $('analyzeRecordedPitch').isDisabled(),true);
  await noLease();
  // A tap selects a local PCM window without playing; interval start/stop
  // are verified from real BufferSource arguments, not only status text.
  await $('recordedPitchChart').scrollIntoViewIfNeeded();
  const tap=await $('recordedPitchChart').evaluate(el=>{const p=new DOMPoint(161,75).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y};});
  const beforeClipStarts=(await events()).starts;await page.mouse.click(tap.x,tap.y);
  assert.equal((await events()).starts,beforeClipStarts);
  assert.ok(Math.abs(Number(await $('recordedClipStart').inputValue())-.5)<.02);
  assert.ok(Math.abs(Number(await $('recordedClipEnd').inputValue())-1.5)<.02);
  assert.equal(await page.locator('#recordedPitchChart [data-recorded-clip]').count(),1);
  await $('recordedClipStart').fill('1.9');await $('recordedClipEnd').fill('1.0');await $('listenRecordedClip').click();
  assert.match(await $('recordedClipStatus').textContent(),/範囲を指定/);assert.equal((await events()).starts,beforeClipStarts);
  await $('recordedClipStart').fill('0.25');await $('recordedClipEnd').fill('1.25');await $('listenRecordedClip').click();
  await page.waitForFunction(()=>document.querySelector('#recordedClipStatus').textContent.includes('再生中'));
  const clipEvents=await events(),lastStart=clipEvents.startArgs.at(-1),lastStop=clipEvents.stopArgs.at(-1);
  assert.equal(lastStart[1],.25);assert.ok(Math.abs(lastStop[0]-lastStart[0]-1)<1e-8);
  await $('stopRecordedClip').click();await noLease();
  assert.equal(await page.locator('#pitchChart [data-input-hz]').count(),points);
  assert.match(await $('finishTakePanel').textContent(),/終えて大丈夫/);
  await $('openSaveTake').click();assert.equal(await $('saveTakePanel').evaluate(e=>e.open),true);
  await $('nextPractice').click();assert.equal(await $('listenTake').isDisabled(),false);
  assert.equal(await $('saveTakePanel').evaluate(e=>e.open),true);
  await $('saveTakePanel').locator('summary').click();
  await $('listenTake').click();await page.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('再生中'));
  await hideSongPage();await noLease();assert.equal(await $('stopTake').isDisabled(),true);
  assert.match(await $('takeStatus').textContent(),/画面を離れたため再生を止め/);
  assert.equal(await page.locator('#pitchChart [data-input-hz]').count(),points);
  // A manual preview version check sends only a fixed manifest GET; no
  // automatic update and no change to the current unsaved recording.
  await $('previewUpdatePanel').locator('summary').click();
  await $('checkPreviewVersion').click();
  await page.waitForFunction(()=>document.querySelector('#previewUpdateStatus').textContent==='現在の画面は最新版です。');
  assert.equal(await $('applyPreviewUpdate').isVisible(),false);
  const manifestPattern='**/song-practice/preview-version.json?*';
  let manifestPayload={version:'https://example.invalid/'},manifestRequests=0;
  const manifestRoute=async r=>{
   const req=r.request(),u=new URL(req.url());manifestRequests++;
   assert.equal(req.method(),'GET');assert.deepEqual(Array.from(u.searchParams.keys()),['check']);
   assert.match(u.searchParams.get('check'),/^\d+$/);assert.equal(req.postData(),null);assert.equal(req.headers().referer,undefined);
   await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(manifestPayload)});
  };
  await page.route(manifestPattern,manifestRoute);
  await $('checkPreviewVersion').click();
  await page.waitForFunction(()=>document.querySelector('#previewUpdateStatus').textContent.includes('確認できませんでした'));
  assert.equal(await $('applyPreviewUpdate').isVisible(),false);
  manifestPayload={version:'20991231-2359-a',url:'https://example.invalid/'};
  await $('checkPreviewVersion').click();await page.waitForFunction(()=>!document.querySelector('#checkPreviewVersion').disabled);
  assert.equal(await $('applyPreviewUpdate').isVisible(),false);
  manifestPayload={version:'20991231-2359-a'};
  await $('checkPreviewVersion').click();await $('applyPreviewUpdate').waitFor({state:'visible'});
  await $('listenTake').click();await page.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('再生中'));
  assert.equal(await $('checkPreviewVersion').isDisabled(),true);assert.equal(await $('applyPreviewUpdate').isDisabled(),true);
  await $('stopTake').click();await noLease();
  const oldUrl=page.url();page.once('dialog',d=>d.dismiss());await $('applyPreviewUpdate').click();
  assert.equal(page.url(),oldUrl);assert.equal(await page.locator('#pitchChart [data-input-hz]').count(),points);
  assert.equal(manifestRequests,3);await page.unroute(manifestPattern,manifestRoute);
  await $('previewUpdatePanel').locator('summary').click();
  await page.evaluate(async()=>{await window.__songInputContext.close();window.__songMicDeny=true});
  await $('recordSong').click();await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.includes('許可が得られません'));
  assert.equal(await $('listenTake').isDisabled(),false);await noLease();
  assert.equal(await page.locator('#pitchChart [data-input-hz]').count(),points);
  // Cancel permission wait; a later grant cannot activate an obsolete capture.
  await page.evaluate(()=>{window.__songMicDeny=false;window.__songMicDeferred=true});
  await $('recordSong').click();await page.waitForFunction(()=>typeof window.__grantSongMic==='function');
  await $('cancelRecord').click();await noLease();await page.evaluate(()=>window.__grantSongMic());
  await page.waitForFunction(()=>window.__songStream.getAudioTracks()[0].readyState==='ended');
  assert.equal(await $('listenTake').isDisabled(),false);assert.equal(await page.locator('#pitchChart [data-input-hz]').count(),points);
  await page.evaluate(async()=>{await window.__songInputContext.close();window.__songMicDeferred=false});
  // Locally selected MIDI with exact mathematical held-note data; no
  // song, network or automatic voice assignment.
  const head=Buffer.alloc(14),track=Buffer.from([0,0x90,60,100,0x8f,0x00,60,0,0,255,47,0]),chunk=Buffer.alloc(8);
  head.write('MThd');head.writeUInt32BE(6,4);head.writeUInt16BE(1,10);head.writeUInt16BE(480,12);
  chunk.write('MTrk');chunk.writeUInt32BE(track.length,4);
  await $('midiEditor').locator(':scope > summary').click();
  assert.equal(await $('midiOffset').inputValue(),'32');
  await $('midiFile').setInputFiles({name:'math-reference.mid',mimeType:'audio/midi',buffer:Buffer.concat([head,chunk,track])});
  await $('readMidi').click();await page.waitForFunction(()=>document.querySelector('#midiStatus').textContent.includes('トラックを選んで'));
  await $('midiLane').selectOption('0:0');await $('midiOffset').fill('0');await $('midiPart').selectOption('upper');
  await $('applyMidi').click();assert.match(await $('midiStatus').textContent(),/1音を登録/);
  assert.equal(await page.locator('#pitchChart [data-part="upper"]').count(),1);
  assert.equal(await page.locator('#pitchChart [data-part="lead"]').count(),1);
  assert.equal(await $('listenTake').isDisabled(),false);
  // Bad or refused MIDI must not mutate established reference notes.
  await $('midiPart').selectOption('lead');page.once('dialog',dialog=>dialog.dismiss());await $('applyMidi').click();
  assert.equal(await page.locator('#pitchChart [data-part="lead"][data-midi="57"]').count(),1);
  await $('midiFile').setInputFiles({name:'broken.mid',mimeType:'audio/midi',buffer:Buffer.alloc(30)});
  await $('readMidi').click();await page.waitForFunction(()=>document.querySelector('#midiStatus').textContent.includes('確認できません'));
  assert.equal(await $('applyMidi').isDisabled(),true);
  assert.equal(await page.locator('#pitchChart [data-part]').count(),2);
  // User-selected timed text: clip origin, replace confirmation, order,
  // and visible previous/current/next cue during a new local capture.
  await $('phraseFileEditor').locator(':scope > summary').click();
  assert.equal(await $('phraseOffset').inputValue(),'32');
  await $('phraseFile').setInputFiles({name:'math-cues.lrc',mimeType:'text/plain',buffer:Buffer.from('[00:31.500]区間A\n[00:32.500]区間B\n[00:33.500]区間C')});
  page.once('dialog',dialog=>dialog.dismiss());await $('importPhrases').click();
  await page.waitForFunction(()=>document.querySelector('#phraseFileStatus').textContent.includes('中止'));
  assert.match(await $('manualRows').textContent(),/数学単音の持続/);
  page.once('dialog',dialog=>dialog.accept());await $('importPhrases').click();
  await page.waitForFunction(()=>document.querySelector('#phraseFileStatus').textContent.includes('3フレーズ'));
  assert.equal(await $('listenTake').isDisabled(),false);
  assert.equal(await page.locator('#pitchChart [data-part]').count(),2);
  assert.match(await $('phraseFileStatus').textContent(),/終了時刻がない/);
  assert.match(await $('phrasePicker').textContent(),/区間B（32\.500〜33\.500秒）/);
  await $('recordSong').click();await page.waitForFunction(()=>document.querySelector('#currentPhrase').textContent==='フレーズ：区間A');
  assert.equal(await $('nextPhrase').textContent(),'次：区間B');assert.equal(await $('phrasePicker').isDisabled(),true);
  await page.waitForFunction(()=>document.querySelector('#currentPhrase').textContent==='フレーズ：区間B');
  assert.equal(await $('previousPhrase').textContent(),'前：区間A');assert.equal(await $('nextPhrase').textContent(),'次：区間C');
  await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.includes('録音が終わりました'));await noLease();
  await page.evaluate(async()=>window.__songInputContext.close());
  await $('phraseFile').setInputFiles({name:'bad.lrc',mimeType:'text/plain',buffer:Buffer.from('no timestamps')});
  await $('importPhrases').click();await page.waitForFunction(()=>document.querySelector('#phraseFileStatus').textContent.includes('時刻付き'));
  assert.match(await $('manualRows').textContent(),/区間C/);assert.equal(await $('listenTake').isDisabled(),false);
  // Second take under the same reference, differing mathematical pitch.
  // Old take remains available; visual overlay is explicit, not a score.
  assert.equal(await $('recordedPitchChart').isVisible(),false);assert.equal(await $('recordedPitchChart').getAttribute('data-detected'),null);
  assert.equal(await $('analyzeRecordedPitch').isDisabled(),false);
  assert.equal(await $('listenPrevious').isDisabled(),false);
  assert.equal(await $('compareTake').isDisabled(),true); // preceding take used changed phrase reference
  if(!await $('recordedPitchPanel').evaluate(e=>e.open))await $('recordedPitchPanel').locator(':scope > summary').click();
  await page.evaluate(()=>window.__songMicHz=261.625565);
  await $('recordSong').click();
  await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.includes('録音が終わりました'));
  await noLease();assert.equal(await $('compareTake').isDisabled(),false);
  assert.equal(await page.locator('#pitchChart [data-previous-hz]').count(),0);
  await $('compareTake').check();
  assert.ok(await page.locator('#pitchChart [data-previous-hz]').count()>5);
  const earlier=Number(await page.locator('#pitchChart [data-previous-hz]').first().getAttribute('data-previous-hz')),
   latest=Number(await page.locator('#pitchChart [data-input-hz]').first().getAttribute('data-input-hz'));
  assert.ok(Math.abs(earlier-220)<2);assert.ok(Math.abs(latest-261.625565)<2);
  await $('analyzeRecordedPitch').click();await page.waitForFunction(()=>document.querySelector('#recordedPitchStatus').textContent.includes('調べました'));
  assert.equal(await $('compareRecordedPitch').isDisabled(),false);
  await $('compareRecordedPitch').click();await page.waitForFunction(()=>document.querySelector('#recordedPitchChart').dataset.previousDetected);
  assert.ok(Number(await $('recordedPitchChart').getAttribute('data-previous-detected'))>170);
  assert.ok(await page.locator('#recordedPitchChart [data-recorded-previous]').count()>170);
  assert.ok(await page.locator('#recordedPitchChart [data-recorded-current]').count()>170);
  assert.match(await $('recordedCompareStatus').textContent(),/上達や歌唱力は判定しません/);
  await $('hideRecordedCompare').click();assert.equal(await page.locator('#recordedPitchChart [data-recorded-previous]').count(),0);
  await $('compareRecordedPitch').click();await page.waitForFunction(()=>document.querySelector('#recordedPitchChart').dataset.previousDetected);
  await $('hideRecordedCompare').click();
  await noLease();
  // Download only the selected take; decode the WAV header and verify the
  // respective independent mathematical input frequency, not the reference.
  await $('saveTakePanel').locator('summary').click();
  const takeWave=async(id,which,expectedHz)=>{
   const event=page.waitForEvent('download');await $(id).click();const d=await event,b=fs.readFileSync(await d.path());
   assert.equal(d.suggestedFilename(),'vocal-analyzer-'+which+'-take.wav');
   assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.readUInt16LE(20),1);assert.equal(b.readUInt16LE(22),1);
   const rate=b.readUInt32LE(24),len=b.readUInt32LE(40)/2;
   assert.equal(b.length,44+len*2);assert.equal(len,rate*2);
   let crossings=0;for(let j=Math.floor(rate*.5)+1;j<Math.floor(rate*1.5);j++){if(b.readInt16LE(44+2*(j-1))<=0&&b.readInt16LE(44+2*j)>0)crossings++}
   assert.ok(Math.abs(crossings-expectedHz)<3,'WAV zero-crossing frequency: '+crossings);return b;
  };
  const currentWav=await takeWave('saveCurrentWave','current',261.625565);
  const previousWav=await takeWave('savePreviousWave','previous',220);
  assert.notDeepEqual(currentWav,previousWav);assert.deepEqual(await takeWave('saveCurrentWave','current',261.625565),currentWav);
  assert.ok(await page.locator('#pitchChart [data-previous-hz]').count()>5);
  assert.equal(await $('listenTake').isDisabled(),false);await noLease();
  await $('traceOffsetPanel').locator('summary').click();
  const initial=Number(await page.locator('#pitchChart [data-input-hz]').first().getAttribute('cx'));
  await $('traceOffset').evaluate(el=>{el.value='300';el.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.match(await $('traceOffsetText').textContent(),/0.3秒後/);
  assert.ok(Number(await page.locator('#pitchChart [data-input-hz]').first().getAttribute('cx'))>initial);
  assert.equal(await $('compareTake').isDisabled(),true);assert.equal(await page.locator('#pitchChart [data-previous-hz]').count(),0);
  await $('resetTraceOffset').click();assert.equal(await $('traceOffsetText').textContent(),'調整なし');
  assert.equal(Number(await page.locator('#pitchChart [data-input-hz]').first().getAttribute('cx')),initial);
  assert.equal(await $('compareTake').isDisabled(),false);
  await $('listenPrevious').click();await page.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('前回の録音を再生中'));
  await $('listenTake').click();await page.waitForFunction(()=>/今回の録音を再生中|再生できません/.test(document.querySelector('#takeStatus').textContent));
  assert.match(await $('takeStatus').textContent(),/今回の録音を再生中/);
  await $('stopTake').click();await noLease();
  await $('targetPart').selectOption('upper');
  assert.equal(await $('compareTake').isDisabled(),true);assert.equal(await page.locator('#pitchChart [data-previous-hz]').count(),0);
  assert.equal(await $('listenPrevious').isDisabled(),false);
  await page.evaluate(async()=>window.__songInputContext.close());
  // Explicit second-stage start: permission becomes ready without
  // collecting audio, can cancel, and a direct playback -> capture
  // switch hands off the same lock without racing asynchronous release.
  await $('manualRecordStart').check();await $('recordSong').click();
  await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.includes('マイク準備完了'));
  await visible('confirmRecord',true);assert.equal(await $('confirmRecord').isDisabled(),false);
  assert.equal(await page.evaluate(()=>window.__songStream.getAudioTracks()[0].readyState),'live');
  assert.equal(await page.evaluate(async()=>navigator.locks.request('vocal-analyzer-audio-v1',{ifAvailable:true},l=>!!l)),false);
  assert.equal(await $('recordInputLevel').evaluate(e=>e.value),0);assert.equal(await $('recordInputProgress').evaluate(e=>e.value),0);
  await page.waitForTimeout(350);assert.match(await $('recordStatus').textContent(),/マイク準備完了/);
  await $('cancelRecord').click();await noLease();await visible('confirmRecord',false);
  assert.equal(await page.evaluate(()=>window.__songStream.getAudioTracks()[0].readyState),'ended');
  assert.equal(await $('listenPrevious').isDisabled(),false);
  await page.evaluate(async()=>window.__songInputContext.close());
  await $('listenPrevious').click();await page.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('前回の録音を再生中'));
  await $('recordSong').click();await page.waitForFunction(()=>/マイク準備完了|録音を開始できません|別のタブ/.test(document.querySelector('#recordStatus').textContent));
  assert.match(await $('recordStatus').textContent(),/マイク準備完了/);
  await $('confirmRecord').click();await page.waitForFunction(()=>!document.querySelector('#recordCountdown').hidden);
  await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.startsWith('録音中'));
  await page.waitForFunction(()=>/録音が終わりました|前の録音は残っています/.test(document.querySelector('#recordStatus').textContent));
  assert.match(await $('recordStatus').textContent(),/録音が終わりました/,JSON.stringify(await page.evaluate(()=>({trace:window.__captureTestTrace.at(-1),hidden:document.hidden,status:document.querySelector('#recordStatus').textContent}))));
  assert.equal(await $('listenTake').isDisabled(),false);await noLease();
  await page.evaluate(async()=>window.__songInputContext.close());
  // Explicit portable reference backup, no audio or recorded traces.
  await $('backupReferenceEditor').locator(':scope > summary').click();
  const downloaded=page.waitForEvent('download');await $('saveReferenceBackup').click();
  const download=await downloaded,backup=fs.readFileSync(await download.path()),parsed=JSON.parse(backup.toString('utf8'));
  assert.equal(download.suggestedFilename(),'vocal-analyzer-reference.json');
  assert.equal(parsed.schema,'vocal-analyzer-song-reference-v1');assert.equal(parsed.offsetMs,32000);
  assert.equal(parsed.durationMs,2000);assert.equal(parsed.kind,'external');
  assert.deepEqual(Object.keys(parsed).sort(),['durationMs','kind','offsetMs','parts','phrases','schema','selectedPart']);
  assert.equal(parsed.parts.find(p=>p.id==='lead').events[0].midi,57);
  const selectedBefore=parsed.selectedPart;
  await entry('lower','0','1','48');assert.equal(await page.locator('#pitchChart [data-part="lower"]').count(),1);
  await $('referenceBackupFile').setInputFiles({name:'math-reference.json',mimeType:'application/json',buffer:backup});
  page.once('dialog',dialog=>dialog.dismiss());await $('restoreReferenceBackup').click();
  await page.waitForFunction(()=>document.querySelector('#referenceBackupStatus').textContent.includes('中止'));
  assert.equal(await page.locator('#pitchChart [data-part="lower"]').count(),1);
  page.once('dialog',dialog=>dialog.accept());await $('restoreReferenceBackup').click();
  await page.waitForFunction(()=>document.querySelector('#referenceBackupStatus').textContent.includes('見本を読み込みました'));
  assert.equal(await page.locator('#pitchChart [data-part="lower"]').count(),0);
  assert.equal(await $('targetPart').inputValue(),selectedBefore);assert.equal(await $('listenTake').isDisabled(),false);
  parsed.offsetMs=33000;await $('referenceBackupFile').setInputFiles({name:'different.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(parsed))});
  await $('restoreReferenceBackup').click();await page.waitForFunction(()=>document.querySelector('#referenceBackupStatus').textContent.includes('一致しません'));
  assert.equal(await page.locator('#pitchChart [data-part="lead"]').count(),1);assert.equal(await $('listenTake').isDisabled(),false);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=320),true);
  // No archive storage before an explicit save or open. Save current and
  // previous independently; reload a new page without an audio source.
  assert.equal(await page.evaluate(async()=> (await indexedDB.databases()).some(x=>x.name==='vocal-analyzer-song-takes-v1')),false);
  if(!await $('saveTakePanel').evaluate(e=>e.open))await $('saveTakePanel').locator('summary').click();
  await $('archiveCurrent').click();assert.match(await $('archiveStatus').textContent(),/名前を入力/);
  await $('archiveLabel').fill('数学の今回');
  await $('archiveCurrent').click();await page.waitForFunction(()=>document.querySelector('#archiveStatus').textContent.includes('練習履歴に保存'));
  assert.equal(await $('archiveCurrent').isDisabled(),true);
  assert.equal(await $('showSavedTake').isVisible(),true);
  const beforeShowSavedStarts=(await events()).starts,beforeShowSavedMics=await page.evaluate(()=>window.__songMicCalls);
  await $('showSavedTake').click();await page.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('今回の保存した録音を表示'));
  assert.match(await page.locator('[data-archive-id]').textContent(),/数学の今回.*曲名：数学曲A/);
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.archiveAction),'listen');
  assert.equal((await events()).starts,beforeShowSavedStarts);assert.equal(await page.evaluate(()=>window.__songMicCalls),beforeShowSavedMics);

  await $('archiveLabel').fill('数学の前回');await $('archivePrevious').click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===2);
  assert.equal(await $('listenTake').isDisabled(),false);assert.equal(await $('archivePrevious').isDisabled(),true);
  const savedPage=await context.newPage(),savedErr=[];
  savedPage.on('pageerror',e=>savedErr.push(e.message));
  await savedPage.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await savedPage.goto(origin+'/song-practice/prep.html');
  await savedPage.locator('#openArchive').click();
  await savedPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===2);
  const row=savedPage.locator('[data-archive-id]').filter({hasText:'数学の前回'});
  assert.match(await row.textContent(),/曲名：数学曲A/);
  // Read-only analysis after reloading saved, original PCM. It can be
  // done before any song/recording preparation, with the recorded reference.
  await savedPage.locator('[data-archive-id]').filter({hasText:'数学の今回'}).locator('[data-archive-action="analyze"]').click();
  await savedPage.waitForFunction(()=>document.querySelector('#archivePitchName').textContent.includes('数学の今回')&&document.querySelector('#archivePitchStatus').textContent.includes('音程を調べました'));
  assert.match(await savedPage.locator('#archivePitchName').textContent(),/数学の今回/);
  assert.ok(Number(await savedPage.locator('#archivePitchChart').getAttribute('data-detected'))>170);
  await row.locator('[data-archive-action="analyze"]').click();
  await savedPage.waitForFunction(()=>document.querySelector('#archivePitchName').textContent.includes('数学の前回')&&document.querySelector('#archivePitchStatus').textContent.includes('音程を調べました'));
  assert.match(await savedPage.locator('#archivePitchName').textContent(),/数学の前回/);
  assert.ok(await savedPage.locator('#archivePitchChart [data-recorded-target]').count()>0);
  assert.equal(await savedPage.locator('#referenceSection').isVisible(),false);
  assert.equal(await savedPage.evaluate(async()=>navigator.locks.request('vocal-analyzer-audio-v1',{ifAvailable:true},l=>!!l)),true);
  const eventSaved=savedPage.waitForEvent('download');await row.locator('[data-archive-action="download"]').click();
  const savedDownload=await eventSaved;assert.equal(savedDownload.suggestedFilename(),'vocal-analyzer-saved-take.wav');
  const savedBytes=fs.readFileSync(await savedDownload.path());assert.equal(savedBytes.toString('ascii',0,4),'RIFF');
  await row.locator('[data-archive-action="favorite"]').click();
  await savedPage.waitForFunction(()=>document.querySelectorAll('[data-favorite="true"]').length===1);
  assert.equal(await row.getAttribute('data-favorite'),'true');
  assert.match(await row.textContent(),/ベスト候補/);
  await savedPage.locator('#favoriteOnly').check();await savedPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===1);
  await savedPage.locator('#favoriteOnly').uncheck();await savedPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===2);
  // The ordinary external-player path also has a temporary listening list.
  // A distinct mathematical recording range is explicitly added for the test.
  const archiveFirstId=await row.getAttribute('data-archive-id');
  const [archiveSecondId,otherSongId]=await savedPage.evaluate(async id=>{
   const {createTakeStore}=await import('/song-practice/take-store.mjs');const st=createTakeStore(),r=await st.read(id);
   const offsetMs=r.metadata.offsetMs+r.metadata.endMs+1000,ref=JSON.parse(r.metadata.reference);
   if(ref.kind!=='external')throw Error('test requires external reference');
   const meta={...r.metadata,id:crypto.randomUUID(),label:'次の数学フレーズ',offsetMs,startMs:0,endMs:500,frames:Math.round(r.metadata.sampleRate*.5),reference:JSON.stringify({...ref,offsetMs})};
   await st.save(meta,r.pcm.slice(0,meta.frames));
   const other={...r.metadata,id:crypto.randomUUID(),label:'別の数学曲',songLabel:'数学曲B'};
   await st.save(other,r.pcm);return [meta.id,other.id];
  },archiveFirstId);
  await savedPage.locator('#openArchive').click();await savedPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===4);
  await row.locator('[data-archive-action="filter"]').click();
  await savedPage.waitForFunction(()=>document.querySelector('#archiveFilterInfo').textContent.includes('数学の前回'));
  assert.equal(await savedPage.locator('[data-archive-id="'+otherSongId+'"]').count(),0);
  await savedPage.locator('#archiveStrictFilter').uncheck();
  await savedPage.waitForFunction(()=>document.querySelector('#archiveFilterInfo').textContent.includes('表現目標や録音条件が違う'));
  assert.equal(await savedPage.locator('[data-archive-id="'+otherSongId+'"]').count(),0);
  await savedPage.locator('#clearArchiveFilter').click();await savedPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===4);
  await savedPage.locator('#archiveSequencePanel > summary').click();
  const choice=id=>savedPage.locator('[data-archive-sequence-id="'+id+'"]');
  await choice(archiveSecondId).check();assert.equal(await savedPage.locator('#playArchiveSequence').isDisabled(),true);
  await choice(otherSongId).check();assert.equal(await savedPage.locator('#playArchiveSequence').isDisabled(),true);
  assert.match(await savedPage.locator('#archiveSequenceSelection').textContent(),/記録した曲名が同じ/);
  await choice(otherSongId).uncheck();
  await choice(archiveFirstId).check();assert.match(await savedPage.locator('#archiveSequenceSelection').textContent(),/数学の前回.*→.*次の数学フレーズ/);
  const archiveMetaBefore=await savedPage.evaluate(async()=>{const {createTakeStore}=await import('/song-practice/take-store.mjs');return createTakeStore().list()});
  savedPage.once('dialog',d=>d.dismiss());await savedPage.locator('#playArchiveSequence').click();
  assert.match(await savedPage.locator('#archiveSequenceStatus').textContent(),/聴取を中止/);
  savedPage.once('dialog',d=>d.accept());await savedPage.locator('#playArchiveSequence').click();
  await savedPage.waitForFunction(()=>document.querySelector('#archiveSequenceStatus').textContent.includes('1 / 2｜数学の前回'));
  assert.equal(await savedPage.locator('#stopNativeSequence').isDisabled(),true);
  assert.equal(await savedPage.locator('#recordSong').isDisabled(),true);
  await savedPage.waitForFunction(()=>document.querySelector('#archiveSequenceStatus').textContent.includes('2 / 2｜次の数学フレーズ'));
  assert.ok(await savedPage.evaluate(async()=> (await navigator.locks.query()).held.some(l=>l.name==='vocal-analyzer-audio-v1')));
  await savedPage.waitForFunction(()=>document.querySelector('#archiveSequenceStatus').textContent.includes('聴取が終わりました'));
  await noLease();assert.equal(await savedPage.locator('#stopArchiveSequence').isDisabled(),true);
  assert.deepEqual(await savedPage.evaluate(async()=>{const {createTakeStore}=await import('/song-practice/take-store.mjs');return createTakeStore().list()}),archiveMetaBefore);
  assert.equal(await savedPage.locator('#referenceSection').isVisible(),false);
  await savedPage.evaluate(async ids=>{const {createTakeStore}=await import('/song-practice/take-store.mjs');const st=createTakeStore();for(const id of ids)await st.remove(id)},[archiveSecondId,otherSongId]);
  await savedPage.locator('#openArchive').click();await savedPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===2);
  assert.equal(await savedPage.locator('#archiveSequencePanel').isVisible(),false);
  // Portable backup deliberately moved to an independent browser context,
  // with exact captured float data and immutable recording reference.
  const takeBackupEvent=savedPage.waitForEvent('download');await row.locator('[data-archive-action="backup"]').click();
  const takeBackupDownload=await takeBackupEvent,portable=fs.readFileSync(await takeBackupDownload.path());
  assert.equal(takeBackupDownload.suggestedFilename(),'vocal-analyzer-take.vatake');
  const otherContext=await browser.newContext({viewport:{width:320,height:720}}),otherPage=await otherContext.newPage(),otherErrors=[];
  otherPage.on('pageerror',e=>otherErrors.push(e.message));
  await otherPage.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await otherPage.goto(origin+'/song-practice/prep.html');await otherPage.locator('#takeBackupPanel summary').click();
  const backupInput={name:'fixture.vatake',mimeType:'application/octet-stream',buffer:portable};
  await otherPage.locator('#takeBackupFile').setInputFiles(backupInput);
  await otherPage.locator('#restoreTakeBackup').click();
  await otherPage.waitForFunction(()=>document.querySelector('#takeBackupStatus').textContent.includes('読み込みました')&&document.querySelectorAll('[data-archive-id]').length===1);
  assert.equal(await otherPage.locator('#referenceSection').isVisible(),false);
  const transferred=otherPage.locator('[data-archive-id]').filter({hasText:'数学の前回'});
  assert.equal(await transferred.getAttribute('data-favorite'),'true');assert.match(await transferred.textContent(),/曲名：数学曲A/);
  const rew=otherPage.waitForEvent('download');await transferred.locator('[data-archive-action="download"]').click();
  assert.deepEqual(fs.readFileSync(await (await rew).path()),savedBytes);
  const repack=otherPage.waitForEvent('download');await transferred.locator('[data-archive-action="backup"]').click();
  assert.deepEqual(fs.readFileSync(await (await repack).path()),portable);
  await otherPage.locator('#takeBackupFile').setInputFiles(backupInput);await otherPage.locator('#restoreTakeBackup').click();
  await otherPage.waitForFunction(()=>document.querySelector('#takeBackupStatus').textContent.includes('すでに保存'));
  assert.equal(await otherPage.locator('[data-archive-id]').count(),1);
  await otherPage.locator('#takeBackupFile').setInputFiles({name:'bad.vatake',mimeType:'application/octet-stream',buffer:portable.subarray(0,portable.length-1)});
  await otherPage.locator('#restoreTakeBackup').click();
  await otherPage.waitForFunction(()=>document.querySelector('#takeBackupStatus').textContent.includes('処理できません'));
  assert.equal(await otherPage.locator('[data-archive-id]').count(),1);
  // Favorite is a reversible metadata mark, not an audio rewrite.
  await otherPage.locator('#favoriteOnly').check();
  await transferred.locator('[data-archive-action="favorite"]').click();
  await otherPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===0);
  await otherPage.locator('#favoriteOnly').uncheck();
  await otherPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===1);
  assert.equal(await transferred.getAttribute('data-favorite'),'false');
  const afterFavorite=otherPage.waitForEvent('download');await transferred.locator('[data-archive-action="download"]').click();
  assert.deepEqual(fs.readFileSync(await (await afterFavorite).path()),savedBytes);
  assert.deepEqual(otherErrors,[]);await otherContext.close();
  await row.locator('[data-archive-action="listen"]').click();
  await savedPage.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('保存した録音を再生中'));
  await savedPage.locator('#stopArchive').click();assert.equal(await savedPage.locator('#stopArchive').isDisabled(),true);
  savedPage.once('dialog',d=>d.dismiss());await row.locator('[data-archive-action="resume"]').click();
  await savedPage.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('再開を中止'));
  assert.equal(await savedPage.locator('#referenceSection').isVisible(),false);
  savedPage.once('dialog',d=>d.accept());await row.locator('[data-archive-action="resume"]').click();
  await savedPage.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('復元しました'));
  assert.equal(await savedPage.locator('#referenceSection').isVisible(),true);
  assert.ok(await savedPage.locator('#pitchChart [data-part]').count()>0);
  assert.equal(await savedPage.locator('#externalStart').inputValue(),'32');
  assert.equal(await savedPage.locator('#externalSongLabel').inputValue(),'数学曲A');
  assert.match(await savedPage.locator('#recordSelectionSummary').textContent(),/曲名：数学曲A/);
  // Re-preparing the same numeric range for another curve label requires
  // explicit confirmation. Resuming the stored take restores its label,
  // even when the numeric source context itself still matches.
  await savedPage.locator('#externalSetup > summary').click();
  await savedPage.locator('#externalSongLabel').fill('数学曲B');
  savedPage.once('dialog',d=>d.accept());await savedPage.locator('#prepareExternal').click();
  assert.match(await savedPage.locator('#recordSelectionSummary').textContent(),/曲名：数学曲B/);
  savedPage.once('dialog',d=>d.dismiss());await row.locator('[data-archive-action="resume"]').click();
  await savedPage.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('再開を中止'));
  assert.equal(await savedPage.locator('#externalSongLabel').inputValue(),'数学曲B');
  savedPage.once('dialog',d=>d.accept());await row.locator('[data-archive-action="resume"]').click();
  await savedPage.waitForFunction(()=>document.querySelector('#recordSelectionSummary').textContent.includes('曲名：数学曲A'));
  assert.equal(await savedPage.locator('#externalSongLabel').inputValue(),'数学曲A');
  assert.match(await row.textContent(),/曲名：数学曲A/);

  assert.equal(await savedPage.locator('#rangeStart').inputValue(),'0');
  assert.equal(await savedPage.locator('#rangeEnd').inputValue(),'2');
  assert.equal(await savedPage.locator('#listenTake').isDisabled(),true);
  assert.equal(await savedPage.locator('#recordSong').isDisabled(),false);
  assert.equal(await savedPage.evaluate(async()=>navigator.locks.request('vocal-analyzer-audio-v1',{ifAvailable:true},l=>!!l)),true);
  // A duplicate ID must atomically fail without replacing audio. A full
  // archive must fail without evicting existing recordings.
  const txResult=await savedPage.evaluate(async()=>{
   const {createTakeStore,TAKE_STORE_LIMIT}=await import('/song-practice/take-store.mjs');
   const store=createTakeStore(),[first]=await store.list(),original=await store.read(first.id);
   let duplicateRejected=false,fullRejected=false;
   try{await store.save(first,new Float32Array(first.frames).fill(.9))}catch{duplicateRejected=true}
   const unchanged=(await store.read(first.id)).pcm.every((x,i)=>x===original.pcm[i]);
   const ids=[];for(let i=0;i<TAKE_STORE_LIMIT-2;i++){const id=crypto.randomUUID();ids.push(id);await store.save({...first,id,label:'数学の容量テスト'},new Float32Array(first.frames))}
   try{await store.save({...first,id:crypto.randomUUID()},new Float32Array(first.frames))}catch{fullRejected=true}
   const count=(await store.list()).length;
   for(const id of ids)await store.remove(id);
   return {duplicateRejected,unchanged,fullRejected,count,left:(await store.list()).length};
  });
  assert.deepEqual(txResult,{duplicateRejected:true,unchanged:true,fullRejected:true,count:12,left:2});
  savedPage.once('dialog',d=>d.dismiss());await row.locator('[data-archive-action="remove"]').click();
  assert.equal(await savedPage.locator('[data-archive-id]').count(),2);
  savedPage.once('dialog',d=>d.accept());await row.locator('[data-archive-action="remove"]').click();
  await savedPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===1);
  assert.equal(await savedPage.locator('#archivePitchPanel').isVisible(),false);
  await savedPage.reload();await savedPage.locator('#openArchive').click();
  await savedPage.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===1);
  assert.match(await savedPage.locator('#archiveRows').textContent(),/数学の今回/);
  assert.deepEqual(savedErr,[]);await savedPage.close();
  // A full-length local file may be longer than a recording window.
  // Explicitly choose a valid recording range without autoplay or capture.
  if(!await $('ownSource').evaluate(e=>e.open))await $('ownSource').locator('summary').click();
  await $('sourceMode').selectOption('mix');await $('mixFile').setInputFiles(wav('math-long.wav',16,137));
  page.once('dialog',d=>d.accept());await $('load').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('音源の準備ができました'));
  const longEnd=Number(await $('rangeEnd').inputValue());assert.ok(longEnd>15.9);
  await $('referenceEditor').locator(':scope > summary').click();
  await $('phraseStart').fill('0');await $('phraseEnd').fill(String(longEnd));await $('phraseText').fill('長い練習フレーズ');await $('addPhrase').click();
  await $('rangeStart').fill('1');await $('rangeEnd').fill('2');assert.equal(await $('phrasePicker').inputValue(),'');
  await $('phrasePicker').selectOption({label:'長い練習フレーズ（0.000〜'+longEnd.toFixed(3)+'秒）'});
  assert.equal(Number(await $('rangeEnd').inputValue()),longEnd);assert.match(await $('recordRangeNotice').textContent(),/15秒以内/);
  const beforeGo=(await events()).starts,micBeforeGo=await page.evaluate(()=>window.__songMicCalls);
  await $('goToRecording').click();assert.match(await $('recordRangeNotice').textContent(),/15秒以内/);
  assert.equal(await $('shortenForRecording').isVisible(),true);assert.equal(Number(await $('rangeEnd').inputValue()),longEnd);
  await $('shortenForRecording').click();assert.equal(await $('rangeEnd').inputValue(),'15');
  assert.equal(await $('recordRangeNotice').textContent(),'');assert.equal(await $('shortenForRecording').isVisible(),false);
  assert.equal((await events()).starts,beforeGo);assert.equal(await page.evaluate(()=>window.__songMicCalls),micBeforeGo);
  assert.equal(await $('recordSong').isDisabled(),false);assert.match(await $('manualRows').textContent(),/長い練習フレーズ/);assert.equal(await $('phrasePicker').inputValue(),'');
  // Explicit independent MediaRecorder mode: local math-only guide and
  // separate mathematical input. The raw capture has a prep lead, not an
  // exact song-time grid. Preserve strict previous take and prevent archive
  // or precise overlay of approximate-mode audio.
  page.once('dialog',d=>d.accept());await $('loadDemo').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('サンプルの準備ができました'));
  assert.equal(await $('captureGuidePanel').isVisible(),true);assert.equal(await $('captureGuide').isChecked(),false);
  await $('rangeStart').fill('1');await $('rangeEnd').fill('2.5');await $('targetPart').selectOption('lead');await $('demoSolo').click();
  await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close();window.__songMicHz=261.625565});
  const strictStarts=(await events()).starts;await $('recordSong').click();
  await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.includes('録音が終わりました'));
  assert.equal((await events()).starts,strictStarts);await noLease();assert.equal(await $('listenTake').isDisabled(),false);
  const strictTakeStatus=await $('takeStatus').textContent();
  await page.evaluate(async()=>window.__songInputContext.close());
  await $('captureGuide').check();await $('manualRecordStart').check();let guideStarts=(await events()).starts;
  await $('recordSong').click();await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.includes('マイク準備完了'));
  assert.equal((await events()).starts,guideStarts);await $('cancelRecord').click();await noLease();
  assert.equal(await $('takeStatus').textContent(),strictTakeStatus);await page.evaluate(async()=>window.__songInputContext.close());
  await $('manualRecordStart').uncheck();
  if(!await $('expressionGoalPanel').evaluate(e=>e.open))await $('expressionGoalPanel').locator(':scope > summary').click();
  assert.match(await $('expressionTip').textContent(),/どう聞こえてほしいかを1つ決め/);assert.equal(await $('expressionTip').isVisible(),true);
  await $('expressionGoalDraft').fill('数学用の表現目標');guideStarts=(await events()).starts;await $('recordSong').click();
  await page.waitForFunction(()=>document.querySelector('#recordStatus').textContent.startsWith('録音中'));
  assert.match(await $('recordStatus').textContent(),/目安/);await page.waitForFunction(expected=>window.__audioEvents.starts===expected,guideStarts+2);
  await page.waitForFunction(()=>{const t=document.querySelector('#recordStatus').textContent;return t.includes('録音が終わりました')||t.includes('前の録音は残っています')});
  assert.match(await $('recordStatus').textContent(),/録音が終わりました/);await noLease();
  assert.equal(await page.evaluate(()=>window.__songStream.getAudioTracks()[0].readyState),'ended');
  assert.match(await $('takeStatus').textContent(),/開始前の余白/);assert.match(await $('takeExpressionGoal').textContent(),/数学用の表現目標/);
  await $('expressionGoalDraft').fill('次の別目標');assert.match(await $('takeExpressionGoal').textContent(),/数学用の表現目標/);assert.equal(await $('archiveCurrent').isDisabled(),false);
  await $('currentReflectionPanel').locator(':scope > summary').click();await $('currentReflectionGood').fill('数学の観察');await $('currentReflectionNext').fill('数学の次の試行');
  assert.match(await $('currentReflectionStatus').textContent(),/履歴へ保存/);

  assert.equal(await $('archivePrevious').isDisabled(),false);assert.equal(await $('compareTake').isDisabled(),true);
  assert.equal(await $('traceOffsetPanel').isVisible(),false);
  assert.ok(await page.locator('#pitchChart [data-input-hz]').count()>0);
  await $('listenTake').click();await page.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('再生中'));
  await $('stopTake').click();await noLease();
  await $('openSaveTake').click();assert.match(await $('saveCurrentWave').textContent(),/WebM/);assert.match(await $('savePreviousWave').textContent(),/WAV/);
  const rawEvent=page.waitForEvent('download');await $('saveCurrentWave').click();const rawFile=await rawEvent,rawBytes=fs.readFileSync(await rawFile.path());
  assert.equal(rawFile.suggestedFilename(),'vocal-analyzer-current-take.webm');assert.equal(rawBytes.subarray(0,4).toString('hex'),'1a45dfa3');assert.ok(rawBytes.length>1000);
  if(!await $('recordedPitchPanel').evaluate(e=>e.open))await $('recordedPitchPanel').locator(':scope > summary').click();
  await $('analyzeRecordedPitch').click();await page.waitForFunction(()=>document.querySelector('#recordedPitchStatus').textContent.includes('調べました'));
  assert.equal(await page.locator('#recordedPitchChart [data-recorded-target]').count(),0);
  assert.match(await $('recordedPitchHelp').textContent(),/見本バーは表示しません/);
  assert.equal(await $('compareRecordedPitch').isDisabled(),true);
  await noLease();
  // Explicit guide archive: preserve original WebM bytes AND decoded
  // channels, actual duration separate from nominal guide range.
  await $('openSaveTake').click();await $('archiveLabel').fill('試用同時再生');await $('archiveCurrent').click();
  await page.waitForFunction(()=>document.querySelector('#archiveStatus').textContent.includes('練習履歴に保存'));
  assert.equal(await $('currentReflectionGood').isDisabled(),true);assert.equal(await $('editSavedCurrentReflection').isVisible(),true);
  await $('editSavedCurrentReflection').click();await page.waitForFunction(()=>document.querySelector('#historyReflectionName').textContent.includes('試用同時再生'));
  assert.equal(await $('historyReflectionGood').inputValue(),'数学の観察');assert.equal(await $('historyReflectionNext').inputValue(),'数学の次の試行');
  await $('cancelHistoryReflection').click();assert.equal(await $('historyReflectionEditor').isVisible(),false);
  const guidedSaved=await page.evaluate(async()=>{
   const {createTakeStore,GUIDE_TAKE_SCHEMA}=await import('/song-practice/take-store.mjs');const store=createTakeStore(),meta=(await store.list()).find(x=>x.label==='試用同時再生');
   const saved=await store.read(meta.id);return {schema:meta.schema,guideSchema:GUIDE_TAKE_SCHEMA,duration:meta.frames/meta.sampleRate,nominal:(meta.endMs-meta.startMs)/1000,channels:saved.channels.length,bytes:saved.blob.size,volumes:meta.playbackVolumes};
  });
  assert.equal(guidedSaved.schema,guidedSaved.guideSchema);assert.equal(guidedSaved.nominal,1.5);assert.ok(guidedSaved.duration>1.59&&guidedSaved.duration<2.16);
  assert.equal(guidedSaved.bytes,rawBytes.length);assert.ok(guidedSaved.channels===1||guidedSaved.channels===2);
  assert.deepEqual(guidedSaved.volumes,[{id:'accompaniment',volume:0},{id:'vocal',volume:100}]);
  const guideReview=await context.newPage(),guideReviewErrors=[];
  guideReview.on('pageerror',e=>guideReviewErrors.push(e.message));await guideReview.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await guideReview.goto(origin+'/song-practice/prep.html');await guideReview.locator('#openArchive').click();
  const guideRow=guideReview.locator('[data-archive-id]').filter({hasText:'試用同時再生'});await guideRow.waitFor();
  assert.match(await guideRow.textContent(),/同時再生試用/);
  assert.equal(await guideRow.locator('[data-archive-action="backup"]').isVisible(),true);
  const reread=guideReview.waitForEvent('download');await guideRow.locator('[data-archive-action="download"]').click();
  assert.deepEqual(fs.readFileSync(await (await reread).path()),rawBytes);
  await guideRow.locator('[data-archive-action="listen"]').click();await guideReview.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('保存した録音を再生中'));
  await guideReview.locator('#stopArchive').click();
  await guideRow.locator('[data-archive-action="analyze"]').click();
  await guideReview.waitForFunction(()=>document.querySelector('#archivePitchStatus').textContent.includes('音程を調べました'));
  assert.equal(await guideReview.locator('#archivePitchChart [data-recorded-target]').count(),0);
  assert.match(await guideReview.locator('#archivePitchName').textContent(),/見本バーなし/);
  assert.equal(await guideReview.locator('#referenceSection').isVisible(),false);
  // Move an actual MediaRecorder take to a separate browser store.
  await guideRow.locator('[data-archive-action="favorite"]').click();
  await guideReview.waitForFunction(()=>[...document.querySelectorAll('[data-archive-id]')].some(e=>e.textContent.includes('試用同時再生')&&e.dataset.favorite==='true'));
  const guidePackEvent=guideReview.waitForEvent('download');await guideRow.locator('[data-archive-action="backup"]').click();
  const guidePortable=fs.readFileSync(await (await guidePackEvent).path());
  assert.equal(guidePortable.subarray(0,8).toString(),'VATK0002');
  const guideDestContext=await browser.newContext({viewport:{width:320,height:720}}),guideDest=await guideDestContext.newPage(),guideDestErrors=[];
  guideDest.on('pageerror',e=>guideDestErrors.push(e.message));
  await guideDest.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await guideDest.addInitScript(()=>{window.__micCalls=0;Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:()=>{window.__micCalls++;return Promise.reject(Error('unexpected microphone'))}})});
  await guideDest.goto(origin+'/song-practice/prep.html');await guideDest.locator('#takeBackupPanel summary').click();
  const guideInput={name:'guide.vatake',mimeType:'application/octet-stream',buffer:guidePortable};
  await guideDest.locator('#takeBackupFile').setInputFiles(guideInput);await guideDest.locator('#restoreTakeBackup').click();
  await guideDest.waitForFunction(()=>document.querySelector('#takeBackupStatus').textContent.includes('読み込みました')&&document.querySelectorAll('[data-archive-id]').length===1);
  const movedGuide=guideDest.locator('[data-archive-id]').filter({hasText:'試用同時再生'});
  assert.equal(await movedGuide.getAttribute('data-favorite'),'true');assert.match(await movedGuide.locator('[data-archive-goal]').textContent(),/数学用の表現目標/);assert.match(await movedGuide.locator('[data-archive-reflection]').textContent(),/数学の次の試行/);
  const movedBlob=guideDest.waitForEvent('download');await movedGuide.locator('[data-archive-action="download"]').click();
  assert.deepEqual(fs.readFileSync(await (await movedBlob).path()),rawBytes);
  const movedBackup=guideDest.waitForEvent('download');await movedGuide.locator('[data-archive-action="backup"]').click();
  assert.deepEqual(fs.readFileSync(await (await movedBackup).path()),guidePortable);
  await movedGuide.locator('[data-archive-action="analyze"]').click();
  await guideDest.waitForFunction(()=>document.querySelector('#archivePitchStatus').textContent.includes('音程を調べました'));
  assert.equal(await guideDest.locator('#archivePitchChart [data-recorded-target]').count(),0);
  assert.match(await guideDest.locator('#archivePitchName').textContent(),/見本バーなし/);
  assert.equal(await guideDest.locator('#referenceSection').isVisible(),false);
  assert.equal(await guideDest.evaluate(()=>window.__micCalls),0);
  await guideDest.locator('#takeBackupFile').setInputFiles(guideInput);await guideDest.locator('#restoreTakeBackup').click();
  await guideDest.waitForFunction(()=>document.querySelector('#takeBackupStatus').textContent.includes('すでに保存'));
  await guideDest.locator('#takeBackupFile').setInputFiles({...guideInput,buffer:guidePortable.subarray(0,-1)});
  await guideDest.locator('#restoreTakeBackup').click();await guideDest.waitForFunction(()=>document.querySelector('#takeBackupStatus').textContent.includes('処理できません'));
  assert.equal(await guideDest.locator('[data-archive-id]').count(),1);
  // Explicit edits are per take and compare-and-set: another writer's
  // newer note must not be overwritten by the stale editor.
  await movedGuide.locator('[data-archive-action="reflection"]').click();
  await guideDest.locator('#historyReflectionNext').fill('数学の競合編集');
  const movedId=await movedGuide.getAttribute('data-archive-id');
  const concurrent=await guideDest.evaluate(async id=>{
   const {createTakeStore}=await import('/song-practice/take-store.mjs'),store=createTakeStore();
   const old=(await store.list()).find(x=>x.id===id);
   return store.setReflection(id,old.reflection,{...old.reflection,next:'数学の別画面更新',updatedAt:old.reflection.updatedAt+1});
  },movedId);
  await guideDest.locator('#saveHistoryReflection').click();await guideDest.waitForFunction(()=>document.querySelector('#historyReflectionStatus').textContent.includes('別の画面で'));
  assert.equal(await guideDest.locator('#historyReflectionEditor').isVisible(),true);
  assert.equal(await guideDest.locator('#historyReflectionNext').inputValue(),'数学の競合編集');
  guideDest.once('dialog',d=>d.accept());await guideDest.locator('#cancelHistoryReflection').click();await guideDest.locator('#openArchive').click();
  await guideDest.waitForFunction(()=>document.querySelector('#archiveRows').textContent.includes('数学の別画面更新'));
  await movedGuide.locator('[data-archive-action="reflection"]').click();
  await guideDest.locator('#historyReflectionNext').fill('数学の見直し後');
  await guideDest.locator('#saveHistoryReflection').click();await guideDest.waitForFunction(()=>document.querySelector('#archiveRows').textContent.includes('数学の見直し後'));
  assert.equal(await movedGuide.getAttribute('data-favorite'),'true');assert.match(await movedGuide.locator('[data-archive-goal]').textContent(),/数学用の表現目標/);
  const afterEditedBlob=guideDest.waitForEvent('download');await movedGuide.locator('[data-archive-action="download"]').click();assert.deepEqual(fs.readFileSync(await (await afterEditedBlob).path()),rawBytes);
  const afterEditedPack=guideDest.waitForEvent('download');await movedGuide.locator('[data-archive-action="backup"]').click();
  const editedPack=fs.readFileSync(await (await afterEditedPack).path());
  const unpackMeta=b=>JSON.parse(b.subarray(12,12+b.readUInt32LE(8)).toString('utf8'));
  const originalMeta=unpackMeta(guidePortable),editedMeta=unpackMeta(editedPack);
  assert.equal(editedMeta.metadata.reflection.next,'数学の見直し後');delete originalMeta.metadata.reflection;delete editedMeta.metadata.reflection;assert.deepEqual(editedMeta,originalMeta);
  assert.deepEqual(editedPack.subarray(12+editedPack.readUInt32LE(8)),guidePortable.subarray(12+guidePortable.readUInt32LE(8)));
  await movedGuide.locator('[data-archive-action="reflection"]').click();
  await guideDest.locator('#historyReflectionGood').fill('');await guideDest.locator('#historyReflectionNext').fill('');
  await guideDest.locator('#saveHistoryReflection').click();await guideDest.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('振り返りを削除'));
  assert.equal(await movedGuide.locator('[data-archive-reflection]').count(),0);assert.match(await movedGuide.locator('[data-archive-goal]').textContent(),/数学用の表現目標/);
  assert.match(await guideRow.locator('[data-archive-reflection]').textContent(),/数学の次の試行/);
  assert.equal(await guideDest.evaluate(()=>window.__micCalls),0);
  // Transfer -> same sample/range/goal resume -> independent new strict
  // take -> alternate audible playback with the saved approximate take.
  // Nothing is imported into the precise previous-take graph.
  await movedGuide.locator('[data-archive-action="compare"]').click();
  assert.match(await guideDest.locator('#archiveCompareSelection').textContent(),/試用同時再生/);
  await guideDest.locator('#clearArchiveCompareSelection').click();
  assert.equal(await guideDest.locator('#archiveCompareSelection').isVisible(),false);
  await guideDest.locator('#loadDemo').click();await guideDest.waitForFunction(()=>document.querySelector('#status').textContent.includes('サンプルの準備ができました'));
  guideDest.once('dialog',d=>d.accept());await movedGuide.locator('[data-archive-action="resume"]').click();
  await guideDest.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('聴き比べ用に選びました'));
  assert.equal(await guideDest.locator('#expressionGoalDraft').inputValue(),'数学用の表現目標');
  assert.match(await guideDest.locator('#archiveCompareName').textContent(),/試用同時再生/);
  assert.equal(await guideDest.locator('#captureGuide').isChecked(),false);
  assert.equal(await guideDest.evaluate(()=>window.__micCalls),0);
  await guideDest.locator('#listenArchiveCompare').click();await guideDest.waitForFunction(()=>document.querySelector('#archiveCompareStatus').textContent.includes('再生中'));
  await guideDest.locator('#stopArchiveCompare').click();assert.match(await guideDest.locator('#archiveCompareStatus').textContent(),/止めました/);
  await guideDest.bringToFront();
  await guideDest.evaluate(()=>{
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
    window.__micCalls++;const ac=new AudioContext(),osc=ac.createOscillator(),gain=ac.createGain(),dest=ac.createMediaStreamDestination();
    osc.frequency.value=220;gain.gain.value=.12;osc.connect(gain);gain.connect(dest);osc.start();await ac.resume();window.__archiveCompareInput=ac;return dest.stream;
   }});
  });
  await guideDest.locator('#recordSong').click();
  await guideDest.waitForFunction(()=>/録音が終わりました|前の録音は残っています/.test(document.querySelector('#recordStatus').textContent));
  assert.match(await guideDest.locator('#recordStatus').textContent(),/録音が終わりました/);
  assert.equal(await guideDest.evaluate(()=>window.__micCalls),1);
  assert.match(await guideDest.locator('#takeExpressionGoal').textContent(),/数学用の表現目標/);
  assert.equal(await guideDest.locator('#compareTake').isDisabled(),true);assert.equal(await guideDest.locator('#pitchChart [data-previous-hz]').count(),0);
  await guideDest.locator('#listenArchiveCompare').click();await guideDest.waitForFunction(()=>document.querySelector('#archiveCompareStatus').textContent.includes('再生中'));
  await guideDest.locator('#listenTake').click();await guideDest.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('今回の録音を再生中'));
  assert.match(await guideDest.locator('#archiveCompareStatus').textContent(),/止めました/);
  await guideDest.locator('#stopTake').click();
  await guideDest.locator('#listenArchiveCompare').click();await guideDest.waitForFunction(()=>document.querySelector('#archiveCompareStatus').textContent.includes('再生中'));
  await guideDest.locator('#clearArchiveCompare').click();assert.equal(await guideDest.locator('#archiveComparePanel').isVisible(),false);
  assert.equal(await guideDest.locator('#listenTake').isDisabled(),false);
  await movedGuide.locator('[data-archive-action="compare"]').click();assert.equal(await guideDest.locator('#archiveComparePanel').isVisible(),true);
  guideDest.once('dialog',d=>d.accept());await movedGuide.locator('[data-archive-action="remove"]').click();
  await guideDest.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===0);
  assert.equal(await guideDest.locator('#archiveComparePanel').isVisible(),false);assert.equal(await guideDest.locator('#listenTake').isDisabled(),false);
  await guideDest.evaluate(async()=>window.__archiveCompareInput.close());
  assert.deepEqual(guideDestErrors,[]);await guideDestContext.close();
  await page.bringToFront();
  assert.deepEqual(guideReviewErrors,[]);await guideReview.close();
  // Keep a long WAV only as a test file. Read/prepare a one-second
  // region, use its local timeline and preserve its original offset.
  if(!await $('ownSource').evaluate(e=>e.open))await $('ownSource').locator('summary').click();
  await $('sourceMode').selectOption('mix');
  const longWindowFile=wav('math-long-window.wav',62,137);
  await $('mixFile').setInputFiles(longWindowFile);await $('useWaveWindow').check();
  await $('waveWindowStart').fill('60');await $('waveWindowLength').fill('1');
  const beforeWindow=await events();
  page.once('dialog',d=>d.accept());await $('load').click();
  await page.waitForFunction(()=>/準備ができました|読み込めません/.test(document.querySelector('#status').textContent));
  assert.match(await $('status').textContent(),/準備ができました/);
  assert.match(await $('readyText').textContent(),/元の曲の60\.000〜61\.000秒/);
  assert.equal(await $('rangeStart').inputValue(),'0');assert.equal(await $('rangeEnd').inputValue(),'0.999');
  assert.equal(await $('midiOffset').inputValue(),'60');assert.equal(await $('phraseOffset').inputValue(),'60');
  assert.equal((await events()).starts,beforeWindow.starts);
  // Invalid replacement preserves the exact previous selection.
  await $('mixFile').setInputFiles(longWindowFile);await $('waveWindowStart').fill('62');await $('load').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('読み込めません'));
  assert.match(await $('readyText').textContent(),/元の曲の60\.000〜61\.000秒/);
  await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close()});
  await $('captureGuide').check();await $('recordSong').click();
  await page.waitForFunction(()=>{const s=document.querySelector('#recordStatus').textContent;return s.includes('録音が終わりました')||s.includes('前の録音は残っています')});
  assert.match(await $('recordStatus').textContent(),/録音が終わりました/);await noLease();
  assert.match(await $('takeStatus').textContent(),/60\.00〜61\.00秒/);
  await $('openSaveTake').click();await $('archiveLabel').fill('長いWAV区間');await $('archiveCurrent').click();
  await page.waitForFunction(()=>document.querySelector('#archiveStatus').textContent.includes('練習履歴に保存'));
  const windowMeta=await page.evaluate(async()=>{
   const {createTakeStore}=await import('/song-practice/take-store.mjs');
   const m=(await createTakeStore().list()).find(x=>x.label==='長いWAV区間');return {offset:m.offsetMs,start:m.startMs,end:m.endMs,ref:JSON.parse(m.reference)};
  });
  assert.equal(windowMeta.offset,60000);assert.equal(windowMeta.start,0);assert.equal(windowMeta.end,999);
  assert.equal(windowMeta.ref.offsetMs,60000);assert.equal(windowMeta.ref.durationMs,999);assert.equal(windowMeta.ref.kind,'local-window');
  // A different absolute source offset is not permitted to restore a
  // saved guide's timeline just because the duration is equal.
  await $('mixFile').setInputFiles(longWindowFile);await $('waveWindowStart').fill('61');
  page.once('dialog',d=>d.accept());await $('load').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('準備ができました'));
  await $('openArchive').click();const windowRow=page.locator('[data-archive-id]').filter({hasText:'長いWAV区間'});await windowRow.waitFor();
  await windowRow.locator('[data-archive-action="resume"]').click();
  await page.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('元の曲の60.000秒から'));
  assert.match(await $('readyText').textContent(),/元の曲の61\.000〜62\.000秒/);
  await $('mixFile').setInputFiles(longWindowFile);await $('waveWindowStart').fill('60');await $('load').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('準備ができました'));
  page.once('dialog',d=>d.accept());await windowRow.locator('[data-archive-action="resume"]').click();
  await page.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('復元しました'));
  assert.equal(await $('captureGuide').isChecked(),false);assert.equal(await $('rangeStart').inputValue(),'0');

  await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close()});

  // Candidate bars are only offered for an explicitly provided voice
  // track, are unselected on preview and do not modify the reference.
  assert.equal(await $('voiceCandidatePanel').isVisible(),false);
  if(!await $('ownSource').evaluate(e=>e.open))await $('ownSource').locator('summary').click();
  await $('sourceMode').selectOption('separate');await $('useWaveWindow').uncheck();
  const isolatedMath=wav('isolated-math-tone.wav',1.2,220);
  isolatedMath.buffer.fill(0,44+Math.round(.4*48000)*2,44+Math.round(.8*48000)*2);
  await $('vocalFile').setInputFiles(isolatedMath);
  await $('load').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('準備ができました'));
  await $('referenceEditor').locator(':scope > summary').click();await $('voiceCandidatePanel').locator(':scope > summary').click();
  assert.equal(await $('analyzeVoiceCandidates').isDisabled(),true);
  await entry('lead','0','0.1','60');await $('voiceCandidatePart').selectOption('upper');
  await $('voiceCandidateConfirm').check();
  const beforeCandidateStarts=(await events()).starts;
  const beforeCandidateMics=await page.evaluate(()=>window.__songMicCalls);
  await $('analyzeVoiceCandidates').click();
  await page.waitForFunction(()=>document.querySelector('#voiceCandidateStatus').textContent.includes('安定した音の高さの候補があります'));
  const candidateChecks=page.locator('#voiceCandidateRows input[data-voice-candidate]');
  assert.equal(await candidateChecks.count(),2);assert.equal(await candidateChecks.first().isChecked(),false);
  assert.match(await $('voiceCandidateRows').textContent(),/A3/);assert.equal(await $('applyVoiceCandidates').isDisabled(),true);
  assert.equal(await page.locator('#pitchChart [data-part]').count(),1);
  assert.equal(await $('voiceObservationPanel').isVisible(),true);
  assert.equal(await $('voiceObservationPanel').evaluate(e=>e.open),false);
  assert.equal(await $('voiceObservationChart').getAttribute('data-total'),null);
  await $('voiceObservationPanel').locator(':scope > summary').click();
  await page.waitForFunction(()=>Number(document.querySelector('#voiceObservationChart').dataset.detected)>50);
  assert.match(await $('voiceObservationRange').textContent(),/曲の 0\.000〜1\.(?:199|200)秒/);
  assert.match(await $('voiceObservationCounts').textContent(),/音源の選んだ範囲の測定点/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=320),true);
  assert.ok(await $('voiceObservationChart').evaluate(chart=>{
   const x=32+258*.5;
   const lines=[...chart.querySelectorAll('line[data-recorded-current]')];
   return lines.some(el=>Number(el.getAttribute('x2'))<x)&&lines.some(el=>Number(el.getAttribute('x1'))>x)&&
    !lines.some(el=>Number(el.getAttribute('x1'))<x&&Number(el.getAttribute('x2'))>x)&&chart.querySelectorAll('[data-recorded-target]').length===0;
  }));
  await candidateChecks.first().check();await $('applyVoiceCandidates').click();
  assert.match(await $('voiceCandidateStatus').textContent(),/追加しました/);
  assert.equal(await $('voiceObservationPanel').isVisible(),false);assert.equal(await $('voiceObservationChart').getAttribute('data-total'),null);
  assert.equal(await page.locator('#pitchChart [data-part="upper"][data-midi="57"]').count(),1);
  assert.equal(await page.locator('#pitchChart [data-part="lead"][data-midi="60"]').count(),1);
  assert.equal(await $('targetPart').inputValue(),'lead');
  await $('analyzeVoiceCandidates').click();await page.waitForFunction(()=>document.querySelector('#voiceCandidateStatus').textContent.includes('安定した音の高さの候補があります'));
  await candidateChecks.first().check();await $('applyVoiceCandidates').click();
  assert.match(await $('voiceCandidateStatus').textContent(),/重なり/);
  assert.equal(await page.locator('#pitchChart [data-part]').count(),2);
  await $('voiceObservationPanel').locator(':scope > summary').click();
  await page.waitForFunction(()=>!!document.querySelector('#voiceObservationChart').dataset.total);
  await $('rangeStart').fill('0.1');assert.equal(await candidateChecks.count(),0);assert.equal(await $('applyVoiceCandidates').isDisabled(),true);
  assert.equal(await $('voiceObservationPanel').isVisible(),false);assert.equal(await $('voiceObservationChart').getAttribute('data-total'),null);
  assert.equal(await page.locator('#pitchChart [data-part]').count(),2);
  assert.equal((await events()).starts,beforeCandidateStarts);assert.equal(await page.evaluate(()=>window.__songMicCalls),beforeCandidateMics);
  assert.equal(await $('voiceCandidateChannel').locator('option[value="1"]').evaluate(e=>e.disabled),true);assert.equal(await $('voiceCandidateChannel').inputValue(),'0');
  // A personal intention is captured at the explicit recording click,
  // not inferred from the audio. Repeating the same intention retains the
  // version, editing creates a different one without changing past takes.
  await $('rangeStart').fill('0.1');await $('rangeEnd').fill('0.8');
  if(!await $('expressionGoalPanel').evaluate(e=>e.open))await $('expressionGoalPanel').locator(':scope > summary').click();
  async function intentTake(){
   await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close()});
   await $('recordSong').click();await page.waitForFunction(()=>/録音が終わりました|前の録音は残っています/.test(document.querySelector('#recordStatus').textContent));
   assert.match(await $('recordStatus').textContent(),/録音が終わりました/);await noLease();
  }
  assert.equal(await $('listenSourceVoice').isVisible(),false);assert.equal(await $('takeSourcePitchPanel').isVisible(),false);
  await $('expressionGoalDraft').fill('数学目標A');await intentTake();
  assert.match(await $('takeExpressionGoal').textContent(),/数学目標A/);
  await $('currentReflectionPanel').locator(':scope > summary').click();await $('currentReflectionGood').fill('数学のよかった点');await $('currentReflectionNext').fill('次は数学条件Aを試す');
  await $('openSaveTake').click();await $('archiveLabel').fill('目標Aの録音');await $('archiveCurrent').click();
  await page.waitForFunction(()=>document.querySelector('#archiveStatus').textContent.includes('練習履歴に保存'));
  await intentTake();assert.equal(await $('compareTake').isDisabled(),false);assert.equal(await $('currentReflectionGood').inputValue(),'');assert.equal(await $('currentReflectionNext').inputValue(),'');
  await $('expressionGoalDraft').fill('数学目標B');assert.match(await $('takeExpressionGoal').textContent(),/数学目標A/);
  await intentTake();assert.match(await $('takeExpressionGoal').textContent(),/数学目標B/);
  assert.match(await $('previousTakeStatus').textContent(),/数学目標A/);assert.equal(await $('compareTake').isDisabled(),true);
  if(!await $('saveTakePanel').evaluate(e=>e.open))await $('openSaveTake').click();
  await $('archiveLabel').fill('目標Bの録音');await $('archiveCurrent').click();
  await page.waitForFunction(()=>document.querySelector('#archiveStatus').textContent.includes('練習履歴に保存'));
  const goalEntries=await page.evaluate(async()=>{
   const {createTakeStore}=await import('/song-practice/take-store.mjs');return (await createTakeStore().list()).filter(m=>m.label==='目標Aの録音'||m.label==='目標Bの録音');
  });
  assert.equal(goalEntries.length,2);assert.equal(goalEntries.find(m=>m.label==='目標Aの録音').goal.text,'数学目標A');assert.equal(goalEntries.find(m=>m.label==='目標Bの録音').goal.text,'数学目標B');assert.notEqual(goalEntries[0].goal.id,goalEntries[1].goal.id);assert.equal(goalEntries.find(m=>m.label==='目標Aの録音').reflection.next,'次は数学条件Aを試す');assert.equal(goalEntries.find(m=>m.label==='目標Bの録音').reflection,undefined);
  await $('rangeEnd').fill('0.9');assert.equal(await $('expressionGoalDraft').inputValue(),'');assert.match(await $('takeExpressionGoal').textContent(),/数学目標B/);
  // Listen to the supplied voice track at the recording-time range,
  // not the prospective range. No inferred source identity or mixing, and
  // respect the explicit voice volume without changing the original setting.
  assert.equal(await $('listenSourceVoice').isVisible(),true);
  const srcMics=await page.evaluate(()=>window.__songMicCalls),srcBefore=await events();
  // A separate observation of the explicitly provided single voice uses the
  // immutable recording-time range, even after the next range was edited.
  if(!await $('recordedPitchPanel').evaluate(e=>e.open))await $('recordedPitchPanel').locator(':scope > summary').click();
  assert.equal(await $('takeSourcePitchPanel').isVisible(),true);
  await $('takeSourcePitchPanel').locator(':scope > summary').click();
  assert.equal(await $('analyzeTakeSourcePitch').isDisabled(),true);
  assert.equal(await $('takeSourcePitchChannel').locator('option[value="1"]').evaluate(e=>e.disabled),true);
  await $('takeSourcePitchConfirm').check();
  await $('analyzeTakeSourcePitch').click();
  await page.waitForFunction(()=>Number(document.querySelector('#takeSourcePitchChart').dataset.detected)>10);
  assert.match(await $('takeSourcePitchRange').textContent(),/0\.100〜0\.800秒.*別時刻/);
  assert.match(await $('takeSourcePitchCounts').textContent(),/音源の選んだ範囲の測定点/);
  assert.ok(await $('takeSourcePitchChart').evaluate(chart=>Number(chart.dataset.detected)<Number(chart.dataset.total)&&!chart.querySelector('[data-recorded-target],[data-recorded-previous]')));
  assert.equal(await $('recordedPitchChart').getAttribute('data-total'),null);
  assert.equal(await $('rangeEnd').inputValue(),'0.9');
  assert.equal((await events()).starts,srcBefore.starts);assert.equal(await page.evaluate(()=>window.__songMicCalls),srcMics);
  assert.match(await $('takeExpressionGoal').textContent(),/数学目標B/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=320),true);
  await $('takeSourcePitchConfirm').uncheck();
  assert.equal(await $('takeSourcePitchChart').getAttribute('data-total'),null);assert.equal(await $('analyzeTakeSourcePitch').isDisabled(),true);
  const voiceGain=page.locator('input[data-track-id="vocal"]');
  await voiceGain.evaluate(el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}))});
  await $('listenSourceVoice').click();
  assert.match(await $('takeStatus').textContent(),/音量が0%/);assert.equal((await events()).starts,srcBefore.starts);await noLease();
  await voiceGain.evaluate(el=>{el.value='35';el.dispatchEvent(new Event('input',{bubbles:true}))});
  await $('listenSourceVoice').click();
  await page.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('歌声音源（録音時の範囲）を再生中'));
  const sourcePlay=await events();
  assert.equal(sourcePlay.starts,srcBefore.starts+1);assert.ok(Math.abs(sourcePlay.startArgs.at(-1)[1]-.1)<1e-8);
  assert.ok(Math.abs(sourcePlay.stopArgs.at(-1)[0]-sourcePlay.startArgs.at(-1)[0]-.7)<1e-8);
  assert.equal(sourcePlay.gains.at(-1),.35);
  assert.equal(await voiceGain.inputValue(),'35');assert.equal(await $('rangeEnd').inputValue(),'0.9');
  await $('listenTake').click();await page.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('今回の録音を再生中'));
  await $('stopTake').click();await noLease();
  await $('listenSourceVoice').click();
  await page.waitForFunction(()=>document.querySelector('#takeStatus').textContent.includes('歌声音源（録音時の範囲）を再生中'));
  await $('stopTake').click();assert.match(await $('takeStatus').textContent(),/歌声音源の聴取を止めました/);await noLease();
  assert.equal(await page.evaluate(()=>window.__songMicCalls),srcMics);
  assert.match(await $('takeExpressionGoal').textContent(),/数学目標B/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=320),true);
  const beforeResumeIntentMics=await page.evaluate(()=>window.__songMicCalls);
  await $('openArchive').click();const goalRow=page.locator('[data-archive-id]').filter({hasText:'目標Aの録音'});await goalRow.waitFor();
  const allArchiveCount=await page.locator('[data-archive-id]').count();
  await goalRow.locator('[data-archive-action="filter"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===1&&document.querySelector('#archiveFilterInfo').textContent.includes('目標Aの録音'));
  assert.match(await page.locator('[data-archive-id]').textContent(),/目標Aの録音/);
  assert.equal(await page.locator('[data-archive-id]').filter({hasText:'目標Bの録音'}).count(),0);
  await $('archiveStrictFilter').uncheck();
  await page.locator('[data-archive-id]').filter({hasText:'目標Bの録音'}).waitFor();
  assert.match(await $('archiveFilterInfo').textContent(),/表現目標や録音条件が違う/);
  assert.match(await goalRow.textContent(),/数学目標A/);
  assert.equal(await page.evaluate(()=>window.__songMicCalls),beforeResumeIntentMics);
  await $('archiveStrictFilter').check();
  await page.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===1);
  assert.equal(await page.locator('[data-archive-id]').filter({hasText:'目標Bの録音'}).count(),0);
  await $('favoriteOnly').check();await page.waitForFunction(()=>document.querySelectorAll('[data-archive-id]').length===0);
  assert.match(await $('archiveListStatus').textContent(),/該当する録音はありません/);
  await $('favoriteOnly').uncheck();await goalRow.waitFor();
  await $('clearArchiveFilter').click();await page.waitForFunction(n=>document.querySelectorAll('[data-archive-id]').length===n,allArchiveCount);
  assert.equal(await $('archiveFilterInfo').isVisible(),false);assert.equal(await $('archiveStrictFilterLabel').isVisible(),false);
  page.once('dialog',d=>d.accept());await goalRow.locator('[data-archive-action="resume"]').click();
  await page.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('表現目標を復元しました'));
  assert.equal(await $('expressionGoalDraft').inputValue(),'数学目標A');assert.equal(await $('rangeEnd').inputValue(),'0.8');assert.match(await $('resumeReflectionNotice').textContent(),/次は数学条件Aを試す/);
  assert.match(await $('takeExpressionGoal').textContent(),/数学目標B/);assert.equal(await $('listenTake').isDisabled(),false);
  assert.equal(await page.evaluate(()=>window.__songMicCalls),beforeResumeIntentMics);
  assert.equal(await $('useResumedReflection').isVisible(),true);
  page.once('dialog',d=>d.dismiss());await $('useResumedReflection').click();
  assert.equal(await $('expressionGoalDraft').inputValue(),'数学目標A');
  page.once('dialog',d=>d.accept());await $('useResumedReflection').click();
  assert.equal(await $('expressionGoalDraft').inputValue(),'次は数学条件Aを試す');
  assert.equal(await $('useResumedReflection').isVisible(),false);
  assert.match(await goalRow.textContent(),/数学目標A/);
  assert.match(await $('takeExpressionGoal').textContent(),/数学目標B/);
  assert.equal(await page.evaluate(()=>window.__songMicCalls),beforeResumeIntentMics);
  // Restoring the previous conditions again does not retain a changed draft.
  page.once('dialog',d=>d.accept());await goalRow.locator('[data-archive-action="resume"]').click();
  await page.waitForFunction(()=>document.querySelector('#expressionGoalDraft').value==='数学目標A');
  assert.equal(await $('useResumedReflection').isVisible(),true);
  await $('rangeEnd').fill('0.7');assert.equal(await $('useResumedReflection').isVisible(),false);
  page.once('dialog',d=>d.accept());await goalRow.locator('[data-archive-action="resume"]').click();
  await page.waitForFunction(()=>document.querySelector('#expressionGoalDraft').value==='数学目標A');

  await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close()});
  await context.addInitScript(()=>{
   window.__entryMicCalls=0;window.__entryAudioCalls=0;
   const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:(...args)=>{window.__entryMicCalls++;return gum(...args)}});
   const Native=window.AudioContext;window.AudioContext=class extends Native{constructor(...args){super(...args);window.__entryAudioCalls++}};
  });
  await page.locator('#finishTakePanel .basicPracticeBridge summary').click();
  const baseTabEvent=context.waitForEvent('page');await page.locator('#finishTakePanel [data-basic-mode="interval"]').click();const baseTab=await baseTabEvent;
  await baseTab.waitForLoadState('domcontentloaded');await baseTab.locator('#quickPractice').waitFor();
  assert.equal(new URL(baseTab.url()).pathname,'/index.html');assert.equal(await baseTab.evaluate(()=>window.opener),null);
  assert.equal(await baseTab.locator('#quickMode').inputValue(),'interval');assert.equal(await baseTab.locator('#quickPairPane').isVisible(),true);
  assert.equal(await baseTab.evaluate(()=>window.__entryMicCalls),0);assert.equal(await baseTab.evaluate(()=>window.__entryAudioCalls),0);
  assert.equal(await $('manualRows').locator('li').count(),2);await baseTab.close();
  // The longer MP3 file is heard locally using the media element. It
  // remains separate from current recording and registered reference.
  await $('nativeMp3Setup').locator(':scope > summary').click();
  const fLong=longMp3.fixtures.cbr,longData=inflateSync(Buffer.from(fLong.zlibBase64,'base64'));
  assert.equal(crypto.createHash('sha256').update(longData).digest('hex'),fLong.sha256);
  await page.evaluate(()=>{
   window.__nativePlayCalls=0;window.__nativeDeny=true;window.__nativeMedia=[];window.__nativePlayStarts=[];
   const original=HTMLMediaElement.prototype.play;
   HTMLMediaElement.prototype.play=function(){window.__nativePlayCalls++;window.__nativeMedia.push(this);window.__nativePlayStarts.push(this.currentTime);if(window.__nativeDeny)return Promise.reject(new DOMException('fixture autoplay restricted','NotAllowedError'));return original.call(this)};
  });
  const beforeNativeMics=await page.evaluate(()=>window.__songMicCalls);
  const beforeNativeStarts=(await events()).starts;
  await $('nativeMp3File').setInputFiles({name:'long-math.mp3',mimeType:'audio/mpeg',buffer:longData});
  await $('loadNativeMp3').click();await page.waitForFunction(()=>document.querySelector('#nativeMp3Status').textContent.includes('準備ができました'));
  assert.match(await $('nativeMp3Info').textContent(),/65.00秒/);
  assert.equal(await page.evaluate(()=>window.__nativePlayCalls),0);
  assert.match(await $('takeExpressionGoal').textContent(),/数学目標B/);
  await $('nativeMp3Start').fill('61');await $('nativeMp3Length').fill('1');
  // Explicit user-supplied reference, not extracted from the MP3.
  const nativeRefFixture=(durationMs=1000,offsetMs=61000)=>Buffer.from(JSON.stringify({
   schema:'vocal-analyzer-song-reference-v1',kind:'external',offsetMs,durationMs,selectedPart:'lead',
   parts:[{id:'lead',events:[{kind:'note',startMs:0,endMs:durationMs,midi:60}]},{id:'upper',events:[{kind:'note',startMs:0,endMs:durationMs,midi:64}]},{id:'lower',events:[]}],
   phrases:[{startMs:0,endMs:durationMs,label:'数学区間'}]}));
  await $('nativeRefSetup').locator('summary').click();
  await $('nativeRefFile').setInputFiles({name:'math-section.json',mimeType:'application/json',buffer:nativeRefFixture()});
  page.once('dialog',d=>d.accept());await $('loadNativeRef').click();
  await page.waitForFunction(()=>document.querySelector('#nativeRefStatus').textContent.includes('表示しました'));
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-part]').count(),2);
  await $('nativeRefFile').setInputFiles({name:'wrong-section.json',mimeType:'application/json',buffer:nativeRefFixture(1000,60000)});
  await $('loadNativeRef').click();await page.waitForFunction(()=>document.querySelector('#nativeRefStatus').textContent.includes('前の見本は残ります'));
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-part]').count(),2);
  assert.equal(await page.evaluate(()=>window.__songMicCalls),beforeNativeMics);assert.equal(await page.evaluate(()=>window.__nativePlayCalls),0);
  await $('playNativeMp3').click();await page.waitForFunction(()=>document.querySelector('#nativeMp3Status').textContent.includes('再生できませんでした'));
  await noLease();assert.equal(await $('listenTake').isDisabled(),false);
  await page.evaluate(()=>window.__nativeDeny=false);await $('playNativeMp3').click();
  await page.waitForFunction(()=>document.querySelector('#nativeMp3Status').textContent.includes('試聴中'));
  await page.waitForFunction(()=>document.querySelector('#nativeRefPhrase').textContent==='数学区間');
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-cursor]').getAttribute('visibility'),'visible');
  assert.equal(await $('recordSong').isDisabled(),true);assert.equal(await $('loadDemo').isDisabled(),true);
  assert.equal(await $('applyNativeMp3').isDisabled(),true);
  await $('stopNativeMp3').click();await noLease();assert.equal(await page.evaluate(()=>window.__nativeMedia.every(el=>el.paused)),true);
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-cursor]').getAttribute('visibility'),'hidden');
  await $('nativeMp3File').setInputFiles({name:'broken.mp3',mimeType:'audio/mpeg',buffer:Buffer.alloc(32)});
  await $('loadNativeMp3').click();await page.waitForFunction(()=>document.querySelector('#nativeMp3Status').textContent.includes('準備できませんでした'));
  assert.match(await $('nativeMp3Info').textContent(),/long-math.mp3/);
  assert.equal(await $('nativeMp3Start').inputValue(),'61');assert.equal(await $('nativeMp3Length').inputValue(),'1');
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-part]').count(),2);
  page.once('dialog',d=>d.dismiss());await $('applyNativeMp3').click();
  assert.match(await $('takeExpressionGoal').textContent(),/数学目標B/);assert.equal(await $('listenTake').isDisabled(),false);
  page.once('dialog',d=>d.accept());await $('applyNativeMp3').click();
  assert.match(await $('readyText').textContent(),/長いMP3で選んだ練習範囲：曲の61〜62秒/);
  assert.match(await $('recordModeGuide').textContent(),/見本を鳴らさず録音/);assert.match(await $('recordSelectionSummary').textContent(),/61.000〜62.000秒/);
  assert.equal(await $('captureGuidePanel').isVisible(),false);assert.equal(await $('listenTake').isDisabled(),true);assert.equal(await $('listenSourceVoice').isVisible(),false);assert.equal(await $('takeSourcePitchPanel').isVisible(),false);
  assert.equal(await page.evaluate(()=>window.__songMicCalls),beforeNativeMics);assert.equal((await events()).starts,beforeNativeStarts);
  assert.equal(await page.evaluate(()=>window.__nativePlayCalls),2);
  assert.equal(await page.locator('#pitchChart [data-part]').count(),2);
  // Edit the same explicitly linked segment without resetting its reference,
  // then copy an immutable snapshot back to the native MP3 view.
  await $('editNativeRef').click();
  assert.equal(await $('referenceEditor').evaluate(e=>e.open),true);
  assert.equal(await $('returnNativeRef').isDisabled(),false);
  await $('editPart').selectOption('lower');await $('noteStart').fill('0');await $('noteEnd').fill('1');await $('notePitch').selectOption('55');await $('addNote').click();
  assert.equal(await page.locator('#pitchChart [data-part]').count(),3);
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-part]').count(),2);
  page.once('dialog',d=>d.dismiss());await $('returnNativeRef').click();
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-part]').count(),2);
  page.once('dialog',d=>d.accept());await $('returnNativeRef').click();
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-part]').count(),3);
  assert.equal(await page.evaluate(()=>window.__songMicCalls),beforeNativeMics);
  assert.equal(await page.evaluate(()=>window.__nativePlayCalls),2);
  assert.equal(await $('externalSongLabel').inputValue(),'long-math.mp3');
  await intentTake();assert.match(await $('takeStatus').textContent(),/61.00〜62.00秒/);
  assert.match(await $('takeStatus').textContent(),/曲名：long-math.mp3/);
  // A separately saved external-player take has the same numeric range,
  // but cannot inherit the exact local File bridge or overwrite its reference.
  const nativeManualTakeStatus=await $('takeStatus').textContent();
  const nativeManualMicCount=await page.evaluate(()=>window.__songMicCalls);
  const nativeManualReference=JSON.parse(nativeRefFixture().toString());
  nativeManualReference.parts[0].events[0].midi=69;
  const differentRefId=await page.evaluate(async reference=>{
   const {createTakeStore}=await import('/song-practice/take-store.mjs');
   const id=crypto.randomUUID();
   await createTakeStore().save({schema:'vocal-analyzer-song-take-v1',id,recordedAt:Date.now(),label:'別曲の履歴試験',songLabel:'別曲',
    part:'lead',offsetMs:61000,startMs:0,endMs:1000,sampleRate:48000,frames:48000,reference:JSON.stringify(reference)},new Float32Array(48000));
   return id;
  },nativeManualReference);
  await $('openArchive').click();
  const differentRefRow=page.locator('[data-archive-id="'+differentRefId+'"]');
  await differentRefRow.waitFor();
  page.once('dialog',d=>d.dismiss());await differentRefRow.locator('[data-archive-action="resume"]').click();
  await page.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('再開を中止'));
  assert.equal(await $('returnNativeRef').isDisabled(),false);
  assert.equal(await $('externalSongLabel').inputValue(),'long-math.mp3');
  page.once('dialog',d=>d.accept());await differentRefRow.locator('[data-archive-action="resume"]').click();
  await page.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('復元しました'));
  assert.equal(await $('externalSongLabel').inputValue(),'別曲');
  assert.match(await $('readyText').textContent(),/別プレイヤーで練習/);
  assert.equal(await $('nativeRefReturnPanel').isVisible(),false);
  assert.equal(await $('returnNativeRef').isDisabled(),true);
  assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-part]').count(),3);
  assert.equal(await page.locator('#pitchChart [data-part="lead"][data-midi="69"]').count(),1);
  assert.equal(await $('takeStatus').textContent(),nativeManualTakeStatus);
  assert.equal(await page.evaluate(()=>window.__songMicCalls),nativeManualMicCount);
  page.once('dialog',d=>d.accept());await differentRefRow.locator('[data-archive-action="remove"]').click();
  await differentRefRow.waitFor({state:'detached'});
  // Keep an ordinary comparison and an unsaved history reflection open
  // when switching to the native recorder. Those controls must agree with
  // the actual exclusion state, then restore without losing their draft.
  await goalRow.locator('[data-archive-action="compare"]').click();
  await goalRow.locator('[data-archive-action="reflection"]').click();
  await $('historyReflectionGood').fill('まだ保存していない数学メモ');
  assert.equal(await $('listenArchiveCompare').isDisabled(),false);
  assert.equal(await $('saveHistoryReflection').isDisabled(),false);
  assert.equal(await $('expressionGoalDraft').isDisabled(),false);
  assert.equal(await $('phrasePicker').isDisabled(),false);
  // Independent long MP3 guided recording. The result is temporary,
  // distinct from the current strict take and its registered timeline.
  const priorStrict=await $('takeStatus').textContent();
  await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close();window.__songMicHz=261.625565});
  await $('nativeGuideSetup').locator('summary').click();
  const guideMicBefore=await page.evaluate(()=>window.__songMicCalls);
  await $('nativeMp3Start').fill('50');await $('nativeMp3Length').fill('11');await $('startNativeGuide').click();
  assert.match(await $('nativeGuideStatus').textContent(),/1〜10秒/);assert.equal(await page.evaluate(()=>window.__songMicCalls),guideMicBefore);
  await $('nativeMp3Start').fill('61');await $('nativeMp3Length').fill('2');
  assert.equal(await $('nativeRefDisplay').isVisible(),false);
  assert.equal(await $('nativeRefReturnPanel').isVisible(),false);assert.equal(await $('returnNativeRef').isDisabled(),true);
  await $('nativeRefFile').setInputFiles({name:'math-two.json',mimeType:'application/json',buffer:nativeRefFixture(2000)});
  page.once('dialog',d=>d.accept());await $('loadNativeRef').click();await page.waitForFunction(()=>document.querySelector('#nativeRefStatus').textContent.includes('表示しました'));
  assert.match(await $('nativeExpressionTip').textContent(),/どう聞こえてほしいかを1つ決め/);assert.equal(await $('nativeExpressionTip').isVisible(),true);
  await $('nativeGuideGoalDraft').fill('長いMP3の表現目標A');
  await page.evaluate(()=>{window.__nativeDeny=true});
  await $('startNativeGuide').click();await page.waitForFunction(()=>document.querySelector('#nativeGuideStatus').textContent.includes('許可されませんでした'));
  await noLease();assert.equal(await $('nativeGuideResult').isVisible(),false);assert.equal(await $('takeStatus').textContent(),priorStrict);
  await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close();window.__nativeDeny=false});
  await $('startNativeGuide').click();
  await page.waitForFunction(()=>document.querySelector('#nativeGuidePitch').textContent.includes('C4')&&document.querySelector('#nativeGuideLevel').value>0);
  assert.match(await $('nativeGuidePosition').textContent(),/録音の経過.*曲の参考位置/);
  assert.equal(await $('nativeGuideLive').isVisible(),true);assert.equal(await $('nativeGuideLiveChart').isVisible(),true);
  assert.equal(await $('nativeRefPhrase').textContent(),'数学区間');assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-cursor]').getAttribute('visibility'),'visible');
  assert.equal(await page.locator('#nativeReferenceChart [data-live-point]').count(),0);
  assert.ok(Number(await $('nativeGuideLiveChart').getAttribute('data-live-points'))>0);
  assert.equal(await page.locator('#nativeGuideLiveChart [data-live-point]').count()>0,true);
  assert.equal(await page.locator('#nativeGuideLiveChart [data-recorded-target],#nativeGuideLiveChart [data-recorded-previous],#nativeGuideLiveChart path').count(),0);
  assert.equal(await $('recordSong').isDisabled(),true);
  assert.equal(await $('applyNativeMp3').isDisabled(),true);assert.equal(await $('openArchive').isDisabled(),true);assert.equal(await $('goToSavedTakes').isDisabled(),true);
  for(const id of ['listenArchiveCompare','clearArchiveCompare','clearArchiveCompareSelection','historyReflectionGood','historyReflectionNext','saveHistoryReflection','cancelHistoryReflection','currentReflectionGood','expressionGoalDraft','phrasePicker'])assert.equal(await $(id).isDisabled(),true,id);
  assert.equal(await $('historyReflectionGood').inputValue(),'まだ保存していない数学メモ');
  assert.equal(await page.evaluate(()=>navigator.locks.request('vocal-analyzer-audio-v1',{ifAvailable:true},l=>!!l)),false);
  await page.waitForFunction(()=>document.querySelector('#nativeGuideStatus').textContent.includes('録音が終わりました'));
  await noLease();assert.equal(await $('nativeGuideLive').isVisible(),false);assert.equal(await $('nativeGuideLiveChart').getAttribute('data-live-points'),null);assert.equal(await page.locator('#nativeReferenceChart [data-native-reference-cursor]').getAttribute('visibility'),'hidden');assert.equal(await $('nativeGuideResult').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.__songStream.getAudioTracks()[0].readyState),'ended');
  assert.equal(await $('takeStatus').textContent(),priorStrict);assert.equal(await $('listenTake').isDisabled(),false);
  for(const id of ['listenArchiveCompare','clearArchiveCompare','clearArchiveCompareSelection','historyReflectionGood','historyReflectionNext','saveHistoryReflection','cancelHistoryReflection','currentReflectionGood','expressionGoalDraft','phrasePicker'])assert.equal(await $(id).isDisabled(),false,id);
  assert.equal(await $('historyReflectionGood').inputValue(),'まだ保存していない数学メモ');
  page.once('dialog',d=>d.accept());await $('cancelHistoryReflection').click();
  await $('clearArchiveCompare').click();
  const guideResultText=await $('nativeGuideResultInfo').textContent();assert.match(guideResultText,/61.00〜63.00秒/);
  assert.match(await $('nativeGuideResultGoal').textContent(),/表現目標A/);
  assert.match(await $('nativeGuideResultRef').textContent(),/録音時の登録見本あり/);
  await page.locator('#nativeGuideResult .basicPracticeBridge summary').click();
  const nativeBaseEvent=context.waitForEvent('page');await page.locator('#nativeGuideResult [data-basic-mode="periodic"]').click();const nativeBase=await nativeBaseEvent;
  await nativeBase.waitForLoadState('domcontentloaded');assert.equal(await nativeBase.locator('#quickMode').inputValue(),'periodic');
  assert.equal(await nativeBase.locator('#quickPeriodicPane').isVisible(),true);
  assert.equal(await nativeBase.evaluate(()=>window.opener),null);assert.equal(await nativeBase.evaluate(()=>window.__entryMicCalls),0);
  assert.equal(await nativeBase.evaluate(()=>window.__entryAudioCalls),0);
  await nativeBase.close();assert.equal(await $('nativeGuideResultInfo').textContent(),guideResultText);
  assert.ok(await page.evaluate(()=>!!(document.querySelector('#archiveNativeGuide').compareDocumentPosition(document.querySelector('#nativeRecordedPitchPanel'))&Node.DOCUMENT_POSITION_FOLLOWING)));
  await $('nextNativePractice').click();assert.equal(await page.evaluate(()=>document.activeElement.id),'importHeading');
  assert.equal(await $('nativeGuideResultInfo').textContent(),guideResultText);
  // The long-MP3 trial uses the microphone recording clock, never the
  // source video's absolute position, a guessed fixed lead or other take.
  await $('nativeRecordedPitchPanel').locator('summary').click();
  assert.equal(await $('nativeRecordedPitchChart').isVisible(),false);
  const nativeCancelledPitch=await page.evaluate(()=>{
   document.querySelector('#analyzeNativePitch').click();
   const disabled=document.querySelector('#recordSong').disabled&&document.querySelector('#startNativeGuide').disabled;
   document.querySelector('#cancelNativePitch').click();
   return disabled;
  });
  assert.equal(nativeCancelledPitch,true);assert.match(await $('nativeRecordedPitchStatus').textContent(),/中止しました/);
  assert.equal(await $('startNativeGuide').isDisabled(),false);assert.equal(await $('nativeRecordedPitchChart').isVisible(),false);
  await $('analyzeNativePitch').click();
  await page.waitForFunction(()=>document.querySelector('#nativeRecordedPitchStatus').textContent.includes('録音自体の音程を調べました'));
  const nativePitchPoints=Number(await $('nativeRecordedPitchChart').getAttribute('data-detected'));
  assert.ok(nativePitchPoints>100);assert.ok(Number(await $('nativeRecordedPitchChart').getAttribute('data-total'))<500);
  assert.equal(await page.locator('#nativeRecordedPitchChart [data-recorded-target],#nativeRecordedPitchChart [data-recorded-previous]').count(),0);
  assert.match(await $('nativeRecordedPitchChart').textContent(),/C4/);
  assert.match(await $('nativeRecordedPitchCounts').textContent(),/歌の上手さではありません/);
  await $('nativeRecordedPitchChart').scrollIntoViewIfNeeded();
  const nativeTap=await $('nativeRecordedPitchChart').evaluate(el=>{const p=new DOMPoint(161,75).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y}});
  await page.mouse.click(nativeTap.x,nativeTap.y);
  assert.equal(await page.locator('#nativeRecordedPitchChart [data-recorded-clip]').count(),1);
  assert.ok(Math.abs(Number(await $('nativeClipEnd').inputValue())-Number(await $('nativeClipStart').inputValue())-1)<.001);
  await noLease();assert.equal(await $('stopNativeClip').isDisabled(),true);
  await $('listenNativeClip').click();await page.waitForFunction(()=>document.querySelector('#nativeClipStatus').textContent.includes('再生中'));
  await $('stopNativeClip').click();await noLease();
  await $('nativeClipStart').fill('60');await $('listenNativeClip').click();
  assert.match(await $('nativeClipStatus').textContent(),/録音内で/);await noLease();
  await $('nativeClipStart').fill('0');
  await $('nativeGuideGoalDraft').fill('長いMP3の次の目標B');
  await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close()});
  // Cancelled replacement, then an explicit start followed by user cancel.
  page.once('dialog',d=>d.dismiss());const noNewMic=await page.evaluate(()=>window.__songMicCalls);await $('startNativeGuide').click();
  assert.equal(await page.evaluate(()=>window.__songMicCalls),noNewMic);assert.equal(await $('nativeGuideResultInfo').textContent(),guideResultText);
  page.once('dialog',d=>d.accept());await $('startNativeGuide').click();await page.waitForFunction(()=>document.querySelector('#nativeGuideStatus').textContent.includes('録音中'));
  await $('cancelNativeGuide').click();await page.waitForFunction(()=>document.querySelector('#nativeGuideStatus').textContent.includes('中止しました'));
  await noLease();assert.equal(await $('nativeGuideLiveChart').getAttribute('data-live-points'),null);assert.equal(await $('nativeGuideResultInfo').textContent(),guideResultText);
  assert.equal(Number(await $('nativeRecordedPitchChart').getAttribute('data-detected')),nativePitchPoints);
  assert.equal(await $('takeStatus').textContent(),priorStrict);assert.equal(await page.evaluate(()=>window.__songStream.getAudioTracks()[0].readyState),'ended');
  await page.evaluate(async()=>{if(window.__songInputContext?.state!=='closed')await window.__songInputContext.close()});
  await $('listenNativeGuide').click();await page.waitForFunction(()=>document.querySelector('#nativeGuideResultStatus').textContent.includes('再生中'));
  await $('stopNativeGuideListen').click();await noLease();
  const longGuideRaw=page.waitForEvent('download');await $('saveNativeGuide').click();const longGuideFile=await longGuideRaw;
  assert.equal(longGuideFile.suggestedFilename(),'vocal-analyzer-native-guide.webm');
  const longGuideBytes=fs.readFileSync(await longGuideFile.path());assert.ok(longGuideBytes.length>1000);assert.equal(longGuideBytes.subarray(0,4).toString('hex'),'1a45dfa3');
  assert.equal(await page.evaluate(()=>window.__nativeMedia.every(el=>el.paused)),true);
  // Explicit native history save uses the recorded goal snapshot (A), not
  // the later draft (B), and does not mutate the strict take.
  await $('nativeHistoryLabel').fill('長いMP3の数学録音');
  // Clear the current draft reference after recording; the recorded
  // snapshot must still be saved, not the current editor.
  await $('clearNativeRef').click();assert.equal(await $('nativeRefDisplay').isVisible(),false);
  assert.match(await $('nativeGuideResultRef').textContent(),/録音時の登録見本あり/);
  await $('nativeCurrentReflection').locator('summary').click();
  await $('nativeCurrentGood').fill('自分で書いた感想A');await $('nativeCurrentNext').fill('次の試行A');
  assert.equal(await page.evaluate(async()=>{const {createNativeTakeStore}=await import('/song-practice/take-store.mjs');return (await createNativeTakeStore().list()).length}),0);
  await $('archiveNativeGuide').click();await page.waitForFunction(()=>document.querySelector('#nativeGuideSaveStatus').textContent.includes('保存しました'));
  assert.equal(await $('archiveNativeGuide').isDisabled(),true);
  assert.equal(await $('showNativeSaved').isVisible(),true);await $('showNativeSaved').click();
  const initialNativeRow=$('nativeHistoryRows').locator('li');assert.equal(await initialNativeRow.count(),1);assert.match(await initialNativeRow.textContent(),/長いMP3の数学録音.*表現目標A/s);
  const nativeId=await initialNativeRow.getAttribute('data-native-history-id');
  const nativeRow=page.locator('[data-native-history-id="'+nativeId+'"]');
  const savedNativeInfo=await page.evaluate(async id=>{
   const {createNativeTakeStore}=await import('/song-practice/take-store.mjs');
   const r=await createNativeTakeStore().read(id);
   return {meta:r.metadata,bytes:[...new Uint8Array(await r.blob.arrayBuffer())]};
  },nativeId);
  assert.equal(savedNativeInfo.meta.goal.text,'長いMP3の表現目標A');assert.equal(savedNativeInfo.meta.requestedStartMs,61000);assert.equal(savedNativeInfo.meta.requestedEndMs,63000);
  assert.equal('referenceLeadMs' in savedNativeInfo.meta,false);assert.deepEqual(Buffer.from(savedNativeInfo.bytes),longGuideBytes);
  assert.equal(savedNativeInfo.meta.reflection.good,'自分で書いた感想A');
  assert.equal(savedNativeInfo.meta.reflection.next,'次の試行A');
  await nativeRow.locator('[data-native-history-action="favorite"]').click();
  await page.waitForFunction(()=>document.querySelector('#nativeHistoryRows li').textContent.includes('自分で選んだベスト候補'));
  assert.equal(await nativeRow.locator('[data-native-history-action="favorite"]').getAttribute('aria-pressed'),'true');
  await nativeRow.locator('[data-native-history-action="reflection"]').click();
  await $('nativeEditNext').fill('破棄する文章');page.once('dialog',d=>d.dismiss());await $('nativeCancelReflection').click();
  assert.equal(await $('nativeReflectionEditor').isVisible(),true);
  page.once('dialog',d=>d.accept());await $('nativeCancelReflection').click();assert.equal(await $('nativeReflectionEditor').isVisible(),false);
  await nativeRow.locator('[data-native-history-action="reflection"]').click();
  await $('nativeEditNext').fill('次の試行B');await $('nativeSaveReflection').click();
  await page.waitForFunction(()=>document.querySelector('#nativeHistoryRows li').textContent.includes('次の試行B'));
  assert.equal(await $('nativeReflectionEditor').isVisible(),false);assert.equal(await $('nativeCurrentNext').inputValue(),'次の試行B');
  // Simulate another tab updating only the reflection, then check a stale edit cannot overwrite it.
  await nativeRow.locator('[data-native-history-action="reflection"]').click();await $('nativeEditNext').fill('上書き禁止');
  await page.evaluate(async id=>{const {createNativeTakeStore}=await import('/song-practice/take-store.mjs');const st=createNativeTakeStore(),r=await st.read(id);await st.setReflection(id,r.metadata.reflection,{good:'別タブの感想',next:'次の試行C',updatedAt:Date.now()})},nativeId);
  await $('nativeSaveReflection').click();await page.waitForFunction(()=>document.querySelector('#nativeReflectionStatus').textContent.includes('別の画面'));
  assert.equal(await $('nativeEditNext').inputValue(),'上書き禁止');page.once('dialog',d=>d.accept());await $('nativeCancelReflection').click();
  await $('openNativeHistory').click();await page.waitForFunction(()=>document.querySelector('#nativeHistoryRows li').textContent.includes('次の試行C'));
  // Native V3 backup moves actual saved data, not the selected MP3.
  const nativeBackupEvent=page.waitForEvent('download');await nativeRow.locator('[data-native-history-action="backup"]').click();
  const nativeBackupFile=await nativeBackupEvent,nativePortable=fs.readFileSync(await nativeBackupFile.path());
  assert.equal(nativeBackupFile.suggestedFilename(),'vocal-analyzer-native-take.vatake');assert.equal(nativePortable.toString('ascii',0,8),'VATK0003');
  const nativeRawEvent=page.waitForEvent('download');await nativeRow.locator('[data-native-history-action="webm"]').click();assert.deepEqual(fs.readFileSync(await (await nativeRawEvent).path()),longGuideBytes);
  const nativeDestContext=await browser.newContext({viewport:{width:320,height:720}}),nativeDest=await nativeDestContext.newPage();
  nativeDest.on('pageerror',e=>errors.push(e.message));
  await nativeDest.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await nativeDest.addInitScript(()=>{
   window.__nativeDestMic=0;window.__nativeDestPlay=0;
   Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:()=>{window.__nativeDestMic++;throw Error('unexpected mic')}});
   const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){window.__nativeDestPlay++;return play.call(this)};
  });
  await nativeDest.goto(origin+'/song-practice/prep.html');
  const nd=id=>nativeDest.locator('#'+id);
  await nd('goToSavedTakes').click();assert.equal(await nativeDest.evaluate(()=>document.activeElement.id),'historyHubStart');
  assert.equal(await nd('nativeMp3Setup').evaluate(e=>e.open),false);
  await nd('nativeHistoryPanel').locator(':scope > summary').click();await nd('nativeBackupPanel').locator(':scope > summary').click();
  const nativeInput={name:'native-math.vatake',mimeType:'application/octet-stream',buffer:nativePortable};
  await nd('nativeBackupFile').setInputFiles(nativeInput);assert.equal(await nd('nativeHistoryRows').locator('li').count(),0);
  await nd('restoreNativeBackup').click();
  await nativeDest.waitForFunction(()=>document.querySelector('#nativeBackupStatus').textContent.includes('復元しました')&&document.querySelectorAll('#nativeHistoryRows li').length===1);
  const restoredNativeRow=nd('nativeHistoryRows').locator('li');assert.equal(await restoredNativeRow.count(),1);
  assert.equal(await restoredNativeRow.getAttribute('data-native-history-id'),nativeId);assert.match(await restoredNativeRow.textContent(),/表現目標A/);assert.match(await restoredNativeRow.textContent(),/録音時の見本あり/);
  assert.match(await restoredNativeRow.textContent(),/別タブの感想.*次の試行C.*ベスト候補/s);
  assert.equal(await nd('nativeMp3Ready').isVisible(),false);assert.equal(await nd('nativeGuideResult').isVisible(),false);
  assert.equal(await nd('referenceSection').isVisible(),false);
  // Open a restored recording without original MP3, current take or mic.
  await restoredNativeRow.locator('[data-native-history-action="observe"]').click();
  await nd('nativeArchiveObservePanel').waitFor({state:'visible'});
  assert.match(await nd('nativeArchiveObserveName').textContent(),/長いMP3の数学録音.*61.00〜63.00秒.*表現目標A/);
  assert.equal(await nd('nativeArchiveCompareListen').isDisabled(),true);
  await nd('nativeArchivePitchPanel').locator('summary').click();await nd('analyzeNativeArchivePitch').click();
  await nativeDest.waitForFunction(()=>document.querySelector('#nativeArchivePitchStatus').textContent.includes('録音自体の音程を調べました'));
  assert.equal(Number(await nd('nativeArchivePitchChart').getAttribute('data-detected')),nativePitchPoints);
  assert.equal(await nativeDest.locator('#nativeArchivePitchChart [data-recorded-target],#nativeArchivePitchChart [data-recorded-previous]').count(),0);
  await nd('nativeArchiveClipStart').fill('0');await nd('nativeArchiveClipEnd').fill('1');
  await nd('listenNativeArchiveClip').click();
  await nativeDest.waitForFunction(()=>document.querySelector('#nativeArchiveClipStatus').textContent.includes('再生中'));
  await nd('nativeArchiveObserveStop').click();
  await nd('nativeArchiveObserveClose').click();assert.equal(await nd('nativeArchiveObservePanel').isVisible(),false);
  assert.equal(await nd('nativeArchivePitchChart').getAttribute('data-detected'),null);
  assert.equal(await nativeDest.evaluate(()=>window.__nativeDestMic+window.__nativeDestPlay),0);
  const nativeReExport=nativeDest.waitForEvent('download');await restoredNativeRow.locator('[data-native-history-action="backup"]').click();assert.deepEqual(fs.readFileSync(await (await nativeReExport).path()),nativePortable);
  const nativeReRaw=nativeDest.waitForEvent('download');await restoredNativeRow.locator('[data-native-history-action="webm"]').click();assert.deepEqual(fs.readFileSync(await (await nativeReRaw).path()),longGuideBytes);
  for(const [file,expected] of [[nativeInput,'すでに保存'],[{...nativeInput,buffer:nativePortable.subarray(0,nativePortable.length-1)},'処理できません'],[{...nativeInput,buffer:portable},'処理できません']]){
   await nd('nativeBackupFile').setInputFiles(file);await nd('restoreNativeBackup').click();
   await nativeDest.waitForFunction(t=>document.querySelector('#nativeBackupStatus').textContent.includes(t),expected);assert.equal(await restoredNativeRow.count(),1);
  }
  await restoredNativeRow.locator('[data-native-history-action="resume"]').click();await nativeDest.waitForFunction(()=>document.querySelector('#nativeGuideHistoryStatus').textContent.includes('元のMP3は保存されていません'));
  assert.equal(await nd('nativeMp3Ready').isVisible(),false);assert.equal(await nd('nativeMp3Setup').evaluate(e=>e.open),true);assert.equal(await nd('nativeMp3File').isVisible(),true);
  await nd('nativeMp3File').setInputFiles({name:'another-math-name.mp3',mimeType:'audio/mpeg',buffer:longData});
  await nd('loadNativeMp3').click();await nativeDest.waitForFunction(()=>document.querySelector('#nativeMp3Status').textContent.includes('準備ができました'));
  await nd('nativeMp3Start').fill('50');await nd('nativeMp3Length').fill('1');
  await nd('nativeGuideSetup').locator(':scope > summary').click();await nd('nativeGuideGoalDraft').fill('別の目標C');
  nativeDest.once('dialog',d=>d.dismiss());await restoredNativeRow.locator('[data-native-history-action="resume"]').click();
  await nativeDest.waitForFunction(()=>document.querySelector('#nativeGuideHistoryStatus').textContent.includes('変更しませんでした'));
  assert.equal(await nd('nativeMp3Start').inputValue(),'50');assert.equal(await nd('nativeGuideGoalDraft').inputValue(),'別の目標C');
  nativeDest.once('dialog',d=>d.accept());await restoredNativeRow.locator('[data-native-history-action="resume"]').click();
  await nativeDest.waitForFunction(()=>document.querySelector('#nativeGuideHistoryStatus').textContent.includes('練習条件を準備'));
  assert.equal(await nd('nativeMp3Start').inputValue(),'61');assert.equal(await nd('nativeMp3Length').inputValue(),'2');assert.equal(await nd('nativeGuideGoalDraft').inputValue(),'長いMP3の表現目標A');
  assert.equal(await nd('nativeRefDisplay').isVisible(),true);assert.equal(await nativeDest.locator('#nativeReferenceChart [data-native-reference-part]').count(),2);
  assert.match(await nd('nativeGuideGoalNotice').textContent(),/前回自分で書いた次に試すこと：次の試行C/);
  assert.equal(await nd('useNativeResumedReflection').isVisible(),true);
  nativeDest.once('dialog',d=>d.dismiss());await nd('useNativeResumedReflection').click();
  assert.equal(await nd('nativeGuideGoalDraft').inputValue(),'長いMP3の表現目標A');
  nativeDest.once('dialog',d=>d.accept());await nd('useNativeResumedReflection').click();
  assert.equal(await nd('nativeGuideGoalDraft').inputValue(),'次の試行C');
  assert.equal(await nd('useNativeResumedReflection').isVisible(),false);
  assert.match(await restoredNativeRow.textContent(),/長いMP3の表現目標A/);
  assert.equal(await nativeDest.evaluate(()=>window.__nativeDestMic+window.__nativeDestPlay),0);
  // A new resume puts the recorded goal back, changing the range clears the cue.
  nativeDest.once('dialog',d=>d.accept());await restoredNativeRow.locator('[data-native-history-action="resume"]').click();
  await nativeDest.waitForFunction(()=>document.querySelector('#nativeGuideGoalDraft').value==='長いMP3の表現目標A');
  assert.equal(await nd('useNativeResumedReflection').isVisible(),true);
  await nd('nativeMp3Start').fill('60');assert.equal(await nd('useNativeResumedReflection').isVisible(),false);
  nativeDest.once('dialog',d=>d.accept());await restoredNativeRow.locator('[data-native-history-action="resume"]').click();
  await nativeDest.waitForFunction(()=>document.querySelector('#nativeGuideGoalDraft').value==='長いMP3の表現目標A');
  await restoredNativeRow.locator('[data-native-history-action="reflection"]').click();await nd('nativeEditGood').fill('');await nd('nativeEditNext').fill('');await nd('nativeSaveReflection').click();
  await nativeDest.waitForFunction(()=>document.querySelector('#nativeGuideHistoryStatus').textContent.includes('振り返りを保存'));
  assert.doesNotMatch(await restoredNativeRow.textContent(),/次の試行C|別タブの感想/);
  await restoredNativeRow.locator('[data-native-history-action="favorite"]').click();
  await nativeDest.waitForFunction(()=>document.querySelector('[data-native-history-action="favorite"]').getAttribute('aria-pressed')==='false');
  const nativeClearedRaw=nativeDest.waitForEvent('download');await restoredNativeRow.locator('[data-native-history-action="webm"]').click();
  assert.deepEqual(fs.readFileSync(await (await nativeClearedRaw).path()),longGuideBytes);
  assert.equal(await nd('nativeGuideResult').isVisible(),false);assert.equal(await nd('referenceSection').isVisible(),false);
  assert.equal(await nativeDest.evaluate(async()=>{const {createTakeStore}=await import('/song-practice/take-store.mjs');return (await createTakeStore().list()).length}),0);
  await nativeDestContext.close();
  // Same-ID current recording cannot be presented as a different comparison.
  await nativeRow.locator('[data-native-history-action="observe"]').click();
  await $('nativeArchiveObservePanel').waitFor({state:'visible'});
  assert.match(await $('nativeArchiveCompareName').textContent(),/今回と同じ録音/);
  assert.equal(await $('nativeArchiveCompareListen').isDisabled(),true);
  // A second synthetic test fixture uses the actual captured math signal
  // but a distinct explicit recording ID and range; no acoustic difference is inferred.
  const otherId=await page.evaluate(async id=>{
   const {createNativeTakeStore}=await import('/song-practice/take-store.mjs');const st=createNativeTakeStore(),r=await st.read(id);
   const meta={...r.metadata,id:crypto.randomUUID(),label:'別テスト録音',requestedStartMs:50000,requestedEndMs:52000,seekPositionMs:50000,mediaEndPositionMs:52000};delete meta.referenceJson;
   await st.save(meta,{channels:r.channels,blob:r.blob});return meta.id;
  },nativeId);
  // Add same-range variants without any claim of acoustic identity: same
  // saved reference and goal versus a new expression goal and no favorite.
  const filterIds=await page.evaluate(async id=>{
   const {createNativeTakeStore}=await import('/song-practice/take-store.mjs');const st=createNativeTakeStore(),r=await st.read(id);
   const same={...r.metadata,id:crypto.randomUUID(),label:'同条件の数学記録',favorite:false};
   const changed={...same,id:crypto.randomUUID(),label:'表現目標が違う数学記録',goal:{id:crypto.randomUUID(),text:'別の表現目標',createdAt:Date.now()}};
   await st.save(same,{channels:r.channels,blob:r.blob});await st.save(changed,{channels:r.channels,blob:r.blob});return [same.id,changed.id];
  },nativeId);
  await $('openNativeHistory').click();await page.waitForFunction(()=>document.querySelectorAll('#nativeHistoryRows li').length===4);
  await nativeRow.locator('[data-native-history-action="filter"]').click();assert.equal(await $('nativeHistoryRows').locator('li').count(),3);
  assert.match(await $('nativeSectionFilterText').textContent(),/同じ音源・実際の時刻・録音環境かは確認できません/);
  await $('nativeStrictFilter').check();assert.equal(await $('nativeHistoryRows').locator('li').count(),2);
  assert.equal(await page.locator('[data-native-history-id="'+filterIds[1]+'"]').count(),0);
  await $('nativeFavoriteOnly').check();assert.equal(await $('nativeHistoryRows').locator('li').count(),1);
  assert.equal(await nativeRow.count(),1);
  await $('showNativeSaved').click();await page.waitForFunction(()=>document.querySelectorAll('#nativeHistoryRows li').length===4);
  assert.equal(await $('nativeFavoriteOnly').isChecked(),false);assert.equal(await $('nativeSectionFilter').isVisible(),false);
  // Filtering is only a view operation: remove test fixtures after checking the stored data.
  const recordsAfterFilter=await page.evaluate(async ids=>{
   const {createNativeTakeStore}=await import('/song-practice/take-store.mjs');const st=createNativeTakeStore(),rows=await st.list();
   for(const id of ids)await st.remove(id);return rows.length;
  },filterIds);
  assert.equal(recordsAfterFilter,4);await $('openNativeHistory').click();await page.waitForFunction(()=>document.querySelectorAll('#nativeHistoryRows li').length===2);
  const comparisonRow=page.locator('[data-native-history-id="'+otherId+'"]');
  await comparisonRow.locator('[data-native-history-action="filter"]').click();assert.equal(await $('nativeHistoryRows').locator('li').count(),1);
  await $('clearNativeFilter').click();assert.equal(await $('nativeHistoryRows').locator('li').count(),2);
  // The selected best recordings play only after explicit confirmation,
  // using each whole saved recording in ascending reference-range order.
  await $('nativeSequencePanel').locator(':scope > summary').click();
  const seqChoice=id=>page.locator('[data-native-sequence-id="'+id+'"]');
  assert.equal(await $('playNativeSequence').isDisabled(),true);
  await seqChoice(nativeId).check();assert.equal(await $('playNativeSequence').isDisabled(),true);
  await seqChoice(otherId).check();assert.equal(await $('playNativeSequence').isDisabled(),false);
  assert.match(await $('nativeSequenceSelection').textContent(),/別テスト録音.*→/);
  const savedBeforeSequence=await page.evaluate(async()=>{
   const {createNativeTakeStore}=await import('/song-practice/take-store.mjs');return await createNativeTakeStore().list();
  });
  page.once('dialog',d=>d.dismiss());await $('playNativeSequence').click();await noLease();
  assert.match(await $('nativeSequenceStatus').textContent(),/聴取を中止/);
  page.once('dialog',d=>d.accept());await $('playNativeSequence').click();
  await page.waitForFunction(()=>document.querySelector('#nativeSequenceStatus').textContent.includes('1 / 2｜別テスト録音を再生中'));
  assert.equal(await $('startNativeGuide').isDisabled(),true);assert.equal(await $('recordSong').isDisabled(),true);
  assert.equal(await $('stopNativeSequence').isDisabled(),false);
  await $('stopNativeSequence').click();await noLease();
  assert.match(await $('nativeSequenceStatus').textContent(),/聴取を止めました/);
  page.once('dialog',d=>d.accept());await $('playNativeSequence').click();
  await page.waitForFunction(()=>document.querySelector('#nativeSequenceStatus').textContent.includes('2 / 2｜'));
  assert.ok(await page.evaluate(async()=> (await navigator.locks.query()).held.some(l=>l.name==='vocal-analyzer-audio-v1')));
  await page.waitForFunction(()=>document.querySelector('#nativeSequenceStatus').textContent.includes('聴取が終わりました'));
  await noLease();assert.equal(await $('stopNativeSequence').isDisabled(),true);
  page.once('dialog',d=>d.accept());await $('playNativeSequence').click();
  await page.waitForFunction(()=>document.querySelector('#nativeSequenceStatus').textContent.includes('1 / 2｜'));
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden});
  await noLease();assert.match(await $('nativeSequenceStatus').textContent(),/画面を離れた/);
  assert.deepEqual(await page.evaluate(async()=>{
   const {createNativeTakeStore}=await import('/song-practice/take-store.mjs');return await createNativeTakeStore().list();
  }),savedBeforeSequence);
  assert.equal(Number(await $('nativeRecordedPitchChart').getAttribute('data-detected')),nativePitchPoints);
  await comparisonRow.locator('[data-native-history-action="observe"]').click();
  await page.waitForFunction(()=>document.querySelector('#nativeArchiveObserveName').textContent.includes('別テスト録音'));
  assert.equal(await $('nativeArchiveCompareListen').isDisabled(),false);
  await $('nativeArchiveObserveListen').click();await page.waitForFunction(()=>document.querySelector('#nativeArchiveObserveStatus').textContent.includes('保存した試用録音を再生中'));
  await $('nativeArchiveObserveStop').click();await noLease();
  await $('nativeArchiveCompareListen').click();await page.waitForFunction(()=>document.querySelector('#nativeArchiveObserveStatus').textContent.includes('今回の試用録音を再生中'));
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden});
  await noLease();assert.equal(await $('nativeArchiveObserveStop').isDisabled(),true);
  assert.equal(Number(await $('nativeRecordedPitchChart').getAttribute('data-detected')),nativePitchPoints);
  await comparisonRow.locator('[data-native-history-action="filter"]').click();
  page.once('dialog',d=>d.accept());await comparisonRow.locator('[data-native-history-action="delete"]').click();
  await page.waitForFunction(()=>document.querySelectorAll('#nativeHistoryRows li').length===1&&document.querySelector('#nativeSectionFilter').hidden);
  assert.equal(await $('nativeArchiveObservePanel').isVisible(),false);assert.equal(await nativeRow.count(),1);
  // The saved recording can be opened in a different tab without a
  // selected source or current take; listening is explicitly requested.
  const nativeHistoryPage=await context.newPage();nativeHistoryPage.on('pageerror',e=>errors.push(e.message));
  await nativeHistoryPage.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await nativeHistoryPage.goto(origin+'/song-practice/prep.html');
  await nativeHistoryPage.locator('#goToSavedTakes').click();assert.equal(await nativeHistoryPage.locator('#nativeMp3Setup').evaluate(e=>e.open),false);await nativeHistoryPage.locator('#nativeHistoryPanel > summary').click();
  await nativeHistoryPage.locator('#openNativeHistory').click();
  const otherNativeRow=nativeHistoryPage.locator('#nativeHistoryRows li');await otherNativeRow.waitFor();assert.match(await otherNativeRow.textContent(),/表現目標A/);
  assert.equal(await nativeHistoryPage.locator('#nativeMp3Ready').isVisible(),false);
  await otherNativeRow.locator('[data-native-history-action="listen"]').click();
  await nativeHistoryPage.waitForFunction(()=>document.querySelector('#nativeGuideHistoryStatus').textContent.includes('再生中'));
  await nativeHistoryPage.locator('#stopNativeHistory').click();await noLease();await nativeHistoryPage.close();
  assert.equal(await $('takeStatus').textContent(),priorStrict);
  await $('nativeMp3Start').fill('60');assert.equal(await $('nativeGuideGoalDraft').inputValue(),'');assert.match(await $('nativeGuideResultGoal').textContent(),/表現目標A/);
  // Listen to the recording-time range from the same selected File,
  // without reusing the prospective range, opening a mic, or restoring an
  // old guide into the current editor. Failed playback preserves the take.
  assert.equal(await $('listenNativeGuideSource').isVisible(),true);
  const nativeReviewMic=await page.evaluate(()=>window.__songMicCalls);
  await page.evaluate(()=>{window.__nativeDeny=true});
  await $('listenNativeGuideSource').click();
  await page.waitForFunction(()=>document.querySelector('#nativeGuideResultStatus').textContent.includes('再生できませんでした'));
  await noLease();assert.equal(await $('nativeGuideResultInfo').textContent(),guideResultText);
  await page.evaluate(()=>{window.__nativeDeny=false});
  const nativeReviewStarts=await page.evaluate(()=>window.__nativePlayCalls);
  await $('listenNativeGuideSource').click();
  await page.waitForFunction(()=>document.querySelector('#nativeGuideResultStatus').textContent.includes('録音時の曲の範囲を再生中'));
  assert.equal(await page.evaluate(()=>window.__nativePlayCalls),nativeReviewStarts+1);
  assert.ok(Math.abs(await page.evaluate(()=>window.__nativePlayStarts.at(-1))-61)<.2);
  assert.equal(await $('nativeMp3Start').inputValue(),'60');assert.equal(await $('recordSong').isDisabled(),true);
  assert.equal(await $('listenNativeGuide').isDisabled(),true);assert.equal(await $('stopNativeGuideListen').isDisabled(),false);
  await $('stopNativeGuideListen').click();await noLease();
  assert.match(await $('nativeGuideResultStatus').textContent(),/曲の聴取を止めました/);
  assert.equal(await page.evaluate(()=>window.__nativeMedia.every(el=>el.paused)),true);
  assert.equal(await $('nativeGuideResultInfo').textContent(),guideResultText);
  assert.match(await $('nativeGuideResultGoal').textContent(),/表現目標A/);
  assert.equal(await $('listenNativeGuide').isDisabled(),false);
  assert.equal(await page.evaluate(()=>window.__songMicCalls),nativeReviewMic);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=320),true);
  await $('clearNativeMp3').click();assert.equal(await $('nativeMp3Ready').isVisible(),false);
  assert.equal(await $('listenNativeGuideSource').isVisible(),false);
  await $('nativeMp3File').setInputFiles({name:'long-math.mp3',mimeType:'audio/mpeg',buffer:longData});
  await $('loadNativeMp3').click();await page.waitForFunction(()=>document.querySelector('#nativeMp3Status').textContent.includes('準備ができました'));
  assert.equal(await $('listenNativeGuideSource').isVisible(),false);
  await $('clearNativeMp3').click();assert.equal(await $('nativeMp3Ready').isVisible(),false);
  assert.equal(await $('listenTake').isDisabled(),false);assert.match(await $('readyText').textContent(),/61〜62秒/);
  assert.equal(await $('nativeGuideResultInfo').textContent(),guideResultText);
  assert.equal(Number(await $('nativeRecordedPitchChart').getAttribute('data-detected')),nativePitchPoints);
  page.once('dialog',d=>d.accept());await $('clearNativeGuide').click();assert.equal(await $('nativeGuideResult').isVisible(),false);assert.equal(await $('nativeRecordedPitchChart').getAttribute('data-detected'),null);assert.equal(await $('takeStatus').textContent(),priorStrict);
  assert.equal(await nativeRow.count(),1);page.once('dialog',d=>d.dismiss());await nativeRow.locator('[data-native-history-action="delete"]').click();assert.equal(await nativeRow.count(),1);
  page.once('dialog',d=>d.accept());await nativeRow.locator('[data-native-history-action="delete"]').click();
  await page.waitForFunction(()=>document.querySelector('#nativeGuideHistoryStatus').textContent.includes('まだありません'));
  assert.equal(await nativeRow.count(),0);assert.equal(await $('takeStatus').textContent(),priorStrict);


  // Independent native history schema/backup and capacity checks after UI deletion.
  // Use the actual captured mathematical WebM from the earlier UI trial,
  // and synthetic explicit reference-position metadata for storage tests.
  const nativeStoreReport=await page.evaluate(async bytes=>{
   const {createTakeStore,createNativeTakeStore}=await import('/song-practice/take-store.mjs');
   const {NATIVE_TAKE_SCHEMA,NATIVE_TAKE_LIMIT}=await import('/song-practice/native-take-metadata.mjs');
   const {encodeNativeTakeBackup,readNativeTakeBackup,readTakeBackup}=await import('/song-practice/take-backup.mjs');
   const ordinary=createTakeStore(),native=createNativeTakeStore(),old=JSON.stringify(await ordinary.list());
   const blob=new Blob([Uint8Array.from(bytes)],{type:'audio/webm;codecs=opus'}),ac=new AudioContext({sampleRate:48000});
   let buffer;try{buffer=await ac.decodeAudioData(await blob.arrayBuffer())}finally{await ac.close()}
   const audio={channels:Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c).slice()),blob};
   const goal={id:crypto.randomUUID(),text:'数学目標',createdAt:0},reflection={good:'数学確認',next:'',updatedAt:1};
   const meta={schema:NATIVE_TAKE_SCHEMA,id:crypto.randomUUID(),recordedAt:2,label:'数学試験',sourceName:'fixture.mp3',
    requestedStartMs:61000,requestedEndMs:63000,seekPositionMs:61000,mediaEndPositionMs:63010,playingEventDelayMs:10,
    sampleRate:buffer.sampleRate,frames:buffer.length,channelCount:buffer.numberOfChannels,blobBytes:blob.size,goal};
   const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   const eqBytes=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
   async function reject(f){try{await f()}catch{return true}return false}
   if((await native.list()).length!==0||!await reject(()=>ordinary.saveGuide(meta,audio)))throw Error('wrong store accepted');
   const saved=await native.save(meta,audio),row=await native.read(meta.id);
   if(!eq(row.metadata,saved)||!eqBytes(new Uint8Array(await row.blob.arrayBuffer()),Uint8Array.from(bytes))||
      !row.channels.every((x,i)=>eqBytes(x,audio.channels[i])))throw Error('native archive readback mismatch');
   if(!await reject(()=>native.save(meta,audio))||!await reject(()=>native.save({...meta,id:crypto.randomUUID(),referenceLeadMs:200},audio)))throw Error('duplicate/invalid native record accepted');
   const changed=await native.setFavorite(meta.id,true);
   const reviewed=await native.setReflection(meta.id,null,reflection);
   if(!changed.favorite||!eq(reviewed.goal,goal)||!eq(reviewed.reflection,reflection)||!await reject(()=>native.setReflection(meta.id,null,{...reflection,good:'stale'})))throw Error('native metadata mutation');
   const after=await native.read(meta.id),pack=await encodeNativeTakeBackup(after.metadata,after.channels,after.blob),restored=readNativeTakeBackup(pack);
   if(!eqBytes(new Uint8Array(await restored.blob.arrayBuffer()),Uint8Array.from(bytes))||!eqBytes(new Uint8Array(await encodeNativeTakeBackup(restored.metadata,restored.channels,restored.blob)),new Uint8Array(pack))||
      !await reject(()=>readTakeBackup(pack)))throw Error('native backup changed or wrong reader accepted');
   await native.remove(meta.id);await native.save(restored.metadata,{channels:restored.channels,blob:restored.blob});
   const ids=[meta.id];
   for(let i=1;i<NATIVE_TAKE_LIMIT;i++){const id=crypto.randomUUID();ids.push(id);await native.save({...meta,id,recordedAt:i+2},audio)}
   if((await native.list()).length!==NATIVE_TAKE_LIMIT||!await reject(()=>native.save({...meta,id:crypto.randomUUID()},audio)))throw Error('native cap failed');
   for(const id of ids)await native.remove(id);
   // Capacity independently of count: mathematical zero-filled arrays and
   // an EBML-signature-only blob, not a decoded musical/voice file.
   const largeChannels=[new Float32Array(96000*14),new Float32Array(96000*14)],largeBytes=new Uint8Array(2*1024*1024);
   largeBytes.set([0x1a,0x45,0xdf,0xa3]);const largeBlob=new Blob([largeBytes],{type:'audio/webm'}),largeAudio={channels:largeChannels,blob:largeBlob};
   const large={...meta,requestedEndMs:71000,mediaEndPositionMs:71000,sampleRate:96000,frames:96000*14,channelCount:2,blobBytes:largeBlob.size};
   const bigIds=[crypto.randomUUID(),crypto.randomUUID()];
   for(const id of bigIds)await native.save({...large,id},largeAudio);
   if(!await reject(()=>native.save({...large,id:crypto.randomUUID()},largeAudio))||(await native.list()).length!==2)throw Error('native byte cap failed');
   for(const id of bigIds)await native.remove(id);
   if((await native.list()).length||old!==JSON.stringify(await ordinary.list()))throw Error('native/old store isolation failed');
   return {roundtrip:true,countCap:NATIVE_TAKE_LIMIT,byteCap:true,oldCount:JSON.parse(old).length};
  },[...longGuideBytes]);
  assert.equal(nativeStoreReport.roundtrip,true);assert.equal(nativeStoreReport.byteCap,true);
  console.log('PASS independent native take archive '+JSON.stringify(nativeStoreReport));

  const stale=await context.newPage(),staleErrors=[];
  stale.on('pageerror',e=>staleErrors.push(e.message));
  await stale.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();blocked.push(r.request().url());return r.abort()});
  await stale.goto(origin+'/song-practice/prep.html?stale=1');
  await stale.waitForFunction(()=>!!document.getElementById('previewVersionNotice'));
  assert.match(await stale.locator('#previewVersionNotice').textContent(),/版が合っていません/);
  assert.equal(await stale.locator('#recordSong').count(),0);assert.deepEqual(staleErrors,[]);
  assert.equal(await stale.locator('#previewReload').getAttribute('href').then(u=>new URL(u).origin),origin);
  await stale.goto(origin+'/song-practice/prep.html');await stale.locator('#loadDemo').waitFor();
  await stale.locator('#goToSavedTakes').click();await stale.locator('#openArchive').click();
  await stale.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('件'));
  const savedBefore=await stale.locator('#archiveRows > div').count();assert.ok(savedBefore>0);
  await stale.route('**/song-practice/preview-version.json?*',r=>r.fulfill({status:200,contentType:'application/json',body:'{"version":"20991231-2359-a"}'}));
  await stale.locator('#previewUpdatePanel summary').click();await stale.locator('#checkPreviewVersion').click();
  await stale.locator('#applyPreviewUpdate').waitFor({state:'visible'});
  stale.once('dialog',d=>d.accept());await Promise.all([stale.waitForURL(u=>u.pathname==='/song-practice/prep.html'&&u.searchParams.get('v')?.startsWith('20991231-2359-a-')),stale.locator('#applyPreviewUpdate').click()]);
  await stale.locator('#goToSavedTakes').click();await stale.locator('#openArchive').click();
  await stale.waitForFunction(()=>document.querySelector('#archiveListStatus').textContent.includes('件'));
  assert.equal(await stale.locator('#archiveRows > div').count(),savedBefore);assert.deepEqual(staleErrors,[]);
  await stale.close();
  await page.waitForFunction(()=>window.__captureTestContexts.every(c=>c.state==='closed'));
  const contexts=await page.evaluate(()=>({count:window.__captureTestContexts.length,unique:new Set(window.__captureTestContexts).size}));
  assert.ok(contexts.count>=3);assert.equal(contexts.count,contexts.unique);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  console.log('PASS native song preparation UI: 320px, explicit local import/play, range validation, aligned pair, mixing, failed replacement, stop/clear, cross-tab native microphone/playback lease, old recording retained, no implicit storage or external network');
  await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1});
