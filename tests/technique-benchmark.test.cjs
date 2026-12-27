const assert=require('node:assert/strict');
const {buildCases,matchEvents,summarize,runBenchmark,loadDetector,TYPES}=require('./technique-benchmark.cjs');
const e=(a,b,type=TYPES[0])=>({type,start_s:a,end_s:b,change_cent:200});
assert.equal(matchEvents([e(0,2),e(0,.8)],[e(0,2),e(1,2)]).length,2,'augmenting path must avoid greedy undercount');
assert.equal(matchEvents([e(0,1)],[e(0,1),e(0,1)]).length,1,'duplicate predictions count once');
assert.equal(matchEvents([e(0,1)],[e(0,1,TYPES[1])]).length,0,'wrong class cannot match');
assert.equal(matchEvents([e(0,1)],[e(.8,2)]).length,0,'small overlap cannot match');
assert.equal(matchEvents([e(0,2)],[e(1,2)],.5).length,1,'inclusive threshold');
assert.throws(()=>matchEvents([],[],0),/threshold/);
const summary=summarize([{truth:[e(0,1)],predictions:[e(.1,.9),e(2,3)]},{truth:[e(0,1)],predictions:[]},{truth:[],predictions:[]}]);
assert.deepEqual([summary.tp,summary.fp,summary.fn],[1,1,1]);
assert.equal(summary.f1,.5);
assert.equal(summary.cleanNegativeCases,1);
assert.ok(Math.abs(summary.matchedBoundaryStartMaeMs-100)<1e-6);
assert.ok(Math.abs(summary.matchedBoundaryEndMaeMs-100)<1e-6);
assert.equal(summarize([{truth:[],predictions:[]}]).f1,null,'undefined score is not perfect');
assert.deepEqual(buildCases('development'),buildCases('development'));
assert.notDeepEqual(buildCases('development')[0].frames,buildCases('holdout')[0].frames);
for(const split of ['development','holdout']){
 const cases=buildCases(split);
 assert.equal(cases.length,136);
 assert.equal(new Set(cases.map(c=>c.id)).size,cases.length);
 assert.ok(cases.every(c=>c.frames.every(p=>p.f===null||Number.isFinite(p.f)&&p.f>0)));
}
const report=runBenchmark(loadDetector());
for(const split of ['development','holdout'])for(const domain of ['in-domain','stress']){
 const r=report.results[split][domain].overall;
 assert.equal(r.tp+r.fn,40);
 assert.ok(Number.isFinite(r.f1)&&r.f1>=0&&r.f1<=1);
}
console.log('PASS technique benchmark matching, counts, errors, deterministic independent seeds and baseline execution');
