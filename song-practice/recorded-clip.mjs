// Clip positions are relative to the original captured PCM, never to a
// hand-shifted display or an external player.
export function recordedClip(start,end,durationMs){
 const sec=s=>typeof s==='string'&&/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(s.trim())?Math.round(Number(s)*1000):NaN;
 const a=sec(start),b=sec(end),max=Math.floor(durationMs);
 if(!Number.isFinite(max)||max<50||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b-a<50||b>max)throw TypeError('録音内で0.05秒以上の範囲を指定してください。');
 return {clipStartMs:a,clipEndMs:b};
}
export function clipAround(fraction,durationMs){
 if(!Number.isFinite(fraction)||fraction<0||fraction>1||!Number.isFinite(durationMs)||durationMs<50)throw TypeError('録音の位置を確認してください。');
 const end=Math.floor(durationMs),len=Math.min(1000,end),start=Math.max(0,Math.min(end-len,Math.round(fraction*end-len/2)));
 return {clipStartMs:start,clipEndMs:start+len};
}
