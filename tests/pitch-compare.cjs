'use strict';
const fs = require('node:fs');

const kinds = ['estimator', 'annotated', 'known'];
function frequency(value) {
  return value === null || (Number.isFinite(value) && value >= 0);
}
function validateTimes(frames, label) {
  if (!Array.isArray(frames) || !frames.length) throw Error('Empty ' + label);
  let last = -Infinity;
  for (const [i, p] of frames.entries()) {
    if (!p || !Number.isFinite(p.t) || p.t < 0 || p.t <= last || !frequency(p.f)) {
      throw Error('Invalid ' + label + ' frame ' + i);
    }
    last = p.t;
  }
}
function appFrames(data) {
  const frames = (data && Object.hasOwn(data, 'offlineAnalysis') ? data.offlineAnalysis : data)?.frames;
  validateTimes(frames, 'app');
  for (const [i, p] of frames.entries()) {
    if (p.candidates !== undefined && (!Array.isArray(p.candidates) ||
        p.candidates.some(c => !c || !Number.isFinite(c.f) || c.f <= 0 ||
          !Number.isFinite(c.q) || c.q < 0 || c.q > 1))) {
      throw Error('Invalid app candidates at frame ' + i);
    }
  }
  return frames;
}
function parseReference(csv) {
  const lines = csv.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  if (lines.shift()?.trim() !== 'time_s,f0_hz') throw Error('Expected CSV header time_s,f0_hz');
  const numeric = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i;
  const frames = lines.map((line, i) => {
    const cols = line.split(',').map(x => x.trim());
    if (cols.length !== 2 || !numeric.test(cols[0]) || (cols[1] !== '' && !numeric.test(cols[1]))) {
      throw Error('Invalid reference CSV row ' + (i + 2));
    }
    return {t: Number(cols[0]), f: cols[1] === '' ? null : Number(cols[1])};
  });
  validateTimes(frames, 'reference');
  return frames;
}

