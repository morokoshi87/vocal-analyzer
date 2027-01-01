// Explicit device-only take archive. Separate metadata/audio stores, one
// atomic transaction per write. No automatic eviction and no network.
import {readReferenceBackup,REFERENCE_LIMIT} from './reference-backup.mjs?v=20270102-0100-a';
import {validateReflection,sameReflection} from './self-review.mjs?v=20270102-0100-a';
import {validateExpressionGoal} from './expression-goal.mjs?v=20270102-0100-a';
import {externalSongLabel,sameSongLabel} from './take-reference.mjs?v=20270102-0100-a';
import {SONG_CAPTURE_MAX_SECONDS} from './capture-window.mjs?v=20270102-0100-a';
import {validateNativeTakeMetadata,NATIVE_TAKE_SCHEMA,NATIVE_TAKE_LIMIT,NATIVE_TAKE_BYTES_LIMIT} from './native-take-metadata.mjs?v=20270102-0100-a';
const DB='vocal-analyzer-song-takes-v1',NATIVE_DB='vocal-analyzer-native-guide-takes-v1',META='metadata',AUDIO='audio';
export const TAKE_STORE_LIMIT=12;
export const GUIDE_TAKE_SCHEMA='vocal-analyzer-song-guide-take-v1';
const MAX_AUDIO_BYTES=72*1024*1024,MAX_GUIDE_BLOB=2*1024*1024;
const partIds=['lead','upper','lower'],int=Number.isSafeInteger;
export function validateTakeMetadata(m){
 if(!m||m.schema!=='vocal-analyzer-song-take-v1'||typeof m.id!=='string'||!/^[a-f0-9-]{36}$/.test(m.id)||
    !int(m.recordedAt)||m.recordedAt<0||m.recordedAt>8640000000000000||
    typeof m.label!=='string'||!m.label.trim()||m.label.length>80||
    !partIds.includes(m.part)||!int(m.offsetMs)||m.offsetMs<0||m.offsetMs>3600000||
    !int(m.startMs)||!int(m.endMs)||m.startMs<0||m.endMs<=m.startMs||m.endMs-m.startMs>SONG_CAPTURE_MAX_SECONDS*1000||
    !int(m.sampleRate)||m.sampleRate<8000||m.sampleRate>96000||
    !int(m.frames)||m.frames!==Math.round((m.endMs-m.startMs)*m.sampleRate/1000)||
    typeof m.reference!=='string'||m.reference.length>REFERENCE_LIMIT||(Object.hasOwn(m,'favorite')&&typeof m.favorite!=='boolean'))throw TypeError('記録の形式を確認できません。');
 const ref=readReferenceBackup(new TextEncoder().encode(m.reference).buffer);
 if(ref.offsetMs!==m.offsetMs||ref.selectedPart!==m.part||m.endMs>ref.durationMs)throw TypeError('録音時の見本を確認できません。');
 if(Object.hasOwn(m,'songLabel')){
  const label=externalSongLabel(m.songLabel);
  if(ref.kind!=='external'||!label||label!==m.songLabel)throw TypeError('録音時の曲名を確認できません。');
 }
 return {schema:m.schema,id:m.id,recordedAt:m.recordedAt,label:m.label,part:m.part,offsetMs:m.offsetMs,
  startMs:m.startMs,endMs:m.endMs,sampleRate:m.sampleRate,frames:m.frames,reference:m.reference,...(Object.hasOwn(m,'songLabel')?{songLabel:m.songLabel}:{}),...(Object.hasOwn(m,'favorite')?{favorite:m.favorite}:{}),...(Object.hasOwn(m,'goal')?{goal:validateExpressionGoal(m.goal)}:{}),...(Object.hasOwn(m,'reflection')?{reflection:validateReflection(m.reflection)}:{})};
}
// Approximate-clock recordings deliberately use a separate schema. The
// nominal guide interval and actual decoded sample count are not equated.
export function validateGuideMetadata(m){
 if(!m||m.schema!==GUIDE_TAKE_SCHEMA||typeof m.id!=='string'||!/^[a-f0-9-]{36}$/.test(m.id)||
    !int(m.recordedAt)||m.recordedAt<0||m.recordedAt>8640000000000000||
    typeof m.label!=='string'||!m.label.trim()||m.label.length>80||
    !partIds.includes(m.part)||!int(m.offsetMs)||m.offsetMs<0||m.offsetMs>3600000||!int(m.startMs)||!int(m.endMs)||m.startMs<0||m.endMs-m.startMs<500||m.endMs-m.startMs>14000||
    !int(m.sampleRate)||m.sampleRate<8000||m.sampleRate>96000||!int(m.frames)||m.frames<1||m.frames>m.sampleRate*15||
    ![1,2].includes(m.channelCount)||!int(m.blobBytes)||m.blobBytes<1||m.blobBytes>MAX_GUIDE_BLOB||
    !Number.isFinite(m.referenceLeadMs)||Math.abs(m.referenceLeadMs-200)>1||
    typeof m.reference!=='string'||m.reference.length>REFERENCE_LIMIT||(Object.hasOwn(m,'favorite')&&typeof m.favorite!=='boolean')||
    Object.hasOwn(m,'songLabel')||!Array.isArray(m.playbackVolumes)||m.playbackVolumes.length<1||m.playbackVolumes.length>2)throw TypeError('試用録音の形式を確認できません。');
 const planned=(m.endMs-m.startMs+m.referenceLeadMs)/1000;
 if(m.frames/m.sampleRate<planned-.12||m.frames/m.sampleRate>planned+.45)throw TypeError('試用録音の長さを確認できません。');
 const ref=readReferenceBackup(new TextEncoder().encode(m.reference).buffer);
 if(!['local','demo','local-window'].includes(ref.kind)||ref.offsetMs!==m.offsetMs||ref.selectedPart!==m.part||m.endMs>ref.durationMs)throw TypeError('録音時の見本を確認できません。');
 const playbackVolumes=m.playbackVolumes.map(t=>{
  if(!t||!['mix','vocal','accompaniment'].includes(t.id)||!int(t.volume)||t.volume<0||t.volume>100)throw TypeError('録音時の音量を確認できません。');
  return {id:t.id,volume:t.volume};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 if(new Set(playbackVolumes.map(t=>t.id)).size!==playbackVolumes.length||playbackVolumes.length>1&&playbackVolumes.some(t=>t.id==='mix'))throw TypeError('録音時の音源を確認できません。');
 return {schema:m.schema,id:m.id,recordedAt:m.recordedAt,label:m.label,part:m.part,offsetMs:m.offsetMs,startMs:m.startMs,endMs:m.endMs,
  sampleRate:m.sampleRate,frames:m.frames,channelCount:m.channelCount,blobBytes:m.blobBytes,referenceLeadMs:m.referenceLeadMs,
  playbackVolumes,reference:m.reference,...(Object.hasOwn(m,'favorite')?{favorite:m.favorite}:{}),...(Object.hasOwn(m,'goal')?{goal:validateExpressionGoal(m.goal)}:{}),...(Object.hasOwn(m,'reflection')?{reflection:validateReflection(m.reflection)}:{})};
}
function validateArchiveMetadata(m){return m?.schema===GUIDE_TAKE_SCHEMA?validateGuideMetadata(m):validateTakeMetadata(m)}

// These are reference ranges from saved records, not evidence of the
// identity of the user's song or the physical capture clock.
export function archiveFavoriteSequence(selected){
 if(!Array.isArray(selected)||selected.length<2||selected.length>6)throw Error('聞くベスト候補を2〜6件選んでください。');
 const rows=selected.map(validateArchiveMetadata).sort((a,b)=>(a.offsetMs+a.startMs)-(b.offsetMs+b.startMs));
 if(rows.some(row=>row.favorite!==true)||new Set(rows.map(row=>row.id)).size!==rows.length)
  throw Error('異なるベスト候補を選んでください。');
 const first=rows[0],kind=JSON.parse(first.reference).kind;
 if(rows.some(row=>row.part!==first.part))throw Error('同じパートの候補を選んでください。');
 if(rows.some(row=>!sameSongLabel(row,first)))throw Error('記録した曲名が同じ候補を選んでください。曲名ありと未指定も別に扱います。');
 if(rows.some(row=>row.schema!==first.schema||JSON.parse(row.reference).kind!==kind))
  throw Error('同じ練習方法と録音方式の候補を選んでください。');
 for(let i=1;i<rows.length;i++)if(rows[i].offsetMs+rows[i].startMs<rows[i-1].offsetMs+rows[i-1].endMs)
  throw Error('重なる範囲からは1件だけ選んでください。');
 return Object.freeze(rows.map(Object.freeze));
}
function audioBytes(m){return m.frames*4*(m.channelCount??1)+(m.blobBytes??0)}
function validateGuideAudio(data,meta){
 if(!data||!Array.isArray(data.channels)||data.channels.length!==meta.channelCount||
    !(data.blob instanceof Blob)||data.blob.size!==meta.blobBytes||!/^audio\/webm(?:;codecs=opus)?$/i.test(data.blob.type))throw TypeError('保存した試用録音を読み取れません。');
 for(const pcm of data.channels)validatePCM(pcm,meta);
 return {channels:data.channels,blob:data.blob};
}
async function validateCapacity(m,meta,validate=validateArchiveMetadata,limit=TAKE_STORE_LIMIT,byteLimit=MAX_AUDIO_BYTES){
 const rows=await request(m.getAll(null,limit+1));
 if(rows.length>=limit)throw Error('録音履歴は'+limit+'件までです。必要な録音を保存してから、不要な記録を削除してください。');
 const bytes=rows.map(validate).reduce((sum,row)=>sum+audioBytes(row),0);
 if(bytes+audioBytes(meta)>byteLimit)throw Error('録音履歴の容量上限です。必要な録音ファイルを保存してから、不要な記録を削除してください。');
}
function validatePCM(pcm,meta){
 if(!(pcm instanceof Float32Array)||pcm.length!==meta.frames||pcm.some(x=>!Number.isFinite(x)))throw TypeError('保存した録音を読み取れません。');
 return pcm;
}
function request(req){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('端末の記録を読み取れません。'))})}
function settled(tx){
 return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('記録処理を中止しました。'));tx.onerror=()=>{}});
}
async function open(factory,name=DB){
 if(!factory)throw Error('このブラウザでは録音履歴を利用できません。');
 const req=factory.open(name,1);
 return new Promise((resolve,reject)=>{
  let blocked=false;
  req.onupgradeneeded=()=>{const db=req.result;db.createObjectStore(META,{keyPath:'id'});db.createObjectStore(AUDIO,{keyPath:'id'})};
  req.onerror=()=>reject(req.error||Error('記録を開けません。'));
  req.onblocked=()=>{blocked=true;reject(Error('別タブの記録画面を閉じてください。'))};
  req.onsuccess=()=>{const db=req.result;if(blocked){db.close();return}db.onversionchange=()=>db.close();resolve(db)};
 });
}
function makeStore(factory,native=false){
 const validate=native?validateNativeTakeMetadata:validateArchiveMetadata,limit=native?NATIVE_TAKE_LIMIT:TAKE_STORE_LIMIT,byteLimit=native?NATIVE_TAKE_BYTES_LIMIT:MAX_AUDIO_BYTES;
 async function use(mode,handler){
  const db=await open(factory,native?NATIVE_DB:DB);
  try{
   const tx=db.transaction([META,AUDIO],mode),done=settled(tx);
   // Always observe abort even when the request error is the first failure.
   done.catch(()=>{});
   try{const result=await handler(tx.objectStore(META),tx.objectStore(AUDIO));await done;return result}
   catch(e){try{tx.abort()}catch{}await done.catch(()=>{});throw e}
  }finally{db.close()}
 }
 return Object.freeze({
  async save(metadata,pcm){
   if(native)throw TypeError('通常録音と長いMP3の試用録音は別の履歴です。');
   const meta=validateTakeMetadata(metadata);validatePCM(pcm,meta);
   return use('readwrite',async(m,a)=>{
    await validateCapacity(m,meta,validate,limit,byteLimit);
    await Promise.all([request(m.add(meta)),request(a.add({id:meta.id,pcm}))]);return meta;
   });
  },
  async saveGuide(metadata,data){
   const meta=native?validateNativeTakeMetadata(metadata):validateGuideMetadata(metadata),audio=validateGuideAudio(data,meta);
   if(native)await checkNativeBlob(audio.blob);
   return use('readwrite',async(m,a)=>{
    await validateCapacity(m,meta,validate,limit,byteLimit);
    await Promise.all([request(m.add(meta)),request(a.add({id:meta.id,...audio}))]);return meta;
   });
  },
  async list(){return use('readonly',async(m)=>{
   const rows=await request(m.getAll(null,limit+1));
   if(rows.length>limit)throw Error('保存件数を確認できません。');
   return rows.map(validate).sort((a,b)=>b.recordedAt-a.recordedAt||a.id.localeCompare(b.id));
  })},
  async read(id){const result=await use('readonly',async(m,a)=>{
   const [row,data]=await Promise.all([request(m.get(id)),request(a.get(id))]);
   if(!row||!data||row.id!==id||data.id!==id)throw Error('記録が見つかりません。');
   const metadata=validate(row);return metadata.schema===GUIDE_TAKE_SCHEMA||metadata.schema===NATIVE_TAKE_SCHEMA?{metadata,...validateGuideAudio(data,metadata)}:{metadata,pcm:validatePCM(data.pcm,metadata)};
  });if(native)await checkNativeBlob(result.blob);return result},
  async setFavorite(id,value){
   if(typeof value!=='boolean')throw TypeError('ベスト候補の設定を確認できません。');
   return use('readwrite',async(m,a)=>{
    const [raw,audioKey]=await Promise.all([request(m.get(id)),request(a.getKey(id))]);
    if(!raw||audioKey!==id||raw.id!==id)throw Error('記録が見つかりません。');
    // Update only the user's mark; keep all original metadata, including
    // fields that a newer version may already have saved.
    const changed={...raw,favorite:value};const meta=validate(changed);
    await request(m.put(changed));return meta;
   });
  },
  async setReflection(id,expected,value){
   const prev=expected==null?null:validateReflection(expected),next=value==null?null:validateReflection(value);
   return use('readwrite',async(m,a)=>{
    const [raw,audioKey]=await Promise.all([request(m.get(id)),request(a.getKey(id))]);
    if(!raw||audioKey!==id||raw.id!==id)throw Error('記録が見つかりません。');
    const current=validate(raw);
    if(!sameReflection(current.reflection,prev))throw Error('別の画面で振り返りが変更されました。一覧から開き直してください。');
    // Compare-and-set only the reflection. Keep the original goal,
    // other metadata, newer unknown fields and audio store untouched.
    const changed={...raw};if(next)changed.reflection=next;else delete changed.reflection;
    const meta=validate(changed);await request(m.put(changed));return meta;
   });
  },
  async remove(id){return use('readwrite',async(m,a)=>{await Promise.all([request(m.delete(id)),request(a.delete(id))]);})}
 });
}

// Keep new format in a separate capped DB so already-open older builds
// continue reading their existing history, without migration or eviction.
// Native takes may be listed in a future unified UI but are not strict takes.
async function checkNativeBlob(blob){
 const h=new Uint8Array(await blob.slice(0,4).arrayBuffer());
 if(h.length!==4||h[0]!==0x1a||h[1]!==0x45||h[2]!==0xdf||h[3]!==0xa3)throw TypeError('試用録音のWebM形式を確認できません。');
}
export function createTakeStore(factory=globalThis.indexedDB){return makeStore(factory)}
export function createNativeTakeStore(factory=globalThis.indexedDB){
 const store=makeStore(factory,true);
 return Object.freeze({save:store.saveGuide,list:store.list,read:store.read,setFavorite:store.setFavorite,setReflection:store.setReflection,remove:store.remove});
}
