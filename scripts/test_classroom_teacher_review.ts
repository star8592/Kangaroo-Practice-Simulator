import assert from "node:assert/strict";
import {teacherFeedbackText} from "../src/lib/classroom-web-assessment";
import {buildTeacherReview,buildWeakWordCandidates,buildWordRetestEvidence,readSpeechTiming,buildClassWordSummary,buildTeachingFocusEvidence} from "../src/lib/classroom-teacher-review";
const a=buildTeacherReview(2,[{sentence_id:"s",attempt_id:"a",sentence:"Hello",score:0,result_json:{differences:{errors:[{word:"Hello"}]}}}]);
assert.equal(a.average,0);assert.equal(a.practiced,1);assert.deepEqual(a.items[0].suspected_words,["Hello"]);assert.match(a.draft,/疑似/);assert.equal(a.needs_review,true);
const b=buildTeacherReview(3,[]);assert.equal(b.average,null);assert.equal(b.draft,"");
const c=buildTeacherReview(1,[{sentence_id:"s",attempt_id:"a",sentence:"Hi",score:80,result_json:{differences:{errors:null}}}]);
assert.equal(c.items[0].has_word_evidence,false);assert.equal(c.fluency_status,"待回听核实");
console.log("PASS evidence-only classroom teacher review");

assert.equal(teacherFeedbackText("Good job!\r\nKeep practicing."),"Good job!\nKeep practicing.");
assert.throws(()=>teacherFeedbackText("a\u0000b"));
assert.throws(()=>teacherFeedbackText("<script>"));
assert.throws(()=>teacherFeedbackText("x".repeat(501)));
assert.deepEqual(buildTeacherReview(1,[{sentence_id:"s",attempt_id:"a",sentence:"Hi",score:50,result_json:{differences:{errors:[{word:"a\u0000b"}]}}}]).items[0].suspected_words,[]);
console.log("PASS feedback multiline and plain-text constraints");

const mismatch=buildTeacherReview(1,[{sentence_id:"s",attempt_id:"a",sentence:"Good morning!",score:6.6,result_json:{transcribe:"LORD MORLING",differences:{word_error_rate:1,phoneme_error_rate:1,errors:[],words_with_errors:[]}}}]);
assert.equal(mismatch.items[0].needs_transcript_review,true);
assert.equal(mismatch.items[0].transcript,"LORD MORLING");
assert.match(mismatch.draft,/没有定位具体词/);
const phones=buildTeacherReview(1,[{sentence_id:"s",attempt_id:"a",sentence:"It",score:40,result_json:{differences:{word_error_rate:1.5,errors:[{word:"it",expected:"ɪt",phones:[{expected:"ɪ",heard:"i",confidence:0.8}]}]}}}]);
assert.deepEqual(phones.items[0].suspected_words,["it"]);
assert.equal(phones.items[0].word_error_rate,1.5);
assert.equal(phones.items[0].phoneme_evidence[0].phones[0].heard,"i");
console.log("PASS transcript mismatch and optional phoneme evidence; no invented fluency or word score");

const row=(a:string,s:string,words:string[])=>({assignment_id:a,sentence_id:s,sentence:"Good morning!",result_json:{differences:{words_with_errors:words}}});
const candidates=buildWeakWordCandidates([row("a","s",["Morning","morning","not-in-target"]),row("a","s",["good"]),row("b","s",["morning"]),row("c","s",["good"])]);
assert.deepEqual(candidates,[{word:"morning",assignment_count:2,context_count:2,needs_review:true},{word:"good",assignment_count:1,context_count:1,needs_review:true}]);
assert.deepEqual(buildWeakWordCandidates([]),[]);
console.log("PASS distinct assignment weak-word candidates, reference filtering, duplicate suppression");

