// A basic voice-training exercise consisting of isolated held pitches and
// pauses. These are mathematical reference tones, not a song, a commercial
// recording, a vocalist, or an automatic transcription.
const intervals=Object.freeze([
 Object.freeze({partId:'lead',start:1,end:3,midi:57}),
 Object.freeze({partId:'upper',start:1,end:3,midi:60}),
 Object.freeze({partId:'lead',start:5,end:7,midi:57}),
 Object.freeze({partId:'upper',start:5,end:7,midi:60})
]);
export const BASIC_DEMO=Object.freeze({
 durationMs:8000,intervals,
 phrases:Object.freeze([
  Object.freeze({start:0,end:1,label:'声を出す準備'}),
  Object.freeze({start:1,end:3,label:'音を伸ばす'}),
  Object.freeze({start:3,end:5,label:'休む'}),
  Object.freeze({start:5,end:7,label:'もう一度、音を伸ばす'})
 ])
});
const rate=24000;
export function makeBasicDemoWave(partId){
 if(!['lead','upper'].includes(partId))throw TypeError('見本音を確認してください。');
 const n=rate*BASIC_DEMO.durationMs/1000,b=new ArrayBuffer(44+n*2),v=new DataView(b);
 const ascii=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i))};
 ascii(0,'RIFF');v.setUint32(4,b.byteLength-8,true);ascii(8,'WAVE');ascii(12,'fmt ');v.setUint32(16,16,true);
 v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);
 v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,n*2,true);
 for(const e of intervals.filter(e=>e.partId===partId)){
  const count=(e.end-e.start)*rate,first=e.start*rate,hz=440*2**((e.midi-69)/12),fade=.025*rate;
  for(let i=0;i<count;i++){
   const envelope=Math.min(1,i/fade,(count-1-i)/fade);
   v.setInt16(44+2*(first+i),Math.round(32767*.12*envelope*Math.sin(2*Math.PI*hz*i/rate)),true);
  }
 }
 return b;
}
export function makeBasicDemoRequest(){
 return {mode:'separate',commonOrigin:true,files:{
  vocal:new File([makeBasicDemoWave('lead')],'主旋律の見本音.wav',{type:'audio/wav'}),
  accompaniment:new File([makeBasicDemoWave('upper')],'上ハモの見本音.wav',{type:'audio/wav'})
 }};
}
export function populateBasicDemo(model){
 for(const e of intervals)model.addEvent({partId:e.partId,start:String(e.start),end:String(e.end),kind:'note',midi:String(e.midi)});
 for(const partId of ['lead','upper'])for(const [start,end] of [[0,1],[3,5],[7,8]]){
  // The browser may round the last sample, leaving a <1ms unsupported tail.
  const endMs=Math.min(end*1000,model.timeline.durationMs);
  if(endMs>start*1000)model.addEvent({partId,start:String(start),end:String(endMs/1000),kind:'rest'});
 }
 for(const e of BASIC_DEMO.phrases)model.addPhrase({start:String(e.start),end:String(e.end),label:e.label});
}
