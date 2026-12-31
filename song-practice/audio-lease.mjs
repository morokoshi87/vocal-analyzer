// Kept byte-identical to the inline helper in index.html to preserve the
// original single-file basic practice workflow. It is a same-origin
// cooperative lock, not a guarantee about other apps or older pages.
export function acquireAudioLease(manager,timeoutMs=1500){
 if(!manager||typeof manager.request!=='function')return Promise.resolve({status:'unsupported'});
 return new Promise(resolve=>{
  let done=false;
  const timer=setTimeout(()=>finish({status:'unavailable'}),timeoutMs);
  function finish(value){if(done)return false;done=true;clearTimeout(timer);resolve(value);return true}
  try{
   const request=manager.request('vocal-analyzer-audio-v1',{mode:'exclusive',ifAvailable:true},lock=>{
    if(!lock){finish({status:'busy'});return}
    let release;const hold=new Promise(r=>{release=r});
    // Timeout/cancellation must not leave a subsequently granted lock held.
    if(!finish({status:'acquired',release}))release();
    return hold;
   });
   Promise.resolve(request).catch(()=>finish({status:'unavailable'}));
  }catch{finish({status:'unavailable'})}
 });
}
