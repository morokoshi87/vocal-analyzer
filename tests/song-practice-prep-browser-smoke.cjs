'use strict';
// Isolated mobile-width UI test with explicit local WAV Files. No real
// microphone, song recording, account, storage or external requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const routes=new Set(['/song-practice/prep.html','/song-practice/prep.mjs','/song-practice/timeline.mjs','/song-practice/transport.mjs','/song-practice/local-assets.mjs']);
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(routes.has(p)){res.writeHead(200,{'Content-Type':p.endsWith('.html')?'text/html; charset=utf-8':'text/javascript'});res.end(fs.readFileSync(path.join(root,p.slice(1))))}
 else if(p==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<title>Base placeholder</title>')}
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
   window.__audioEvents={contexts:0,starts:0,stops:0,gains:[]};
   const Native=window.AudioContext;
   window.AudioContext=class extends Native{
    constructor(...a){super(...a);window.__audioEvents.contexts++}
    createBufferSource(){const s=super.createBufferSource(),start=s.start.bind(s),stop=s.stop.bind(s);s.start=(...a)=>{window.__audioEvents.starts++;return start(...a)};s.stop=(...a)=>{window.__audioEvents.stops++;return stop(...a)};return s}
    createGain(){const g=super.createGain(),set=g.gain.setValueAtTime.bind(g.gain);g.gain.setValueAtTime=(v,t)=>{window.__audioEvents.gains.push(v);return set(v,t)};return g}
   };
  });
  await page.goto(origin+'/song-practice/prep.html');
  const $=id=>page.locator('#'+id),visible=async(id,expected)=>assert.equal(await $(id).isVisible(),expected);
  const events=()=>page.evaluate(()=>window.__audioEvents);
  assert.equal((await events()).contexts,0);await visible('controls',false);
  await $('mixFile').setInputFiles(wav('fixture-mix.wav',.8,137));
  assert.equal((await events()).contexts,0);await visible('controls',false);
  await $('load').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('準備ができました'));
  assert.equal((await events()).starts,0);await visible('controls',true);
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
  await $('clear').click();await visible('controls',false);assert.match(await $('readyText').textContent(),/ありません/);
  assert.equal(await page.evaluate(()=>localStorage.length),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=320),true);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  console.log('PASS native song preparation UI: 320px, explicit local import/play, range validation, aligned pair, mixing, failed replacement, stop/clear, zero storage/network');
  await context.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(e=>{console.error(e);process.exitCode=1});
