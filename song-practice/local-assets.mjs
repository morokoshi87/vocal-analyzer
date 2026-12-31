// First, bounded offline import for short PCM/float WAV or bounded MP3 files that the user
// explicitly selects. No URL/fetch, audio separation, auto-alignment,
// playback, saving, microphone, or account access.
export const LOCAL_ASSET_LIMITS=Object.freeze({
 fileBytes:12*1024*1024,totalFileBytes:24*1024*1024,durationSeconds:60,
 decodedBytes:48*1024*1024,peakDecodedBytes:64*1024*1024
});
const fail=message=>{throw new TypeError(message)};
const finite=Number.isFinite;
const safeInt=Number.isSafeInteger;
export const WAVE_WINDOW_LIMITS=Object.freeze({sourceBytes:512*1024*1024,sourceSeconds:3600,headerChunks:128});
function four(v,at){return String.fromCharCode(v.getUint8(at),v.getUint8(at+1),v.getUint8(at+2),v.getUint8(at+3))}
function readWaveFormat(v,start){
 const code=v.getUint16(start,true),channels=v.getUint16(start+2,true),sampleRate=v.getUint32(start+4,true),
  byteRate=v.getUint32(start+8,true),blockAlign=v.getUint16(start+12,true),bits=v.getUint16(start+14,true);
 if(!(code===1&&[8,16,24,32].includes(bits)||code===3&&bits===32)||
    ![1,2].includes(channels)||sampleRate<8000||sampleRate>96000||
    blockAlign!==channels*bits/8||byteRate!==sampleRate*blockAlign)fail('対応外のWAV形式です（PCM/32bit float、モノラル・ステレオ）。');
 return {channels,sampleRate,blockAlign,bits,code};
}
function checkedWindow(w){
 if(!w||!safeInt(w.startSeconds)||!safeInt(w.lengthSeconds)||w.startSeconds<0||
    w.lengthSeconds<1||w.lengthSeconds>LOCAL_ASSET_LIMITS.durationSeconds||
    w.startSeconds+w.lengthSeconds>WAVE_WINDOW_LIMITS.sourceSeconds)fail('切り出す開始位置と長さを1秒単位で指定してください（長さ1〜60秒）。');
 return {startSeconds:w.startSeconds,lengthSeconds:w.lengthSeconds};
}
async function fileSlice(file,start,end,check){
 check();
 if(!safeInt(start)||!safeInt(end)||start<0||end<=start||end>file.size)fail('WAVの情報が途中で切れています。');
 const part=await file.slice(start,end).arrayBuffer();check();
 if(!(part instanceof ArrayBuffer)||part.byteLength!==end-start)fail('ファイルの読み込みに失敗しました。');
 return new DataView(part);
}
// Scan only RIFF/chunk headers, skipping payloads, then copy exactly the
// selected complete PCM frames. Whole-second boundaries are exact at all
// supported integer sample rates. No global decode, resampling or padding.
export async function planWaveWindow(file,window,check=()=>{}){
 const w=checkedWindow(window);
 if(!file||!safeInt(file.size)||file.size<44||file.size>WAVE_WINDOW_LIMITS.sourceBytes||typeof file.slice!=='function')fail('切り出しは512MiB以内のWAVに対応します。');
 const first=await fileSlice(file,0,12,check);
 if(four(first,0)!=='RIFF'||four(first,8)!=='WAVE'||first.getUint32(4,true)+8!==file.size)fail('切り出しは対応するWAVのみです。MP3は短いファイルを読み込んでください。');
 let format=null,dataOffset=null,dataBytes=0,chunks=0;
 for(let at=12;at<file.size;){
  if(++chunks>WAVE_WINDOW_LIMITS.headerChunks)fail('WAVのチャンク数が上限を超えています。');
  const h=await fileSlice(file,at,at+8,check),kind=four(h,0),length=h.getUint32(4,true),start=at+8,next=start+length+length%2;
  if(next>file.size)fail('WAVの情報が途中で切れています。');
  if(kind==='fmt '){
   if(format||length<16)fail('WAVの形式情報が不正です。');
   format=readWaveFormat(await fileSlice(file,start,start+16,check),0);
  }else if(kind==='data'){
   if(dataOffset!==null||!length)fail('WAVの音声部分が不正です。');
   dataOffset=start;dataBytes=length;
  }
  at=next;
 }
 if(!format||dataOffset===null||dataBytes%format.blockAlign)fail('WAVの音声情報が不正です。');
 const frames=dataBytes/format.blockAlign,firstFrame=w.startSeconds*format.sampleRate,count=w.lengthSeconds*format.sampleRate;
 if(frames>format.sampleRate*WAVE_WINDOW_LIMITS.sourceSeconds||firstFrame+count>frames)fail('切り出す区間が音源の長さを超えています（音源は60分以内）。');
 const length=count*format.blockAlign,headerSize=format.code===3?56:44,bytes=headerSize+length+length%2;
 if(bytes>LOCAL_ASSET_LIMITS.fileBytes)fail('切り出した区間が大きすぎます。短くしてください（12MiBまで）。');
 return Object.freeze({...format,format:'wav',frames:count,duration:w.lengthSeconds,offsetMs:w.startSeconds*1000,
  sourceStart:dataOffset+firstFrame*format.blockAlign,length,headerSize,bytes});
}
export async function materializeWaveWindow(file,plan,check=()=>{}){
 // The only large read is the validated selected payload. The source
 // bytes are untouched, and the rebuilt RIFF's pad isn't an audio frame.
 const data=await fileSlice(file,plan.sourceStart,plan.sourceStart+plan.length,check);
 const out=new ArrayBuffer(plan.bytes),v=new DataView(out);
 const tag=(p,s)=>{for(let i=0;i<s.length;i++)v.setUint8(p+i,s.charCodeAt(i))};
 tag(0,'RIFF');v.setUint32(4,out.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,plan.code,true);v.setUint16(22,plan.channels,true);v.setUint32(24,plan.sampleRate,true);
 v.setUint32(28,plan.sampleRate*plan.blockAlign,true);v.setUint16(32,plan.blockAlign,true);v.setUint16(34,plan.bits,true);
 if(plan.code===3){tag(36,'fact');v.setUint32(40,4,true);v.setUint32(44,plan.frames,true)}
 tag(plan.headerSize-8,'data');v.setUint32(plan.headerSize-4,plan.length,true);
 new Uint8Array(out,plan.headerSize,plan.length).set(new Uint8Array(data.buffer));
 check();return out;
}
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
   format=readWaveFormat(v,start);
  }else if(kind==='data'){
   if(dataBytes!==null||length===0)fail('WAVの音声部分が不正です。');
   dataBytes=length;
  }
  at=next;
 }
 if(!format||dataBytes===null||dataBytes%format.blockAlign!==0)fail('WAVの音声情報が不正です。');
 const frames=dataBytes/format.blockAlign,duration=frames/format.sampleRate;
 if(duration<=0||duration>LOCAL_ASSET_LIMITS.durationSeconds)fail('試験版では1音源60秒までです。短い区間を選んでください。');
 return Object.freeze({...format,format:'wav',frames,duration});
}
// Count complete Layer III frames, not the duration claimed by metadata.
// Limit to a constant sample rate/channel count and conventional frame sizes.
// Remove ID3 tags before native decoding, preserving MPEG gapless metadata.
const MP3_BITRATE_V1=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
const MP3_BITRATE_V2=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
export function readLocalMp3Info(bytes){
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<4||bytes.byteLength>LOCAL_ASSET_LIMITS.fileBytes)fail('短いMP3音源を選んでください。');
 const v=new DataView(bytes),bad=()=>fail('対応するMP3形式ではありません（一定のサンプルレート・モノラルまたはステレオ）。');
 let start=0,end=bytes.byteLength;
 if(end>=10&&String.fromCharCode(v.getUint8(0),v.getUint8(1),v.getUint8(2))==='ID3'){
  const major=v.getUint8(3),flags=v.getUint8(5);
  if(![2,3,4].includes(major)||v.getUint8(4)===255||flags&(major===2?0x3f:major===3?0x1f:0x1f))bad(); // no footer
  let tagSize=0;
  for(let i=6;i<10;i++){const x=v.getUint8(i);if(x&128)bad();tagSize=tagSize*128+x}
  start=10+tagSize;
 }
 if(end-start>=128&&String.fromCharCode(v.getUint8(end-128),v.getUint8(end-127),v.getUint8(end-126))==='TAG')end-=128;
 let sampleRate=null,channels=null,samplesPerFrame=null,count=0,firstHeader=null;
 for(let at=start;at<end;){
  if(at+4>end)bad();
  const h=v.getUint32(at),version=(h>>>19)&3,layer=(h>>>17)&3,bi=(h>>>12)&15,si=(h>>>10)&3;
  if((h>>>21)!==0x7ff||version===1||layer!==1||bi===0||bi===15||si===3||(h&3)===2)bad();
  const rate=[44100,48000,32000][si]/(version===3?1:version===2?2:4),
   ch=((h>>>6)&3)===3?1:2,spf=version===3?1152:576,
   bitrate=(version===3?MP3_BITRATE_V1:MP3_BITRATE_V2)[bi]*1000,
   length=Math.floor(spf/8*bitrate/rate)+((h>>>9)&1),
   side=version===3?(ch===1?17:32):(ch===1?9:17),crc=((h>>>16)&1)?0:2;
  if(length<4+crc+side||at+length>end)bad();
  if(count===0){sampleRate=rate;channels=ch;samplesPerFrame=spf;firstHeader={length,side,crc}}
  else if(sampleRate!==rate||channels!==ch||samplesPerFrame!==spf)bad();
  count++;
  if(count*spf/rate>LOCAL_ASSET_LIMITS.durationSeconds)fail('試験版では1音源60秒までです。短い区間を選んでください。');
  at+=length;
 }
 if(count<3)bad();
 // Reject implausible container hints before passing compressed data to
 // the browser. The physical frame walk remains the authoritative bound.
 const firstEnd=start+firstHeader.length,tag=start+4+firstHeader.crc+firstHeader.side;
 if(start+40<=firstEnd&&four(v,start+36)==='VBRI')bad(); // unsupported seek table
 if(tag+8<=firstEnd&&['Xing','Info'].includes(four(v,tag))){
  const flags=v.getUint32(tag+4);let cursor=tag+8;
  if(flags>15)bad();
  if(flags&1){if(cursor+4>firstEnd)bad();const n=v.getUint32(cursor);if(n!==count&&n!==count-1)bad();cursor+=4}
  if(flags&2){if(cursor+4>firstEnd||v.getUint32(cursor)!==end-start)bad();cursor+=4}
  if(flags&4)cursor+=100;
  if(flags&8)cursor+=4;
  if(cursor>firstEnd)bad();
 }
 const frames=count*samplesPerFrame;
 return Object.freeze({format:'mp3',channels,sampleRate,frames,duration:frames/sampleRate,samplesPerFrame,start,end});
}
export function readLocalAudioInfo(bytes){
 if(bytes instanceof ArrayBuffer&&bytes.byteLength>=12&&four(new DataView(bytes),0)==='RIFF')return readLocalWaveInfo(bytes);
 return readLocalMp3Info(bytes);
}
function fileEntry(id,file,window){
 if(!file||typeof file.name!=='string'||!file.name.trim()||!safeInt(file.size)||file.size<=0||
    file.size>(window?WAVE_WINDOW_LIMITS.sourceBytes:LOCAL_ASSET_LIMITS.fileBytes)||typeof file.arrayBuffer!=='function'||window&&typeof file.slice!=='function')fail(window?'切り出しは512MiB以内のWAVを選んでください。':'音源ファイルを選んでください（1ファイル12MBまで）。');
 return {id,file};
}
function selectedEntries({mode,files,commonOrigin=false,window=null}={}){
 if(window!==null)window=checkedWindow(window);
 if(!files||typeof files!=='object')fail('音源を選んでください。');
 const ids=Object.keys(files);
 if(mode==='mix'){
  if(ids.length!==1||ids[0]!=='mix')fail('混合音源は1ファイルだけ指定してください。');
 }else if(mode==='separate'){
  if(!ids.length||ids.length>2||ids.some(k=>!['accompaniment','vocal'].includes(k)))fail('伴奏・歌声を別々に指定してください。');
  if(ids.length===2&&commonOrigin!==true)fail('伴奏と歌声が同じ時刻から始まることを確認してください。');
 }else fail('音源の種類を選んでください。');
 const entries=ids.map(id=>fileEntry(id,files[id],window));
 if(!window&&entries.reduce((sum,e)=>sum+e.file.size,0)>LOCAL_ASSET_LIMITS.totalFileBytes)fail('音源は合計24MBまでです。');
 return {mode,entries,window,commonOrigin:mode==='separate'&&entries.length===2};
}
function decodedSize(channels,length){return channels*length*4}
const empty=()=>Object.freeze({mode:null,commonOrigin:false,tracks:Object.freeze([]),durationMs:0,decodedBytes:0,windowOffsetMs:null,windowLengthMs:null});
export function createLocalSongAssets(context){
 if(!context||typeof context.decodeAudioData!=='function'||!finite(context.sampleRate)||context.sampleRate<8000||context.sampleRate>96000)fail('この環境では音源を読み込めません。');
 let snapshot=empty(),pending=null;
 const cancelled=Object.freeze({status:'cancelled'});
 async function load(request){
  // decodeAudioData cannot be reliably aborted. Keep the busy lock until
  // the actual decode finishes; an obsolete completion can never commit.
  if(pending)fail('前の読み込みが終わるまでお待ちください。');
  const {mode,entries,commonOrigin,window}=selectedEntries(request);
  const job={cancelled:false};pending=job;
  try{
   const candidates=[];let projected=0,selectedBytes=0;
   const check=()=>{if(job.cancelled)throw Error('cancelled')};
   // Read/preflight all sources before decoding any; no compressed-file
   // decoder is invoked until its bounded layout is checked.
   for(const {id,file} of entries){
    const plan=window?await planWaveWindow(file,window,check):null;
    const bytes=plan?null:await file.arrayBuffer();
    if(job.cancelled)return cancelled;
    if(!plan&&(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==file.size))fail('ファイルの読み込みに失敗しました。');
    const info=plan||readLocalAudioInfo(bytes);
    selectedBytes+=plan?plan.bytes:bytes.byteLength;
    if(selectedBytes>LOCAL_ASSET_LIMITS.totalFileBytes)fail('読み込む区間は合計24MiBまでです。');
    // Independent MP3 stem encoders can introduce different offsets.
    // Until those are measured, require WAV for the two-track contract.
    if(entries.length===2&&info.format!=='wav')fail('伴奏と歌声を同時に使う場合は、時刻を揃えたWAVを2つ選んでください。');
    const maxFrames=Math.ceil(info.duration*context.sampleRate)+2;
    projected+=decodedSize(info.channels,maxFrames);
    if(projected>LOCAL_ASSET_LIMITS.decodedBytes||snapshot.decodedBytes+projected>LOCAL_ASSET_LIMITS.peakDecodedBytes)
     fail('音源が大きすぎます。短い区間にするか、今の音源を外してから読み込んでください。');
    candidates.push({id,name:file.name,file,plan,bytes:info.format==='mp3'&&(info.start!==0||info.end!==bytes.byteLength)?bytes.slice(info.start,info.end):bytes,info,maxFrames});
   }
   const tracks=[];let actual=0;
   for(const c of candidates){
    if(job.cancelled)return cancelled;
    // decode may detach the supplied ArrayBuffer; keep metadata separate.
    const bytes=c.plan?await materializeWaveWindow(c.file,c.plan,check):c.bytes;
    if(job.cancelled)return cancelled;
    const b=await context.decodeAudioData(bytes);
    if(job.cancelled)return cancelled;
    const info=c.info,expected=info.duration*context.sampleRate;
    // MPEG decoder delay, Xing info frame and gapless padding can trim a
    // few frames. Do not use the encoded frame count as a precise timeline.
    const trimLimit=info.format==='mp3'?Math.ceil(4*info.samplesPerFrame/info.sampleRate*context.sampleRate)+2:2;
    if(!b||!safeInt(b.length)||b.length<1||b.length>c.maxFrames||
       b.numberOfChannels!==info.channels||b.sampleRate!==context.sampleRate||
       !finite(b.duration)||expected-b.length>trimLimit||b.length-expected>2||
       Math.abs(b.duration-b.length/b.sampleRate)>1e-6)fail('音源の長さや形式を確認できませんでした。');
    actual+=decodedSize(b.numberOfChannels,b.length);
    if(actual>LOCAL_ASSET_LIMITS.decodedBytes||snapshot.decodedBytes+actual>LOCAL_ASSET_LIMITS.peakDecodedBytes)fail('音源が大きすぎます。');
    tracks.push(Object.freeze({id:c.id,name:c.name,durationMs:b.duration*1000,buffer:b}));
   }
   if(job.cancelled)return cancelled;
   // Atomic replacement; neither failure, cancellation, nor a first
   // successful decode followed by a failure may modify the old snapshot.
   snapshot=Object.freeze({mode,commonOrigin,tracks:Object.freeze(tracks),
    durationMs:Math.min(...tracks.map(t=>t.durationMs)),decodedBytes:actual,windowOffsetMs:window?window.startSeconds*1000:null,windowLengthMs:window?window.lengthSeconds*1000:null});
   return {status:'loaded',snapshot};
  }catch(e){if(job.cancelled)return cancelled;throw e}
  finally{if(pending===job)pending=null}
 }
 function cancel(){if(!pending||pending.cancelled)return false;pending.cancelled=true;return true}
 function clear(){if(pending)return false;snapshot=empty();return true}
 return Object.freeze({load,cancel,clear,get current(){return snapshot},get busy(){return !!pending}});
}
