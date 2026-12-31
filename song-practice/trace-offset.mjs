// A display-only adjustment; never changes the recorded PCM, timestamps,
// source/latency support, reference notes or measured original take.
export const MAX_TRACE_OFFSET_MS=2000;
export function shiftTraceForDisplay(points,offsetMs,range){
 if(!Array.isArray(points)||!Number.isSafeInteger(offsetMs)||Math.abs(offsetMs)>MAX_TRACE_OFFSET_MS||
   !Number.isFinite(range?.clipStartMs)||!Number.isFinite(range?.clipEndMs)||range.clipEndMs<=range.clipStartMs)throw TypeError('表示位置を確認してください。');
 return points.filter(p=>Number.isFinite(p?.ms)&&Number.isFinite(p.hz)&&Number.isFinite(p.midi))
  .map(p=>({...p,ms:p.ms+offsetMs}))
  .filter(p=>p.ms>=range.clipStartMs&&p.ms<range.clipEndMs);
}
