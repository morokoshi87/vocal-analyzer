'use strict';
// Known synthetic periodic-source/no-source test. Not a human-voice classifier.
const {analyzePCM}=require('./reanalyze.cjs');
const RATE=48000, DURATION=1.5, SEED=0x9427e8c3;
const LEVELS=[.001,.0025,.005,.01,.02], GATES=[.008,.005,.0025,.001];
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function makeCase({f=0,level=0,snr=null,noiseType='white',kind='voice',seed=SEED}) {
  const rand=rng(seed), x=new Float32Array(Math.round(RATE*DURATION)), noise=new Float64Array(x.length);
  let smoothed=0,energy=0;
  for(let i=0;i<noise.length;i++){
    let white=(2*rand()-1)*Math.sqrt(3);
    smoothed=.94*smoothed+.06*white;
    let z=noiseType==='colored'?smoothed:white;
    noise[i]=z; energy+=z*z;
  }
  const nScale=(snr===null?0:level*10**(-snr/20))/Math.sqrt(energy/noise.length);
  const phase=rand()*2*Math.PI, phi2=rand()*2*Math.PI, phi3=rand()*2*Math.PI;
  const norm=Math.sqrt((1+.4**2+.2**2)/2);
  for(let i=0;i<x.length;i++){
    let t=i/RATE, env=t>=.35&&t<=1.15?Math.min(1,(t-.35)/.025,(1.15-t)/.025):0;
    let voice=(Math.sin(2*Math.PI*f*t+phase)+.4*Math.sin(4*Math.PI*f*t+phi2)+.2*Math.sin(6*Math.PI*f*t+phi3))*level/norm;
    if(kind==='voice') x[i]=voice*env+noise[i]*nScale;
    else if(kind==='ramp') x[i]=voice*env*(.2+.8*Math.sin(Math.PI*Math.max(0,Math.min(1,(t-.35)/.8)))**2)+noise[i]*nScale;
    else if(kind==='noise') x[i]=noise[i]*level/Math.sqrt(energy/noise.length);
    else if(kind==='hum'||kind==='hum-burst') x[i]=(Math.sin(2*Math.PI*60*t)+.25*Math.sin(2*Math.PI*120*t))*level/Math.sqrt((1+.25**2)/2)*(kind==='hum-burst'?env:1)+noise[i]*nScale;
    else if(kind==='clicks') x[i]=(i%4800===0?level:0)+noise[i]*nScale;
    else if(kind==='silence') x[i]=0;
    else throw Error('Unknown case kind');
  }
  return x;
}
function cases() {
  const out=[]; let seed=SEED;
  const add=p=>{out.push({...p,seed:seed++});};
  for(const f of [110,220,440])for(const level of LEVELS)for(const snr of [null,20,10,0])add({kind:'voice',f,level,snr,noiseType:'white'});
  for(const f of [137,311])for(const level of [.005,.015])add({kind:'ramp',f,level,snr:20,noiseType:'colored'});
  for(const level of [.001,.0025,.005,.02])for(const noiseType of ['white','colored'])add({kind:'noise',level,noiseType});
  for(const level of [.001,.0025,.005,.02])add({kind:'hum',level,snr:20,noiseType:'white'});
  for(const level of [.001,.0025,.005,.02])add({kind:'hum-burst',level,snr:20,noiseType:'white'});
  add({kind:'clicks',level:.1,snr:null}); add({kind:'silence'});
  return out;
}
function measure(config,frames){
  let expected=0,hit10=0,hit50=0,detected=0,absent=0,absentDetected=0,humFrames=0,humDetected=0;
  for(const p of frames){
    if(p.t<.08||p.t>1.42)continue;
    const target=config.kind==='voice'||config.kind==='ramp';
    if(config.kind==='hum'||(config.kind==='hum-burst'&&p.t>=.43&&p.t<=1.07)){humFrames++;if(p.f)humDetected++;continue;}
    if(config.kind==='hum-burst'&&p.t>.27&&p.t<1.23)continue; // periodic nonvoice is not random noise
    // Band around onset/offset excluded to avoid declaring analysis-window overlap erroneous.
    if(target&&p.t>=.43&&p.t<=1.07){
      expected++;
      if(p.f>0){detected++;const e=Math.abs(1200*Math.log2(p.f/config.f));if(e<=10)hit10++;if(e<=50)hit50++;}
    }else if(!target||p.t<=.27||p.t>=1.23){
      absent++;if(p.f)absentDetected++;
    }
  }
  return {expected,detected,hit10,hit50,absent,absentDetected,humFrames,humDetected};
}
function benchmark({gates=GATES,analyze=analyzePCM}={}){
  const rows=[];
  for(const gate of gates)for(const config of cases()){
    const {frames,gateInfo}=analyze(makeCase(config),RATE,gate);
    rows.push({gate,effective_gate:gateInfo?.gate??gate,gate_info:gateInfo??null,...config,...measure(config,frames)});
  }
  return {kind:'known periodic-source experiment; background hum reported separately, not speaker identity or quality',rate:RATE,duration:DURATION,seed:SEED,rows};
}
function summarize(rows){
  const groups=new Map();
  for(const row of rows){
    const key=[row.gate,row.kind,row.kind==='voice'?row.snr??'clean':'all'].join('/');
    const o=groups.get(key)??{gate:row.gate,kind:row.kind,snr:row.kind==='voice'?row.snr:null,cases:0,expected:0,detected:0,hit10:0,hit50:0,absent:0,absentDetected:0,humFrames:0,humDetected:0};
    o.cases++;for(const name of ['expected','detected','hit10','hit50','absent','absentDetected','humFrames','humDetected'])o[name]+=row[name];groups.set(key,o);
  }
  return [...groups.values()];
}
if(require.main===module){const result=benchmark();console.log(JSON.stringify({...result,summary:summarize(result.rows)},null,2));}
module.exports={makeCase,cases,measure,benchmark,summarize,RATE};
