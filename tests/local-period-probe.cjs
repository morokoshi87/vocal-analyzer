'use strict';
// Experimental same-octave refinements. The local correlation is independent
// of the short/long YIN candidate cost, but anchored to its tracked octave.
// No missing or weak/spectrally-refined/recovered frame can be changed.
const cents=(a,b)=>1200*Math.log2(a/b);
const sample=(x,p)=>{const i=Math.floor(p),d=p-i;return i>=0&&i+1<x.length?x[i]*(1-d)+x[i+1]*d:NaN};
function correlation(x,center,lag,half){
  let sa=0,sb=0,aa=0,bb=0,ab=0,n=0;
  for(let j=-half;j<=half;j++){
    const a=sample(x,center+j-lag/2),b=sample(x,center+j+lag/2);
    if(!Number.isFinite(a)||!Number.isFinite(b))return null;
    sa+=a;sb+=b;aa+=a*a;bb+=b*b;ab+=a*b;n++;
  }
  const va=aa-sa*sa/n,vb=bb-sb*sb/n;
  return va>1e-8&&vb>1e-8?(ab-sa*sb/n)/Math.sqrt(va*vb):null;
}
function estimate(x,sr,center,f,cycles){
  const half=Math.max(4,Math.round(cycles*sr/(2*f)));
  const options=[];
  for(let c=-60;c<=60;c+=5){
    const candidate=f*2**(c/1200),q=correlation(x,center,sr/candidate,half);
    if(q===null)return null;
    options.push({c,q});
  }
  let best=0;for(let i=1;i<options.length;i++)if(options[i].q>options[best].q)best=i;
  if(best===0||best===options.length-1)return null;
  const [a,b,d]=options.slice(best-1,best+2),den=a.q-2*b.q+d.q;
  if(!(den<0)||b.q<.95)return null;
  const shift=Math.max(-.5,Math.min(.5,.5*(a.q-d.q)/den));
  const next=f*2**((b.c+5*shift)/1200),q=correlation(x,center,sr/next,half);
  return q!==null&&q>=.95&&Math.abs(cents(next,f))<=50?{f:next,q}:null;
}
function localShape(frames,i){
  if(i<2||i+2>=frames.length)return null;
  const p=frames[i],rows=frames.slice(i-2,i+3);
  if(rows.some(r=>!(r.f>0)||r.q<.90||r.gapRecoveryHz||r.preSpectralHz))return null;
  for(let j=1;j<rows.length;j++)if(Math.abs(rows[j].t-rows[j-1].t-.01)>.001||Math.abs(cents(rows[j].f,rows[j-1].f))>100)return null;
  // Least-squares odd slope and even curvature in exactly the fixed,
  // neighboring frame grid. Never use the comparison reference.
  const h=(rows[4].t-rows[0].t)/4,log=rows.map(r=>Math.log(r.f/p.f));
  const k=(-2*log[0]-log[1]+log[3]+2*log[4])/(10*h);
  const j=(2*log[0]-log[1]-2*log[2]-log[3]+2*log[4])/(7*h*h);
  return Math.abs(k)<=12&&Math.abs(j)<=1000?{k,j}:null;
}
function straighten(x,sr,center,f,shape){
  const pad=Math.ceil(2.4*sr/f)+3,limit=2*pad;
  if(center-pad<0||center+pad+1>=x.length)return null;
  // Integrate instantaneous normalized phase at physical sample centers.
  // Map the phase-equidistant grid back to physical time by interpolation.
  const u=new Float64Array(limit+1),ratio=n=>Math.exp(shape.k*n/sr+.5*shape.j*(n/sr)**2);
  for(let i=pad+1;i<=limit;i++)u[i]=u[i-1]+(ratio(i-pad)+ratio(i-pad-1))/2;
  for(let i=pad-1;i>=0;i--)u[i]=u[i+1]-(ratio(i-pad)+ratio(i-pad+1))/2;
  const outPad=Math.ceil(1.7*sr/f)+2;
  if(u[0]>-outPad||u.at(-1)<outPad)return null;
  const out=new Float32Array(2*outPad+1);
  let j=0;for(let i=-outPad;i<=outPad;i++){
    while(j+1<u.length&&u[j+1]<i)j++;
    if(j+1>=u.length)return null;
    const pos=center+j-pad+(i-u[j])/(u[j+1]-u[j]);
    out[i+outPad]=sample(x,pos);
    if(!Number.isFinite(out[i+outPad]))return null;
  }
  return {x:out,center:outPad};
}
function periodAlternatives(a,x,sr){
  const series={local1:[],local2:[],localWarp:[],curvatureWarp:[]},changed={local1:0,local2:0,localWarp:0,curvatureWarp:0};
  a.frames.forEach((p,i)=>{
    let f1=p.f,f2=p.f,fw=p.f,fc=p.f;
    if(p.f>=100&&p.f<=1000&&p.q>=.90&&!p.gapRecoveryHz&&!p.preSpectralHz){
      const center=p.t*sr;
      const c1=estimate(x,sr,center,p.f,1),c2=estimate(x,sr,center,p.f,2);
      // Require agreement of two independent local averaging lengths.
      if(c1&&c2&&Math.abs(cents(c1.f,c2.f))<=20){f1=c1.f;f2=c2.f}
      const shape=localShape(a.frames,i);
      if(shape){
        const y=straighten(x,sr,center,p.f,shape);
        if(y){
          const w1=estimate(y.x,sr,y.center,p.f,1),w2=estimate(y.x,sr,y.center,p.f,2);
          if(w1&&w2&&Math.abs(cents(w1.f,w2.f))<=15){
            fw=w2.f;
            // Approximate mean bias for a rectangular centered temporal
            // average of exp(k*t+.5*j*t^2). It is NOT a correction formula
            // for YIN. Use only the direction and a deliberately broad
            // plausibility bound as a separate conservative variant.
            if(p.windowMs===16||p.windowMs===32){
              const predicted=-(shape.j+shape.k*shape.k)*(p.windowMs/1000)**2/24*1200/Math.log(2);
              const delta=cents(fw,p.f);
              if(Math.abs(predicted)>=2.5&&Math.sign(delta)===Math.sign(predicted)&&Math.abs(delta)<=3*Math.abs(predicted)+5)
                fc=fw;
            }
          }
        }
      }
    }
    for(const [k,f] of [['local1',f1],['local2',f2],['localWarp',fw],['curvatureWarp',fc]]){
      changed[k]+=f!==p.f;series[k].push({t:p.t,f});
    }
  });
  return {series,changed};
}
module.exports={correlation,estimate,localShape,straighten,periodAlternatives};

if(require.main===module){
  const fs=require('node:fs'),{readWav}=require('./f0-gap-probe.cjs'),{analyzePCM}=require('./reanalyze.cjs');
  const {compareReference,combine}=require('./f0-dynamic-response-probe.cjs'),{parseReference}=require('./pitch-compare.cjs');
  const args=process.argv.slice(2),labels=['local1','local2','localWarp','curvatureWarp'],rows=[];
  if(!args.length||args.length%2)throw Error('Usage: node tests/local-period-probe.cjs local.wav reference.csv [...]');
  for(let i=0;i<args.length;i+=2){
    const {x,sr}=readWav(args[i]),a=analyzePCM(x,sr),r=periodAlternatives(a,x,sr),ref=parseReference(fs.readFileSync(args[i+1],'utf8'));
    rows.push(compareReference(a,r.series,ref,labels));
  }
  console.log(JSON.stringify({measurement:'local-period-probe-v1',kind:'estimator agreement',recordings:rows.length,totals:combine(rows,labels),rows},null,2));
}
