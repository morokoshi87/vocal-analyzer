// Explicit, portable one-take backup. V1 retains its exact mono PCM
// format. V2 retains approximate guide recording PCM and original WebM,
// not the guide source itself. No decoding, network or timing inference.
import {validateTakeMetadata,validateGuideMetadata} from './take-store.mjs?v=20270101-0400-a';
import {validateNativeTakeMetadata} from './native-take-metadata.mjs?v=20270101-0400-a';
const MAGIC='VATK0001',GUIDE_MAGIC='VATK0002',NATIVE_MAGIC='VATK0003',HEADER=12,META_MAX=256*1024;
const STRICT_MAX=HEADER+META_MAX+96000*15*4,WEBM_MAX=2*1024*1024;
export const TAKE_BACKUP_MAX_BYTES=HEADER+META_MAX+96000*15*4*2+WEBM_MAX;
const webmType=t=>typeof t==='string'&&/^audio\/webm(?:;codecs=opus)?$/i.test(t);
function invalid(){throw TypeError('録音バックアップの形式を確認できません。')}
function checkedMeta(raw,validate){
 const meta=validate(raw);
 if(Object.keys(raw).some(k=>!Object.hasOwn(meta,k)))invalid();
 return meta;
}
function checkPCM(pcm,meta){
 if(!(pcm instanceof Float32Array)||pcm.length!==meta.frames||pcm.some(x=>!Number.isFinite(x)))invalid();
}
function packHeader(magic,raw,bodyBytes){
 const bytes=new TextEncoder().encode(JSON.stringify(raw));
 if(!bytes.length||bytes.length>META_MAX)invalid();
 const out=new ArrayBuffer(HEADER+bytes.length+bodyBytes),v=new DataView(out);
 for(let i=0;i<magic.length;i++)v.setUint8(i,magic.charCodeAt(i));
 v.setUint32(8,bytes.length,true);new Uint8Array(out,HEADER,bytes.length).set(bytes);
 return {out,v,offset:HEADER+bytes.length};
}
function writePCM(v,offset,pcm){
 for(let i=0;i<pcm.length;i++)v.setFloat32(offset+i*4,pcm[i],true);
 return offset+pcm.length*4;
}
function readPCM(v,offset,frames){
 const pcm=new Float32Array(frames);
 for(let i=0;i<pcm.length;i++){const x=v.getFloat32(offset+i*4,true);if(!Number.isFinite(x))invalid();pcm[i]=x}
 return pcm;
}
// Basic container signature only; not a decoder or assertion that the
// stored encoded and decoded streams correspond acoustically.
function webmSignature(bytes){
 return bytes.length>=4&&bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
}
export function encodeTakeBackup(metadata,pcm){
 const meta=validateTakeMetadata(metadata);checkPCM(pcm,meta);
 const {out,v,offset}=packHeader(MAGIC,meta,pcm.length*4);
 writePCM(v,offset,pcm);return out;
}
async function encodeCompressedBackup(metadata,channels,blob,magic,validate){
 const meta=checkedMeta(metadata,validate);
 if(!Array.isArray(channels)||channels.length!==meta.channelCount||
    !(blob instanceof Blob)||blob.size!==meta.blobBytes||!webmType(blob.type))invalid();
 for(const pcm of channels)checkPCM(pcm,meta);
 const webm=new Uint8Array(await blob.arrayBuffer());
 if(webm.length!==meta.blobBytes||!webmSignature(webm))invalid();
 const {out,v,offset}=packHeader(magic,{metadata:meta,blobType:blob.type},meta.frames*4*meta.channelCount+webm.length);
 let pos=offset;for(const pcm of channels)pos=writePCM(v,pos,pcm);
 new Uint8Array(out,pos,webm.length).set(webm);return out;
}
export function encodeGuideBackup(metadata,channels,blob){return encodeCompressedBackup(metadata,channels,blob,GUIDE_MAGIC,validateGuideMetadata)}
export function encodeNativeTakeBackup(metadata,channels,blob){return encodeCompressedBackup(metadata,channels,blob,NATIVE_MAGIC,validateNativeTakeMetadata)}
function readBackup(buffer,native=false){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<HEADER+1+4||buffer.byteLength>TAKE_BACKUP_MAX_BYTES)invalid();
 const v=new DataView(buffer),magic=String.fromCharCode(...new Uint8Array(buffer,0,8));
 if(native?magic!==NATIVE_MAGIC:(magic!==MAGIC&&magic!==GUIDE_MAGIC||magic===MAGIC&&buffer.byteLength>STRICT_MAX))invalid();
 const len=v.getUint32(8,true),offset=HEADER+len;
 if(!len||len>META_MAX||offset+4>buffer.byteLength)invalid();
 let raw;try{raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,HEADER,len)))}catch{invalid()}
 if(magic===MAGIC){
  const meta=checkedMeta(raw,validateTakeMetadata);
  if(buffer.byteLength!==offset+meta.frames*4)invalid();
  return {metadata:meta,pcm:readPCM(v,offset,meta.frames)};
 }
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==2||
    !Object.hasOwn(raw,'metadata')||!webmType(raw.blobType))invalid();
 const meta=checkedMeta(raw.metadata,native?validateNativeTakeMetadata:validateGuideMetadata);
 if(!native&&raw.metadata.playbackVolumes.some(t=>Object.keys(t).some(k=>!['id','volume'].includes(k))))invalid();
 const blobOffset=offset+meta.frames*4*meta.channelCount;
 if(buffer.byteLength!==blobOffset+meta.blobBytes||meta.blobBytes>WEBM_MAX)invalid();
 const webm=new Uint8Array(buffer,blobOffset,meta.blobBytes);
 if(!webmSignature(webm))invalid();
 const channels=Array.from({length:meta.channelCount},(_,c)=>readPCM(v,offset+c*meta.frames*4,meta.frames));
 return {metadata:meta,channels,blob:new Blob([webm],{type:raw.blobType})};
}

// Separate reader prevents an older/ordinary restore flow from treating
// a new native recording as a strict take or a fixed 200ms guide take.
export function readTakeBackup(buffer){return readBackup(buffer)}
export function readNativeTakeBackup(buffer){return readBackup(buffer,true)}
