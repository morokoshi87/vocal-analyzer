// Explicit device-only take archive. Separate metadata/audio stores, one
// atomic transaction per write. No automatic eviction and no network.
import {readReferenceBackup,REFERENCE_LIMIT} from './reference-backup.mjs?v=20261231-1700-a';
import {SONG_CAPTURE_MAX_SECONDS} from './capture-window.mjs?v=20261231-1700-a';
const DB='vocal-analyzer-song-takes-v1',META='metadata',AUDIO='audio';
export const TAKE_STORE_LIMIT=12;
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
 return {schema:m.schema,id:m.id,recordedAt:m.recordedAt,label:m.label,part:m.part,offsetMs:m.offsetMs,
  startMs:m.startMs,endMs:m.endMs,sampleRate:m.sampleRate,frames:m.frames,reference:m.reference,...(Object.hasOwn(m,'favorite')?{favorite:m.favorite}:{})};
}
function validatePCM(pcm,meta){
 if(!(pcm instanceof Float32Array)||pcm.length!==meta.frames||pcm.some(x=>!Number.isFinite(x)))throw TypeError('保存した録音を読み取れません。');
 return pcm;
}
function request(req){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('端末の記録を読み取れません。'))})}
function settled(tx){
 return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('記録処理を中止しました。'));tx.onerror=()=>{}});
}
async function open(factory){
 if(!factory)throw Error('このブラウザでは録音履歴を利用できません。');
 const req=factory.open(DB,1);
 return new Promise((resolve,reject)=>{
  let blocked=false;
  req.onupgradeneeded=()=>{const db=req.result;db.createObjectStore(META,{keyPath:'id'});db.createObjectStore(AUDIO,{keyPath:'id'})};
  req.onerror=()=>reject(req.error||Error('記録を開けません。'));
  req.onblocked=()=>{blocked=true;reject(Error('別タブの記録画面を閉じてください。'))};
  req.onsuccess=()=>{const db=req.result;if(blocked){db.close();return}db.onversionchange=()=>db.close();resolve(db)};
 });
}
export function createTakeStore(factory=globalThis.indexedDB){
 async function use(mode,handler){
  const db=await open(factory);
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
   const meta=validateTakeMetadata(metadata);validatePCM(pcm,meta);
   return use('readwrite',async(m,a)=>{
    if(await request(m.count())>=TAKE_STORE_LIMIT)throw Error('録音履歴は12件までです。必要な録音をWAV保存してから、不要な記録を削除してください。');
    await Promise.all([request(m.add(meta)),request(a.add({id:meta.id,pcm}))]);return meta;
   });
  },
  async list(){return use('readonly',async(m)=>{
   const rows=await request(m.getAll(null,TAKE_STORE_LIMIT+1));
   if(rows.length>TAKE_STORE_LIMIT)throw Error('保存件数を確認できません。');
   return rows.map(validateTakeMetadata).sort((a,b)=>b.recordedAt-a.recordedAt||a.id.localeCompare(b.id));
  })},
  async read(id){return use('readonly',async(m,a)=>{
   const [row,data]=await Promise.all([request(m.get(id)),request(a.get(id))]);
   if(!row||!data||row.id!==id||data.id!==id)throw Error('記録が見つかりません。');
   const metadata=validateTakeMetadata(row);return {metadata,pcm:validatePCM(data.pcm,metadata)};
  })},
  async setFavorite(id,value){
   if(typeof value!=='boolean')throw TypeError('ベスト候補の設定を確認できません。');
   return use('readwrite',async(m,a)=>{
    const [raw,audioKey]=await Promise.all([request(m.get(id)),request(a.getKey(id))]);
    if(!raw||audioKey!==id||raw.id!==id)throw Error('記録が見つかりません。');
    // Update only the user's mark; keep all original metadata, including
    // fields that a newer version may already have saved.
    const changed={...raw,favorite:value};const meta=validateTakeMetadata(changed);
    await request(m.put(changed));return meta;
   });
  },
  async remove(id){return use('readwrite',async(m,a)=>{await Promise.all([request(m.delete(id)),request(a.delete(id))]);})}
 });
}
