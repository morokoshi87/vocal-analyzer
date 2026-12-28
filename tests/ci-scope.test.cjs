'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {classifyPaths,scope}=require('../scripts/ci-scope.cjs');
for(const files of [['README.md'],['docs/開発状況.md','docs/subfolder/research.md']])assert.equal(classifyPaths(files).full,false);
for(const files of [[],null,['docs/CHANGELOG.md','index.html'],['tests/x.test.cjs'],['docs/code.js'],['docs/../index.html'],['.github/workflows/regression.yml'],['README.md','scripts/ci-scope.cjs'],['docs/markdown.md/../file.md'],['docs/x.MD']])assert.equal(classifyPaths(files).full,true);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'va-ci-scope-'));
const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const put=(file,text)=>{fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});fs.writeFileSync(path.join(dir,file),text)};
const commit=message=>{git('add','-A');git('commit','-m',message);return git('rev-parse','HEAD')};
try{
 git('init','-q');git('config','user.name','Test');git('config','user.email','test@example.invalid');
 put('index.html','app');put('README.md','readme');const base=commit('base');
 put('README.md','new');put('docs/nested/research.md','doc');const docs=commit('docs');
 for(const event of ['push','pull_request'])assert.equal(scope({event,base,head:docs,cwd:dir}).full,false);
 assert.equal(scope({event:'workflow_dispatch',base,head:docs,cwd:dir}).full,true);
 assert.equal(scope({event:'push',base:'0'.repeat(40),head:docs,cwd:dir}).full,true);
 assert.equal(scope({event:'push',base:'a'.repeat(40),head:docs,cwd:dir}).full,true);
 assert.equal(scope({event:'push',base:docs,head:docs,cwd:dir}).full,true);
 put('index.html','changed');const app=commit('app');assert.equal(scope({event:'push',base:docs,head:app,cwd:dir}).full,true);
 // Multi-commit source changes cannot be hidden by a last docs-only commit.
 put('docs/nested/research.md','again');const last=commit('docs again');
 assert.equal(scope({event:'push',base:docs,head:last,cwd:dir}).full,true);
 assert.equal(scope({event:'push',base:app,head:last,cwd:dir}).full,false);
 git('mv','index.html','docs/nested/renamed.md');const moved=commit('rename');
 assert.equal(scope({event:'push',base:last,head:moved,cwd:dir}).full,true);
}finally{fs.rmSync(dir,{recursive:true,force:true})}
console.log('PASS CI scope: only Markdown docs, source and code, rename, multi-commit, manual and unknown history fail closed');
