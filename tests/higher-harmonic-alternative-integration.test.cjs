'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const {analyzePCM}=require('./reanalyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
const src=html.slice(html.indexOf('// BEGIN HIGHER HARMONIC ALTERNATIVES'),html.indexOf('// END HIGHER HARMONIC ALTERNATIVES'));
const {detectHigherHarmonicAlternatives,detectHigherHarmonicAlternativesAsync,higherHarmonicAggregate}=new Function(src+';return {detectHigherHarmonicAlternatives,detectHigherHarmonicAlternativesAsync,higherHarmonicAggregate}')();
const alias=html.slice(html.indexOf('// BEGIN OCTAVE ALTERNATIVES UI'),html.indexOf('// END OCTAVE ALTERNATIVES UI'));
function el(){return {textContent:'',style:{},children:[],replaceChildren(){this.children=[]},append(b){this.children.push(b)}}}
const elements={higherHarmonicStatus:el(),higherHarmonicResults:el(),motionLayer:{value:'legacy'}};
const ui=new Function('$','document',alias+`
 let offlineResult=null,last=null;function seekAnalysisEvent(e,layer){last={e,layer}}
 return {set(r){offlineResult=r;renderHigherHarmonicAlternatives()},notice:formatOctaveNotice,click(){return last}}
`)(id=>elements[id],{createElement:el});
const sr=12000,d=.9,f=205;
function wave(mixed){
 return Float32Array.from({length:sr*d},(_,i)=>{
  const t=i/sr,ph=2*Math.PI*f*t,blend=Math.max(0,Math.min(1,(t-.31)/.02,(.59-t)/.02));
  return .17*((1-blend)*Math.sin(ph)+blend*(Math.sin(5*ph+.4)+(mixed?.24*Math.sin(4*ph+.8):0)));
 });
}
(async()=>{
 const x=wave(true),a=analyzePCM(x,sr),before=JSON.stringify(a.frames),r=a.higherHarmonicAlternatives;
 assert.ok(r.events.length>0,JSON.stringify(r));assert.ok(r.context_supported_frame_count>=5);
 assert.deepEqual(r,detectHigherHarmonicAlternatives(x,sr,a.frames,a.hopSamples/sr));
 const progress=[];assert.deepEqual(await detectHigherHarmonicAlternativesAsync(x,sr,a.frames,a.hopSamples/sr,v=>progress.push(v)),r);
 assert.equal(progress.at(-1),1);assert.equal(JSON.stringify(a.frames),before);
 assert.equal(a.algorithm,'centered-yin-v7-rapid-gap-evidence');
 assert.ok(r.events.every(e=>e.ratio>=3&&e.ratio<=8&&e.start_s>=0&&e.end_s<=d&&e.frame_count>=5&&e.normalized_peak>=.015));
 assert.equal(analyzePCM(wave(false),sr).higherHarmonicAlternatives.events.length,0);
 const pure=Float32Array.from({length:sr*d},(_,i)=>.15*Math.sin(2*Math.PI*f*5*i/sr));
 assert.equal(analyzePCM(pure,sr).higherHarmonicAlternatives.events.length,0);
 // Exact raw run with no context cannot produce an event.
 const frames=Array.from({length:140},(_,i)=>({t:i*.01,f:1000,q:.99}));
 const raw=frames.map((p,i)=>i>=40&&i<70?{f:200,candidate:200,k:5,q:.99,peak:.03}:null);
 assert.equal(higherHarmonicAggregate(frames,raw,1.4,.01).events.length,0);
 for(let i=0;i<40;i++)frames[i].f=200;
 assert.equal(higherHarmonicAggregate(frames,raw,1.4,.01).events.length,0);
 for(let i=70;i<110;i++)frames[i].f=200;
 assert.equal(higherHarmonicAggregate(frames,raw,1.4,.01).events.length,1);
 for(let i=70;i<110;i++)frames[i].gapRecoveryHz=200;
 assert.equal(higherHarmonicAggregate(frames,raw,1.4,.01).events.length,0);
 ui.set(null);assert.match(elements.higherHarmonicStatus.textContent,/高密度再解析後/);
 ui.set({});assert.match(elements.higherHarmonicStatus.textContent,/ありません/);
 ui.set({higherHarmonicAlternatives:null});assert.match(elements.higherHarmonicStatus.textContent,/失敗/);
 ui.set({higherHarmonicAlternatives:{events:[],context_supported_frame_count:0}});assert.match(elements.higherHarmonicStatus.textContent,/保証/);
 ui.set(a);assert.equal(elements.higherHarmonicResults.children.length,r.events.length);
 assert.match(elements.higherHarmonicResults.children[0].textContent,/低い周期候補/);
 elements.higherHarmonicResults.children[0].onclick();assert.equal(ui.click().e.start_s,r.events[0].start_s);
 assert.match(ui.notice(a,{start_s:0,end_s:d}),/高い倍音と別周期/);assert.equal(ui.notice(a,{start_s:d,end_s:d+1}),'');
 assert.ok(html.includes('higherHarmonicAlternatives=await detectHigherHarmonicAlternativesAsync(x,sr,frames,hop/sr'));
 console.log('PASS contextual higher harmonic alternative: PCM, non-mutating sync/async, pure high, overlap, context, UI and integration');
})().catch(e=>{console.error(e);process.exitCode=1});
