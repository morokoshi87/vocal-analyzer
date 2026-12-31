// Recording-clock-only observation shared by current and saved native MP3
// takes. The caller owns capture, worker, playback and archive exclusion.
import {renderRecordedPitch,showRecordedClip} from './recorded-pitch-view.mjs?v=20270101-0300-a';
import {recordedClip,clipAround} from './recorded-clip.mjs?v=20270101-0300-a';

export function createNativePitchObservation({elements,getOwner,blocked,working,playing,analyze,cancel,listen,stop,countsText,ownerChanged}){
 const {chart,counts,clipPanel,status,clipStatus,start,end,run,cancelButton,listenButton,stopButton}=elements;
 let owner=null;
 function clip(){return recordedClip(start.value,end.value,getOwner()?.buffer.duration*1000)}
 function redraw(){
  let range=null;try{range=clip()}catch{}
  showRecordedClip(chart,range,getOwner()?.analysis?.durationMs);
 }
 function display(chosen,result){
  renderRecordedPitch(chart,result,null);
  chart.removeAttribute('hidden');counts.hidden=clipPanel.hidden=false;counts.textContent=countsText(result)+(chosen.buffer.numberOfChannels>1?' 録音の片側のチャンネルを調べました。':'');
  status.textContent=result.counts.detected?'録音自体の音程を調べました。':'今回は音程を十分に測れませんでした。';
  redraw();
 }
 function controls(){
  const chosen=getOwner(),disabled=blocked();
  if(owner!==chosen){
   owner=chosen;ownerChanged?.();
   renderRecordedPitch(chart,null,null);chart.setAttribute('hidden','');counts.hidden=clipPanel.hidden=true;
   counts.textContent=status.textContent=clipStatus.textContent='';
   const max=chosen?Math.floor(chosen.buffer.duration*1000):0;
   start.value='0';end.value=String(max/1000);start.max=end.max=String(max/1000);
   if(chosen?.analysis)display(chosen,chosen.analysis);
  }
  run.disabled=disabled||!chosen||!!chosen.analysis;
  cancelButton.disabled=!working();
  start.disabled=end.disabled=listenButton.disabled=disabled||!chosen?.analysis;
  stopButton.disabled=!playing();
 }
 run.onclick=()=>{
  const chosen=getOwner();if(!chosen||chosen.analysis||blocked())return;
  analyze(chosen,status,result=>{
   if(getOwner()!==chosen)return;
   chosen.analysis=result;
   try{display(chosen,result)}catch(e){chosen.analysis=null;renderRecordedPitch(chart,null,null);chart.setAttribute('hidden','');counts.hidden=clipPanel.hidden=true;throw e}
  });
 };
 cancelButton.onclick=()=>{if(working())cancel()};
 for(const el of [start,end])el.oninput=()=>{redraw();clipStatus.textContent=''};
 chart.onclick=e=>{
  const chosen=getOwner(),matrix=chart.getScreenCTM();if(!chosen?.analysis||start.disabled||!matrix)return;
  try{const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
   if(p.x<32||p.x>290||p.y<10||p.y>145)return;
   const r=clipAround((p.x-32)/258,chosen.buffer.duration*1000);
   start.value=String(r.clipStartMs/1000);end.value=String(r.clipEndMs/1000);
   redraw();clipStatus.textContent='聞く範囲を選びました。再生ボタンで聞けます。';
  }catch{}
 };
 listenButton.onclick=()=>{
  const chosen=getOwner();if(!chosen?.analysis||listenButton.disabled||blocked())return;
  try{return listen(chosen,clipStatus,clip())}catch(e){clipStatus.textContent=e.message}
 };
 stopButton.onclick=()=>{if(playing())stop()};
 return Object.freeze({controls});
}
