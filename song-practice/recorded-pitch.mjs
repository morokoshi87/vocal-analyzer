// Centered frame estimator from the basic-practice app, without its later
// tracking, spectral refinement or correction. Fixed support threshold is
// the same strict periodicity gate used for the live song display. This is
// an input observation, not evidence of source identity or vocal quality.
import {SONG_CAPTURE_MAX_SECONDS} from './capture-window.mjs?v=20261231-2300-a';
function centeredCandidates(x,sr,center,ms,min,max,gate){
 const half=Math.round(sr*ms/2000),hi=Math.ceil(sr/min),lo=Math.max(2,Math.floor(sr/max)),d=new Float64Array(hi+2);
 const level=candidateWindowLevel(x,sr,center,ms,min);
 const n=2*half;if(level===null||level<gate)return [];
 let sum=0;d[0]=1;for(let lag=1;lag<=hi+1;lag++){let v=0,a=center-half-Math.floor(lag/2);for(let i=0;i<n;i++){let e=x[a+i]-x[a+i+lag];v+=e*e}sum+=v;d[lag]=sum?v*lag/sum:1}
 let out=[];for(let k=lo;k<=hi;k++){if(d[k]>.24||d[k]>d[k-1]||d[k]>d[k+1])continue;let den=d[k-1]-2*d[k]+d[k+1],delta=den?.5*(d[k-1]-d[k+1])/den:0,f=sr/(k+Math.max(-.5,Math.min(.5,delta)));if(f>1000&&d[k]<.06){let a=center-half-Math.floor(k/2),cross=[];for(let j=a+1;j<a+n;j++)if(x[j-1]<=0&&x[j]>0)cross.push(j-1-x[j-1]/(x[j]-x[j-1]));if(cross.length>=8){let period=(cross[cross.length-1]-cross[0])/(cross.length-1),stable=cross.slice(1).every((v,j)=>Math.abs((v-cross[j])/period-1)<.08),ref=sr/period;if(stable&&Math.abs(ref/f-1)<.035)f=ref;}}if(f>=min&&f<=max)out.push({f,q:1-d[k],ms})}
 return out.slice(0,8)
}
// Same availability and DC-removed RMS as the original centered YIN gate.
// Null is a recording edge, not silence. This is a digital level, not SPL.
function candidateWindowLevel(x,sr,center,ms,min){
 const half=Math.round(sr*ms/2000),hi=Math.ceil(sr/min);
 if(center-half-Math.ceil((hi+1)/2)<0||center+half+Math.ceil((hi+1)/2)>=x.length)return null;
 let energy=0,mean=0;for(let i=center-half;i<center+half;i++){energy+=x[i]*x[i];mean+=x[i]}
 const n=2*half;return Math.sqrt(Math.max(0,energy/n-(mean/n)**2));
}
// A shorter period can be a dominant harmonic, not the fundamental. Require
// resolved spectral energy outside its harmonic series before favoring a lower candidate.
function harmonicRatio(higher,lower){
 let ratio=higher/lower,k=Math.round(ratio);
 return k>=2&&k<=4&&Math.abs(1200*Math.log2(ratio/k))<=50?k:0;
}
function harmonicEvidence(x,sr,center,base,candidates){
 if(!base)return null;
 const half=Math.round(sr*.025);
 if(center-half<0||center+half>=x.length)return null;
 let current=base,corrected=false,weighted=null,normalizer=0;
 function power(f){
   let re=0,im=0,omega=2*Math.PI*f/sr,co=1,si=0,dc=Math.cos(omega),ds=Math.sin(omega);
   for(const y of weighted){re+=y*co;im+=y*si;let next=co*dc-si*ds;si=si*dc+co*ds;co=next}
   return 2*(re*re+im*im)/normalizer;
 }
 function supports(low,k){
   if(!weighted){
     weighted=new Float64Array(2*half);let weightSum=0,energy=0;
     for(let n=-half;n<half;n++){let w=.5+.5*Math.cos(Math.PI*n/half),v=x[center+n];weighted[n+half]=w*v;weightSum+=w;energy+=w*v*v}
     normalizer=weightSum*energy;
   }
   if(normalizer<=0)return false;
   let strongest=0,at=0;
   for(let h=1;h<=6&&h*low<sr*.42;h++){
     if(h%k===0)continue;
     let f=h*low,v=power(f);
     if(v>strongest){strongest=v;at=f}
   }
   // A local peak rather than leakage from a strong neighboring partial.
   return strongest>=.015&&strongest>=1.5*Math.max(power(at-low*.35),power(at+low*.35));
 }
 // Try the nearest lower candidate first; repeat only when another distinct
 // longer period has its own spectral support.
 for(let pass=0;pass<2;pass++){
   let options=candidates.filter(c=>c.f>=80&&c.q>=.76&&c.q>=current.q-.04&&harmonicRatio(current.f,c.f))
     .sort((a,b)=>b.f-a.f);
   let next=null,tried=[];
   for(const c of options){
     if(tried.some(f=>Math.abs(1200*Math.log2(c.f/f))<25))continue;
     tried.push(c.f);
     if(!supports(c.f,harmonicRatio(current.f,c.f)))continue;
     // A non-harmonic initial estimate can otherwise make a subharmonic of
     // another strong candidate appear supported. Reject if any comparable
     // shorter period accounts for all significant partials.
     let contradicted=false,checked=[];
     for(const h of candidates){
       let k=harmonicRatio(h.f,c.f);
       if(!k||h.q<c.q-.04||checked.includes(k))continue;
       checked.push(k);
       if(!supports(c.f,k)){contradicted=true;break}
     }
     if(!contradicted){next=c;break}
   }
   if(!next)break;
   current=next;corrected=true;
 }
 return corrected?current:null;
}
function offlineFrame(x,sr,i,gate){
 let a=centeredCandidates(x,sr,i,16,100,2200,gate),b=centeredCandidates(x,sr,i,32,40,2200,gate),fast=a[0],slow=b[0];
 let r=fast&&slow?(slow.f<fast.f*.75&&slow.q>fast.q+.12?slow:fast):fast||slow;
 let candidates=[...a,...b],supported=harmonicEvidence(x,sr,i,r,candidates),local=r;
 if(supported)r=supported;
 return {t:i/sr,f:r?.f||null,q:r?.q??null,windowMs:r?.ms??null,candidates,harmonicEvidenceHz:supported?.f??null,initialHz:local?.f??null}
}

