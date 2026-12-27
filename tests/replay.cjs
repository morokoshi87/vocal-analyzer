const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const {detectTechniques:detect,detectPeriodicMotion} = new Function(
  html.slice(html.indexOf('function detectTechniques'), html.indexOf('function renderTechniques')) +
  ';return {detectTechniques,detectPeriodicMotion}'
)();

function validateEvents(events, label) {
  if (!Array.isArray(events)) throw new Error('Invalid ' + label + ': expected array');
  for (const [i, e] of events.entries()) {
    if (!e || typeof e.type !== 'string' || !Number.isFinite(e.start_s) ||
        !Number.isFinite(e.end_s) || e.start_s < 0 || e.end_s < e.start_s) {
      throw new Error('Invalid ' + label + ' at index ' + i);
    }
  }
}

function replay(session) {
  // Schema 3 export wraps the analysis; the offline-save button exports it directly.
  const wrapped = session && Object.hasOwn(session, 'offlineAnalysis');
  const analysis = wrapped ? session.offlineAnalysis : session;
  if (!Array.isArray(analysis?.frames) || !analysis.frames.length) {
    throw new Error('Missing offline frames: run high-density analysis before exporting');
  }
  let last = -Infinity;
  for (const [i, p] of analysis.frames.entries()) {
    if (!p || !Number.isFinite(p.t) || p.t < 0 || p.t <= last ||
        !(p.f === null || (Number.isFinite(p.f) && p.f >= 0))) {
      throw new Error('Invalid offline frame at index ' + i);
    }
    last = p.t;
  }
  // Absent marker/technique information is unknown, not an observed zero count.
  const markers = wrapped ? session.markers : undefined;
  if (markers !== undefined) {
    if (!Array.isArray(markers)) throw new Error('Invalid markers: expected array');
    for (const [i, m] of markers.entries()) {
      if (!m || typeof m.label !== 'string' || !Number.isFinite(m.start_s) ||
          !Number.isFinite(m.end_s) || m.start_s < 0 || m.end_s < m.start_s) {
        throw new Error('Invalid marker at index ' + i);
      }
    }
  }
  if (analysis.techniques !== undefined) validateEvents(analysis.techniques, 'saved techniques');
  if (analysis.periodicMotion !== undefined) validateEvents(analysis.periodicMotion, 'saved periodic motion');
  const events = detect(analysis.frames);
  function summarize(es) {
    const counts = Object.create(null);
    for (const e of es) {
      const t = (e.start_s + e.end_s) / 2;
      const matching = markers?.filter(m => t >= m.start_s && t <= m.end_s);
      const label = markers === undefined ? 'unlabelled' :
        matching.length > 1 ? 'overlapping markers' : matching[0]?.label || 'outside';
      const key = label + ' / ' + e.type;
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }
  return {
    format: wrapped ? 'session' : 'offline',
    version: wrapped ? session.version ?? null : null,
    algorithm: analysis.algorithm ?? null,
    frames: analysis.frames.length,
    markerCount: markers?.length ?? null,
    previous: analysis.techniques === undefined ? null : summarize(analysis.techniques),
    current: summarize(events),
    events,
    periodicMotion: {algorithm:"detrended-local-sinusoid-v1", previous:analysis.periodicMotion??null, current:detectPeriodicMotion(analysis.frames)}
  };
}

if (require.main === module) {
  const files = process.argv.slice(2);
  if (!files.length) {
    console.error('Usage: node tests/replay.cjs session.json [offline.json ...]');
    process.exitCode = 1;
  }
  for (const file of files) {
    try {
      console.log(JSON.stringify({ file, ...replay(JSON.parse(fs.readFileSync(file, 'utf8'))) }, null, 2));
    } catch (error) {
      console.error(file + ': ' + error.message);
      process.exitCode = 1;
    }
  }
}
module.exports = { replay };
