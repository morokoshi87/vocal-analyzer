'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {prepare,verifyPackage,SCHEMA}=require('./practice-feedback-material.cjs'),{blindSheet,validateBundle}=require('./practice-feedback-review.cjs');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'va-study-test-')),src=path.join(tmp,'src');
fs.mkdirSync(src);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
function wav(file,rate,extent,padded=false,base=220,glide=0,gap=false){
 // Known isolated mathematical exercise, not a melody or simulated expert.
 const sr=16000,n=sr*3,b=Buffer.alloc(44+n*2);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 let phase=0;for(let i=0;i<n;i++){const f=base*2**((extent*Math.sin(2*Math.PI*rate*i/sr)+glide*Math.min(1,Math.max(0,(i/sr-.9)/.4)))/1200);phase+=2*Math.PI*f/sr;b.writeInt16LE((padded&&(i<.6*sr||i>2.1*sr)||gap&&i>1.05*sr&&i<1.35*sr)?0:Math.round(8000*Math.sin(phase)),44+i*2)}
 fs.writeFileSync(path.join(src,file),b);
}
wav('straight.wav',0,0);wav('slow.wav',4.5,45);wav('fast.wav',7.5,45);wav('padded.wav',0,0,true);wav('second.wav',0,0,false,329.6275569);
const row=(case_id,file,task,focus_key,group,stratum='representative',over={})=>({
 case_id,file,task,focus_key,singer_group:'s-'+group,source_group:'o-'+group,split:'development',stratum,
 context:'固定された練習課題',target_note:task==='target'?'A3':null,intent:task==='target'?'steady':null,start_s:.1,end_s:2.8,gain:1,compare_original:false,...over
});
const spec={schema:SCHEMA,records:[
 row('case-a','straight.wav','target','target:center','a'),
 row('case-b','straight.wav','target','target:width','a','boundary',{gain:.01,compare_original:true}),
 row('case-c','slow.wav','periodic','periodic:crest_rate','b'),
 row('case-d','fast.wav','periodic','periodic:crest_width','c','boundary'),
 row('case-e','straight.wav','periodic','periodic:trough_rate','a','boundary',{context:'揺れを意図しない対照'}),
 row('quick-a','straight.wav','target','target:center','a','representative',{intent:'direct',surface:'quick'}),
 row('quick-b','straight.wav','target','target:width','a','boundary',{intent:'direct',surface:'quick',gain:.02}),
 row('quick-c','padded.wav','target','target:center','d','boundary',{intent:'direct',surface:'quick'}),
 {case_id:'case-r',repeat_of:'case-a'},
 {case_id:'quick-r',repeat_of:'quick-b'}
]};
try{
 const out=path.join(tmp,'out'),summary=prepare(spec,src,out);
 assert.equal(summary.primary,8);assert.equal(summary.repeats,2);
 const manifest=read(path.join(out,'manifest.json')),cues=read(path.join(out,'cues.json'));
 assert.equal(validateBundle(manifest,cues),true);assert.equal(verifyPackage(out).verified,10);
 assert.equal(manifest.records[0].material_sha256,manifest.records.find(r=>r.case_id==='case-r').material_sha256);
 assert.equal(cues.records[0].presentation_sha256,cues.records.find(r=>r.case_id==='case-r').presentation_sha256);
 const got=Object.fromEntries(cues.records.map(r=>[r.case_id,r.app_status]));
 assert.equal(got['case-a'],'single');assert.equal(got['case-b'],'held');assert.equal(got['case-c'],'single');assert.equal(got['case-d'],'held');assert.equal(got['case-e'],'held');
 const task=read(path.join(out,'blind','case-a','task.json'));
 assert.deepEqual(Object.keys(task).sort(),['task','context','target_note','intent','recording_relation'].sort());
 assert.doesNotMatch(JSON.stringify(task),/focus_key|app_status|source_group|split|representative|case-a/);
 const present=id=>read(path.join(out,'cue',id,'presentation.json'));
 assert.match(present('case-a').focus_card,/現在B：.*cent/);
 assert.match(present('case-b').focus_card,/保留/);
 assert.match(present('case-d').focus_card,/保留/);
 assert.equal(present('case-e').current_measurement_range,null);
 assert.equal(present('quick-a').surface,'quick');
 assert.match(present('quick-a').focus_card,/1回の結果だけでは/);
 assert.equal(got['quick-a'],'single');assert.equal(got['quick-b'],'held');assert.equal(got['quick-c'],'held');
 assert.match(present('quick-b').focus_card,/十分に測れません.*録音時の目標音：A3/s);
 assert.match(present('quick-b').focus_card,/続ける場合のヒント（任意）.*「録音を聞く」で、自分の声が聞こえ、周りの音が重なっていないか確認.*小さい音も調べる（再録音不要）.*測った内容/s);
 assert.match(present('quick-c').focus_card,/続ける場合のヒント（任意）.*「録音を聞く」で1つの声.*音程を測れた区間だけ見る.*測った内容/s);
 assert.doesNotMatch(present('quick-a').focus_card,/同じ音でもう一度|小さい音も調べる|区間だけ見る/); // nonprospective study, no fake recording plan
 assert.match(present('quick-a').focus_card,/続ける場合のヒント（任意）.*録音を聞く.*測った内容/s);assert.match(present('quick-a').guide_hint,/判定ではありません/);
 assert.deepEqual(present('quick-b'),present('quick-r'));
 assert.ok(!fs.existsSync(path.join(out,'blind','quick-b','A.wav')));

 assert.ok(present('case-c').current_measurement_range.duration_s>0);
 assert.ok(fs.existsSync(path.join(out,'blind','case-b','A.wav')));
 assert.ok(!fs.existsSync(path.join(out,'blind','case-a','A.wav')));
 assert.equal(blindSheet(manifest,'rater-one').records.length,10);
 assert.doesNotMatch(JSON.stringify(summary),/case-|singer_group|source_group|source_sha256/);
 const bad=(f)=>{const copy=structuredClone(spec);f(copy);const p=path.join(tmp,'bad');assert.throws(()=>prepare(copy,src,p));assert.ok(!fs.existsSync(p));};
 bad(s=>s.records[1].split='holdout'); // same origin even with different gain
 bad(s=>s.records[1].source_group='different');bad(s=>s.records[1].singer_group='different');
 bad(s=>s.records[0].file='../not-allowed.wav');bad(s=>s.records[0].end_s=4);bad(s=>s.records[0].gain=2);
 bad(s=>s.records[0].compare_original=true);bad(s=>s.records[3].focus_key='target:center');
 bad(s=>s.records[8].repeat_of='missing');
 bad(s=>s.records[5].intent='steady');bad(s=>s.records[6].compare_original=true);bad(s=>s.records[5].surface='other');
 // Fixed two-note joined recording; no natural transition claim, no app-
 // selected crop, both sources guarded even if the second is used elsewhere.
 const intervalRow=(case_id,over={})=>row(case_id,'straight.wav','interval','interval:spacing','a','representative',{
  target_note:'A3',intent:null,start_s:.5,end_s:2,second_file:'second.wav',second_start_s:.5,second_end_s:2,
  second_target_note:'E4',second_gain:1,gap_s:.3,phase:'whole',...over});
 const {referencePair,fresh,record,finish}=require('./interval-review-reference.cjs');
 const stableTask={target_note:'A3',second_target_note:'E4',interval_windows:{first:{start_s:0,end_s:1},second:{start_s:1.3,end_s:2.3}}};
 const ref=(shift=0,missing=false)=>Array.from({length:230},(_,i)=>({t:(i+.5)/100,hz:i<100?220*2**(shift/1200):i<130||missing?0:329.6275569*2**(shift/1200)}));
 const stable=referencePair([ref(),ref(5)],stableTask,'whole');assert.equal(stable.stable,true);assert.ok(Math.abs(stable.error)<1e-5);
 assert.equal(referencePair([ref(),ref(20)],stableTask,'whole').stable,false);
 assert.equal(referencePair([ref(),ref(0,true)],stableTask,'whole').stable,false);
 const agg=fresh();record(agg,{paired:true,warning:true,common_shift:false,interval_error_cent:18,first:{error_cent:0,warning:'周期変動の参考区間と重なる'},second:{error_cent:18,warning:''}},stable);
 const vals=finish(agg);assert.equal(vals.joint_paired,1);assert.equal(vals.joint_advice_supported,0);assert.ok(Math.abs(vals.interval_difference_max_cent-18)<1e-5);
 const ip=path.join(tmp,'interval'),iSpec={schema:SCHEMA,records:[intervalRow('i-a'),intervalRow('i-b',{stratum:'boundary',second_gain:.005,phase:'middle'}),intervalRow('i-c',{file:'slow.wav',stratum:'boundary'}),{case_id:'i-r',repeat_of:'i-a'}]};
 const iReport=prepare(iSpec,src,ip);assert.equal(iReport.primary,3);assert.equal(iReport.repeats,1);
 assert.equal(verifyPackage(ip).verified,4);
 const ipres=id=>read(path.join(ip,'cue',id,'presentation.json'));
 assert.equal(ipres('i-a').app_status,'single');assert.match(ipres('i-a').focus_card,/cent/);
 assert.equal(ipres('i-b').app_status,'held');assert.match(ipres('i-b').focus_card,/保留/);
 assert.deepEqual(ipres('i-a'),ipres('i-r'));
 assert.equal(ipres('i-c').app_status,'held');assert.match(ipres('i-c').focus_card,/今回の測定参考値（評価・比較は保留）/);
 assert.doesNotMatch(ipres('i-b').focus_card,/今回の測定参考値/);
 const itask=read(path.join(ip,'blind','i-a','task.json'));
 assert.equal(itask.target_note,'A3');assert.equal(itask.second_target_note,'E4');assert.match(itask.recording_relation,/自然な音程移動.*ではない/);
 assert.ok(Math.abs(itask.interval_windows.first.end_s-1.5)<.004);
 assert.ok(Math.abs(itask.interval_windows.second.start_s-1.8)<.004);
 assert.deepEqual(fs.readdirSync(path.join(ip,'blind','i-a')).sort(),['B.wav','task.json']);
 assert.doesNotMatch(JSON.stringify(itask),/straight.wav|second.wav|source_group|focus_key/);
 // Simplified two-note screen uses only its actual automatic fixed-result
 // path. The blind task still carries the known independent source windows.
 const iq=path.join(tmp,'interval-quick'),iqSpec={schema:SCHEMA,records:[
  intervalRow('iq-a',{surface:'quickInterval',gap_s:.6}),
  intervalRow('iq-b',{surface:'quickInterval',stratum:'boundary',second_gain:.005,gap_s:.6}),
  intervalRow('iq-c',{surface:'quickInterval',file:'slow.wav',stratum:'boundary',gap_s:.6}),{case_id:'iq-r',repeat_of:'iq-b'}]};
 const iqReport=prepare(iqSpec,src,iq);assert.equal(iqReport.primary,3);assert.equal(verifyPackage(iq).verified,4);
 const iqpres=id=>read(path.join(iq,'cue',id,'presentation.json'));
 assert.equal(iqpres('iq-a').surface,'quickInterval');assert.equal(iqpres('iq-a').app_status,'single');
 assert.match(iqpres('iq-a').focus_card,/続ける場合のヒント（任意）.*同じ2音.*測った内容.*録音時の目標音：A3 → E4.*1音目：.*2音目：/s);
 assert.match(iqpres('iq-a').guide_hint,/前後や間の部分は含みません/);assert.equal(iqpres('iq-a').detected_ranges.length,2);
 assert.ok(iqpres('iq-a').detected_ranges[0].end_s<iqpres('iq-a').detected_ranges[1].start_s);
 assert.equal(iqpres('iq-b').app_status,'held');assert.equal(iqpres('iq-b').current_measurement_range,null);assert.equal(iqpres('iq-b').detected_ranges,null);
 assert.doesNotMatch(iqpres('iq-b').guide_hint,/前後や間の部分/);assert.deepEqual(iqpres('iq-b'),iqpres('iq-r'));
 assert.equal(iqpres('iq-c').app_status,'held');assert.match(iqpres('iq-c').focus_card,/参考値.*保留/);
 const iqTask=read(path.join(iq,'blind','iq-a','task.json'));
 assert.ok(Math.abs(iqTask.interval_windows.second.start_s-2.1)<.004);
 assert.doesNotMatch(JSON.stringify(iqTask),/surface|focus_key|app_status/);
 for(const variant of [intervalRow('not-whole',{surface:'quickInterval',phase:'middle'}),intervalRow('not-main',{surface:'quickInterval',focus_key:'interval:first'}),intervalRow('wrong-surface',{surface:'quick'})]){
  const d=path.join(tmp,'bad-iq');assert.throws(()=>prepare({schema:SCHEMA,records:[variant]},src,d));assert.ok(!fs.existsSync(d));
 }
 const iAudit=read(path.join(ip,'source-audit.json'));assert.match(iAudit.primary[0].second_source_sha256,/^[a-f0-9]{64}$/);
 for(const variant of [
  {...intervalRow('bad'),second_file:'straight.wav'},
  {...intervalRow('bad'),gap_s:0},
  {...intervalRow('bad'),second_end_s:4},
  {...intervalRow('bad'),compare_original:true},
  {...intervalRow('bad'),second_file:'../missing.wav'},
  row('bad','second.wav','target','target:center','wrong'),
  row('bad','second.wav','target','target:center','a','boundary',{split:'holdout'}),
 ]){const newDir=path.join(tmp,'invalid-pair');assert.throws(()=>prepare({schema:SCHEMA,records:[intervalRow('ok'),variant]},src,newDir));assert.ok(!fs.existsSync(newDir))}
 // Fixed manual selection of a single analytic pitch excursion, not a
 // technique annotation, with both supported and held observations.
 wav('rise.wav',0,0,false,220,220);
 wav('fall.wav',0,0,false,330,-220);
 const grow=(case_id,file,focus_key,group,over={})=>row(case_id,file,'glide',focus_key,group,'boundary',{
  glide_start_s:.4,glide_end_s:1.6,...over});
 const gr=require('./glide-review-reference.cjs');
 // The simplified periodic result uses a unique candidate only, both
 // cycle bases and the existing fast-width hold. The independent reference
 // note is not an invented periodic numeric target.
 const pq=path.join(tmp,'periodic-quick'),pqSpec={schema:SCHEMA,records:[
  row('pq-a','slow.wav','periodic','periodic:crest_rate','b','boundary',{surface:'quickPeriodic',reference_note:'A3'}),
  row('pq-b','fast.wav','periodic','periodic:crest_width','c','boundary',{surface:'quickPeriodic',reference_note:'A3'}),
  row('pq-c','straight.wav','periodic','periodic:crest_rate','a','boundary',{surface:'quickPeriodic',reference_note:null}),
  {case_id:'pq-r',repeat_of:'pq-b'}]};
 assert.equal(prepare(pqSpec,src,pq).primary,3);assert.equal(verifyPackage(pq).verified,4);
 const pqpres=id=>read(path.join(pq,'cue',id,'presentation.json'));
 assert.equal(pqpres('pq-a').surface,'quickPeriodic');assert.equal(pqpres('pq-a').app_status,'single');
 assert.match(pqpres('pq-a').focus_card,/録音時の見本音：A3.*1秒あたり約/s);assert.match(pqpres('pq-a').guide_hint,/録音全体の判定ではありません/);
 assert.equal(pqpres('pq-b').app_status,'held');assert.match(pqpres('pq-b').focus_card,/続ける場合のヒント（任意）.*揺れの速さを見る（再録音不要）.*幅の表示を保留/s);
 assert.equal(pqpres('pq-c').app_status,'held');assert.equal(pqpres('pq-c').current_measurement_range,null);
 assert.match(pqpres('pq-c').focus_card,/指定した見本音なし.*揺れがないとは限りません/s);assert.deepEqual(pqpres('pq-b'),pqpres('pq-r'));
 const pqTask=read(path.join(pq,'blind','pq-a','task.json'));assert.equal(pqTask.reference_note,'A3');assert.equal(pqTask.target_note,null);
 assert.doesNotMatch(JSON.stringify(pqTask),/focus_key|surface|app_status/);
 for(const v of [{reference_note:'invalid'},{reference_note:3},{focus_key:'periodic:trough_width'},{surface:'quick'}]){
  const d=path.join(tmp,'bad-pq');assert.throws(()=>prepare({schema:SCHEMA,records:[{...pqSpec.records[0],...v}]},src,d));assert.ok(!fs.existsSync(d));
 }
 // Quick glide uses the actual all-pitch selection, independent note
 // references, endpoint observations, and no invented manual window.
 wav('rise-gap.wav',0,0,false,220,200,true);
 const gq=path.join(tmp,'glide-quick'),gqrow=(case_id,file,group,notes,over={})=>row(case_id,file,'glide','glide:width',group,'boundary',{surface:'quickGlide',reference_notes:notes,...over});
 const gqSpec={schema:SCHEMA,records:[gqrow('gq-a','rise.wav','rise',['A3','B3']),gqrow('gq-b','straight.wav','a',null),gqrow('gq-c','fall.wav','fall',['E4','D4'],{gain:.001}),gqrow('gq-gap','rise-gap.wav','rise-gap',['A3','B3']),{case_id:'gq-r',repeat_of:'gq-a'}]};
 assert.equal(prepare(gqSpec,src,gq).primary,4);assert.equal(verifyPackage(gq).verified,5);
 const gqpres=id=>read(path.join(gq,'cue',id,'presentation.json'));
 assert.equal(gqpres('gq-a').surface,'quickGlide');assert.equal(gqpres('gq-a').app_status,'single');
 assert.match(gqpres('gq-a').focus_card,/続ける場合のヒント（任意）.*録音を聞く.*測った内容.*録音時の見本音：A3 → B3.*中央80%.*端の高さ/s);
 assert.equal(gqpres('gq-b').app_status,'held');assert.match(gqpres('gq-b').focus_card,/見本音の指定なし/);assert.doesNotMatch(gqpres('gq-b').focus_card,/端の高さ（参考）|同じ2音でもう一度/);
 assert.equal(gqpres('gq-gap').current_measurement_range,null);assert.equal(gqpres('gq-gap').app_status,'held');
 assert.match(gqpres('gq-gap').focus_card,/途中で音の高さを追えない.*端の高さ（参考）.*はじめの0.3秒.*おわりの0.3秒.*前後の測れなかった部分/s);
 assert.doesNotMatch(gqpres('gq-gap').focus_card,/高さの変化：約|移動の時間：約/);
 const blindGap=read(path.join(gq,'blind','gq-gap','task.json'));assert.deepEqual(blindGap.reference_notes,['A3','B3']);
 assert.doesNotMatch(JSON.stringify(blindGap),/app_status|端の高さ|測定保留|glide_window/);
 assert.equal(gqpres('gq-c').current_measurement_range,null);assert.equal(gqpres('gq-c').app_status,'held');assert.deepEqual(gqpres('gq-r'),gqpres('gq-a'));
 const gqTask=read(path.join(gq,'blind','gq-a','task.json'));assert.deepEqual(gqTask.reference_notes,['A3','B3']);assert.equal(gqTask.target_note,null);
 assert.doesNotMatch(JSON.stringify(gqTask),/focus_key|surface|app_status|glide_window|start_s|end_s/);
 for(const v of [{reference_notes:['A3','A3']},{reference_notes:['bad','B3']},{reference_notes:'A3 B3'},{glide_start_s:.1,glide_end_s:1},{compare_original:true,gain:.5}]){
  const d=path.join(tmp,'bad-gq');assert.throws(()=>prepare({schema:SCHEMA,records:[{...gqSpec.records[0],...v}]},src,d));assert.ok(!fs.existsSync(d));
 }
 const gwin={start_s:.3,end_s:1.3};
 const gref=(extent=200,gap=false)=>Array.from({length:161},(_,i)=>({t:i/100,hz:gap&&i===70?0:220*2**(extent*Math.min(1,Math.max(0,(i/100-.6)/.4))/1200)}));
 const agreed=gr.referenceAgreement([gref(),gref(205)],gwin);assert.ok(agreed);assert.ok(Math.abs(agreed.width-200)<1e-5);
 assert.equal(gr.referenceAgreement([gref(),gref(230)],gwin),null);
 assert.equal(gr.referenceAgreement([gref(),gref(200,true)],gwin),null);
 const go=gr.fresh();gr.record(go,{status:'measured',warning:'周期変動候補と重なる',change_cent:220,duration_ms:agreed.time_ms+10},agreed);
 const ga=gr.finish(go);assert.equal(ga.joint_measured,1);assert.equal(ga.joint_advice_supported,0);
 assert.ok(Math.abs(ga.width_difference_cent.max-20)<1e-5);
 const gp=path.join(tmp,'glide'),gSpec={schema:SCHEMA,records:[
  grow('g-a','rise.wav','glide:width','g-a'),grow('g-b','fall.wav','glide:time','g-b'),
  grow('g-c','straight.wav','glide:time','a'),grow('g-d','rise.wav','glide:width','g-a',{gain:.005,compare_original:true}),
  {case_id:'g-r',repeat_of:'g-b'}]};
 const gReport=prepare(gSpec,src,gp);assert.equal(gReport.primary,4);assert.equal(gReport.repeats,1);
 assert.equal(verifyPackage(gp).verified,5);
 const gpres=id=>read(path.join(gp,'cue',id,'presentation.json'));
 assert.equal(gpres('g-a').app_status,'single');assert.match(gpres('g-a').focus_card,/cent/);
 assert.match(gpres('g-a').focus_card,/意図して音の高さを変えたか確認/);
 assert.match(gpres('g-a').focus_card,/声区の切り替え/);
 assert.equal(gpres('g-b').app_status,'single');assert.match(gpres('g-b').focus_card,/ms/);
 assert.equal(gpres('g-c').app_status,'held');assert.match(gpres('g-c').focus_card,/保留/);
 assert.equal(gpres('g-d').app_status,'held');assert.match(gpres('g-d').focus_card,/保留/);
 assert.deepEqual(gpres('g-b'),gpres('g-r'));
 const gt=read(path.join(gp,'blind','g-a','task.json'));
 assert.deepEqual(gt.glide_window,{start_s:.4,end_s:1.6});
 assert.equal(gt.target_note,null);assert.equal(gt.intent,null);
 assert.match(gt.observation_basis,/技法の正解.*ではない/);
 assert.doesNotMatch(JSON.stringify(gt),/rise.wav|source_group|focus_key|app_status/);
 assert.deepEqual(gpres('g-a').current_measurement_range,{start_s:.4,end_s:1.6,duration_s:1.6-.4});
 assert.deepEqual(gpres('g-d').reference_measurement_range,gpres('g-d').current_measurement_range);
 for(const v of [{glide_start_s:-1},{glide_end_s:3},{glide_end_s:.41},{target_note:'A3'},{intent:'steady'},{surface:'quick'},{glide_start_s:null}]){
  const dir=path.join(tmp,'bad-glide');assert.throws(()=>prepare({schema:SCHEMA,records:[grow('g-a','rise.wav','glide:width','g-a',v)]},src,dir));assert.ok(!fs.existsSync(dir));
 }
 // Reviewer-friendly, local-only forms. Every reviewer sees random
 // aliases and only their stage; private controls preserve exact bindings.
 const {buildBlind,buildCue,convert,renderReviewer,RESPONSE}=require('./practice-feedback-reviewer.cjs');
 assert.doesNotMatch(renderReviewer({stage:'blind',tag:'a'.repeat(24),responseSchema:RESPONSE,cases:[{alias:'Q-000000000000',task:'</script><script src=bad>',hasA:false,axes:[]}]}),/<script src=bad>/);
 const {seal,evaluate}=require('./practice-feedback-review.cjs');
 const m1=path.join(tmp,'map-one.json'),m2=path.join(tmp,'map-two.json'),d1=path.join(tmp,'blind-one'),d2=path.join(tmp,'blind-two');
 assert.equal(buildBlind(out,'r-one',m1,d1).items,10);assert.equal(buildBlind(out,'r-two',m2,d2).items,10);
 const mc1=read(m1),mc2=read(m2),html1=fs.readFileSync(path.join(d1,'index.html'),'utf8');
 assert.equal(new Set(mc1.aliases.concat(mc2.aliases).map(x=>x.alias)).size,20);
 assert.doesNotMatch(html1,/case-a|case-r|singer_group|source_group|material_sha256|r-one|r-two|現在B：/);
 assert.ok(fs.readdirSync(d1).every(f=>f==='index.html'||/^Q-[a-f0-9]{12}-[AB]\.wav$/.test(f)));
 assert.throws(()=>buildBlind(out,'r-bad',path.join(tmp,'bad-review','map.json'),path.join(tmp,'bad-review')));
 const makeBlind=mc=>({schema:RESPONSE,stage:'blind',tag:mc.tag,records:mc.aliases.map((x,i)=>{
   const task=mc.worksheet.records.find(r=>r.case_id===x.case_id).task;
   return {alias:x.alias,judgeability:i===0?'unassessable':'judgeable',focus:i===0?[]:[{target:'target:center',periodic:'periodic:width',interval:'interval:spacing',glide:'glide:time'}[task]],other:false,no_adjustment:false,comment:i===0?'聞き取れないため保留':''};
 })});
 const r1=path.join(tmp,'r-one-response.json'),r2=path.join(tmp,'r-two-response.json');
 const resp1=makeBlind(mc1),resp2=makeBlind(mc2);fs.writeFileSync(r1,JSON.stringify(resp1));fs.writeFileSync(r2,JSON.stringify(resp2));
 const v1=convert(out,m1,r1),v2=convert(out,m2,r2);
 assert.equal(v1.sheet.records.length,10);assert.equal(v1.comments.records.length,1);
 assert.doesNotMatch(JSON.stringify(v1.sheet),/聞き取れない|comment/);
 assert.throws(()=>convert(out,m1,r2),/Wrong\/incomplete/);
 const broken=structuredClone(resp1);broken.records[1].alias=broken.records[0].alias;
 const brokenFile=path.join(tmp,'bad-response.json');fs.writeFileSync(brokenFile,JSON.stringify(broken));
 assert.throws(()=>convert(out,m1,brokenFile),/Unknown\/duplicate/);
 const locked=path.join(tmp,'locked.json'),m3=path.join(tmp,'map-cue-one.json'),d3=path.join(tmp,'cue-one');
 // A first-stage response alone cannot unlock the actual cues.
 fs.writeFileSync(locked,JSON.stringify({schema:'practice-feedback-lock-v1',manifest_sha256:'a'.repeat(64),blind_sha256:'b'.repeat(64),reviews:[v1.sheet]}));
 assert.throws(()=>buildCue(out,m1,locked,m3,d3));assert.ok(!fs.existsSync(d3));
 fs.writeFileSync(locked,JSON.stringify(seal(manifest,[v1.sheet,v2.sheet])));
 assert.equal(buildCue(out,m1,locked,m3,d3).items,10);
 const mc3=read(m3),html3=fs.readFileSync(path.join(d3,'index.html'),'utf8');
 assert.deepEqual(mc3.aliases,mc1.aliases);
 assert.match(html3,/現在B：/);assert.doesNotMatch(html3,/聞き取れないため保留|case-a|singer_group|source_group|r-one|r-two|blind_sha256|cues_sha256/);
 const r3=path.join(tmp,'cue-response.json'),resp3={schema:RESPONSE,stage:'cue',tag:mc3.tag,records:mc3.aliases.map((x,i)=>({alias:x.alias,judgment:i===0?'needs_revision':'appropriate',comment:i===0?'表示文の説明を修正':''}))};
 const invalid=structuredClone(resp3);invalid.records[0].comment='';fs.writeFileSync(r3,JSON.stringify(invalid));assert.throws(()=>convert(out,m3,r3,locked),/missing reason/);
 fs.writeFileSync(r3,JSON.stringify(resp3));assert.throws(()=>convert(out,m3,r3),/fixed blind lock/);
 const v3=convert(out,m3,r3,locked);assert.equal(v3.comments.records.length,1);assert.doesNotMatch(JSON.stringify(v3.sheet),/表示文の説明を修正|comment/);
 const report=evaluate(manifest,read(locked),cues,[v3.sheet]);assert.equal(report.reviewers,2);assert.ok(report.strata.all.cue_missing>0);
 assert.throws(()=>prepare(spec,src,out));
 const cuePath=path.join(out,'cue','case-a','presentation.json'),orig=fs.readFileSync(cuePath);
 fs.appendFileSync(cuePath,' ');assert.throws(()=>verifyPackage(out),/material changed/);fs.writeFileSync(cuePath,orig);
 const audio=path.join(out,'blind','case-a','B.wav');fs.appendFileSync(audio,'x');assert.throws(()=>verifyPackage(out),/material changed/);
 const cli=path.join(__dirname,'practice-feedback-material.cjs'),specPath=path.join(tmp,'spec.json'),cliOut=path.join(tmp,'cli');
 fs.writeFileSync(specPath,JSON.stringify({schema:SCHEMA,records:[spec.records[0]]}));
 const r=spawnSync(process.execPath,[cli,specPath,src,cliOut],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).primary,1);
 const v=spawnSync(process.execPath,[cli,'verify',cliOut],{encoding:'utf8'});assert.equal(v.status,0,v.stderr);assert.equal(JSON.parse(v.stdout).verified,1);
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log('PASS private practice-feedback material: actual capture, independent blind/cue, source leakage, held states, repeat and file hash verification');
