// Analytically known period of isolated, original harmonic test signals.
// Not a singer-quality exercise and not a model of perceptual pitch.
const {analyzePCM}=require('./reanalyze.cjs');
const RATE=48000, FREQS=[130,220,350,500], HARMONICS=[2,3,4], WEAK=[0,.05,.1,.2,.35,.5];
function cases() {
  const rows=[];
  for(const f of FREQS) for(const k of HARMONICS) for(const weak of WEAK) {
    // When the lower component is absent, the shortest period is 1/(k*f).
    // Otherwise the lower component makes 1/f the shortest period.
    const referenceHz=weak===0?f*k:f;
    const pcm=Float32Array.from({length:RATE},(_,i)=>
      .16*(Math.sin(2*Math.PI*f*k*i/RATE)+weak*Math.sin(2*Math.PI*f*i/RATE))/(1+weak));
    const frames=analyzePCM(pcm,RATE).frames.slice(10,-10);
    let within10=0,within50=0,missing=0,integerHigher=0,integerLower=0;
    for(const p of frames){
      if(!p.f){missing++;continue;}
      const d=1200*Math.log2(p.f/referenceHz);
      if(Math.abs(d)<10)within10++;
      if(Math.abs(d)<50)within50++;
      for(const j of HARMONICS){
        if(Math.abs(d-1200*Math.log2(j))<50)integerHigher++;
        if(Math.abs(d+1200*Math.log2(j))<50)integerLower++;
      }
    }
    rows.push({base_hz:f,harmonic:k,lower_relative_amplitude:weak,
      analytic_f0_hz:referenceHz,frames:frames.length,within10,within50,missing,integerHigher,integerLower});
  }
  return rows;
}
function report(rows) {
  const byAmplitude=WEAK.map(a=>{
    const group=rows.filter(r=>r.lower_relative_amplitude===a);
    return {lower_relative_amplitude:a,cases:group.length,
      cases_over_95pct_within10:group.filter(r=>r.within10/r.frames>.95).length,
      ...Object.fromEntries(['frames','within10','within50','missing','integerHigher','integerLower']
        .map(key=>[key,group.reduce((sum,r)=>sum+r[key],0)]))};
  });
  return {kind:'analytic-period stress test; not perceptual pitch or quality',
    rate_hz:RATE, duration_s:1, exclusion:'first and last 10 frames',
    byAmplitude,rows};
}
if(require.main===module) console.log(JSON.stringify(report(cases()),null,2));
module.exports={cases,report};
