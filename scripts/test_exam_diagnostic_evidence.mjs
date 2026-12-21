import assert from "node:assert/strict";
import { projectExamEvidence } from "../src/lib/exam-diagnostic-evidence.ts";

const rows = [
  ["q1", "A", true], ["q2", "C", false], ["q3", null, null],
  ["q4", "C", false], ["q5", "A", true], ["q6", "A", true], ["q7", "A", true],
  ["q8", "A", true],
];
const questions = rows.map(([questionId, selected, correct], i) => ({
  questionId, questionNo: i + 1, points: 1, concept: "official_original",
  selected, correct, correctAnswer: "A", dwellMs: i === 0 ? 2000 : 0,
}));
const attempt = { id: "synthetic-attempt", startedAt: 100, submittedAt: 300,
  questions, grade: { correct: 5, wrong: 2, blank: 1,
    items: questions.map(q => ({ ...q, scoreDelta: q.correct ? 1 : 0, solution: "" })) } };
const bind = (questionId, requiredSkillIds = ["kc-linear"], extra = {}) => ({
  attemptId: attempt.id, questionId, itemRevision: 1, graphVersion: "fixture-v1",
  contentSha256: "a".repeat(64), frozenAt: 90, reviewStatus: "approved",
  requiredSkillIds, independence: "independent", ...extra,
});
const bindings = [
  bind("q1"), bind("q2", ["kc-linear", "kc-coordinate"]), bind("q3"),
  bind("q4", ["kc-linear"]), bind("q5", ["kc-linear"], { independence: "unknown" }),
  bind("q6", ["kc-linear"], { independence: "assisted" }),
  bind("q7", ["kc-linear"], { reviewStatus: "draft" }),
];
const snapshot = projectExamEvidence(attempt, bindings);
assert.deepEqual(snapshot.counts, { correct: 5, wrong: 2, blank: 1 });
assert.deepEqual(snapshot.observed.map(q => q.eligibility),
  ["candidate", "composite_only", "blank", "candidate", "independence_unknown", "assisted", "draft_mapping", "legacy_unbound"]);
assert.equal(snapshot.observed[1].dwellMs, null);
assert.equal(snapshot.candidates.length, 2);
assert.deepEqual(snapshot.candidates.map(q => q.correct), [true, false]);
assert.equal(snapshot.calibrationStatus, "uncalibrated");
assert.equal(snapshot.status, "partial");
assert.deepEqual(projectExamEvidence(attempt, bindings), snapshot);
assert.equal(projectExamEvidence(attempt).candidates.length, 0);
assert.throws(() => projectExamEvidence(attempt, [bind("q1"), bind("q1")]), /BINDING/);
assert.throws(() => projectExamEvidence(attempt, [bind("q1", ["kc-linear"], { frozenAt: 101 })]), /BINDING/);
assert.throws(() => projectExamEvidence(attempt, [bind("q1", ["kc-linear"], { attemptId: "other" })]), /BINDING/);
assert.throws(() => projectExamEvidence(attempt, [bind("q1", ["kc-linear","kc-linear"])]), /BINDING/);
assert.throws(() => projectExamEvidence(attempt, [bind("absent")]), /BINDING/);
assert.throws(() => projectExamEvidence({ ...attempt, grade: { ...attempt.grade, correct: 8 } }), /TOTAL/);
assert.throws(() => projectExamEvidence({ ...attempt, questions: [ ...questions, questions[0] ] }), /DUPLICATE/);
assert.throws(() => projectExamEvidence({ ...attempt, questions: questions.map((q,i) => i===0 ? { ...q, correct:false } : q) }), /MISMATCH/);
console.log(JSON.stringify({ fixture: "synthetic", assertions: "PASS", ...snapshot }, null, 2));
