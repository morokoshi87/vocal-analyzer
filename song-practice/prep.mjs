import {createFavoriteSequenceView} from './favorite-sequence-view.mjs?v=20270102-1430-a';
import {matchesNativeReference,nativeReferenceSnapshot,readNativeReferenceSnapshot} from './native-reference-data.mjs?v=20270102-1430-a';
import {createNativeReferenceView} from './native-reference-view.mjs?v=20270102-1430-a';
import {appendNativeLivePoint,renderNativeLiveTrace} from './native-live-trace.mjs?v=20270102-1430-a';
import {createNativeMp3Preview} from './native-mp3-preview.mjs?v=20270102-1430-a';
import {createNativeGuideCapture} from './native-guide-capture.mjs?v=20270102-1430-a';
import {createNativePitchObservation} from './native-pitch-observation.mjs?v=20270102-1430-a';
import {createNativeHistoryView} from './native-history-view.mjs?v=20270102-1430-a';
import {nativeSourceLabel} from './native-take-metadata.mjs?v=20270102-1430-a';
import {createLocalSongAssets} from './local-assets.mjs?v=20270102-1430-a';
import {createSongTransport} from './transport.mjs?v=20270102-1430-a';
import {acquireGuideLease,createIndependentGuideRecorder,GUIDE_CAPTURE_METHOD,GUIDE_MAX_SECONDS} from './guide-recorder.mjs?v=20270102-1430-a';
import {makeBasicDemoRequest,populateBasicDemo} from './basic-demo.mjs?v=20270102-1430-a';
import {createSilentRecorder} from './silent-recorder.mjs?v=20270102-1430-a';
import {noteName,MANUAL_PARTS} from './manual-timeline.mjs?v=20270102-1430-a';
import {createManualView} from './manual-view.mjs?v=20270102-1430-a';
import {makeReflection} from './self-review.mjs?v=20270102-1430-a';
import {nextExpressionGoal,reflectionGoalDraft} from './expression-goal.mjs?v=20270102-1430-a';
import {sameTakeReference,takeMatchesView,isGuideTake,sameArchiveSection,sameArchivePractice,externalSongLabel} from './take-reference.mjs?v=20270102-1430-a';
import {stableNoteCandidates,referenceSampleWindow} from './reference-candidates.mjs?v=20270102-1430-a';
import {shiftTraceForDisplay} from './trace-offset.mjs?v=20270102-1430-a';

import {encodeTakeWave} from './take-wave.mjs?v=20270102-1430-a';

import {serializeReference,readReferenceBackup,referenceBackupMatches,REFERENCE_LIMIT} from './reference-backup.mjs?v=20270102-1430-a';
import {createTakeStore,TAKE_STORE_LIMIT,GUIDE_TAKE_SCHEMA,archiveFavoriteSequence} from './take-store.mjs?v=20270102-1430-a';

import {renderRecordedPitch,showRecordedClip} from './recorded-pitch-view.mjs?v=20270102-1430-a';

import {recordedClip,clipAround} from './recorded-clip.mjs?v=20270102-1430-a';

import {sameRecordedPitchTake,canOverlayRecordedPitch} from './recorded-comparison.mjs?v=20270102-1430-a';

import {encodeTakeBackup,encodeGuideBackup,readTakeBackup,TAKE_BACKUP_MAX_BYTES} from './take-backup.mjs?v=20270102-1430-a';

