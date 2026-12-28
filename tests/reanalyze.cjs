const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf('function centeredCandidates');
const end = html.indexOf('function renderPitchSummary');
if (start < 0 || end <= start) throw Error('Offline algorithm not found in index.html');
const { offlineFrame, trackOffline, spectralRefine, detectTechniques, summarizePitch, detectPeriodicMotion, recoverRapidPitchGaps, detectOctaveAlternatives, detectHigherHarmonicAlternatives, detectPitchCenters, measureInputSupport, correctOctaveContinuity, OCTAVE_CORRECTION_ALGORITHM } =
  new Function(html.slice(start, end) +
    ';return {offlineFrame,trackOffline,spectralRefine,detectTechniques,summarizePitch,detectPeriodicMotion,recoverRapidPitchGaps,detectOctaveAlternatives,detectHigherHarmonicAlternatives,detectPitchCenters,measureInputSupport,correctOctaveContinuity,OCTAVE_CORRECTION_ALGORITHM}')();

const algorithmMatch = html.match(/offlineResult=\{algorithm:'([^']+)'/);
if (!algorithmMatch) throw Error('Offline algorithm identifier not found in index.html');

function analyzePCM(source, sourceRate, sensitivity = .005, includeRapidRecovery = true, includeOctaveCorrection = true) {
  if (!(source instanceof Float32Array) || !Number.isInteger(sourceRate) || sourceRate < 8000 || sourceRate > 192000 ||
      !Number.isFinite(sensitivity) || sensitivity <= 0) throw Error('Invalid PCM, sample rate or sensitivity');
  if (source.length < 1) throw Error('Empty audio');
  for (const value of source) if (!Number.isFinite(value)) throw Error('Nonfinite PCM sample');
  // Mirror the browser: first channel, integer box averaging, centered frame hop, track, refine.
  const step = Math.max(1, Math.floor(sourceRate/12000));
  const sr = sourceRate/step, x = new Float32Array(Math.floor(source.length/step));
  for (let i=0;i<x.length;i++) {
    let v=0;
    for (let k=0;k<step;k++) v+=source[i*step+k];
    x[i]=v/step;
  }
  if (!x.length) throw Error('Audio is too short to analyze');
  const hop = Math.round(sr*.01), frames=[];
  for (let i=0;i<x.length;i+=hop) frames.push(offlineFrame(x,sr,i,sensitivity));
  trackOffline(frames);
  for (const frame of frames) spectralRefine(x,sr,frame);
  const gapRecoveryCount=includeRapidRecovery?recoverRapidPitchGaps(x,sr,frames,sensitivity):0;
  // Explicit historical controls: v6 omits rapid recovery, v7 includes
  // rapid recovery but not the new octave correction. Default mirrors app.
  const correct=includeRapidRecovery&&includeOctaveCorrection;
  const octaveCorrectionCount=correct?correctOctaveContinuity(x,sr,frames):0;
  const periodicMotion=detectPeriodicMotion(frames);
  return {
    algorithm: correct?algorithmMatch[1]:includeRapidRecovery?'centered-yin-v7-rapid-gap-evidence':'centered-yin-v6-harmonic-evidence',
    ...(includeRapidRecovery?{gapRecoveryAlgorithm:"rapid-gap-warp-v1",gapRecoveryCount}:{}), sampleRate:sr, hopSamples:hop, sensitivity,
    ...(correct?{octaveCorrectionAlgorithm:OCTAVE_CORRECTION_ALGORITHM,octaveCorrectionCount}:{}),
    duration:source.length/sourceRate,
    timeReference:'decoded first audio stream, channel 0; decoder timing may differ from browser',
    frames,pitchSummary:summarizePitch(frames),techniques:detectTechniques(frames),
    inputSupport:measureInputSupport(x,sr,frames,hop,sensitivity,source.length/sourceRate),
    periodicMotionAlgorithm: "detrended-local-sinusoid-v1", periodicMotion,
    octaveAlternatives:detectOctaveAlternatives(x,sr,frames,hop/sr),
    higherHarmonicAlternatives:detectHigherHarmonicAlternatives(x,sr,frames,hop/sr),
    pitchCenters:detectPitchCenters(frames,periodicMotion)
  };
}

function analyzeFile(input, {seconds, sensitivity = .005, includeRapidRecovery = true, includeOctaveCorrection = true} = {}) {
  // Local audio files only; a path beginning with a protocol is not forwarded to FFmpeg.
  const file = path.resolve(input);
  if (!fs.statSync(file).isFile()) throw Error('Input must be a local file');
  if (seconds !== undefined && (!Number.isFinite(seconds)||seconds<=0)) throw Error('Invalid seconds');
  const opts = {maxBuffer:256*1024*1024, stdio:['ignore','pipe','pipe']};
  const probe = JSON.parse(execFileSync('ffprobe', [
    '-v','error','-protocol_whitelist','file,pipe','-select_streams','a:0',
    '-show_entries','stream=sample_rate','-of','json',file
  ], opts).toString('utf8'));
  const rate = Number(probe.streams?.[0]?.sample_rate);
  if (!Number.isInteger(rate)||rate<8000||rate>192000) throw Error('No supported audio stream');
  const bytes = execFileSync('ffmpeg', [
    '-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',file,'-map','0:a:0',
    ...(seconds === undefined ? [] : ['-t',String(seconds)]),
    '-af','pan=mono|c0=c0','-c:a','pcm_f32le','-f','f32le','pipe:1'
  ], opts);
  if (bytes.length%4) throw Error('Truncated float PCM');
  const source = new Float32Array(bytes.length/4);
  for (let i=0;i<source.length;i++) source[i]=bytes.readFloatLE(i*4);
  return analyzePCM(source,rate,sensitivity,includeRapidRecovery,includeOctaveCorrection);
}

if(require.main===module){
  try{
    const [input,...args]=process.argv.slice(2);
    if(!input)throw Error('Usage: node tests/reanalyze.cjs input.wav [--seconds 15] [--sensitivity 0.005] [--baseline | --pre-octave]');
    const options={};
    while(args.length){
      const flag=args.shift();if(flag==="--baseline"){options.includeRapidRecovery=false;continue;}if(flag==="--pre-octave"){options.includeOctaveCorrection=false;continue;}const value=args.shift();
      if(!['--seconds','--sensitivity'].includes(flag)||value===undefined)throw Error('Invalid option');
      options[flag.slice(2)]=Number(value);
    }
    // JSON only on stdout for private local piping; never uploads or edits source.
    console.log(JSON.stringify(analyzeFile(input,options)));
  }catch(error){
    console.error('Reanalysis failed: '+error.message);
    process.exitCode=1;
  }
}
module.exports={analyzePCM,analyzeFile};
