import {referenceBackupMatches,serializeReference,readReferenceBackup,REFERENCE_LIMIT} from './reference-backup.mjs?v=20270101-0800-a';

// A reference is supplied by the user, not inferred from its source name
// or audio. The exact absolute segment and some registered content are required.
export function matchesNativeReference(data,range){
 if(!range||!data)return false;
 const offsetMs=Math.round(range.start*1000),durationMs=range.length*1000;
 return ['external','local-window'].some(kind=>referenceBackupMatches(data,{kind,offsetMs,durationMs}))&&
 (data.timeline.parts.some(p=>p.events.some(e=>e.kind==='note'))||data.timeline.phrases.length>0);
}
export function nativeReferenceSnapshot(data,range){
 if(!matchesNativeReference(data,range))throw TypeError('試用録音と見本の範囲が一致しません。');
 // Canonical compact JSON, no unrecognized properties or audio.
 return JSON.stringify(JSON.parse(serializeReference(data)));
}
export function readNativeReferenceSnapshot(text,range){
 if(typeof text!=='string'||!text.length||text.length>REFERENCE_LIMIT)throw TypeError('試用録音の見本形式を確認できません。');
 const bytes=new TextEncoder().encode(text);
 if(bytes.byteLength>REFERENCE_LIMIT)throw TypeError('試用録音の見本が大きすぎます。');
 const data=readReferenceBackup(bytes.buffer);
 if(nativeReferenceSnapshot(data,range)!==text)throw TypeError('試用録音の見本形式を確認できません。');
 return data;
}
