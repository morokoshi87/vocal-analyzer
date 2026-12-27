// Measurement-only experiment. Stable local pitch centers are not note labels,
// and movement between them is not necessarily portamento, scoop, or fall.
const fs=require('node:fs');
const median=a=>{const s=[...a].sort((a,b)=>a-b),i=(s.length-1)/2;return (s[Math.floor(i)]+s[Math.ceil(i)])/2};
function detectCenters(frames){
  if(!Array.isArray(frames))throw Error('frames must be an array');
  const runs=[];let run=[],last=-Infinity;
  const flush=()=>{if(run.length)runs.push(run);run=[]};
  for(const p of frames){
    if(!Number.isFinite(p.t)||p.t<=last||(p.f!==null&&(!Number.isFinite(p.f)||p.f<0)))throw Error('Invalid ordered pitch frame');
    last=p.t;
    if(!p.f){flush();continue}
    const c=1200*Math.log2(p.f/440),prev=run.at(-1);
    if(prev&&p.t-prev.t>.025)flush();
    run.push({t:p.t,c});
  }flush();
  const centers=[],movements=[];
  for(const r of runs){
    const points=[];
    // Require support on both sides. Two time scales intentionally reject
    // short/ambiguous notes rather than invent stable centers.
    for(let i=0;i<r.length;i++){
      const t=r[i].t;
      if(t-r[0].t<.205||r.at(-1).t-t<.205)continue;
      function average(w){
        let lo=i,hi=i;
        while(lo&&t-r[lo-1].t<=w/2+1e-9)lo--;
        while(hi+1<r.length&&r[hi+1].t-t<=w/2+1e-9)hi++;
        if(r[hi].t-r[lo].t<w-.035||hi-lo+1<w*80)return null;
        let sum=0,weight=0;
        for(let j=lo;j<=hi;j++){
          const k=.5+.5*Math.cos(2*Math.PI*(r[j].t-t)/w);
          sum+=k*r[j].c;weight+=k;
        }
        return sum/weight;
      }
      const a=average(.42),b=average(.32);
      if(a!==null&&b!==null&&Math.abs(a-b)<=30)points.push({t,c:a});
    }
    let group=[],local=[];
    function save(){
      if(group.length>=7&&group.at(-1).t-group[0].t>=.059){
        const c=median(group.map(x=>x.c));
        local.push({start_s:group[0].t,end_s:group.at(-1).t,
          center_cent:c,center_hz:440*2**(c/1200),support_frames:group.length});
      }
      group=[];
    }
    for(let i=0;i<points.length;i++){
      const p=points[i],a=points[i-3],b=points[i+3];
      if(!a||!b||b.t-a.t>.075||Math.abs(a.c-b.c)>9){save();continue}
      if(group.length&&(p.t-group.at(-1).t>.025||Math.abs(p.c-group[0].c)>30))save();
      group.push(p);
    }save();
    // Fragments of the same center can be joined only across small
    // gaps within the observed run, never across detected unvoiced frames.
    const merged=[];
    for(const c of local){
      const prev=merged.at(-1);
      if(prev&&c.start_s-prev.end_s<=.18&&Math.abs(c.center_cent-prev.center_cent)<=35){
        prev.center_cent=(prev.center_cent*prev.support_frames+c.center_cent*c.support_frames)/(prev.support_frames+c.support_frames);
        prev.center_hz=440*2**(prev.center_cent/1200);
        prev.end_s=c.end_s;prev.support_frames+=c.support_frames;
      }else merged.push({...c});
    }
    for(let i=1;i<merged.length;i++){
      const a=merged[i-1],b=merged[i],delta=b.center_cent-a.center_cent;
      if(Math.abs(delta)>=70){
        movements.push({start_s:a.end_s,end_s:b.start_s,from_cent:a.center_cent,to_cent:b.center_cent,
          change_cent:delta,interval_s:b.start_s-a.end_s,kind:'center_change_candidate'});
      }
    }
    centers.push(...merged);
  }
  return {measurement:'dual-scale-pitch-center-probe-v1',centers,movements};
}
function load(file){
  const raw=fs.readFileSync(file,'utf8');
  if(file.endsWith('.csv')){
    const [header,...lines]=raw.trim().split(/\r?\n/);
    if(header!=='time_s,f0_hz')throw Error('Expected time_s,f0_hz CSV');
    return lines.map(l=>{const [t,f]=l.split(',');if(!t||f===undefined||f==='')throw Error('Missing CSV value');return {t:Number(t),f:Number(f)}});
  }
  const x=JSON.parse(raw);return (x.offlineAnalysis||x).frames;
}
function flagPeriodicContext(result,periodic){
  return {...result,movements:result.movements.map(m=>({...m,
    periodic_context:periodic.some(p=>Math.min(m.end_s,p.end_s)-Math.max(m.start_s,p.start_s)>=.04)
  }))};
}
if(require.main===module){
  if(!process.argv[2])throw Error('Usage: node tests/pitch-center-probe.cjs input.json|reference.csv');
  const frames=load(process.argv[2]);
  const result=detectCenters(frames);
  const {detectPeriodicMotion}=require('./periodic-motion-probe.cjs');
  console.log(JSON.stringify(flagPeriodicContext(result,detectPeriodicMotion(frames)),null,2));
}
module.exports={detectCenters,load,flagPeriodicContext};
