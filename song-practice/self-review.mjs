// The user's own reflection for one recording, never an AI score.
// The absent value is intentionally distinct from an empty review object.
export const REFLECTION_TEXT_LIMIT=160;
function validText(s){
 return typeof s==='string'&&s===s.trim()&&s.length<=REFLECTION_TEXT_LIMIT&&!/[\u0000-\u001f\u007f]/.test(s);
}
function invalid(){throw TypeError('振り返りは各160文字以内の短い文にしてください。')}
export function validateReflection(r){
 if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==3||
    !Object.hasOwn(r,'good')||!Object.hasOwn(r,'next')||!Object.hasOwn(r,'updatedAt')||
    !validText(r.good)||!validText(r.next)||(!r.good&&!r.next)||
    !Number.isSafeInteger(r.updatedAt)||r.updatedAt<0||r.updatedAt>8640000000000000)invalid();
 return Object.freeze({good:r.good,next:r.next,updatedAt:r.updatedAt});
}
export function makeReflection(good,next,updatedAt){
 if(typeof good!=='string'||typeof next!=='string')invalid();
 good=good.trim();next=next.trim();
 return !good&&!next?null:validateReflection({good,next,updatedAt});
}
export function sameReflection(a,b){
 if(a==null||b==null)return a==null&&b==null;
 return a.good===b.good&&a.next===b.next&&a.updatedAt===b.updatedAt;
}
