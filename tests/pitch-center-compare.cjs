// Compare outputs of the same measurement on independent pitch estimates.
// This is an agreement diagnostic, not an annotated note/technique metric.
const {detectCenters,load}=require('./pitch-center-probe.cjs');
function match(a,b,eligible){
  const adj=a.map(x=>b.map((y,j)=>eligible(x,y)?j:-1).filter(j=>j>=0));
  const owner=new Array(b.length).fill(-1);
  function visit(i,seen){
    for(const j of adj[i]){if(seen.has(j))continue;seen.add(j);
      if(owner[j]<0||visit(owner[j],seen)){owner[j]=i;return true;}
    }return false;
  }
  for(let i=0;i<a.length;i++)visit(i,new Set());
  return owner.map((i,j)=>i<0?null:[a[i],b[j]]).filter(Boolean);
}
const overlap=(a,b)=>Math.max(0,Math.min(a.end_s,b.end_s)-Math.max(a.start_s,b.start_s));
function compare(a,b){
  const centerPairs=match(a.centers,b.centers,(x,y)=>overlap(x,y)>=.05&&Math.abs(x.center_cent-y.center_cent)<=50);
  const movementPairs=match(a.movements,b.movements,(x,y)=>overlap(x,y)>=.04&&Math.abs(x.from_cent-y.from_cent)<=50&&Math.abs(x.to_cent-y.to_cent)<=50);
  const absErrors=centerPairs.map(([x,y])=>Math.abs(x.center_cent-y.center_cent));
  return {app_centers:a.centers.length,reference_centers:b.centers.length,matched_centers:centerPairs.length,
    center_absolute_error_sum:absErrors.reduce((s,x)=>s+x,0),
    app_movements:a.movements.length,reference_movements:b.movements.length,matched_movements:movementPairs.length};
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(!args.length||args.length%2)throw Error('Usage: node tests/pitch-center-compare.cjs app.json ref.csv [app.json ref.csv ...]');
  let totals={},files=[];
  for(let i=0;i<args.length;i+=2){
    const report=compare(detectCenters(load(args[i])),detectCenters(load(args[i+1])));
    for(const [k,x] of Object.entries(report))totals[k]=(totals[k]||0)+x;
    files.push({input_index:i/2,...report});
  }
  console.log(JSON.stringify({reference_kind:'estimator',files,totals,center_mae_cent:totals.matched_centers?totals.center_absolute_error_sum/totals.matched_centers:null},null,2));
}
module.exports={compare,match};
