import assert from "node:assert/strict";
import {advanceProgress,initialProgress,units,totalUnits,BANDS,gameRange,gameLimit,rhythmOffsets} from "../src/app/keai/difficulty";
let p=initialProgress(10);
for(let i=0;i<8;i++)p=advanceProgress(p,10,true);
assert.equal(p.level,2);
p=advanceProgress(advanceProgress(p,10,false),10,false);
assert.equal(p.level,1);
let high=initialProgress(100);
for(let i=0;i<10;i++)high=advanceProgress(high,100,false);
assert.equal(high.level,3);
for(let n=1;n<=100;n++){const groups=units(n,true);assert.equal(totalUnits(groups,groups.map((_,i)=>i)),n)}
assert.equal(BANDS[5][1],100);
console.log("PASS six bands, per-skill progression, hundred grouping");

assert.equal(gameLimit("rhythm"),12);assert.equal(gameLimit("frames"),20);assert.equal(gameLimit("bonds"),20);assert.equal(gameLimit("compare"),100);
for(const tier of [10,100] as const)for(let l=0;l<6;l++)for(const adaptive of [true,false]){assert(gameRange("rhythm",tier,adaptive,l)[1]<=12);assert(gameRange("frames",tier,adaptive,l)[1]<=20)}
assert.equal(rhythmOffsets(12,true).length,12);assert(rhythmOffsets(12,true)[3]-rhythmOffsets(12,true)[2]>550);

for(let i=0;i<20;i++)p=advanceProgress(p,10,true);
assert.equal(p.level,5);
assert.equal(gameLimit("pattern"),6);assert.equal(gameLimit("shape"),6);assert.equal(gameLimit("measure"),20);
for(const tier of [10,100] as const){
  assert(gameRange("pattern",tier,false,6)[1]<=6);
  assert(gameRange("shape",tier,false,6)[1]<=6);
  assert(gameRange("measure",tier,false,6)[1]<=20);
  assert(gameRange("rhythm",tier,false,6)[0]===1);
  assert(gameRange("frames",tier,false,6)[0]===1);
}
assert.deepEqual(gameRange("shape",10,true,0),[3,4]);
assert.deepEqual(gameRange("pattern",10,true,0),[1,2]);
assert.deepEqual(gameRange("rhythm",100,false,6),[1,12]);
assert.deepEqual(gameRange("measure",100,false,6),[1,20]);

assert.equal(gameLimit("classify"),4);assert.equal(gameLimit("balance"),20);assert.equal(gameLimit("area"),100);
assert.deepEqual(gameRange("classify",10,true,0),[1,2]);
assert.deepEqual(gameRange("area",100,false,5),[1,100]);
