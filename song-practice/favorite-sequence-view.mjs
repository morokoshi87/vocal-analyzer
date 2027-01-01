// Shared optional listening-list UI. Stores selected IDs only in memory.
// The owning history supplies validated metadata, and the page owns playback.
export function createFavoriteSequenceView({ids,dataKey,blocked,plan,describe,startMs,read,play,stop,playing}){
 const $=key=>document.getElementById(ids[key]),status=$('status');
 let rows=[],selected=new Set(),sequence=null;
 function controls(){
  const disabled=blocked();
  for(const check of $('rows').querySelectorAll('input'))check.disabled=disabled;
  $('play').disabled=disabled||!sequence;
  $('stop').disabled=!playing(status);
 }
 function updatePlan(){
  sequence=null;
  try{sequence=plan(rows.filter(row=>selected.has(row.id)));
   $('selection').textContent='曲の参考位置順：'+sequence.map(row=>row.label+'（'+(startMs(row)/1000).toFixed(2)+'秒から）').join(' → ');
  }catch(e){$('selection').textContent=e.message}
 }
 function render(entries){
  rows=entries.filter(row=>row.favorite===true);
  selected=new Set([...selected].filter(id=>rows.some(row=>row.id===id)));
  $('panel').hidden=rows.length<2;
  const fragment=document.createDocumentFragment();
  for(const row of rows){
   const label=document.createElement('label'),check=document.createElement('input');
   check.type='checkbox';check.dataset[dataKey]=row.id;check.checked=selected.has(row.id);
   check.onchange=()=>{if(blocked())return;if(check.checked)selected.add(row.id);else selected.delete(row.id);
    status.textContent='';updatePlan();controls()};
   label.append(check,document.createTextNode(' '+row.label+'｜'+describe(row)));fragment.append(label);
  }
  $('rows').replaceChildren(fragment);updatePlan();controls();
 }
 $('play').onclick=()=>{
  if(blocked()||!sequence)return;
  const chosen=sequence;
  if(!window.confirm('選んだ録音が同じ曲・パートの別の範囲であることを確認してください。録音全体を曲の参考位置順に聞きます。曲との同期や一度に歌った記録ではありません。')){status.textContent='聴取を中止しました。';return}
  return play(chosen,async row=>{
   const saved=await read(row.id);
   if(JSON.stringify(saved.metadata)!==JSON.stringify(row))throw Error('記録が変更されました。履歴を開き直してください。');
   return saved;
  },status);
 };
 $('stop').onclick=()=>{if(playing(status))stop()};
 return Object.freeze({controls,render});
}
