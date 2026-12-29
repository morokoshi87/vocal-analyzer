'use strict';
// Isolated test of the actual Drive inline script. OAuth and every API
// request are mocked, with no user account, external access or audio data.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
assert.doesNotMatch(html,/<script[^>]+src=["']https:\/\/accounts\.google\.com\/gsi\/client/);
assert.match(html,/<details id="drivePanel"><summary><b>Google Drive 連携（任意）/);
const start=html.indexOf('// BEGIN DRIVE IDENTITY AND ACCESS'),end=html.indexOf('// END DRIVE IDENTITY AND ACCESS');
assert.ok(start>=0&&end>start);
const code=html.slice(start,end);new vm.Script(code);
const elements=new Map(),scripts=[],timers=new Map(),auth=[],revokes=[],requests=[];
let timerCount=0,gesture=false,files=[];
function makeEl(){return {textContent:'',children:[],disabled:false,open:false,replaceChildren(){this.children=[]},append(...items){this.children.push(...items)},before(){}}}
const e=id=>{if(!elements.has(id))elements.set(id,makeEl());return elements.get(id)};
const document={
 createElement(tag){const el=makeEl();el.tagName=tag;el.remove=()=>el.removed=true;return el},
 head:{appendChild(script){assert.equal(script.tagName,'script');scripts.push(script)}}
};
const win={};
function mockIdentity(){
 win.google={accounts:{oauth2:{
  initTokenClient(config){const record={config,activation:null,options:null};auth.push(record);return {requestAccessToken(options){record.activation=gesture;record.options=options}}},
  revoke(token,callback){revokes.push(token);callback()}
 }}}
}
const fetch=async(url,opts)=>{requests.push({url,method:opts.method||'GET',auth:opts.headers.Authorization});return {ok:true,status:200,json:async()=>({files,nextPageToken:''})}};
const rig=new Function('$','window','document','fetch','setTimeout','clearTimeout','confirm',code+`
let running=false;function refreshPracticePlanControls(){}
return {state:()=>({token:vaToken,folder:vaFolder,busy:vaBusy,epoch:vaAuthEpoch,pending:vaAuthPending,loading:!!vaIdentityLoading,expiry:vaExpiry}),setRunning(v){running=v},setFolder(v){vaFolder=v},upload:vaUpload,scope:VA_SCOPE,limit:VA_LIMIT};
`)(e,win,document,fetch,(fn,ms)=>{const id=++timerCount;timers.set(id,{fn,ms});return id},id=>timers.delete(id),()=>false);
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function clickLogin(){gesture=true;try{return e('driveLogin').onclick()}finally{gesture=false}}
(async()=>{
 assert.equal(scripts.length,0);assert.equal(auth.length,0);assert.equal(requests.length,0);
 assert.equal(rig.scope,'https://www.googleapis.com/auth/drive.file');assert.equal(rig.limit,500000000);
 // Opening only the optional Drive area loads the library, not OAuth.
 e('drivePanel').ontoggle();assert.equal(scripts.length,0);
 e('drivePanel').open=true;e('drivePanel').ontoggle();
 assert.equal(scripts.length,1);assert.equal(scripts[0].src,'https://accounts.google.com/gsi/client');
 assert.equal(e('driveLogin').disabled,true);assert.equal(auth.length,0);
 e('drivePanel').ontoggle();clickLogin();assert.equal(scripts.length,1);
 const staleLoad=scripts[0].onload;scripts[0].onerror();await flush();
 assert.equal(scripts[0].removed,true);assert.equal(e('driveLogin').disabled,false);
 assert.match(e('driveStatus').textContent,/読み込めません/);assert.equal(rig.state().loading,false);
 // Retry and simulate a timed-out library, then a successful retry. A
 // late notification from a failed load must not disturb the new state.
 clickLogin();assert.equal(scripts.length,2);assert.equal(timers.size,1);
 const timeout=[...timers.values()][0];assert.equal(timeout.ms,12000);timeout.fn();await flush();
 assert.equal(scripts[1].removed,true);assert.equal(e('driveLogin').disabled,false);assert.equal(timers.size,0);
 clickLogin();assert.equal(scripts.length,3);mockIdentity();staleLoad();scripts[2].onload();await flush();
 assert.equal(auth.length,0);assert.equal(requests.length,0);assert.equal(e('driveLogin').disabled,false);
 assert.match(e('driveStatus').textContent,/準備できました/);assert.equal(timers.size,0);
 // Only a NEW explicit click calls the OAuth request, synchronously.
 rig.setRunning(true);clickLogin();assert.equal(auth.length,0);rig.setRunning(false);
 clickLogin();assert.equal(auth.length,1);assert.equal(auth[0].activation,true);
 assert.equal(auth[0].config.scope,rig.scope);assert.deepEqual(auth[0].options,{prompt:'select_account'});
 assert.equal(rig.state().pending,true);assert.equal(e('driveLogin').disabled,true);
 clickLogin();e('driveRefresh').onclick();assert.equal(auth.length,1);assert.equal(requests.length,0);
 auth[0].config.error_callback({type:'popup_closed'});assert.equal(rig.state().pending,false);
 assert.equal(e('driveLogin').disabled,false);assert.match(e('driveStatus').textContent,/接続画面を閉じました/);
 // A cancelled login cannot reconnect after the user hits disconnect.
 clickLogin();const cancelled=auth[1];e('driveLogout').onclick();
 assert.equal(rig.state().pending,false);assert.equal(e('driveLogin').disabled,false);assert.match(e('driveStatus').textContent,/中止/);
 cancelled.config.callback({access_token:'stale-fixture',expires_in:3600});await flush();
 assert.equal(rig.state().token,'');assert.equal(requests.length,0);
 // A later explicit attempt can connect, with only the normal list
 // request. Old or duplicate callbacks cannot overwrite this token.
 clickLogin();const ok=auth[2];assert.equal(ok.activation,true);
 ok.config.callback({access_token:'active-fixture',expires_in:3600});await flush();
 assert.equal(rig.state().token,'active-fixture');assert.equal(rig.state().pending,false);assert.equal(rig.state().busy,false);
 assert.equal(requests.length,1);assert.ok(requests[0].url.startsWith('https://www.googleapis.com/drive/v3/files?'));
 assert.equal(requests[0].method,'GET');assert.equal(requests[0].auth,'Bearer active-fixture');
 assert.match(e('driveUsage').textContent,/0.00 MB \/ 500 MB/);
 cancelled.config.callback({access_token:'stale-fixture',expires_in:3600});ok.config.callback({access_token:'duplicate-fixture',expires_in:3600});
 await flush();assert.equal(rig.state().token,'active-fixture');assert.equal(requests.length,1);
 // The cap remains enforced before upload. No POST or user file involved.
 rig.setFolder('fixture-folder');files=[{size:499999999}];
 await assert.rejects(rig.upload(new Blob(['xx']), 'fixture.zip'),/500MB上限/);
 assert.equal(requests.length,2);assert.ok(requests.every(r=>r.method==='GET'));files=[];
 e('driveLogout').onclick();assert.deepEqual(revokes,['active-fixture']);assert.equal(rig.state().token,'');assert.equal(rig.state().folder,'');
 assert.equal(rig.state().expiry,0);assert.equal(e('driveUsage').textContent,'— / 500 MB');
 e('drivePanel').open=false;e('drivePanel').ontoggle();e('drivePanel').open=true;e('drivePanel').ontoggle();
 assert.equal(scripts.length,3);assert.equal(auth.length,3);assert.equal(requests.length,2);
 clickLogin();auth[3].config.callback({error:'access_denied'});assert.match(e('driveStatus').textContent,/許可されません/);
 assert.equal(e('driveLogin').disabled,false);assert.equal(rig.state().token,'');
 console.log('PASS Drive identity: no startup request, explicit panel load, dedupe/failure/timeout/retry, gesture-bound OAuth, stale/duplicate refusal, scoped mock read, quota and disconnect');
})().catch(e=>{console.error(e);process.exitCode=1});
