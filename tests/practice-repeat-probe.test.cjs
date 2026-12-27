const assert=require('node:assert/strict');
const {describeCenters,summarizeRepeats:summary,buildTrials}=require('./practice-repeat-probe.cjs');
const opt={target_hz:220,intent:'steady',condition_key:'same-note-vowel-condition',estimator:'test',phase:'middle'};
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
const entry=(id,c,duration=2)=>({id,frames:Array.from({length:Math.round(duration*100)+1},(_,i)=>({t:i/100,f:c===null?null:220*2**((typeof c==='function'?c(i/100):c)/1200)})),start_s:0,end_s:duration,hop_s:.01});
const run=entries=>summary(buildTrials(entries,opt),opt);
let r=run([entry('1',30),entry('2',30),entry('3',30)]);
near(r.all_measured.signed_mean_cent,30);near(r.all_measured.mean_abs_center_error_cent,30);near(r.all_measured.sample_sd_cent,0);
r=run([entry('1',-40,1),entry('2',0,2),entry('3',40,3)]);
near(r.all_measured.signed_mean_cent,0);near(r.all_measured.mean_abs_center_error_cent,80/3);near(r.all_measured.sample_sd_cent,40);
near(r.all_measured.median_abs_deviation_between_trials_cent,40);
r=run([entry('1',0),entry('2',null),entry('3',10),entry('4',t=>t<.6?1200:0)]);
assert.equal(r.attempt_count,4);assert.equal(r.measured_count,3);assert.equal(r.insufficient_count,1);assert.equal(r.warning_count,1);
assert.equal(r.no_wide_jump_warning_subset.count,2);assert.equal(r.all_measured.count,3);
r=run([entry('1',-1200),entry('2',-1200)]);
near(r.all_measured.mean_abs_center_error_cent,1200);near(r.all_measured.sample_sd_cent,0);
r=run([entry('1',20),entry('2',null)]);assert.equal(r.all_measured.sample_sd_cent,null);assert.equal(r.all_measured.median_abs_deviation_between_trials_cent,null);
r=run([entry('1',null),entry('2',null)]);assert.equal(r.all_measured.signed_mean_cent,null);assert.equal(r.all_measured.count,0);
const built=buildTrials([entry('1',10),entry('2',20)],opt);
assert.throws(()=>summary([built[0],built[0]],opt));
assert.throws(()=>summary([built[0],{...built[1],condition_key:'other'}],opt));
assert.throws(()=>summary([built[0],{...built[1],estimator:'other'}],opt));
assert.throws(()=>summary([built[0],{...built[1],measurement:{...built[1].measurement,task:{...built[1].measurement.task,target_hz:440}}}],opt));
assert.throws(()=>summary([],opt));
assert.equal(describeCenters([1]).sample_sd_cent,null);
r=run([entry('1',t=>50*Math.sin(2*Math.PI*6*t)),entry('2',t=>50*Math.sin(2*Math.PI*6*t))]);
assert.ok(r.median_within_trial_spread90_cent>90);near(r.all_measured.sample_sd_cent,0);
console.log('Repeated practice: equal attempt weight, offset vs variation, missingness, octave, phase, warning, group compatibility passed');
const {analyzePCM}=require('./reanalyze.cjs');
const sr=24000,duration=1.0;
for(const target_hz of [100,220,440]){
  const options={...opt,target_hz};
  for(const offsets of [[20,20,20],[-30,0,30]]){
    const entries=offsets.map((c,i)=>{
      const signal=new Float32Array(sr*duration),f=target_hz*2**(c/1200);
      for(let j=0;j<signal.length;j++){
        const t=j/sr,p=2*Math.PI*f*t+.13*i;
        signal[j]=.15*(Math.sin(p)+.2*Math.sin(2*p+.4*i))*(1+.08*Math.sin(2*Math.PI*3*t));
      }
      const a=analyzePCM(signal,sr);
      return {id:String(i),frames:a.frames,hop_s:a.hopSamples/a.sampleRate,start_s:0,end_s:duration};
    });
    const result=summary(buildTrials(entries,options),options),expected=describeCenters(offsets);
    near(result.all_measured.signed_mean_cent,expected.signed_mean_cent,2);
    near(result.all_measured.sample_sd_cent,expected.sample_sd_cent,2);
    near(result.all_measured.mean_abs_center_error_cent,expected.mean_abs_center_error_cent,2);
  }
}
console.log('18 known PCM attempts across 3 pitch heights passed independent repeat statistics');
const {addSelection}=require('./practice-repeat-probe.cjs'),selections=new Map();
addSelection(selections,'a',0,1);addSelection(selections,'a',1,2);addSelection(selections,'b',0,1);
assert.throws(()=>addSelection(selections,'a',.9,1.1));assert.throws(()=>addSelection(selections,'a',0,1));assert.throws(()=>addSelection(selections,'c',1,0));
