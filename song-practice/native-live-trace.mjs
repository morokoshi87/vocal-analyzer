import {noteName} from './manual-timeline.mjs?v=20270102-0430-a';

export const LIVE_WINDOW_MS=5000,LIVE_POINT_LIMIT=96;

// This is the approximate recorder-event clock, never the media clock.
// Null readings age the window but do not become notes or interpolated lines.
export function appendNativeLivePoint(rows,elapsedMs,hz){
 if(!Number.isFinite(elapsedMs)||elapsedMs<0||elapsedMs>15000||
    (rows.length&&elapsedMs<=rows[rows.length-1].ms))return rows;
 const m=Number.isFinite(hz)&&hz>0?69+12*Math.log2(hz/440):NaN;
 const point={ms:elapsedMs,midi:Number.isFinite(m)&&m>=0&&m<=127?m:null};
 return [...rows.filter(p=>p.ms>=elapsedMs-LIVE_WINDOW_MS),point].slice(-LIVE_POINT_LIMIT);
}
export function nativeLiveWindow(rows){
 const end=Math.max(LIVE_WINDOW_MS,rows.at(-1)?.ms??0),start=end-LIVE_WINDOW_MS;
 const points=rows.filter(p=>p.midi!==null&&p.ms>=start&&p.ms<=end);
 const values=points.map(p=>p.midi);
 let lo=values.length?Math.max(0,Math.floor(Math.min(...values))-3):57;
 let hi=values.length?Math.min(127,Math.ceil(Math.max(...values))+3):81;
 if(hi-lo<12){
  lo=Math.max(0,Math.floor((lo+hi)/2)-6);
  hi=Math.min(127,lo+12);lo=hi-12;
 }
 return {start,end,lo,hi,points};
}
const ns='http://www.w3.org/2000/svg';
function node(name,attrs,text){
 const el=document.createElementNS(ns,name);
 for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
 if(text!==undefined)el.textContent=text;
 return el;
}
export function renderNativeLiveTrace(chart,rows){
 chart.replaceChildren();delete chart.dataset.livePoints;
 if(!rows.length)return;
 const {start,end,lo,hi,points}=nativeLiveWindow(rows);
 const X=ms=>32+(ms-start)*258/LIVE_WINDOW_MS,Y=m=>110-(m-lo)*100/(hi-lo);
 const stride=Math.max(2,Math.ceil((hi-lo)/7));
 const fragment=document.createDocumentFragment();
 for(let m=lo;m<=hi;m+=stride){
  fragment.append(node('line',{x1:32,x2:290,y1:Y(m),y2:Y(m),stroke:'#374151'}),
   node('text',{x:2,y:Y(m)+3,fill:'#cbd5e1','font-size':9},noteName(m)));
 }
 for(const p of points)fragment.append(node('circle',{cx:X(p.ms),cy:Y(p.midi),r:1.7,fill:'#fde047','data-live-point':'true'}));
 for(let i=0;i<=2;i++)fragment.append(node('text',{x:X(start+i*2500),y:124,fill:'#cbd5e1','font-size':9,'text-anchor':i===0?'start':i===2?'end':'middle'},((start+i*2500)/1000).toFixed(1)+'秒'));
 chart.append(fragment);chart.dataset.livePoints=String(points.length);
}
