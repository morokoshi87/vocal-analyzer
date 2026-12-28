'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const block=k=>{const a=html.indexOf('// BEGIN '+k),b=html.indexOf('// END '+k,a);assert.ok(a>=0&&b>a);return html.slice(a,b)};
const {options,focus}=new Function(['CLIP TARGET SNAPSHOT','CLIP PERIODIC SNAPSHOT','CLIP GLIDE SNAPSHOT','CLIP INTERVAL SNAPSHOT','PRACTICE NEXT FOCUS'].map(block).join('\n')+'\nreturn {options:PRACTICE_FOCUS_OPTIONS,focus:practiceNextFocus}')();
const base={estimator:'known',hop_s:.01,duration_s:1,warning:''};
const target={...base,target_hz:220,intent:'steady',prospective:true,measured:true,center_cent:30,width_cent:70,uncertain:false};
const note=(hz,err)=>({target_hz:hz,duration_s:.4,error_cent:err});
const interval={...base,kind:'interval',phase:'whole',prospective:true,paired:true,first:note(220,12),second:note(330,-7),gap_s:.2,interval_error_cent:-19,common_shift:false};
const period=(rate,width)=>({count:5,support_pct:80,recovered:0,fast_width:0,rate_hz:rate,observed_width_cent:width});
const periodic={...base,kind:'periodic',target:'速度 4〜6Hz / 全幅 指定なし',origin:'prospective_matched',crest:period(4.5,90),trough:period(4.7,100)};
const glide={...base,kind:'glide',basis:'observed_endpoints',context:'selected_window',range_key:'same',range_origin:'none',note_key:'',note_origin:'none',change_cent:300,duration_ms:200,range_text:'',note_text:''};
const values={'target:center':30,'target:width':70,'interval:first':12,'interval:second':-7,'interval:spacing':-19,'periodic:crest_rate':4.5,'periodic:trough_rate':4.7,'periodic:crest_width':90,'periodic:trough_width':100,'glide:width':300,'glide:time':200};
const snapshots={target,interval,periodic,glide};
for(const [key,f] of Object.entries(options)){
 const b=snapshots[f.kind],before=JSON.stringify(b);
 const x=focus(key,null,b);assert.equal(x.status,'single');assert.equal(x.b,values[key]);assert.equal(x.a,null);assert.ok(x.goal&&x.action&&x.limit);assert.ok(Object.isFrozen(x));
 assert.equal(focus(key,b,b,true).status,'same_recording');
 const same=focus(key,b,b,false);assert.equal(same.status,'comparable');assert.equal(same.a,values[key]);assert.equal(same.b,values[key]);
 const different=focus(key,{...b,estimator:'changed'},b);assert.equal(different.status,'different');assert.equal(different.a,null);assert.match(different.action,/発声を変えない/);
 assert.equal(focus(key,b,{...b,warning:'uncertain'}).status,'held');assert.equal(focus(key,b,null).status,'held');
 assert.equal(focus(key,{...b,warning:'uncertain'},b).status,'held');assert.equal(focus(key,b,f.kind==='interval'?{...b,first:{...b.first,duration_s:.6}}:{...b,duration_s:1.2}).status,'different');
 assert.equal(JSON.stringify(b),before);assert.ok(!Object.hasOwn(x,'score'));assert.ok(!Object.hasOwn(x,'delta'));
}
assert.equal(Object.keys(options).length,11);
for(const key of ['', 'toString','__proto__','periodic:unknown'])assert.equal(focus(key,null,periodic),null);
assert.equal(focus('target:center',null,{...target,center_cent:NaN}).b,null);
assert.equal(focus('target:center',null,{...target,center_cent:0}).b,0);
assert.equal(focus('target:center',null,{...target,uncertain:true}).status,'held');
assert.equal(focus('interval:spacing',interval,{...interval,common_shift:true}).status,'held');
assert.equal(focus('interval:spacing',null,{...interval,paired:false}).status,'held');
assert.equal(focus('interval:first',target,interval).status,'single');
const periodicOnly={...interval,warning:true,first:{...interval.first,measured:true,warning:'周期変動の参考区間と重なる'},second:{...interval.second,measured:true,warning:''}};
for(const key of ['interval:first','interval:second','interval:spacing']){
 const x=focus(key,interval,periodicOnly);
 assert.equal(x.status,'held');assert.equal(x.a,null);assert.equal(x.b,null);assert.equal(x.observed_b,values[key]);
 assert.match(x.reason,/高さは測れました.*保留/);assert.match(x.action,/揺れをなくす必要はありません/);
 assert.equal(focus(key,periodicOnly,periodicOnly,true).status,'held');
 assert.equal(focus(key,null,{...periodicOnly,paired:false}).observed_b,null);
 assert.equal(focus(key,null,{...periodicOnly,common_shift:true}).observed_b,null);
 assert.equal(focus(key,null,{...periodicOnly,first:{...periodicOnly.first,warning:'周期変動の参考区間と重なる、別周期候補あり'}}).observed_b,null);
 assert.equal(focus(key,null,{...periodicOnly,second:{...periodicOnly.second,warning:'検出率80%未満'}}).observed_b,null);
}
assert.equal(focus('interval:spacing',null,interval).observed_b,null);

for(const axis of ['crest','trough']){
 const fast={...periodic,[axis]:{...periodic[axis],rate_hz:6,fast_width:1}};
 assert.equal(focus('periodic:'+axis+'_width',periodic,fast).status,'held');
 assert.match(focus('periodic:'+axis+'_width',null,fast).reason,/速い揺れ/);
 assert.equal(focus('periodic:'+axis+'_rate',null,fast).status,'single');
 const insufficient={...periodic,[axis]:{...periodic[axis],count:2}};
 assert.equal(focus('periodic:'+axis+'_rate',null,insufficient).status,'held');
}
for(const key of ['glide:width','glide:time']){
 const x=focus(key,null,glide);
 assert.match(x.action,/意図して音の高さを変えたか確認/);
 assert.match(x.action,/移動を練習した場合だけ/);
 assert.match(x.limit,/声区の切り替え/);
}
assert.equal(focus('glide:time',glide,{...glide,change_cent:-300}).status,'different');
console.log('PASS next practice focus: all 11 choices, signed/zero/finite values, single/paired conditions, held uncertainty, fast width, no quality score or mutation');
