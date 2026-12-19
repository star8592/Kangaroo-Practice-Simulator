import assert from "node:assert/strict";
import {advanceProgress,initialProgress,units,totalUnits,BANDS} from "../src/app/keai/difficulty";
let p=initialProgress(10);
for(let i=0;i<8;i++)p=advanceProgress(p,10,true);
assert.equal(p.level,3);
p=advanceProgress(advanceProgress(p,10,false),10,false);
assert.equal(p.level,2);
let high=initialProgress(100);
for(let i=0;i<10;i++)high=advanceProgress(high,100,false);
assert.equal(high.level,3);
for(let n=1;n<=100;n++){const groups=units(n,true);assert.equal(totalUnits(groups,groups.map((_,i)=>i)),n)}
assert.equal(BANDS[5][1],100);
console.log("PASS six bands, per-skill progression, hundred grouping");
