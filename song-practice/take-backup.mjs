// Explicit, portable one-take backup: bounded UTF-8 metadata and exact
// little-endian Float32 microphone PCM. No source-file audio or network.
import {validateTakeMetadata} from './take-store.mjs?v=20261231-1650-a';
const MAGIC='VATK0001',HEADER=12,META_MAX=256*1024;
export const TAKE_BACKUP_MAX_BYTES=HEADER+META_MAX+96000*15*4;
function invalid(){throw TypeError('録音バックアップの形式を確認できません。')}
export function encodeTakeBackup(metadata,pcm){
 const meta=validateTakeMetadata(metadata);
 if(!(pcm instanceof Float32Array)||pcm.length!==meta.frames||pcm.some(x=>!Number.isFinite(x)))invalid();
 const bytes=new TextEncoder().encode(JSON.stringify(meta));
 if(!bytes.length||bytes.length>META_MAX)invalid();
 const out=new ArrayBuffer(HEADER+bytes.length+pcm.length*4),v=new DataView(out);
 for(let i=0;i<MAGIC.length;i++)v.setUint8(i,MAGIC.charCodeAt(i));
 v.setUint32(8,bytes.length,true);new Uint8Array(out,HEADER,bytes.length).set(bytes);
 let offset=HEADER+bytes.length;
 for(let i=0;i<pcm.length;i++)v.setFloat32(offset+i*4,pcm[i],true);
 return out;
}
export function readTakeBackup(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<HEADER+1+4||buffer.byteLength>TAKE_BACKUP_MAX_BYTES)invalid();
 const v=new DataView(buffer);
 for(let i=0;i<MAGIC.length;i++)if(v.getUint8(i)!==MAGIC.charCodeAt(i))invalid();
 const len=v.getUint32(8,true),offset=HEADER+len;
 if(!len||len>META_MAX||offset+4>buffer.byteLength)invalid();
 let raw;try{raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,HEADER,len)))}catch{invalid()}
 const meta=validateTakeMetadata(raw);
 // Do not silently drop metadata from a newer version on restore.
 if(Object.keys(raw).some(k=>!Object.hasOwn(meta,k))||buffer.byteLength!==offset+meta.frames*4)invalid();
 const pcm=new Float32Array(meta.frames);
 for(let i=0;i<pcm.length;i++){const x=v.getFloat32(offset+i*4,true);if(!Number.isFinite(x))invalid();pcm[i]=x}
 return {metadata:meta,pcm};
}