// Nearest timestamp in each direction. Opposite tie directions avoid losing
// half-hop matches on staggered equal grids. 1 ns handles float roundoff.
// Mutual matches avoid reusing a frame when sample rates differ.
function nearest(from, to, preferLater) {
  let j = 0;
  return from.map(p => {
    while (j + 1 < to.length) {
      const diff=Math.abs(to[j+1].t-p.t)-Math.abs(to[j].t-p.t);
      if(diff < -1e-9 || (preferLater && Math.abs(diff)<=1e-9)) j++; else break;
    }
    return j;
  });
}
// Inputs must already pass validateTimes. Shared with the gap diagnostic.
function alignMutual(app,ref,maxDeltaMs=6){
  const preferLater=app[0].t<=ref[0].t;
  const ar=nearest(app,ref,preferLater),ra=nearest(ref,app,!preferLater);
  const pairs=[];
  for(const [i,j] of ar.entries()){
    const dt=Math.abs(app[i].t-ref[j].t)*1000;
    if(ra[j]===i&&dt<=maxDeltaMs+1e-8)pairs.push({i,j,dt});
  }
  return pairs;
}
function cents(a,b) { return 1200 * (Math.log2(a) - Math.log2(b)); }
function quantile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b);
  const at = (sorted.length - 1) * p, lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at-lo);
}
function ratio(a,b) { return b ? a/b : null; }
function rawStats() {
  return {app_frames:0,reference_frames:0,aligned:0,unmatched_app:0,unmatched_reference:0,
    reference_missing:0,app_reference_voiced:0,app_only:0,reference_only:0,neither:0,
    within_10c:0,within_50c:0,octave_approx:0,large_error_with_candidates_known:0,
    large_error_with_reference_candidate:0,reference_only_with_candidates_known:0,
    reference_only_with_reference_candidate:0,errors:[],time_deltas:[]};
}
function accumulate(out, app, ref, maxDeltaMs) {
  validateTimes(app,'app'); validateTimes(ref,'reference');
  let aligned=0;
  out.app_frames+=app.length; out.reference_frames+=ref.length;
  for (const {i,j,dt} of alignMutual(app,ref,maxDeltaMs)) {
    const a=app[i], b=ref[j];
    aligned++; out.aligned++; out.time_deltas.push(dt);
    // Blank reference is unknown, not evidence of silence. Null app means no f0 estimated.
    if (b.f===null) {out.reference_missing++;continue;}
    const av=a.f>0,bv=b.f>0;
    const hasCandidates = a.candidates !== undefined;
    const compatible = hasCandidates && bv && a.candidates.some(c=>c.q>=.76 && Math.abs(cents(c.f,b.f))<=50+1e-8);
    if (av && bv) {
      out.app_reference_voiced++;
      const e=cents(a.f,b.f), ae=Math.abs(e);
      out.errors.push(e);
      if(ae<=10+1e-8) out.within_10c++;
      if(ae<=50+1e-8) out.within_50c++;
      else if(hasCandidates) {
        out.large_error_with_candidates_known++;
        if(compatible) out.large_error_with_reference_candidate++;
      }
      if(Math.abs(ae-1200)<=50+1e-8) out.octave_approx++;
    } else if (av) out.app_only++;
    else if (bv) {
      out.reference_only++;
      if(hasCandidates) {
        out.reference_only_with_candidates_known++;
        if(compatible) out.reference_only_with_reference_candidate++;
      }
    } else out.neither++;
  }
  out.unmatched_app += app.length-aligned;
  out.unmatched_reference += ref.length-aligned;
}
function summarize(raw) {
  const {errors,time_deltas,...n}=raw;
  const abs=errors.map(Math.abs);
  return {...n, compared_voiced_fraction:ratio(n.app_reference_voiced,n.app_reference_voiced+n.reference_only),
    within_10c_fraction:ratio(n.within_10c,n.app_reference_voiced),
    within_50c_fraction:ratio(n.within_50c,n.app_reference_voiced),
    median_signed_cent:quantile(errors,.5), median_abs_cent:quantile(abs,.5),
    mean_abs_cent:abs.length?abs.reduce((a,b)=>a+b,0)/abs.length:null,
    p95_abs_cent:quantile(abs,.95), p95_time_delta_ms:quantile(time_deltas,.95),
    max_time_delta_ms:time_deltas.length?time_deltas.reduce((a,b)=>Math.max(a,b),0):null};
}
function compare(pairs, {referenceKind, maxDeltaMs=6}={}) {
  if (!kinds.includes(referenceKind)) throw Error('Specify reference kind: estimator, annotated or known');
  if (!Number.isFinite(maxDeltaMs)||maxDeltaMs<=0||maxDeltaMs>1000) throw Error('Invalid max time delta');
  if (!Array.isArray(pairs)||!pairs.length) throw Error('At least one pair required');
  const all=rawStats(), perPair=[];
  for(const {app,reference} of pairs) {
    const frames=appFrames(app), one=rawStats();
    accumulate(one,frames,reference,maxDeltaMs);
    accumulate(all,frames,reference,maxDeltaMs);
    perPair.push(summarize(one));
  }
  return {reference_kind:referenceKind, max_delta_ms:maxDeltaMs, alignment:'mutual-nearest-v2; opposite tie directions, 1 ns tolerance',
    interpretation:'Frame-level F0 comparison, not singing-quality assessment. Estimator agreement is not accuracy.',
    pair_count:pairs.length, pooled:summarize(all), pairs:perPair};
}
function cli(args) {
  let referenceKind, maxDeltaMs=6; const paths=[];
  for(let i=0;i<args.length;i++) {
    if(args[i]==='--reference-kind') referenceKind=args[++i];
    else if(args[i]==='--max-delta-ms') maxDeltaMs=Number(args[++i]);
    else if(args[i].startsWith('--')) throw Error('Unknown option: '+args[i]);
    else paths.push(args[i]);
  }
  if(paths.length<2||paths.length%2) throw Error('Usage: node tests/pitch-compare.cjs --reference-kind estimator|annotated|known app.json reference.csv [app2.json reference2.csv ...]');
  const pairs=[];
  for(let i=0;i<paths.length;i+=2) {
    pairs.push({app:JSON.parse(fs.readFileSync(paths[i],'utf8')),
      reference:parseReference(fs.readFileSync(paths[i+1],'utf8'))});
  }
  return compare(pairs,{referenceKind,maxDeltaMs});
}
if(require.main===module) {
  try {console.log(JSON.stringify(cli(process.argv.slice(2)),null,2));}
  catch(error){console.error('Pitch comparison failed: '+error.message);process.exitCode=1;}
}
module.exports={parseReference,compare,alignMutual};