export const RECORDED_PITCH_METHOD='centered-frame-observation-v1';
export const RECORDED_PITCH_GATE=.005;
export const RECORDED_PITCH_MIN_Q=.95;
export function analyzeRecordedPitch(pcm,sampleRate,onProgress=()=>{}){
 if(!(pcm instanceof Float32Array)||!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>96000||
    !pcm.length||pcm.length>sampleRate*SONG_CAPTURE_MAX_SECONDS||pcm.some(v=>!Number.isFinite(v)))throw TypeError('録音データを確認できません。');
 // Same downsampling as the basic app's offline path.
 const step=Math.max(1,Math.floor(sampleRate/12000)),sr=sampleRate/step,x=new Float32Array(Math.floor(pcm.length/step));
 for(let i=0;i<x.length;i++){let v=0;for(let j=0;j<step;j++)v+=pcm[i*step+j];x[i]=v/step}
 const hop=Math.round(sr*.01),durationMs=pcm.length/sampleRate*1000,rows=[],counts={detected:0,edge:0,below_gate:0,uncertain:0};
 for(let i=0;i<x.length;i+=hop){
  const p=offlineFrame(x,sr,i,RECORDED_PITCH_GATE);
  let reason='uncertain';
  if(Number.isFinite(p.f)&&p.f>0&&p.q>=RECORDED_PITCH_MIN_Q)reason='detected';
  else{
   const levels=[candidateWindowLevel(x,sr,i,16,100),candidateWindowLevel(x,sr,i,32,40)].filter(v=>v!==null);
   if(!levels.length)reason='edge';
   else if(Math.max(...levels)<RECORDED_PITCH_GATE)reason='below_gate';
  }
  counts[reason]++;
  rows.push({ms:i/sr*1000,hz:reason==='detected'?p.f:null,reason});
  if(rows.length%100===0)onProgress(Math.min(99,Math.round(i/x.length*100)));
 }
 return {method:RECORDED_PITCH_METHOD,durationMs,hopMs:hop/sr*1000,rows,counts};
}
