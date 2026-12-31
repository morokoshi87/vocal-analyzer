// Digital microphone block response, not physical SPL, pitch validity,
// singing quality or voice activity. Does not modify the captured PCM.
export function measureCaptureLevel(samples){
 if(!(samples instanceof Float32Array)||!samples.length||samples.length>2048)throw TypeError('Invalid capture level block');
 let energy=0,peak=0;
 for(const x of samples){if(!Number.isFinite(x))throw TypeError('Invalid capture sample');energy+=x*x;peak=Math.max(peak,Math.abs(x))}
 const rms=Math.sqrt(energy/samples.length),db=20*Math.log10(Math.max(rms,1e-8));
 return {rms,peak,db,percent:Math.max(0,Math.min(100,(db+80)/80*100))};
}
