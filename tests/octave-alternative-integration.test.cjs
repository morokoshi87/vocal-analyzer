'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {analyzePCM}=require('./reanalyze.cjs');
const {detectOctaveAlternatives,octaveAggregate}=require('./octave-alternative-probe.cjs');
const {classify,combine}=require('./octave-alternative-compare.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
for(const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
const a=html.indexOf('// BEGIN OCTAVE ALTERNATIVES UI\n'),b=html.indexOf('// END OCTAVE ALTERNATIVES UI');
assert.ok(a>=0&&b>a);
function el(){return {textContent:'',style:{},children:[],replaceChildren(){this.children=[]},append(c){this.children.push(c)}}}
const elements={octaveStatus:el(),octaveResults:el(),motionLayer:{value:'legacy'}};
const ui=new Function('$','document',html.slice(a,b)+`
let offlineResult=null,last=null;
function seekAnalysisEvent(e,layer){last={e,layer}}
return {set(r){offlineResult=r;renderOctaveAlternatives()},notice:formatOctaveNotice,click(){return last}};
`)(id=>elements[id],{createElement:el});
ui.set(null);assert.match(elements.octaveStatus.textContent,/高密度再解析後/);
ui.set({});assert.match(elements.octaveStatus.textContent,/ありません/);
ui.set({octaveAlternatives:null});assert.match(elements.octaveStatus.textContent,/失敗/);
ui.set({octaveAlternatives:{measured_samples:20,voiced_samples:30,events:[]}});
assert.match(elements.octaveStatus.textContent,/保証ではありません/);
const sr=12000,duration=2,pcm=Float32Array.from({length:sr*duration},(_,i)=>.15*(Math.sin(2*Math.PI*220*i/sr)+.22*Math.sin(2*Math.PI*110*i/sr+.4)));
const frames=Array.from({length:200},(_,i)=>({t:i*.01,f:220}));
const evidence=detectOctaveAlternatives(pcm,sr,frames),r={octaveAlternatives:evidence};
assert.equal(evidence.events.length,1);assert.deepEqual(evidence.directions,['lower']);
ui.set(r);assert.match(elements.octaveResults.children[0].textContent,/220\.0 Hz・別周期 110\.0 Hz/);
elements.octaveResults.children[0].onclick();assert.equal(ui.click().layer,'legacy');
assert.equal(ui.click().e.start_s,evidence.events[0].start_s);
assert.match(ui.notice(r,{start_s:.2,end_s:.8}),/この参考計測だけでは音程を変更しません/);
assert.equal(ui.notice(r,{start_s:2,end_s:3}),'');
assert.equal(ui.notice({}, {start_s:0,end_s:2}),'');
assert.equal(ui.notice({octaveAlternatives:null}, {start_s:0,end_s:2}),'');
// Same PCM input, same sampling, actual algorithm result used unchanged.
const full=analyzePCM(pcm,sr);assert.deepEqual(full.octaveAlternatives,detectOctaveAlternatives(pcm,sr,full.frames,full.hopSamples/sr));
assert.deepEqual(JSON.parse(JSON.stringify(full.octaveAlternatives)),full.octaveAlternatives);
assert.equal(full.algorithm,'centered-yin-v8-octave-continuity');
assert.equal(classify(100,100,100),'all_within_25');assert.equal(classify(200,100,100),'app_octave_higher_than_both');
assert.equal(classify(100,200,200),'app_octave_lower_than_both');assert.equal(classify(50,50,100),'floors_octave_disagree');
assert.equal(classify(null,100,100),'not_joint_voiced');
const stats=combine([]);assert.equal(stats.recordings,0);assert.equal(stats.lower_events,0);
assert.ok(html.includes('octaveAlternatives=await detectOctaveAlternativesAsync(x,sr,frames,hop/sr'));
assert.ok(html.includes('formatOctaveNotice(offlineResult,task)'));
console.log('PASS integrated alternate-period UI, absence/failure/empty states, overlap notice, click and actual PCM/JSON');
