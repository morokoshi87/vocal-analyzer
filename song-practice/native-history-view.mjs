// Separate native MP3 guide history UI. The shared page owns microphone/
// playback exclusion. This view never starts a microphone or loads a source.
import {createNativeTakeStore} from './take-store.mjs?v=20270101-0000-a';
import {makeNativeTakeMetadata,nativeSourceLabel,NATIVE_TAKE_LIMIT} from './native-take-metadata.mjs?v=20270101-0000-a';

export function createNativeHistoryView({getResult,blocked,runArchive,ensureContext,play,stop,playing,closing}){
 const $=id=>document.getElementById(id),status=$('nativeGuideHistoryStatus'),saveStatus=$('nativeGuideSaveStatus');
 let store=null,rows=[],selected=null,renderedResult=null;
 const archive=()=>store??=createNativeTakeStore();
 function controls(){
  const result=getResult(),disabled=blocked();
  if(renderedResult!==result){
   renderedResult=result;$('nativeHistoryLabel').value=result?nativeSourceLabel(result.name,80):'';saveStatus.textContent='';
  }
  $('nativeHistoryLabel').disabled=disabled||!result||!!result.archiveId;
  $('archiveNativeGuide').disabled=disabled||!result||!!result.archiveId;
  $('showNativeSaved').hidden=!result?.archiveId;$('showNativeSaved').disabled=disabled||!result?.archiveId;
  $('openNativeHistory').disabled=disabled;$('stopNativeHistory').disabled=!playing();
  for(const button of $('nativeHistoryRows').querySelectorAll('button'))button.disabled=disabled;
 }
 function summary(row){
  return row.sourceName+'｜曲の'+(row.requestedStartMs/1000).toFixed(2)+'〜'+(row.requestedEndMs/1000).toFixed(2)+'秒（参考位置）｜録音 '+(row.frames/row.sampleRate).toFixed(2)+'秒';
 }
 function render(){
  const fragment=document.createDocumentFragment();
  for(const row of rows){
   const li=document.createElement('li');li.dataset.nativeHistoryId=row.id;
   const title=document.createElement('strong');title.textContent=row.label;
   const info=document.createElement('p');info.textContent=summary(row);
   const date=document.createElement('p');date.className='muted';date.textContent=new Date(row.recordedAt).toLocaleString('ja-JP');
   const goal=document.createElement('p');goal.textContent=row.goal?'録音時の表現目標：'+row.goal.text:'録音時の表現目標なし';
   li.append(title,info,date,goal);
   for(const [action,text] of [['listen','録音を聞く'],['delete','記録を削除']]){
    const button=document.createElement('button');button.type='button';button.className='secondary';button.dataset.nativeHistoryAction=action;button.textContent=text;
    button.onclick=()=>act(row.id,action);li.append(button);
   }fragment.append(li);
  }
  $('nativeHistoryRows').replaceChildren(fragment);status.textContent=rows.length?'保存した試用録音：'+rows.length+' / '+NATIVE_TAKE_LIMIT+'件':'試用録音の履歴はまだありません。';
  controls();
 }
 async function reload(){
  const entries=await archive().list();if(closing())return;
  rows=entries;if(selected&&!rows.some(row=>row.id===selected))selected=null;
  const result=getResult();if(result?.archiveId&&!rows.some(row=>row.id===result.archiveId))result.archiveId=null;
  render();
 }
 async function act(id,action){
  if(blocked()||closing()||!rows.some(row=>row.id===id))return;
  if(action==='delete'){
   if(!window.confirm('この試用録音を履歴から削除しますか？'))return;
   await runArchive(status,async()=>{
    await archive().remove(id);if(closing())return;
    if(getResult()?.archiveId===id)getResult().archiveId=null;
    if(selected===id)selected=null;
    try{await reload()}catch{status.textContent='削除しました。一覧を開き直してください。'}
   });return;
  }
  if(action!=='listen')return;
  let buffer=null;selected=id;
  await runArchive(status,async()=>{
   const saved=await archive().read(id);if(closing()||selected!==id)return;
   const ctx=ensureContext();buffer=ctx.createBuffer(saved.metadata.channelCount,saved.metadata.frames,saved.metadata.sampleRate);
   saved.channels.forEach((pcm,c)=>buffer.copyToChannel(pcm,c));
  });
  if(buffer&&!closing()&&selected===id)await play(buffer,'保存した試用録音',status,'native-archive',()=>selected===id);
 }
 $('archiveNativeGuide').onclick=async()=>{
  const result=getResult();if(!result||result.archiveId||blocked())return;
  let meta;try{meta=makeNativeTakeMetadata(result,$('nativeHistoryLabel').value.trim())}
  catch(e){saveStatus.textContent='名前や録音の形式を確認してください。元の録音は残っています。';return}
  await runArchive(saveStatus,async()=>{
   const channels=Array.from({length:result.buffer.numberOfChannels},(_,c)=>result.buffer.getChannelData(c));
   await archive().save(meta,{channels,blob:result.blob});if(closing())return;
   if(getResult()===result)result.archiveId=meta.id;saveStatus.textContent='このブラウザの履歴に保存しました。';
   try{await reload()}catch{status.textContent='保存しました。一覧を開き直してください。'}
  });
 };
 $('openNativeHistory').onclick=()=>{if(!blocked())return runArchive(status,reload)};
 $('showNativeSaved').onclick=async()=>{
  const id=getResult()?.archiveId;if(!id||blocked())return;
  $('nativeHistoryPanel').open=true;
  await runArchive(status,reload);
  const row=Array.from($('nativeHistoryRows').children).find(el=>el.dataset.nativeHistoryId===id);
  if(row){row.scrollIntoView({block:'start'});row.querySelector('button')?.focus({preventScroll:true})}
 };
 $('stopNativeHistory').onclick=()=>{if(playing())stop()};
 return Object.freeze({controls});
}
