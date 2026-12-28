'use strict';
const assert=require('node:assert/strict'),{inventory,shard,weight,requiresFFmpeg}=require('../scripts/run-node-regression.cjs');
const all=inventory();assert.equal(new Set(all).size,all.length);
for(const total of [1,2,3,4]){
 const parts=Array.from({length:total},(_,i)=>shard(all,i,total)),flattened=parts.flat();
 assert.equal(flattened.length,all.length);assert.equal(new Set(flattened).size,all.length);
 assert.deepEqual([...flattened].sort(),[...all].sort());
 assert.ok(parts.every(a=>a.length>0));const loads=parts.map(a=>a.reduce((sum,f)=>sum+weight(f),0));assert.ok(Math.max(...loads)-Math.min(...loads)<=Math.max(...all.map(f=>weight(f))));
}
assert.deepEqual(shard(['a','b','c','d'],0,2,{a:100,b:30,c:20,d:10}),['a']);
assert.equal(weight('new',{}),500);
assert.equal(requiresFFmpeg(['tests/reanalyze.test.cjs']),true);assert.equal(requiresFFmpeg(['tests/practice-next-focus.test.cjs']),false);assert.equal(requiresFFmpeg(['tests/future-unknown.test.cjs']),true);assert.equal(weight('bad',{bad:0}),500);
assert.throws(()=>shard(all,3,3));assert.throws(()=>shard(all,-1,3));assert.throws(()=>shard(all,0,0));
console.log('PASS regression inventory: all '+all.length+' Node entrypoints exactly once across shards');
