// Test exact browser functions without needing a real microphone or a browser.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {detectPeriodicMotion,detectPeriodicMotionAsync}=require('./periodic-motion-probe.cjs');
const {analyzePCM}=require('./reanalyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(match[1]); // parse each inline script
function el(){return {children:[],textContent:'',style:{},value:'',src:'',replaceChildren(){this.children=[]},append(child){this.children.push(child)}};}
const e=Object.fromEntries(['motionResults','techResults','motionStatus','techStatus','motionLayer','detailAudio','detailZoom','detailPosition'].map(id=>[id,el()]));
const start=html.indexOf('function seekAnalysisEvent'),end=html.indexOf('let detailStart=',start);
const ui=html.slice(start,end)+'\nfunction resetPeriodicCycleUI(){} function renderInputSupport(){} function resetGlideUI(){} function resetVoiceReferenceUI(){} function resetDynamicReferenceUI(){} function resetSustainedRangeUI(){}';
const harness=new Function('$','document',ui+`
let offlineResult=null,detailSpan=0,detailStart=0,calls=0;
function drawOffline(){calls++} function renderPitchSummary(){} function renderOctaveAlternatives(){} function renderHigherHarmonicAlternatives(){} function renderPitchCenters(){}
return {set(x){offlineResult=x;renderTechniques()},analysisGraphEvents,state(){return {detailSpan,detailStart,calls}}};
`)(id=>e[id],{createElement:el});
const frames=Array.from({length:500},(_,i)=>({t:i*.01,f:220*2**(150*Math.sin(2*Math.PI*5.5*i*.01)/1200)}));
const motion=detectPeriodicMotion(frames);
assert.equal(motion.length,1);
const legacy=[{type:'ビブラート',start_s:.1,end_s:1.8,rate_hz:5,depth_cent:100,period_cv_pct:2,depth_cv_pct:4},{type:'しゃくり候補',start_s:2,end_s:2.4,change_cent:140}];
const result={techniques:legacy,periodicMotion:motion};
harness.set(result);
assert.equal(e.motionResults.children.length,1);assert.equal(e.techResults.children.length,2);
assert.match(e.motionResults.children[0].textContent,/Hz・全幅/);
assert.match(e.techResults.children[0].textContent,/ビブラート候補.*周期CV/);
assert.deepEqual(harness.analysisGraphEvents(result,'periodic'),[legacy[1],...motion]);
assert.deepEqual(harness.analysisGraphEvents(result,'legacy'),legacy);
assert.deepEqual(harness.analysisGraphEvents(result,'centers'),[]);
assert.deepEqual(harness.analysisGraphEvents({techniques:legacy},'periodic'),legacy);
e.detailAudio.src='blob:local';e.motionResults.children[0].onclick();
assert.equal(e.motionLayer.value,'periodic');assert.equal(e.detailAudio.currentTime,motion[0].start_s);
assert.equal(harness.state().detailSpan,3);assert.equal(harness.state().calls,1);
e.techResults.children[0].onclick();assert.equal(e.motionLayer.value,'legacy');
harness.set({techniques:legacy,periodicMotion:[]});assert.match(e.motionStatus.textContent,/参考区間なし/);assert.equal(e.motionResults.children.length,0);
harness.set({techniques:legacy});assert.match(e.motionStatus.textContent,/参考計測がありません/);
harness.set(null);assert.equal(e.techResults.children.length,0);assert.match(e.motionStatus.textContent,/高密度再解析後/);

(async()=>{
  const progress=[];assert.deepEqual(await detectPeriodicMotionAsync(frames,t=>progress.push(t)),motion);
  assert.ok(progress.length>0&&progress.every((t,i)=>i===0||t>progress[i-1]));
  // Known procedural FM sustained tone (not a song): actual PCM through F0 path.
  const rate=48000,n=rate*3,f0=220,width=150,vibrato=6;let phase=0;
  const pcm=Float32Array.from({length:n},(_,i)=>{const f=f0*2**(width/2*Math.sin(2*Math.PI*vibrato*i/rate)/1200);phase+=2*Math.PI*f/rate;return .3*Math.sin(phase);});
  const a=analyzePCM(pcm,rate);
  assert.equal(a.periodicMotionAlgorithm,'detrended-local-sinusoid-v1');
  assert.ok(a.periodicMotion.length);
  assert.deepEqual(a.periodicMotion,detectPeriodicMotion(a.frames));
  assert.deepEqual(JSON.parse(JSON.stringify(a.periodicMotion)),a.periodicMotion);
  const best=a.periodicMotion.reduce((a,b)=>a.duration_s>b.duration_s?a:b);
  assert.ok(Math.abs(best.rate_hz-vibrato)<.3&&Math.abs(best.depth_cent-width)<20,JSON.stringify(best));
  console.log('PASS integrated periodic UI, graph layers, old/new/empty states, async equality, actual FM PCM and JSON');
})().catch(e=>{console.error(e);process.exitCode=1;});
