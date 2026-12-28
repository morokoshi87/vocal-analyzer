'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),a=html.indexOf('// BEGIN PRACTICE CONTEXT EVIDENCE'),b=html.indexOf('// END PRACTICE CONTEXT EVIDENCE');
assert.ok(a>=0&&b>a);
const {practiceContextEvidence:resolve,PRACTICE_CONTEXT_DEFINITIONS:defs,CONTEXT_SOURCES:sources}=new Function(html.slice(a,b)+';return {practiceContextEvidence,PRACTICE_CONTEXT_DEFINITIONS,CONTEXT_SOURCES}')();
const d=defs.periodic,g=Object.keys(d.genres),p=Object.keys(d.purposes);assert.equal(g.length,9);assert.equal(p.length,5);
let count=0;
for(const genre of g)for(const purpose of p){
 const x=resolve('periodic',genre,purpose);assert.ok(x&&Object.isFrozen(x));assert.equal(x.evaluationStatus,'unvalidated_combination');
 assert.equal(x.genre,d.genres[genre]);assert.equal(x.purpose,d.purposes[purpose]);assert.equal(x.commonAxes,d.commonAxes);assert.ok(Object.isFrozen(x.refs));
 const ids=[...new Set([...x.genre.refs,...x.purpose.refs])];assert.deepEqual(x.refs,ids.map(id=>sources[id]));
 assert.ok(x.refs.every(r=>r.url.startsWith('https://')&&r.label&&r.scope));
 assert.ok(!Object.hasOwn(x,'target')&&!Object.hasOwn(x,'score')&&!Object.hasOwn(x,'threshold')&&!Object.hasOwn(x,'emotion'));
 assert.match(x.limit,/品質評価が検証されたことにはなりません/);assert.match(x.recommendation,/6Hz以上では幅の範囲比較を保留/);
 count++;
}
assert.match(resolve('periodic','enka','sadness').genre.observation,/演歌/);
assert.match(resolve('periodic','pop','joy').purpose.observation,/喜び/);
assert.match(resolve('periodic','ccm','sadness').genre.observation,/振幅/);
assert.ok(resolve('periodic','ccm','sadness').refs.some(x=>x.url.includes('2019.10.002')));
for(const x of ['__proto__','constructor','toString','unknown',null]){assert.equal(resolve('periodic',x,'joy'),null);assert.equal(resolve('periodic','enka',x),null)}
assert.equal(resolve('glide','enka','joy'),null);
// No synthetic genre-purpose target range is composed from disparate sources.
assert.deepEqual(Object.keys(resolve('periodic','general','general')).sort(),['technique','genre','purpose','refs','commonAxes','evaluationStatus','recommendation','limit'].sort());
console.log('PASS context evidence registry: '+count+' combinations, shared axes, deduplicated source references, unknown rejection, no grading or numerical targets');
