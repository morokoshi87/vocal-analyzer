import {serializeReference,readReferenceBackup,referenceBackupMatches,REFERENCE_LIMIT} from './reference-backup.mjs?v=20270101-0000-a';
import {readPhraseReference,clipPhraseReference,PHRASE_REFERENCE_LIMITS} from './phrase-reference.mjs?v=20270101-0000-a';
import {readMidiReference,clipMidiLane,MIDI_REFERENCE_LIMITS} from './midi-reference.mjs?v=20270101-0000-a';
import {createManualTimeline,MANUAL_PARTS,noteName} from './manual-timeline.mjs?v=20270101-0000-a';
const $=id=>document.getElementById(id);
const svgNs='http://www.w3.org/2000/svg',svg=(name,attrs={})=>{
 const el=document.createElementNS(svgNs,name);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;
};
const sec=ms=>(ms/1000).toString();
const setText=(el,text)=>{if(el.textContent!==text)el.textContent=text};
export function createManualView({onChanged=()=>{},backupContext=()=>null}={}){
 let model=null,cursor=null,trace=[],comparisonTrace=[],scope=null,plot=null,midiData=null,midiToken=0,phraseToken=0,backupToken=0;
 const options=$('notePitch');
 for(let n=0;n<=127;n++){const o=document.createElement('option');o.value=String(n);o.textContent=noteName(n);options.append(o)}
 options.value='69';
 function draw(){
  const chart=$('pitchChart');chart.replaceChildren();if(!model)return;
  const t=model.timeline,left=32,right=290,top=10,bottom=145;
  const start=scope?.clipStartMs??0,end=scope?.clipEndMs??t.durationMs;
  const x=ms=>left+(right-left)*(ms-start)/(end-start);
  const visible=e=>e.kind==='note'&&e.endMs>start&&e.startMs<end;
  const displayParts=$('onlySelectedPart').checked?t.parts.filter(p=>p.id===model.selected):t.parts;
  $('partLegend').textContent=$('onlySelectedPart').checked?'選んだパート（'+MANUAL_PARTS.find(p=>p.id===model.selected).label+'）の見本だけ表示。ほかの見本・録音は変わりません。':'青：主旋律／桃：上ハモ／緑：下ハモ。選んだパートは太い線です。重なる音は一覧で確認できます。';
  const values=[...displayParts.flatMap(p=>p.events.filter(visible).map(e=>e.midi)),...trace.map(p=>p.midi),...comparisonTrace.map(p=>p.midi)];

  let lo=values.length?Math.max(0,Math.floor(Math.min(...values))-2):57,hi=values.length?Math.min(127,Math.ceil(Math.max(...values))+2):81;
  if(hi-lo<4){lo=Math.max(0,hi-4);hi=Math.min(127,lo+4)}
  const y=m=>bottom-(m-lo)*(bottom-top)/(hi-lo);
  const stride=Math.max(1,Math.ceil((hi-lo)/10));
  for(let n=lo;n<=hi;n+=stride){
   chart.append(svg('line',{x1:left,x2:right,y1:y(n),y2:y(n),stroke:'#374151'}));
   const label=svg('text',{x:2,y:y(n)+3,fill:'#cbd5e1','font-size':9});label.textContent=noteName(n);chart.append(label);
  }
  const parts=[...displayParts].sort((a,b)=>Number(a.id===model.selected)-Number(b.id===model.selected));
  for(const p of parts)for(const e of p.events.filter(visible)){
   const selected=p.id===model.selected,color=MANUAL_PARTS.find(d=>d.id===p.id).color;
   // Exact common y/time coordinates, selected appears thick and solid.
   // Other parts remain dashed; exact unisons are inspectable in the list.
   const line=svg('line',{x1:x(Math.max(start,e.startMs)),x2:x(Math.min(end,e.endMs)),y1:y(e.midi),y2:y(e.midi),stroke:color,'stroke-width':selected?6:3,'stroke-dasharray':selected?'none':'4 2','data-part':p.id,'data-midi':e.midi,'data-selected':selected});
   const title=svg('title');title.textContent=p.label+' '+noteName(e.midi)+' '+sec(e.startMs)+'〜'+sec(e.endMs)+'秒';line.append(title);chart.append(line);
  }
  for(let i=0;i<=4;i++){const ms=start+(end-start)*i/4,l=svg('text',{x:x(ms),y:161,fill:'#cbd5e1','font-size':9,'text-anchor':i===0?'start':i===4?'end':'middle'});l.textContent=(ms/1000).toFixed(1)+'秒';chart.append(l)}
  const previousGroup=svg('g',{'data-previous-trace':'true'}),group=svg('g',{'data-live-trace':'true'});chart.append(previousGroup,group);
  plot={start,end,lo,hi,x,y,group,previousGroup};
  for(const p of comparisonTrace)drawPoint(p,true);for(const p of trace)drawPoint(p);
  cursor=svg('line',{x1:left,x2:left,y1:top,y2:bottom,stroke:'#fff','stroke-width':1,visibility:'hidden','data-cursor':'true'});chart.append(cursor);
 }
 function drawPoint(p,previous=false){
  if(!plot||p.ms<plot.start||p.ms>plot.end||p.midi<plot.lo||p.midi>plot.hi)return;
  const shape=previous?{r:2,fill:'none',stroke:'#f0abfc','stroke-width':1.2,'data-previous-hz':p.hz}:{r:1.7,fill:'#fde047','data-input-hz':p.hz};
  (previous?plot.previousGroup:plot.group).append(svg('circle',{cx:plot.x(p.ms),cy:plot.y(p.midi),...shape}));
 }
 function setTrace(range=null,points=[]){
  scope=range;trace=points.slice();comparisonTrace=[];draw();position(lastMs);
 }
 function setComparison(points=[]){comparisonTrace=points.slice();draw();position(lastMs)}
 function appendPitch({ms,hz}){
  if(!model||!scope||!Number.isFinite(ms)||!Number.isFinite(hz)||hz<=0||ms<scope.clipStartMs||ms>=scope.clipEndMs)return;
  const midi=69+12*Math.log2(hz/440);
  if(midi<0||midi>127||trace.length>=300)return;
  const p={ms,hz,midi};trace.push(p);
  if(!plot||midi<plot.lo||midi>plot.hi){draw();position(lastMs)}else drawPoint(p);
 }
 function rows(){
  const list=$('manualRows');list.replaceChildren();
  const add=(text,fn)=>{const li=document.createElement('li'),b=document.createElement('button');li.append(document.createTextNode(text+' '));b.textContent='削除';b.className='secondary';b.onclick=()=>{fn();refresh()};li.append(b);list.append(li)};
  for(const p of model.timeline.parts)for(const e of p.events)add(p.label+'：'+sec(e.startMs)+'〜'+sec(e.endMs)+'秒 '+(e.kind==='note'?noteName(e.midi):e.kind==='rest'?'休符':'不明'),()=>model.removeEvent(p.id,e.startMs,e.endMs));
  for(const p of model.timeline.phrases)add('フレーズ：'+sec(p.startMs)+'〜'+sec(p.endMs)+'秒 '+p.label,()=>model.removePhrase(p.id));
  if(!model.hasEntries){const li=document.createElement('li');li.textContent='まだ登録されていません。';list.append(li)}
 }
 let lastMs=null;
 function phraseNeighbors(ms,phrase){
  const rows=model.timeline.phrases;
  const i=phrase?rows.findIndex(p=>p.id===phrase.id):-1;
  const before=Number.isFinite(ms)?(i>=0?rows[i-1]:[...rows].reverse().find(p=>p.endMs<=ms)):null;
  const after=Number.isFinite(ms)?(i>=0?rows[i+1]:rows.find(p=>p.startMs>ms)):null;
  $('previousPhrase').hidden=!before;$('nextPhrase').hidden=!after;
  if(before)setText($('previousPhrase'),'前：'+before.label);
  if(after)setText($('nextPhrase'),'次：'+after.label);
 }
 function position(ms){
  lastMs=ms;if(!model||!cursor)return;
  if(!Number.isFinite(ms)){phraseNeighbors(null,null);$('currentPhrase').textContent='再生すると登録したフレーズを表示します。';$('currentTarget').textContent='';cursor.setAttribute('visibility','hidden');return}
  const start=scope?.clipStartMs??0,end=scope?.clipEndMs??model.timeline.durationMs;
  const x=32+258*Math.min(1,Math.max(0,(ms-start)/(end-start)));
  cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);cursor.setAttribute('visibility',ms>=start&&ms<=end?'visible':'hidden');
  const {phrase,target}=model.at(ms);phraseNeighbors(ms,phrase);
  setText($('currentPhrase'),phrase?'フレーズ：'+phrase.label:'登録したフレーズなし');
  setText($('currentTarget'),MANUAL_PARTS.find(p=>p.id===model.selected).label+'：'+(target.status==='note'?noteName(target.event.midi):target.status==='rest'?'休符':'見本なし・不明'));
 }
 function refresh(){trace=[];comparisonTrace=[];scope=null;draw();rows();position(lastMs);$('saveReferenceBackup').disabled=!model.hasEntries;onChanged()}
 function reset(durationMs,populate=null,midiOffsetMs=0){
  trace=[];comparisonTrace=[];scope=null;plot=null;model=durationMs?createManualTimeline(durationMs):null;$('referenceSection').hidden=!model;lastMs=null;
  backupToken++;$('referenceBackupFile').value='';$('referenceBackupStatus').textContent='';$('backupReferenceEditor').open=false;
  phraseToken++;$('phraseFile').value='';$('phraseOffset').value=sec(midiOffsetMs);$('phraseFileStatus').textContent='';$('phraseFileEditor').open=false;
  midiToken++;midiData=null;$('midiFile').value='';$('midiLane').replaceChildren();$('midiLane').disabled=$('applyMidi').disabled=true;$('midiStatus').textContent='';$('midiOffset').value=sec(midiOffsetMs);$('midiPart').value='lead';
  $('targetPart').value=$('editPart').value='lead';$('onlySelectedPart').checked=false;$('manualStatus').textContent='';
  $('referenceEditor').open=false;$('eventKind').value='note';$('pitchLabel').hidden=false;options.value='69';
  for(const id of ['noteStart','noteEnd','phraseStart','phraseEnd','phraseText'])$(id).value='';
  if(model){if(populate)populate(model);for(const id of ['noteStart','noteEnd','phraseStart','phraseEnd'])$(id).max=sec(durationMs);refresh()}
  else{$('manualRows').replaceChildren();$('pitchChart').replaceChildren();cursor=null}
 }
 function edit(fn){
  if(!model)return;
  try{fn();refresh();$('manualStatus').textContent='登録しました。'}catch(e){$('manualStatus').textContent=e.message}
 }
 function restorePrepared(data){
  if(!model)throw TypeError('先に練習区間を用意してください。');
  model.restoreReference(data.timeline,data.selectedPart);
  midiToken++;phraseToken++;backupToken++;midiData=null;
  $('midiLane').replaceChildren();$('midiLane').disabled=$('applyMidi').disabled=true;
  $('targetPart').value=data.selectedPart;refresh();
 }
 function clearMidi(){midiToken++;midiData=null;$('midiLane').replaceChildren();$('midiLane').disabled=$('applyMidi').disabled=true}
 $('midiFile').onchange=()=>{clearMidi();$('midiStatus').textContent='選んだファイルを確認できます。'};
 $('readMidi').onclick=async()=>{
  if(!model)return;
  clearMidi();
  const token=midiToken,file=$('midiFile').files[0];
  if(!file||file.size<1||file.size>MIDI_REFERENCE_LIMITS.fileBytes){$('midiStatus').textContent='1MiB以内のMIDIを選んでください。';return}
  $('midiStatus').textContent='MIDIを確認しています。';
  try{
   const bytes=await file.arrayBuffer();if(token!==midiToken)return;
   if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==file.size)throw TypeError('ファイルの読み込みに失敗しました。');
   const data=readMidiReference(bytes);if(token!==midiToken)return;
   midiData=data;const list=$('midiLane'),placeholder=document.createElement('option');
   placeholder.value='';placeholder.textContent='トラックを選ぶ';list.append(placeholder);
   for(const l of data.lanes){
    const o=document.createElement('option');o.value=l.id;o.textContent='トラック'+(l.track+1)+'・CH'+(l.channel+1)+'（'+(l.status==='monophonic'?l.notes.length+'音':l.status==='polyphonic'?'複数音・対象外':'不明/打楽器・対象外')+'）';
    o.disabled=l.status!=='monophonic';list.append(o)
   }
   list.disabled=false;$('midiStatus').textContent=data.lanes.some(l=>l.status==='monophonic')?'取り込むトラックを選んでください。':'単音のトラックが見つかりませんでした。';
  }catch(e){if(token===midiToken)$('midiStatus').textContent=e instanceof TypeError?e.message:'MIDIを読み込めませんでした。'}
 };
 $('midiLane').onchange=()=>{$('applyMidi').disabled=!midiData||!$('midiLane').value};
 $('applyMidi').onclick=()=>{
  if(!model||!midiData)return;
  try{
   const raw=$('midiOffset').value.trim();
   if(!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(raw))throw TypeError('開始秒は小数第3位まで入力してください。');
   const events=clipMidiLane(midiData,$('midiLane').value,Math.round(Number(raw)*1000),model.timeline.durationMs),part=$('midiPart').value;
   if(model.timeline.parts.find(p=>p.id===part)?.events.length&&!window.confirm('このパートの登録済みの音符を置き換えますか？'))return;
   model.replacePartEvents(part,events);refresh();$('midiStatus').textContent=events.length+'音を登録しました。曲の位置・音の高さを確認してください。';
  }catch(e){$('midiStatus').textContent=e.message}
 };
 $('phraseFile').onchange=()=>{phraseToken++;$('phraseFileStatus').textContent='選んだファイルを取り込めます。'};
 $('importPhrases').onclick=async()=>{
  if(!model)return;
  const token=++phraseToken,file=$('phraseFile').files[0],chosenModel=model,raw=$('phraseOffset').value.trim();
  const kind=file?.name.split('.').pop().toLowerCase();
  if(!file||file.size<1||file.size>PHRASE_REFERENCE_LIMITS.fileBytes||!['lrc','srt'].includes(kind)){$('phraseFileStatus').textContent='128KiB以内のLRCまたはSRTを選んでください。';return}
  if(!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(raw)){$('phraseFileStatus').textContent='開始秒は小数第3位まで入力してください。';return}
  const current=model.timeline;
  $('phraseFileStatus').textContent='時刻を確認しています。';
  try{
   const bytes=await file.arrayBuffer();if(token!==phraseToken||chosenModel!==model)return;
   if($('referenceEditor').inert||current!==model.timeline){$('phraseFileStatus').textContent='練習中のため、取り込みを保留しました。';return}
   if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==file.size)throw TypeError('ファイルの読み込みに失敗しました。');
   const data=readPhraseReference(bytes,kind),{phrases,indefinite}=clipPhraseReference(data,Math.round(Number(raw)*1000),current.durationMs);
   if(current.phrases.length&&!window.confirm('登録済みのフレーズを置き換えますか？')){$('phraseFileStatus').textContent='置き換えを中止しました。';return}
   model.replacePhrases(phrases);refresh();
   $('phraseFileStatus').textContent=phrases.length+'フレーズを登録しました。'+(kind==='lrc'?' LRCは表示用時刻です。歌唱終了は判定しません。':'')+(indefinite?' 最後の行は終了時刻がないため選んだ範囲の末尾まで表示します。':'');
  }catch(e){if(token===phraseToken)$('phraseFileStatus').textContent=e instanceof TypeError?e.message:'フレーズを読み込めませんでした。'}
 };
 $('saveReferenceBackup').onclick=()=>{
  if(!model||!model.hasEntries||$('referenceEditor').inert)return;
  try{
   const text=serializeReference({...backupContext(),timeline:model.timeline,selectedPart:model.selected});
   const blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download='vocal-analyzer-reference.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   $('referenceBackupStatus').textContent='見本ファイルを保存する操作を開始しました。端末のダウンロードを確認してください。音源・録音は含みません。';
  }catch(e){$('referenceBackupStatus').textContent=e instanceof TypeError?e.message:'見本ファイルを保存できませんでした。'}
 };
 $('referenceBackupFile').onchange=()=>{backupToken++;$('referenceBackupStatus').textContent='選んだファイルを読み込めます。'};
 $('restoreReferenceBackup').onclick=async()=>{
  if(!model||$('referenceEditor').inert)return;
  const chosen=model,context=backupContext(),timeline=model.timeline,token=++backupToken,file=$('referenceBackupFile').files[0];
  if(!file||file.size<1||file.size>REFERENCE_LIMIT){$('referenceBackupStatus').textContent='128KiB以内の見本JSONファイルを選んでください。';return}
  try{
   $('referenceBackupStatus').textContent='見本ファイルを確認しています。';
   const bytes=await file.arrayBuffer();
   if(token!==backupToken||model!==chosen)return;
   if($('referenceEditor').inert||model.timeline!==timeline){$('referenceBackupStatus').textContent='練習中または見本を変更したため、読み込みを保留しました。';return}
   if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==file.size)throw TypeError('ファイルの読み込みに失敗しました。');
   const data=readReferenceBackup(bytes);
   if(!referenceBackupMatches(data,context))throw TypeError('練習の種類や時間が一致しません。元の練習範囲を用意してください（'+(data.kind==='external'?'別プレイヤー・'+sec(data.offsetMs)+'秒から':data.kind==='local-window'?'元の曲の'+sec(data.offsetMs)+'秒から':data.kind==='demo'?'サンプル':'自分の音源')+' '+(data.kind==='local-window'?Math.ceil(data.durationMs/1000):sec(data.durationMs))+'秒）。');
   if(!window.confirm('この見本が現在の曲・練習範囲に対応することを確認してください。登録済みの見本は置き換わります。録音は残ります。')){$('referenceBackupStatus').textContent='読み込みを中止しました。';return}
   restorePrepared(data);
   $('referenceBackupStatus').textContent='見本を読み込みました。現在の曲・時刻との一致は自分で確認してください。';
  }catch(e){if(token===backupToken)$('referenceBackupStatus').textContent=e instanceof TypeError?e.message:'見本を読み込めませんでした。'}
 };
 $('onlySelectedPart').onchange=()=>{if(model){draw();position(lastMs)}};
 $('targetPart').onchange=()=>{if(model){model.select($('targetPart').value);setTrace();onChanged();}};
 $('eventKind').onchange=()=>{$('pitchLabel').hidden=$('eventKind').value!=='note'};
 $('addNote').onclick=()=>edit(()=>model.addEvent({partId:$('editPart').value,start:$('noteStart').value,end:$('noteEnd').value,kind:$('eventKind').value,midi:options.value}));
 $('addPhrase').onclick=()=>edit(()=>model.addPhrase({start:$('phraseStart').value,end:$('phraseEnd').value,label:$('phraseText').value}));
 function appendCandidates(part,events,expected){
  if(!model||model.timeline!==expected||$('referenceEditor').inert)throw TypeError('見本が変わりました。候補を調べ直してください。');
  model.appendPartNotes(part,events);refresh();
 }
 return Object.freeze({reset,restorePrepared,appendCandidates,position,setTrace,setComparison,appendPitch,get trace(){return trace.slice()},get scope(){return scope},get timeline(){return model?.timeline},get selected(){return model?.selected},get hasEntries(){return !!model?.hasEntries}});
}
