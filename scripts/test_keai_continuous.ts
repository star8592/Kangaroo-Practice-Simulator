import assert from "node:assert/strict";
import {advancePracticeClock, EYE_BREAK_MS, formatPracticeTime} from "../src/app/keai/practice-clock";
import {saveEvent,flushQueuedEvents} from "../src/app/keai/event-queue";
async function main(){
  assert.equal(advancePracticeClock(0,EYE_BREAK_MS,false).elapsed,0);
  assert.equal(advancePracticeClock(EYE_BREAK_MS-1,1,true).reminder,true);
  assert.equal(formatPracticeTime(EYE_BREAK_MS),"30:00");
  const map=new Map<string,string>();
  Object.defineProperty(globalThis,"localStorage",{value:{get length(){return map.size},key:(i:number)=>[...map.keys()][i]??null,getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,v),removeItem:(k:string)=>map.delete(k)}});
  let online=false;const captured=new Set<string>();
  globalThis.fetch=async(_input,init)=>{if(!online)return new Response("",{status:503});const data=JSON.parse(String(init?.body));assert.equal(data.clientRetry,true);captured.add(data.clientEventId);return new Response("",{status:201})};
  for(let i=0;i<120;i++)assert.equal(await saveEvent("learner-a",{expected:i%100+1}),"offline");
  await saveEvent("learner-b",{expected:99});assert.equal(map.size,121);
  online=true;for(let i=0;i<6;i++)await flushQueuedEvents("learner-a");
  assert.equal(captured.size,120);assert.equal(map.size,1);
  assert([...map.keys()][0].includes("learner-b"));
  console.log("PASS 120 offline events, isolated accounts, no forced limit, 30-minute threshold");
}
void main();
