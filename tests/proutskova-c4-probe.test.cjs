'use strict';
const assert=require('node:assert/strict');
const {validManifest,median,quant,point,stats,run,groupStats,addCase}=require('./proutskova-c4-probe.cjs');
const take=i=>String(1800+i),row=(device,i)=>({file:device+'-'+take(i)+'.wav',device,take:take(i),nominal_note:'C4',mode:'neutral',vowel:'A',duration_s:2,sha256:'a'.repeat(64)});
const files=[...Array.from({length:52},(_,i)=>row('nd',i)),...Array.from({length:51},(_,i)=>row('olympus',i+3))];
assert.equal(validManifest({files}).length,103);
for(const change of [{file:'../bad.wav'},{nominal_note:'G4'},{mode:'unknown'},{duration_s:.5},{sha256:'wrong'}]){
 const changed=[{...files[0],...change},...files.slice(1)];assert.throws(()=>validManifest({files:changed}));
}
assert.throws(()=>validManifest({files:files.slice(1)}));
const inconsistent=[...files];inconsistent[52]={...inconsistent[52],mode:'pressed'};assert.throws(()=>validManifest({files:inconsistent}));
assert.equal(median([3,1,2,4]),2.5);assert.equal(median([]),null);assert.deepEqual(quant([]),{mean:null,p95:null,max:null});
const s=stats();point(s,220,null,220);point(s,null,220,221);point(s,440,220,220);point(s,220,220,220);point(s,220,220,440);
assert.equal(s.frames,5);assert.equal(s.reference,3);assert.equal(s.referenceUnknown,2);assert.equal(s.displayUnknown,2);assert.equal(s.onlyRef,1);assert.equal(s.large,1);assert.equal(s.sameNote,1);
const sr=44100,f=440*2**(-9/12),ref=Array.from({length:201},(_,i)=>[i*.01,f]);
const x=Float32Array.from({length:2*sr},(_,i)=>.15*Math.sin(2*Math.PI*f*i/sr)),r=run(x,sr,.005,ref,ref);
assert.ok(r.q.supported);assert.ok(Math.abs(r.q.center)<10);
assert.ok(r.tables.offline.joint>=75&&r.tables.offline.large===0);
assert.ok(r.tables.live95.joint>=35&&r.tables.live95.large===0);
assert.ok(Math.abs(r.centerRef-f)<.001&&Math.abs(r.centerApp-f)<1);
const missing=ref.map(([t])=>[t,null]),empty=run(new Float32Array(2*sr),sr,.005,missing,missing);
const g=groupStats();addCase(g,r);addCase(g,empty);assert.equal(g.files,2);assert.equal(g.selected,1);assert.ok(g.selectedFrames.joint>=150);assert.equal(g.selectedCenterErrors.length,1);assert.ok(g.selectedCenterErrors[0]<10);
assert.equal(empty.q.supported,false);assert.equal(empty.centerRef,null);assert.equal(empty.centerApp,null);assert.equal(empty.tables.offline.referenceUnknown,empty.tables.offline.frames);
console.log('PASS fixed C4 microphone research: manifest, supported/unknown references, known note and silence, no per-frame publication');
