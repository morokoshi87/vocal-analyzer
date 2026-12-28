'use strict';
// Research-only, local two-stage review of practice cues. No audio, reference
// truth, ratings or identifiers are written to the public app or its history.
const fs=require('node:fs');
const crypto=require('node:crypto');
const SCHEMAS=Object.freeze({
 manifest:'practice-feedback-manifest-v1',blind:'practice-feedback-blind-v1',
 lock:'practice-feedback-lock-v1',cues:'practice-feedback-cues-v1',
 cueReview:'practice-feedback-cue-review-v1',report:'practice-feedback-report-v1'
});
// Pedagogical attention axes, not app measurement bases. Both complete-cycle
// bases can support the same listening focus; reviewers need not choose one.
const FOCUS=Object.freeze({
 'target:center':'target:center','target:width':'target:width',
 'interval:first':'interval:first','interval:second':'interval:second','interval:spacing':'interval:spacing',
 'periodic:crest_rate':'periodic:rate','periodic:trough_rate':'periodic:rate',
 'periodic:crest_width':'periodic:width','periodic:trough_width':'periodic:width',
 'glide:width':'glide:width','glide:time':'glide:time'
});
const TASKS=['target','interval','periodic','glide'];
const SPLITS=['development','holdout'];
const STRATA=['representative','boundary'];
const STATUSES=['single','comparable','same_recording','held','different'];
const JUDGMENTS=['appropriate','needs_revision','unassessable'];
const MAX_CASES=500,MAX_RATERS=12;
const has=(o,k)=>Object.hasOwn(o,k);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>has(v,k));
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v)&&!/[\s]/.test(v);
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)&&v.length===64;
const digest=v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex');
const fail=(message)=>{throw Error(message)};
const compare=(a,b)=>a<b?-1:a>b?1:0;
const sorted=(rows,key)=>[...rows].sort((a,b)=>compare(a[key],b[key]));
const validArray=(v,max=MAX_CASES)=>Array.isArray(v)&&v.length>0&&v.length<=max;
function group(map,key,value){
 if(map.has(key)&&map.get(key)!==value)fail('Group crosses split or source maps to multiple singers');
 map.set(key,value);
}
function manifestOf(d){
 if(!exact(d,['schema','records'])||d.schema!==SCHEMAS.manifest||!validArray(d.records))fail('Invalid manifest');
 const cases=new Map(),singers=new Map(),sources=new Map(),sourceSingers=new Map(),materials=new Map();
 for(const c of d.records){
  if(!exact(c,['case_id','singer_group','source_group','split','task','stratum','repeat_of','material_sha256'])||
   !id(c.case_id)||cases.has(c.case_id)||!id(c.singer_group)||!id(c.source_group)||
   !SPLITS.includes(c.split)||!TASKS.includes(c.task)||!STRATA.includes(c.stratum)||
   !(c.repeat_of===null||id(c.repeat_of))||!hash(c.material_sha256))fail('Invalid manifest case');
  group(singers,c.singer_group,c.split);group(sources,c.source_group,c.split);group(sourceSingers,c.source_group,c.singer_group);
  if(c.repeat_of===null){if(materials.has(c.material_sha256))fail('Duplicate primary blind material');materials.set(c.material_sha256,c.case_id)}
  cases.set(c.case_id,{...c});
 }
 const repeated=new Set();
 for(const c of cases.values())if(c.repeat_of!==null){
  const p=cases.get(c.repeat_of);
  if(!p||p.repeat_of!==null||repeated.has(p.case_id)||['singer_group','source_group','split','task','stratum','material_sha256'].some(k=>c[k]!==p[k]))fail('Invalid repeat linkage');
  repeated.add(p.case_id);
 }
 // Canonicalize field and record order; the input order is not analysis data.
 const records=sorted([...cases.values()],'case_id').map(c=>({
  case_id:c.case_id,singer_group:c.singer_group,source_group:c.source_group,split:c.split,task:c.task,stratum:c.stratum,repeat_of:c.repeat_of,material_sha256:c.material_sha256
 }));
 return {cases,records,sha256:digest(records)};
}
function shuffled(rows){
 const out=[...rows];
 for(let i=out.length-1;i>0;i--){const j=crypto.randomInt(i+1);[out[i],out[j]]=[out[j],out[i]]}
 return out;
}
function blindSheet(d,rater){
 const m=manifestOf(d);
 if(!id(rater))fail('Invalid rater code');
 const rows=shuffled(m.records);
 // Randomize order separately for each worksheet; repeat links and strata
 // are deliberately absent. Audio/prompt presentation is managed privately.
 return {schema:SCHEMAS.blind,rater_id:rater,records:rows.map(c=>({
  case_id:c.case_id,task:c.task,judgeability:null,acceptable_focus_keys:[],other_advice:false,no_adjustment:false
 }))};
}
function blindReview(m,s){
 if(!exact(s,['schema','rater_id','records'])||s.schema!==SCHEMAS.blind||!id(s.rater_id)||
  !validArray(s.records)||s.records.length!==m.records.length)fail('Invalid or incomplete blind worksheet');
 const seen=new Set(),rows=[];
 for(const r of s.records){
  const c=m.cases.get(r?.case_id);
  if(!exact(r,['case_id','task','judgeability','acceptable_focus_keys','other_advice','no_adjustment'])||!c||seen.has(r.case_id)||r.task!==c.task||
   !['judgeable','unassessable'].includes(r.judgeability)||!Array.isArray(r.acceptable_focus_keys)||typeof r.other_advice!=='boolean'||typeof r.no_adjustment!=='boolean')fail('Invalid or incomplete blind response');
  const keys=r.acceptable_focus_keys,allowed=new Set(Object.values(FOCUS).filter(k=>k.startsWith(c.task+':')));
  if(keys.length>allowed.size||new Set(keys).size!==keys.length||keys.some(k=>!allowed.has(k)))fail('Invalid pedagogical focus');
  // An empty judgeable choice is legitimate only when another/no cue is
  // preferred; unknown is not a negative judgment.
  if(r.judgeability==='unassessable'&&(keys.length||r.other_advice||r.no_adjustment)||
   r.judgeability==='judgeable'&&!keys.length&&!r.other_advice&&!r.no_adjustment)fail('Inconsistent blind response');
  seen.add(r.case_id);
  rows.push({case_id:r.case_id,task:r.task,judgeability:r.judgeability,acceptable_focus_keys:[...keys].sort(),other_advice:r.other_advice,no_adjustment:r.no_adjustment});
 }
 return {schema:SCHEMAS.blind,rater_id:s.rater_id,records:sorted(rows,'case_id')};
}
function seal(d,sheets){
 const m=manifestOf(d);
 if(!validArray(sheets,MAX_RATERS)||sheets.length<2)fail('At least two independent blind worksheets required');
 const reviews=sorted(sheets.map(s=>blindReview(m,s)),'rater_id');
 if(new Set(reviews.map(s=>s.rater_id)).size!==reviews.length)fail('Duplicate reviewer');
 return {schema:SCHEMAS.lock,manifest_sha256:m.sha256,blind_sha256:digest(reviews),reviews};
}
function readLock(d,l){
 if(!exact(l,['schema','manifest_sha256','blind_sha256','reviews'])||l.schema!==SCHEMAS.lock)fail('Invalid blind lock');
 const expected=seal(d,l.reviews);
 if(l.manifest_sha256!==expected.manifest_sha256||l.blind_sha256!==expected.blind_sha256)fail('Blind lock changed');
 return expected;
}
function cueOf(m,d){
 if(!exact(d,['schema','app_version','records'])||d.schema!==SCHEMAS.cues||typeof d.app_version!=='string'||
  !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(d.app_version)||/\s/.test(d.app_version)||!validArray(d.records)||d.records.length!==m.records.length)fail('Invalid cue manifest');
 const cases=new Map();
 for(const r of d.records){
  const c=m.cases.get(r?.case_id);
  if(!exact(r,['case_id','focus_key','app_status','presentation_sha256'])||!c||cases.has(r.case_id)||typeof r.focus_key!=='string'||!has(FOCUS,r.focus_key)||
   !FOCUS[r.focus_key].startsWith(c.task+':')||!STATUSES.includes(r.app_status)||!hash(r.presentation_sha256))fail('Invalid cue case');
  cases.set(r.case_id,{case_id:r.case_id,focus_key:r.focus_key,app_status:r.app_status,presentation_sha256:r.presentation_sha256});
 }
 for(const c of m.records)if(c.repeat_of!==null){
  const a=cases.get(c.case_id),b=cases.get(c.repeat_of);
  if(a.focus_key!==b.focus_key||a.app_status!==b.app_status||a.presentation_sha256!==b.presentation_sha256)fail('Repeat must use same cue condition');
 }
 const rows=sorted([...cases.values()],'case_id');
 return {cases,rows,version:d.app_version,sha256:digest({app_version:d.app_version,records:rows})};
}
function cueSheet(d,l,c,rater){
 const m=manifestOf(d),lock=readLock(d,l),cue=cueOf(m,c);
 if(!lock.reviews.some(s=>s.rater_id===rater))fail('Rater absent from blind lock');
 const rows=shuffled(cue.rows);
 return {schema:SCHEMAS.cueReview,rater_id:rater,blind_sha256:lock.blind_sha256,cues_sha256:cue.sha256,
  records:rows.map(r=>({...r,cue_judgment:null}))};
}
function cueReviews(lock,cue,sheets){
 if(!Array.isArray(sheets)||sheets.length>MAX_RATERS)fail('Invalid cue worksheets');
 const out=new Map(),raters=new Set(lock.reviews.map(x=>x.rater_id));
 for(const s of sheets){
  if(!exact(s,['schema','rater_id','blind_sha256','cues_sha256','records'])||s.schema!==SCHEMAS.cueReview||
   !raters.has(s.rater_id)||out.has(s.rater_id)||s.blind_sha256!==lock.blind_sha256||s.cues_sha256!==cue.sha256||
   !validArray(s.records)||s.records.length!==cue.rows.length)fail('Invalid cue worksheet or mismatched lock');
  const rows=new Map();
  for(const r of s.records){
   const c=cue.cases.get(r?.case_id);
   if(!exact(r,['case_id','focus_key','app_status','presentation_sha256','cue_judgment'])||!c||rows.has(r.case_id)||r.focus_key!==c.focus_key||
    r.app_status!==c.app_status||r.presentation_sha256!==c.presentation_sha256||!(r.cue_judgment===null||JUDGMENTS.includes(r.cue_judgment)))fail('Invalid cue judgment');
   rows.set(r.case_id,r.cue_judgment);
  }
  out.set(s.rater_id,rows);
 }
 return out;
}
const div=(n,d)=>d?n/d:null;
function sets(r){return new Set([...r.acceptable_focus_keys,...(r.other_advice?['other_advice']:[]),...(r.no_adjustment?['no_adjustment']:[])])}
function pairEmpty(){return {pairs:0,blind_judgeability_agree:0,both_blind_judgeable:0,blind_set_exact:0,blind_set_overlap:0,blind_jaccard_sum:0,cue_both_reviewed:0,cue_exact:0,cue_both_decisive:0,cue_decisive_agree:0}}
function addPair(z,a,b,x,y){
 z.pairs++;if(a.judgeability===b.judgeability)z.blind_judgeability_agree++;
 if(a.judgeability==='judgeable'&&b.judgeability==='judgeable'){
  const u=sets(a),v=sets(b),overlap=[...u].filter(k=>v.has(k)).length,union=new Set([...u,...v]).size;
  z.both_blind_judgeable++;if(overlap===union)z.blind_set_exact++;if(overlap)z.blind_set_overlap++;z.blind_jaccard_sum+=overlap/union;
 }
 if(x!==null&&y!==null){z.cue_both_reviewed++;if(x===y)z.cue_exact++;
  if(x!=='unassessable'&&y!=='unassessable'){z.cue_both_decisive++;if(x===y)z.cue_decisive_agree++}
 }
}
function finishPair(z){
 const {blind_jaccard_sum,...r}=z;
 return {...r,blind_judgeability_agreement:div(z.blind_judgeability_agree,z.pairs),
  blind_exact_set_agreement:div(z.blind_set_exact,z.both_blind_judgeable),blind_any_overlap:div(z.blind_set_overlap,z.both_blind_judgeable),
  blind_mean_jaccard:div(blind_jaccard_sum,z.both_blind_judgeable),
  cue_exact_agreement:div(z.cue_exact,z.cue_both_reviewed),cue_decisive_agreement:div(z.cue_decisive_agree,z.cue_both_decisive)};
}
function bucket(){
 return {cases:0,singers:new Set(),sources:new Set(),ratings:0,blind_judgeable:0,blind_unassessable:0,blind_axis_selected:0,blind_other_advice:0,blind_no_adjustment:0,
  cue_appropriate:0,cue_needs_revision:0,cue_unassessable:0,cue_missing:0,case_all_appropriate:0,case_all_needs_revision:0,case_disagreement:0,case_incomplete_or_unassessable:0,case_any_revision:0,case_any_unassessable:0,case_any_missing:0,
  inter_rater:pairEmpty()};
}
function addCase(z,c,axis,rr){
 z.cases++;z.singers.add(c.singer_group);z.sources.add(c.source_group);z.ratings+=rr.length;
 const votes=new Set();
 for(const {blind,cue} of rr){
  if(blind.judgeability==='judgeable'){z.blind_judgeable++;if(blind.acceptable_focus_keys.includes(axis))z.blind_axis_selected++;if(blind.other_advice)z.blind_other_advice++;if(blind.no_adjustment)z.blind_no_adjustment++}
  else z.blind_unassessable++;
  z[cue===null?'cue_missing':'cue_'+cue]++;
  votes.add(cue);
 }
 // A disagreement in available decisive votes remains visible even if
 // other ratings are absent. It is never silently turned into consensus.
 if(votes.has('needs_revision'))z.case_any_revision++;
 if(votes.has('unassessable'))z.case_any_unassessable++;
 if(votes.has(null))z.case_any_missing++;
 if(votes.has('appropriate')&&votes.has('needs_revision'))z.case_disagreement++;
 else if(votes.size===1&&votes.has('appropriate'))z.case_all_appropriate++;
 else if(votes.size===1&&votes.has('needs_revision'))z.case_all_needs_revision++;
 else z.case_incomplete_or_unassessable++;
 for(let i=0;i<rr.length;i++)for(let j=i+1;j<rr.length;j++)addPair(z.inter_rater,rr[i].blind,rr[j].blind,rr[i].cue,rr[j].cue);
}
function finishBucket(z){
 const {singers,sources,inter_rater,...r}=z;
 const decisive=z.cue_appropriate+z.cue_needs_revision;
 return {...r,singer_groups:singers.size,source_groups:sources.size,
  blind_selected_among_judgeable:div(z.blind_axis_selected,z.blind_judgeable),
  cue_appropriate_among_decisive:div(z.cue_appropriate,decisive),cue_decisive_ratings:decisive,
  inter_rater:finishPair(inter_rater)};
}
function evaluate(d,l,c,sheets,split='development'){
 if(!SPLITS.includes(split))fail('Select development or holdout explicitly');
 const m=manifestOf(d),lock=readLock(d,l),cue=cueOf(m,c),reviews=cueReviews(lock,cue,sheets);
 const blind=new Map(lock.reviews.map(s=>[s.rater_id,new Map(s.records.map(r=>[r.case_id,r]))]));
 const get=id=>[...blind].map(([r,rows])=>({blind:rows.get(id),cue:reviews.get(r)?.get(id)??null}));
 const labels=['all',...TASKS.map(k=>'task:'+k),...STRATA.map(k=>'stratum:'+k),...STATUSES.map(k=>'status:'+k),...TASKS.flatMap(k=>STRATA.map(s=>'task:'+k+'|stratum:'+s))];
 const groups=new Map(labels.map(k=>[k,bucket()])),repeat=pairEmpty();
 for(const row of m.records){
  if(row.split!==split)continue;
  const rr=get(row.case_id),q=cue.cases.get(row.case_id);
  if(row.repeat_of!==null){const original=get(row.repeat_of);
   for(let i=0;i<rr.length;i++)addPair(repeat,original[i].blind,rr[i].blind,original[i].cue,rr[i].cue);
   continue; // repeat is intra-rater reliability, never an independent case
  }
  const caseLabels=['all','task:'+row.task,'stratum:'+row.stratum,'status:'+q.app_status,'task:'+row.task+'|stratum:'+row.stratum];
  for(const k of caseLabels)addCase(groups.get(k),row,FOCUS[q.focus_key],rr)
 }
 return {schema:SCHEMAS.report,app_version:cue.version,reviewers:blind.size,
  // No IDs, comments, paths or individual rows. Still local-only until
  // separate privacy approval; small strata can be identifying.
  split,strata:Object.fromEntries([...groups].map(([k,z])=>[k,finishBucket(z)])),
  repeat_intra_rater:finishPair(repeat)};
}
function read(file){const info=fs.statSync(file);if(info.size>8*1024*1024)fail('Input exceeds size limit');try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{fail('Invalid JSON input')}}
function main(args){
 const [cmd,...p]=args;let v;
 if(cmd==='blind'&&p.length===2)v=blindSheet(read(p[0]),p[1]);
 else if(cmd==='lock'&&p.length>=3)v=seal(read(p[0]),p.slice(1).map(read));
 else if(cmd==='cue'&&p.length===4)v=cueSheet(read(p[0]),read(p[1]),read(p[2]),p[3]);
 else if(cmd==='evaluate'&&p.length>=4)v=evaluate(read(p[1]),read(p[2]),read(p[3]),p.slice(4).map(read),p[0]);
 else fail('Usage: blind manifest rater | lock manifest blind1 blind2 ... | cue manifest lock cues rater | evaluate development|holdout manifest lock cues [cue1 cue2 ...]');
 process.stdout.write(JSON.stringify(v,null,2)+'\n');
}
if(require.main===module)try{main(process.argv.slice(2))}catch(e){
 // Filesystem errors may contain private paths; never echo them.
 process.stderr.write((e.code?'Could not read local file':e.message)+'\n');process.exitCode=1;
}
function validateBundle(manifest,cues){cueOf(manifestOf(manifest),cues);return true}
module.exports={SCHEMAS,FOCUS,blindSheet,seal,cueSheet,evaluate,validateBundle,validateBlindResponse:(d,s)=>blindReview(manifestOf(d),s)};
