'use strict';
const assert=require('node:assert/strict'),{evaluate,predictionsFromAnalysis,SCHEMA,TYPES}=require('./reviewed-shape-evaluator.cjs');
const r=(type,start_s,end_s)=>({type,start_s,end_s}),p=(a,b)=>r('periodic_motion',a,b),q=(a,b)=>r('edge_rise',a,b);
const doc={schema:SCHEMA,reference_kind:'known',records:[{id:'private-input-1',duration_s:10,
 annotations:[{rater:'x',reviewed:[p(0,3),p(3,5),p(7,9),q(0,10)],events:[p(.2,1.2),p(4.5,5.2),p(7.4,8.4)]},
 {rater:'y',reviewed:[p(0,2),p(3,4.7),p(7.2,10)],events:[p(.3,1.3),p(7.5,8.3)]}],
 predictions:[p(.25,1.25),p(.3,1.1),p(4.9,5.5),p(5.5,6),p(8.9,9.8),q(2,3)]}]};
const out=evaluate(doc),a=out.by_rater.rater_1['0.3'].periodic_motion,b=out.by_rater.rater_2['0.3'].periodic_motion;
assert.equal(out.reference_kind,'known');
assert.equal(a.reviewed_seconds,7);assert.equal(a.reference_events,2);assert.equal(a.reference_boundary_held,1);assert.equal(a.predicted_events,2);assert.equal(a.predicted_boundary_held,2);assert.equal(a.predicted_unreviewed,1);
assert.equal(a.matched,1);assert.equal(a.fp,1);assert.equal(a.fn,1);assert.equal(a.precision,.5);assert.equal(a.recall,.5);
assert.equal(b.reference_events,2);assert.equal(b.predicted_events,3);assert.equal(b.predicted_unreviewed,2);
assert.equal(b.fp,2);assert.equal(b.fn,1);assert.equal(b.matched,1);
assert.equal(out.by_rater.rater_1['0.3'].edge_rise.fp,1);assert.equal(out.by_rater.rater_1['0.3'].edge_rise.recall,null);
assert.equal(out.by_rater.rater_2['0.3'].edge_rise.fp,0);assert.equal(out.by_rater.rater_2['0.3'].edge_rise.predicted_unreviewed,1);
assert.equal(out.by_rater.rater_1['0.3'].edge_fall.f1,null);
const agreement=out.between_raters.rater_1_vs_rater_2['0.3'].periodic_motion;
assert.equal(agreement.matched,2);assert.equal(agreement.reference_boundary_held,1);assert.equal(agreement.fp,0);assert.equal(agreement.fn,0);
assert.ok(!JSON.stringify(out).includes('private-input-1'));
assert.throws(()=>evaluate({...doc,reference_kind:'estimated'}));
assert.throws(()=>evaluate({...doc,records:[doc.records[0],doc.records[0]]}));
const broken=structuredClone(doc);broken.records[0].annotations[0].reviewed.push(p(2,4));assert.throws(()=>evaluate(broken));
const unknown=structuredClone(doc);unknown.records[0].annotations[0].events.push(p(5.7,6));assert.throws(()=>evaluate(unknown));
const endCase={schema:SCHEMA,reference_kind:'annotated',records:[{id:'x',duration_s:1,annotations:[{rater:'teacher',reviewed:[p(0,1)],events:[p(0,1)]}],predictions:[p(0,1)]}]};
assert.equal(evaluate(endCase).by_rater.rater_1['0.7'].periodic_motion.f1,1);
const invalidEnd=structuredClone(endCase);invalidEnd.records[0].predictions=[p(1,1+1e-9)];assert.throws(()=>evaluate(invalidEnd));
console.log('PASS reviewed shape evaluator: explicit reviewed negative vs unreviewed, boundary held, multi-rater intersection, matching, unknowns, privacy aggregation');

// The adapter deliberately excludes the legacy duplicate vibrato label. Run
// the real periodic/edge detector against the independently generated known
// shapes (not human labels; not a quality score).
const {buildCases,loadDetector,TYPES:LEGACY}=require('./technique-benchmark.cjs');
const {detectPeriodicMotion}=require('./periodic-motion-probe.cjs');
const detect=loadDetector(),shape={ [LEGACY[0]]:'edge_rise',[LEGACY[1]]:'edge_fall',[LEGACY[2]]:'periodic_motion'};
const cases=buildCases('holdout').map(c=>{
 const duration=c.frames.at(-1).t;
 const predictions=predictionsFromAnalysis({duration,periodicMotion:detectPeriodicMotion(c.frames),techniques:detect(c.frames)});
 return {id:c.id,duration_s:duration,annotations:[{rater:'analytic',reviewed:TYPES.map(type=>({type,start_s:0,end_s:duration})),events:c.truth.map(e=>({type:shape[e.type],start_s:e.start_s,end_s:e.end_s}))}],predictions};
});
const report=evaluate({schema:SCHEMA,reference_kind:'known',records:cases});
assert.equal(report.recordings,136);assert.equal(report.by_rater.rater_1['0.3'].periodic_motion.reference_events,24);
assert.ok(report.by_rater.rater_1['0.3'].periodic_motion.matched>15);
assert.deepEqual(predictionsFromAnalysis({duration:2,periodicMotion:[],techniques:[{type:'ビブラート',start_s:0,end_s:2}]}),[]);
console.log('PASS adapter and 136 known analytic holdout cases (not expert/quality data)');
console.log(JSON.stringify(report.by_rater.rater_1['0.3']));
