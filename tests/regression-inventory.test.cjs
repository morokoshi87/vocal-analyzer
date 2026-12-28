'use strict';
const assert=require('node:assert/strict'),{inventory,shard,weight,requiresFFmpeg,estimatedDuration}=require('../scripts/run-node-regression.cjs');
const all=inventory();assert.equal(new Set(all).size,all.length);
for(const total of [1,2,3,4]){
 const parts=Array.from({length:total},(_,i)=>shard(all,i,total)),flattened=parts.flat();
 assert.equal(flattened.length,all.length);assert.equal(new Set(flattened).size,all.length);
 assert.deepEqual([...flattened].sort(),[...all].sort());
 assert.ok(parts.every(a=>a.length>0));const setupGroups=parts.filter(requiresFFmpeg).length;const balanced=setupGroups===1&&estimatedDuration(all.filter(f=>requiresFFmpeg([f])))<=estimatedDuration(all)/total;
 const loads=parts.map(a=>balanced?estimatedDuration(a):a.reduce((sum,f)=>sum+weight(f),0));assert.ok(Math.max(...loads)-Math.min(...loads)<=Math.max(...all.map(f=>weight(f))));
}
assert.deepEqual(shard(['a','b','c','d'],0,2,{a:100,b:30,c:20,d:10},()=>false,0),['a']);
assert.equal(weight('new',{}),500);
assert.equal(requiresFFmpeg(['tests/reanalyze.test.cjs']),true);assert.equal(requiresFFmpeg(['tests/local-period-probe.test.cjs']),true);assert.equal(requiresFFmpeg(['tests/practice-next-focus.test.cjs']),false);assert.equal(requiresFFmpeg(['tests/future-unknown.test.cjs']),true);assert.equal(weight('bad',{bad:0}),500);
const smallWet=['wet1','wet2','dry1','dry2','dry3','dry4'],smallWeights={wet1:1,wet2:1,dry1:10,dry2:10,dry3:10,dry4:10},isWet=list=>list.some(f=>f.startsWith('wet'));
const grouped=Array.from({length:3},(_,i)=>shard(smallWet,i,3,smallWeights,isWet,10));
assert.equal(grouped.filter(isWet).length,1);assert.equal(new Set(grouped.flat()).size,6);
const manyWet=['wet1','wet2','wet3','dry1'],wet=list=>list.some(f=>f.startsWith('wet'));
const fallback=Array.from({length:3},(_,i)=>shard(manyWet,i,3,{wet1:10,wet2:10,wet3:10,dry1:1},wet,20));
assert.equal(new Set(fallback.flat()).size,4);assert.ok(fallback.every(p=>p.length));
assert.throws(()=>shard(all,3,3));assert.throws(()=>shard(all,-1,3));assert.throws(()=>shard(all,0,0));
console.log('PASS regression inventory: all '+all.length+' Node entrypoints exactly once across shards');