const PREVIEW_SCHEMA='20270102-1430-a';
function showVersionMismatch(){
 const box=document.createElement('section');box.id='previewVersionNotice';
 const title=document.createElement('h2'),p=document.createElement('p'),link=document.createElement('a');
 title.textContent='画面と動作の版が合っていません。';
 p.textContent='録音は開始されていません。下のリンクから新しい画面を開いてください。';
 link.id='previewReload';link.textContent='最新版を開く';
 const u=new URL('./prep.html',import.meta.url);u.searchParams.set('v',PREVIEW_SCHEMA+'-'+Date.now());link.href=u.href;
 box.append(title,p,link);document.body.replaceChildren(box);
}
function boot(){
const $=id=>document.getElementById(id);
const ids=['mixFile','accompanimentFile','vocalFile','sourceMode','commonOrigin','useWaveWindow','waveWindowStart','waveWindowLength'];
const labels={mix:'音源',accompaniment:'伴奏',vocal:'歌声'};
const reference=createManualView({onChanged:()=>updateTakeControls(),backupContext:()=>sourceContext()});
let demoActive=false,context=null,assets=null,transport=null,playToken=0,starting=false,playing=false,frame=0,closing=false,playLease=null;
let preparedDurationMs=0,externalOffsetMs=null,preparedSongLabel=null,localOffsetMs=null,recorder=null,take=null,previousTake=null,reviewTransport=null,reviewing=false,pendingTake=null,visualOffset=0;
let voiceCandidate=null,phrasePickerTimeline=null,rangePreviewActive=false;
let expressionScope=null,expressionVersion=null,resumeNext=null,nativeResumeNext=null;
let renderedReviewTake=null,renderedReviewValue=null,renderedReviewSaved=false,historyReview=null;
let archiveComparison=null,archiveFilterId=null;
let nativePlayer=null,nativePending=false,nativeCancelled=false,nativeManualPractice=false,nativeFile=null,nativeManualSource=null,nativeSourceId=null,nativeSourceReview=false;
let nativeRef=null,nativeRefToken=0;
const nativeRefView=createNativeReferenceView($('nativeReferenceChart'),$('nativeRefPhrase'),$('nativeRefPosition'));
let nativeGuide=null,nativeGuidePending=false,nativeGuideResult=null,nativeGuideCancelled=false,nativeGoalVersion=null,nativeHistoryView=null,nativeArchiveObserved=null,nativePitchView=null,nativeArchivePitchView=null;
let archiveBusy=false,archiveStore=null,archiveSequenceView=null,reviewKind=null,reviewStatus=null,pitchJob=null,archivePitchSelected=null,offlineCompareEnabled=false,archiveLoaded=false,guideEndCallback=null;
let previewChecking=false,availablePreview=null,sequenceDeadline=null;
let sourcePitchOwner=null;
function favoriteSequenceActive(){return reviewKind==='favorite-sequence'}
function isNativePitchJob(){return pitchJob?.kind==='native-current'||pitchJob?.kind==='native-saved'}
function nativeActivity(){return nativePending||!!nativePlayer?.busy||!!nativePlayer?.playing||nativeGuidePending||!!nativeGuide?.busy}
// Ordinary recording/history/goal controls share the same exclusion state.
// Ordinary playback itself may still be explicitly switched or stopped.
function ordinaryOperationBlocked(){
 return closing||!!assets?.busy||!!recorder?.busy||starting||archiveBusy||nativeActivity()||isNativePitchJob()||favoriteSequenceActive();
}
function sourceContext(){return {kind:externalOffsetMs!==null?'external':demoActive?'demo':localOffsetMs!==null?'local-window':'local',offsetMs:externalOffsetMs??localOffsetMs??0,durationMs:preparedDurationMs}}
function readRequest(){
 const mode=$('sourceMode').value,files={};
 if(mode==='mix'){if($('mixFile').files[0])files.mix=$('mixFile').files[0]}
 else{
  if($('accompanimentFile').files[0])files.accompaniment=$('accompanimentFile').files[0];
  if($('vocalFile').files[0])files.vocal=$('vocalFile').files[0];
 }
 const window=$('useWaveWindow').checked?{startSeconds:$('waveWindowStart').value.trim()?Number($('waveWindowStart').value):NaN,lengthSeconds:$('waveWindowLength').value.trim()?Number($('waveWindowLength').value):NaN}:null;
 return {mode,files,commonOrigin:$('commonOrigin').checked,window};
}
function ensureContext(){
 if(context&&context.state!=='closed')return;
 const C=window.AudioContext||window.webkitAudioContext;
 if(!C)throw Error('このブラウザでは音源を読み込めません。');
 context=new C();assets=createLocalSongAssets(context);
 const callbacks={
  onState(status,message){
   if(closing)return;
   $('recordStatus').textContent=message;
   const capturing=['preparing','prepared','armed','recording'].includes(status);
   $('recordLevelPanel').hidden=!capturing;
   if(status==='preparing'||!capturing)resetRecordLevel();
   if(status!=='armed'){$('recordCountdown').hidden=true;$('recordCountdown').textContent=''}
   if(status==='armed'||(status==='recording'&&pendingTake?.guided)){
    rangePreviewActive=false;visualOffset=0;$('compareTake').checked=false;reference.setTrace(pendingTake.range);$('livePitchText').textContent='入力音程：—';
   }
   if(['cancelled','error'].includes(status)){
    if(pendingTake){
     rangePreviewActive=pendingTake.previousRangePreview;visualOffset=pendingTake.previousOffset;reference.setTrace(pendingTake.previousRange,pendingTake.previousPoints);
     $('livePitchText').textContent='入力音程：—';
    }
    pendingTake=null;reference.position(null);
   }
   if(status==='complete'){pendingTake=null;reference.position(null);$('livePitchText').textContent='入力音程：録音終了';$('position').textContent='録音終了'}
   controls();
  },
  onCountdown(seconds){if(!closing){$('recordCountdown').hidden=seconds===null;$('recordCountdown').textContent=seconds===null?'':'開始まで '+seconds.toFixed(1)+'秒';}},
  onPosition(ms){if(!closing){reference.position(ms);$('position').textContent=pendingTake?.guided||externalOffsetMs!==null||localOffsetMs!==null?'曲の参考位置：'+((sourceContext().offsetMs+ms)/1000).toFixed(2)+'秒':'録音位置：'+(ms/1000).toFixed(2)+'秒'}},
  onLevel(v){
   if(closing||!pendingTake)return;
   $('recordInputLevel').value=v.percent;
   $('recordLevelText').textContent=v.db.toFixed(0)+' dBFS・'+(v.rms<.00001?'ほぼ無音':v.rms<.005?'入力が小さい':'入力あり')+'（音程の判定とは別）';
   if(pendingTake.guided){
    $('recordProgressLabel').textContent='曲の再生位置（目安）';
    $('recordInputProgress').value=Math.min(1,v.elapsedMs/v.referenceDurationMs);
    $('recordElapsed').textContent=(v.elapsedMs/1000).toFixed(1)+' / '+(v.referenceDurationMs/1000).toFixed(1)+'秒（参考）';
   }else{
    $('recordProgressLabel').textContent='録音の進み具合';
    $('recordInputProgress').value=v.frames/v.totalFrames;
    $('recordElapsed').textContent=(v.frames/v.sampleRate).toFixed(1)+' / '+(v.totalFrames/v.sampleRate).toFixed(1)+'秒';
   }
  },
  onPitch(p){
   if(closing)return;
   reference.appendPitch(p);
   const hz=p.hz,m=Number.isFinite(hz)?Math.round(69+12*Math.log2(hz/440)):null;
   $('livePitchText').textContent=m!==null&&m>=0&&m<=127?'入力音程：'+noteName(m)+'（'+hz.toFixed(1)+' Hz）':'入力音程：測れません';
  },
  onResult(result){
   if(closing||!pendingTake)return;
   const guided=result.method===GUIDE_CAPTURE_METHOD;
   const buffer=guided?result.buffer:context.createBuffer(1,result.frames,result.plan.sampleRate);
   if(!guided)buffer.copyToChannel(result.pcm,0);
   const next={buffer,range:pendingTake.range,points:reference.trace,part:result.partId,timeline:pendingTake.timeline,offsetMs:sourceContext().offsetMs,kind:sourceContext().kind,recordedAt:Date.now(),archiveId:null,voiceSource:pendingTake.voiceSource,...(pendingTake.goal?{goal:pendingTake.goal}:{}),...(pendingTake.songLabel?{songLabel:pendingTake.songLabel}:{}),...(guided?{captureMethod:result.method,blob:result.blob,referenceLeadMs:result.referenceLeadMs,playbackVolumes:pendingTake.playbackVolumes}:{})};
   cancelPitchJob(false);previousTake=take;take=next;offlineCompareEnabled=false;visualOffset=0;resetRecordedClip();showRecordedPitch();$('saveWaveStatus').textContent='';$('archiveStatus').textContent='';
   const offset=sourceContext().offsetMs,part=MANUAL_PARTS.find(p=>p.id===result.partId)?.label??'未選択';
   $('takeStatus').textContent='録音：'+buffer.duration.toFixed(2)+'秒。'+songLabelText(next)+'録音時のパート：'+part+'、'+((offset+next.range.clipStartMs)/1000).toFixed(2)+'〜'+((offset+next.range.clipEndMs)/1000).toFixed(2)+'秒（参考位置）。'+(guided?'音源同時再生の試用録音。実録音には開始前の余白を含み、曲との時刻は目安です。':'')+'端末内のみ。';
  }
 };
 const guide=createIndependentGuideRecorder({context,locks:navigator.locks,...callbacks,
  scheduleGuide(plan){
   if(!pendingTake?.guided||!transport)throw Error('音源がありません。');
   const selected=transport;
   guideEndCallback=plan.onEnded;
   try{for(const track of pendingTake.playbackVolumes)selected.setVolume(track.id,track.volume/100);
    selected.start({clipStartMs:plan.clipStartMs,clipEndMs:plan.clipEndMs,contextStartSec:plan.contextStartSec,loop:false})}
   catch(e){guideEndCallback=null;selected.stop();throw e}
   return ()=>{guideEndCallback=null;selected.stop()};
  }
 });
 // A fresh silent capture context is independent of the preview and
 // review playback clock. Keep the exact PCM/frame checks unchanged:
 // a contradictory or missing render frame is still a failed recording.
 let active=null;
 recorder={start(opts,held){
  if(opts.guided){active=guide;return guide.start(opts,held)}
  let captureContext;
  const closeCapture=()=>{if(captureContext&&captureContext.state!=='closed')try{void captureContext.close().catch(()=>{})}catch{}};
  try{
   captureContext=new C({sampleRate:context.sampleRate});
   active=createSilentRecorder({context:captureContext,locks:navigator.locks,...callbacks,
    onState(status,message){if(['complete','cancelled','error'].includes(status))closeCapture();callbacks.onState(status,message)}
   });
   return active.start(opts,held);
  }catch{closeCapture();held?.release?.();callbacks.onState('error','録音の準備ができませんでした。前の録音は残っています。');return false}
 },
 cancel(){return active?.cancel()??false},confirmStart(){return active?.confirmStart()??false},
 get busy(){return !!active?.busy||guide.busy},get ready(){return !!active?.ready}};
}
function resetRecordLevel(){
 $('recordInputLevel').value=0;$('recordInputProgress').value=0;$('recordProgressLabel').textContent='録音の進み具合';$('recordLevelText').textContent='未測定';$('recordElapsed').textContent='0.0秒';
}
function songLabelText(value){return value?.songLabel?'曲名：'+value.songLabel+'｜':''}
function describeTake(value){
 const part=MANUAL_PARTS.find(p=>p.id===value.part)?.label??'未選択';
 return songLabelText(value)+(isGuideTake(value)?'音源同時再生（参考）・':'')+value.buffer.duration.toFixed(2)+'秒・'+part+'・'+((value.offsetMs+value.range.clipStartMs)/1000).toFixed(2)+'〜'+((value.offsetMs+value.range.clipEndMs)/1000).toFixed(2)+'秒（参考位置）';
}
function updateTakeControls(){
 const busy=ordinaryOperationBlocked();
 $('recordedPitchPanel').hidden=!take||!!recorder?.busy;
 const canCompare=sameRecordedPitchTake(take,previousTake),panel=!!take?.analysis&&!!previousTake;
 $('recordedComparePanel').hidden=!panel;
 $('compareRecordedPitch').disabled=busy||!panel||!canCompare||!!pitchJob||offlineCompareEnabled;
 $('cancelCompareRecordedPitch').disabled=pitchJob?.kind!=='previous';
 $('hideRecordedCompare').disabled=busy||!offlineCompareEnabled;
 if(panel&&!canCompare)$('recordedCompareStatus').textContent=isGuideTake(take)||isGuideTake(previousTake)?'同時再生の試用録音は時刻の対応が未確認なので、重ね表示は保留します。録音の聴き比べはできます。':'録音時の見本・パート・区間・表現目標または収録条件が違うため、重ね表示は保留します。録音の聴き比べはできます。';
 $('analyzeRecordedPitch').disabled=busy||!take||!!pitchJob||!!take?.analysis;
 $('cancelRecordedPitch').disabled=pitchJob?.kind!=='current';
 $('cancelArchivePitch').disabled=pitchJob?.kind!=='archive';
 $('recordedClipStart').disabled=$('recordedClipEnd').disabled=busy||!take;
 $('listenRecordedClip').disabled=busy||!take;
 $('stopRecordedClip').disabled=!reviewing||reviewKind!=='clip';
 $('finishTakePanel').hidden=!take||!!recorder?.busy;
 $('openSaveTake').disabled=$('nextPractice').disabled=busy;
 $('saveTakePanel').hidden=!take;
 $('archiveCurrent').disabled=busy||!take||!!take.archiveId;
 $('showSavedTake').hidden=!take?.archiveId;$('showSavedTake').disabled=busy||!take?.archiveId||starting;
 $('guideArchiveNotice').hidden=!isGuideTake(take)&&!isGuideTake(previousTake);
 $('saveCurrentWave').textContent=isGuideTake(take)?'今回の録音をWebM保存':'今回の録音をWAV保存';
 $('savePreviousWave').textContent=isGuideTake(previousTake)?'前回の録音をWebM保存':'前回の録音をWAV保存';
 $('archivePrevious').hidden=!previousTake;$('archivePrevious').disabled=busy||!previousTake||!!previousTake.archiveId;
 $('archiveLabel').disabled=busy;
 $('saveCurrentWave').disabled=busy||!take;
 $('savePreviousWave').hidden=!previousTake;$('savePreviousWave').disabled=busy||!previousTake;
 $('listenPrevious').hidden=!previousTake;$('listenPrevious').disabled=busy||!previousTake;
 $('previousTakeStatus').hidden=!previousTake;
 $('previousTakeStatus').textContent=previousTake?'前回の録音：'+describeTake(previousTake)+(previousTake.goal?'｜表現目標：'+previousTake.goal.text:''):'';
 $('takeExpressionGoal').hidden=!take?.goal;$('takeExpressionGoal').textContent=take?.goal?'録音時の表現目標：'+take.goal.text+'（自分で決めた目標。達成度は判定しません）':'';
 $('compareTakePanel').hidden=!previousTake||!take;
 const onView=takeMatchesView(take,{timeline:reference.timeline,part:reference.selected,scope:reference.scope});
 if(!onView&&!recorder?.busy)visualOffset=0;
 $('traceOffsetPanel').hidden=!take||isGuideTake(take);
 $('traceOffset').disabled=$('resetTraceOffset').disabled=busy||!onView;
 $('traceOffset').value=String(visualOffset);
 $('traceOffsetText').textContent=visualOffset===0?'調整なし':'黄色い点を'+(Math.abs(visualOffset)/1000).toFixed(1)+'秒'+(visualOffset<0?'前へ':'後ろへ')+'表示中（参考）';
 const matching=visualOffset===0&&sameTakeReference(take,previousTake)&&onView;
 $('compareTake').disabled=busy||!matching;
 if(!matching)$('compareTake').checked=false;
 $('compareNotice').textContent=isGuideTake(take)||isGuideTake(previousTake)?'同時再生の試用録音は時刻の対応が未確認なので、重ね表示は保留します。録音の聴き比べはできます。':matching?'同じ区間・パート・登録見本の2回を参考表示できます。物理的な同期・音源混入は未確認で、品質や上達の判定はしません。':visualOffset!==0?'表示位置を手動調整しているため、重ね表示は保留します。':'見本・パート・区間・表現目標が異なるか、グラフの範囲が変更されています。録音は聴き比べ可能ですが、音程の重ね表示は保留します。';
 if(!reference.scope)rangePreviewActive=false;updateVoiceCandidateControls();updateTakeSourcePitchControls();updatePhrasePicker();updateExpressionGoal();updateReflectionControls();updateArchiveCompareControls();updatePracticeSummary();updateNativeBridgeControls();
}
$('compareTake').onchange=()=>{
 if($('compareTake').disabled||!previousTake)return;
 reference.setComparison($('compareTake').checked?previousTake.points:[]);
};
function displayOffset(offset){
 if($('traceOffset').disabled||!take)return;
 try{
  const points=shiftTraceForDisplay(take.points,offset,take.range);
  visualOffset=offset;$('compareTake').checked=false;
  reference.setTrace(take.range,points);updateTakeControls();
 }catch{updateTakeControls()}
}
$('traceOffset').oninput=()=>displayOffset(Number($('traceOffset').value));
$('resetTraceOffset').onclick=()=>displayOffset(0);
function controls(){
 const busy=!!assets?.busy,recording=!!recorder?.busy,has=preparedDurationMs>0,native=nativeActivity()||isNativePitchJob()||favoriteSequenceActive(),blocked=busy||recording||archiveBusy||native;
 $('referenceSection').inert=busy||archiveBusy||native;
 $('referenceEditor').inert=recording||archiveBusy||native;
 $('targetPart').disabled=blocked;$('onlySelectedPart').disabled=blocked;
 $('playSection').hidden=!has;
 $('goToSavedTakes').disabled=$('goToPracticeEntry').disabled=blocked||starting||playing||reviewing||!!pitchJob;
 $('goToRange').hidden=!has;$('goToRange').disabled=blocked||!has||starting;
 $('goToRecording').disabled=blocked||!has||starting;
 $('shortenForRecording').disabled=blocked||!has||starting;
 for(const el of $('manualRows').querySelectorAll('button'))el.disabled=recording||native;
 $('load').disabled=$('loadDemo').disabled=$('prepareExternal').disabled=blocked;
 $('externalStart').disabled=$('externalLength').disabled=$('externalSongLabel').disabled=blocked;
 $('demoSolo').disabled=$('demoBoth').disabled=blocked||starting||!demoActive;for(const id of ids)$(id).disabled=blocked;
 $('cancel').hidden=!busy;$('cancel').disabled=!busy;
 $('controls').hidden=!has;
 $('play').disabled=blocked||starting||!transport;
 $('stop').disabled=!starting&&!playing;
 $('clear').disabled=blocked||!has;
 $('recordSong').disabled=blocked||!has||starting;
 $('cancelRecord').disabled=!recording;
 $('manualRecordStart').disabled=blocked;
 $('captureGuidePanel').hidden=!transport;$('captureGuide').disabled=blocked||!transport;
 $('confirmRecord').hidden=!recorder?.ready;$('confirmRecord').disabled=!recorder?.ready;
 $('listenTake').disabled=blocked||starting||!take;
 const sourceVoice=sourceVoiceForTake(take);
 $('listenSourceVoice').hidden=$('sourceVoiceNote').hidden=!sourceVoice;
 $('listenSourceVoice').disabled=ordinaryOperationBlocked()||!sourceVoice;
 $('stopTake').disabled=!reviewing||reviewKind==='archive'||reviewKind==='archive-reference'||favoriteSequenceActive();
 $('stopArchive').disabled=!reviewing||reviewKind!=='archive';
 $('openArchive').disabled=blocked||starting;$('favoriteOnly').disabled=blocked||starting||!archiveLoaded;$('clearArchiveFilter').disabled=blocked||starting||!archiveFilterId;$('archiveStrictFilter').disabled=blocked||starting||!archiveFilterId;
 $('takeBackupFile').disabled=blocked||starting;
 $('restoreTakeBackup').disabled=blocked||starting||!$('takeBackupFile').files?.length;
 for(const el of $('archiveRows').querySelectorAll('button'))el.disabled=blocked||starting;
 for(const id of ['rangeStart','rangeEnd','loop'])$(id).disabled=blocked;
 for(const el of $('tracks').querySelectorAll('input'))el.disabled=blocked;
 updateTakeControls();updateNativeControls();archiveSequenceView?.controls();refreshPreviewControls();
}
function updateMode(){
 const mix=$('sourceMode').value==='mix';
 $('waveWindowFields').hidden=!$('useWaveWindow').checked;
 $('mixedFields').hidden=!mix;$('separateFields').hidden=mix;
}
function releasePlayLease(){playLease?.release();playLease=null}
function stopPlayback(message='再生を止めました。',retainLease=false){
 if(reviewKind==='source-voice')$('takeStatus').textContent='歌声音源の聴取を止めました。';
 if(reviewKind==='archive-reference')$('archiveCompareStatus').textContent='比較用の聴取を止めました。';
 if(reviewKind==='native-guide')$('nativeGuideResultStatus').textContent='試用録音の聴取を止めました。';
 if(reviewKind==='native-clip')$('nativeClipStatus').textContent='部分の聴取を止めました。';
 if(reviewKind==='native-saved-clip')$('nativeArchiveClipStatus').textContent='部分の聴取を止めました。';
 if(reviewKind==='native-observed'||reviewKind==='native-compare-current')$('nativeArchiveObserveStatus').textContent='聴取を止めました。';
 if(reviewKind==='native-archive')$('nativeGuideHistoryStatus').textContent='履歴の聴取を止めました。';
 if(favoriteSequenceActive()&&reviewStatus)reviewStatus.textContent='順番の聴取を止めました。';
 if(sequenceDeadline!==null){clearTimeout(sequenceDeadline);sequenceDeadline=null}
 playToken++;starting=false;playing=false;reviewing=false;reviewKind=null;reviewStatus=null;transport?.stop();reviewTransport?.stop();reviewTransport=null;if(!retainLease)releasePlayLease();
 if(frame)cancelAnimationFrame(frame);frame=0;
 $('position').textContent='停止中';reference.position(null);$('playStatus').textContent=message;controls();
}
function clearTake(){
 rangePreviewActive=false; $('shortenForRecording').hidden=true;$('recordRangeNotice').textContent='';
 cancelPitchJob(pitchJob?.kind==='archive');take=null;previousTake=null;pendingTake=null;offlineCompareEnabled=false;visualOffset=0;resetRecordedClip();$('saveWaveStatus').textContent='';$('archiveStatus').textContent='';$('compareTake').checked=false;$('manualRecordStart').checked=false;$('captureGuide').checked=false;$('recordCountdown').hidden=true;$('takeStatus').textContent='';$('recordStatus').textContent='録音ボタンでマイクを使用します。';$('livePitchText').textContent='入力音程：—';showRecordedPitch();
}
function renderLoaded(demo=false){
 externalOffsetMs=null;preparedSongLabel=null;$('externalSongLabel').value='';localOffsetMs=null;nativeManualPractice=false;nativeManualSource=null;preparedDurationMs=0;clearTake();resetExpressionGoal();clearVoiceCandidate('');$('voiceCandidateConfirm').checked=false;$('voiceCandidateChannel').value='0';$('voiceCandidatePart').value='lead';$('voiceCandidatePanel').open=false;$('externalNotice').hidden=true;

 const snapshot=assets?.current;demoActive=demo&&!!snapshot?.tracks.length;
 $('demoActions').hidden=!demoActive;$('mixNote').hidden=demoActive;
 $('referenceNote').textContent=demoActive?'サンプルの見本音・フレーズです。音程バーは元の見本音に対応します。編集した場合、見本音自体は変わりません。':'自分で用意した音の高さやフレーズを音源の時間に合わせて登録します。自動抽出や歌唱評価はまだできません。';
 $('tracks').replaceChildren();
 if(!snapshot?.tracks.length){
  $('readyText').textContent='準備済みの音源はありません。';$('controls').hidden=true;reference.reset(0);transport=null;controls();return;
 }
 localOffsetMs=snapshot.windowOffsetMs??null;
 // Whole-second windows must have the same usable timeline across native
 // resampling rates. Reserve one ms (more than the two-frame bound) rather
 // than asking playback to exceed a slightly rounded-down buffer.
 const durationMs=localOffsetMs!==null?Math.min(snapshot.windowLengthMs-1,Math.floor(snapshot.durationMs)):Math.floor(snapshot.durationMs);preparedDurationMs=durationMs;reference.reset(durationMs,demoActive?populateBasicDemo:null,localOffsetMs??0);
 $('readyText').textContent=snapshot.tracks.length+'つの音源を準備しました。共通の再生範囲：'+(durationMs/1000).toFixed(3)+'秒。';
 if(localOffsetMs!==null){$('readyText').textContent+=' 元の曲の'+(localOffsetMs/1000).toFixed(3)+'〜'+((localOffsetMs+snapshot.windowLengthMs)/1000).toFixed(3)+'秒を読み込みました。';$('externalNotice').hidden=false;$('externalNotice').textContent='下の練習範囲・手入力は、読み込んだ区間の先頭を0秒とします。MIDI・フレーズファイルの曲の開始位置は元の秒数を初期設定します。端末間で同じ範囲を使えるように、末尾の0.001秒を再生範囲から外します。';}
 transport=createSongTransport(context,snapshot.tracks.map(t=>({id:t.id,buffer:t.buffer,volume:1})),{onPlaybackEnd:()=>{if(guideEndCallback){guideEndCallback();return}if(!starting){playing=false;releasePlayLease();if(frame)cancelAnimationFrame(frame);frame=0;$('position').textContent='再生終了';reference.position(null);$('playStatus').textContent='この範囲の再生が終わりました。';controls()}}});
 for(const track of snapshot.tracks){
  const row=document.createElement('div'),name=document.createElement('p'),label=document.createElement('label'),input=document.createElement('input'),value=document.createElement('span');
  const trackLabel=demoActive?(track.id==='vocal'?'主旋律の見本音':'上ハモの見本音'):labels[track.id];
  name.textContent=trackLabel+'：'+track.name+'（'+(track.durationMs/1000).toFixed(3)+'秒）';
  label.textContent=trackLabel+'の音量：';value.textContent='100%';label.append(value);
  input.type='range';input.min='0';input.max='100';input.step='1';input.value='100';input.dataset.trackId=track.id;
  input.addEventListener('input',()=>{transport.setVolume(track.id,Number(input.value)/100);value.textContent=input.value+'%'});
  label.append(input);row.append(name,label);$('tracks').append(row);
 }
 $('shortenForRecording').hidden=true;$('recordRangeNotice').textContent='';
 $('rangeStart').max=$('rangeEnd').max=String(durationMs/1000);
 $('rangeStart').value='0';$('rangeEnd').value=String(durationMs/1000);
 $('loop').checked=false;$('position').textContent='停止中';$('playStatus').textContent='';
 controls();
}
$('useWaveWindow').onchange=()=>updateMode();
$('sourceMode').onchange=()=>{$('commonOrigin').checked=false;updateMode()};
for(const id of ['accompanimentFile','vocalFile'])$(id).onchange=()=>{$('commonOrigin').checked=false};
async function loadSource(demo=false){
 if(assets?.busy||recorder?.busy||archiveBusy||nativeActivity()||closing)return;
 const request=demo?makeBasicDemoRequest():readRequest();if(!Object.keys(request.files).length){$('status').textContent='先に音源ファイルを選んでください。';return}
 try{
  if((reference.hasEntries||take||$('expressionGoalDraft').value.trim())&&!window.confirm('音源を入れ替えると、今の見本・未保存の録音・入力した目標は外れます。入れ替えますか？'))return;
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
 const a=Math.round(Number($('rangeStart').value)*1000),b=Math.round(Number($('rangeEnd').value)*1000),max=preparedDurationMs;
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<=a||b>max)throw Error('範囲を確認してください。開始は終了より前、終了は準備済み音源の長さ以内です。');
 return {clipStartMs:a,clipEndMs:b,loop:$('loop').checked};
}
// A prospective range is not the previous recording's range. Keep these
// summaries separate so navigation cannot imply that an old take was updated.
function updatePracticeSummary(){
 const guided=!!transport&&$('captureGuide').checked;
 $('recordModeGuide').textContent=nativeManualPractice?'上でMP3の部分を聞いた後に、見本を鳴らさず録音します。MP3との時刻は手動の参考位置です。':externalOffsetMs!==null?'別プレイヤーで曲を聞き、開始位置を自分で合わせます。イヤホンを使ってください。時刻・音源混入は未確認です。':
 guided?'用意した音源を聞きながら録音します（時刻は参考）。イヤホンを使ってください。':
 '見本音・伴奏を鳴らさず録音します。音源を聞きながら練習したい場合は、下の試用録音を選べます。';
 try{
  const r=range(),offset=sourceContext().offsetMs,duration=(r.clipEndMs-r.clipStartMs)/1000;
  const time=((offset+r.clipStartMs)/1000).toFixed(3)+'〜'+((offset+r.clipEndMs)/1000).toFixed(3)+'秒（'+duration.toFixed(3)+'秒間）';
  const limit=guided?GUIDE_MAX_SECONDS:15;
  const note=duration>limit?'。録音するには'+limit+'秒以内にしてください':guided&&duration<.5?'。同時再生試用は0.5秒以上にしてください':'';
  $('rangeSummary').textContent=(offset?'元の曲の位置：':'練習範囲：')+time+note;
  $('recordSelectionSummary').textContent='次の録音：'+songLabelText({songLabel:preparedSongLabel})+partLabel(reference.selected)+'・'+time+note;
 }catch{
  $('rangeSummary').textContent=preparedDurationMs?'開始位置と終了位置を確認してください。':'';
  $('recordSelectionSummary').textContent=preparedDurationMs?'練習範囲が決まっていません。上の開始・終了位置を確認してください。':'';
 }
}
function moveSongFocus(id){const el=$(id);el.scrollIntoView({block:'start'});el.focus({preventScroll:true})}
$('goToSavedTakes').onclick=()=>{if(!$('goToSavedTakes').disabled)moveSongFocus('historyHubStart')};
$('goToPracticeEntry').onclick=()=>{if(!$('goToPracticeEntry').disabled)moveSongFocus('importHeading')};
$('nextNativePractice').onclick=()=>{if(!$('nextNativePractice').disabled)moveSongFocus('importHeading')};
$('goToRange').onclick=()=>{if(!$('goToRange').disabled)$('playHeading').scrollIntoView({block:'start'})};
$('captureGuide').onchange=()=>updatePracticeSummary();
function guideRecordingRange(){
 if($('goToRecording').disabled)return;
 try{
  const selected=range();
  const max=$('captureGuide').checked&&transport?GUIDE_MAX_SECONDS:15;
  if(selected.clipEndMs-selected.clipStartMs>max*1000){
   $('recordRangeNotice').textContent='録音は'+max+'秒以内の範囲を選んでください。再生する音源自体は変わりません。';
   $('shortenForRecording').textContent='開始位置から最大'+max+'秒にする';
   $('shortenForRecording').hidden=false;return;
  }
  $('shortenForRecording').hidden=true;$('recordRangeNotice').textContent='';
  $('referenceHeading').scrollIntoView({block:'start'});
 }catch(e){$('recordRangeNotice').textContent=e.message;$('shortenForRecording').hidden=true}
}
$('goToRecording').onclick=guideRecordingRange;
$('shortenForRecording').onclick=()=>{
 if($('shortenForRecording').disabled)return;
 try{
  const selected=range();
  const max=$('captureGuide').checked&&transport?GUIDE_MAX_SECONDS:15;
  if(selected.clipEndMs-selected.clipStartMs>max*1000)$('rangeEnd').value=String((selected.clipStartMs+max*1000)/1000);
  if(rangePreviewActive)showProspectiveRange(range());$('phrasePickerStatus').textContent='録音用の範囲に短くしました。元のフレーズは変わりません。';updateTakeControls();guideRecordingRange();
 }catch(e){$('recordRangeNotice').textContent=e.message;$('shortenForRecording').hidden=true}
};
for(const id of ['rangeStart','rangeEnd'])$(id).addEventListener('input',()=>{$('recordRangeNotice').textContent='';$('shortenForRecording').hidden=true;$('phrasePickerStatus').textContent='';if(rangePreviewActive){try{showProspectiveRange(range())}catch{}}updateTakeControls()});
function resetExpressionGoal(){
 expressionScope=null;expressionVersion=null;resumeNext=null;$('resumeReflectionNotice').hidden=true;$('resumeReflectionNotice').textContent='';$('expressionGoalDraft').value='';$('expressionGoalStatus').textContent='';$('expressionGoalPanel').open=false;
}
function selectedExpressionScope(selected=range()){
 return {part:reference.selected,startMs:selected.clipStartMs,endMs:selected.clipEndMs};
}
function syncExpressionScope(selected){
 const scope=selectedExpressionScope(selected);
 const changed=expressionScope&&(expressionScope.part!==scope.part||expressionScope.startMs!==scope.startMs||expressionScope.endMs!==scope.endMs);
 if(changed){
  resumeNext=null;$('resumeReflectionNotice').hidden=true;$('resumeReflectionNotice').textContent='';
  const hadGoal=!!$('expressionGoalDraft').value.trim()||!!expressionVersion;
  $('expressionGoalDraft').value='';expressionVersion=null;
  $('expressionGoalStatus').textContent=hadGoal?'範囲・パートが変わったため、次の録音の目標を空欄にしました。以前の録音・目標は残ります。':'';
 }
 expressionScope=scope;
}
function updateExpressionGoal(){
 const disabled=ordinaryOperationBlocked();
 $('expressionGoalDraft').disabled=disabled;
 let scopeValid=true;try{syncExpressionScope(range())}catch{scopeValid=false}
 $('clearExpressionGoal').disabled=disabled||!$('expressionGoalDraft').value;
 $('useResumedReflection').hidden=!resumeNext;
 $('useResumedReflection').disabled=!scopeValid||!basicPracticeLinkAllowed()||!resumeNext||$('expressionGoalDraft').value===resumeNext;

}
function expressionGoalForRecording(selected){
 syncExpressionScope(selected);
 expressionVersion=nextExpressionGoal($('expressionGoalDraft').value,expressionVersion,()=>({id:crypto.randomUUID(),createdAt:Date.now()}));
 if(expressionVersion)$('expressionGoalStatus').textContent='次の録音の表現目標：'+expressionVersion.text+'（本人が決めた目標）';
 return expressionVersion;
}
function restoreExpressionGoal(goal){
 expressionScope=selectedExpressionScope();expressionVersion=goal??null;$('expressionGoalDraft').value=goal?.text??'';
 $('expressionGoalPanel').open=!!goal;$('expressionGoalStatus').textContent=goal?'保存時の表現目標を復元しました。編集すると次の録音の目標が変わります。':'表現目標はありません。';
}
$('expressionGoalDraft').oninput=()=>{
 $('expressionGoalStatus').textContent=$('expressionGoalDraft').value.trim()?'次の録音でこの目標を記録します。過去の記録は変わりません。':'表現目標なしで録音します。';updateExpressionGoal();
};
$('clearExpressionGoal').onclick=()=>{
 if($('clearExpressionGoal').disabled)return;$('expressionGoalDraft').value='';expressionVersion=null;
 $('expressionGoalStatus').textContent='表現目標なしで録音します。過去の記録は変わりません。';updateExpressionGoal();
};

function acceptReflectionGoal(text,field){
 if(!text||!basicPracticeLinkAllowed())return false;
 if(field.value.trim()&&field.value!==text&&!window.confirm('次の録音の目標を、前回自分で書いた「次に試すこと」に入れ替えますか？ 前の録音と目標は変わりません。'))return false;
 field.value=text;field.dispatchEvent(new Event('input'));return true;
}
$('useResumedReflection').onclick=()=>{
 if($('useResumedReflection').disabled||!acceptReflectionGoal(resumeNext,$('expressionGoalDraft')))return;
 resumeNext=null;$('expressionGoalPanel').open=true;$('expressionGoalStatus').textContent='前回の振り返りを次の目標欄に入れました。録音前に編集できます。過去の記録は変わりません。';
 updateExpressionGoal();$('expressionGoalDraft').scrollIntoView({block:'center'});$('expressionGoalDraft').focus({preventScroll:true});
};

function updatePhrasePicker(){
 const timeline=reference.timeline,phrases=timeline?.phrases??[],panel=$('phrasePickerPanel'),select=$('phrasePicker');
 panel.hidden=!phrases.length;
 if(phrasePickerTimeline!==timeline){
  phrasePickerTimeline=timeline;select.replaceChildren();$('phrasePickerStatus').textContent='';
  const blank=document.createElement('option');blank.value='';blank.textContent='フレーズを選ぶ';select.append(blank);
  const offset=sourceContext().offsetMs;
  for(const p of phrases){
   const el=document.createElement('option');el.value=p.id;el.textContent=p.label+'（'+((offset+p.startMs)/1000).toFixed(3)+'〜'+((offset+p.endMs)/1000).toFixed(3)+'秒）';select.append(el);
  }
 }
 let i=-1;try{const r=range();i=phrases.findIndex(p=>p.startMs===r.clipStartMs&&p.endMs===r.clipEndMs)}catch{}
 const blocked=ordinaryOperationBlocked()||playing||reviewing||!!pitchJob;
 select.value=i<0?'':phrases[i].id;select.disabled=blocked||!phrases.length;
 $('previousPracticePhrase').disabled=blocked||i<=0;$('nextPracticePhrase').disabled=blocked||i<0||i>=phrases.length-1;
}
function showProspectiveRange(selected){
 // Display the selected reference interval; input points may only be restored
 // from a matching strict take. Old recordings are still independently playable.
 rangePreviewActive=true;visualOffset=0;$('compareTake').checked=false;
 const same=takeMatchesView(take,{timeline:reference.timeline,part:reference.selected,scope:selected});
 reference.setTrace(selected,same?take.points:[]);
}
function choosePracticePhrase(id){
 if($('phrasePicker').disabled)return;
 const chosen=reference.timeline?.phrases.find(p=>p.id===id);if(!chosen){updatePhrasePicker();return}
 const selected={clipStartMs:chosen.startMs,clipEndMs:chosen.endMs,loop:$('loop').checked};
 $('rangeStart').value=String(chosen.startMs/1000);$('rangeEnd').value=String(chosen.endMs/1000);
 showProspectiveRange(selected);
 $('shortenForRecording').hidden=true;$('recordRangeNotice').textContent='';
 const max=$('captureGuide').checked&&transport?GUIDE_MAX_SECONDS:15;
 if(chosen.endMs-chosen.startMs>max*1000){
  $('recordRangeNotice').textContent='録音は'+max+'秒以内の範囲を選んでください。フレーズ全体の再生範囲はそのままです。';
  $('shortenForRecording').textContent='開始位置から最大'+max+'秒にする';$('shortenForRecording').hidden=false;
 }
 $('phrasePickerStatus').textContent='「'+chosen.label+'」を選びました。再生・録音はまだ始めていません。';
 controls();
}
$('phrasePicker').onchange=()=>choosePracticePhrase($('phrasePicker').value);
function adjacentPhrase(direction){
 const phrases=reference.timeline?.phrases??[],i=phrases.findIndex(p=>p.id===$('phrasePicker').value),next=phrases[i+direction];
 if(i>=0&&next)choosePracticePhrase(next.id);
}
$('previousPracticePhrase').onclick=()=>{if(!$('previousPracticePhrase').disabled)adjacentPhrase(-1)};
$('nextPracticePhrase').onclick=()=>{if(!$('nextPracticePhrase').disabled)adjacentPhrase(1)};
function basicPracticeLinkAllowed(){
 return !(closing||assets?.busy||recorder?.busy||archiveBusy||nativeActivity()||starting||playing||reviewing||pitchJob);
}
function refreshPreviewControls(){
 const blocked=!basicPracticeLinkAllowed()||previewChecking;
 $('checkPreviewVersion').disabled=blocked;
 $('applyPreviewUpdate').hidden=$('previewUpdateWarning').hidden=!availablePreview;
 $('applyPreviewUpdate').disabled=blocked||!availablePreview;
}
$('checkPreviewVersion').onclick=async()=>{
 if(!basicPracticeLinkAllowed()||previewChecking)return;
 previewChecking=true;availablePreview=null;refreshPreviewControls();
 const status=$('previewUpdateStatus'),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 status.textContent='公開版を確認しています。';
 try{
  // The manifest has a fixed same-origin URL. No media, notes, cookies,
  // filename or user-generated data are written to the request.
  const u=new URL('./preview-version.json',import.meta.url);
  u.searchParams.set('check',String(Date.now()));
  const response=await fetch(u.href,{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
  if(!response.ok)throw Error('manifest unavailable');
  const text=await response.text();
  if(text.length>128)throw Error('manifest invalid');
  const data=JSON.parse(text);
  const version=data?.version;
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==1||typeof version!=='string'||!/^\d{8}-\d{4}-[a-z]$/.test(version))throw Error('manifest invalid');
  if(closing)return;
  if(version>PREVIEW_SCHEMA){availablePreview=version;status.textContent='新しい楽曲練習画面があります。'}
  else if(version===PREVIEW_SCHEMA)status.textContent='現在の画面は最新版です。';
  else status.textContent='公開版を確認できませんでした。今の画面で練習を続けられます。';
 }catch{if(!closing)status.textContent='公開版を確認できませんでした。今の画面で練習を続けられます。'}
 finally{clearTimeout(timer);previewChecking=false;if(!closing)refreshPreviewControls()}
};
$('applyPreviewUpdate').onclick=()=>{
 if(!basicPracticeLinkAllowed()||previewChecking||!availablePreview)return;
 if(!window.confirm('保存していない録音・見本・目標・準備した音源は外れます。保存した履歴は残ります。最新版を開きますか？'))return;
 const u=new URL('./prep.html',import.meta.url);u.searchParams.set('v',availablePreview+'-'+Date.now());window.location.assign(u.href);
};
for(const [link,status] of [['openBasicPractice','openBasicPracticeStatus'],['openBasicPracticeFooter','openBasicPracticeFooterStatus']])$(link).onclick=e=>{
 if(!basicPracticeLinkAllowed()){
  e.preventDefault();$(status).textContent='録音・再生・処理を終えてから基礎練習を開いてください。';return;
 }
 $(status).textContent='基礎練習を別タブで開きます。この画面の録音は残ります。';
};
for(const link of document.querySelectorAll('[data-basic-mode]'))link.onclick=e=>{
 const status=link.closest('.basicPracticeBridge').querySelector('[data-basic-status]');
 if(!basicPracticeLinkAllowed()){e.preventDefault();status.textContent='録音・再生・処理を終えてから基礎練習を開いてください。';return}
 status.textContent='基礎練習を別タブで開きます。終わったら元のタブに戻ってください。';
};


function tick(token){
 if(token!==playToken||!playing)return;
 const p=transport.position();
 if(p.status==='ended'||p.status==='stopped'){
  playing=false;frame=0;releasePlayLease();$('position').textContent='再生終了';reference.position(null);$('playStatus').textContent='この範囲の再生が終わりました。';controls();return;
 }
 if(p.status==='playing'){$('position').textContent=(localOffsetMs!==null?'曲の位置：':'')+((p.songMs+(localOffsetMs??0))/1000).toFixed(2)+'秒'+(p.pass?' / '+(p.pass+1)+'回目':'');reference.position(p.songMs)}
 frame=requestAnimationFrame(()=>tick(token));
}
function waitResume(ctx){
 let timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('音声の準備ができませんでした。')),2000)});
 return Promise.race([ctx.resume(),timeout]).finally(()=>clearTimeout(timer));
}
$('play').onclick=async()=>{
 if(assets?.busy||recorder?.busy||archiveBusy||nativeActivity()||starting||!transport||closing||document.hidden)return;
 let selected;
 try{selected=range()}catch(e){$('playStatus').textContent=e.message;return}
 if(reviewing)stopPlayback('',!!playLease);
 const token=++playToken,wasPlaying=playing;starting=true;controls();
 try{
  if(!playLease){
   const lease=await acquireGuideLease(navigator.locks);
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
 if(assets?.busy||recorder?.busy||archiveBusy||nativeActivity())return;
 if((reference.hasEntries||take||$('expressionGoalDraft').value.trim())&&!window.confirm('音源と今の見本・未保存の録音・入力した目標を外しますか？'))return;
 stopPlayback('');assets?.clear();renderLoaded();$('status').textContent='準備した音源を外しました。';
};
function applyExternalSongLabel(label){
 preparedSongLabel=label;$('externalSongLabel').value=label??'';
 const start=externalOffsetMs/1000,end=(externalOffsetMs+preparedDurationMs)/1000;
 $('readyText').textContent=songLabelText({songLabel:label})+(nativeManualPractice?'長いMP3で選んだ練習範囲：曲の':'別プレイヤーで練習：曲の')+start+'〜'+end+'秒（手動同期の目安）';
}
function prepareExternalRange(start,length,nativeManual=false,songLabel=null){
 if(!Number.isFinite(start)||start<0||start>3600||!Number.isInteger(length)||length<1||length>15)throw TypeError('曲の開始位置と、1〜15秒の長さを確認してください。');
 ensureContext();stopPlayback('');assets.clear();renderLoaded();
 nativeManualPractice=nativeManual;nativeManualSource=nativeManual?nativeFile:null;externalOffsetMs=Math.round(start*1000);preparedDurationMs=length*1000;reference.reset(preparedDurationMs,null,externalOffsetMs);
 $('externalStart').value=String(start);$('externalLength').value=String(length);
 applyExternalSongLabel(songLabel);
 $('externalNotice').hidden=false;$('externalNotice').textContent='下の秒数と音程バーは選んだ区間の先頭を0秒とします。原曲の音程・フレーズは未登録です。';
 $('mixNote').hidden=true;
 $('shortenForRecording').hidden=true;$('recordRangeNotice').textContent='';
 $('rangeStart').max=$('rangeEnd').max=String(length);$('rangeStart').value='0';$('rangeEnd').value=String(length);$('loop').checked=false;
 $('status').textContent=nativeManual?'MP3の参考区間を準備しました。先に試聴してから、下の録音ボタンで声を録音できます。':'練習区間を準備しました。別のプレイヤーで曲を聞き、下の録音ボタンを使用できます。';
 controls();
}
function nativeOtherBusy(){return closing||!!assets?.busy||!!recorder?.busy||archiveBusy||starting||playing||reviewing||!!pitchJob}
function nativeRange(){
 const startText=$('nativeMp3Start').value.trim(),lengthText=$('nativeMp3Length').value.trim(),start=Math.round(Number(startText)*1000)/1000,length=Number(lengthText),source=nativePlayer?.current;
 if(!source||!startText||!lengthText||!Number.isFinite(start)||start<0||!Number.isInteger(length)||length<1||length>15||start+length>source.duration)
  throw Error('曲の位置と長さを確認してください（1〜15秒、音源の長さ以内）。');
 return {start,length};
}
// A new successful file selection gets a new identity, even for the
// same name. Keep only a tiny session token in the recording result.
function nativeGuideSourceAvailable(chosen=nativeGuideResult){
 const source=nativePlayer?.current;
 return !!(chosen?.sourceId&&chosen.sourceId===nativeSourceId&&nativeFile&&source&&
  Number.isFinite(chosen.requestedStart)&&Number.isFinite(chosen.requestedEnd)&&
  chosen.requestedStart>=0&&chosen.requestedEnd>chosen.requestedStart&&chosen.requestedEnd<=source.duration);
}
function updateNativeControls(){
 const source=nativePlayer?.current,busy=nativeActivity(),blocked=nativeOtherBusy()||busy;
 $('nativeMp3Ready').hidden=!source;
 $('nativeMp3File').disabled=blocked;$('loadNativeMp3').disabled=blocked||!$('nativeMp3File').files?.length;
 for(const id of ['nativeMp3Start','nativeMp3Length','playNativeMp3','applyNativeMp3','clearNativeMp3'])$(id).disabled=blocked||!source;
 $('nativeRefFile').disabled=blocked||!source;
 $('loadNativeRef').disabled=blocked||!source||!$('nativeRefFile').files?.length;
 $('clearNativeRef').disabled=blocked||!nativeRef;
 $('editNativeRef').disabled=blocked||!source;updateNativeBridgeControls();
 const previewBusy=nativePending||!!nativePlayer?.busy||!!nativePlayer?.playing;
 $('stopNativeMp3').hidden=!previewBusy;$('stopNativeMp3').disabled=!previewBusy;
 $('startNativeGuide').disabled=$('nativeGuideGoalDraft').disabled=blocked||!source||!nativeFile;
 $('useNativeResumedReflection').hidden=!nativeResumeNext;
 $('useNativeResumedReflection').disabled=blocked||!source||!nativeFile||!nativeResumeNext||$('nativeGuideGoalDraft').value===nativeResumeNext;

 $('cancelNativeGuide').hidden=!nativeGuidePending;$('cancelNativeGuide').disabled=!nativeGuidePending||nativeGuideCancelled;
 $('nativeGuideResult').hidden=!nativeGuideResult;
 $('listenNativeGuide').disabled=$('saveNativeGuide').disabled=$('clearNativeGuide').disabled=$('nextNativePractice').disabled=blocked||!nativeGuideResult;
 const sameSource=nativeGuideSourceAvailable();
 $('listenNativeGuideSource').hidden=$('nativeGuideSourceNote').hidden=!sameSource;
 $('listenNativeGuideSource').disabled=blocked||!sameSource;
 $('stopNativeGuideListen').disabled=!(reviewing&&reviewKind==='native-guide')&&!(nativeSourceReview&&previewBusy);
 $('nativeGuideResultInfo').textContent=nativeGuideResult?nativeGuideResult.name+'｜曲の'+nativeGuideResult.requestedStart.toFixed(2)+'〜'+nativeGuideResult.requestedEnd.toFixed(2)+'秒（参考位置）・声の録音 '+nativeGuideResult.buffer.duration.toFixed(2)+'秒':'';
 $('nativeGuideResultRef').textContent=nativeGuideResult?.referenceJson?'録音時の登録見本あり（曲との一致は自分で確認）':'録音時の登録見本なし';
 $('nativeGuideResultGoal').textContent=nativeGuideResult?.goal?'録音時の表現目標：'+nativeGuideResult.goal.text:'録音時の表現目標なし';
 $('nativeMp3Info').textContent=source?source.name+'・'+source.duration.toFixed(2)+'秒（試聴用）':'';
 nativeHistoryView?.controls();nativePitchView?.controls();nativeArchivePitchView?.controls();updateNativeArchiveObserveControls(blocked);
}
function nativeStatus(message){$('nativeMp3Status').textContent=message}
function currentNativeEditorReference(){
 if(!nativeManualPractice||!nativeFile||nativeManualSource!==nativeFile||!reference.timeline)return null;
 let r;try{r=nativeRange()}catch{return null}
 const data={...sourceContext(),timeline:reference.timeline,selectedPart:reference.selected};
 if(data.kind!=='external'||data.offsetMs!==Math.round(r.start*1000)||data.durationMs!==r.length*1000)return null;
 return data;
}
function updateNativeBridgeControls(){
 const data=currentNativeEditorReference();
 $('nativeRefReturnPanel').hidden=!data;
 $('returnNativeRef').disabled=!data||nativeActivity()||nativeOtherBusy()||!matchesNativeReference(data,data?{start:data.offsetMs/1000,length:data.durationMs/1000}:null);
}
function applyNativeReferenceData(data){
 nativeRefToken++;nativeRef=data;nativeRefView.render(data);$('nativeRefDisplay').hidden=false;
 $('nativeRefStatus').textContent='見本を表示しました。曲との一致は自分で確認してください。';updateNativeControls();
}
$('returnNativeRef').onclick=()=>{
 if($('returnNativeRef').disabled||nativeActivity()||nativeOtherBusy())return;
 const data=currentNativeEditorReference();if(!data||!matchesNativeReference(data,nativeRange()))return;
 // Copy the validated manual timeline, not its mutable editor or any recording.
 if(!window.confirm('今のMP3の同じ区間の見本として表示しますか？ 元の録音と通常練習の見本は残ります。')){$('nativeRefReturnStatus').textContent='変更しませんでした。';return}
 applyNativeReferenceData(data);$('nativeRefReturnStatus').textContent='MP3練習に見本を表示しました。';
 $('nativeMp3Setup').open=true;$('nativeRefSetup').open=true;$('nativeRefSetup').scrollIntoView({block:'start'});$('nativeRefSetup').querySelector('summary').focus({preventScroll:true});
};
function clearNativeReference(message=''){
 nativeRefToken++;nativeRef=null;nativeRefView.render(null);$('nativeRefDisplay').hidden=true;$('nativeRefFile').value='';
 $('nativeRefStatus').textContent=message;
}
function resetNativeReference(){
 clearNativeReference(nativeRef?'MP3または練習範囲が変わったため、見本を外しました。':'');
}
$('nativeRefFile').onchange=()=>{nativeRefToken++;$('nativeRefStatus').textContent='選んだ見本を読み込めます。';updateNativeControls()};
$('loadNativeRef').onclick=async()=>{
 if($('loadNativeRef').disabled||nativeActivity()||nativeOtherBusy())return;
 const file=$('nativeRefFile').files?.[0],source=nativeFile,token=++nativeRefToken;
 let r;try{
  r=nativeRange();
  if(!file||file.size<1||file.size>REFERENCE_LIMIT)throw Error('128KiB以内の見本JSONを選んでください。');
  const data=readReferenceBackup(await file.arrayBuffer());
  if(token!==nativeRefToken||source!==nativeFile||closing)return;
  if(nativeActivity()||nativeOtherBusy()||!matchesNativeReference(data,nativeRange())||!matchesNativeReference(data,r))
   throw Error('現在の曲の範囲に対応する見本を選んでください（見本：曲の'+(data.offsetMs/1000)+'〜'+((data.offsetMs+data.durationMs)/1000)+'秒）。');
  if(!window.confirm('現在のMP3と選んだ区間に対応する見本か確認してください。見本の表示だけを変更します。録音は変わりません。')){$('nativeRefStatus').textContent='読み込みを中止しました。';return}
  applyNativeReferenceData(data);
 }catch(e){if(token===nativeRefToken&&!closing)$('nativeRefStatus').textContent=(e?.message??'見本を読み込めませんでした。')+' 前の見本は残ります。'}
};
$('clearNativeRef').onclick=()=>{if($('clearNativeRef').disabled)return;clearNativeReference('見本を外しました。録音は残っています。');updateNativeControls()};
function resetNativeGoal(){
 const had=!!$('nativeGuideGoalDraft').value.trim();
 $('nativeGuideGoalDraft').value='';nativeGoalVersion=null;nativeResumeNext=null;
 $('nativeGuideGoalNotice').textContent=had?'練習範囲またはMP3が変わったため、次の目標を空にしました。以前の録音の目標は残ります。':'';
}
for(const id of ['nativeMp3Start','nativeMp3Length'])$(id).oninput=()=>{if(!nativeActivity()&&!nativeOtherBusy()){resetNativeGoal();resetNativeReference();updateNativeControls()}};
$('nativeGuideGoalDraft').oninput=()=>{$('nativeGuideGoalNotice').textContent='次の録音に残す目標です。採点はしません。'+(nativeResumeNext?' 前回自分で書いた次に試すこと：'+nativeResumeNext:'');updateNativeControls()};
$('useNativeResumedReflection').onclick=()=>{
 if($('useNativeResumedReflection').disabled||!acceptReflectionGoal(nativeResumeNext,$('nativeGuideGoalDraft')))return;
 nativeResumeNext=null;$('nativeGuideGoalNotice').textContent='前回の振り返りを次の目標欄に入れました。録音前に編集できます。過去の記録は変わりません。';updateNativeControls();$('nativeGuideGoalDraft').focus({preventScroll:true});
};


function getNativePlayer(){
 return nativePlayer??=createNativeMp3Preview({onState(state,detail){
  if(closing)return;
  if(state!=='playing'||nativeSourceReview)nativeRefView.position(null);
  if(nativeSourceReview){
   const message=state==='playing'?'録音時の曲の範囲を再生中（参考位置）。':state==='ended'?'録音時の曲の範囲の再生終了。':state==='hidden'?'画面を離れたため曲の聴取を止めました。':state==='timeout'||state==='error'?'曲の再生を確認できなかったため止めました。':'曲の聴取を止めました。';
   $('nativeGuideResultStatus').textContent=message;
   if(state!=='playing')nativeSourceReview=false;
   controls();return;
  }
  if(state==='playing')nativeStatus('試聴中（曲の位置は目安）。いつでも止められます。');
  else if(state==='ended')nativeStatus('この部分の試聴が終わりました。');
  else if(state==='hidden')nativeStatus('画面を離れたため試聴を止めました。');
  else if(state==='timeout')nativeStatus('再生を確認できなかったため止めました。');
  controls();
 },onPosition(seconds){if(!closing&&nativeRef&&!nativeSourceReview)nativeRefView.position(seconds)}});
}
$('nativeMp3File').onchange=updateNativeControls;
$('loadNativeMp3').onclick=async()=>{
 if($('loadNativeMp3').disabled||nativeActivity()||nativeOtherBusy())return;
 const file=$('nativeMp3File').files?.[0];if(!file)return;
 nativePending=true;nativeCancelled=false;nativeStatus('MP3の長さを調べています。');controls();
 try{
  const info=await getNativePlayer().prepare(file);
  if(closing)return;
  nativeFile=file;nativeSourceId={};resetNativeGoal();resetNativeReference();
  $('nativeMp3Start').value='0';$('nativeMp3Start').max=String(Math.floor(info.duration*1000)/1000);
  $('nativeMp3Length').value=String(Math.min(10,Math.floor(info.duration)));
  nativeStatus('MP3の準備ができました。聞く部分の位置と長さを選んでください。');
 }catch(e){if(!closing)nativeStatus(nativeCancelled?'準備を中止しました。前の準備は残っています。':'MP3を準備できませんでした。前の準備は残っています。'+(e?.message??''))}
 finally{nativePending=false;if(!closing)controls()}
};
async function startNativePreview(start,end,fromResult=false){
 if(nativeActivity()||nativeOtherBusy()||!nativePlayer)return;
 const status=fromResult?message=>{$('nativeGuideResultStatus').textContent=message}:nativeStatus;
 nativePending=true;nativeCancelled=false;nativeSourceReview=fromResult;
 status(fromResult?'録音時の曲の範囲を準備しています。':'試聴を準備しています。');controls();
 try{await nativePlayer.play(start,end)}
 catch(e){if(!closing)status(nativeCancelled?'試聴を止めました。':'再生できませんでした。もう一度ボタンを押してみてください。'+(e?.message??''))}
 finally{nativePending=false;if(!nativePlayer?.playing)nativeSourceReview=false;if(!closing)controls()}
}
$('playNativeMp3').onclick=()=>{
 if($('playNativeMp3').disabled||nativeActivity()||nativeOtherBusy())return;
 let r;try{r=nativeRange()}catch(e){nativeStatus(e.message);return}
 return startNativePreview(r.start,r.start+r.length);
};
function stopNativePreview(){
 if(!nativePending&&!nativePlayer?.busy&&!nativePlayer?.playing)return;
 const fromResult=nativeSourceReview;nativeCancelled=true;nativePlayer?.stop();nativeSourceReview=false;
 if(fromResult)$('nativeGuideResultStatus').textContent='曲の聴取を止めました。';else nativeStatus('試聴・準備を止めました。');
 controls();
}
$('stopNativeMp3').onclick=stopNativePreview;
$('clearNativeMp3').onclick=()=>{if(nativeActivity()||nativeOtherBusy())return;nativePlayer?.close();nativePlayer=null;nativeFile=null;nativeSourceId=null;resetNativeGoal();resetNativeReference();$('nativeMp3File').value='';nativeStatus('MP3を外しました。現在の練習や録音は残っています。');controls()};
function openNativeManual(edit=false){
 if($('applyNativeMp3').disabled||nativeActivity()||nativeOtherBusy())return;
 let r;try{r=nativeRange()}catch(e){nativeStatus(e.message);return}
 if(edit&&currentNativeEditorReference()){
  $('referenceEditor').open=true;$('referenceEditor').scrollIntoView({block:'start'});$('referenceEditor').querySelector('summary').focus({preventScroll:true});return;
 }
 if((reference.hasEntries||take||$('expressionGoalDraft').value.trim())&&!window.confirm('練習区間を入れ替えると、今の見本・未保存の録音・入力した目標は外れます。入れ替えますか？'))return;
 const data=matchesNativeReference(nativeRef,r)?nativeRef:null;
 try{
  // Keep the local file name only as a visible history label. It is not a
  // source identifier; the editor bridge still requires the actual File.
  prepareExternalRange(r.start,r.length,true,nativeSourceLabel(nativeFile.name.replace(/[\u0080-\u009f]/g,' '),80));
  if(data){reference.restorePrepared(data);$('externalNotice').textContent='MP3練習で表示した見本をコピーしました。音源と時刻の一致は自分で確認してください。'}
  $('nativeRefReturnStatus').textContent='';nativeStatus('練習範囲を準備しました。録音と同時にMP3は鳴りません。');
  if(edit){$('referenceEditor').open=true;$('referenceEditor').scrollIntoView({block:'start'});$('referenceEditor').querySelector('summary').focus({preventScroll:true})}
  else $('playHeading').scrollIntoView({block:'start'});
 }
 catch{nativeStatus('練習範囲を準備できませんでした。')}
}
$('applyNativeMp3').onclick=()=>openNativeManual();
$('editNativeRef').onclick=()=>openNativeManual(true);
let nativeLiveRows=[];
function resetNativeGuideLive(){
 nativeLiveRows=[];renderNativeLiveTrace($('nativeGuideLiveChart'),nativeLiveRows);
 $('nativeGuideLive').hidden=true;$('nativeGuidePitch').textContent='入力音程：—';$('nativeGuideLevel').value=0;
 $('nativeGuideLevelText').textContent='未測定';$('nativeGuidePosition').textContent='';
}
function getNativeGuide(){
 return nativeGuide??=createNativeGuideCapture({
  onState(state){
   if(closing)return;
   $('nativeGuideStatus').textContent=state==='preparing'?'指定した区間を準備しています。':state==='permission'?'マイクを準備しています。':state==='recording'?'録音中・MP3再生中（参考位置）。':'録音を確認しています。';
   if(state!=='recording'){resetNativeGuideLive();nativeRefView.position(null)}
   else $('nativeGuideLive').hidden=false;
  },
  onObservation({hz,level,elapsedMs,mediaPosition}){
   if(closing||!nativeGuidePending||nativeGuideCancelled||$('nativeGuideLive').hidden)return;
   if(nativeRef)nativeRefView.position(mediaPosition);
   const next=appendNativeLivePoint(nativeLiveRows,elapsedMs,hz);
   if(next!==nativeLiveRows){nativeLiveRows=next;renderNativeLiveTrace($('nativeGuideLiveChart'),nativeLiveRows)}
   const m=Number.isFinite(hz)?Math.round(69+12*Math.log2(hz/440)):null;
   $('nativeGuidePitch').textContent=m!==null&&m>=0&&m<=127?'入力音程：'+noteName(m)+'（'+hz.toFixed(1)+' Hz）':'入力音程：測れません';
   $('nativeGuideLevel').value=level.percent;
   $('nativeGuideLevelText').textContent=level.db.toFixed(0)+' dBFS・'+(level.rms<.00001?'ほぼ無音':level.rms<.005?'入力が小さい':'入力あり');
   $('nativeGuidePosition').textContent='録音の経過：約'+(elapsedMs/1000).toFixed(1)+'秒｜曲の参考位置：'+mediaPosition.toFixed(2)+'秒';
  }
 });
}
$('startNativeGuide').onclick=async()=>{
 if($('startNativeGuide').disabled||nativeActivity()||nativeOtherBusy()||!nativeFile)return;
 let range,goal,referenceJson;try{range=nativeRange();if(range.length>10)throw Error('聞きながら録音する場合は、1〜10秒を選んでください。');goal=nextExpressionGoal($('nativeGuideGoalDraft').value,nativeGoalVersion,()=>({id:crypto.randomUUID(),createdAt:Date.now()}));if(nativeRef)referenceJson=nativeReferenceSnapshot(nativeRef,range)}
 catch(e){$('nativeGuideStatus').textContent=e.message;return}
 if(nativeGuideResult&&!window.confirm('今の試用録音は、新しい録音が成功したときだけ入れ替わります。録音を始めますか？'))return;
 const source=nativeFile,sourceId=nativeSourceId,id=crypto.randomUUID(),recordedAt=Date.now();nativeGoalVersion=goal;nativeGuidePending=true;nativeGuideCancelled=false;resetNativeGuideLive();controls();
 try{
  const result=await getNativeGuide().start(source,range.start,range.start+range.length);
  if(closing)return;
  nativeGuideResult={...result,name:source.name,sourceId,id,recordedAt,...(goal?{goal}:{}),...(referenceJson?{referenceJson}:{})};
  $('nativeGuideStatus').textContent='録音が終わりました。下の結果から聞き直せます。';
  $('nativeGuideResultStatus').textContent='ここで練習を終えて大丈夫です。';
 }catch(e){
  if(!closing)$('nativeGuideStatus').textContent=(nativeGuideCancelled?'録音を中止しました。':e?.name==='NotAllowedError'?'マイクまたは音源の再生が許可されませんでした。':'音源の再生と録音を確認できませんでした。')+' 前の録音は残っています。先に試聴してから通常録音することもできます。';
 }finally{nativeGuidePending=false;resetNativeGuideLive();nativeRefView.position(null);if(!closing)controls()}
};
$('cancelNativeGuide').onclick=()=>{
 if(!nativeGuidePending)return;nativeGuideCancelled=true;resetNativeGuideLive();nativeRefView.position(null);nativeGuide?.cancel();controls();
};
$('listenNativeGuide').onclick=()=>{
 const chosen=nativeGuideResult;if(!chosen||$('listenNativeGuide').disabled||nativeActivity()||nativeOtherBusy())return;
 try{ensureContext();return listenBuffer(chosen.buffer,'試用録音',$('nativeGuideResultStatus'),'native-guide',()=>nativeGuideResult===chosen)}
 catch{$('nativeGuideResultStatus').textContent='録音を再生できませんでした。'}
};
$('listenNativeGuideSource').onclick=()=>{
 const chosen=nativeGuideResult;
 if($('listenNativeGuideSource').disabled||!nativeGuideSourceAvailable(chosen))return;
 return startNativePreview(chosen.requestedStart,chosen.requestedEnd,true);
};
$('stopNativeGuideListen').onclick=()=>{if(nativeSourceReview)stopNativePreview();else if(reviewKind==='native-guide')stopPlayback('')};
$('saveNativeGuide').onclick=()=>{
 const chosen=nativeGuideResult;if(!chosen||$('saveNativeGuide').disabled||nativeActivity()||nativeOtherBusy())return;
 try{downloadBytes(chosen.blob,chosen.blob.type||'audio/webm','vocal-analyzer-native-guide.webm');$('nativeGuideResultStatus').textContent='WebMのダウンロードを開始しました。'}
 catch{$('nativeGuideResultStatus').textContent='録音を保存できませんでした。'}
};
$('clearNativeGuide').onclick=()=>{
 if(!nativeGuideResult||$('clearNativeGuide').disabled||nativeActivity()||nativeOtherBusy())return;
 if(!window.confirm('この試用録音を外しますか？'))return;
 nativeGuideResult=null;$('nativeGuideResultStatus').textContent='';$('nativeGuideStatus').textContent='試用録音を外しました。';controls();
};
$('prepareExternal').onclick=()=>{
 if(assets?.busy||recorder?.busy||archiveBusy||nativeActivity()||closing)return;
 const startText=$('externalStart').value.trim(),lengthText=$('externalLength').value.trim();
 const start=Number(startText),length=Number(lengthText);
 if(!startText||!lengthText||!Number.isFinite(start)||start<0||start>3600||!Number.isInteger(length)||length<1||length>15){$('status').textContent='曲の開始位置と、1〜15秒の長さを確認してください。';return}
 let songLabel;try{songLabel=externalSongLabel($('externalSongLabel').value)}catch(e){$('status').textContent=e.message;return}
 if((reference.hasEntries||take||$('expressionGoalDraft').value.trim())&&!window.confirm('練習区間を入れ替えると、今の見本・未保存の録音・入力した目標は外れます。入れ替えますか？'))return;
 try{prepareExternalRange(start,length,false,songLabel)}catch{$('status').textContent='練習区間を準備できませんでした。'}
};
$('recordSong').onclick=()=>{
 if(assets?.busy||recorder?.busy||archiveBusy||nativeActivity()||closing||!preparedDurationMs)return;
 let selected;const guided=!!transport&&$('captureGuide').checked;
 try{selected=range();if(guided&&(selected.clipEndMs-selected.clipStartMs<500||selected.clipEndMs-selected.clipStartMs>GUIDE_MAX_SECONDS*1000))throw Error('同時再生の試用は0.5〜14秒の範囲を選んでください。');if(selected.clipEndMs-selected.clipStartMs>15000)throw Error('録音する範囲は15秒以内にしてください。')}catch(e){$('recordStatus').textContent=e.message;return}
 let goal;try{goal=expressionGoalForRecording(selected)}catch(e){$('recordStatus').textContent=e.message;return}
 cancelPitchJob();const held=playLease;stopPlayback('',!!held);if(held)playLease=null;
 pendingTake={range:selected,goal,voiceSource:externalOffsetMs===null?availableVoiceTrack():null,songLabel:preparedSongLabel,timeline:reference.timeline,guided,playbackVolumes:guided?Array.from($('tracks').querySelectorAll('input[data-track-id]'),el=>({id:el.dataset.trackId,volume:Number(el.value)})):[],previousRange:reference.scope,previousPoints:reference.trace,previousOffset:visualOffset,previousRangePreview:rangePreviewActive};
 recorder.start({...selected,partId:reference.selected,manualStart:$('manualRecordStart').checked,guided},held);
};
$('cancelRecord').onclick=()=>recorder?.cancel();
$('confirmRecord').onclick=()=>recorder?.confirmStart();
function pitchCounts(result,subject='録音全体',edge='録音の端'){
 const c=result.counts,total=result.rows.length;
 return subject+'の測定点 '+c.detected+' / '+total+'（'+(100*c.detected/total).toFixed(0)+'%）。測れなかった点：'+edge+' '+c.edge+'、入力が小さい '+c.below_gate+'、音程が不確か '+c.uncertain+'。歌った割合や歌の上手さではありません。';
}
function showRecordedPitch(){
 $('recordedPitchHelp').textContent=isGuideTake(take)?'音源同時再生の試用録音そのものを約0.01秒ごとに調べます。'+(take.buffer.numberOfChannels>1?'音程分析は録音の片側のチャンネルです。':'')+'曲との時刻対応が未確認なので見本バーは表示しません。空白は測れなかった部分。採点はしません。':'今回の録音を約0.01秒ごとの音程推定で調べます。黄線は推定音程、破線は録音時に登録されていた見本の音です。空白は測れなかった部分。曲との時刻のずれや、マイクに入った他の音は確認できないため、採点には使いません。';
 const result=take?.analysis??null,chart=$('recordedPitchChart'),status=$('recordedPitchStatus'),counts=$('recordedPitchCounts');
 chart.toggleAttribute('hidden',!result);counts.hidden=!result;
 if(!canOverlayRecordedPitch(take,previousTake))offlineCompareEnabled=false;
 const previous=offlineCompareEnabled?previousTake.analysis:null;
 renderRecordedPitch(chart,result,take,previous);
 $('recordedPreviousCounts').hidden=!previous;
 $('recordedPreviousCounts').textContent=previous?'前回：'+pitchCounts(previous):'';
 if(!result){$('recordedCompareStatus').textContent='';}
 else if(previous){$('recordedCompareStatus').textContent='2回の観測音程を参考表示しています。前回は紫、今回は黄。上達や歌唱力は判定しません。';}
 else if(sameRecordedPitchTake(take,previousTake))$('recordedCompareStatus').textContent='同じ録音条件の2回を参考表示できます。';
 if(!result){status.textContent='録音後に調べられます。';counts.textContent='';return}
 status.textContent=result.counts.detected?'録音後の音程を調べました。':'今回は音程を十分に測れませんでした。';
 redrawRecordedClip();counts.textContent=pitchCounts(result);
}
function cancelPitchJob(show=true){
 if(!pitchJob)return;
 const j=pitchJob;pitchJob=null;clearTimeout(j.timer);j.worker.terminate();
 if(show&&!closing){j.status.textContent='解析を中止しました。'+(['voice-reference','source-observation'].includes(j.kind)?'音源・見本・録音は残っています。':'録音は残っています。');controls()}
}
function startPitchJob({pcm,sampleRate,kind,status,valid,onResult}){
 cancelPitchJob();
 const sourceKind=['voice-reference','source-observation'].includes(kind),subject=sourceKind?'歌声音源':'録音',retained=sourceKind?'音源・見本・録音は残っています。':'録音は残っています。';
 let worker=null;
 try{
  worker=new Worker(new URL('./recorded-pitch-worker.mjs?v=20270102-1430-a',import.meta.url),{type:'module'});
  const j={worker,kind,status,timer:null};pitchJob=j;
  function fail(){if(pitchJob!==j)return;cancelPitchJob(false);if(!closing&&valid()){status.textContent='解析できませんでした。'+retained;controls()}}
  j.timer=setTimeout(fail,30000);
  worker.onerror=fail;worker.onmessage=e=>{
   if(pitchJob!==j||closing)return;
   if(!valid()){cancelPitchJob(false);controls();return}
   const m=e.data;
   if(m?.type==='progress'){status.textContent=subject+'を調べています '+m.percent+'%';return}
   if(m?.type!=='result'||!m.result?.rows?.length){fail();return}
   try{cancelPitchJob(false);onResult(m.result);controls()}
   catch{status.textContent='解析結果を表示できませんでした。'+retained;controls()}
  };
  worker.postMessage({pcm,sampleRate},[pcm.buffer]);status.textContent=subject+'を調べています。';controls();
 }catch{worker?.terminate();cancelPitchJob(false);status.textContent='この端末では解析できませんでした。'+retained;controls()}
}
function makeNativePitchView(ids,getOwner,jobKind,clipKind,ownerChanged){
 const elements=Object.fromEntries(Object.entries(ids).map(([key,id])=>[key,$(id)]));
 return createNativePitchObservation({elements,getOwner,blocked:()=>nativeActivity()||nativeOtherBusy(),
  working:()=>pitchJob?.kind===jobKind,playing:()=>reviewing&&reviewKind===clipKind,countsText:pitchCounts,ownerChanged,
  analyze(chosen,status,onResult){
   const pcm=chosen.buffer.getChannelData(0).slice();
   startPitchJob({pcm,sampleRate:chosen.buffer.sampleRate,kind:jobKind,status,valid:()=>getOwner()===chosen,onResult});
  },
  cancel:()=>cancelPitchJob(),stop:()=>stopPlayback(''),
  listen(chosen,status,clip){ensureContext();return listenBuffer(chosen.buffer,'選んだ部分',status,clipKind,()=>getOwner()===chosen,clip)}
 });
}
function updateNativeArchiveObserveControls(blocked){
 const selected=nativeArchiveObserved,current=nativeGuideResult;
 $('nativeArchiveObservePanel').hidden=!selected;
 $('nativeArchiveObserveListen').disabled=blocked||!selected;
 $('nativeArchiveCompareListen').disabled=blocked||!selected||!current||current.id===selected.metadata.id;
 $('nativeArchiveObserveStop').disabled=!reviewing||!['native-observed','native-compare-current','native-saved-clip'].includes(reviewKind);
 $('nativeArchiveObserveClose').disabled=blocked||!selected;
 $('nativeArchiveCompareName').textContent=!current?'今回の試用録音はまだありません。':current.id===selected?.metadata.id?'今回と同じ録音です。別の録音を選ぶと聴き比べできます。':'今回：'+current.name+'｜曲の'+current.requestedStart.toFixed(2)+'〜'+current.requestedEnd.toFixed(2)+'秒（参考位置）'+(current.goal?'｜表現目標：'+current.goal.text:'');
}
function openNativeArchiveObservation(metadata,buffer){
 nativeArchiveObserved={metadata,buffer};$('nativeArchiveObserveName').textContent=metadata.label+'｜'+metadata.sourceName+'｜曲の'+(metadata.requestedStartMs/1000).toFixed(2)+'〜'+(metadata.requestedEndMs/1000).toFixed(2)+'秒（参考位置）'+(metadata.goal?'｜表現目標：'+metadata.goal.text:'');
 $('nativeArchiveObserveStatus').textContent='保存した録音を開きました。自動再生はしません。';
 controls();$('nativeArchiveObservePanel').scrollIntoView({block:'start'});
}
function closeNativeArchiveObservation(){
 nativeArchiveObserved=null;$('nativeArchiveObserveName').textContent=$('nativeArchiveObserveStatus').textContent='';controls();
}
function pruneNativeArchiveObservation(rows){
 if(nativeArchiveObserved&&!rows.some(row=>row.id===nativeArchiveObserved.metadata.id))closeNativeArchiveObservation();
}
$('nativeArchiveObserveClose').onclick=()=>{if(!$('nativeArchiveObserveClose').disabled)closeNativeArchiveObservation()};
$('nativeArchiveObserveStop').onclick=()=>{if(['native-observed','native-compare-current','native-saved-clip'].includes(reviewKind))stopPlayback('')};
$('nativeArchiveObserveListen').onclick=()=>{
 const chosen=nativeArchiveObserved,status=$('nativeArchiveObserveStatus');if(!chosen||nativeActivity()||nativeOtherBusy())return;
 try{ensureContext();return listenBuffer(chosen.buffer,'保存した試用録音',status,'native-observed',()=>nativeArchiveObserved===chosen)}
 catch{status.textContent='録音を再生できませんでした。'}
};
$('nativeArchiveCompareListen').onclick=()=>{
 const chosen=nativeGuideResult,reference=nativeArchiveObserved,status=$('nativeArchiveObserveStatus');
 if(!chosen||!reference||chosen.id===reference.metadata.id||nativeActivity()||nativeOtherBusy())return;
 try{ensureContext();return listenBuffer(chosen.buffer,'今回の試用録音',status,'native-compare-current',()=>nativeGuideResult===chosen&&nativeArchiveObserved===reference)}
 catch{status.textContent='録音を再生できませんでした。'}
};
function availableVoiceTrack(){
 return !demoActive&&assets?.current.tracks.find(t=>t.id==='vocal')||null;
}
// Keep a session-only source identity, not a filename or inferred singer.
function sourceVoiceForTake(chosen){
 const track=availableVoiceTrack();
 return chosen?.voiceSource&&track===chosen.voiceSource&&externalOffsetMs===null&&
  ['local','local-window'].includes(chosen.kind)&&chosen.offsetMs===sourceContext().offsetMs&&
  chosen.range.clipStartMs>=0&&chosen.range.clipEndMs>chosen.range.clipStartMs&&
  chosen.range.clipEndMs<=track.buffer.duration*1000?track:null;
}
// Observe only the exact supplied voice track retained by this current take.
function clearTakeSourcePitch(message=''){
 $('takeSourcePitchStatus').textContent=message;
 $('takeSourcePitchRange').textContent=$('takeSourcePitchCounts').textContent='';
 $('takeSourcePitchChart').hidden=true;renderRecordedPitch($('takeSourcePitchChart'),null,null);
}
function updateTakeSourcePitchControls(){
 const track=sourceVoiceForTake(take),available=!!track&&take.range.clipEndMs-take.range.clipStartMs>=500;
 const owner=available?take:null,working=pitchJob?.kind==='source-observation';
 if(sourcePitchOwner!==owner){
  if(working)cancelPitchJob(false);
  sourcePitchOwner=owner;$('takeSourcePitchPanel').open=false;$('takeSourcePitchConfirm').checked=false;
  $('takeSourcePitchChannel').value='0';clearTakeSourcePitch();
 }
 $('takeSourcePitchPanel').hidden=!available;
 $('takeSourcePitchChannel').options[1].disabled=track?.buffer.numberOfChannels!==2;
 if(track?.buffer.numberOfChannels!==2)$('takeSourcePitchChannel').value='0';
 const blocked=ordinaryOperationBlocked()||playing||reviewing||!!pitchJob;
 $('takeSourcePitchConfirm').disabled=$('takeSourcePitchChannel').disabled=blocked||!available;
 $('analyzeTakeSourcePitch').disabled=blocked||!available||!$('takeSourcePitchConfirm').checked;
 $('cancelTakeSourcePitch').disabled=pitchJob?.kind!=='source-observation';
}
for(const id of ['takeSourcePitchConfirm','takeSourcePitchChannel'])$(id).onchange=()=>{
 clearTakeSourcePitch();updateTakeSourcePitchControls();
};
$('analyzeTakeSourcePitch').onclick=()=>{
 if($('analyzeTakeSourcePitch').disabled)return;
 const chosen=take,track=sourceVoiceForTake(chosen),channel=Number($('takeSourcePitchChannel').value);
 if(!track||sourcePitchOwner!==chosen)return;
 clearTakeSourcePitch();
 try{
  const win=referenceSampleWindow(track.buffer,channel,chosen.range);
  startPitchJob({pcm:win.pcm,sampleRate:win.sampleRate,kind:'source-observation',status:$('takeSourcePitchStatus'),
   valid:()=>take===chosen&&sourcePitchOwner===chosen&&sourceVoiceForTake(chosen)===track&&
    $('takeSourcePitchConfirm').checked&&Number($('takeSourcePitchChannel').value)===channel,
   onResult(result){
    const from=chosen.offsetMs+win.sampleStartMs,to=from+result.durationMs;
    const chart=$('takeSourcePitchChart');renderRecordedPitch(chart,result,null);chart.hidden=false;
    $('takeSourcePitchRange').textContent='歌声音源の範囲：'+(from/1000).toFixed(3)+'〜'+(to/1000).toFixed(3)+'秒（参考位置）。自分の録音とは別時刻。';
    $('takeSourcePitchCounts').textContent=pitchCounts(result,'音源の選んだ範囲','音源の範囲の端');
    $('takeSourcePitchStatus').textContent=result.counts.detected?'歌声音源の推定音程を調べました。':'今回は歌声音源の音程を十分に測れませんでした。';
   }});
 }catch{$('takeSourcePitchStatus').textContent='歌声音源の範囲を確認してください。録音・見本は残っています。';controls()}
};
$('cancelTakeSourcePitch').onclick=()=>{if(pitchJob?.kind==='source-observation')cancelPitchJob()};
function clearVoiceCandidate(message){
 voiceCandidate=null;$('voiceCandidateRows').replaceChildren();$('voiceCandidateStatus').textContent=message;
 $('voiceObservationPanel').hidden=true;$('voiceObservationPanel').open=false;
 $('voiceObservationRange').textContent=$('voiceObservationCounts').textContent='';
 renderRecordedPitch($('voiceObservationChart'),null,null);
}
function voiceCandidateMatches(c){
 if(!c||assets?.current!==c.snapshot||reference.timeline!==c.timeline||
    !$('voiceCandidateConfirm').checked||Number($('voiceCandidateChannel').value)!==c.channel||$('voiceCandidatePart').value!==c.part)return false;
 try{const r=range();return r.clipStartMs===c.range.clipStartMs&&r.clipEndMs===c.range.clipEndMs}catch{return false}
}
function updateVoiceCandidateControls(){
 const track=availableVoiceTrack(),
  blocked=ordinaryOperationBlocked()||playing||reviewing;
 $('voiceCandidatePanel').hidden=!track;$('voiceCandidateChannel').options[1].disabled=track?.buffer.numberOfChannels!==2;
 if(track?.buffer.numberOfChannels!==2)$('voiceCandidateChannel').value='0';
 if(voiceCandidate&&!voiceCandidateMatches(voiceCandidate)){
  if(pitchJob?.kind==='voice-reference')cancelPitchJob(false);clearVoiceCandidate('音源・範囲・見本・選択条件が変わったため、候補を調べ直してください。');
 }
 const working=pitchJob?.kind==='voice-reference';
 $('voiceCandidateConfirm').disabled=$('voiceCandidateChannel').disabled=$('voiceCandidatePart').disabled=blocked||working;
 $('analyzeVoiceCandidates').disabled=blocked||!track||!$('voiceCandidateConfirm').checked||!!pitchJob;
 $('cancelVoiceCandidates').disabled=!working;
 const checks=$('voiceCandidateRows').querySelectorAll('input[data-voice-candidate]');
 for(const check of checks)check.disabled=blocked||!!pitchJob;
 $('applyVoiceCandidates').disabled=blocked||!!pitchJob||!voiceCandidateMatches(voiceCandidate)||![...checks].some(x=>x.checked);
}
$('voiceObservationPanel').ontoggle=()=>{
 const c=voiceCandidate,chart=$('voiceObservationChart');
 if(!$('voiceObservationPanel').open||!c?.observation||!voiceCandidateMatches(c)||Object.hasOwn(chart.dataset,'total'))return;
 renderRecordedPitch(chart,c.observation,null);
};
function showVoiceCandidates(chosen,events,result,win){
 chosen.events=events;chosen.observation=result;
 const rows=$('voiceCandidateRows');rows.replaceChildren();
 const offset=sourceContext().offsetMs,from=offset+win.sampleStartMs,to=from+result.durationMs;
 $('voiceObservationRange').textContent='調べた範囲：曲の '+(from/1000).toFixed(3)+'〜'+(to/1000).toFixed(3)+'秒。横軸の0秒はこの範囲の先頭です。';
 $('voiceObservationCounts').textContent=pitchCounts(result,'音源の選んだ範囲','音源の範囲の端');
 $('voiceObservationPanel').hidden=false;
 events.forEach((e,i)=>{
  const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.dataset.voiceCandidate=String(i);
  check.onchange=updateVoiceCandidateControls;label.append(check,document.createTextNode(' '+noteName(e.midi)+'：'+((offset+e.startMs)/1000).toFixed(3)+'〜'+((offset+e.endMs)/1000).toFixed(3)+'秒（参考）'));rows.append(label);
 });
 $('voiceCandidateStatus').textContent=events.length?events.length+'件の安定した音の高さの候補があります。自動採譜ではありません。音源を聞いて、使いたい候補を選んでください。':'安定した音の高さの候補を見つけられませんでした。歌い方の失敗とは限りません。';
}
for(const id of ['voiceCandidateConfirm','voiceCandidateChannel','voiceCandidatePart'])$(id).onchange=updateVoiceCandidateControls;
$('analyzeVoiceCandidates').onclick=()=>{
 if($('analyzeVoiceCandidates').disabled)return;
 const track=availableVoiceTrack();if(!track)return;
 clearVoiceCandidate('');
 try{
  const selected=range(),channel=Number($('voiceCandidateChannel').value),part=$('voiceCandidatePart').value;
  const win=referenceSampleWindow(track.buffer,channel,selected);
  const chosen={snapshot:assets.current,timeline:reference.timeline,part,channel,range:selected,events:[]};voiceCandidate=chosen;
  startPitchJob({pcm:win.pcm,sampleRate:win.sampleRate,kind:'voice-reference',status:$('voiceCandidateStatus'),
   valid:()=>voiceCandidate===chosen&&voiceCandidateMatches(chosen),
   onResult:result=>showVoiceCandidates(chosen,stableNoteCandidates(result,win),result,win)});
 }catch(e){$('voiceCandidateStatus').textContent='選んだ範囲を確認してください（0.5〜15秒）。音源・見本は残っています。';updateVoiceCandidateControls()}
};
$('cancelVoiceCandidates').onclick=()=>{if(pitchJob?.kind==='voice-reference'){cancelPitchJob();updateVoiceCandidateControls()}};
$('applyVoiceCandidates').onclick=()=>{
 if($('applyVoiceCandidates').disabled)return;
 const c=voiceCandidate;if(!voiceCandidateMatches(c))return;
 const selected=[...$('voiceCandidateRows').querySelectorAll('input[data-voice-candidate]:checked')].map(e=>c.events[Number(e.dataset.voiceCandidate)]);
 if(!selected.length||selected.some(e=>!e))return;
 try{
  reference.appendCandidates(c.part,selected,c.timeline);
  clearVoiceCandidate(selected.length+'件を選んだパートの見本に追加しました。録音・他の登録は残っています。');updateVoiceCandidateControls();
 }catch(e){$('voiceCandidateStatus').textContent='追加できませんでした。同じパートの登録済み区間との重なりや件数を確認してください。';updateVoiceCandidateControls()}
};

function runRecordedPitch(){
 if(!take||take.analysis||pitchJob||assets?.busy||recorder?.busy||archiveBusy||closing)return;
 const chosen=take,pcm=chosen.buffer.getChannelData(0).slice();
 startPitchJob({pcm,sampleRate:chosen.buffer.sampleRate,kind:'current',status:$('recordedPitchStatus'),valid:()=>take===chosen,
 onResult(result){chosen.analysis=result;try{showRecordedPitch()}catch(e){chosen.analysis=null;showRecordedPitch();throw e}}});
}
$('analyzeRecordedPitch').onclick=runRecordedPitch;
$('cancelRecordedPitch').onclick=()=>{if(pitchJob?.kind==='current')cancelPitchJob()};
function showPreviousRecordedPitch(){
 if($('compareRecordedPitch').disabled||!sameRecordedPitchTake(take,previousTake)||!take?.analysis)return;
 const current=take,previous=previousTake,status=$('recordedCompareStatus');
 function apply(){
  if(!canOverlayRecordedPitch(current,previous)){status.textContent='解析の時刻または方法が一致せず、重ね表示を保留します。';return}
  offlineCompareEnabled=true;showRecordedPitch();updateTakeControls();
 }
 if(previous.analysis){apply();return}
 const pcm=previous.buffer.getChannelData(0).slice();
 startPitchJob({pcm,sampleRate:previous.buffer.sampleRate,kind:'previous',status,
  valid:()=>take===current&&previousTake===previous&&sameRecordedPitchTake(current,previous),
  onResult(result){previous.analysis=result;apply()}});
}
$('compareRecordedPitch').onclick=showPreviousRecordedPitch;
$('cancelCompareRecordedPitch').onclick=()=>{if(pitchJob?.kind==='previous')cancelPitchJob()};
$('hideRecordedCompare').onclick=()=>{if(!offlineCompareEnabled)return;offlineCompareEnabled=false;showRecordedPitch();updateTakeControls()};
function clearArchivePitch(){
 if(pitchJob?.kind==='archive')cancelPitchJob(false);
 archivePitchSelected=null;$('archivePitchPanel').hidden=true;$('archivePitchChart').setAttribute('hidden','');
 $('archivePitchCounts').hidden=true;$('archivePitchName').textContent=$('archivePitchCounts').textContent=$('archivePitchStatus').textContent='';
 renderRecordedPitch($('archivePitchChart'),null,null);
}
function runArchivePitch(saved){
 clearArchivePitch();
 const meta=saved.metadata,data=readReferenceBackup(new TextEncoder().encode(meta.reference).buffer);
 const chosen={id:meta.id,timeline:data.timeline,part:meta.part,...(meta.schema===GUIDE_TAKE_SCHEMA?{captureMethod:GUIDE_CAPTURE_METHOD}:{}),range:{clipStartMs:meta.startMs,clipEndMs:meta.endMs}};
 archivePitchSelected=chosen;$('archivePitchPanel').hidden=false;
 $('archivePitchName').textContent=meta.label+'｜'+songLabelText(meta)+partLabel(meta.part)+'｜'+((meta.offsetMs+meta.startMs)/1000).toFixed(2)+'〜'+((meta.offsetMs+meta.endMs)/1000).toFixed(2)+'秒（参考位置）';
 const status=$('archivePitchStatus');
 if(meta.schema===GUIDE_TAKE_SCHEMA)$('archivePitchName').textContent+='｜同時再生試用（録音内の時間。見本バーなし）';
 startPitchJob({pcm:meta.schema===GUIDE_TAKE_SCHEMA?saved.channels[0]:saved.pcm,sampleRate:meta.sampleRate,kind:'archive',status,valid:()=>archivePitchSelected===chosen,
 onResult(result){
  const chart=$('archivePitchChart'),counts=$('archivePitchCounts');
  renderRecordedPitch(chart,result,chosen);chart.removeAttribute('hidden');counts.hidden=false;
  status.textContent=result.counts.detected?'保存した録音の音程を調べました。':'今回は音程を十分に測れませんでした。';
  counts.textContent=pitchCounts(result);
 }});
 $('archivePitchHeading').scrollIntoView({block:'start'});
}
$('cancelArchivePitch').onclick=()=>{if(pitchJob?.kind==='archive')cancelPitchJob()};
async function listenBuffer(buffer,label,status,kind,valid=()=>true,options={},volume=1){
 if(assets?.busy||recorder?.busy||archiveBusy||nativeActivity()||starting||!buffer||closing||document.hidden)return;
 // Keep a held same-page lock across an explicit A/B switch.
 stopPlayback('',!!playLease);
 const token=++playToken;starting=true;reviewStatus=status;controls();
 try{
  if(!playLease){
   const lease=await acquireGuideLease(navigator.locks);
   if(token!==playToken||closing||!valid()){lease.release?.();return}
   if(lease.status!=='acquired')throw Error('別タブの録音・再生を確認してください。');
   playLease=lease;
  }
  if(context.state!=='running')await waitResume(context);
  if(token!==playToken||closing)return;
  if(!valid())throw Error('再生対象が変わりました。');
  reviewTransport=createSongTransport(context,[{id:'recorded-take',buffer,volume}],{onPlaybackEnd:()=>{
   if(token!==playToken)return;reviewing=false;reviewKind=null;reviewStatus=null;reviewTransport=null;releasePlayLease();status.textContent=kind==='source-voice'?'歌声音源の再生終了。':'録音の再生終了。';controls()
  }});
  reviewTransport.start(options);reviewing=true;reviewKind=kind;status.textContent=label+'を再生中。';
 }catch(e){if(token===playToken){reviewing=false;reviewKind=null;reviewStatus=null;reviewTransport?.stop();reviewTransport=null;releasePlayLease();status.textContent=(kind==='source-voice'?'歌声音源':'録音')+'を再生できません。別タブや音量設定を確認してください。'}}
 finally{if(token===playToken){starting=false;if(!reviewing)reviewStatus=null;controls()}}
}
// Read and play one complete saved recording at a time. Retain the audio
// lease between items and use the shared cancellation token for hidden/stop.
async function listenFavoriteSequence(plan,read,status){
 if(nativeActivity()||nativeOtherBusy()||document.hidden||!plan?.length)return;
 stopPlayback('');
 const token=++playToken;starting=true;reviewKind='favorite-sequence';reviewStatus=status;controls();
 const active=()=>token===playToken&&!closing&&!document.hidden;
 const finish=message=>{if(token!==playToken)return;stopPlayback('');status.textContent=message};
 const fail=()=>finish('順番の聴取を続けられません。履歴を開き直し、音量や別タブも確認してください。元の録音は残っています。');
 async function step(i){
  if(!active())return;
  if(i===plan.length){finish('選んだ録音の聴取が終わりました。');return}
  reviewing=false;starting=true;controls();
  if(sequenceDeadline!==null)clearTimeout(sequenceDeadline);
  sequenceDeadline=setTimeout(()=>{if(active())fail()},10000);
  status.textContent='録音を読み込んでいます（'+(i+1)+' / '+plan.length+'）。';
  try{
   const saved=await read(plan[i]);if(!active())return;
   if(context.state!=='running')await waitResume(context);
   if(!active())return;
   if(context.state!=='running')throw Error('録音を再生できません。');
   const m=saved.metadata,channels=saved.channels??[saved.pcm],buffer=context.createBuffer(m.channelCount??1,m.frames,m.sampleRate);
   channels.forEach((pcm,c)=>buffer.copyToChannel(pcm,c));
   reviewTransport=createSongTransport(context,[{id:'recorded-take',buffer}],{onPlaybackEnd:()=>{
    if(!active())return;reviewTransport=null;void step(i+1);
   }});
   reviewTransport.start();reviewing=true;starting=false;
   clearTimeout(sequenceDeadline);sequenceDeadline=setTimeout(()=>{if(active())fail()},Math.ceil(buffer.duration*1000)+5000);
   status.textContent=(i+1)+' / '+plan.length+'｜'+m.label+'を再生中。';controls();
  }catch{if(active())fail()}
 }
 try{
  ensureContext();
  const lease=await acquireGuideLease(navigator.locks);
  if(!active()){lease.release?.();return}
  if(lease.status!=='acquired')throw Error('別タブの録音・再生を確認してください。');
  playLease=lease;
  await step(0);
 }catch{if(active())fail()}
}
function listenRecorded(which){
 const chosen=which==='previous'?previousTake:take;
 if(!chosen)return;
 return listenBuffer(chosen.buffer,which==='previous'?'前回の録音':'今回の録音',$('takeStatus'),'take',()=> (which==='previous'?previousTake:take)===chosen);
}
$('listenTake').onclick=()=>listenRecorded('current');$('listenPrevious').onclick=()=>listenRecorded('previous');
$('listenSourceVoice').onclick=()=>{
 const chosen=take,track=sourceVoiceForTake(chosen);
 if($('listenSourceVoice').disabled||!track)return;
 const volume=Number($('tracks').querySelector('input[data-track-id="vocal"]')?.value)/100;
 if(!Number.isFinite(volume)||volume<0||volume>1)return;
 if(volume===0){stopPlayback('');$('takeStatus').textContent='歌声音源の音量が0%です。上の歌声音源の音量を調整してください。';return}
 const {clipStartMs,clipEndMs}=chosen.range;
 return listenBuffer(track.buffer,'歌声音源（録音時の範囲）',$('takeStatus'),'source-voice',()=>take===chosen&&sourceVoiceForTake(chosen)===track,{clipStartMs,clipEndMs},volume);
};
function currentRecordedClip(){
 return recordedClip($('recordedClipStart').value,$('recordedClipEnd').value,take?.buffer.duration*1000);
}
function redrawRecordedClip(){
 let range=null;try{range=currentRecordedClip()}catch{}
 showRecordedClip($('recordedPitchChart'),range,take?.analysis?.durationMs);
}
function resetRecordedClip(){
 const end=take?Math.floor(take.buffer.duration*1000):0;
 $('recordedClipStart').value='0';$('recordedClipEnd').value=String(end/1000);
 $('recordedClipStart').max=$('recordedClipEnd').max=String(end/1000);$('recordedClipStatus').textContent='';
}
for(const id of ['recordedClipStart','recordedClipEnd'])$(id).oninput=()=>{redrawRecordedClip();$('recordedClipStatus').textContent=''};
$('recordedPitchChart').onclick=e=>{
 if(!take?.analysis||$('recordedClipStart').disabled)return;
 // SVG viewBox may have horizontal padding when letterboxed. Transform
 // pointer coordinates into the chart's actual plotting space.
 const chart=$('recordedPitchChart'),matrix=chart.getScreenCTM();if(!matrix)return;
 try{
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  if(p.x<32||p.x>290||p.y<10||p.y>145)return;
  const r=clipAround((p.x-32)/258,take.buffer.duration*1000);
  $('recordedClipStart').value=String(r.clipStartMs/1000);$('recordedClipEnd').value=String(r.clipEndMs/1000);
  redrawRecordedClip();$('recordedClipStatus').textContent='聞く範囲を選びました。再生ボタンで聞けます。';
 }catch{}
};
$('listenRecordedClip').onclick=()=>{
 if($('listenRecordedClip').disabled||!take)return;
 try{
  const chosen=take,clip=currentRecordedClip();
  listenBuffer(chosen.buffer,'選んだ部分',$('recordedClipStatus'),'clip',()=>take===chosen,clip);
 }catch(e){$('recordedClipStatus').textContent=e.message}
};
$('stopRecordedClip').onclick=()=>{if(reviewKind==='clip'){stopPlayback('');$('recordedClipStatus').textContent='部分の聴取を止めました。'}};
function downloadBytes(bytes,type,name){
 let url=null,a=null;
 try{
  url=URL.createObjectURL(new Blob([bytes],{type}));
  a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();
 }finally{a?.remove();if(url){const release=url;setTimeout(()=>URL.revokeObjectURL(release),30000)}}
}
function downloadWave(pcm,rate,name){downloadBytes(encodeTakeWave(pcm,rate),'audio/wav',name)}
function saveRecordingWave(which){
 const chosen=which==='previous'?previousTake:take;
 if(assets?.busy||recorder?.busy||archiveBusy||starting||closing||!chosen)return;
 try{
  const name='vocal-analyzer-'+(which==='previous'?'previous':'current')+'-take';
  if(isGuideTake(chosen)){
   if(!(chosen.blob instanceof Blob)||!chosen.blob.size)throw TypeError('録音の形式を確認できません。');
   downloadBytes(chosen.blob,chosen.blob.type||'audio/webm',name+'.webm');
  }else{
   const b=chosen.buffer;if(b.numberOfChannels!==1)throw TypeError('録音の形式を確認できません。');
   downloadWave(b.getChannelData(0),b.sampleRate,name+'.wav');
  }
  $('saveWaveStatus').textContent=(which==='previous'?'前回':'今回')+'の録音の'+(isGuideTake(chosen)?'WebM':'WAV')+'ダウンロードを開始しました。端末のダウンロード先を確認してください。';
 }catch{$('saveWaveStatus').textContent='録音ファイルを作れませんでした。元の録音は残っています。'}

}
$('saveCurrentWave').onclick=()=>saveRecordingWave('current');$('savePreviousWave').onclick=()=>saveRecordingWave('previous');
function archiveAvailable(){return !ordinaryOperationBlocked()}
function store(){return archiveStore??=createTakeStore()}
function partLabel(part){return MANUAL_PARTS.find(p=>p.id===part)?.label??'不明'}
async function archiveOperation(status,operation){
 if(!archiveAvailable())return;
 archiveBusy=true;controls();
 try{await operation()}catch(e){if(!closing)status.textContent='処理できませんでした。元の録音・他の記録は変更していません。'+(e?.name==='QuotaExceededError'?' 端末の空き容量を確認してください。':' '+(e?.message||''))}
 finally{archiveBusy=false;if(!closing)controls()}
}
function updateArchiveCompareControls(){
 const chosen=archiveComparison,blocked=ordinaryOperationBlocked();
 const label=chosen?chosen.label+'｜'+songLabelText(chosen)+partLabel(chosen.part)+'・'+((chosen.offsetMs+chosen.startMs)/1000).toFixed(2)+'〜'+((chosen.offsetMs+chosen.endMs)/1000).toFixed(2)+'秒'+(chosen.goal?'｜録音時の表現目標：'+chosen.goal.text:''):'';
 $('archiveComparePanel').hidden=!chosen;
 $('archiveCompareName').textContent=label;
 $('archiveCompareSelection').hidden=!chosen;$('archiveCompareSelection').textContent=chosen?'聴き比べ用：'+label:'';
 $('clearArchiveCompareSelection').hidden=!chosen;$('clearArchiveCompareSelection').disabled=blocked||!chosen;
 $('listenArchiveCompare').disabled=blocked||!chosen;
 $('clearArchiveCompare').disabled=blocked||!chosen;
 $('stopArchiveCompare').disabled=!reviewing||reviewKind!=='archive-reference';
}
function selectArchiveComparison(row){
 if(reviewKind==='archive-reference')stopPlayback('');
 archiveComparison=row; // metadata only: audio is read on explicit listening
 $('archiveCompareStatus').textContent='保存した録音を聴き比べ用に選びました。自動再生はしません。';updateArchiveCompareControls();
}
function clearArchiveComparison(message='比較用の録音を外しました。'){
 if(reviewKind==='archive-reference')stopPlayback('');
 archiveComparison=null;$('archiveCompareStatus').textContent=message;updateArchiveCompareControls();
}
for(const id of ['clearArchiveCompare','clearArchiveCompareSelection'])$(id).onclick=()=>{if(!$(id).disabled)clearArchiveComparison()};
$('stopArchiveCompare').onclick=()=>{if(reviewKind==='archive-reference')stopPlayback('')};
$('listenArchiveCompare').onclick=async()=>{
 if($('listenArchiveCompare').disabled||!archiveComparison||!archiveAvailable())return;
 const id=archiveComparison.id;
 let buffer=null;
 await archiveOperation($('archiveCompareStatus'),async()=>{
  ensureContext();
  const saved=await store().read(id);
  if(closing||archiveComparison?.id!==id)return;
  const channels=saved.metadata.schema===GUIDE_TAKE_SCHEMA?saved.channels:[saved.pcm];
  buffer=context.createBuffer(channels.length,saved.metadata.frames,saved.metadata.sampleRate);
  for(let c=0;c<channels.length;c++)buffer.copyToChannel(channels[c],c);
  archiveComparison=saved.metadata;
 });
 if(!buffer||closing||archiveComparison?.id!==id)return;
 if(reviewKind==='take')$('takeStatus').textContent='今回または前回の録音の聴取を止めました。';
 await listenBuffer(buffer,'保存した比較用の録音',$('archiveCompareStatus'),'archive-reference',()=>archiveComparison?.id===id);
};

function updateReflectionControls(){
 const saved=!!take?.archiveId,blocked=ordinaryOperationBlocked();
 const panel=$('currentReflectionPanel');panel.hidden=!take||!!recorder?.busy;
 if(renderedReviewTake!==take||renderedReviewValue!==take?.reflection||renderedReviewSaved!==saved){
  if(renderedReviewTake!==take)panel.open=false;
  renderedReviewTake=take;renderedReviewValue=take?.reflection;renderedReviewSaved=saved;
  $('currentReflectionGood').value=take?.reflection?.good??'';$('currentReflectionNext').value=take?.reflection?.next??'';
  $('currentReflectionStatus').textContent=saved?'保存した振り返りです。下のボタンから編集できます。':'この録音の一時メモです。録音を履歴に保存すると一緒に残ります。';
 }
 $('currentReflectionGood').disabled=$('currentReflectionNext').disabled=blocked||!take||saved;
 $('editSavedCurrentReflection').hidden=!saved;$('editSavedCurrentReflection').disabled=blocked||!saved;
 $('historyReflectionGood').disabled=$('historyReflectionNext').disabled=blocked||!historyReview;
 $('saveHistoryReflection').disabled=blocked||!historyReview||!historyReflectionDirty();
 $('cancelHistoryReflection').disabled=blocked||!historyReview;
}
function updateCurrentReflection(){
 const chosen=take;if(!chosen||chosen.archiveId||ordinaryOperationBlocked())return;
 try{
  const previous=chosen.reflection;
  const next=makeReflection($('currentReflectionGood').value,$('currentReflectionNext').value,Date.now());
  if(next?.good!==previous?.good||next?.next!==previous?.next)chosen.reflection=next;
  renderedReviewValue=chosen.reflection;
  $('currentReflectionStatus').textContent='録音と一緒に履歴へ保存できます。';
 }catch(e){
  $('currentReflectionGood').value=chosen.reflection?.good??'';$('currentReflectionNext').value=chosen.reflection?.next??'';
  $('currentReflectionStatus').textContent=e.message;
 }
}
$('currentReflectionGood').oninput=$('currentReflectionNext').oninput=updateCurrentReflection;
function historyReflectionDirty(){
 return !!historyReview&&($('historyReflectionGood').value.trim()!==(historyReview.expected?.good??'')||
  $('historyReflectionNext').value.trim()!==(historyReview.expected?.next??''));
}
function closeHistoryReflection(force=false){
 if(!force&&historyReflectionDirty()&&!window.confirm('入力中の振り返りを保存せず閉じますか？'))return false;
 historyReview=null;$('historyReflectionEditor').hidden=true;$('historyReflectionGood').value='';$('historyReflectionNext').value='';
 $('historyReflectionStatus').textContent='';return true;
}
function beginHistoryReflection(row){
 if(historyReview?.id===row.id&&historyReflectionDirty()){$('historyReflectionEditor').scrollIntoView({block:'start'});return}
 if(historyReview&&historyReflectionDirty()&&!window.confirm('入力中の振り返りを保存せず、別の録音を開きますか？'))return;
 historyReview={id:row.id,expected:row.reflection??null};
 $('historyReflectionName').textContent=row.label+'｜'+songLabelText(row)+partLabel(row.part)+'・'+new Date(row.recordedAt).toLocaleString('ja-JP');
 $('historyReflectionGoal').textContent=row.goal?'録音時の表現目標：'+row.goal.text:'録音時の表現目標なし';
 $('historyReflectionGood').value=row.reflection?.good??'';$('historyReflectionNext').value=row.reflection?.next??'';
 $('historyReflectionStatus').textContent='';$('historyReflectionEditor').hidden=false;
 updateReflectionControls();$('historyReflectionEditor').scrollIntoView({block:'start'});
}
for(const id of ['historyReflectionGood','historyReflectionNext'])$(id).oninput=updateReflectionControls;
$('cancelHistoryReflection').onclick=()=>{if(!$('cancelHistoryReflection').disabled&&closeHistoryReflection())updateReflectionControls()};
$('editSavedCurrentReflection').onclick=()=>{
 if($('editSavedCurrentReflection').disabled||!take?.archiveId)return;
 const id=take.archiveId;
 return archiveOperation($('currentReflectionStatus'),async()=>{
  const row=(await store().list()).find(x=>x.id===id);if(!row)throw Error('記録が見つかりません。');
  if(!closing)beginHistoryReflection(row);
 });
};
$('saveHistoryReflection').onclick=()=>{
 if($('saveHistoryReflection').disabled||!historyReview||!archiveAvailable())return;
 const chosen=historyReview;let next;
 try{next=makeReflection($('historyReflectionGood').value,$('historyReflectionNext').value,Date.now())}
 catch(e){$('historyReflectionStatus').textContent=e.message;return}
 return archiveOperation($('historyReflectionStatus'),async()=>{
  const saved=await store().setReflection(chosen.id,chosen.expected,next);
  for(const t of [take,previousTake])if(t?.archiveId===chosen.id)t.reflection=saved.reflection??null;
  if(closing)return;
  closeHistoryReflection(true);
  try{await renderArchive();$('archiveListStatus').textContent+='。振り返りを'+(next?'保存':'削除')+'しました。'}
  catch{$('archiveListStatus').textContent='振り返りの更新済みです。一覧を開き直してください。'}
 });
};

async function renderArchive(){
 const rows=await store().list();if(closing)return;
 const root=$('archiveRows');root.replaceChildren();archiveLoaded=true;
 if(archivePitchSelected&&!rows.some(row=>row.id===archivePitchSelected.id))clearArchivePitch();
 if(historyReview&&!rows.some(row=>row.id===historyReview.id))closeHistoryReflection(true);
 if(archiveComparison){const refreshed=rows.find(row=>row.id===archiveComparison.id);if(refreshed)archiveComparison=refreshed;else clearArchiveComparison('比較用の録音は見つかりませんでした。')}
 for(const t of [take,previousTake])if(t?.archiveId&&!rows.some(row=>row.id===t.archiveId))t.archiveId=null;
 const favorites=rows.filter(row=>row.favorite===true).length;
 const anchor=rows.find(row=>row.id===archiveFilterId);
 if(!anchor){archiveFilterId=null;$('archiveStrictFilter').checked=true}
 $('archiveFilterInfo').hidden=!anchor;$('clearArchiveFilter').hidden=!anchor;$('archiveStrictFilterLabel').hidden=!anchor;
 const strict=$('archiveStrictFilter').checked;
 $('archiveFilterInfo').textContent=anchor?'「'+anchor.label+'」と'+(strict?'記録上の条件が一致する録音だけ表示中。同じ曲名（指定時）・見本・区間・パート・表現目標版・録音方式などを確認します。':'同じ曲名（指定時）・見本・区間・パート・録音方式の録音を表示中。表現目標や録音条件が違うものも聴き比べの候補にできます。')+'実際に同じ音源・録音環境かは本人が確認してください。':'';
 const scope=anchor?rows.filter(row=>(strict?sameArchivePractice:sameArchiveSection)(anchor,row)):rows;
 const displayRows=$('favoriteOnly').checked?scope.filter(row=>row.favorite===true):scope.slice().sort((a,b)=>Number(b.favorite===true)-Number(a.favorite===true));
 $('archiveListStatus').textContent=rows.length+' / '+TAKE_STORE_LIMIT+'件（端末内）・ベスト候補 '+favorites+'件'+(anchor||$('favoriteOnly').checked?'・表示 '+displayRows.length+'件':'')+($('favoriteOnly').checked?'（候補のみ表示）':'')+(displayRows.length===0&&(anchor||$('favoriteOnly').checked)?'。該当する録音はありません。絞り込みを解除できます。':'');
 for(const row of displayRows){
  const box=document.createElement('div'),p=document.createElement('p');
  p.textContent=(row.favorite===true?'★ ベスト候補｜':'')+(row.schema===GUIDE_TAKE_SCHEMA?'同時再生試用｜':'')+row.label+'｜'+songLabelText(row)+partLabel(row.part)+'・'+((row.offsetMs+row.startMs)/1000).toFixed(2)+'〜'+((row.offsetMs+row.endMs)/1000).toFixed(2)+'秒｜'+new Date(row.recordedAt).toLocaleString('ja-JP');
  box.dataset.archiveId=row.id;box.dataset.favorite=String(row.favorite===true);box.append(p);
  if(row.goal){const g=document.createElement('p');g.className='muted';g.dataset.archiveGoal='true';g.textContent='録音時の表現目標：'+row.goal.text;box.append(g)}
  if(row.reflection){
   const review=document.createElement('div');review.className='muted';review.dataset.archiveReflection='true';
   for(const [label,key] of [['よかったところ','good'],['次に試すこと','next']])if(row.reflection[key]){const line=document.createElement('p');line.textContent=label+'：'+row.reflection[key];review.append(line)}
   box.append(review);
  }
  for(const [action,title] of [['listen','聞く'],['favorite',row.favorite===true?'ベスト候補を外す':'ベスト候補にする'],['analyze','音程を調べる'],['reflection','振り返りを編集'],['resume','この区間を練習する'],['compare','聴き比べ用に選ぶ'],['filter','この練習条件に絞る'],['download','WAV保存'],['backup','バックアップ保存'],['remove','削除']]){
   const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=action==='download'&&row.schema===GUIDE_TAKE_SCHEMA?'WebM保存':title;b.dataset.archiveAction=action;if(action==='favorite')b.setAttribute('aria-pressed',String(row.favorite===true));b.onclick=()=>archiveAction(row,action);box.append(b);
  }
  root.append(box);
 }
 archiveSequenceView?.render(rows);
}
async function archiveChosen(which){
 const chosen=which==='previous'?previousTake:take;
 if(!archiveAvailable()||!chosen||chosen.archiveId)return;
 const label=$('archiveLabel').value.trim();if(!label){$('archiveStatus').textContent='記録の名前を入力してください。';return}
 await archiveOperation($('archiveStatus'),async()=>{
  const buf=chosen.buffer,id=crypto.randomUUID(),guided=isGuideTake(chosen);
  const referenceText=serializeReference({kind:chosen.kind,offsetMs:chosen.offsetMs,durationMs:chosen.timeline.durationMs,timeline:chosen.timeline,selectedPart:chosen.part});
  const meta={id,recordedAt:chosen.recordedAt,label,part:chosen.part,offsetMs:chosen.offsetMs,startMs:chosen.range.clipStartMs,endMs:chosen.range.clipEndMs,sampleRate:buf.sampleRate,frames:buf.length,reference:referenceText,...(chosen.songLabel?{songLabel:chosen.songLabel}:{}),...(chosen.goal?{goal:chosen.goal}:{}),...(chosen.reflection?{reflection:chosen.reflection}:{})};
  if(guided){
   await store().saveGuide({...meta,schema:GUIDE_TAKE_SCHEMA,channelCount:buf.numberOfChannels,blobBytes:chosen.blob.size,referenceLeadMs:chosen.referenceLeadMs,playbackVolumes:chosen.playbackVolumes},
    {channels:Array.from({length:buf.numberOfChannels},(_,i)=>buf.getChannelData(i)),blob:chosen.blob});
  }else{
   if(buf.numberOfChannels!==1)throw TypeError('録音の形式を確認できません。');
   await store().save({...meta,schema:'vocal-analyzer-song-take-v1'},buf.getChannelData(0));
  }
  chosen.archiveId=id;if(closing)return;
  $('archiveStatus').textContent='録音をこのブラウザの練習履歴に保存しました。';
  try{await renderArchive()}catch{$('archiveListStatus').textContent='保存済みです。履歴一覧は「保存した録音を見る」で開き直してください。'}
 });
}
async function archiveAction(row,action){
 if(!archiveAvailable())return;
 if(action==='reflection'){beginHistoryReflection(row);return}
 if(action==='compare'){selectArchiveComparison(row);return}
 if(action==='filter'){archiveFilterId=row.id;$('archiveStrictFilter').checked=true;return archiveOperation($('archiveListStatus'),renderArchive)}
 if(action==='remove'&&!window.confirm('選んだ録音だけを練習履歴から削除しますか？'))return;
 let pendingBuffer=null,pendingAnalysis=null;
 await archiveOperation($('archiveListStatus'),async()=>{
  if(action==='favorite'){
   await store().setFavorite(row.id,row.favorite!==true);
   if(!closing){try{await renderArchive();$('archiveListStatus').textContent+=row.favorite===true?'。ベスト候補を外しました。':'。本人が選んだベスト候補にしました。'}catch{$('archiveRows').replaceChildren();$('archiveListStatus').textContent='設定済みです。一覧を開き直してください。'}}return;
  }
  if(action==='remove'){
   if(reviewKind==='archive')stopPlayback('');
   await store().remove(row.id);if(archiveComparison?.id===row.id)clearArchiveComparison('比較用の録音を削除しました。');if(archivePitchSelected?.id===row.id)clearArchivePitch();for(const t of [take,previousTake])if(t?.archiveId===row.id)t.archiveId=null;
   if(!closing){try{await renderArchive();$('archiveListStatus').textContent+='。選んだ記録を削除しました。'}catch{$('archiveRows').replaceChildren();$('archiveListStatus').textContent='選んだ記録を削除しました。一覧を開き直してください。'}}return;
  }
  if(action==='listen')ensureContext();
  if(action==='analyze')$('archiveListStatus').textContent='選んだ録音を読み込んでいます。';
  const saved=await store().read(row.id);if(closing)return;
  if(action==='analyze'){pendingAnalysis=saved;return}
  if(action==='resume'){
   const meta=saved.metadata,data=readReferenceBackup(new TextEncoder().encode(meta.reference).buffer);
   const current=sourceContext();
   const matches=referenceBackupMatches(data,current);
   if(!matches&&data.kind!=='external'){
    $('archiveListStatus').textContent='同じ'+(data.kind==='demo'?'練習用サンプル':'音源')+'（'+(data.kind==='local-window'?'元の曲の'+(data.offsetMs/1000).toFixed(3)+'秒から、':'')+(data.kind==='local-window'?Math.ceil(data.durationMs/1000).toString():(data.durationMs/1000).toFixed(3))+'秒）を先に用意してください。録音は残っています。';return;
   }
   const warning=!matches&&(reference.hasEntries||take||preparedDurationMs>0)?' 現在の音源・見本・まだ保存していない録音は外れます。':' 現在の見本を置き換えます。録音は残ります。';
   if(!window.confirm('「'+meta.label+'」'+(meta.songLabel?'（曲名：'+meta.songLabel+'）':'')+'と同じ曲・区間を練習することを確認してください。'+warning+($('expressionGoalDraft').value.trim()?' 現在の表現目標も置き換えます。':''))){$('archiveListStatus').textContent='再開を中止しました。';return}
   if(!matches)prepareExternalRange(data.offsetMs/1000,data.durationMs/1000,false,meta.songLabel??null);
   else{
    stopPlayback('');
    if(data.kind==='external'){
     // External history has no verified File association, even when its
     // label and numeric range match. Keep the native reference separate.
     nativeManualPractice=false;nativeManualSource=null;
     applyExternalSongLabel(meta.songLabel??null);
    }
   }
   reference.restorePrepared(data);$('captureGuide').checked=false;
   $('rangeStart').value=String(meta.startMs/1000);$('rangeEnd').value=String(meta.endMs/1000);$('loop').checked=false;$('recordRangeNotice').textContent='';$('shortenForRecording').hidden=true;restoreExpressionGoal(meta.goal);
   resumeNext=reflectionGoalDraft(meta.reflection?.next);
   $('resumeReflectionNotice').hidden=!meta.reflection?.next;$('resumeReflectionNotice').textContent=meta.reflection?.next?'保存した録音の「次に試すこと」：'+meta.reflection.next:'';
   if(data.kind==='external')$('externalNotice').textContent='保存した見本を復元しました。別プレイヤーの曲と時刻が同じか確認してください。';
   selectArchiveComparison(meta);$('archiveListStatus').textContent='保存した区間・パート・見本'+(meta.goal?'・表現目標':'')+'を復元しました。保存した録音も聴き比べ用に選びました。録音はまだ始めていません。';
   $('referenceHeading').scrollIntoView({block:'start'});return;
  }
  if(action==='backup'){
   const bytes=saved.metadata.schema===GUIDE_TAKE_SCHEMA?await encodeGuideBackup(saved.metadata,saved.channels,saved.blob):encodeTakeBackup(saved.metadata,saved.pcm);
   if(closing)return;downloadBytes(bytes,'application/octet-stream','vocal-analyzer-take.vatake');
   $('archiveListStatus').textContent='選んだ録音のバックアップのダウンロードを開始しました。';return;
  }
  if(action==='download'){
   if(saved.metadata.schema===GUIDE_TAKE_SCHEMA){
    downloadBytes(saved.blob,saved.blob.type,'vocal-analyzer-saved-take.webm');$('archiveListStatus').textContent='選んだ録音のWebMダウンロードを開始しました。';
   }else{downloadWave(saved.pcm,saved.metadata.sampleRate,'vocal-analyzer-saved-take.wav');$('archiveListStatus').textContent='選んだ録音のWAVダウンロードを開始しました。';}return;
  }
  if(action==='listen'){
   const channels=saved.metadata.schema===GUIDE_TAKE_SCHEMA?saved.channels:[saved.pcm];pendingBuffer=context.createBuffer(channels.length,saved.metadata.frames,saved.metadata.sampleRate);for(let c=0;c<channels.length;c++)pendingBuffer.copyToChannel(channels[c],c);
  }
 });
 if(pendingAnalysis&&!closing){$('archiveListStatus').textContent='選んだ録音を読み込みました。';runArchivePitch(pendingAnalysis)}
 if(pendingBuffer&&!closing)await listenBuffer(pendingBuffer,'保存した録音',$('archiveListStatus'),'archive');
}
$('takeBackupFile').onchange=()=>{$('takeBackupStatus').textContent='';controls()};
$('restoreTakeBackup').onclick=()=>{
 const file=$('takeBackupFile').files[0];if(!file||!archiveAvailable())return;
 if(file.size<17||file.size>TAKE_BACKUP_MAX_BYTES){$('takeBackupStatus').textContent='対応する録音バックアップを選んでください。';return}
 return archiveOperation($('takeBackupStatus'),async()=>{
  $('takeBackupStatus').textContent='録音ファイルを確認しています。';
  const bytes=await file.arrayBuffer();if(closing)return;
  if(bytes.byteLength!==file.size)throw TypeError('ファイルを読み取れません。');
  const saved=readTakeBackup(bytes);
  try{if(saved.metadata.schema===GUIDE_TAKE_SCHEMA)await store().saveGuide(saved.metadata,{channels:saved.channels,blob:saved.blob});else await store().save(saved.metadata,saved.pcm)}
  catch(e){if(e?.name==='ConstraintError'){$('takeBackupStatus').textContent='同じ録音がすでに保存されています。上書きしません。';return}throw e}
  if(closing)return;
  $('takeBackupFile').value='';$('takeBackupStatus').textContent='選んだ録音をこの端末の履歴に読み込みました。';
  try{await renderArchive()}catch{$('archiveListStatus').textContent='読み込み済みです。「保存した録音を見る」で一覧を開き直してください。'}
 });
};
$('archiveCurrent').onclick=()=>archiveChosen('current');$('archivePrevious').onclick=()=>archiveChosen('previous');
$('openArchive').onclick=()=>archiveOperation($('archiveListStatus'),renderArchive);
$('showSavedTake').onclick=()=>{
 if($('showSavedTake').disabled||!take?.archiveId||!archiveAvailable())return;
 const id=take.archiveId;
 return archiveOperation($('archiveStatus'),async()=>{
  archiveFilterId=null;$('favoriteOnly').checked=false;await renderArchive();
  const row=Array.from($('archiveRows').children).find(el=>el.dataset.archiveId===id);
  if(!row){$('archiveStatus').textContent='今回の保存した録音が見つかりません。録音そのものは残っています。';return}
  row.scrollIntoView({block:'start'});row.querySelector('button')?.focus({preventScroll:true});
  $('archiveListStatus').textContent+='。今回の保存した録音を表示しました。';
 });
};
$('favoriteOnly').onchange=()=>archiveOperation($('archiveListStatus'),renderArchive);
$('archiveStrictFilter').onchange=()=>{if(archiveAvailable()&&archiveFilterId)return archiveOperation($('archiveListStatus'),renderArchive)};
$('clearArchiveFilter').onclick=()=>{if(!archiveAvailable())return;archiveFilterId=null;return archiveOperation($('archiveListStatus'),renderArchive)};
$('openSaveTake').onclick=()=>{if(!take||$('openSaveTake').disabled)return;$('saveTakePanel').open=true;$('saveTakePanel').scrollIntoView({block:'start'})};
$('nextPractice').onclick=()=>{if($('nextPractice').disabled)return;stopPlayback('');$('importHeading').scrollIntoView({block:'start'})};
$('stopArchive').onclick=()=>{if(reviewKind==='archive'){stopPlayback('');$('archiveListStatus').textContent='保存した録音の聴取を止めました。'}};
$('stopTake').onclick=()=>{const source=reviewKind==='source-voice';stopPlayback('');$('takeStatus').textContent=(source?'歌声音源':'録音')+'の聴取を止めました。'};
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)return;
 if(recorder?.busy)recorder.cancel('画面を離れたため録音を中止しました。前の録音は残っています。');
 // A loop or delayed audio-context resume must not keep another practice tab
 // locked after leaving this screen. Native media owns its own hidden handler.
 if(starting||playing||reviewing){
  const status=reviewStatus,message='画面を離れたため再生を止めました。';
  stopPlayback(message);if(status)status.textContent=message;
 }
});
window.addEventListener('pagehide',()=>{
 closing=true;nativeGuide?.cancel();nativePlayer?.close();cancelPitchJob(false);recorder?.cancel();assets?.cancel();stopPlayback('');context?.close().catch(()=>{});
});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
function resumeNativePractice(row){
 if(nativeActivity()||nativeOtherBusy())return '録音・再生を終えてから、練習を選んでください。';
 if(!nativeFile||!nativePlayer?.current){
  const message='元のMP3は保存されていません。自分で同じ音源を選んで「MP3を準備する」を押してから、もう一度選んでください。';
  nativeStatus(message);$('nativeMp3Setup').open=true;$('nativeMp3File').scrollIntoView({block:'center'});return message;
 }
 const start=row.requestedStartMs/1000,length=(row.requestedEndMs-row.requestedStartMs)/1000;
 if(!Number.isInteger(length)||length<1||length>10||start+length>nativePlayer.current.duration)return '保存時の範囲は今の音源で選べません。MP3と長さを確認してください。';
 let savedReference=null;
 try{if(row.referenceJson)savedReference=readNativeReferenceSnapshot(row.referenceJson,{start,length})}
 catch{return '保存時の見本を確認できません。現在の練習は変わりません。'}
 if(!window.confirm('保存時の音源名：'+row.sourceName+'\n現在の音源名：'+nativeSourceLabel(nativeFile.name)+'\n同じ音源かどうかを確認してください。現在の次回目標・見本・範囲を、保存時の値に入れ替えますか？ 今までの録音は残ります。'))return '練習条件は変更しませんでした。';
 $('nativeMp3Start').value=String(start);$('nativeMp3Length').value=String(length);
 resetNativeReference();if(savedReference){applyNativeReferenceData(savedReference);$('nativeRefSetup').open=true}nativeGoalVersion=row.goal??null;$('nativeGuideGoalDraft').value=row.goal?.text??'';
 nativeResumeNext=reflectionGoalDraft(row.reflection?.next);
 $('nativeGuideGoalNotice').textContent='保存時の目標を次の録音に使います。同じ音源・正確な時刻の一致は確認していません。'+(row.reflection?.next?' 前回自分で書いた次に試すこと：'+row.reflection.next:'');
 $('nativeMp3Setup').open=true;$('nativeGuideSetup').open=true;$('nativeMp3Ready').scrollIntoView({block:'start'});
 $('nativeGuideStatus').textContent='保存時の範囲・見本・目標を準備しました。録音はまだ始めていません。';controls();
 return '保存時の練習条件を準備しました。録音するかどうかは自分で選べます。';
}
nativePitchView=makeNativePitchView({chart:'nativeRecordedPitchChart',counts:'nativeRecordedPitchCounts',clipPanel:'nativePitchClipPanel',status:'nativeRecordedPitchStatus',clipStatus:'nativeClipStatus',start:'nativeClipStart',end:'nativeClipEnd',run:'analyzeNativePitch',cancelButton:'cancelNativePitch',listenButton:'listenNativeClip',stopButton:'stopNativeClip'},()=>nativeGuideResult,'native-current','native-clip',()=>{$('nativeRecordedPitchPanel').open=false});
nativeArchivePitchView=makeNativePitchView({chart:'nativeArchivePitchChart',counts:'nativeArchivePitchCounts',clipPanel:'nativeArchiveClipPanel',status:'nativeArchivePitchStatus',clipStatus:'nativeArchiveClipStatus',start:'nativeArchiveClipStart',end:'nativeArchiveClipEnd',run:'analyzeNativeArchivePitch',cancelButton:'cancelNativeArchivePitch',listenButton:'listenNativeArchiveClip',stopButton:'stopNativeArchiveClip'},()=>nativeArchiveObserved,'native-saved','native-saved-clip',()=>{$('nativeArchivePitchPanel').open=false});
nativeHistoryView=createNativeHistoryView({
 getResult:()=>nativeGuideResult,blocked:()=>nativeActivity()||nativeOtherBusy(),closing:()=>closing,
 runArchive:archiveOperation,ensureContext:()=>{ensureContext();return context},play:listenBuffer,
 stop:()=>stopPlayback(''),playing:()=>reviewing&&reviewKind==='native-archive',playSequence:listenFavoriteSequence,sequencePlaying:status=>favoriteSequenceActive()&&reviewStatus===status,download:downloadBytes,resume:resumeNativePractice,observe:openNativeArchiveObservation,pruneObserved:pruneNativeArchiveObservation
});
archiveSequenceView=createFavoriteSequenceView({
 ids:{panel:'archiveSequencePanel',rows:'archiveSequenceRows',selection:'archiveSequenceSelection',play:'playArchiveSequence',stop:'stopArchiveSequence',status:'archiveSequenceStatus'},
 dataKey:'archiveSequenceId',blocked:()=>nativeActivity()||nativeOtherBusy(),plan:archiveFavoriteSequence,
 describe:row=>songLabelText(row)+({external:'別プレイヤー',demo:'練習用サンプル',local:'端末内音源','local-window':'長い音源の区間'}[JSON.parse(row.reference).kind]??'不明')+'｜'+partLabel(row.part)+'｜曲の'+((row.offsetMs+row.startMs)/1000).toFixed(2)+'〜'+((row.offsetMs+row.endMs)/1000).toFixed(2)+'秒（参考位置）',
 startMs:row=>row.offsetMs+row.startMs,read:id=>store().read(id),play:listenFavoriteSequence,stop:()=>stopPlayback(''),
 playing:status=>favoriteSequenceActive()&&reviewStatus===status
});
updateMode();controls();

}
if(document.documentElement.dataset.previewSchema!==PREVIEW_SCHEMA){showVersionMismatch()}
else{
 try{boot()}catch(e){showVersionMismatch();console.error('Preview initialization failed:',e)}
}
