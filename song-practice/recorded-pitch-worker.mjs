import {analyzeRecordedPitch} from './recorded-pitch.mjs?v=20270101-0330-a';
self.onmessage=e=>{
 try{
  const {pcm,sampleRate}=e.data;
  const result=analyzeRecordedPitch(pcm,sampleRate,percent=>self.postMessage({type:'progress',percent}));
  self.postMessage({type:'result',result});
 }catch{self.postMessage({type:'error'})}
};
