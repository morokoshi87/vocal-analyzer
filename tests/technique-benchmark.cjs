const fs = require('node:fs');
const path = require('node:path');
const TYPES = ['しゃくり候補','フォール候補','ビブラート'];
const SEEDS = {development: 0x9413ab29, holdout: 0x62f18dc7};
const IOU = 0.30;
const HOP = 0.01;
const clip = x => Math.max(0,Math.min(1,x));

function rng(seed) {
  let state=seed>>>0;
  return () => {
    state^=state<<13; state^=state>>>17; state^=state<<5;
    return (state>>>0)/4294967296;
  };
}
function buildCases(split) {
  if (!Object.hasOwn(SEEDS,split)) throw Error('Unknown split: '+split);
  const random=rng(SEEDS[split]), between=(a,b)=>a+(b-a)*random();
  const snap=t=>Math.round(t/HOP)*HOP, cases=[];
  for(let rep=0;rep<8;rep++){
    function add(name,domain,fn,truth=[],jitter=0,duration=2.5){
      const base=between(150,450);
      const frames=Array.from({length:Math.round(duration/HOP)+1},(_,i)=>{
        const t=i*HOP,c=fn(t);
        return {t,f:c===null?null:base*2**((c+jitter*(2*random()-1))/1200)};
      });
      cases.push({id:split+'-'+rep+'-'+name,family:name,domain,frames,truth});
    }
    const d=snap(between(.18,.49)),m=between(180,600),offset=snap(between(.35,.9)),rate=between(4,6.8),width=between(55,160);
    // These analytic labels are generated independently of detector output.
    add('edge-scoop','in-domain',t=>m*clip(t/d),[{type:TYPES[0],start_s:0,end_s:d,change_cent:m}],3);
    add('edge-fall','in-domain',t=>-m*clip((t-(2.5-d))/d),[{type:TYPES[1],start_s:2.5-d,end_s:2.5,change_cent:-m}],3);
    add('vibrato','in-domain',t=>width/2*Math.sin(2*Math.PI*rate*t),[{type:TYPES[2],start_s:0,end_s:2.5,depth_cent:width,rate_hz:rate}],2);
    add('flat','in-domain',()=>0,[],7);
    add('silence','in-domain',()=>null);
    add('step','in-domain',t=>t<offset?0:m);
    add('interior-up','in-domain',t=>m*clip((t-offset)/d),[],3);
    add('interior-down','in-domain',t=>-m*clip((t-offset)/d),[],3);
    add('gated-flat','in-domain',t=>t>.7&&t<1.3?null:0,[],5);
    // Known analytic edge events with more challenging shape/timing or missing samples.
    const late=.16+offset/2;
    add('delayed-scoop','stress',t=>m*clip((t-late)/d),[{type:TYPES[0],start_s:late,end_s:late+d,change_cent:m}],4);
    add('early-fall','stress',t=>-m*clip((t-(2.5-d-late))/d),[{type:TYPES[1],start_s:2.5-d-late,end_s:2.5-late,change_cent:-m}],4);
    add('noisy-scoop','stress',t=>m*clip(t/d),[{type:TYPES[0],start_s:0,end_s:d,change_cent:m}],35);
    add('shallow-vibrato','stress',t=>15*Math.sin(2*Math.PI*rate*t),[{type:TYPES[2],start_s:0,end_s:2.5,depth_cent:30,rate_hz:rate}],9);
    add('fast-vibrato','stress',t=>width/2*Math.sin(2*Math.PI*8.5*t),[{type:TYPES[2],start_s:0,end_s:2.5,depth_cent:width,rate_hz:8.5}],5);
    add('noisy-flat','stress',()=>0,[],45);
    add('drift','stress',t=>t*45,[],4);
    // Two glides of different types within the same trajectory, split by silence.
    add('scoop-then-fall','in-domain',t=>t<1?m*clip(t/d):t<1.5?null: -m*clip((t-(2.5-d))/d),
      [{type:TYPES[0],start_s:0,end_s:d,change_cent:m},{type:TYPES[1],start_s:2.5-d,end_s:2.5,change_cent:-m}],2);
  }
  return cases;
}
function overlap(a,b) {
  const intersection=Math.max(0,Math.min(a.end_s,b.end_s)-Math.max(a.start_s,b.start_s));
  const union=Math.max(a.end_s,b.end_s)-Math.min(a.start_s,b.start_s);
  return union>0?intersection/union:0;
}
// Deterministic maximum-cardinality bipartite matching; overlap orders ties but
// does not promise globally maximum total overlap. One prediction/label at most once.
function matchEvents(truth,predictions,threshold=IOU) {
  if(!(threshold>0&&threshold<=1)) throw Error('IoU threshold must be in (0,1]');
  const edges=truth.map(t=>predictions.map((p,j)=>({j,iou:t.type===p.type?overlap(t,p):0}))
    .filter(e=>e.iou>=threshold).sort((a,b)=>b.iou-a.iou||a.j-b.j));
  const owner=Array(predictions.length).fill(-1);
  function augment(i,seen){
    for(const {j} of edges[i]){
      if(seen.has(j))continue;
      seen.add(j);
      if(owner[j]===-1||augment(owner[j],seen)){owner[j]=i;return true;}
    }
    return false;
  }
  for(let i=0;i<truth.length;i++)augment(i,new Set());
  return owner.flatMap((i,j)=>i<0?[]:[{truth:truth[i],prediction:predictions[j],iou:overlap(truth[i],predictions[j])}]);
}
function summarize(rows,type){
  let tp=0,fp=0,fn=0,correctNegative=0,negative=0;
  const start=[],end=[],iou=[],width=[],rate=[];
  for(const {truth,predictions} of rows){
    const t=type?truth.filter(e=>e.type===type):truth;
    const p=type?predictions.filter(e=>e.type===type):predictions;
    const matches=matchEvents(t,p);
    tp+=matches.length; fp+=p.length-matches.length; fn+=t.length-matches.length;
    if(!t.length){negative++; if(!p.length)correctNegative++;}
    for(const m of matches){
      start.push(Math.abs(m.truth.start_s-m.prediction.start_s)*1000);
      end.push(Math.abs(m.truth.end_s-m.prediction.end_s)*1000);
      iou.push(m.iou);
      const k=m.truth.type===TYPES[2]?'depth_cent':'change_cent';
      if(Number.isFinite(m.truth[k])&&Number.isFinite(m.prediction[k])) width.push(Math.abs(m.truth[k]-m.prediction[k]));
      if(Number.isFinite(m.truth.rate_hz)&&Number.isFinite(m.prediction.rate_hz))rate.push(Math.abs(m.truth.rate_hz-m.prediction.rate_hz));
    }
  }
  const mean=x=>x.length?x.reduce((s,v)=>s+v,0)/x.length:null;
  return {cases:rows.length,tp,fp,fn,precision:tp+fp?tp/(tp+fp):null,recall:tp+fn?tp/(tp+fn):null,
    f1:2*tp+fp+fn?2*tp/(2*tp+fp+fn):null,negativeCases:negative,cleanNegativeCases:correctNegative,
    matchedBoundaryStartMaeMs:mean(start),matchedBoundaryEndMaeMs:mean(end),matchedMeanIou:mean(iou),
    matchedMagnitudeMaeCent:mean(width),magnitudeCount:width.length,
    matchedVibratoRateMaeHz:mean(rate),rateCount:rate.length};
}
function runBenchmark(detect) {
  const report={iouThreshold:IOU,hopSeconds:HOP,seeds:SEEDS,results:{}};
  for(const split of Object.keys(SEEDS)){
    const cases=buildCases(split);
    const rows=cases.map(c=>({...c,predictions:detect(c.frames)}));
    report.results[split]={};
    for(const domain of ['in-domain','stress']){
      const selected=rows.filter(r=>r.domain===domain);
      report.results[split][domain]={overall:summarize(selected),byType:Object.fromEntries(TYPES.map(type=>[type,summarize(selected,type)])),byFamily:Object.fromEntries([...new Set(selected.map(r=>r.family))].map(family=>[family,summarize(selected.filter(r=>r.family===family))]))};
    }
  }
  return report;
}
function loadDetector(){
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const start=html.indexOf('function detectTechniques'),end=html.indexOf('function renderTechniques');
  if(start<0||end<=start)throw Error('Detector not found');
  return new Function(html.slice(start,end)+';return detectTechniques')();
}
if(require.main===module)console.log(JSON.stringify(runBenchmark(loadDetector()),null,2));
module.exports={buildCases,matchEvents,summarize,runBenchmark,loadDetector,TYPES};
