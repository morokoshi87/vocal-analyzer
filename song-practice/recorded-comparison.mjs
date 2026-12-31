// Exact session-reference identity and identical raw PCM time grids only.
// Neither condition establishes acoustic delay, source identity or quality.
import {sameTakeReference} from './take-reference.mjs?v=20261231-1610-a';
import {RECORDED_PITCH_METHOD} from './recorded-pitch.mjs?v=20261231-1610-a';
export function sameRecordedPitchTake(a,b){
 return sameTakeReference(a,b)&&a!==b&&a.kind===b.kind&&Number.isSafeInteger(a.buffer.length)&&a.buffer.length>0&&a.buffer.length===b.buffer.length;
}
export function canOverlayRecordedPitch(a,b){
 if(!sameRecordedPitchTake(a,b))return false;
 const x=a.analysis,y=b.analysis;
 if(!x||!y||x.method!==RECORDED_PITCH_METHOD||x.method!==y.method||
    x.durationMs!==y.durationMs||x.hopMs!==y.hopMs||!Array.isArray(x.rows)||!Array.isArray(y.rows)||
    x.rows.length<1||x.rows.length!==y.rows.length)return false;
 return x.rows.every((p,i)=>Number.isFinite(p.ms)&&p.ms===y.rows[i]?.ms);
}
