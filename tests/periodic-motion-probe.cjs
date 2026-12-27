// Experimental F0 periodicity measurement. NOT a classifier of singing intent.
// Independent of app production code; used to compare on fixed development material.
const fs=require('node:fs');
const median=a=>{const v=[...a].sort((x,y)=>x-y),i=(v.length-1)/2;return (v[Math.floor(i)]+v[Math.ceil(i)])/2};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const cv=a=>{const m=mean(a);return m>0?100*Math.sqrt(mean(a.map(x=>(x-m)**2)))/m:0};

// Least squares with intercept + linear center + sine/cosine. Residualize basis
// against linear trend (Frisch-Waugh-Lovell) before solving the 2x2 system.
function fitPeriodicWindow(rows,minRate,maxRate){
  const n=rows.length;if(n<30)return null;
  const timeMean=mean(rows.map(p=>p.t)), pitchMean=mean(rows.map(p=>p.c));
  const t=rows.map(p=>p.t-timeMean),z=rows.map(p=>p.c-pitchMean);
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const tt=dot(t,t);if(!(tt>0))return null;
  const slope=dot(t,z)/tt,y=z.map((v,i)=>v-slope*t[i]),variance=dot(y,y);
  if(!(variance>1e-6))return null;
  const duration=rows[n-1].t-rows[0].t;
  function score(rate){
    if(rate*duration<3-1e-8)return null;
    const sn=t.map(x=>Math.sin(2*Math.PI*rate*x)),cs=t.map(x=>Math.cos(2*Math.PI*rate*x));
    function residual(a){let m=mean(a),d=dot(t,a)/tt;return a.map((v,i)=>v-m-d*t[i]);}
    const s=residual(sn),c=residual(cs),ss=dot(s,s),cc=dot(c,c),sc=dot(s,c),ys=dot(y,s),yc=dot(y,c),det=ss*cc-sc*sc;
    if(det<=1e-8)return null;
    const bs=(ys*cc-yc*sc)/det,bc=(yc*ss-ys*sc)/det;
    return {rate_hz:rate,full_extent_cent:2*Math.hypot(bs,bc),r2:Math.max(0,Math.min(1,(bs*ys+bc*yc)/variance)),center_slope_cent_per_s:slope-(bs*dot(t,sn)+bc*dot(t,cs))/tt};
  }
  let best=null;
  function consider(rate){const q=score(rate);if(q&&(!best||q.r2>best.r2))best=q;}
  for(let i=Math.ceil(minRate*4);i<=Math.floor(maxRate*4);i++)consider(i/4);
  if(best){const k=Math.round(best.rate_hz*20);for(let i=k-4;i<=k+4;i++)if(i/20>=minRate&&i/20<=maxRate)consider(i/20);}
  return best;
}

// Use time windows at different scales. Each proposed span is at least three
// measured cycles; no interpolation over voicing gaps or octave-like steps.
function detectPeriodicMotion(frames){
  const runs=[];let run=[];
  function flush(){if(run.length)runs.push(run);run=[];}
  for(const p of frames){
    if(!Number.isFinite(p.t)||!Number.isFinite(p.f)||p.f<=0){flush();continue;}
    const c=1200*Math.log2(p.f/440),prev=run.at(-1);
    if(prev&&(p.t<=prev.t||p.t-prev.t>.025||Math.abs(c-prev.c)>150))flush();
    run.push({t:p.t,c});
  }flush();
  const results=[];
  for(const r of runs){
    if(r.length<45)continue;
    const windows=[];
    // Longer observations only for slower modulation. This avoids extending
    // short, fast gestures into neighboring notes just because a long fit passes.
    const scales=[[.65,4.5,10.5],[.85,3.5,4.8],[1.25,2.5,3.8]];
    for(let mid=r[0].t+.325;mid<=r.at(-1).t-.325+1e-9;mid+=.05){
      let best=null;
      for(const [width,minRate,maxRate] of scales){
        if(mid-width/2<r[0].t-.006||mid+width/2>r.at(-1).t+.006)continue;
        // Binary search for each window is bounded, independent of recording length.
        function lower(x){let a=0,b=r.length;while(a<b){let m=(a+b)>>1;if(r[m].t<x)a=m+1;else b=m;}return a;}
        const lo=lower(mid-width/2-1e-8),hi=lower(mid+width/2+1e-8);
        const portion=r.slice(lo,hi);
        if(portion.length<Math.round(width*80))continue;
        const f=fitPeriodicWindow(portion,minRate,maxRate);
        if(!f||f.r2<.70||f.full_extent_cent<25)continue;
        if(!best||f.r2>best.r2)best={...f,mid,start_s:portion[0].t,end_s:portion.at(-1).t};
      }
      if(best)windows.push(best);
    }
    let group=[];
    function save(){
      if(group.length===0)return;
      // A strongly supported isolated window is a valid measurement; weaker
      // isolated windows need a neighboring fit to reduce transient artifacts.
      if(group.length===1&&group[0].r2<.85){group=[];return;}
      let start_s=Infinity,end_s=-Infinity;
      for(const w of group){start_s=Math.min(start_s,w.start_s);end_s=Math.max(end_s,w.end_s);}
      const rates=group.map(x=>x.rate_hz),widths=group.map(x=>x.full_extent_cent);
      results.push({type:'周期的音程変動候補',start_s,end_s,duration_s:end_s-start_s,
        rate_hz:median(rates),depth_cent:median(widths),fit_r2:median(group.map(x=>x.r2)),
        window_count:group.length,first_center_s:group[0].mid,last_center_s:group.at(-1).mid,
        window_rate_cv_pct:cv(rates),window_depth_cv_pct:cv(widths),
        measurement:'detrended-local-sinusoid-v1',center_slope_cent_per_s:median(group.map(x=>x.center_slope_cent_per_s))});
      group=[];
    }
    for(const w of windows){
      const last=group.at(-1);
      // Merge only when nearby fits have comparable rates and overlapping
      // observed support. Do not fill a silent or discontinuous run gap.
      if(last){const gap=w.mid-last.mid,shared=last.end_s-w.start_s,rateDiff=Math.abs(w.rate_hz-last.rate_hz);
        if(rateDiff>1.25||(gap>.101&&(gap>.251||shared<.25||rateDiff>1)))save();
      }
      group.push(w);
    }save();
  }
  return results.sort((a,b)=>a.start_s-b.start_s);
}
if(require.main===module){
  const x=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  console.log(JSON.stringify(detectPeriodicMotion((x.offlineAnalysis||x).frames),null,2));
}
module.exports={fitPeriodicWindow,detectPeriodicMotion};
