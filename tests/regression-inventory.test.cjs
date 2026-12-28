'use strict';
const assert=require('node:assert/strict'),{inventory,shard}=require('../scripts/run-node-regression.cjs');
const all=inventory();assert.equal(new Set(all).size,all.length);
for(const total of [1,2,3,4]){
 const parts=Array.from({length:total},(_,i)=>shard(all,i,total)),flattened=parts.flat();
 assert.equal(flattened.length,all.length);assert.equal(new Set(flattened).size,all.length);
 assert.deepEqual([...flattened].sort(),[...all].sort());
 assert.ok(parts.every(a=>a.length>0));assert.ok(Math.max(...parts.map(a=>a.length))-Math.min(...parts.map(a=>a.length))<=1);
}
assert.throws(()=>shard(all,3,3));assert.throws(()=>shard(all,-1,3));assert.throws(()=>shard(all,0,0));
console.log('PASS regression inventory: all '+all.length+' Node entrypoints exactly once across shards');
