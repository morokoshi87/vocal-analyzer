'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const release=JSON.parse(fs.readFileSync(path.join(root,'release-version.json'),'utf8'));
const start=html.indexOf('// BEGIN RELEASE VERSION SUPPORT'),end=html.indexOf('// END RELEASE VERSION SUPPORT');
assert.ok(start>=0&&end>start);
const {parseReleaseVersion,newerRelease,releaseReloadURL}=new Function(html.slice(start,end)+'return {parseReleaseVersion,newerRelease,releaseReloadURL}')();
assert.deepEqual(Object.keys(release),['version']);assert.ok(parseReleaseVersion(release.version));
const display=html.match(/<title>Vocal Analyzer ([0-9.]+)<\/title>/)?.[1];assert.equal(release.version,display);
assert.ok(html.includes('Ver.'+display));
assert.equal(newerRelease('0.3.9','0.3.10'),true);
assert.equal(newerRelease('0.9.99','0.10.0'),true);
assert.equal(newerRelease('1.0.0','0.99.99'),false);
assert.equal(newerRelease(display,display),false);
for(const invalid of [null,{},'','1.0','1.0.1.2','01.0.0','1.-1.0','1.0.0-pre','https://untrusted.test/',NaN,'11111.0.1',' 1.0.1']){
 assert.equal(parseReleaseVersion(invalid),null);assert.equal(newerRelease(display,invalid),false);assert.throws(()=>releaseReloadURL('https://example.test/app/',invalid));
}
const u=new URL(releaseReloadURL('https://example.test/app/?lang=ja#practice','0.3.79'));
assert.equal(u.origin,'https://example.test');assert.equal(u.pathname,'/app/');assert.equal(u.searchParams.get('lang'),'ja');assert.equal(u.searchParams.get('v'),'0.3.79');assert.equal(u.hash,'#practice');
assert.throws(()=>releaseReloadURL('file:///app/index.html','0.3.79'));
console.log('PASS release manifest matches loaded title, numeric newer version, invalid/untrusted values refused, same-origin update URL');