const take=(id:string,value:number,version="v1",word="morning")=>({student_id:"s",word,attempt_id:id,score:value,model_version:version,engine:"test-model",at:"fixture"});
assert.deepEqual(buildWordRetestEvidence([take("b",82),take("b",82),take("other",95,"v2"),take("a",60),take("different",100,"v1","good")]).map(x=>[x.word,x.first_score,x.latest_score,x.delta,x.attempt_count]),[["morning",60,82,22,2]]);
assert.deepEqual(buildWordRetestEvidence([take("a",20,"unspecified"),take("b",90,"unspecified")]),[]);
console.log("PASS retest comparisons same word and scorer, no duplicate attempts or mixed versions");

const timing={status:"available",basis:"silero_vad_v1",duration_ms:8506,speech_ms:6896,internal_pause_count:1,longest_internal_pause_ms:1600};
assert.equal(readSpeechTiming(timing)?.speech_activity_percent,81);
assert.equal(readSpeechTiming({...timing,speech_ms:9000}),null);
assert.equal(readSpeechTiming({...timing,longest_internal_pause_ms:0}),null);
assert.equal(readSpeechTiming({...timing,status:"no_speech_detected"}),null);
assert.equal(buildTeacherReview(2,[{sentence_id:"s",attempt_id:"a",sentence:"Hi",score:70,result_json:{speech_timing:timing}}]).timing_coverage,1);
console.log("PASS optional measured speech timing and missing evidence handling");

const listOnly=buildTeacherReview(1,[{sentence_id:"s",attempt_id:"a",sentence:"Good morning, hello!",score:55,result_json:{differences:{words_with_errors:["morning","hello","morning"]}}}]);
assert.deepEqual(listOnly.items[0].suspected_words,["morning","hello"]);
assert.match(listOnly.draft,/morning、hello/);
console.log("PASS full word list preserved without array-index truncation");

const classRow=(student_id:string,sentence_id:string,words:string[])=>({student_id,sentence_id,sentence:"Good morning!",result_json:{differences:{words_with_errors:words}}});
assert.deepEqual(buildClassWordSummary([classRow("a","s",["morning","alien"]),classRow("a","s",["good"]),classRow("a","t",["morning"]),classRow("b","s",["morning","good"])]),[{word:"morning",students_affected:2,evidence:"suspected_model_review"},{word:"good",students_affected:1,evidence:"suspected_model_review"}]);
assert.deepEqual(buildClassWordSummary([classRow("a","s",[]),classRow("a","s",["morning"])]),[]);
console.log("PASS class-wide current evidence, target filtering, unique students, superseded mistakes excluded");

const focusRow=(id:string,position:number|null,words:string[]|null)=>({attempt_id:id,word_position:position,sentence:"Good morning, morning!",result_json:words===null?{}:{differences:{words_with_errors:words}}});
const focus=buildTeachingFocusEvidence([focusRow("a",1,["morning"]),focusRow("a",1,["morning"]),focusRow("a",2,["morning"]),focusRow("b",1,[]),focusRow("c",1,null),focusRow("c",3,[]),focusRow("c",null,[])]);
assert.deepEqual(focus,{basis:"teacher_selected_teaching_focus",ground_truth:false,targets:4,words:[{word:"morning",focused_positions:4,model_also_suggested:0,model_not_suggested:1,model_evidence_unavailable:1,model_word_match_position_unresolved:2}]});
console.log("PASS teaching focus is not ground truth; duplicate target, repeated word positions, missing evidence distinguished");

const outside=buildTeacherReview(1,[{sentence_id:"s",attempt_id:"a",sentence:"Good morning!",score:60,result_json:{differences:{word_error_rate:0.5,errors:[{word:"alien",phones:[{expected:"a",heard:"b"}]}],words_with_errors:["alien","morning"]}}}]);
assert.deepEqual(outside.items[0].suspected_words,["morning"]);
assert.deepEqual(outside.items[0].phoneme_evidence,[]);
assert.equal(outside.draft.includes("alien"),false);
console.log("PASS original sentence word/phone filtering and repeated-token positional uncertainty");
