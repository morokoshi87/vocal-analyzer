// AudioWorklet sink: copy only the requested context-frame window, never
// send the input to the output. It does not start a microphone or playback.
class SongCaptureWindow extends AudioWorkletProcessor {
 constructor(options){
  super();
  const {contextStartFrame,endFrame}=options.processorOptions??{};
  this.start=contextStartFrame;this.end=endFrame;this.next=contextStartFrame;
  this.block=new Float32Array(2048);this.used=0;this.closed=false;this.lastFrame=null;
  this.port.onmessage=e=>{if(e.data?.type==='cancel')this.finish('cancelled')};
  if(!Number.isSafeInteger(this.start)||!Number.isSafeInteger(this.end)||
     this.start<0||this.end<=this.start||this.end-this.start>15*sampleRate)this.finish('invalid-window');
 }
 flush(){
  if(!this.used)return;
  const samples=this.used===this.block.length?this.block:this.block.slice(0,this.used);
  this.port.postMessage({type:'samples',frame:this.next-this.used,samples},[samples.buffer]);
  this.block=new Float32Array(2048);this.used=0;
 }
 finish(reason){
  if(this.closed)return;
  this.closed=true;
  if(reason==='complete')this.flush();
  this.port.postMessage({type:'done',reason,nextFrame:this.next,lastFrame:this.lastFrame});
 }
 process(inputs,outputs){
  // Explicitly silent, even if a consumer connects this node to speakers.
  for(const out of outputs)for(const channel of out)channel.fill(0);
  if(this.closed)return false;
  const size=outputs[0]?.[0]?.length??128,frameStart=currentFrame,frameEnd=frameStart+size;
  this.lastFrame=frameStart;
  if(frameEnd<=this.start)return true;
  const from=Math.max(frameStart,this.start),to=Math.min(frameEnd,this.end);
  if(from!==this.next||to<=from){this.finish('clock-gap');return false}
  const input=inputs[0]?.[0];
  if(!input||input.length!==size){this.finish('input-missing');return false}
  for(let f=from;f<to;f++){
   const value=input[f-frameStart];
   if(!Number.isFinite(value)){this.finish('invalid-sample');return false}
   this.block[this.used++]=value;this.next++;
   if(this.used===this.block.length)this.flush();
  }
  if(this.next===this.end){this.finish('complete');return false}
  return true;
 }
}
registerProcessor('vocal-analyzer-capture-window-v1',SongCaptureWindow);
