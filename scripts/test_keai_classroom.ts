import assert from "node:assert/strict";
import { LESSONS, LESSON_MINUTES, LESSON_PHASES, lessonSessionLabel } from "../src/app/keai/lesson-content";
assert.equal(LESSON_MINUTES.reduce<number>((a,b)=>a+b,0),45);
assert.equal(LESSON_MINUTES.length,LESSON_PHASES.length);
assert.equal(LESSONS.length,8);
assert.equal(new Set(LESSONS.map(x=>x.id)).size,LESSONS.length);
const validMaterials = new Set(["apple","duck","flower","star","strawberry","toy","block","shell"]);
for(const lesson of LESSONS){
  assert(lesson.warmup.length>30&&lesson.concrete.length>50&&lesson.bridge.length>30&&lesson.review.length>30);
  assert(lesson.homework.length===3&&lesson.homework.every(x=>x.length>20));
  for(const [phase,game] of [["a",lesson.game1],["b",lesson.game2],["h",lesson.homeGame]] as const){
    assert(game.rangeMax===3);
    assert(!game.materialId||validMaterials.has(game.materialId));
    const id="kl"+lesson.id+"-"+phase+"-12345678-1234-1234-1234-123456789012";
    assert(/^[a-zA-Z0-9_-]{8,80}$/.test(id));
    assert(lessonSessionLabel(id).includes("第"+Number(lesson.id)+"课"));
  }
}
assert.equal(lessonSessionLabel("old-session-uuid"),"");
console.log("PASS: 8 complete 45-minute lessons, 24 tracked game entries, 24 home activities");
