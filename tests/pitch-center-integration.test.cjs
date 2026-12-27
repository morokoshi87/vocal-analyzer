'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {analyzePCM}=require('./reanalyze.cjs');
const {detectCenters,detectPitchCentersAsync}=require('./pitch-center-probe.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
const a=html.indexOf('// BEGIN PITCH CENTERS UI'),b=html.indexOf('// END PITCH CENTERS UI');
assert.ok(a>=0&&b>a);
function el(){return {textContent:'',style:{},children:[],replaceChildren(){this.children=[]},append(c){this.children.push(c)}}}
const elements=Object.fromEntries(['centerStatus','centerResults','centerMoveStatus','centerMoveResults'].map(id=>[id,el()]));
const ui=new Function('$','document',html.slice(a,b)+`
let offlineResult=null,last=null;
function name(m){const names=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];return names[(m%12+12)%12]+(Math.floor(m/12)-1)}
function seekAnalysisEvent(e,layer){last={e,layer}}
function octaveOverlap(a,e){return (a?.octaveAlternatives?.events||[]).filter(x=>x.direction==='lower'&&x.start_s<e.end_s&&x.end_s>e.start_s)}
return {set(r){offlineResult=r;renderPitchCenters()},format:formatPitchCenter,draw:drawPitchCenterOverlay,click(){return last}};
`)(id=>elements[id],{createElement:el});
ui.set(null);assert.match(elements.centerStatus.textContent,/高密度再解析後/);
ui.set({});assert.match(elements.centerStatus.textContent,/ありません/);
ui.set({pitchCenters:null});assert.match(elements.centerStatus.textContent,/失敗/);
ui.set({pitchCenters:{centers:[],movements:[],rejected_drift_groups:3}});
assert.match(elements.centerStatus.textContent,/3 件は表示対象外/);
assert.equal(elements.centerResults.children.length,0);
assert.match(ui.format(-1200),/^A3 0cent/);
assert.match(ui.format(-1180),/^A3 \+20cent/);
assert.match(ui.format(-1220),/^A3 -20cent/);
const frames=Array.from({length:401},(_,i)=>({t:i*.01,f:220*2**((i<180?0:i>200?300:300*(i-180)/20)/1200)}));
const r=detectCenters(frames,[{start_s:1.3,end_s:2.7}]);
assert.equal(r.centers.length,2);assert.equal(r.movements.length,1);
ui.set({pitchCenters:r,octaveAlternatives:{events:[{direction:'lower',start_s:0,end_s:.7}]}});
assert.match(elements.centerResults.children[0].textContent,/A3.*平滑中心の全幅.*低い別周期/);
assert.match(elements.centerResults.children[1].textContent,/C4/);
assert.match(elements.centerMoveResults.children[0].textContent,/差 \+300cent.*支持端間隔.*周期変動と重なる/);
elements.centerMoveResults.children[0].onclick();assert.equal(ui.click().layer,'centers');
assert.equal(ui.click().e.start_s,r.movements[0].start_s);
elements.centerResults.children[0].onclick();assert.equal(ui.click().e.start_s,r.centers[0].start_s);
let coords=[],dash;
const g={save(){},restore(){},setLineDash(d){dash=d},beginPath(){},stroke(){},moveTo(x,y){coords.push([x,y])},lineTo(x,y){coords.push([x,y])}};
ui.draw(g,t=>t,mid=>mid,.5,1,{pitchCenters:r});
assert.deepEqual(dash,[6,4]);assert.equal(coords.length,2);assert.equal(coords[0][0],.5);assert.equal(coords[1][0],1);
assert.ok(Math.abs(coords[0][1]-57)<1e-6);
ui.set(null);assert.equal(elements.centerResults.children.length,0);assert.equal(elements.centerMoveResults.children.length,0);
// Actual PCM: known single-tone practice, not an existing musical passage.
function pcm(seconds,centFn,rate=12000){let phase=0;return Float32Array.from({length:Math.round(seconds*rate)},(_,i)=>{phase+=2*Math.PI*220*2**(centFn(i/rate)/1200)/rate;return .2*Math.sin(phase)})}
(async()=>{
 const sr=12000,steady=analyzePCM(pcm(3,t=>70*Math.sin(2*Math.PI*6*t)),sr);
 assert.equal(steady.pitchCenters.measurement,'dual-scale-pitch-center-v2');
 assert.ok(steady.pitchCenters.centers.length>=1);
 assert.ok(steady.pitchCenters.centers.every(c=>Math.abs(c.center_cent+1200)<10));
 assert.deepEqual(steady.pitchCenters,detectCenters(steady.frames,steady.periodicMotion));
 assert.deepEqual(JSON.parse(JSON.stringify(steady.pitchCenters)),steady.pitchCenters);
 assert.deepEqual(await detectPitchCentersAsync(steady.frames,steady.periodicMotion),steady.pitchCenters);
 const glide=analyzePCM(pcm(6,t=>100*t),sr);
 assert.equal(glide.pitchCenters.centers.length,0);
 assert.equal(glide.pitchCenters.movements.length,0);
 const next=analyzePCM(pcm(4,t=>300*Math.min(1,Math.max(0,(t-1.8)/.2))),sr);
 assert.equal(next.pitchCenters.centers.length,2);
 assert.equal(next.pitchCenters.movements.length,1);
 assert.ok(Math.abs(next.pitchCenters.movements[0].change_cent-300)<10);
 assert.deepEqual(await detectPitchCentersAsync(next.frames,next.periodicMotion),next.pitchCenters);
 assert.ok(html.includes('pitchCenters=await detectPitchCentersAsync(frames,periodicMotion)'));
 assert.ok(html.includes("if($('motionLayer').value==='centers')drawPitchCenterOverlay"));
 console.log('PASS pitch-center UI, reference/empty/error states, center overlay, seek, actual PCM, JSON and async equality');
})().catch(e=>{console.error(e);process.exitCode=1;});
