import assert from "node:assert/strict";
import {validAssignment,assignmentStatus,scoreLabel,canStartAssignment,assignmentDateLabel} from
 "../src/features/platform/student-class-assignment-model";
const original={
 id:"55555555-5555-4555-8555-555555555555",title:"老师的作业",
 lifecycle:"published" as const,published_at:"2026-11-17T10:00:00.000Z",
 sentence_count:2,receipt_status:"not_started",claimed:false,submitted:false,
 attempt_count:0,best_score:null,feedback_count:0,
};
assert.ok(validAssignment(original));
assert.equal(assignmentStatus(original),"待开始");
assert.equal(assignmentStatus({...original,claimed:true}),"练习中");
assert.equal(assignmentStatus({...original,submitted:true}),"已提交");
assert.equal(assignmentStatus({...original,lifecycle:"closed"}),"已结束");
assert.equal(scoreLabel(null),"暂无评分");
assert.equal(scoreLabel(87.64),"87.6 分");
assert.equal(validAssignment({...original,best_score:117}),false);
assert.equal(validAssignment({...original,attempt_count:-1}),false);
assert.equal(validAssignment({...original,title:""}),false);
assert.equal(validAssignment({...original,id:"other-teacher"}),false);
console.log("STUDENT_CLASS_ASSIGNMENT_MODEL=PASS statuses=4 source=verified");

const future={...original,availability:"scheduled" as const,starts_at:"2026-12-03T16:00:00Z",due_at:"2026-12-05T16:00:00Z"};
assert.equal(assignmentStatus(future),"未到开始日期");
assert.equal(canStartAssignment(future),false);
assert.equal(assignmentDateLabel(future),"2026-12-04 至 2026-12-05（北京时间）");
assert.equal(canStartAssignment({...future,availability:"open"},Date.parse("2026-12-05T16:00:00Z")),false);
assert.equal(canStartAssignment({...future,availability:"open"},Date.parse("2026-12-04T00:00:00Z")),true);
console.log("STUDENT_ASSIGNMENT_SCHEDULE_PASS");
