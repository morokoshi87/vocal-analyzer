'use strict';
// Experimental, non-mutating higher-harmonic alternatives. Selected frequency
// is not a guaranteed fundamental, even when longer waveform periodicity
// and resolved spectral lines agree. Only aggregate diagnostics are emitted.
const fs=require('node:fs'),{readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs'),{alignMutual,parseReference}=require('./pitch-compare.cjs');
const ct=(a,b)=>1200*Math.log2(a/b),dist=(a,b)=>Math.abs(ct(a,b));
const gcd=(a,b)=>b?gcd(b,a%b):a;
function findAlternative(x,sr,p,{cut=.015,centered=true,strict=false,phaseGuard=false,minPartials=1}={}){
 if(!(p.f>0)||p.gapRecoveryHz||p.q<.76)return null;
 const candidates=(p.candidates||[]).filter(c=>c.q>=.90&&c.q>=p.q-.04&&c.f>=100).map(c=>({c,k:Math.round(p.f/c.f)})).filter(({c,k})=>k>=3&&k<=8&&dist(p.f,k*c.f)<=50).sort((a,b)=>a.k-b.k||b.c.q-a.c.q);
 if(!candidates.length)return null;
 const n=Math.round(sr*.06),start=Math.round(p.t*sr)-Math.floor(n/2);
 if(start<0||start+n>x.length)return null;
 const y=new Float64Array(n);let sw=0,e=0,mean=0;
 for(let i=0;i<n;i++){const w=.5-.5*Math.cos(2*Math.PI*i/(n-1));sw+=w;mean+=w*x[start+i]}mean/=sw;
 for(let i=0;i<n;i++){const w=.5-.5*Math.cos(2*Math.PI*i/(n-1)),v=x[start+i]-mean;y[i]=w*v;e+=w*v*v}
 if(e<1e-12)return null;
 function power(f){let re=0,im=0,c=1,s=0,d=2*Math.PI*f/sr,dc=Math.cos(d),ds=Math.sin(d);for(const v of y){re+=v*c;im+=v*s;const a=c*dc-s*ds;s=s*dc+c*ds;c=a}return 2*(re*re+im*im)/(sw*e)}
 // Two shorter windows with a common time origin: if the proposed
 // partial is in tune with the dominant one, relative phase drift is small.
 // This test is deliberately conservative for rapidly changing F0.
 function phase(f,shift){
  const m=Math.round(sr*.035),begin=Math.round(p.t*sr+shift*sr)-Math.floor(m/2);
  if(begin<0||begin+m>x.length)return null;
  let re=0,im=0,e=0,sw=0;const omega=2*Math.PI*f/sr;
  for(let i=0;i<m;i++){const w=.5-.5*Math.cos(2*Math.PI*i/(m-1)),v=x[begin+i]-mean,a=omega*(begin+i-Math.round(p.t*sr));re+=w*v*Math.cos(a);im+=w*v*Math.sin(a);e+=w*v*v;sw+=w}
  return {angle:Math.atan2(im,re),power:2*(re*re+im*im)/(sw*e)};
 }
 const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
 function drift(f){
  const a=phase(f,-.015),b=phase(f,.015);
  if(!a||!b||a.power<cut*.5||b.power<cut*.5)return null;
  return wrap(b.angle-a.angle);
 }
 const seen=new Set();
 for(const {c,k} of candidates){
  if(seen.has(k))continue;seen.add(k);
  const low=centered?p.f/k:c.f;
  if(power(k*low)<.10)continue;
  const highDrift=phaseGuard?drift(k*low):0;
  if(highDrift===null||Math.abs(highDrift)>1.5)continue;
  let divisor=k,strongest=0,partials=0;
  for(let h=1;h<=12&&h*low<sr*.42;h++){
   if(h%k===0)continue;
   const f=h*low,v=power(f);
   if(v<cut||v<1.5*Math.max(power(f-.35*low),power(f+.35*low)))continue;
   // The spectral peak must be near the expected partial, not merely within
   // the broad spectral lobe of an unrelated sinusoid.
   if(centered&&v<.90*Math.max(power(f-.10*low),power(f+.10*low)))continue;
   if(strict){
    let best=v,offset=0;
    for(let j=-10;j<=10;j++){if(!j)continue;const z=power(f+j*.025*low);if(z>best){best=z;offset=j*.025}}
    if(Math.abs(offset)>.051)continue;
   }
   if(phaseGuard){const d=drift(f);if(d===null||Math.abs(wrap(d-h/k*highDrift))>.30)continue}
   divisor=gcd(divisor,h);strongest=Math.max(strongest,v);partials++;
  }
  if(divisor===1&&partials>=minPartials)return {f:low,candidate:c.f,k,q:c.q,peak:strongest};
 }
 return null;
}
function proposals(x,sr,frames,options){
 const raw=frames.map(p=>findAlternative(x,sr,p,options)),result=raw.map(()=>null);
 for(let i=0;i<raw.length;){if(!raw[i]){i++;continue}let j=i+1;
  while(j<raw.length&&raw[j]&&raw[j].k===raw[i].k&&dist(raw[j].f,raw[j-1].f)<=35&&frames[j].t-frames[j-1].t<=.015)j++;
  if(j-i>=5){
   let keep=true;
   if(options.context){
    const med=raw.slice(i,j).map(p=>p.f).sort((a,b)=>a-b)[Math.floor((j-i)/2)];
    const anchor=(from,to)=>{
     let n=0,run=0,longest=0;
     for(let z=Math.max(0,from);z<Math.min(frames.length,to);z++){
      const p=frames[z];if(p.f>0&&!p.gapRecoveryHz&&dist(p.f,med)<=75){n++;run++;longest=Math.max(run,longest)}else run=0;
     }
     return n>=12&&longest>=5;
    };
    keep=anchor(i-40,i)&&anchor(j,j+40);
   }
   if(keep)for(let k=i;k<j;k++)result[k]=raw[k];
  }i=j;
 }
 return {raw,result};
}
function counts(frames,refs,alt){
 const s={common:0,old_within50:0,new_within50:0,old_within10:0,new_within10:0,proposals:0,proposals_common:0,corrected50:0,spoiled50:0,raw:0,old_abs_sum:0,new_abs_sum:0};
 for(let i=0;i<frames.length;i++){
  const p=frames[i],r=refs.get(i),a=alt.result[i];s.proposals+=Number(!!a);s.raw+=Number(!!alt.raw[i]);
  if(!(p.f>0&&r>0))continue;
  const d=dist(p.f,r),v=dist(a?.f??p.f,r);s.common++;s.old_abs_sum+=d;s.new_abs_sum+=v;
  s.old_within10+=Number(d<=10);s.new_within10+=Number(v<=10);s.old_within50+=Number(d<=50);s.new_within50+=Number(v<=50);
  if(a){s.proposals_common++;s.corrected50+=Number(d>50&&v<=50);s.spoiled50+=Number(d<=50&&v>50)}
 }
 return s;
}
const options=[{cut:.015,centered:false},{cut:.015,centered:true},{cut:.003,centered:true},{cut:.015,centered:true,strict:true},{cut:.003,centered:true,strict:true},{cut:.015,centered:true,strict:true,phaseGuard:true},{cut:.003,centered:true,strict:true,phaseGuard:true},{cut:.015,centered:false,context:true},{cut:.015,centered:true,context:true}];
function synthetic(){
 const sr=12000,rows=[];
 for(const f of [127,211,283])for(const k of [3,4,5,6,7,8])for(const w of [0,.08,.15,.35])for(const kind of ['adjacent','detuned','shared_divisor']){
  if(k*f>2140||kind==='shared_divisor'&&k%2)continue;
  const h=kind==='shared_divisor'?k-2:k-1,truth=w===0?k*f:kind==='adjacent'?f:kind==='shared_divisor'?2*f:null;
  const x=Float32Array.from({length:sr*.45},(_,i)=>.18*(Math.sin(2*Math.PI*k*f*i/sr+.91)+w*Math.sin(2*Math.PI*h*f*(kind==='detuned'?1.07:1)*i/sr-1.37)));
  const a=analyzePCM(x,sr),frames=a.frames.filter(p=>p.t>=.12&&p.t<=.33),refs=new Map(frames.map((_,i)=>[i,truth]));
  rows.push({kind,w,k,f,values:options.map(o=>counts(frames,refs,proposals(x,sr,frames,o)))});
 }
 return rows;
}
// Independent contextual controls: isolated exercise, not musical passages.
// The middle high tone may be a real pitch change rather than a formant
// change; detuned and two-source controls have no single labelled F0.
function contextualSynthetic(){
 let seed=0x8d417e3b;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const sr=12000,rows=[];
 for(const f of [137,193,277])for(const k of [3,5,7])for(const kind of ['harmonic','pure_high','detuned','low_only','high_shared','dropout','high_with_low_interference']){
  if(k*f>=2150)continue;
  for(const duration of [.13,.28]){
   const phase=rand()*6,phi=rand()*6,w=.20+.18*rand(),slope=(rand()-.5)*.03,noise=.0008+rand()*.002;
   const start=.40,end=start+duration;
   const truth=kind==='harmonic'||kind==='low_only'?f:kind==='pure_high'?k*f:kind==='high_shared'?k*f:null;
   const x=Float32Array.from({length:Math.round(sr*(end+.40))},(_,i)=>{
    const t=i/sr,base=2*Math.PI*f*(t+slope*t*t/2),mix=Math.max(0,Math.min(1,(t-start)/.025,(end-t)/.025)),outer=Math.sin(base+phase);
    let inner;
    switch(kind){
     case 'harmonic': inner=Math.sin(k*base+phi)+w*Math.sin((k-1)*base+phase);break;
     case 'pure_high': inner=Math.sin(k*base+phi);break;
     case 'detuned': inner=Math.sin(k*base+phi)+w*Math.sin((k-1)*base*1.07+phase);break;
     case 'low_only': inner=outer;break;
     case 'high_shared': inner=Math.sin(k*base+phi)+.3*Math.sin(2*k*base+phase);break;
     case 'dropout': inner=0;break;
     case 'high_with_low_interference': inner=Math.sin(k*base+phi)+w*Math.sin(base*1.08+phase);break;
    }
    return .16*((1-mix)*outer+mix*inner)+noise*(2*rand()-1);
   });
   const a=analyzePCM(x,sr),refs=new Map(a.frames.flatMap((p,i)=>p.t>=start+.04&&p.t<=end-.04&&truth?[[i,truth*(1+slope*p.t)]]:[]));
   rows.push({kind,duration,f,k,values:options.map(o=>counts(a.frames,refs,proposals(x,sr,a.frames,o)))});
  }
 }
 return rows;
}
// New fixed holdout for the context-based centered proposal. This
// deliberately includes close-to-harmonic interference and changing pitch;
// only the last options were retained here, not tuned to these controls.
function holdout(){
 let seed=0x64c9a17b;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const rows=[],spec=[['harmonic',0],['harmonic_fm',0],['pure_high',0],['detuned',-.07],['detuned',-.03],['detuned',-.01],['detuned',.01],['detuned',.03],['detuned',.07],['near_low',.025],['near_low',.06],['noise',0]];
 for(const f of [151,239,311])for(const k of [3,4,6,7])for(const [kind,detune] of spec){
  if(k*f>2150)continue;
  const sr=rnd()<.5?12000:16000,dur=.16+.16*rnd(),w=.14+.23*rnd(),start=.42,end=start+dur,phi=rnd()*6,psi=rnd()*6,noise=.002+.002*rnd(),rate=3+rnd()*3,width=kind==='harmonic_fm'?20+rnd()*65:0;
  let phase=0;
  const known=[],x=Float32Array.from({length:Math.floor(sr*(end+.42))},(_,i)=>{
   const t=i/sr,low=f*2**(width*Math.sin(2*Math.PI*rate*t)/1200),mix=Math.max(0,Math.min(1,(t-start)/.018,(end-t)/.018)),outer=Math.sin(phase+psi),hi=Math.sin(k*phase+phi);
   let inner=hi;
   if(kind==='harmonic'||kind==='harmonic_fm')inner+=w*Math.sin((k-1)*phase+psi);
   else if(kind==='detuned')inner+=w*Math.sin((k-1)*(1+detune)*phase+psi);
   else if(kind==='near_low')inner+=w*Math.sin((1+detune)*phase+psi);
   else if(kind==='noise')inner+=w*(2*rnd()-1);
   known.push(low);phase+=2*Math.PI*low/sr;
   return .16*((1-mix)*outer+mix*inner)+noise*(2*rnd()-1);
  });
  const a=analyzePCM(x,sr),refs=new Map(a.frames.flatMap((p,i)=>p.t>=start+.035&&p.t<=end-.035?kind.startsWith('harmonic')?[[i,known[Math.round(p.t*sr)]]]:kind==='pure_high'||kind==='noise'?[[i,k*f]]:[]:[]));
  rows.push({kind,detune,f,k,values:options.map(o=>counts(a.frames,refs,proposals(x,sr,a.frames,o)))});
 }
 return rows;
}
function group(rows,key){const out={};for(const r of rows){const k=key(r),a=out[k]??=options.map(()=>({conditions:0}));for(let i=0;i<a.length;i++){a[i].conditions++;for(const [k,v] of Object.entries(r.values[i]))a[i][k]=(a[i][k]||0)+v}}return out}
function real(file,ref40,ref60){
 const {x,sr}=readWav(file),a=analyzePCM(x,sr),r40=parseReference(fs.readFileSync(ref40,'utf8')),r60=parseReference(fs.readFileSync(ref60,'utf8'));
 const b40=new Map(alignMutual(a.frames,r40).map(p=>[p.i,r40[p.j].f])),b60=new Map(alignMutual(a.frames,r60).map(p=>[p.i,r60[p.j].f])),refs=new Map();
 for(const [i,f] of b40){const g=b60.get(i);if(f>0&&g>0&&dist(f,g)<=25)refs.set(i,Math.sqrt(f*g))}
 return {name:require('node:path').basename(file),values:options.map(o=>counts(a.frames,refs,proposals(x,sr,a.frames,o)))};
}
if(require.main===module){
 const args=process.argv.slice(2);
 if(args[0]==='--holdout'){const rows=holdout();console.log(JSON.stringify({options,groups:group(rows,r=>r.kind+'-'+r.detune)},null,2))}
 else if(args[0]==='--contextual'){const rows=contextualSynthetic();console.log(JSON.stringify({options,groups:group(rows,r=>r.kind)},null,2))}
 else if(args[0]==='--synthetic'){const rows=synthetic();console.log(JSON.stringify({options,groups:group(rows,r=>r.kind+'-'+r.w)},null,2))}
 else {if(!args.length||args.length%3)throw Error('Local WAV + reference40 + reference60 expected');const rows=[];for(let i=0;i<args.length;i+=3)rows.push(real(...args.slice(i,i+3)));console.log(JSON.stringify({options,rows},null,2))}
}
module.exports={findAlternative,proposals,counts,options,synthetic,contextualSynthetic,holdout,group,real};
