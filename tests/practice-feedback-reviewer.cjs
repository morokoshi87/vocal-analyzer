'use strict';
// Local-only reviewer worksheets; never send, host, or publish recordings.
// Use only explicitly authorized isolated exercise material. Control maps,
// responses, and comments stay outside the repository and reviewer folder.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {verifyPackage}=require('./practice-feedback-material.cjs');
const {SCHEMAS,FOCUS,blindSheet,cueSheet,evaluate,validateBlindResponse}=require('./practice-feedback-review.cjs');
const repo=fs.realpathSync(path.join(__dirname,'..'));
const CONTROL='practice-reviewer-private-map-v1',RESPONSE='practice-reviewer-response-v1';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex'),id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const inside=(base,p)=>p===base||p.startsWith(base+path.sep);
function fail(msg){throw Error(msg)}
function privatePath(p,exists=true){
 const real=exists?fs.realpathSync(p):path.join(fs.realpathSync(path.dirname(path.resolve(p))),path.basename(path.resolve(p)));
 if(inside(repo,real))fail('Use private paths outside repository');
 return real;
}
function read(p){const r=privatePath(p);if(fs.statSync(r).size>8*1024*1024)fail('Invalid private JSON');return JSON.parse(fs.readFileSync(r,'utf8'))}
const save=(p,v)=>fs.writeFileSync(privatePath(p,false),JSON.stringify(v,null,2)+'\n',{mode:0o600,flag:'wx'});
const nonce=()=>crypto.randomBytes(12).toString('hex');
const fileHash=p=>sha(fs.readFileSync(p));
function pack(root){
 root=privatePath(root);verifyPackage(root);
 const m=path.join(root,'manifest.json'),c=path.join(root,'cues.json');
 return {root,manifest:read(m),cues:read(c),fingerprint:sha(JSON.stringify([fileHash(m),fileHash(c)]))};
}
const AXES=Object.freeze({
 'target:center':'目標との音の高さの差','target:width':'音の揺れ幅',
 'interval:first':'1音目の高さ','interval:second':'2音目の高さ','interval:spacing':'2音の間隔',
 'periodic:rate':'揺れの速度','periodic:width':'揺れの幅','glide:width':'音程移動の幅','glide:time':'音程移動の時間'
});
function taskText(t){
 const names={target:'単音の練習',interval:'2音の練習',periodic:'周期的な揺れの練習',glide:'音程移動の観察'};
 const sec=w=>[w.start_s,w.end_s].map(n=>n.toFixed(2)).join('〜')+'秒';
 const parts=[names[t.task],t.context,t.recording_relation];
 if(t.target_note)parts.push('指定音：'+t.target_note+(t.second_target_note?' → '+t.second_target_note:''));
 if(Object.hasOwn(t,'reference_note'))parts.push('見本音：'+(t.reference_note||'指定なし'));
 if(Object.hasOwn(t,'reference_notes'))parts.push('見本音：'+(t.reference_notes?.join(' → ')||'指定なし'),t.observation_basis);
 if(t.interval_windows)parts.push('指定区間：1音目 '+sec(t.interval_windows.first)+' / 2音目 '+sec(t.interval_windows.second));
 if(t.glide_window)parts.push('指定区間：'+sec(t.glide_window),t.observation_basis);
 if(t.intent==='steady')parts.push('練習の意図：音を保つ');else if(t.intent==='direct')parts.push('練習の意図：目標の高さを出す');
 return parts.filter(Boolean).join('\n');
}
function renderReviewer(data){
 // All material goes through data and textContent. The local page has no
 // fetch, analytics, remote styles, login, or upload action.
 const safe=JSON.stringify(data).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
 return `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src 'self' file:; base-uri 'none'; form-action 'none'">
<title>練習助言の独立評価</title><style>body{max-width:760px;margin:16px auto;padding:0 12px;font:16px system-ui;color:#172033;background:#f8fafc}section{background:white;padding:16px;margin:12px 0;border:1px solid #cbd5e1;border-radius:10px}p{white-space:pre-wrap;overflow-wrap:anywhere}label{display:block;margin:8px}button{padding:12px;font-size:16px}audio,textarea{max-width:100%;width:100%;box-sizing:border-box}textarea{font:16px system-ui}fieldset{border:1px solid #94a3b8}small{color:#475569}</style>
<h1>練習助言の独立評価</h1><p id="intro"></p><p>音量は無理に上げず、判断できないときは「判断できない」を選んでください。歌唱者の特定、健康診断、総合点の採点は不要です。別の評価者とは相談せずに回答してください。</p><div id="cases"></div><p id="status" role="status"></p><button id="save">回答ファイルを保存</button><p><small>自動送信は行いません。保存した回答ファイルだけを依頼者へ返してください。音声・回答の転載や二次利用はせず、確認終了後に削除してください。個人名や連絡先は回答に書かないでください。</small></p>
<script>
const data=${safe};const $=id=>document.getElementById(id);
const first=data.stage==='blind';$('intro').textContent=first?'第1段階：録音と練習目的だけを聞き、次に確認するとよい項目を選びます。アプリの表示はまだ見ません。':'第2段階：録音と練習目的、実際のアプリの表示を見て助言を評価します。第1段階と異なる助言でも適切なら問題ありません。';
const mk=(tag,text,parent)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(parent)parent.appendChild(e);return e};
const controls=[];
function choice(parent,type,name,value,label){const l=mk('label',undefined,parent),input=mk('input',undefined,l);input.type=type;input.name=name;input.value=value;l.appendChild(document.createTextNode(' '+label));return input}
for(const [i,q] of data.cases.entries()){
 const s=mk('section',undefined,$('cases'));mk('h2',(i+1)+' / '+data.cases.length+' ・ '+q.alias,s);mk('p',q.task,s);
 for(const tag of q.hasA?['A','B']:['B']){
  mk('p',tag==='A'?'録音A':'録音B',s);const a=mk('audio',undefined,s);a.controls=true;a.preload='none';a.src=q.alias+'-'+tag+'.wav';
 }
 if(!first){mk('h3','アプリの表示',s);mk('p',q.card,s);mk('p',q.guide,s);if(q.ranges)mk('p',q.ranges,s)}
 const field=mk('fieldset',undefined,s);mk('legend',first?'判断できるか':'今回の助言',field);
 const radios=(first?[['judgeable','判断できる'],['unassessable','判断できない']]:[['appropriate','適切'],['needs_revision','修正が必要'],['unassessable','判断できない']]).map(([k,v])=>choice(field,'radio',q.alias,k,v));
 let focus=[],other=null,none=null;
 if(first){
  const f=mk('fieldset',undefined,s);mk('legend','次に意識するとよい内容（複数可）',f);
  focus=q.axes.map(([k,v])=>choice(f,'checkbox',q.alias+'-focus',k,v));other=choice(f,'checkbox',q.alias+'-other','other','それ以外の助言');none=choice(f,'checkbox',q.alias+'-none','none','新しい調整は不要');
  for(const r of radios)r.onchange=()=>{const disabled=radios[1].checked;for(const x of [...focus,other,none]){x.disabled=disabled;if(disabled)x.checked=false}};
 }
 mk('p','コメント（修正が必要な場合は理由を短く記入）',s);
 const comment=mk('textarea',undefined,s);comment.rows=3;comment.maxLength=1000;comment.setAttribute('aria-label','コメント '+q.alias);
 controls.push({alias:q.alias,radios,focus,other,none,comment});
}
$('save').onclick=()=>{
 const records=[];let errors=[];
 for(const [i,q] of controls.entries()){
  const judgment=q.radios.find(r=>r.checked)?.value||null,comment=q.comment.value.trim();
  if(first){
   const focus=q.focus.filter(x=>x.checked).map(x=>x.value),other=q.other.checked,no_adjustment=q.none.checked;
   if(!judgment||judgment==='judgeable'&&!focus.length&&!other&&!no_adjustment||judgment==='unassessable'&&(focus.length||other||no_adjustment))errors.push(i+1);
   records.push({alias:q.alias,judgeability:judgment,focus,other,no_adjustment,comment});
  }else{
   if(!judgment||judgment==='needs_revision'&&!comment)errors.push(i+1);
   records.push({alias:q.alias,judgment,comment});
  }
 }
 if(errors.length){$('status').textContent='未回答または説明が必要な項目：'+errors.join('、');return}
 const blob=new Blob([JSON.stringify({schema:data.responseSchema,tag:data.tag,stage:data.stage,records},null,2)],{type:'application/json'}),link=mk('a',undefined,document.body);
 link.href=URL.createObjectURL(blob);link.download='review-'+data.stage+'-'+data.tag+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);link.remove();$('status').textContent='回答ファイルを保存しました。';
};
</script></html>`;
}
function rangeText(p){
 const rs=p.detected_ranges??(p.current_measurement_range?[p.current_measurement_range]:null);
 return rs?.length?'計測範囲（録音内）：'+rs.map(x=>x.start_s.toFixed(2)+'〜'+x.end_s.toFixed(2)+'秒').join(' / '):'';
}
function checkControl(p,c,stage){
 if(!exact(c,['schema','stage','tag','fingerprint','worksheet','aliases','reviewer_dir'])||c.schema!==CONTROL||c.stage!==stage||
    !/^[a-f0-9]{24}$/.test(c.tag)||c.fingerprint!==p.fingerprint||!id(c.worksheet?.rater_id)||typeof c.reviewer_dir!=='string'||!path.isAbsolute(c.reviewer_dir)||inside(repo,c.reviewer_dir)||inside(p.root,c.reviewer_dir)||!Array.isArray(c.aliases)||
    c.aliases.length!==p.manifest.records.length||new Set(c.aliases.map(x=>x.case_id)).size!==c.aliases.length||
    new Set(c.aliases.map(x=>x.alias)).size!==c.aliases.length||c.aliases.some(x=>!exact(x,['case_id','alias'])||
      !/^Q-[a-f0-9]{12}$/.test(x.alias)||!p.manifest.records.some(r=>r.case_id===x.case_id)))fail('Invalid private reviewer map');
}
function outputPaths(p,control,out){
 const cp=privatePath(control,false),dest=privatePath(out,false);
 if(fs.existsSync(cp)||fs.existsSync(dest)||inside(p.root,dest)||inside(dest,p.root)||inside(dest,cp)||inside(p.root,cp))fail('Use distinct new private control and reviewer paths');
 return {cp,dest};
}
function build(p,worksheet,aliases,stage,control,out){
 const {cp,dest}=outputPaths(p,control,out),tag=nonce(),lookup=new Map(aliases.map(x=>[x.case_id,x.alias]));
 const cases=[];
 fs.mkdirSync(dest,{mode:0o700});
 try{
  for(const r of worksheet.records){
   const alias=lookup.get(r.case_id),bd=path.join(p.root,'blind',r.case_id),t=read(path.join(bd,'task.json'));
   const a=path.join(bd,'A.wav'),hasA=fs.existsSync(a);
   for(const name of hasA?['A','B']:['B']){
    fs.copyFileSync(path.join(bd,name+'.wav'),path.join(dest,alias+'-'+name+'.wav'),fs.constants.COPYFILE_EXCL);
    fs.chmodSync(path.join(dest,alias+'-'+name+'.wav'),0o600);
   }
   const common={alias,task:taskText(t),hasA};
   if(stage==='blind')cases.push({...common,axes:Object.entries(AXES).filter(([k])=>k.startsWith(t.task+':'))});
   else{
    const v=read(path.join(p.root,'cue',r.case_id,'presentation.json'));
    cases.push({...common,card:v.focus_card,guide:v.guide_hint,ranges:rangeText(v)});
   }
  }
  fs.writeFileSync(path.join(dest,'index.html'),renderReviewer({stage,tag,responseSchema:RESPONSE,cases}),{mode:0o600,flag:'wx'});
  save(cp,{schema:CONTROL,stage,tag,fingerprint:p.fingerprint,worksheet,aliases,reviewer_dir:dest});
  return {stage,items:cases.length};
 }catch(e){fs.rmSync(dest,{recursive:true,force:true});throw e}
}
function dispersedOrder(manifest,create){
 const group=new Map(manifest.records.map(r=>[r.case_id,r.source_group]));
 let best=null,penalty=Infinity;
 for(let i=0;i<24;i++){
  const s=create(),a=s.records;
  const score=a.slice(1).reduce((n,r,j)=>n+ +(group.get(r.case_id)===group.get(a[j].case_id)),0);
  if(score<penalty){best=s;penalty=score}
  if(!score)break;
 }
 return best;
}
function buildBlind(root,rater,control,out){
 const p=pack(root),worksheet=dispersedOrder(p.manifest,()=>blindSheet(p.manifest,rater)),aliases=p.manifest.records.map(r=>({case_id:r.case_id,alias:'Q-'+crypto.randomBytes(6).toString('hex')}));
 if(new Set(aliases.map(x=>x.alias)).size!==aliases.length)fail('Alias collision: retry preparation');
 return build(p,worksheet,aliases,'blind',control,out);
}
function buildCue(root,blindControl,lockFile,control,out){
 const p=pack(root),b=read(blindControl),lock=read(lockFile);
 checkControl(p,b,'blind');
 // The existing core enforces both independent first-stage sheets and
 // verifies the lock. A single returned response never opens the cue phase.
 const worksheet=dispersedOrder(p.manifest,()=>cueSheet(p.manifest,lock,p.cues,b.worksheet.rater_id));
 const dest=privatePath(out,false),cp=privatePath(control,false);
 if(inside(dest,privatePath(blindControl))||inside(dest,privatePath(lockFile))||inside(b.reviewer_dir,dest)||inside(dest,b.reviewer_dir)||inside(b.reviewer_dir,cp))fail('Keep private maps and lock separate');
 return build(p,worksheet,b.aliases,'cue',control,out);
}
function convert(root,controlFile,responseFile,lockFile=null){
 const p=pack(root),c=read(controlFile),v=read(responseFile),stage=c?.stage;
 if(!['blind','cue'].includes(stage))fail('Invalid reviewer stage');
 checkControl(p,c,stage);
 if(!exact(v,['schema','tag','stage','records'])||v.schema!==RESPONSE||v.tag!==c.tag||v.stage!==stage||
    !Array.isArray(v.records)||v.records.length!==c.aliases.length)fail('Wrong/incomplete reviewer response');
 const byAlias=new Map(c.aliases.map(x=>[x.alias,x.case_id])),byCase=new Map(c.worksheet.records.map(r=>[r.case_id,r])),seen=new Set(),comments=[],records=[];
 for(const r of v.records){
  const key=byAlias.get(r?.alias),base=byCase.get(key);
  if(!base||seen.has(key)||typeof r.comment!=='string'||r.comment.length>1000)fail('Unknown/duplicate reviewer response');
  seen.add(key);
  const comment=r.comment.trim();
  if(stage==='blind'){
   if(!exact(r,['alias','judgeability','focus','other','no_adjustment','comment'])||!Array.isArray(r.focus))fail('Invalid first-stage response');
   records.push({...base,judgeability:r.judgeability,acceptable_focus_keys:r.focus,other_advice:r.other,no_adjustment:r.no_adjustment});
  }else{
   if(!exact(r,['alias','judgment','comment'])||!['appropriate','needs_revision','unassessable'].includes(r.judgment)||r.judgment==='needs_revision'&&!comment)fail('Invalid second-stage response or missing reason');
   records.push({...base,cue_judgment:r.judgment});
  }
  if(comment)comments.push({case_id:key,comment});
 }
 let sheet={...c.worksheet,records};
 if(stage==='blind')sheet=validateBlindResponse(p.manifest,sheet);
 else{
  if(!lockFile)fail('Cue conversion requires the fixed blind lock');
  evaluate(p.manifest,read(lockFile),p.cues,[sheet],'development');
 }
 return {sheet,comments:{stage,rater_id:c.worksheet.rater_id,records:comments}};
}
if(require.main===module)try{
 process.umask(0o077);const [cmd,...args]=process.argv.slice(2);let result;
 if(cmd==='blind'&&args.length===4)result=buildBlind(...args);
 else if(cmd==='cue'&&args.length===5)result=buildCue(...args);
 else if(cmd==='convert'&&(args.length===5||args.length===6)){
  const [root,map,response,sheet,notes,lock]=args;
  if(fs.existsSync(sheet)||fs.existsSync(notes)||path.resolve(sheet)===path.resolve(notes))fail('Use two distinct new private output files');
  const v=convert(root,map,response,lock),c=read(map);
  for(const f of [sheet,notes]){
   const dest=privatePath(f,false);
   if(inside(privatePath(root),dest)||inside(c.reviewer_dir,dest))fail('Private responses must be kept separate');
  }
  save(sheet,v.sheet);save(notes,v.comments);
  result={stage:v.comments.stage,items:v.sheet.records.length,comments:v.comments.records.length};
 }else fail('Usage: blind PACK RATER NEW_PRIVATE_MAP NEW_REVIEWER_DIR | cue PACK BLIND_MAP LOCK NEW_PRIVATE_MAP NEW_REVIEWER_DIR | convert PACK MAP RESPONSE NEW_SHEET NEW_PRIVATE_NOTES [LOCK]');
 console.log(JSON.stringify(result));
}catch(e){console.error('Local reviewer preparation failed: check stage, package integrity, private paths, and response completeness.');process.exitCode=1}
module.exports={buildBlind,buildCue,convert,renderReviewer,CONTROL,RESPONSE};
