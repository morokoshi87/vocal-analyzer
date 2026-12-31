import {createLocalSongAssets} from './local-assets.mjs';
import {createSongTransport} from './transport.mjs';
import {acquireAudioLease} from './audio-lease.mjs';
import {makeBasicDemoRequest,populateBasicDemo} from './basic-demo.mjs';
import {createManualView} from './manual-view.mjs';

const $=id=>document.getElementById(id);
const ids=['mixFile','accompanimentFile','vocalFile','sourceMode','commonOrigin'];
const labels={mix:'音源',accompaniment:'伴奏',vocal:'歌声'};
const reference=createManualView();
let demoActive=false,context=null,assets=null,transport=null,playToken=0,starting=false,playing=false,frame=0,closing=false,playLease=null;
function readRequest(){
 const mode=$('sourceMode').value,files={};
 if(mode==='mix'){if($('mixFile').files[0])files.mix=$('mixFile').files[0]}
 else{
  if($('accompanimentFile').files[0])files.accompaniment=$('accompanimentFile').files[0];
  if($('vocalFile').files[0])files.vocal=$('vocalFile').files[0];
 }
 return {mode,files,commonOrigin:$('commonOrigin').checked};
}
function ensureContext(){
 if(context&&context.state!=='closed')return;
 const C=window.AudioContext||window.webkitAudioContext;
 if(!C)throw Error('このブラウザでは音源を読み込めません。');
 context=new C();assets=createLocalSongAssets(context);
}
function controls(){
 const busy=!!assets?.busy,has=!!assets?.current.tracks.length;
 $('referenceSection').inert=busy;
 $('load').disabled=$('loadDemo').disabled=busy;
 $('demoSolo').disabled=$('demoBoth').disabled=busy||starting||!demoActive;for(const id of ids)$(id).disabled=busy;
 $('cancel').hidden=!busy;$('cancel').disabled=!busy;
 $('controls').hidden=!has;
 $('play').disabled=busy||starting||!has;
 $('stop').disabled=!starting&&!playing;
 $('clear').disabled=busy||!has;
 for(const id of ['rangeStart','rangeEnd','loop'])$(id).disabled=busy;
 for(const el of $('tracks').querySelectorAll('input'))el.disabled=busy;
}
function updateMode(){
 const mix=$('sourceMode').value==='mix';
 $('mixedFields').hidden=!mix;$('separateFields').hidden=mix;
}
function releasePlayLease(){playLease?.release();playLease=null}
function stopPlayback(message='再生を止めました。'){
 playToken++;starting=false;playing=false;transport?.stop();releasePlayLease();
 if(frame)cancelAnimationFrame(frame);frame=0;
 $('position').textContent='停止中';reference.position(null);$('playStatus').textContent=message;controls();
}
function renderLoaded(demo=false){
 const snapshot=assets?.current;demoActive=demo&&!!snapshot?.tracks.length;
 $('demoActions').hidden=!demoActive;$('mixNote').hidden=demoActive;
 $('referenceNote').textContent=demoActive?'サンプルの見本音・フレーズです。音程バーは元の見本音に対応します。編集した場合、見本音自体は変わりません。':'自分で用意した音の高さやフレーズを音源の時間に合わせて登録します。自動抽出や歌唱評価はまだできません。';
 $('tracks').replaceChildren();
 if(!snapshot?.tracks.length){
  $('readyText').textContent='準備済みの音源はありません。';$('controls').hidden=true;reference.reset(0);transport=null;controls();return;
 }
 const durationMs=Math.floor(snapshot.durationMs);reference.reset(durationMs,demoActive?populateBasicDemo:null);
 $('readyText').textContent=snapshot.tracks.length+'つの音源を準備しました。共通の再生範囲：'+(durationMs/1000).toFixed(3)+'秒。';
 transport=createSongTransport(context,snapshot.tracks.map(t=>({id:t.id,buffer:t.buffer,volume:1})),{onPlaybackEnd:()=>{if(!starting){playing=false;releasePlayLease();if(frame)cancelAnimationFrame(frame);frame=0;$('position').textContent='再生終了';reference.position(null);$('playStatus').textContent='この範囲の再生が終わりました。';controls()}}});
 for(const track of snapshot.tracks){
  const row=document.createElement('div'),name=document.createElement('p'),label=document.createElement('label'),input=document.createElement('input'),value=document.createElement('span');
  const trackLabel=demoActive?(track.id==='vocal'?'主旋律の見本音':'上ハモの見本音'):labels[track.id];
  name.textContent=trackLabel+'：'+track.name+'（'+(track.durationMs/1000).toFixed(3)+'秒）';
  label.textContent=trackLabel+'の音量：';value.textContent='100%';label.append(value);
  input.type='range';input.min='0';input.max='100';input.step='1';input.value='100';input.dataset.trackId=track.id;
  input.addEventListener('input',()=>{transport.setVolume(track.id,Number(input.value)/100);value.textContent=input.value+'%'});
  label.append(input);row.append(name,label);$('tracks').append(row);
 }
 $('rangeStart').max=$('rangeEnd').max=String(durationMs/1000);
 $('rangeStart').value='0';$('rangeEnd').value=String(durationMs/1000);
 $('loop').checked=false;$('position').textContent='停止中';$('playStatus').textContent='';
 controls();
}
$('sourceMode').onchange=()=>{$('commonOrigin').checked=false;updateMode()};
for(const id of ['accompanimentFile','vocalFile'])$(id).onchange=()=>{$('commonOrigin').checked=false};
async function loadSource(demo=false){
 if(assets?.busy||closing)return;
 const request=demo?makeBasicDemoRequest():readRequest();if(!Object.keys(request.files).length){$('status').textContent='先に音源ファイルを選んでください。';return}
 try{
  if(reference.hasEntries&&!window.confirm('音源を入れ替えると、登録した音符・フレーズは消えます。入れ替えますか？'))return;
  ensureContext();
  stopPlayback('');$('status').textContent='読み込んでいます。前の音源は、新しい読み込みが成功するまで残ります。';
  const pending=assets.load(request);controls();
  const result=await pending;if(closing)return;
  if(result.status==='cancelled'){$('status').textContent='読み込みを中止しました。前の音源を残しています。';return}
  renderLoaded(demo);$('status').textContent=demo?'練習用サンプルの準備ができました。見本音を選んで聞いてみましょう。':'音源の準備ができました。範囲や音量を選んでください。';
  if(demo)$('ownSource').open=false;
  for(const id of ['mixFile','accompanimentFile','vocalFile'])$(id).value='';
  $('commonOrigin').checked=false;
 }catch(e){if(!closing)$('status').textContent='読み込めませんでした。'+(e instanceof TypeError?e.message:'WAV・MP3形式や長さを確認してください。')+' 前の音源は残っています。'}
 finally{if(!closing)controls()}
}
$('load').onclick=()=>loadSource();$('loadDemo').onclick=()=>loadSource(true);
function demoVolumes(solo){
 if(!demoActive||!transport||assets?.busy)return;
 const sel=reference.selected;if(solo&&!['lead','upper'].includes(sel)){$('playStatus').textContent='下ハモの見本音はありません。主旋律か上ハモを選んでください。';return}
 for(const el of $('tracks').querySelectorAll('input[data-track-id]')){el.value=solo&&el.dataset.trackId!==(sel==='lead'?'vocal':'accompaniment')?'0':'100';el.dispatchEvent(new Event('input'))}
 $('playStatus').textContent=solo?'選んだ見本音だけの音量にしました。再生ボタンで聞けます。':'2つの見本音の音量にしました。再生ボタンで聞けます。';
}
$('demoSolo').onclick=()=>demoVolumes(true);$('demoBoth').onclick=()=>demoVolumes(false);
$('cancel').onclick=()=>{
 if(assets?.cancel()){$('cancel').disabled=true;$('status').textContent='中止しています。読み込みが終わるまでお待ちください。'}
};
function range(){
 if(!$('rangeStart').value.trim()||!$('rangeEnd').value.trim())throw Error('開始と終了の秒数を入れてください。');
 const a=Math.round(Number($('rangeStart').value)*1000),b=Math.round(Number($('rangeEnd').value)*1000),max=Math.floor(assets.current.durationMs);
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<=a||b>max)throw Error('範囲を確認してください。開始は終了より前、終了は準備済み音源の長さ以内です。');
 return {clipStartMs:a,clipEndMs:b,loop:$('loop').checked};
}
function tick(token){
 if(token!==playToken||!playing)return;
 const p=transport.position();
 if(p.status==='ended'||p.status==='stopped'){
  playing=false;frame=0;releasePlayLease();$('position').textContent='再生終了';reference.position(null);$('playStatus').textContent='この範囲の再生が終わりました。';controls();return;
 }
 if(p.status==='playing'){$('position').textContent=(p.songMs/1000).toFixed(2)+'秒'+(p.pass?' / '+(p.pass+1)+'回目':'');reference.position(p.songMs)}
 frame=requestAnimationFrame(()=>tick(token));
}
function waitResume(ctx){
 let timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('音声の準備ができませんでした。')),2000)});
 return Promise.race([ctx.resume(),timeout]).finally(()=>clearTimeout(timer));
}
$('play').onclick=async()=>{
 if(assets?.busy||starting||!transport||closing)return;
 let selected;
 try{selected=range()}catch(e){$('playStatus').textContent=e.message;return}
 const token=++playToken,wasPlaying=playing;starting=true;controls();
 try{
  if(!playLease){
   const lease=await acquireAudioLease(navigator.locks);
   if(token!==playToken||closing){lease.release?.();return}
   if(lease.status!=='acquired'){
    const e=Error(lease.status==='busy'?'別のタブでVocal Analyzerを録音・再生中です。そちらを止めてください。':'このブラウザでは別タブの録音・再生との重複を防げないため、試作版の再生を保留します。');e.audioLease=true;throw e;
   }
   playLease=lease;
  }
  if(context.state!=='running')await waitResume(context);
  if(token!==playToken||closing)return;
  if(context.state!=='running')throw Error('音声を再生できませんでした。');
  transport.start(selected);playing=true;$('playStatus').textContent='再生中。いつでも止められます。';
  if(frame)cancelAnimationFrame(frame);tick(token);
 }catch(e){
  if(token===playToken){playing=wasPlaying;if(!playing)releasePlayLease();$('playStatus').textContent=e.audioLease?e.message:'再生を開始できませんでした。音量・出力設定を確認してください。';if(playing)tick(token)}
 }finally{if(token===playToken){starting=false;controls()}}
};
$('stop').onclick=()=>stopPlayback();
$('clear').onclick=()=>{
 if(assets?.busy)return;
 if(reference.hasEntries&&!window.confirm('音源と登録した音符・フレーズを外しますか？'))return;
 stopPlayback('');assets?.clear();renderLoaded();$('status').textContent='準備した音源を外しました。';
};
window.addEventListener('pagehide',()=>{
 closing=true;assets?.cancel();stopPlayback('');context?.close().catch(()=>{});
});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
updateMode();controls();
