import assert from "node:assert/strict";
import {buildTeacherReview} from "../src/lib/classroom-teacher-review";
const a=buildTeacherReview(2,[{sentence_id:"s",attempt_id:"a",sentence:"Hello",score:0,result_json:{differences:{errors:[{word:"Hello"}]}}}]);
assert.equal(a.average,0);assert.equal(a.practiced,1);assert.deepEqual(a.items[0].suspected_words,["Hello"]);assert.match(a.draft,/疑似/);assert.equal(a.needs_review,true);
const b=buildTeacherReview(3,[]);assert.equal(b.average,null);assert.equal(b.draft,"");
const c=buildTeacherReview(1,[{sentence_id:"s",attempt_id:"a",sentence:"Hi",score:80,result_json:{differences:{errors:null}}}]);
assert.equal(c.items[0].has_word_evidence,false);assert.equal(c.fluency_status,"待回听核实");
console.log("PASS evidence-only classroom teacher review");
