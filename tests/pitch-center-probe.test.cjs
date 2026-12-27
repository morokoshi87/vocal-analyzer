const assert=require('node:assert/strict');
const {detectCenters}=require('./pitch-center-probe.cjs');
const frames=(duration,fn)=>Array.from({length:Math.round(duration*100)+1},(_,i)=>{
  const t=i/100,c=fn(t);return {t,f:c===null?null:440*2**(c/1200)};
});
let n=0;
for(const center of [-1200,0,800]){
  for(const rate of [0,4.5,6,8.5]){
    for(const width of [50,100,200]){
      const f=frames(2,t=>center+width/2*Math.sin(2*Math.PI*rate*t+.4));
      if(rate===0){for(const p of f)p.f=440*2**(center/1200);}
      const a=detectCenters(f);
      assert.equal(a.movements.length,0);
      assert.ok(a.centers.length>0);
      for(const c of a.centers)assert.ok(Math.abs(c.center_cent-center)<30);
      n++;
    }
  }
}
for(const jump of [-500,-200,100,400]){
  for(const dur of [.04,.15,.25]){
    const a=detectCenters(frames(2.6,t=>jump*Math.min(1,Math.max(0,(t-1)/dur))+40*Math.sin(2*Math.PI*5.8*t)));
    assert.equal(a.movements.length,1);
    assert.ok(Math.abs(a.movements[0].change_cent-jump)<35);
    n++;
  }
}
const disconnected=detectCenters(frames(3,t=>t<1?0:t<1.5?null:400));
assert.equal(disconnected.movements.length,0);
assert.equal(disconnected.centers.length,2);
assert.equal(detectCenters(frames(1,t=>null)).centers.length,0);
assert.equal(detectCenters(frames(.15,t=>300)).centers.length,0);
assert.throws(()=>detectCenters([{t:1,f:440},{t:1,f:440}]));
assert.throws(()=>detectCenters([{t:1,f:NaN}]));
const {compare,match}=require('./pitch-center-compare.cjs');
const reference=detectCenters(frames(2.6,t=>t<1?0:300));
assert.equal(compare(reference,reference).matched_centers,reference.centers.length);
assert.equal(compare(reference,reference).matched_movements,reference.movements.length);
assert.equal(match([0,1],[0],()=>true).length,1);
assert.equal(match([0,1],[0,1],(x,y)=>x===0||y===0).length,2);
assert.equal(compare(reference,{centers:[],movements:[]}).matched_centers,0);
const {flagPeriodicContext}=require('./pitch-center-probe.cjs');
assert.equal(flagPeriodicContext(reference,[]).movements[0].periodic_context,false);
assert.equal(flagPeriodicContext(reference,[{start_s:0,end_s:3}]).movements[0].periodic_context,true);
assert.equal(reference.movements[0].periodic_context,false);

console.log('pitch-center probe: '+(n+13)+' known-shape, input, matching and context checks passed');
// A slow monotonic glide used to be chopped into a series of "stable" centers
// or progressively merged. This must be withheld, not turned into many notes.
for(const direction of [-1,1]){
  for(const slope of [10,30,50,100,149,150,151,300]){
    const r=detectCenters(frames(6,t=>direction*slope*t));
    assert.equal(r.centers.length,0,'slow continuous glide '+direction*slope);
    assert.equal(r.movements.length,0);
  }
  const r=detectCenters(frames(6,t=>direction*5*t));
  assert.equal(r.centers.length,1);
  assert.ok(r.centers[0].max_center_cent-r.centers[0].min_center_cent<=35);
}
// Sustained centers separated by a glide are still distinct; elapsed support
// endpoint interval is not the physical transition duration.
const separated=detectCenters(frames(6,t=>250*Math.min(1,Math.max(0,(t-2)/1.5))));
assert.equal(separated.centers.length,2);
assert.equal(separated.movements.length,1);
assert.ok(Math.abs(separated.movements[0].change_cent-250)<5);
assert.equal(separated.movements[0].interval_s,separated.centers[1].start_s-separated.centers[0].end_s);
assert.ok(separated.centers.every(c=>c.max_center_cent-c.min_center_cent<=35+1e-7));
assert.throws(()=>detectCenters([{t:-1,f:440}]));
console.log('pitch-center: 20 drift, bounded span and glide-between-centers regression checks passed');
// Centers must not be turned into transitions merely because vibrato is
// slow, shallow, deep, or fast. Lack of measured support is allowed.
let periodicSupported=0;
for(const rate of [2.5,3,3.5,4,4.5,5,6,8.5,10]){
  for(const width of [25,50,100,200,300,400]){
    const r=detectCenters(frames(4,t=>-1200+width/2*Math.sin(2*Math.PI*rate*t+.4)));
    assert.equal(r.movements.length,0,rate+'Hz / '+width+'c');
    if(r.centers.length)periodicSupported++;
    for(const c of r.centers)assert.ok(Math.abs(c.center_cent+1200)<15);
  }
}
assert.equal(periodicSupported,40); // fixed diagnostic coverage, not a quality threshold
console.log('pitch-center: 54 analytic periodic conditions, 40 supported, no center-change candidates');
