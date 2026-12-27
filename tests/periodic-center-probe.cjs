// Measurement-only prototype. Fit center and slope over a fixed-rate periodic
// window. Not a vibrato label, intended note, or an automatic F0 correction.
// Independent 4x4 least squares solver, rather than current detector internals.
function solve(a,b) {
  const n=b.length,m=a.map((row,i)=>[...row,b[i]]);
  for(let i=0;i<n;i++){
    let k=i;
    for(let j=i+1;j<n;j++)if(Math.abs(m[j][i])>Math.abs(m[k][i]))k=j;
    if(Math.abs(m[k][i])<1e-10)return null;
    [m[i],m[k]]=[m[k],m[i]];
    const d=m[i][i];for(let j=i;j<=n;j++)m[i][j]/=d;
    for(let k=0;k<n;k++)if(k!==i){const f=m[k][i];for(let j=i;j<=n;j++)m[k][j]-=f*m[i][j]}
  }
  return m.map(row=>row[n]);
}
function fitCenter(frames,start,end,rate){
  if(!Array.isArray(frames)||![start,end,rate].every(Number.isFinite)||start<0||end<=start||rate<2.5||rate>10.5)throw Error('Invalid window or rate');
  const rows=frames.filter(p=>p.t>=start-1e-9&&p.t<=end+1e-9);
  if(rows.length<30||rows.length<(end-start)*80||rows[0].t-start>.02||end-rows.at(-1).t>.02||
      (rows.at(-1).t-rows[0].t)*rate<3-1e-8)return null;
  const meanTime=rows.reduce((s,p)=>s+p.t,0)/rows.length;
  const a=Array.from({length:4},()=>Array(4).fill(0)),b=Array(4).fill(0),samples=[];
  let prev=null;
  for(const p of rows){
    if(!Number.isFinite(p.f)||p.f<=0)return null;
    const c=1200*Math.log2(p.f/440),t=p.t-meanTime;
    if(prev&&(p.t-prev.t<=0||p.t-prev.t>.025||Math.abs(c-prev.c)>150))return null;
    prev={t:p.t,c};
    const v=[1,t,Math.sin(2*Math.PI*rate*t),Math.cos(2*Math.PI*rate*t)];
    for(let i=0;i<4;i++){b[i]+=v[i]*c;for(let j=0;j<4;j++)a[i][j]+=v[i]*v[j];}
    samples.push({v,c});
  }
  const q=solve(a,b);if(!q)return null;
  const line=solve(a.slice(0,2).map(row=>row.slice(0,2)),b.slice(0,2));if(!line)return null;
  let sse=0,linearSse=0;
  for(const {v,c} of samples){const e=c-v.reduce((s,x,i)=>s+x*q[i],0);sse+=e*e;linearSse+=(c-line[0]-line[1]*v[1])**2;}
  if(linearSse<1e-6)return null;
  const r2=Math.max(0,Math.min(1,1-sse/linearSse));
  return {center_time_s:meanTime,center_cent:q[0],center_hz:440*2**(q[0]/1200),center_slope_cent_per_s:q[1],extent_cent:2*Math.hypot(q[2],q[3]),fit_r2:r2,residual_rms_cent:Math.sqrt(sse/samples.length),n:samples.length};
}
function windows(events){
  return events.flatMap(e=>{
    if(!e||![e.rate_hz,e.first_center_s,e.last_center_s,e.start_s,e.end_s].every(Number.isFinite)||e.rate_hz<2.5||e.rate_hz>10.5||e.start_s<0||e.end_s<=e.start_s)return [];
    const rate=e.rate_hz,mid=(e.first_center_s+e.last_center_s)/2,
      duration=Math.min(e.end_s-e.start_s,Math.max(.65,3.2/rate)),
      start=Math.max(e.start_s,Math.min(e.end_s-duration,mid-duration/2)),end=start+duration;
    return [start,end,rate].every(Number.isFinite)&&duration*rate>=3? [{start_s:start,end_s:end,rate_hz:rate}]:[];
  });
}
const supported=r=>!!r&&r.fit_r2>=.7&&r.extent_cent>=25-1e-7;
function compareWindows(app,reference){
  if(!Array.isArray(app.frames)||!Array.isArray(app.periodicMotion)||!Array.isArray(app.pitchCenters?.centers)||!Array.isArray(reference))
    throw Error('Expected a v0.3.16 app analysis and reference frames');
  const stats={events:app.periodicMotion.length,windows:0,app_supported:0,reference_supported:0,both_supported:0,
    app_without_v2_center:0,both_without_v2_center:0,both_slow_deep:0,both_without_v2_center_shift_over_35:0,
    abs_error_sum_cent:0,without_v2_error_sum_cent:0,max_error_cent:0};
  for(const w of windows(app.periodicMotion)){
    stats.windows++;
    const a=fitCenter(app.frames,w.start_s,w.end_s,w.rate_hz),b=fitCenter(reference,w.start_s,w.end_s,w.rate_hz);
    const sa=supported(a),sb=supported(b),mid=(w.start_s+w.end_s)/2;
    const missing=!app.pitchCenters.centers.some(p=>p.start_s<=mid&&p.end_s>=mid);
    if(sa){stats.app_supported++;if(missing)stats.app_without_v2_center++}
    if(sb)stats.reference_supported++;
    if(sa&&sb){
      stats.both_supported++;
      // Evaluate BOTH fitted lines at the same requested midpoint, not at
      // their slightly different sampled time means.
      const center=r=>r.center_cent+r.center_slope_cent_per_s*(mid-r.center_time_s);
      const error=Math.abs(center(a)-center(b));
      stats.abs_error_sum_cent+=error;stats.max_error_cent=Math.max(stats.max_error_cent,error);
      if(w.rate_hz<4.5&&a.extent_cent>=100)stats.both_slow_deep++;
      if(missing){
        stats.both_without_v2_center++;stats.without_v2_error_sum_cent+=error;
        if(Math.abs(a.center_slope_cent_per_s)*(w.end_s-w.start_s)>35)stats.both_without_v2_center_shift_over_35++;
      }
    }
  }
  return stats;
}
function combine(reports){
  const totals={};
  for(const r of reports)for(const [k,v] of Object.entries(r))totals[k]=k==='max_error_cent'?Math.max(totals[k]||0,v):(totals[k]||0)+v;
  const mean=(sum,count)=>count?sum/count:null;
  return {...totals,center_mae_cent:mean(totals.abs_error_sum_cent,totals.both_supported),without_v2_mae_cent:mean(totals.without_v2_error_sum_cent,totals.both_without_v2_center)};
}
if(require.main===module){
  const fs=require('node:fs'),{load}=require('./pitch-center-probe.cjs'),args=process.argv.slice(2);
  if(!args.length||args.length%2)throw Error('Usage: node tests/periodic-center-probe.cjs app.json reference.csv [app.json reference.csv ...]');
  const reports=[];
  for(let i=0;i<args.length;i+=2){
    const data=JSON.parse(fs.readFileSync(args[i],'utf8'));
    reports.push(compareWindows(data.offlineAnalysis||data,load(args[i+1])));
  }
  console.log(JSON.stringify({measurement:'fixed-rate-periodic-center-probe-v1',reference_kind:'estimator; same selected window/rate',recordings:reports.length,totals:combine(reports),files:reports.map((r,i)=>({input_index:i,...r}))},null,2));
}
module.exports={fitCenter,windows,supported,compareWindows,combine};
