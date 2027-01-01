import {noteName,MANUAL_PARTS} from './manual-timeline.mjs?v=20270101-1000-a';
const ns='http://www.w3.org/2000/svg';
function node(name,attrs={},text){
 const el=document.createElementNS(ns,name);
 for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
 if(text!==undefined)el.textContent=text;return el;
}
export function renderRecordedPitch(chart,result,take,previous=null){
 chart.replaceChildren();delete chart.dataset.detected;delete chart.dataset.total;delete chart.dataset.previousDetected;if(!result)return;
 const {rows,durationMs,hopMs}=result,left=32,right=290,top=10,bottom=145;
 // A null take means recording-clock observation only. Do not attach a
 // reference or prior trace when no independently supported timeline exists.
 if(!take)previous=null;
 const target=!take||take.captureMethod==='mediarecorder-approx-v1'?null:take.timeline.parts.find(p=>p.id===take.part);
 const from=take?.range.clipStartMs??0,to=take?.range.clipEndMs??durationMs;
 const notes=(target?.events??[]).filter(e=>e.kind==='note'&&e.endMs>from&&e.startMs<to);
 const valid=rows.filter(p=>p.reason==='detected'),previousValid=previous?.rows.filter(p=>p.reason==='detected')??[];
 const midi=hz=>69+12*Math.log2(hz/440);
 const values=[...valid.map(p=>midi(p.hz)),...previousValid.map(p=>midi(p.hz)),...notes.map(e=>e.midi)];
 let lo=values.length?Math.max(0,Math.floor(Math.min(...values))-2):57,hi=values.length?Math.min(127,Math.ceil(Math.max(...values))+2):81;
 if(hi-lo<4){lo=Math.max(0,hi-4);hi=Math.min(127,lo+4)}
 const X=ms=>left+(right-left)*Math.max(0,Math.min(1,ms/durationMs)),Y=m=>bottom-(m-lo)*(bottom-top)/(hi-lo);
 const stride=Math.max(1,Math.ceil((hi-lo)/10));
 for(let n=lo;n<=hi;n+=stride){chart.append(node('line',{x1:left,x2:right,y1:Y(n),y2:Y(n),stroke:'#374151'}),node('text',{x:2,y:Y(n)+3,fill:'#cbd5e1','font-size':9},noteName(n)))}
 for(const e of notes)chart.append(node('line',{x1:X(Math.max(0,e.startMs-from)),x2:X(Math.min(durationMs,e.endMs-from)),y1:Y(e.midi),y2:Y(e.midi),stroke:MANUAL_PARTS.find(p=>p.id===take.part).color,'stroke-width':5,'stroke-dasharray':'5 2','data-recorded-target':take.part}));
 // Each trace has its own support. Missing frames are gaps; never
 // interpolate or join a current observation to a previous observation.
 function trace(data,color,attribute,dashed){
  let last=null;
  for(const p of data){
   if(p.reason!=='detected'){last=null;continue}
   const m=midi(p.hz);if(m<lo||m>hi){last=null;continue}
   const common={stroke:color,'stroke-width':1.4,[attribute]:'true'};
   if(dashed)common['stroke-dasharray']='3 2';
   if(last&&p.ms-last.ms<=hopMs*1.01)chart.append(node('line',{x1:X(last.ms),x2:X(p.ms),y1:Y(midi(last.hz)),y2:Y(m),...common}));
   else chart.append(node('circle',{cx:X(p.ms),cy:Y(m),r:1.6,fill:color,[attribute]:'true'}));
   last=p;
  }
 }
 if(previous){trace(previous.rows,'#f0abfc','data-recorded-previous',true);chart.dataset.previousDetected=String(previousValid.length)}
 trace(rows,'#fde047','data-recorded-current',false);
 for(let i=0;i<=4;i++)chart.append(node('text',{x:X(durationMs*i/4),y:161,fill:'#cbd5e1','font-size':9,'text-anchor':i===0?'start':i===4?'end':'middle'},(durationMs*i/4000).toFixed(1)+'秒'));
 chart.dataset.detected=String(valid.length);
 chart.dataset.total=String(rows.length);
}

// Highlight only the playback selection; the measured points are unchanged.
export function showRecordedClip(chart,range,durationMs){
 chart.querySelector('[data-recorded-clip]')?.remove();
 if(!range||!Number.isFinite(durationMs)||durationMs<=0||chart.hasAttribute('hidden'))return;
 const X=ms=>32+258*Math.max(0,Math.min(1,ms/durationMs));
 chart.prepend(node('rect',{x:X(range.clipStartMs),y:10,width:X(range.clipEndMs)-X(range.clipStartMs),height:135,fill:'#38bdf8',opacity:.13,'data-recorded-clip':'true'}));
}
