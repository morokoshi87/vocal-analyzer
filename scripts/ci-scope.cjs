'use strict';
// Fail closed. Only Markdown documentation within docs/ or the top-level
// README can bypass the heavy suite. Git errors, missing history, new
// branches and manual runs all run the entire regression suite.
const fs=require('node:fs'),{spawnSync}=require('node:child_process');
function classifyPaths(paths){
 if(!Array.isArray(paths)||!paths.length)return {full:true,reason:'empty or unknown diff'};
 const docs=paths.every(p=>typeof p==='string'&&(p==='README.md'||/^docs\/(?:[^/]+\/)*[^/]+\.md$/.test(p))&&!p.split('/').some(x=>x==='.'||x==='..'));
 return {full:!docs,reason:docs?'Markdown documents only':'application, tests, CI, or other changes'};
}
function scope({event,base,head,cwd=process.cwd()}){
 if(!['push','pull_request'].includes(event)||!(/^[a-f0-9]{40}$/i.test(base||'')&&/^[a-f0-9]{40}$/i.test(head||''))||/^0+$/.test(base))return {full:true,reason:'manual, new ref, or unknown comparison'};
 const diff=spawnSync('git',['diff','--no-ext-diff','--no-renames','--name-only','-z',base,head,'--'],{cwd,encoding:'utf8',maxBuffer:8*1024*1024});
 if(diff.error||diff.status!==0||typeof diff.stdout!=='string'||(diff.stdout.length&&!diff.stdout.endsWith('\0')))return {full:true,reason:'diff unavailable or incomplete'};
 return classifyPaths(diff.stdout.split('\0').filter(Boolean));
}
if(require.main===module){
 const s=scope({event:process.env.CI_EVENT,base:process.env.CI_BASE,head:process.env.CI_HEAD});
 console.log(`Regression scope: full=${s.full} (${s.reason})`);
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,`full=${s.full}\n`);
}
module.exports={classifyPaths,scope};
