'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const {measureCycles}=require('./periodic-cycle-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
function el(){return {children:[],style:{},textContent:'',value:'',disabled:false,replaceChildren(){this.children=[];this.value=''},append(x){this.children.push(x)}}}
const ids=['cycleCandidate','cycleAnalyze','cycleMode','cycleSummary','cycleRows','start','offlineRun','shareBundle'];
const e=Object.fromEntries(ids.map(id=>[id,el()]));e.cycleMode.value='crest_to_crest';
const a=html.indexOf('// BEGIN PERIODIC CYCLE UI'),b=html.indexOf('// END PERIODIC CYCLE UI');
const h=new Function('$','document','measurePeriodicCycles',html.slice(a,b)+`
let offlineResult=null,running=false,last=null;function refreshPeriodicPracticeControls(){} function renderPeriodicPractice(){} function seekAnalysisEvent(c,layer){last={c,layer}}
return {set(r){offlineResult=r;resetPeriodicCycleUI()},get(){return offlineResult?.periodicCycleDetail},seek(){return last},busy(v){running=v;refreshPeriodicCycleControls()}};
`)(id=>e[id],{createElement:el},measureCycles);
h.set(null);assert.equal(e.cycleAnalyze.disabled,true);assert.equal(e.cycleMode.disabled,true);assert.match(e.cycleSummary.textContent,/高密度/);
h.set({periodicMotion:[]});assert.match(e.cycleSummary.textContent,/計測可能な周期候補なし/);
h.set({});assert.equal(e.cycleCandidate.disabled,true);
const sr=12000;let phase=0;
const pcm=Float32Array.from({length:sr*4},(_,i)=>{const t=i/sr,hz=220*2**((35+15*t)*Math.sin(2*Math.PI*5*t)/1200);phase+=2*Math.PI*hz/sr;return .2*Math.sin(phase)+.06*Math.sin(2*phase+.2)});
const analysis=analyzePCM(pcm,sr),before=JSON.stringify(analysis);assert.ok(analysis.periodicMotion.length);
h.set(analysis);assert.equal(e.cycleCandidate.children.length,analysis.periodicMotion.length+1);assert.equal(e.cycleAnalyze.disabled,true);
e.cycleCandidate.value='0';e.cycleCandidate.onchange();assert.equal(e.cycleAnalyze.disabled,false);
e.cycleAnalyze.onclick();const result=h.get();assert.equal(result.measurement,'local-extrema-cycle-v1');assert.equal(result.event_index,0);
assert.deepEqual({...result,event_index:undefined},{...measureCycles(analysis.frames,analysis.periodicMotion[0]),event_index:undefined});
assert.ok(result.crest_to_crest.count>10);assert.ok(result.crest_to_crest.extent_cent.max>result.crest_to_crest.extent_cent.min+30);
assert.match(e.cycleSummary.textContent,/山→山.*完全周期/);assert.match(e.cycleSummary.textContent,/谷→谷.*完全周期/);
assert.equal(e.shareBundle.disabled,true);assert.equal(e.cycleMode.disabled,false);assert.equal(e.cycleRows.children.length,result.crest_to_crest.count);
e.cycleRows.children[0].onclick();assert.equal(h.seek().layer,'periodic');assert.equal(h.seek().c.start_s,result.crest_to_crest.cycles[0].start_s);
e.cycleMode.value='trough_to_trough';e.cycleMode.onchange();assert.equal(e.cycleRows.children.length,result.trough_to_trough.count);assert.equal(h.get(),result);
h.busy(true);assert.equal(e.cycleCandidate.disabled,true);assert.equal(e.cycleAnalyze.disabled,true);assert.equal(e.cycleMode.disabled,true);assert.equal(e.cycleRows.children[0].disabled,true);
const oldSeek=h.seek();e.cycleRows.children[0].onclick();assert.equal(h.seek(),oldSeek);e.cycleAnalyze.onclick();assert.equal(h.get(),result);h.busy(false);
assert.deepEqual(JSON.parse(JSON.stringify(result)),result);assert.ok(html.includes('cycleSnapshot!==offlineResult?.periodicCycleDetail'));
e.cycleCandidate.value='';e.cycleCandidate.onchange();assert.equal(h.get(),undefined);assert.equal(e.cycleRows.children.length,0);assert.equal(JSON.stringify(analysis),before);
// Very short or unvoiced candidate: no fabricated cycle/CV. Recovered and
// lower-period context remain warnings, not hidden corrections.
const frames=Array.from({length:301},(_,i)=>({t:i/100,f:220*2**(75*Math.sin(2*Math.PI*5*i/100)/1200),...(i>110&&i<120?{gapRecoveryHz:220}:{})}));
const candidate={start_s:0,end_s:3,rate_hz:5,depth_cent:150};
h.set({frames,periodicMotion:[candidate],octaveAlternatives:{events:[{direction:'lower',start_s:.8,end_s:1.4}]}});
e.cycleMode.value='crest_to_crest';e.cycleCandidate.value='0';e.cycleCandidate.onchange();e.cycleAnalyze.onclick();
assert.match(e.cycleSummary.textContent,/急変補正を含む参考周期/);assert.match(e.cycleSummary.textContent,/低い別周期/);
assert.ok(e.cycleRows.children.some(b=>b.textContent.includes('急変補正')));
h.set({frames:[],periodicMotion:[candidate]});e.cycleCandidate.value='0';e.cycleCandidate.onchange();e.cycleAnalyze.onclick();
assert.equal(h.get().crest_to_crest.count,0);assert.match(e.cycleSummary.textContent,/3周期以上/);assert.equal(e.cycleRows.children.length,0);
h.set(null);assert.equal(e.cycleAnalyze.disabled,true);assert.equal(e.cycleMode.disabled,true);
console.log('PASS per-cycle UI: selected candidate, two reference phases, known PCM, export invalidation, controls, seek, warnings, insufficient and reset');
