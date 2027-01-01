// Separate native MP3 guide history UI. The shared page owns microphone/
// playback exclusion. This view never starts a microphone or loads a source.
import {createNativeTakeStore} from './take-store.mjs?v=20270101-0900-a';
import {makeNativeTakeMetadata,nativeSourceLabel,NATIVE_TAKE_LIMIT,sameNativeSection,sameNativeArchivePractice,nativeFavoriteSequence} from './native-take-metadata.mjs?v=20270101-0900-a';
import {makeReflection,sameReflection} from './self-review.mjs?v=20270101-0900-a';
import {encodeNativeTakeBackup,readNativeTakeBackup,TAKE_BACKUP_MAX_BYTES} from './take-backup.mjs?v=20270101-0900-a';

export function createNativeHistoryView({getResult,blocked,runArchive,ensureContext,play,stop,playing,playSequence,sequencePlaying,closing,download,resume,observe,pruneObserved}){
 const $=id=>document.getElementById(id),status=$('nativeGuideHistoryStatus'),saveStatus=$('nativeGuideSaveStatus');
 let store=null,rows=[],selected=null,renderedResult=null,editing=null,filterId=null,sequenceIds=new Set(),sequencePlan=null;
 const archive=()=>store??=createNativeTakeStore();
 function controls(){
  const result=getResult(),disabled=blocked();
  if(renderedResult!==result){
   renderedResult=result;$('nativeHistoryLabel').value=result?nativeSourceLabel(result.name,80):'';saveStatus.textContent='';
   $('nativeCurrentGood').value='';$('nativeCurrentNext').value='';$('nativeCurrentReflection').open=false;
  }
  $('nativeHistoryLabel').disabled=disabled||!result||!!result.archiveId;
  $('nativeCurrentGood').disabled=$('nativeCurrentNext').disabled=disabled||!result||!!result.archiveId;
  for(const name of ['nativeEditGood','nativeEditNext','nativeSaveReflection','nativeCancelReflection'])$(name).disabled=disabled||!editing;
  $('archiveNativeGuide').disabled=disabled||!result||!!result.archiveId;
  $('showNativeSaved').hidden=!result?.archiveId;$('showNativeSaved').disabled=disabled||!result?.archiveId;
  $('openNativeHistory').disabled=disabled;$('stopNativeHistory').disabled=!playing();
  $('nativeBackupFile').disabled=disabled;$('restoreNativeBackup').disabled=disabled||!$('nativeBackupFile').files?.length;
  for(const id of ['nativeFavoriteOnly','nativeStrictFilter','clearNativeFilter'])$(id).disabled=disabled;
  for(const button of $('nativeHistoryRows').querySelectorAll('button'))button.disabled=disabled;
  for(const check of $('nativeSequenceRows').querySelectorAll('input'))check.disabled=disabled;
  $('playNativeSequence').disabled=disabled||!sequencePlan;
  $('stopNativeSequence').disabled=!sequencePlaying();
 }
 function summary(row){
  return row.sourceName+'｜曲の'+(row.requestedStartMs/1000).toFixed(2)+'〜'+(row.requestedEndMs/1000).toFixed(2)+'秒（参考位置）｜録音 '+(row.frames/row.sampleRate).toFixed(2)+'秒';
 }
 function updateSequencePlan(){
  sequencePlan=null;
  try{sequencePlan=nativeFavoriteSequence(rows.filter(row=>sequenceIds.has(row.id)));
   $('nativeSequenceSelection').textContent='曲の参考位置順：'+sequencePlan.map(row=>row.label+'（'+(row.requestedStartMs/1000).toFixed(2)+'秒から）').join(' → ');
  }catch(e){$('nativeSequenceSelection').textContent=e.message}
 }
 function renderSequence(){
  const favorites=rows.filter(row=>row.favorite===true);
  sequenceIds=new Set([...sequenceIds].filter(id=>favorites.some(row=>row.id===id)));
  $('nativeSequencePanel').hidden=favorites.length<2;
  const fragment=document.createDocumentFragment();
  for(const row of favorites){
   const label=document.createElement('label'),check=document.createElement('input');
   check.type='checkbox';check.dataset.nativeSequenceId=row.id;check.checked=sequenceIds.has(row.id);
   check.onchange=()=>{if(blocked())return;if(check.checked)sequenceIds.add(row.id);else sequenceIds.delete(row.id);
    $('nativeSequenceStatus').textContent='';updateSequencePlan();controls()};
   label.append(check,document.createTextNode(' '+row.label+'｜'+summary(row)));fragment.append(label);
  }
  $('nativeSequenceRows').replaceChildren(fragment);updateSequencePlan();
 }
 $('playNativeSequence').onclick=()=>{
  if(blocked()||!sequencePlan)return;
  const plan=sequencePlan,status=$('nativeSequenceStatus');
  if(!window.confirm('選んだ録音が同じ曲・パートの別の範囲であることを確認してください。録音全体を曲の参考位置順に聞きます。曲との同期や一度に歌った記録ではありません。')){status.textContent='聴取を中止しました。';return}
  return playSequence(plan,async row=>{
   const saved=await archive().read(row.id);
   if(JSON.stringify(saved.metadata)!==JSON.stringify(row))throw Error('記録が変更されました。履歴を開き直してください。');
   return saved;
  },status);
 };
 $('stopNativeSequence').onclick=()=>{if(sequencePlaying())stop()};
 function render(){
  const fragment=document.createDocumentFragment(),anchor=rows.find(row=>row.id===filterId);
  if(!anchor){filterId=null;$('nativeStrictFilter').checked=false}
  if(!rows.length)$('nativeFavoriteOnly').checked=false;
  $('nativeHistoryFilter').hidden=!rows.length;
  $('nativeSectionFilter').hidden=!anchor;
  $('nativeSectionFilterText').textContent=anchor?'「'+anchor.label+'」と音源名・参考範囲が一致する記録を表示します。同じ音源・実際の時刻・録音環境かは確認できません。':'';
  const scope=anchor?rows.filter(row=>($('nativeStrictFilter').checked?sameNativeArchivePractice:sameNativeSection)(anchor,row)):rows;
  const displayed=$('nativeFavoriteOnly').checked?scope.filter(row=>row.favorite===true):scope;
  for(const row of displayed){
   const li=document.createElement('li');li.dataset.nativeHistoryId=row.id;
   const title=document.createElement('strong');title.textContent=row.label;
   const info=document.createElement('p');info.textContent=summary(row);
   const date=document.createElement('p');date.className='muted';date.textContent=new Date(row.recordedAt).toLocaleString('ja-JP');
   const goal=document.createElement('p');goal.textContent=row.goal?'録音時の表現目標：'+row.goal.text:'録音時の表現目標なし';
   const ref=document.createElement('p');ref.textContent=row.referenceJson?'録音時の見本あり':'録音時の見本なし';li.append(title,info,date,goal,ref);
   if(row.reflection){for(const [prefix,value] of [['よかったところ：',row.reflection.good],['次に試すこと：',row.reflection.next]]){if(value){const p=document.createElement('p');p.textContent=prefix+value;li.append(p)}}}
   if(row.favorite){const p=document.createElement('p');p.textContent='★ 自分で選んだベスト候補';li.append(p)}
   for(const [action,text] of [['listen','録音を聞く'],['observe','音程・聴き比べを確認'],['favorite',row.favorite?'ベスト候補を外す':'ベスト候補にする'],['reflection','振り返りを編集'],['resume','保存時の目標・範囲で練習'],['filter','同じ範囲の記録に絞る'],['backup','端末間バックアップ'],['webm','録音をWebM保存'],['delete','記録を削除']]){
    const button=document.createElement('button');button.type='button';button.className='secondary';button.dataset.nativeHistoryAction=action;button.textContent=text;
    if(action==='favorite')button.setAttribute('aria-pressed',String(!!row.favorite));
    button.onclick=()=>act(row.id,action);li.append(button);
   }fragment.append(li);
  }
  $('nativeHistoryRows').replaceChildren(fragment);status.textContent=rows.length?'保存した試用録音：'+rows.length+' / '+NATIVE_TAKE_LIMIT+'件'+(anchor||$('nativeFavoriteOnly').checked?'｜表示 '+displayed.length+'件':'')+(!displayed.length?'。該当する記録はありません。絞り込みを解除できます。':''):'試用録音の履歴はまだありません。';
  renderSequence();controls();
 }
 async function reload(){
  const entries=await archive().list();if(closing())return;
  rows=entries;pruneObserved(rows);if(selected&&!rows.some(row=>row.id===selected))selected=null;
  const result=getResult();
  if(result?.archiveId){const row=rows.find(r=>r.id===result.archiveId);
   if(!row)result.archiveId=null;
   else{$('nativeCurrentGood').value=row.reflection?.good??'';$('nativeCurrentNext').value=row.reflection?.next??''}
  }
  render();
 }
 async function act(id,action){
  if(blocked()||closing()||!rows.some(row=>row.id===id))return;
  if(action==='filter'){filterId=id;$('nativeStrictFilter').checked=false;render();$('nativeSectionFilter').scrollIntoView({block:'start'});return}
  if(action==='favorite'){
   const row=rows.find(r=>r.id===id);
   await runArchive(status,async()=>{await archive().setFavorite(id,!row.favorite);if(!closing()){try{await reload()}catch{status.textContent='ベスト候補を変更しました。一覧を開き直してください。'}}});return;
  }
  if(action==='reflection'){
   if(editing?.id===id){$('nativeReflectionEditor').scrollIntoView({block:'start'});return}
   if(editing&&reflectionDirty()&&!window.confirm('保存していない振り返りの変更を破棄しますか？'))return;
   const row=rows.find(r=>r.id===id);editing={id,expected:row.reflection??null};
   $('nativeReflectionTarget').textContent=row.label+'｜'+summary(row);
   $('nativeEditGood').value=row.reflection?.good??'';$('nativeEditNext').value=row.reflection?.next??'';
   $('nativeReflectionStatus').textContent='';$('nativeReflectionEditor').hidden=false;controls();
   $('nativeReflectionEditor').scrollIntoView({block:'start'});$('nativeEditGood').focus({preventScroll:true});return;
  }
  if(action==='delete'){
   if(editing?.id===id&&reflectionDirty()&&!window.confirm('編集中の振り返りも失われます。続けますか？'))return;
   if(!window.confirm('この試用録音を履歴から削除しますか？'))return;
   await runArchive(status,async()=>{
    await archive().remove(id);if(closing())return;
    if(getResult()?.archiveId===id)getResult().archiveId=null;
    if(selected===id)selected=null;pruneObserved(rows.filter(r=>r.id!==id));if(editing?.id===id)closeEditor();
    try{await reload()}catch{status.textContent='削除しました。一覧を開き直してください。'}
   });return;
  }
  if(action==='backup'||action==='webm'){
   await runArchive(status,async()=>{
    const saved=await archive().read(id);if(closing())return;
    if(action==='backup'){
     const bytes=await encodeNativeTakeBackup(saved.metadata,saved.channels,saved.blob);if(closing())return;
     download(bytes,'application/octet-stream','vocal-analyzer-native-take.vatake');
     status.textContent='端末間バックアップのダウンロードを開始しました。元のMP3は含みません。';
    }else{
     download(saved.blob,saved.blob.type||'audio/webm','vocal-analyzer-native-saved.webm');
     status.textContent='WebMダウンロードを開始しました。';
    }
   });return;
  }
  if(action==='resume'){
   let found=null;
   await runArchive(status,async()=>{found=(await archive().list()).find(r=>r.id===id)??null});
   if(closing())return;
   if(!found){status.textContent='記録が見つかりません。一覧を開き直してください。';return}
   if(!blocked())status.textContent=resume(found);
   return;
  }
  if(action!=='listen'&&action!=='observe')return;
  let buffer=null,meta=null;selected=id;
  await runArchive(status,async()=>{
   const saved=await archive().read(id);if(closing()||selected!==id)return;
   const ctx=ensureContext();meta=saved.metadata;buffer=ctx.createBuffer(meta.channelCount,meta.frames,meta.sampleRate);
   saved.channels.forEach((pcm,c)=>buffer.copyToChannel(pcm,c));
  });
  if(buffer&&!closing()&&selected===id){
   if(action==='observe')observe(meta,buffer);
   else await play(buffer,'保存した試用録音',status,'native-archive',()=>selected===id);
  }
 }
 function reflectionDirty(){
  return !!editing&&($('nativeEditGood').value!==(editing.expected?.good??'')||$('nativeEditNext').value!==(editing.expected?.next??''));
 }
 function closeEditor(){editing=null;$('nativeReflectionEditor').hidden=true;$('nativeReflectionStatus').textContent='';controls()}
 $('nativeCancelReflection').onclick=()=>{
  if(blocked()||!editing)return;if(reflectionDirty()&&!window.confirm('保存していない振り返りを破棄しますか？'))return;closeEditor();
 };
 $('nativeSaveReflection').onclick=async()=>{
  if(blocked()||!editing)return;
  const chosen=editing,message=$('nativeReflectionStatus');let value;
  try{value=makeReflection($('nativeEditGood').value,$('nativeEditNext').value,Date.now())}
  catch(e){message.textContent=e.message;return}
  if(sameReflection(value,chosen.expected)||(!reflectionDirty())){closeEditor();return}
  await runArchive(message,async()=>{
   const row=await archive().setReflection(chosen.id,chosen.expected,value);if(closing())return;
   if(getResult()?.archiveId===row.id){$('nativeCurrentGood').value=row.reflection?.good??'';$('nativeCurrentNext').value=row.reflection?.next??''}
   closeEditor();try{await reload();status.textContent='振り返りを保存しました。'}catch{status.textContent='保存しました。一覧を開き直してください。'}
  });
 };
 $('archiveNativeGuide').onclick=async()=>{
  const result=getResult();if(!result||result.archiveId||blocked())return;
  let meta;try{meta=makeNativeTakeMetadata(result,$('nativeHistoryLabel').value.trim(),makeReflection($('nativeCurrentGood').value,$('nativeCurrentNext').value,Date.now()))}
  catch(e){saveStatus.textContent='名前や録音の形式を確認してください。元の録音は残っています。';return}
  await runArchive(saveStatus,async()=>{
   const channels=Array.from({length:result.buffer.numberOfChannels},(_,c)=>result.buffer.getChannelData(c));
   await archive().save(meta,{channels,blob:result.blob});if(closing())return;
   if(getResult()===result)result.archiveId=meta.id;saveStatus.textContent='このブラウザの履歴に保存しました。';
   try{await reload()}catch{status.textContent='保存しました。一覧を開き直してください。'}
  });
 };
 $('openNativeHistory').onclick=()=>{if(!blocked())return runArchive(status,reload)};
 $('nativeFavoriteOnly').onchange=$('nativeStrictFilter').onchange=()=>{if(!blocked())render()};
 $('clearNativeFilter').onclick=()=>{if(blocked())return;filterId=null;$('nativeStrictFilter').checked=false;render()};

 $('showNativeSaved').onclick=async()=>{
  const id=getResult()?.archiveId;if(!id||blocked())return;
  $('nativeHistoryPanel').open=true;filterId=null;$('nativeFavoriteOnly').checked=$('nativeStrictFilter').checked=false;
  await runArchive(status,reload);
  const row=Array.from($('nativeHistoryRows').children).find(el=>el.dataset.nativeHistoryId===id);
  if(row){row.scrollIntoView({block:'start'});row.querySelector('button')?.focus({preventScroll:true})}
 };
 $('nativeBackupFile').onchange=()=>{
  $('nativeBackupStatus').textContent=$('nativeBackupFile').files?.length?'復元ボタンを押すと、このブラウザに1件追加します。':'';
  controls();
 };
 $('restoreNativeBackup').onclick=async()=>{
  if(blocked())return;
  const file=$('nativeBackupFile').files?.[0],message=$('nativeBackupStatus');if(!file)return;
  if(file.size<16||file.size>TAKE_BACKUP_MAX_BYTES){message.textContent='バックアップの大きさを確認できません。';return}
  await runArchive(message,async()=>{
   const value=readNativeTakeBackup(await file.arrayBuffer());if(closing())return;
   if((await archive().list()).some(r=>r.id===value.metadata.id)){message.textContent='この試用録音はすでに保存されています。上書きしません。';return}
   await archive().save(value.metadata,{channels:value.channels,blob:value.blob});if(closing())return;
   $('nativeBackupFile').value='';message.textContent='試用録音を復元しました。元のMP3は別に選んでください。';
   try{await reload()}catch{status.textContent='復元しました。一覧を開き直してください。'}
  });
 };
 $('stopNativeHistory').onclick=()=>{if(playing())stop()};
 return Object.freeze({controls});
}
