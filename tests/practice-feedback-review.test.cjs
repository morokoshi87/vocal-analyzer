'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {SCHEMAS:S,FOCUS,blindSheet,seal,cueSheet,evaluate}=require('./practice-feedback-review.cjs');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('// BEGIN PRACTICE NEXT FOCUS'),end=html.indexOf('// END PRACTICE NEXT FOCUS',start);
assert.ok(start>=0&&end>start);
const options=new Function(html.slice(start,end)+'\nreturn PRACTICE_FOCUS_OPTIONS')();
assert.deepEqual(Object.keys(FOCUS).sort(),Object.keys(options).sort());
for(const [k,v] of Object.entries(FOCUS))assert.ok(v.startsWith(options[k].kind+':'));
assert.equal(FOCUS['periodic:crest_rate'],FOCUS['periodic:trough_rate']);
assert.equal(FOCUS['periodic:crest_width'],FOCUS['periodic:trough_width']);
assert.notEqual(FOCUS['periodic:crest_rate'],FOCUS['periodic:crest_width']);
const copy=structuredClone;
const hash=v=>require('node:crypto').createHash('sha256').update(v).digest('hex');
const row=(case_id,singer_group,source_group,split,task,stratum,repeat_of=null)=>({case_id,singer_group,source_group,split,task,stratum,repeat_of,material_sha256:hash(repeat_of||case_id)});
const m={schema:S.manifest,records:[
 row('opaque-A','singer-hidden-1','source-hidden-1','development','target','representative'),
 row('opaque-B','singer-hidden-1','source-hidden-1','development','target','boundary'),
 row('opaque-C','singer-hidden-2','source-hidden-2','holdout','periodic','boundary'),
 row('opaque-D','singer-hidden-3','source-hidden-3','holdout','interval','representative'),
 row('opaque-E','singer-hidden-3','source-hidden-4','holdout','glide','representative'),
 row('opaque-R','singer-hidden-2','source-hidden-2','holdout','periodic','boundary','opaque-C')
]};
const cues={schema:S.cues,app_version:'0.3.44',records:[
 {case_id:'opaque-A',focus_key:'target:center',app_status:'comparable'},
 {case_id:'opaque-B',focus_key:'target:width',app_status:'held'},
 {case_id:'opaque-C',focus_key:'periodic:trough_rate',app_status:'single'},
 {case_id:'opaque-D',focus_key:'interval:spacing',app_status:'same_recording'},
 {case_id:'opaque-E',focus_key:'glide:time',app_status:'different'},
 {case_id:'opaque-R',focus_key:'periodic:trough_rate',app_status:'single'}
]};
for(const c of cues.records)c.presentation_sha256=hash(c.case_id==='opaque-R'?'opaque-C':c.case_id);
const b1=blindSheet(m,'rater-hidden-1'),b2=blindSheet(m,'rater-hidden-2');
const lookup=(s,id)=>s.records.find(r=>r.case_id===id);
const answer=(s,id,keys=[],other_advice=false,no_adjustment=false,judgeability='judgeable')=>Object.assign(lookup(s,id),{judgeability,acceptable_focus_keys:keys,other_advice,no_adjustment});
assert.equal(b1.records.length,6);
assert.deepEqual(Object.keys(lookup(b1,'opaque-A')).sort(),['case_id','task','judgeability','acceptable_focus_keys','other_advice','no_adjustment'].sort());
assert.doesNotMatch(JSON.stringify(b1),/singer-hidden|source-hidden|development|holdout|boundary|repeat_of|app_status|focus_key":/);
assert.throws(()=>seal(m,[b1,b2]),/incomplete/);
answer(b1,'opaque-A',['target:width','target:center']);answer(b2,'opaque-A',['target:center']);
answer(b1,'opaque-B',[],false,false,'unassessable');answer(b2,'opaque-B',[],true);
answer(b1,'opaque-C',['periodic:rate']);answer(b2,'opaque-C',['periodic:rate','periodic:width']);
answer(b1,'opaque-D',[],false,true);answer(b2,'opaque-D',[],false,true);
answer(b1,'opaque-E',['glide:time'],true);answer(b2,'opaque-E',['glide:width'],true);
answer(b1,'opaque-R',['periodic:rate']);answer(b2,'opaque-R',[],false,false,'unassessable');
const lock=seal(m,[b1,b2]);
assert.equal(lock.blind_sha256.length,64);
assert.deepEqual(seal({...m,records:[...m.records].reverse()},[{...b2,records:[...b2.records].reverse()},b1]),lock);
const c1=cueSheet(m,lock,cues,b1.rater_id),c2=cueSheet(m,lock,cues,b2.rater_id);
assert.doesNotMatch(JSON.stringify(c1),/singer-hidden|source-hidden|development|holdout|repeat_of|acceptable_focus_keys|judgeability|rater-hidden-2/);
const vote=(s,id,cue_judgment)=>Object.assign(lookup(s,id),{cue_judgment});
for(const s of [c1,c2])vote(s,'opaque-A','appropriate');
vote(c1,'opaque-B','unassessable');vote(c2,'opaque-B','appropriate');
vote(c1,'opaque-C','appropriate');vote(c2,'opaque-C','needs_revision');
vote(c1,'opaque-D','needs_revision');vote(c2,'opaque-D','needs_revision');
vote(c1,'opaque-E','appropriate'); // other reviewer not yet reviewed
vote(c1,'opaque-R','appropriate');vote(c2,'opaque-R','unassessable');
const report=evaluate(m,lock,cues,[c1,c2]),holdReport=evaluate(m,lock,cues,[c1,c2],'holdout');
assert.equal(report.split,'development');assert.equal(holdReport.split,'holdout');
assert.doesNotMatch(JSON.stringify(report),/holdout/);
assert.doesNotMatch(JSON.stringify(report),/opaque-|singer-hidden|source-hidden|rater-hidden|case_id|blind_sha256|cues_sha256/);
const dev=report.strata.all,hold=holdReport.strata.all;
assert.equal(dev.cases,2);assert.equal(hold.cases,3);assert.equal(hold.singer_groups,2);assert.equal(hold.source_groups,3);
assert.equal(dev.blind_judgeable,3);assert.equal(dev.blind_unassessable,1);assert.equal(dev.blind_axis_selected,2);assert.equal(dev.blind_other_advice,1);
assert.equal(dev.cue_appropriate,3);assert.equal(dev.cue_unassessable,1);assert.equal(dev.cue_needs_revision,0);
assert.equal(dev.cue_appropriate_among_decisive,1);assert.equal(dev.case_all_appropriate,1);assert.equal(dev.case_incomplete_or_unassessable,1);
assert.equal(dev.inter_rater.blind_judgeability_agree,1);assert.equal(dev.inter_rater.both_blind_judgeable,1);
assert.equal(dev.inter_rater.blind_exact_set_agreement,0);assert.equal(dev.inter_rater.blind_mean_jaccard,.5);
assert.equal(dev.inter_rater.cue_exact_agreement,.5);assert.equal(dev.inter_rater.cue_decisive_agreement,1);
assert.equal(hold.ratings,6);assert.equal(hold.blind_no_adjustment,2);assert.equal(hold.blind_axis_selected,3);
assert.equal(hold.cue_appropriate,2);assert.equal(hold.cue_needs_revision,3);assert.equal(hold.cue_missing,1);
assert.equal(hold.cue_appropriate_among_decisive,.4);assert.equal(holdReport.strata['task:target'].cases,0);assert.equal(holdReport.strata['task:target'].cue_appropriate_among_decisive,null);assert.equal(hold.case_disagreement,1);
assert.equal(hold.case_all_needs_revision,1);assert.equal(hold.case_incomplete_or_unassessable,1);
assert.equal(hold.case_any_revision,2);assert.equal(hold.case_any_missing,1);assert.equal(dev.case_any_unassessable,1);
const partial=copy(c1);vote(partial,'opaque-E','needs_revision');
const flagged=evaluate(m,lock,cues,[partial,c2],'holdout').strata.all;
assert.equal(flagged.case_any_revision,3);assert.equal(flagged.case_incomplete_or_unassessable,1);
assert.equal(holdReport.strata['task:periodic|stratum:boundary'].cases,1);
assert.equal(holdReport.strata['status:different'].cue_missing,1);
const repeat=holdReport.repeat_intra_rater;
assert.equal(repeat.pairs,2);assert.equal(repeat.both_blind_judgeable,1);assert.equal(repeat.blind_set_exact,1);
assert.equal(repeat.cue_exact_agreement,.5);assert.equal(repeat.cue_decisive_agreement,1);
const none=evaluate(m,lock,cues,[],'holdout').strata.all;
assert.equal(none.cue_missing,6);assert.equal(none.cue_appropriate_among_decisive,null);assert.equal(none.inter_rater.cue_exact_agreement,null);
const badManifest=f=>{const z=copy(m);f(z);assert.throws(()=>blindSheet(z,'r1'))};
badManifest(d=>d.records[1].split='holdout');
badManifest(d=>{d.records[1].singer_group='new';d.records[1].split='holdout'});
badManifest(d=>d.records[1].singer_group='new');
badManifest(d=>d.records[5].repeat_of='missing');
badManifest(d=>d.records[5].repeat_of='opaque-R');
badManifest(d=>d.records[5].stratum='representative');
badManifest(d=>d.records[5].material_sha256=hash('edited'));
badManifest(d=>d.records[3].material_sha256=d.records[0].material_sha256);
badManifest(d=>d.records[5].source_group='new');
badManifest(d=>d.records[1].case_id='opaque-A');
badManifest(d=>d.records[0].case_id='bad\n');
badManifest(d=>d.records[0].private_comment='not permitted');
badManifest(d=>d.records.push({...d.records[5],case_id:'opaque-R2'}));
assert.throws(()=>seal(m,[b1]),/two/);assert.throws(()=>seal(m,[b1,b1]),/Duplicate/);
const badBlind=f=>{const z=copy(b1);f(z);assert.throws(()=>seal(m,[z,b2]))};
badBlind(s=>lookup(s,'opaque-A').acceptable_focus_keys=['target:center','target:center']);
badBlind(s=>lookup(s,'opaque-A').acceptable_focus_keys=['interval:first']);
badBlind(s=>lookup(s,'opaque-C').acceptable_focus_keys=['periodic:trough_rate']);
badBlind(s=>lookup(s,'opaque-B').no_adjustment=true);
badBlind(s=>lookup(s,'opaque-D').no_adjustment=false);
badBlind(s=>lookup(s,'opaque-A').judgeability=null);
badBlind(s=>lookup(s,'opaque-A').task='glide');
badBlind(s=>s.records.pop());
badBlind(s=>s.records.push(copy(s.records[0])));
const edited=copy(lock);lookup(edited.reviews[0],'opaque-A').acceptable_focus_keys=['target:width'];
assert.throws(()=>cueSheet(m,edited,cues,b1.rater_id),/lock changed/);
assert.throws(()=>cueSheet(m,lock,cues,'missing'),/absent/);
const badCues=f=>{const z=copy(cues);f(z);assert.throws(()=>cueSheet(m,lock,z,b1.rater_id))};
badCues(d=>d.records[0].focus_key=['target:center']);
badCues(d=>d.records[0].focus_key='__proto__');
badCues(d=>d.records[0].focus_key='glide:time');
badCues(d=>d.records[0].app_status='unknown');
badCues(d=>d.records[5].app_status='held');
badCues(d=>d.records[5].presentation_sha256=hash('edited'));
badCues(d=>d.records[5].focus_key='periodic:crest_rate');
badCues(d=>d.app_version='0.3.44\n');
badCues(d=>d.records[0].text='private');
const badCueReview=f=>{const z=copy(c1);f(z);assert.throws(()=>evaluate(m,lock,cues,[z,c2]))};
badCueReview(s=>s.blind_sha256='changed');
badCueReview(s=>s.cues_sha256='changed');
badCueReview(s=>lookup(s,'opaque-A').cue_judgment='bad');
badCueReview(s=>lookup(s,'opaque-A').app_status='held');
badCueReview(s=>lookup(s,'opaque-A').presentation_sha256=hash('edited'));
badCueReview(s=>lookup(s,'opaque-A').focus_key='target:width');
badCueReview(s=>s.records.pop());
badCueReview(s=>s.rater_id='unknown');
assert.throws(()=>evaluate(m,lock,cues,[c1,c1]),/Invalid cue worksheet/);
assert.throws(()=>evaluate(m,lock,{...cues,app_version:'0.3.45'},[c1,c2]),/mismatched lock/);
// Full proposed pilot size: 32 primary rows + 8 repeats, two fabricated
// reviewers. This checks workload and denominators, not human validity.
const pilot={schema:S.manifest,records:[]},pilotCues={schema:S.cues,app_version:'0.3.44',records:[]};
for(const [i,task] of ['target','interval','periodic','glide'].entries()){
 const key=Object.keys(FOCUS).find(k=>k.startsWith(task+':'));
 for(let j=0;j<8;j++){
  const caseId='pilot-'+i+'-'+j,split=j%2?'holdout':'development',stratum=j<4?'representative':'boundary';
  const original=row(caseId,'pilot-singer-'+i+'-'+split,'pilot-source-'+caseId,split,task,stratum);
  pilot.records.push(original);
  const cr={case_id:caseId,focus_key:key,app_status:j<4?'single':'held',presentation_sha256:hash(caseId)};
  pilotCues.records.push(cr);
  if(j===0||j===5){
   const repeatId=caseId+'-repeat';
   pilot.records.push({...original,case_id:repeatId,repeat_of:caseId});
   pilotCues.records.push({...cr,case_id:repeatId});
  }
 }
}
const pilotBlind=['pilot-rater-1','pilot-rater-2'].map(id=>blindSheet(pilot,id));
for(const s of pilotBlind)for(const r of s.records){
 const axis=FOCUS[pilotCues.records.find(c=>c.case_id===r.case_id).focus_key];
 answer(s,r.case_id,[axis]);
}
const pilotLock=seal(pilot,pilotBlind),pilotCueReviews=pilotBlind.map(s=>cueSheet(pilot,pilotLock,pilotCues,s.rater_id));
for(const s of pilotCueReviews)for(const r of s.records)vote(s,r.case_id,'appropriate');
assert.equal(pilot.records.length,40);
for(const split of ['development','holdout']){
 const p=evaluate(pilot,pilotLock,pilotCues,pilotCueReviews,split);
 assert.equal(p.strata.all.cases,16);assert.equal(p.strata.all.ratings,32);
 assert.equal(p.strata.all.singer_groups,4);assert.equal(p.strata.all.source_groups,16);
 assert.equal(p.strata['stratum:representative'].cases,8);assert.equal(p.strata['stratum:boundary'].cases,8);
 assert.equal(p.strata['status:held'].cases,8);
 assert.equal(p.repeat_intra_rater.pairs,8);
}
// Exercise the actual CLI with fabricated local worksheet files, not audio.
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'practice-review-'));
try{
 const put=(name,v)=>{const p=path.join(tmp,name+'.json');fs.writeFileSync(p,JSON.stringify(v));return p};
 const cli=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'practice-feedback-review.cjs'),...args],{encoding:'utf8'});
 const run=(...args)=>{const p=cli(...args);assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout)};
 const mf=put('manifest',m),cf=put('cues',cues),b1f=put('b1',b1),b2f=put('b2',b2);
 assert.equal(run('blind',mf,'rater-hidden-1').records.length,6);
 const lf=put('lock',run('lock',mf,b1f,b2f));assert.deepEqual(run('cue',mf,lf,cf,b1.rater_id).cues_sha256,c1.cues_sha256);
 assert.deepEqual(run('evaluate','development',mf,lf,cf,put('c1',c1),put('c2',c2)),report);
 assert.deepEqual(run('evaluate','holdout',mf,lf,cf,put('c1',c1),put('c2',c2)),holdReport);
 assert.notEqual(cli('evaluate','all',mf,lf,cf).status,0);
 const missing=cli('blind',path.join(tmp,'secret-file'),'r1');
 assert.notEqual(missing.status,0);assert.doesNotMatch(missing.stderr,/secret-file/);
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log('PASS independent practice feedback review: split/source leakage, separate blind/cue stages, pedagogical axes, unknown/other/no adjustment, missing and disagreement, repeated reliability, private aggregate and CLI');
