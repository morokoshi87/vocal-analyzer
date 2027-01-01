'use strict';
const assert=require('node:assert/strict');
(async()=>{
 const {createSongTimeline,selectedTarget,phraseAt,createTransportAnchor,songPosition,observeSelectedPitch}=await import('../song-practice/timeline.mjs');
 // Artificial mathematical target ranges, not a song or a reference recording.
 const note=(startMs,endMs,midi)=>({startMs,endMs,kind:'note',midi});
 const gap=(startMs,endMs,kind)=>({startMs,endMs,kind});
 const data={durationMs:2400,parts:[
  {id:'lead',label:'主旋律',events:[note(0,600,69),note(600,1200,72),note(1200,1800,71),note(1800,2400,69)]},
  {id:'upper',label:'上ハモ',events:[gap(0,300,'rest'),note(300,600,72),note(600,1200,69),note(1200,1800,71),gap(1800,2100,'unknown')]},
  {id:'lower',label:'下ハモ',events:[note(0,1000,64)]}],
  phrases:[{id:'p0',label:'区間1',startMs:0,endMs:1200},{id:'p1',label:'区間2',startMs:1500,endMs:2400}]};
 const t=createSongTimeline(data);
 assert(Object.isFrozen(t)&&Object.isFrozen(t.parts[0].events[0]));
 data.parts[0].events[0].midi=1;
 assert.equal(selectedTarget(t,'lead',0).event.midi,69);
 assert.equal(selectedTarget(t,'upper',299.999).status,'rest');
 assert.equal(selectedTarget(t,'upper',300).event.midi,72);
 assert.equal(selectedTarget(t,'upper',600).event.midi,69);
 assert.equal(selectedTarget(t,'lead',600).event.midi,72); // crossing
 assert.equal(selectedTarget(t,'upper',1200).event.midi,71); // unison retains ID
 assert.equal(selectedTarget(t,'upper',1200).partId,'upper');
 assert.equal(selectedTarget(t,'upper',1800).status,'unknown');
 assert.equal(selectedTarget(t,'upper',2100).status,'unknown'); // uncovered
 assert.equal(selectedTarget(t,'missing',200).status,'unavailable-part');
 assert.equal(selectedTarget(t,'upper',2400).status,'outside');
 assert.equal(phraseAt(t,1199.9).id,'p0');assert.equal(phraseAt(t,1200),null);assert.equal(phraseAt(t,1500).id,'p1');
 for(const events of [[note(0,100,69),note(99,120,70)],[note(0,2500,69)],[note(1,1,69)],[note(0,1,NaN)],[{...gap(0,1,'rest'),midi:69}]])
  assert.throws(()=>createSongTimeline({durationMs:2400,parts:[{id:'x',label:'x',events}]}),TypeError);
 assert.throws(()=>createSongTimeline({durationMs:1,parts:[{id:'a',label:'a',events:[]},{id:'a',label:'b',events:[]}]}),TypeError);
 assert.throws(()=>createTransportAnchor({contextStartSec:0,clipStartMs:1,clipEndMs:0}));
 assert.throws(()=>createTransportAnchor({contextStartSec:0,clipStartMs:0,clipEndMs:1,rate:0}));
 let clockCases=0;
 for(const rate of [.5,.75,1,1.25,1.5])for(const origin of [.01,7.3,100.1])for(const clipStartMs of [0,305.5,1100]){
  const clipEndMs=clipStartMs+777.25,len=clipEndMs-clipStartMs;
  const a=createTransportAnchor({contextStartSec:origin,clipStartMs,clipEndMs,rate,loop:true});
  assert.equal(songPosition(a,origin-.0001).status,'not-started');
  for(let pass=0;pass<=9;pass++)for(const offset of [0,.1,5.5,len/2,len-.1]){
   const p=songPosition(a,origin+(pass*len+offset)/1000/rate);
   assert.equal(p.pass,pass);
   assert(Math.abs(p.songMs-(clipStartMs+offset))<1e-6);clockCases++;
  }
  const b=createTransportAnchor({contextStartSec:origin,clipStartMs,clipEndMs,rate});
  assert.equal(songPosition(b,origin+len/1000/rate).status,'ended');
  assert.equal(songPosition(b,origin+(len-.1)/1000/rate).status,'playing');
 }
 assert.equal(songPosition(createTransportAnchor({contextStartSec:0,clipStartMs:0,clipEndMs:1,loop:true}),Number.MAX_VALUE).status,'unknown');
 const supported={timeSupported:true,inputSupported:true,sourceSupported:true};
 const hz=m=>440*2**((m-69)/12);
 // The lead's pitch at the crossing is 300 cents above selected upper.
 const c=observeSelectedPitch(t,'upper',700,{hz:hz(72),...supported});
 assert.equal(c.partId,'upper');assert(Math.abs(c.cents-300)<1e-8);
 const d=observeSelectedPitch(t,'lead',700,{hz:hz(69),...supported});
 assert(Math.abs(d.cents+300)<1e-8);
 for(const ms of [150,1950,2200])assert.notEqual(observeSelectedPitch(t,'upper',ms,{hz:440,...supported}).status,'observed');
 assert.equal(observeSelectedPitch(t,'upper',700,{hz:440,...supported,timeSupported:false}).status,'timing-held');
 assert.equal(observeSelectedPitch(t,'upper',700,{hz:440,...supported,sourceSupported:false}).status,'source-held');
 assert.equal(observeSelectedPitch(t,'upper',700,{hz:440,...supported,inputSupported:false}).status,'pitch-held');
 assert.equal(observeSelectedPitch(t,'upper',700,{hz:440}).status,'timing-held');
 assert.equal(observeSelectedPitch(t,'upper',700,{hz:NaN,...supported}).status,'pitch-held');
 assert.equal(observeSelectedPitch(t,'upper',700,{hz:440,...supported}).cents,0);
 assert.equal(observeSelectedPitch(t,'upper',1500,{hz:hz(71),...supported}).partId,'upper');
 const {createManualTimeline,noteName}=await import('../song-practice/manual-timeline.mjs');
 const manual=createManualTimeline(1500),add=(partId,start,end,midi,kind='note')=>manual.addEvent({partId,start,end,midi,kind});
 assert.equal(noteName(0),'C-1');assert.equal(noteName(69),'A4');assert.equal(noteName(127),'G9');
 add('lead','0','.5','69');add('upper','0','.5','72');add('lead','.5','1','72');add('upper','.5','1','69');
 add('lower','1','1.5','','rest');manual.select('upper');
 assert.equal(manual.at(500).target.event.midi,69);assert.equal(manual.at(500).target.partId,'upper');
 manual.addPhrase({start:'0',end:'.5',label:'区間１'});manual.addPhrase({start:'.5',end:'1',label:'区間２'});
 assert.equal(manual.at(499.9).phrase.label,'区間１');assert.equal(manual.at(500).phrase.label,'区間２');
 assert.equal(manual.at(1000).target.status,'unknown');
 const prior=manual.timeline;
 for(const fn of [()=>add('lead','.1','.7','70'),()=>add('lead','1','1.501','0'),()=>add('lead','1e0','1.5','69'),()=>add('lead','1','1.5','128'),()=>manual.select('bad'),()=>manual.addPhrase({start:'.1',end:'.8',label:'overlap'})])assert.throws(fn);
 assert.equal(manual.timeline,prior);
 manual.select('lower');assert.equal(manual.at(1000).target.status,'rest');
 assert(manual.removeEvent('lower',1000,1500));assert.equal(manual.at(1000).target.status,'unknown');
 assert(!manual.removeEvent('lower',1000,1500));assert(manual.removePhrase(manual.timeline.phrases[0].id));
 assert.equal(manual.at(200).phrase,null);assert(manual.hasEntries);
 const {makeBasicDemoWave,populateBasicDemo,BASIC_DEMO}=await import('../song-practice/basic-demo.mjs');
 const {readLocalWaveInfo}=await import('../song-practice/local-assets.mjs');
 const demo=createManualTimeline(BASIC_DEMO.durationMs);populateBasicDemo(demo);
 for(const [part,hz,midi] of [['lead',220,57],['upper',440*2**((60-69)/12),60]]){
  const wave=makeBasicDemoWave(part),info=readLocalWaveInfo(wave),v=new DataView(wave);
  assert.equal(info.duration,8);assert.equal(info.channels,1);
  demo.select(part);
  for(const t of [0,500,3500,4500,7500]){
   assert.equal(demo.at(t).target.status,'rest');
   for(let i=0;i<100;i++)assert.equal(v.getInt16(44+(t*24+i)*2,true),0);
  }
  for(const t of [1250,5250]){
   assert.equal(demo.at(t).target.event.midi,midi);
   // Compare 0.5 sec of samples, independently derived pitch and amplitude.
   for(let i=0;i<12000;i++){
    const n=(t-1000-(t>5000?4000:0))*24+i;
    assert(Math.abs(v.getInt16(44+(t*24+i)*2,true)-32767*.12*Math.sin(2*Math.PI*hz*n/24000))<=.501);
   }
  }
 }
 demo.select('lower');assert.equal(demo.at(1500).target.status,'unknown');
 const {createCaptureWindow,captureSongTime,createCaptureCollector}=await import('../song-practice/capture-window.mjs');
 let tested=0;
 for(const sampleRate of [8000,16000,44100,48000,96000])for(const clipStartMs of [0,123,12800])for(const duration of [1,321,15000]){
  const plan=createCaptureWindow({sampleRate,contextStartFrame:173,clipStartMs,clipEndMs:clipStartMs+duration});
  assert.equal(captureSongTime(plan,172),null);assert.equal(captureSongTime(plan,173),clipStartMs);
  assert.equal(captureSongTime(plan,plan.endFrame),null);
  const c=createCaptureCollector(plan);
  let i=0;while(i<plan.frames){const n=Math.min(2048,plan.frames-i);assert(c.push({frame:173+i,samples:new Float32Array(n).fill(.125)}));i+=n}
  const result=c.finish();assert.equal(result.pcm.length,plan.frames);assert(result.pcm.every(v=>v===.125));assert.equal(c.finish(),null);tested++;
 }
 const plan=createCaptureWindow({sampleRate:48000,contextStartFrame:33,clipStartMs:100,clipEndMs:200});
 for(const bad of [{frame:32,samples:new Float32Array(1)},{frame:34,samples:new Float32Array(1)},{frame:33,samples:new Float32Array(2049)},{frame:33,samples:new Float32Array([NaN])}]){
  const c=createCaptureCollector(plan);assert(!c.push(bad));assert.equal(c.finish(),null);assert(c.fault);
 }
 const incomplete=createCaptureCollector(plan);assert(incomplete.push({frame:33,samples:new Float32Array(50)}));assert.equal(incomplete.finish(),null);assert.equal(incomplete.fault,'incomplete-capture');
 assert.throws(()=>createCaptureWindow({sampleRate:48000,contextStartFrame:33,clipStartMs:0,clipEndMs:15001}));
 // Raw YIN math shared by source parity, before the basic app's tracking
 // filter; no change to basic recording or stronger claims for song capture.
 const fs=require('node:fs'),path=require('node:path'),html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8'),
   start=html.indexOf('function yinWindow('),end=html.indexOf('\n',html.indexOf('\nfunction yin(',start)+1),
   source=html.slice(start,end),mod=fs.readFileSync(path.join(__dirname,'../song-practice/live-pitch.mjs'),'utf8');
 assert.equal(mod.slice(mod.indexOf('function yinWindow(')).trim(),source.replace('function yin(x,sr)','export function estimateLivePitch(x,sr,gate=.005)').replace("+$('sens').value",'gate').trim());
 const {estimateLivePitch}=await import('../song-practice/live-pitch.mjs');
 for(const rate of [44100,48000,96000])for(const f of [110,220,440]){
  const pcm=new Float32Array(rate>64000?16384:8192);for(let i=0;i<pcm.length;i++)pcm[i]=.15*Math.sin(2*Math.PI*f*i/rate);
  const legacy=new Function('$',source+';return yin;')(()=>({value:.005}));
  const r=estimateLivePitch(pcm,rate);assert.deepEqual(r,legacy(pcm,rate));assert(r&&r.q>.95&&Math.abs(1200*Math.log2(r.f/f))<10);
  assert.equal(estimateLivePitch(new Float32Array(pcm.length),rate),null);
 }
 assert.equal(tested,45);
 const {readMidiReference,clipMidiLane}=await import('../song-practice/midi-reference.mjs');
 const smf=(tracks,format=tracks.length===1?0:1,division=480)=>{
  const h=Buffer.alloc(14);h.write('MThd');h.writeUInt32BE(6,4);h.writeUInt16BE(format,8);h.writeUInt16BE(tracks.length,10);h.writeUInt16BE(division,12);
  const parts=[h];for(const t of tracks){const b=Buffer.alloc(8);b.write('MTrk');b.writeUInt32BE(t.length,4);parts.push(b,Buffer.from(t))}
  const x=Buffer.concat(parts);return x.buffer.slice(x.byteOffset,x.byteOffset+x.byteLength);
 };
 const endTrack=[0,255,47,0];
 const tempo=[0,255,81,3,7,161,32,0x83,0x60,255,81,3,15,66,64,...endTrack]; // 500k -> 1M at tick480
 const single=[0,0x90,57,100,0x83,0x60,57,0,0,0x90,60,100,0x83,0x60,0x80,60,0,...endTrack];
 const poly=[0,0x91,57,100,0,60,100,0x83,0x60,57,0,0,60,0,...endTrack];
 const midi=readMidiReference(smf([tempo,single,poly]));
 assert.equal(midi.ppq,480);assert.equal(midi.lanes[0].id,'1:0');assert.equal(midi.lanes[0].status,'monophonic');
 assert.equal(midi.lanes[1].status,'polyphonic');
 assert.deepEqual(clipMidiLane(midi,'1:0',250,1000),[{startMs:0,endMs:250,kind:'note',midi:57},{startMs:250,endMs:1000,kind:'note',midi:60}]);
 assert.throws(()=>clipMidiLane(midi,'2:1',0,1000),/1つの音/);assert.throws(()=>clipMidiLane(midi,'1:0',2000,1000),/ありません/);
 assert.throws(()=>readMidiReference(smf([single],2)));
 assert.throws(()=>readMidiReference(smf([single],0,0xe728)));
 assert.throws(()=>readMidiReference(smf([single.slice(0,-1)])));
 assert.throws(()=>readMidiReference(smf([[0x81,0x81,0x81,0x81,0,...endTrack]])));
 assert.throws(()=>readMidiReference(smf([[0,57,100,...endTrack]])));
 assert.throws(()=>readMidiReference(smf([tempo,[0,255,81,3,7,0,0,...endTrack],single])));
 const odd=readMidiReference(smf([[0,0x90,57,100,0,57,100,0x83,0x60,57,0,...endTrack]]));
 assert.equal(odd.lanes[0].status,'ambiguous');
 const unclosed=readMidiReference(smf([[0,0x90,57,100,...endTrack]]));assert.equal(unclosed.lanes[0].status,'ambiguous');
 const perc=readMidiReference(smf([[0,0x99,35,100,0x83,0x60,35,0,...endTrack]]));assert.equal(perc.lanes[0].status,'percussion');
 const editable=createManualTimeline(1500);editable.addEvent({partId:'lower',start:'0',end:'1',kind:'note',midi:'48'});
 editable.replacePartEvents('lead',clipMidiLane(midi,'1:0',0,1500));
 assert.equal(editable.at(500).target.event.midi,60);assert.equal(editable.timeline.parts[2].events.length,1);
 const beforeBad=editable.timeline;
 assert.throws(()=>editable.replacePartEvents('lead',[{startMs:0,endMs:2000,kind:'note',midi:57}]));
 assert.equal(editable.timeline,beforeBad);
 const {readPhraseReference,clipPhraseReference}=await import('../song-practice/phrase-reference.mjs');
 const bytes=text=>new TextEncoder().encode(text).buffer;
 const lrc=readPhraseReference(bytes('[ar:fixture]\n[00:01.00]区間A\n[00:02.00][00:04.00]区間B\n[00:03.00]\n[offset:+100]'),'lrc');
 assert.deepEqual(lrc.rows,[{startMs:1100,endMs:2100,label:'区間A'},{startMs:2100,endMs:3100,label:'区間B'},{startMs:3100,endMs:4100,label:''},{startMs:4100,endMs:null,label:'区間B'}]);
 assert.deepEqual(clipPhraseReference(lrc,1500,3000),{phrases:[{startMs:0,endMs:600,label:'区間A'},{startMs:600,endMs:1600,label:'区間B'},{startMs:2600,endMs:3000,label:'区間B'}],indefinite:true});
 const srt=readPhraseReference(bytes('1\r\n00:00:01,250 --> 00:00:02,000\r\n区間A\r\n\r\n2\r\n00:00:02,500 --> 00:00:03,000\r\n区間B'),'srt');
 assert.deepEqual(clipPhraseReference(srt,1500,2000),{phrases:[{startMs:0,endMs:500,label:'区間A'},{startMs:1000,endMs:1500,label:'区間B'}],indefinite:false});
 assert.throws(()=>readPhraseReference(bytes('[00:00.00]a\n[00:00]b'),'lrc'));
 assert.throws(()=>readPhraseReference(bytes('[00:61]a'),'lrc'));
 assert.throws(()=>readPhraseReference(bytes('[00:01]a\nuntimed'),'lrc'));
 assert.throws(()=>readPhraseReference(bytes('[00:00]a<00:01.00>b'),'lrc'));
 assert.throws(()=>readPhraseReference(bytes('1\n00:00:01,000 --> 00:00:02,000\na\n\n2\n00:00:01,500 --> 00:00:03,000\nb'),'srt'));
 assert.throws(()=>readPhraseReference(new Uint8Array([0xff]).buffer,'lrc'));
 assert.throws(()=>clipPhraseReference(srt,5000,1000));
 const phraseEdit=createManualTimeline(2000);phraseEdit.addEvent({partId:'lead',start:'0',end:'1',kind:'note',midi:'57'});
 phraseEdit.replacePhrases(clipPhraseReference(srt,1500,2000).phrases);
 assert.equal(phraseEdit.at(0).phrase.label,'区間A');assert.equal(phraseEdit.at(750).phrase,null);assert.equal(phraseEdit.at(1000).phrase.label,'区間B');assert.equal(phraseEdit.at(0).target.event.midi,57);
 const prevPh=phraseEdit.timeline;assert.throws(()=>phraseEdit.replacePhrases([{startMs:0,endMs:1,label:'x'},{startMs:0,endMs:2,label:'y'}]));assert.equal(phraseEdit.timeline,prevPh);
 const {sameTakeReference,takeMatchesView,sameArchiveSection,sameArchivePractice,externalSongLabel}=await import('../song-practice/take-reference.mjs');
 const takeRef={timeline:phraseEdit.timeline,part:'lead',offsetMs:32,range:{clipStartMs:10,clipEndMs:1000},buffer:{sampleRate:48000}};
 assert(sameTakeReference(takeRef,{...takeRef,range:{...takeRef.range}}));
 assert.equal(externalSongLabel(' 数学曲A '),'数学曲A');assert.equal(externalSongLabel('   '),null);
 assert.equal(externalSongLabel('x'.repeat(80)),'x'.repeat(80));
 for(const bad of [null,12,'x'.repeat(81),'a\u0000b','a\nb','a\u007fb'])assert.throws(()=>externalSongLabel(bad));
 assert(!sameTakeReference({...takeRef,songLabel:'数学曲A'},takeRef));
 assert(!sameTakeReference({...takeRef,songLabel:'数学曲A'},{...takeRef,songLabel:'数学曲B'}));
 for(const changed of [{part:'upper'},{timeline:{...takeRef.timeline}},{offsetMs:33},{range:{clipStartMs:11,clipEndMs:1000}},{buffer:{sampleRate:44100}}])assert(!sameTakeReference(takeRef,{...takeRef,...changed}));
 assert(takeMatchesView(takeRef,{timeline:takeRef.timeline,part:takeRef.part,scope:takeRef.range}));
 assert(!takeMatchesView(takeRef,{timeline:takeRef.timeline,part:takeRef.part,scope:null}));
 const {shiftTraceForDisplay}=await import('../song-practice/trace-offset.mjs');
 const original=[{ms:100,hz:220,midi:57},{ms:500,hz:221,midi:57.08},{ms:900,hz:219,midi:56.92}];
 const range={clipStartMs:0,clipEndMs:1000};
 assert.deepEqual(shiftTraceForDisplay(original,-200,range),[{ms:300,hz:221,midi:57.08},{ms:700,hz:219,midi:56.92}]);
 assert.deepEqual(shiftTraceForDisplay(original,300,range),[{ms:400,hz:220,midi:57},{ms:800,hz:221,midi:57.08}]);
 assert.equal(original[0].ms,100);assert.deepEqual(shiftTraceForDisplay(original,0,range),original);
 assert.throws(()=>shiftTraceForDisplay(original,2500,range));
 const {serializeReference,readReferenceBackup,referenceBackupMatches}=await import('../song-practice/reference-backup.mjs');
 const backupCtx={kind:'external',offsetMs:32000,durationMs:2000},backupText=serializeReference({...backupCtx,timeline:phraseEdit.timeline,selectedPart:'upper'});
 const rBackup=readReferenceBackup(bytes(backupText));assert(referenceBackupMatches(rBackup,backupCtx));
 const windowCtx={kind:'local-window',offsetMs:62000,durationMs:2000},windowText=serializeReference({...windowCtx,timeline:phraseEdit.timeline,selectedPart:'upper'});
 const windowRef=readReferenceBackup(bytes(windowText));assert(referenceBackupMatches(windowRef,windowCtx));
 assert(!referenceBackupMatches(windowRef,{...windowCtx,offsetMs:63000}));assert(!referenceBackupMatches(windowRef,{...windowCtx,kind:'external'}));
 for(const change of [{offsetMs:62001},{offsetMs:3599000},{kind:'local'}])assert.throws(()=>serializeReference({...windowCtx,...change,timeline:phraseEdit.timeline,selectedPart:'upper'}));
 assert(!referenceBackupMatches(rBackup,{...backupCtx,offsetMs:32001}));assert(!referenceBackupMatches(rBackup,{...backupCtx,kind:'local',offsetMs:0}));
 const dest=createManualTimeline(2000);dest.addEvent({partId:'lower',start:'0',end:'1',kind:'note',midi:'48'});dest.restoreReference(rBackup.timeline,rBackup.selectedPart);
 assert.equal(dest.selected,'upper');assert.equal(dest.timeline.parts[0].events[0].midi,57);assert.equal(dest.timeline.parts[2].events.length,0);assert.equal(dest.at(1000).phrase.label,'区間B');
 const restored=dest.timeline;assert.throws(()=>dest.restoreReference({...rBackup.timeline,durationMs:1000},'upper'));assert.equal(dest.timeline,restored);
 const rawBackup=JSON.parse(backupText);
 for(const alter of [x=>x.schema='bad',x=>x.offsetMs=-1,x=>x.parts[0].events[0].midi=128,x=>x.parts[0].events[0].endMs=2001,x=>x.parts.push(x.parts[0]),x=>x.phrases[0].label=' ',x=>x.recording='unexpected']){
  const bad=structuredClone(rawBackup);alter(bad);assert.throws(()=>readReferenceBackup(bytes(JSON.stringify(bad))));
 }
 assert.equal(Object.hasOwn(rawBackup,'recording'),false);assert.equal(Object.hasOwn(rawBackup,'audio'),false);
 const {encodeTakeWave}=await import('../song-practice/take-wave.mjs');
 const wavePCM=new Float32Array([-2,-1,-.5,0,.5,1,2,1/32768,-1/32768]), beforeWave=wavePCM.slice();
 for(const rate of [8000,44100,48000,96000]){
  const wav=Buffer.from(encodeTakeWave(wavePCM,rate));
  assert.equal(wav.toString('ascii',0,4),'RIFF');assert.equal(wav.readUInt32LE(4),wav.length-8);
  assert.equal(wav.toString('ascii',8,16),'WAVEfmt ');assert.equal(wav.readUInt32LE(16),16);
  assert.equal(wav.readUInt16LE(20),1);assert.equal(wav.readUInt16LE(22),1);assert.equal(wav.readUInt32LE(24),rate);
  assert.equal(wav.readUInt32LE(28),rate*2);assert.equal(wav.readUInt16LE(32),2);assert.equal(wav.readUInt16LE(34),16);
  assert.equal(wav.toString('ascii',36,40),'data');assert.equal(wav.readUInt32LE(40),wavePCM.length*2);
  assert.deepEqual(Array.from(wavePCM,(_,i)=>wav.readInt16LE(44+i*2)),[-32768,-32768,-16384,0,16384,32767,32767,1,-1]);
 }
 assert.deepEqual(wavePCM,beforeWave);
 assert.equal(encodeTakeWave(new Float32Array(96000*15),96000).byteLength,44+2*96000*15);
 for(const [pcm,rate] of [[new Float32Array(0),48000],[new Float32Array(8000*15+1),8000],[new Float32Array([NaN]),48000],[new Float32Array([Infinity]),48000],[wavePCM,7999],[wavePCM,96001]])assert.throws(()=>encodeTakeWave(pcm,rate));
 const {validateTakeMetadata,archiveFavoriteSequence}=await import('../song-practice/take-store.mjs');
 const {validateExpressionGoal,sameExpressionGoal,nextExpressionGoal,reflectionGoalDraft}=await import('../song-practice/expression-goal.mjs');
 const {validateReflection,makeReflection,sameReflection}=await import('../song-practice/self-review.mjs');
 const reflectionA={good:'数学の観察A',next:'次の条件A',updatedAt:1002},reflectionB={good:'',next:'次の条件B',updatedAt:1003};
 assert.deepEqual(validateReflection(reflectionA),reflectionA);assert(Object.isFrozen(validateReflection(reflectionA)));
 assert.deepEqual(makeReflection(' 数学の観察A ',' 次の条件A ',1002),reflectionA);
 assert.equal(makeReflection(' ','',1002),null);assert(sameReflection(null,undefined));assert(!sameReflection(reflectionA,null));
 assert(sameReflection(reflectionA,{...reflectionA}));assert(!sameReflection(reflectionA,reflectionB));assert(!sameReflection(reflectionA,{...reflectionA,updatedAt:1004}));
 for(const bad of [{good:'a'.repeat(161)},{next:'x\u0000y'},{good:'',next:''},{good:' untrimmed'},{updatedAt:-1},{extra:true}])assert.throws(()=>validateReflection({...reflectionA,...bad}));

 const goalA={id:'00000000-0000-4000-8000-000000000001',text:'数学の目標A',createdAt:1000},goalB={...goalA,id:'00000000-0000-4000-8000-000000000002',text:'数学の目標B',createdAt:1001};
 assert.deepEqual(validateExpressionGoal(goalA),goalA);assert(Object.isFrozen(validateExpressionGoal(goalA)));
 assert(sameExpressionGoal(goalA,{...goalA}));assert(!sameExpressionGoal(goalA,goalB));assert(!sameExpressionGoal(goalA,{...goalA,text:goalB.text}));
 assert(sameExpressionGoal(undefined,null));assert(!sameExpressionGoal(goalA,undefined));
 assert.equal(reflectionGoalDraft('表現を変えて試す'),'表現を変えて試す');
 assert.equal(reflectionGoalDraft('x'.repeat(120)),'x'.repeat(120));
 for(const text of ['',null,123,' 前後 ','改行\nを含む','x'.repeat(121),'x'.repeat(160)])assert.equal(reflectionGoalDraft(text),null);

 assert.deepEqual(nextExpressionGoal(' 数学の目標A ',goalA,()=>assert.fail('unnecessary version')),goalA);
 assert.deepEqual(nextExpressionGoal(goalB.text,goalA,()=>({id:goalB.id,createdAt:goalB.createdAt})),goalB);
 assert.equal(nextExpressionGoal('  ',goalA,()=>assert.fail('no goal does not need a version')),null);
 for(const bad of [{id:'invalid'},{text:'  '},{text:'a'.repeat(121)},{text:'a\u0000b'},{createdAt:-1},{extra:true}])assert.throws(()=>validateExpressionGoal({...goalA,...bad}));
 const archiveA={schema:'vocal-analyzer-song-take-v1',reference:'snapshot',part:'lead',offsetMs:1000,startMs:0,endMs:1000,sampleRate:48000,goal:goalA};
 assert(sameArchivePractice(archiveA,{...archiveA,label:'別名',favorite:true}));
 const namedArchive={...archiveA,songLabel:'数学曲A'};
 assert(sameArchiveSection(namedArchive,{...namedArchive,goal:goalB}));
 assert(!sameArchiveSection(namedArchive,archiveA));assert(!sameArchivePractice(namedArchive,archiveA));
 assert(!sameArchiveSection(namedArchive,{...namedArchive,songLabel:'数学曲B'}));
 assert(sameArchiveSection(archiveA,{...archiveA,goal:goalB,sampleRate:44100}));
 for(const change of [{reference:'other'},{part:'upper'},{offsetMs:0},{startMs:1},{endMs:999},{schema:'unknown'}])assert(!sameArchiveSection(archiveA,{...archiveA,...change}));
 for(const change of [{reference:'other'},{part:'upper'},{offsetMs:0},{startMs:1},{endMs:999},{sampleRate:44100},{goal:goalB},{goal:undefined},{schema:'unknown'}])assert(!sameArchivePractice(archiveA,{...archiveA,...change}));
 const archiveGuide={...archiveA,schema:'vocal-analyzer-song-guide-take-v1',channelCount:1,referenceLeadMs:200,playbackVolumes:[{id:'mix',volume:70}]};
 assert(sameArchivePractice(archiveGuide,{...archiveGuide,playbackVolumes:[{id:'mix',volume:70}]}));
 assert(!sameArchivePractice(archiveA,archiveGuide));assert(!sameArchiveSection(archiveA,archiveGuide));assert(sameArchiveSection(archiveGuide,{...archiveGuide,playbackVolumes:[{id:'mix',volume:60}]}));
 for(const change of [{channelCount:2},{referenceLeadMs:199},{playbackVolumes:[{id:'mix',volume:60}]},{playbackVolumes:[{id:'vocal',volume:70}]}])assert(!sameArchivePractice(archiveGuide,{...archiveGuide,...change}));
 assert(sameTakeReference({...takeRef,goal:goalA},{...takeRef,goal:goalA}));assert(!sameTakeReference({...takeRef,goal:goalA},{...takeRef,goal:goalB}));

 const takeMeta={schema:'vocal-analyzer-song-take-v1',id:'00000000-0000-4000-8000-000000000001',recordedAt:1234,label:'数学テスト',
  part:'upper',offsetMs:32000,startMs:0,endMs:2000,sampleRate:48000,frames:96000,reference:backupText};
 assert.deepEqual(validateTakeMetadata(takeMeta),takeMeta);
 const namedTake={...takeMeta,songLabel:'数学曲A'};assert.deepEqual(validateTakeMetadata(namedTake),namedTake);
 for(const bad of [null,12,'',' ', ' 数学曲A','数学曲A ','x'.repeat(81),'a\u0000b'])assert.throws(()=>validateTakeMetadata({...takeMeta,songLabel:bad}));
 assert.throws(()=>validateTakeMetadata({...namedTake,offsetMs:62000,reference:windowText}));
 const earlierFavorite={...takeMeta,favorite:true},laterFavorite={...takeMeta,
  id:'00000000-0000-4000-8000-000000000003',offsetMs:34000,favorite:true,reference:serializeReference({...backupCtx,offsetMs:34000,timeline:phraseEdit.timeline,selectedPart:'upper'})};
 assert.deepEqual(archiveFavoriteSequence([laterFavorite,earlierFavorite]),[earlierFavorite,laterFavorite]);
 const namedEarlier={...earlierFavorite,songLabel:'数学曲A'},namedLater={...laterFavorite,songLabel:'数学曲A'};
 assert.deepEqual(archiveFavoriteSequence([namedLater,namedEarlier]),[namedEarlier,namedLater]);
 assert.throws(()=>archiveFavoriteSequence([namedEarlier,laterFavorite]),/曲名/);
 assert.throws(()=>archiveFavoriteSequence([namedEarlier,{...namedLater,songLabel:'数学曲B'}]),/曲名/);
 const overlapFavorite={...laterFavorite,offsetMs:33999,reference:serializeReference({...backupCtx,offsetMs:33999,timeline:phraseEdit.timeline,selectedPart:'upper'})};
 for(const val of [[],[earlierFavorite],[earlierFavorite,earlierFavorite],[earlierFavorite,{...laterFavorite,favorite:false}],
  [earlierFavorite,overlapFavorite],[earlierFavorite,{...laterFavorite,part:'lead',reference:serializeReference({...backupCtx,offsetMs:34000,timeline:phraseEdit.timeline,selectedPart:'lead'})}],
  [earlierFavorite,{...laterFavorite,offsetMs:62000,reference:windowText}]]){
  assert.throws(()=>archiveFavoriteSequence(val));
 }
 assert.deepEqual(validateTakeMetadata({...takeMeta,goal:goalA,reflection:reflectionA}).reflection,reflectionA);assert.throws(()=>validateTakeMetadata({...takeMeta,reflection:null}));
 assert.deepEqual(validateTakeMetadata({...takeMeta,goal:goalA}).goal,goalA);assert.throws(()=>validateTakeMetadata({...takeMeta,goal:{...goalA,extra:true}}));
 assert.equal(validateTakeMetadata({...takeMeta,offsetMs:62000,reference:windowText}).offsetMs,62000);
 for(const change of [{label:' '},{part:'lead'},{offsetMs:32001},{endMs:2001},{frames:95999},{sampleRate:8000},{reference:'{}'},{id:'bad'}])assert.throws(()=>validateTakeMetadata({...takeMeta,...change}));
 const {analyzeRecordedPitch}=await import('../song-practice/recorded-pitch.mjs');
 const {stableNoteCandidates,referenceSampleWindow}=await import('../song-practice/reference-candidates.mjs');
 const refWindow=(end,offset=0)=>({sampleStartMs:offset,clipStartMs:offset,clipEndMs:offset+end});
 const offlineSource=html.slice(html.indexOf('function centeredCandidates('),html.indexOf('// BEGIN INPUT SUPPORT'));
 const recordedSource=fs.readFileSync(path.join(__dirname,'../song-practice/recorded-pitch.mjs'),'utf8');
 assert.equal(recordedSource.slice(recordedSource.indexOf('function centeredCandidates('),recordedSource.indexOf('export const RECORDED_PITCH_METHOD')).trim(),offlineSource.trim());
 for(const rate of [8000,44100,48000,96000])for(const f of [65.4,220,440,880]){
  const pcm=Float32Array.from({length:rate},(_,i)=>.12*Math.sin(2*Math.PI*f*i/rate)),copy=pcm.slice(),v=analyzeRecordedPitch(pcm,rate);
  assert.equal(v.rows.length,100);assert.equal(Object.values(v.counts).reduce((a,b)=>a+b,0),100);
  assert.ok(v.counts.detected>=94&&v.counts.edge>=2);
  assert.ok(v.rows.filter(p=>p.hz).every(p=>Math.abs(1200*Math.log2(p.hz/f))<15));
  assert.deepEqual(pcm,copy);assert.ok(v.rows.every((p,i)=>p.ms>=0&&p.ms<v.durationMs&&(i===0||p.ms>v.rows[i-1].ms)));
  const candidate=stableNoteCandidates(v,refWindow(1000,6000));
  assert.equal(candidate.length,1);assert.equal(candidate[0].midi,Math.round(69+12*Math.log2(f/440)));
  assert.ok(candidate[0].startMs>6000&&candidate[0].startMs<=6050&&candidate[0].endMs<7000&&candidate[0].endMs>=6950);

 }
 const rate=48000,signal=Float32Array.from({length:rate*2},(_,i)=>i<rate*.5?.12*Math.sin(2*Math.PI*220*i/rate):i>rate*1.5?.12*Math.sin(2*Math.PI*330*i/rate):0);
 const g=analyzeRecordedPitch(signal,rate);
 assert.equal(g.rows.filter(p=>p.ms>600&&p.ms<1400&&p.hz).length,0);assert.ok(g.counts.below_gate>90);
 const separated=stableNoteCandidates(g,refWindow(2000));
 assert.deepEqual(separated.map(e=>e.midi),[57,64]);assert.ok(separated[0].endMs<=550&&separated[1].startMs>=1450);

 for(const pcm of [new Float32Array(rate),new Float32Array(rate).fill(.125),Float32Array.from({length:rate},(_,i)=>.0005*Math.sin(2*Math.PI*220*i/rate))]){
  const r=analyzeRecordedPitch(pcm,rate);assert.equal(r.counts.detected,0);assert.ok(r.counts.below_gate>90);assert.deepEqual(stableNoteCandidates(r,refWindow(1000)),[]);
 }
 let seed=1;const noise=Float32Array.from({length:rate},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed/4294967296-.5)*.2});
 const noiseResult=analyzeRecordedPitch(noise,rate);assert.equal(noiseResult.counts.detected,0);assert.deepEqual(stableNoteCandidates(noiseResult,refWindow(1000)),[]);
 const harmonic=Float32Array.from({length:rate},(_,i)=>.03*Math.sin(2*Math.PI*110*i/rate)+.12*Math.sin(2*Math.PI*220*i/rate)+.02*Math.sin(2*Math.PI*330*i/rate));
 const h=analyzeRecordedPitch(harmonic,rate);assert.ok(h.counts.detected>90);assert.ok(h.rows.filter(p=>p.hz).every(p=>Math.abs(1200*Math.log2(p.hz/110))<15));
 for(const [pcm,sr] of [[new Float32Array([NaN]),rate],[new Float32Array(0),rate],[new Float32Array(120001),8000],[new Float32Array(2),7999]])assert.throws(()=>analyzeRecordedPitch(pcm,sr));
 assert.deepEqual(stableNoteCandidates(h,refWindow(1000)).map(e=>e.midi),[45]);
 const offGrid=Float32Array.from({length:rate},(_,i)=>.12*Math.sin(2*Math.PI*440*2**(.45/12)*i/rate));
 assert.deepEqual(stableNoteCandidates(analyzeRecordedPitch(offGrid,rate),refWindow(1000)),[]);
 const short=Float32Array.from({length:rate},(_,i)=>i<rate*.12?.12*Math.sin(2*Math.PI*220*i/rate):0);
 assert.deepEqual(stableNoteCandidates(analyzeRecordedPitch(short,rate),refWindow(1000)),[]);
 let phase=0;const cycling=Float32Array.from({length:rate},(_,i)=>{phase+=2*Math.PI*440*2**(.6*Math.sin(2*Math.PI*5*i/rate)/12)/rate;return .12*Math.sin(phase)});
 assert.deepEqual(stableNoteCandidates(analyzeRecordedPitch(cycling,rate),refWindow(1000)),[]);
 // Exact support gaps must split, not be converted to rests or bridged.
 const mock={method:'centered-frame-observation-v1',durationMs:1000,hopMs:10,rows:Array.from({length:100},(_,i)=>i===50?{ms:i*10,hz:null,reason:'uncertain'}:{ms:i*10,hz:220,reason:'detected'})};
 assert.deepEqual(stableNoteCandidates(mock,refWindow(1000)),[{startMs:0,endMs:490,kind:'note',midi:57},{startMs:510,endMs:990,kind:'note',midi:57}]);
 for(const alter of [x=>x.rows[1].ms=0,x=>x.rows[1].hz=NaN,x=>x.rows[50].hz=220,x=>x.hopMs=100,x=>x.method='other']){const bad=structuredClone(mock);alter(bad);assert.throws(()=>stableNoteCandidates(bad,refWindow(1000)))}
 const stereo=[new Float32Array(44100*2).fill(.25),Float32Array.from({length:44100*2},(_,i)=>Math.sin(i*.03)*.1)];
 const win=referenceSampleWindow({sampleRate:44100,length:88200,numberOfChannels:2,getChannelData:c=>stereo[c]},1,{clipStartMs:123,clipEndMs:999});
 assert.deepEqual(win.pcm,stereo[1].slice(Math.ceil(123*44.1),Math.floor(999*44.1)));assert.ok(win.sampleStartMs>=123);
 assert.throws(()=>referenceSampleWindow({sampleRate:44100,length:88200,numberOfChannels:2,getChannelData:c=>stereo[c]},2,{clipStartMs:123,clipEndMs:999}));
 const destNotes=createManualTimeline(2000);destNotes.addEvent({partId:'upper',start:'0',end:'.5',kind:'rest',midi:''});
 destNotes.addEvent({partId:'lead',start:'0',end:'1',kind:'note',midi:'57'});
 destNotes.appendPartNotes('upper',[{startMs:500,endMs:1000,kind:'note',midi:64}]);
 const exactBefore=destNotes.timeline;assert.throws(()=>destNotes.appendPartNotes('upper',[{startMs:1000,endMs:1500,kind:'note',midi:64},{startMs:400,endMs:600,kind:'note',midi:60}]));
 assert.equal(destNotes.timeline,exactBefore);assert.equal(destNotes.at(100).target.event.midi,57);destNotes.select('upper');assert.equal(destNotes.at(300).target.status,'rest');assert.equal(destNotes.at(600).target.event.midi,64);
 const {recordedClip,clipAround}=await import('../song-practice/recorded-clip.mjs');
 assert.deepEqual(recordedClip('0.250','1.125',2000),{clipStartMs:250,clipEndMs:1125});
 assert.deepEqual(clipAround(0,2000),{clipStartMs:0,clipEndMs:1000});
 assert.deepEqual(clipAround(.5,2000),{clipStartMs:500,clipEndMs:1500});
 assert.deepEqual(clipAround(1,1999.99),{clipStartMs:999,clipEndMs:1999});
 assert.deepEqual(clipAround(.5,350),{clipStartMs:0,clipEndMs:350});
 for(const [a,b,d] of [['','1',2000],['0','2.001',2000],['1','1.04',2000],['.3','0.2',2000],['0.0001','1',2000],['0','0.05',49]])assert.throws(()=>recordedClip(a,b,d));
 const {measureCaptureLevel}=await import('../song-practice/capture-level.mjs');
 const zero=measureCaptureLevel(new Float32Array(128));assert.equal(zero.rms,0);assert.equal(zero.percent,0);
 for(const value of [.001,.01,.1,1,2]){
  const block=new Float32Array(128).fill(value),copy=block.slice(),level=measureCaptureLevel(block);
  assert.ok(Math.abs(level.rms-value)<1e-7&&Math.abs(level.peak-value)<1e-7);
  assert.ok(Math.abs(level.db-20*Math.log10(value))<1e-5);
  assert.ok(level.percent>=0&&level.percent<=100);assert.deepEqual(block,copy);
 }
 assert.throws(()=>measureCaptureLevel(new Float32Array([Infinity])));
 const {sameRecordedPitchTake,canOverlayRecordedPitch}=await import('../song-practice/recorded-comparison.mjs');
 const analysis={method:'centered-frame-observation-v1',durationMs:990,hopMs:10,rows:[{ms:0,hz:null},{ms:10,hz:220}]};
 const left={...takeRef,kind:'external',buffer:{sampleRate:48000,length:47520},analysis},right={...left,analysis:{...analysis,rows:[{ms:0,hz:330},{ms:10,hz:null}]}};
 assert(sameRecordedPitchTake(left,right));assert(canOverlayRecordedPitch(left,right));
 assert(!canOverlayRecordedPitch(left,left));assert(!sameRecordedPitchTake(left,{...right,kind:'demo'}));
 for(const changed of [{part:'lower'},{offsetMs:33},{timeline:{...left.timeline}},{range:{clipStartMs:20,clipEndMs:1010}},{buffer:{sampleRate:44100,length:47520}},{buffer:{sampleRate:48000,length:47521}},{analysis:{...analysis,method:'other'}},{analysis:{...analysis,hopMs:20}},{analysis:{...analysis,rows:[{ms:0},{ms:20}]}}])assert(!canOverlayRecordedPitch(left,{...right,...changed}));
 const {encodeTakeBackup,encodeGuideBackup,readTakeBackup,TAKE_BACKUP_MAX_BYTES}=await import('../song-practice/take-backup.mjs');
 const backupPCM=Float32Array.from({length:takeMeta.frames},(_,i)=>.12*Math.sin(2*Math.PI*220*i/takeMeta.sampleRate)),backupCopy=backupPCM.slice();
 const packed=encodeTakeBackup(takeMeta,backupPCM),unpacked=readTakeBackup(packed);
 assert.deepEqual(unpacked.metadata,takeMeta);assert.deepEqual(unpacked.pcm,backupPCM);assert.deepEqual(backupPCM,backupCopy);
 const namedPacked=encodeTakeBackup(namedTake,backupPCM),namedUnpacked=readTakeBackup(namedPacked);
 assert.deepEqual(namedUnpacked.metadata,namedTake);assert.deepEqual(namedUnpacked.pcm,backupPCM);
 assert.deepEqual(new Uint8Array(encodeTakeBackup(namedUnpacked.metadata,namedUnpacked.pcm)),new Uint8Array(namedPacked));
 assert.deepEqual(new Uint8Array(encodeTakeBackup(unpacked.metadata,unpacked.pcm)),new Uint8Array(packed));assert.ok(packed.byteLength<TAKE_BACKUP_MAX_BYTES);
 for(const malformed of [packed.slice(0,packed.byteLength-1),new ArrayBuffer(16),new ArrayBuffer(TAKE_BACKUP_MAX_BYTES+1)])assert.throws(()=>readTakeBackup(malformed));
 const badMagic=packed.slice(0);new Uint8Array(badMagic)[0]=0;assert.throws(()=>readTakeBackup(badMagic));
 const badLength=packed.slice(0);new DataView(badLength).setUint32(8,0xffffffff,true);assert.throws(()=>readTakeBackup(badLength));
 const badPCM=packed.slice(0);new DataView(badPCM).setFloat32(badPCM.byteLength-4,NaN,true);assert.throws(()=>readTakeBackup(badPCM));
 assert.throws(()=>encodeTakeBackup(takeMeta,new Float32Array(10)));
 assert.equal(validateTakeMetadata({...takeMeta,favorite:true}).favorite,true);
 assert.equal(validateTakeMetadata({...takeMeta,favorite:false}).favorite,false);
 assert.throws(()=>validateTakeMetadata({...takeMeta,favorite:'true'}));
 assert.equal(readTakeBackup(encodeTakeBackup({...takeMeta,favorite:true},backupPCM)).metadata.favorite,true);
 const reviewedStrict=readTakeBackup(encodeTakeBackup({...takeMeta,goal:goalA,reflection:reflectionA},backupPCM));assert.deepEqual(reviewedStrict.metadata.goal,goalA);assert.deepEqual(reviewedStrict.metadata.reflection,reflectionA);assert.deepEqual(reviewedStrict.pcm,backupPCM);
 assert(!sameTakeReference({...takeRef,captureMethod:'mediarecorder-approx-v1'},{...takeRef}));
 assert(!sameTakeReference({...takeRef,captureMethod:'mediarecorder-approx-v1'},{...takeRef,captureMethod:'mediarecorder-approx-v1'}));
 assert(!takeMatchesView({...takeRef,captureMethod:'mediarecorder-approx-v1'},{timeline:takeRef.timeline,part:takeRef.part,scope:takeRef.range}));
 const {validateGuideMetadata,GUIDE_TAKE_SCHEMA}=await import('../song-practice/take-store.mjs');
 const guideReference=serializeReference({kind:'demo',offsetMs:0,durationMs:phraseEdit.timeline.durationMs,timeline:phraseEdit.timeline,selectedPart:'upper'});
 const guideMeta={...takeMeta,schema:GUIDE_TAKE_SCHEMA,offsetMs:0,endMs:1000,frames:57600,channelCount:2,blobBytes:1024,referenceLeadMs:200,playbackVolumes:[{id:'vocal',volume:100},{id:'accompaniment',volume:0}],reference:guideReference};
 assert.equal(validateGuideMetadata({...guideMeta,offsetMs:62000,reference:windowText}).offsetMs,62000);
 assert.throws(()=>validateGuideMetadata({...guideMeta,offsetMs:63000,reference:windowText}));
 assert.deepEqual(validateGuideMetadata({...guideMeta,goal:goalB,reflection:reflectionB}).reflection,reflectionB);assert.throws(()=>validateGuideMetadata({...guideMeta,reflection:{...reflectionB,extra:'a'}}));
 assert.deepEqual(validateGuideMetadata({...guideMeta,goal:goalB}).goal,goalB);assert.throws(()=>validateGuideMetadata({...guideMeta,goal:null}));
 const checkedGuide=validateGuideMetadata(guideMeta);assert.equal(checkedGuide.frames,57600);assert.equal(checkedGuide.endMs,1000);
 assert.deepEqual(checkedGuide.playbackVolumes,[{id:'accompaniment',volume:0},{id:'vocal',volume:100}]);
 for(const bad of [{frames:48000},{channelCount:3},{reference:backupText},{blobBytes:2097153},{referenceLeadMs:0},{playbackVolumes:[{id:'mix',volume:100},{id:'vocal',volume:100}]}])assert.throws(()=>validateGuideMetadata({...guideMeta,...bad}));
 assert.throws(()=>validateTakeMetadata(guideMeta));assert.throws(()=>validateGuideMetadata({...guideMeta,songLabel:'数学曲A'}));
 // V1 deterministic bytes: retain the original wire format, not just round-trip.
 const legacyJSON=Buffer.from(JSON.stringify(validateTakeMetadata(takeMeta))),legacy=Buffer.alloc(12+legacyJSON.length+backupPCM.length*4);
 legacy.write('VATK0001');legacy.writeUInt32LE(legacyJSON.length,8);legacyJSON.copy(legacy,12);
 for(let i=0;i<backupPCM.length;i++)legacy.writeFloatLE(backupPCM[i],12+legacyJSON.length+4*i);
 assert.deepEqual(Buffer.from(packed),legacy);
 // V2 mathematical PCM and non-audio container signature fixture. No decode.
 const channels=[Float32Array.from({length:guideMeta.frames},(_,i)=>Math.sin(i*.01)*.1),
  Float32Array.from({length:guideMeta.frames},(_,i)=>Math.cos(i*.02)*.2)];
 const webmBytes=Uint8Array.from({length:guideMeta.blobBytes},(_,i)=>i%251);
 webmBytes.set([0x1a,0x45,0xdf,0xa3]);
 const blob=new Blob([webmBytes],{type:'audio/webm;codecs=opus'}),guidePacked=await encodeGuideBackup({...guideMeta,favorite:true},channels,blob);
 assert.equal(Buffer.from(guidePacked).subarray(0,8).toString(),'VATK0002');
 const guideUnpacked=readTakeBackup(guidePacked);
 assert.deepEqual(guideUnpacked.metadata,{...checkedGuide,favorite:true});assert.deepEqual(guideUnpacked.channels,channels);
 assert.equal(guideUnpacked.blob.type,blob.type);assert.deepEqual(new Uint8Array(await guideUnpacked.blob.arrayBuffer()),webmBytes);
 assert.deepEqual(new Uint8Array(await encodeGuideBackup(guideUnpacked.metadata,guideUnpacked.channels,guideUnpacked.blob)),new Uint8Array(guidePacked));
 const metaLen=new DataView(guidePacked).getUint32(8,true),pcmOffset=12+metaLen;
 const badGuidePCM=guidePacked.slice(0);new DataView(badGuidePCM).setFloat32(pcmOffset+guideMeta.frames*4,Infinity,true);
 const badGuideBlob=guidePacked.slice(0);new Uint8Array(badGuideBlob)[pcmOffset+guideMeta.frames*8]=0;
 const extended=new Uint8Array(guidePacked.byteLength+1);extended.set(new Uint8Array(guidePacked));
 for(const malformed of [guidePacked.slice(0,-1),badGuidePCM,badGuideBlob,extended.buffer])assert.throws(()=>readTakeBackup(malformed));
 await assert.rejects(()=>encodeGuideBackup(guideMeta,[channels[0]],blob));
 await assert.rejects(()=>encodeGuideBackup(guideMeta,channels,new Blob([webmBytes],{type:'audio/wav'})));
 await assert.rejects(()=>encodeGuideBackup(guideMeta,channels,new Blob([new Uint8Array(guideMeta.blobBytes)],{type:'audio/webm'})));
 const goalPacked=await encodeGuideBackup({...guideMeta,goal:goalB,reflection:reflectionB,favorite:true},channels,blob);const reviewedGuide=readTakeBackup(goalPacked);assert.deepEqual(reviewedGuide.metadata.goal,goalB);assert.deepEqual(reviewedGuide.metadata.reflection,reflectionB);assert.deepEqual(reviewedGuide.channels,channels);assert.deepEqual(new Uint8Array(await reviewedGuide.blob.arrayBuffer()),webmBytes);
 const mono=await encodeGuideBackup({...guideMeta,channelCount:1},[channels[0]],blob);
 assert.deepEqual(readTakeBackup(mono).channels,[channels[0]]);
 // Native media position observations are not fixed-lead metadata. V3
 // backups require an explicit reader, while V1/V2 remain byte-for-byte.
 const {validateNativeTakeMetadata,NATIVE_TAKE_SCHEMA,sameNativeSection,sameNativeArchivePractice,nativeFavoriteSequence}=await import('../song-practice/native-take-metadata.mjs');
 const {encodeNativeTakeBackup,readNativeTakeBackup}=await import('../song-practice/take-backup.mjs');
 const nm={schema:NATIVE_TAKE_SCHEMA,id:'132d94c7-bb02-4daf-8f2a-800b2c3891de',recordedAt:0,label:'数学試験',sourceName:'math.mp3',
  requestedStartMs:61000,requestedEndMs:62000,seekPositionMs:61001,mediaEndPositionMs:62018,playingEventDelayMs:17,
  sampleRate:48000,frames:57600,channelCount:2,blobBytes:1024,goal:goalB,reflection:reflectionB,favorite:false};
 assert.deepEqual(validateNativeTakeMetadata(nm),nm);
 for(const bad of [{schema:GUIDE_TAKE_SCHEMA},{referenceLeadMs:200},{reference:guideReference},{part:'lead'},{offsetMs:61000},
  {requestedStartMs:-1},{requestedEndMs:61499},{requestedEndMs:71001},{seekPositionMs:61201},{mediaEndPositionMs:61999},
  {mediaEndPositionMs:62201},{playingEventDelayMs:-1},{playingEventDelayMs:2501},{frames:100},{frames:48000*6},{sampleRate:1000},
  {channelCount:3},{blobBytes:2097153},{sourceName:'x'.repeat(121)},{sourceName:'bad\nname'},{favorite:'yes'},{goal:null},{reflection:null}])
  assert.throws(()=>validateNativeTakeMetadata({...nm,...bad}));
 assert.throws(()=>validateGuideMetadata(nm));assert.throws(()=>validateTakeMetadata(nm));assert.throws(()=>validateNativeTakeMetadata(guideMeta));
 const nativePacked=await encodeNativeTakeBackup(nm,channels,blob),nativeUnpacked=readNativeTakeBackup(nativePacked);
 assert.equal(String.fromCharCode(...new Uint8Array(nativePacked,0,8)),'VATK0003');
 assert.deepEqual(nativeUnpacked.metadata,nm);assert.deepEqual(nativeUnpacked.channels,channels);
 assert.deepEqual(new Uint8Array(await nativeUnpacked.blob.arrayBuffer()),webmBytes);
 assert.deepEqual(new Uint8Array(await encodeNativeTakeBackup(nativeUnpacked.metadata,nativeUnpacked.channels,nativeUnpacked.blob)),new Uint8Array(nativePacked));
 assert.throws(()=>readTakeBackup(nativePacked));assert.throws(()=>readNativeTakeBackup(packed));assert.throws(()=>readNativeTakeBackup(guidePacked));
 await assert.rejects(()=>encodeNativeTakeBackup(nm,[channels[0]],blob));
 await assert.rejects(()=>encodeNativeTakeBackup(nm,channels,new Blob([webmBytes],{type:'audio/wav'})));
 const nativeOffset=12+new DataView(nativePacked).getUint32(8,true),badNativePCM=nativePacked.slice(0),badNativeBlob=nativePacked.slice(0);
 new DataView(badNativePCM).setFloat32(nativeOffset,NaN,true);new Uint8Array(badNativeBlob)[nativeOffset+nm.frames*8]=0;
 for(const bad of [nativePacked.slice(0,-1),badNativePCM,badNativeBlob])assert.throws(()=>readNativeTakeBackup(bad));

 // The live trace runs on elapsed recorder time, not a guide/source clock.
 const {appendNativeLivePoint,nativeLiveWindow,LIVE_POINT_LIMIT}=await import('../song-practice/native-live-trace.mjs');
 let live=[];
 for(let i=0;i<=100;i++)live=appendNativeLivePoint(live,i*75,i%2===0?440:null);
 assert.equal(live.at(-1).ms,7500);assert.equal(live[0].ms,2550);
 const nativeWin=nativeLiveWindow(live);assert.equal(nativeWin.start,2500);assert.equal(nativeWin.end,7500);
 assert.ok(nativeWin.points.every(p=>p.midi===69&&p.ms>=2500));assert.ok(nativeWin.lo<69&&nativeWin.hi>69);
 for(const ms of [NaN,-1,7500,7499,15001])assert.equal(appendNativeLivePoint(live,ms,440),live);
 for(const hz of [0,NaN,-2,Infinity,1e20]){live=appendNativeLivePoint(live,live.at(-1).ms+100,hz);assert.equal(live.at(-1).midi,null)}
 const nativeBlank=appendNativeLivePoint(live,14000,null);assert.equal(nativeLiveWindow(nativeBlank).points.length,0);
 let nativeDense=[];for(let i=0;i<=300;i++)nativeDense=appendNativeLivePoint(nativeDense,i,440);assert.equal(nativeDense.length,LIVE_POINT_LIMIT);
 const nativeEarly=nativeLiveWindow(appendNativeLivePoint([],20,440));assert.equal(nativeEarly.start,0);assert.equal(nativeEarly.end,5000);
 const nativeEdges=nativeLiveWindow(appendNativeLivePoint(appendNativeLivePoint([],20,9),100,12500));assert.ok(nativeEdges.lo<=nativeEdges.points[0].midi&&nativeEdges.hi>=nativeEdges.points.at(-1).midi);
 const {nativeReferencePosition}=await import('../song-practice/native-reference-view.mjs');
 const {matchesNativeReference,nativeReferenceSnapshot,readNativeReferenceSnapshot}=await import('../song-practice/native-reference-data.mjs');
 const nativeRefTest={kind:'external',offsetMs:61000,durationMs:2400,timeline:t,selectedPart:'lead'};
 assert.ok(matchesNativeReference(nativeRefTest,{start:61,length:2.4}));
 assert.equal(matchesNativeReference(nativeRefTest,{start:60,length:2.4}),false);
 assert.equal(matchesNativeReference({...nativeRefTest,kind:'demo'},{start:61,length:2.4}),false);
 assert.equal(nativeReferencePosition(nativeRefTest,60.99),null);
 assert.equal(nativeReferencePosition(nativeRefTest,63.4),null);
 assert.deepEqual(nativeReferencePosition(nativeRefTest,61),{ms:0,phrase:'区間1'});
 assert.equal(nativeReferencePosition(nativeRefTest,62.3).phrase,null);
 const referenceJson=nativeReferenceSnapshot(nativeRefTest,{start:61,length:2.4});
 assert.equal(readNativeReferenceSnapshot(referenceJson,{start:61,length:2.4}).selectedPart,'lead');
 assert.throws(()=>readNativeReferenceSnapshot(referenceJson,{start:61,length:1}));
 assert.throws(()=>readNativeReferenceSnapshot(referenceJson+' ',{start:61,length:2.4}));
 assert.throws(()=>readNativeReferenceSnapshot('x'.repeat(131073),{start:61,length:2.4}));
 const snapshotBase={...nm,requestedEndMs:63400,mediaEndPositionMs:63402,frames:48000*3,referenceJson};
 assert.deepEqual(validateNativeTakeMetadata(snapshotBase),snapshotBase);
 const renamed={...snapshotBase,label:'別の記録名',favorite:true,reflection:reflectionA,seekPositionMs:61020,mediaEndPositionMs:63410};
 assert.ok(sameNativeSection(snapshotBase,renamed));assert.ok(sameNativeArchivePractice(snapshotBase,renamed));
 for(const change of [{schema:GUIDE_TAKE_SCHEMA},{sourceName:'other.mp3'},{requestedStartMs:61001},{requestedEndMs:63401}]){
  assert.equal(sameNativeSection(snapshotBase,{...snapshotBase,...change}),false);assert.equal(sameNativeArchivePractice(snapshotBase,{...snapshotBase,...change}),false);
 }
 for(const change of [{goal:goalA},{referenceJson:undefined},{sampleRate:44100},{channelCount:1}]){
  assert.ok(sameNativeSection(snapshotBase,{...snapshotBase,...change}));assert.equal(sameNativeArchivePractice(snapshotBase,{...snapshotBase,...change}),false);
 }
 assert.ok(sameNativeArchivePractice(nm,{...nm,label:'録音名'}));
 assert.equal(sameNativeSection(null,nm),false);
 // Explicit listening sequence: intact recordings only, no source or
 // timing inference. Reject duplicate/overlapping ranges and mixed parts.
 const second={...nm,id:'132d94c7-bb02-4daf-8f2a-800b2c3891df',favorite:true,requestedStartMs:63400,requestedEndMs:64400,seekPositionMs:63400,mediaEndPositionMs:64400};
 const first={...snapshotBase,favorite:true};
 assert.deepEqual(nativeFavoriteSequence([second,first]),[first,second]);
 for(const candidates of [[],[first],[first,first],[first,{...second,favorite:false}],
  [first,{...second,sourceName:'other.mp3'}],[first,{...second,requestedStartMs:63399,requestedEndMs:64399,seekPositionMs:63399,mediaEndPositionMs:64399}]]){
  assert.throws(()=>nativeFavoriteSequence(candidates));
 }
 const later={...snapshotBase,id:second.id,favorite:true,requestedStartMs:65000,requestedEndMs:67400,seekPositionMs:65000,mediaEndPositionMs:67400,
  referenceJson:nativeReferenceSnapshot({...nativeRefTest,offsetMs:65000,selectedPart:'upper'},{start:65,length:2.4})};
 assert.throws(()=>nativeFavoriteSequence([first,later]),/パート/);
 const samePart={...later,referenceJson:nativeReferenceSnapshot({...nativeRefTest,offsetMs:65000},{start:65,length:2.4})};
 assert.deepEqual(nativeFavoriteSequence([samePart,first]),[first,samePart]);

 for(const value of [null,'{}',referenceJson+' ',JSON.stringify({...JSON.parse(referenceJson),offsetMs:60000})])
  assert.throws(()=>validateNativeTakeMetadata({...snapshotBase,referenceJson:value}));
 // A separate one-second reference round trips in the original V3
 // container, while old reference-less records remain unchanged.
 const oneSecond=createSongTimeline({durationMs:1000,parts:[{id:'lead',label:'主旋律',events:[note(0,1000,60)]},{id:'upper',label:'上ハモ',events:[]},{id:'lower',label:'下ハモ',events:[]}],phrases:[{id:'math',label:'数学区間',startMs:0,endMs:1000}]});
 const refMeta={...nm,referenceJson:nativeReferenceSnapshot({kind:'external',offsetMs:61000,durationMs:1000,selectedPart:'lead',timeline:oneSecond},{start:61,length:1})};
 const packRef=await encodeNativeTakeBackup(refMeta,channels,blob),unpackRef=readNativeTakeBackup(packRef);
 assert.deepEqual(unpackRef.metadata,refMeta);assert.deepEqual(new Uint8Array(await encodeNativeTakeBackup(unpackRef.metadata,unpackRef.channels,unpackRef.blob)),new Uint8Array(packRef));
 console.log('PASS song timeline: '+clockCases+' clock mappings, fixed parts, gaps, phrases, holds, validation');
})().catch(e=>{console.error(e);process.exitCode=1});
