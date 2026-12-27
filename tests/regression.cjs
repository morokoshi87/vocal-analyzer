const assert=require('node:assert/strict'),fs=require('node:fs');const html=fs.readFileSync('index.html','utf8');for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(m[1].trim())new Function(m[1]);const detect=new Function(html.slice(html.indexOf('function detectTechniques'),html.indexOf('function renderTechniques'))+';return detectTechniques')();
const make=(f,n=200)=>Array.from({length:n},(_,i)=>({t:i/100,f:f(i/100)===null?null:220*2**(f(i/100)/1200)}));let count=0;function check(name,fn){fn();count++;console.log('PASS '+name)}
check('steady',()=>assert.equal(detect(make(()=>0)).length,0));check('silence',()=>assert.equal(detect(make(()=>null)).length,0));check('jump',()=>assert.equal(detect(make(t=>t>1?300:0)).length,0));for(const rate of [4,5,6,7])for(const depth of [60,100,160])check('vibrato '+rate+' '+depth,()=>{let e=detect(make(t=>depth/2*Math.sin(2*Math.PI*rate*t))).find(e=>e.type==='ビブラート');assert.ok(e);assert.ok(Math.abs(e.rate_hz-rate)<.3);assert.ok(Math.abs(e.depth_cent-depth)<depth*.25);assert.ok(Number.isFinite(e.period_cv_pct))});for(const d of [200,300,500]){check('scoop '+d,()=>assert.ok(detect(make(t=>Math.min(d,t*d/.3))).some(e=>e.type==='しゃくり候補')));check('fall '+d,()=>assert.ok(detect(make(t=>-Math.max(0,t-1.69)*d/.3)).some(e=>e.type==='フォール候補')))}console.log(count+' tests passed');
const pitch=new Function(html.slice(html.indexOf('function centeredCandidates'),html.indexOf('function detectTechniques'))+';return {offlineFrame,trackOffline,spectralRefine}')();
function audio(f){const sr=12000,x=new Float32Array(sr*2);let phase=0;for(let i=0;i<x.length;i++){phase+=2*Math.PI*f(i/sr)/sr;x[i]=.15*Math.sin(phase)}let frames=[];for(let i=0;i<x.length;i+=120)frames.push(pitch.offlineFrame(x,sr,i,.005));pitch.trackOffline(frames);for(const p of frames)pitch.spectralRefine(x,sr,p);return frames}
for(const f of [55,110,220,440,880,1760,2000])check('audio pitch '+f,()=>{let a=audio(()=>f).slice(10,-10);assert.ok(a.filter(p=>p.f&&Math.abs(1200*Math.log2(p.f/f))<10).length/a.length>.95)});
check('audio silence',()=>assert.equal(audio(()=>0).filter(p=>p.f).length,0));
check('audio vibrato end to end',()=>{let e=detect(audio(t=>220*2**(50*Math.sin(2*Math.PI*5*t)/1200))).find(e=>e.type==='ビブラート');assert.ok(e);assert.ok(Math.abs(e.rate_hz-5)<.3)});
console.log(count+' total tests passed');
for(const d of [-300,300])check('interior glide '+d,()=>assert.equal(detect(make(t=>d*Math.max(0,Math.min(1,(t-.5)/.3)))).length,0));
console.log(count+' total tests passed');
// Glide event bounds remain trimmed; estimate total pitch change from the stable candidate endpoints.
for(const magnitude of [200,300,500])for(const duration of [.15,.3,.5])for(const dir of [1,-1])check('glide amplitude '+magnitude+' '+duration+' '+dir,()=>{
 const start=1.99-duration;
 const f=dir>0?t=>Math.min(magnitude,t*magnitude/duration):t=>-Math.max(0,t-start)*magnitude/duration;
 const events=detect(make(f)),e=events.find(e=>e.type===(dir>0?'しゃくり候補':'フォール候補'));
 assert.ok(e);assert.equal(events.length,1);
 assert.ok(Math.abs(e.change_cent-dir*magnitude)<=magnitude*.08);
 assert.ok(e.estimate_start_s<=e.start_s&&e.estimate_end_s>=e.end_s);
 assert.ok(Math.abs(e.duration_s-(e.end_s-e.start_s))<1e-9);
});
// Interior legato motion and a rapid jump should not become edge techniques.
for(const dir of [1,-1])for(const delay of [.25,.5,1])check('interior negative '+dir+' '+delay,()=>assert.equal(detect(make(t=>dir*300*Math.max(0,Math.min(1,(t-delay)/.3)))).length,0));
console.log(count+' total tests passed');
