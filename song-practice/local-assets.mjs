// First, bounded offline import for short PCM/float WAV files that the user
// explicitly selects. No URL/fetch, audio separation, auto-alignment,
// playback, saving, microphone, or account access.
export const LOCAL_ASSET_LIMITS=Object.freeze({
 fileBytes:12*1024*1024,totalFileBytes:24*1024*1024,durationSeconds:60,
 decodedBytes:48*1024*1024,peakDecodedBytes:64*1024*1024
});
const fail=message=>{throw new TypeError(message)};
const finite=Number.isFinite;
const safeInt=Number.isSafeInteger;
function four(v,at){return String.fromCharCode(v.getUint8(at),v.getUint8(at+1),v.getUint8(at+2),v.getUint8(at+3))}
export function readLocalWaveInfo(bytes){
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<44||bytes.byteLength>LOCAL_ASSET_LIMITS.fileBytes)fail('短いWAV音源を選んでください（1ファイル12MBまで）。');
 const v=new DataView(bytes),end=v.getUint32(4,true)+8;
 if(four(v,0)!=='RIFF'||four(v,8)!=='WAVE'||end!==v.byteLength)fail('対応するWAVファイルではありません。');
 let format=null,dataBytes=null;
 for(let at=12;at<end;){
  if(at+8>end)fail('WAVの情報が途中で切れています。');
  const kind=four(v,at),length=v.getUint32(at+4,true),start=at+8,next=start+length+(length%2);
  if(next>end)fail('WAVの情報が途中で切れています。');
  if(kind==='fmt '){
   if(format||length<16)fail('WAVの形式情報が不正です。');
   const code=v.getUint16(start,true),channels=v.getUint16(start+2,true),sampleRate=v.getUint32(start+4,true),
    byteRate=v.getUint32(start+8,true),blockAlign=v.getUint16(start+12,true),bits=v.getUint16(start+14,true);
   if(!(code===1&&[8,16,24,32].includes(bits)||code===3&&bits===32)||
      ![1,2].includes(channels)||sampleRate<8000||sampleRate>96000||
      blockAlign!==channels*bits/8||byteRate!==sampleRate*blockAlign)fail('対応外のWAV形式です（PCM/32bit float、モノラル・ステレオ）。');
   format={channels,sampleRate,blockAlign,bits,code};
  }else if(kind==='data'){
   if(dataBytes!==null||length===0)fail('WAVの音声部分が不正です。');
   dataBytes=length;
  }
  at=next;
 }
 if(!format||dataBytes===null||dataBytes%format.blockAlign!==0)fail('WAVの音声情報が不正です。');
 const frames=dataBytes/format.blockAlign,duration=frames/format.sampleRate;
 if(duration<=0||duration>LOCAL_ASSET_LIMITS.durationSeconds)fail('試験版では1音源60秒までです。短い区間を選んでください。');
 return Object.freeze({...format,frames,duration});
}
function fileEntry(id,file){
 if(!file||typeof file.name!=='string'||!file.name.trim()||!safeInt(file.size)||file.size<=0||
    file.size>LOCAL_ASSET_LIMITS.fileBytes||typeof file.arrayBuffer!=='function')fail('音源ファイルを選んでください（1ファイル12MBまで）。');
 return {id,file};
}
function selectedEntries({mode,files,commonOrigin=false}={}){
 if(!files||typeof files!=='object')fail('音源を選んでください。');
 const ids=Object.keys(files);
 if(mode==='mix'){
  if(ids.length!==1||ids[0]!=='mix')fail('混合音源は1ファイルだけ指定してください。');
 }else if(mode==='separate'){
  if(!ids.length||ids.length>2||ids.some(k=>!['accompaniment','vocal'].includes(k)))fail('伴奏・歌声を別々に指定してください。');
  if(ids.length===2&&commonOrigin!==true)fail('伴奏と歌声が同じ時刻から始まることを確認してください。');
 }else fail('音源の種類を選んでください。');
 const entries=ids.map(id=>fileEntry(id,files[id]));
 if(entries.reduce((sum,e)=>sum+e.file.size,0)>LOCAL_ASSET_LIMITS.totalFileBytes)fail('音源は合計24MBまでです。');
 return {mode,entries,commonOrigin:mode==='separate'&&entries.length===2};
}
function decodedSize(channels,length){return channels*length*4}
const empty=()=>Object.freeze({mode:null,commonOrigin:false,tracks:Object.freeze([]),durationMs:0,decodedBytes:0});
export function createLocalSongAssets(context){
 if(!context||typeof context.decodeAudioData!=='function'||!finite(context.sampleRate)||context.sampleRate<8000||context.sampleRate>96000)fail('この環境では音源を読み込めません。');
 let snapshot=empty(),pending=null;
 const cancelled=Object.freeze({status:'cancelled'});
 async function load(request){
  // decodeAudioData cannot be reliably aborted. Keep the busy lock until
  // the actual decode finishes; an obsolete completion can never commit.
  if(pending)fail('前の読み込みが終わるまでお待ちください。');
  const {mode,entries,commonOrigin}=selectedEntries(request);
  const job={cancelled:false};pending=job;
  try{
   const candidates=[];let projected=0;
   // Read/preflight all sources before decoding any; no compressed-file
   // decoder is invoked until its exact bounded PCM layout is confirmed.
   for(const {id,file} of entries){
    const bytes=await file.arrayBuffer();
    if(job.cancelled)return cancelled;
    if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==file.size)fail('ファイルの読み込みに失敗しました。');
    const info=readLocalWaveInfo(bytes),maxFrames=Math.ceil(info.duration*context.sampleRate)+2;
    projected+=decodedSize(info.channels,maxFrames);
    if(projected>LOCAL_ASSET_LIMITS.decodedBytes||snapshot.decodedBytes+projected>LOCAL_ASSET_LIMITS.peakDecodedBytes)
     fail('音源が大きすぎます。短い区間にするか、今の音源を外してから読み込んでください。');
    candidates.push({id,name:file.name,bytes,info,maxFrames});
   }
   const tracks=[];let actual=0;
   for(const c of candidates){
    if(job.cancelled)return cancelled;
    // decode may detach the supplied ArrayBuffer; keep metadata separate.
    const b=await context.decodeAudioData(c.bytes);
    if(job.cancelled)return cancelled;
    const info=c.info,expected=info.duration*context.sampleRate;
    if(!b||!safeInt(b.length)||b.length<1||b.length>c.maxFrames||
       b.numberOfChannels!==info.channels||b.sampleRate!==context.sampleRate||
       !finite(b.duration)||Math.abs(b.length-expected)>2||
       Math.abs(b.duration-b.length/b.sampleRate)>1e-6)fail('音源の長さや形式を確認できませんでした。');
    actual+=decodedSize(b.numberOfChannels,b.length);
    if(actual>LOCAL_ASSET_LIMITS.decodedBytes||snapshot.decodedBytes+actual>LOCAL_ASSET_LIMITS.peakDecodedBytes)fail('音源が大きすぎます。');
    tracks.push(Object.freeze({id:c.id,name:c.name,durationMs:b.duration*1000,buffer:b}));
   }
   if(job.cancelled)return cancelled;
   // Atomic replacement; neither failure, cancellation, nor a first
   // successful decode followed by a failure may modify the old snapshot.
   snapshot=Object.freeze({mode,commonOrigin,tracks:Object.freeze(tracks),
    durationMs:Math.min(...tracks.map(t=>t.durationMs)),decodedBytes:actual});
   return {status:'loaded',snapshot};
  }catch(e){if(job.cancelled)return cancelled;throw e}
  finally{if(pending===job)pending=null}
 }
 function cancel(){if(!pending||pending.cancelled)return false;pending.cancelled=true;return true}
 function clear(){if(pending)return false;snapshot=empty();return true}
 return Object.freeze({load,cancel,clear,get current(){return snapshot},get busy(){return !!pending}});
}
