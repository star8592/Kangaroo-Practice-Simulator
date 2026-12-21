import type { ExamAttemptRecord } from "./attempt-store";

/** Offline host adapter, not a scoring engine. Only a future server-owned frozen
 * manifest can supply bindings. Never accept these fields from exam clients. */
export type DiagnosticBinding = {
  attemptId: string;
  questionId: string;
  itemRevision: number;
  contentSha256: string;
  graphVersion: string;
  frozenAt: number;
  reviewStatus: "approved" | "draft";
  requiredSkillIds: readonly string[];
  independence: "independent" | "assisted" | "unknown";
};
type Attempt = Pick<ExamAttemptRecord, "id" | "startedAt" | "submittedAt" | "grade" | "questions">;
type Eligibility = "candidate" | "blank" | "legacy_unbound" | "draft_mapping"
  | "missing_skill" | "composite_only" | "independence_unknown" | "assisted";
type Observation = {
  questionId: string;
  result: "correct" | "wrong" | "blank";
  eligibility: Eligibility;
  dwellMs: number | null;
  binding?: { itemRevision: number; graphVersion: string; contentSha256: string; skillIds: readonly string[] };
};
export type DiagnosticEvidenceCandidate = {
  eventId: string;
  itemId: string;
  itemRevision: number;
  graphVersion: string;
  skillId: string;
  correct: boolean;
  assisted: false;
};

function nonempty(value: string) { return typeof value === "string" && value.trim().length > 0; }

export function projectExamEvidence(attempt: Attempt, bindings: readonly DiagnosticBinding[] = []) {
  if (!nonempty(attempt.id) || !Number.isFinite(attempt.startedAt) ||
      !Number.isFinite(attempt.submittedAt) || attempt.submittedAt < attempt.startedAt) {
    throw new Error("INVALID_ATTEMPT");
  }
  const questions = new Map(attempt.questions.map(q => [q.questionId, q]));
  const gradeItems = new Map(attempt.grade.items.map(q => [q.questionId, q]));
  if (questions.size !== attempt.questions.length || gradeItems.size !== attempt.grade.items.length ||
      questions.size !== gradeItems.size) throw new Error("DUPLICATE_OR_INCOMPLETE_QUESTION");
  const byQuestion = new Map<string, DiagnosticBinding>();
  for (const b of bindings) {
    if (b.attemptId !== attempt.id || !questions.has(b.questionId) || byQuestion.has(b.questionId) ||
        !Number.isInteger(b.itemRevision) || b.itemRevision < 1 ||
        !/^[0-9a-f]{64}$/.test(b.contentSha256) || !nonempty(b.graphVersion) ||
        !Number.isFinite(b.frozenAt) || b.frozenAt > attempt.startedAt ||
        !["approved", "draft"].includes(b.reviewStatus) ||
        !["independent", "assisted", "unknown"].includes(b.independence) ||
        !b.requiredSkillIds.every(nonempty) || new Set(b.requiredSkillIds).size !== b.requiredSkillIds.length) {
      throw new Error("INVALID_OR_DUPLICATE_BINDING");
    }
    byQuestion.set(b.questionId, b);
  }
  const observed: Observation[] = [];
  const candidates: DiagnosticEvidenceCandidate[] = [];
  for (const q of attempt.questions) {
    const g = gradeItems.get(q.questionId);
    if (!nonempty(q.questionId) || !g || g.correct !== q.correct ||
        g.correctAnswer !== q.correctAnswer || g.selected !== q.selected ||
        g.questionNo !== q.questionNo || g.points !== q.points ||
        ![true, false, null].includes(q.correct) ||
        (q.correct === null ? Boolean(q.selected) : !nonempty(q.selected ?? ""))) {
      throw new Error("ATTEMPT_SCORE_MISMATCH");
    }
    const b = byQuestion.get(q.questionId);
    const result = q.correct === null ? "blank" : q.correct ? "correct" : "wrong";
    const eligibility: Eligibility = result === "blank" ? "blank"
      : !b ? "legacy_unbound"
      : b.reviewStatus !== "approved" ? "draft_mapping"
      : b.requiredSkillIds.length === 0 ? "missing_skill"
      : b.requiredSkillIds.length !== 1 ? "composite_only"
      : b.independence === "unknown" ? "independence_unknown"
      : b.independence === "assisted" ? "assisted"
      : "candidate";
    observed.push({
      questionId: q.questionId, result, eligibility,
      dwellMs: Number.isFinite(q.dwellMs) && q.dwellMs > 0 ? q.dwellMs : null,
      ...(b ? { binding: { itemRevision: b.itemRevision, graphVersion: b.graphVersion,
        contentSha256: b.contentSha256, skillIds: [...b.requiredSkillIds] } } : {}),
    });
    if (eligibility === "candidate" && b && typeof q.correct === "boolean") {
      candidates.push({
        eventId: JSON.stringify([attempt.id, q.questionId, b.itemRevision, b.graphVersion, b.requiredSkillIds[0]]),
        itemId: q.questionId, itemRevision: b.itemRevision, graphVersion: b.graphVersion,
        skillId: b.requiredSkillIds[0], correct: q.correct, assisted: false,
      });
    }
  }
  const counts = {correct: observed.filter(q => q.result === "correct").length,
    wrong: observed.filter(q => q.result === "wrong").length,
    blank: observed.filter(q => q.result === "blank").length};
  if (counts.correct !== attempt.grade.correct || counts.wrong !== attempt.grade.wrong ||
      counts.blank !== attempt.grade.blank) throw new Error("ATTEMPT_TOTAL_MISMATCH");
  return { schemaVersion: "exam-evidence-v1" as const, attemptId: attempt.id,
    status: (observed.length > 0 && candidates.length === observed.length ? "candidate_only" : "partial") as "candidate_only" | "partial",
    calibrationStatus: "uncalibrated" as const, counts, observed, candidates };
}
