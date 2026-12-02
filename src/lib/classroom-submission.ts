import type {PoolClient} from 'pg';
import {ClassroomFailure} from './classroom-web-core';
export type HomeworkKind='sentence'|'word';
// Old clients remain compatible; the new client explicitly opts into saving
// individual recordings without automatically handing in the assignment.
export const manualSubmission=(headers:Headers)=>headers.get('x-homework-submit-mode')==='explicit-v1';
export async function lockHomeworkStudent(db:PoolClient,kind:HomeworkKind,tenant:string,assignment:string,student:string){await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`submit-student:${kind}:${tenant}:${assignment}:${student}`]);}
export async function lockHomeworkAssignment(db:PoolClient,kind:HomeworkKind,tenant:string,assignment:string){await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`submit:${kind}:${tenant}:${assignment}`]);}
function tables(kind:HomeworkKind){
 const word=kind==='word';
 const receipts=word?'accent.word_assignment_receipts':'accent.assignment_receipts';
 const items=word?'accent.word_assignment_items':'accent.class_assignment_items';
 const target=word?'id':'sentence_id';
 const evidence=word?`SELECT a.student_id,a.item_id AS target,a.score::float8 AS score,a.model_version,a.recorded_at AS at,a.id AS attempt FROM accent.word_assignment_attempts a WHERE a.tenant_id=$1 AND a.assignment_id=$2`:
 `SELECT a.student_id,a.sentence_id AS target,p.reference_score::float8 AS score,p.model_version,a.linked_at AS at,a.attempt_id AS attempt FROM accent.assignment_attempt_links a JOIN accent.pronunciation_assessments p ON p.tenant_id=a.tenant_id AND p.attempt_id=a.attempt_id WHERE a.tenant_id=$1 AND a.assignment_id=$2`;
 return {receipts,items,target,evidence};
}
export async function readHomeworkProgress(db:PoolClient,kind:HomeworkKind,tenant:string,assignment:string,student:string){
 const {items,target,evidence}=tables(kind);
 const progress=await db.query(`WITH ev AS (${evidence}) SELECT count(*)::int AS total,count(*) FILTER(WHERE EXISTS(SELECT 1 FROM ev WHERE ev.target=i.${target} AND ev.student_id=$3 AND ev.score BETWEEN 0 AND 100))::int AS done FROM ${items} i WHERE i.tenant_id=$1 AND i.assignment_id=$2`,[tenant,assignment,student]);
 return progress.rows[0] as {total:number;done:number};
}
export async function submitHomework(db:PoolClient,kind:HomeworkKind,tenant:string,assignment:string,student:string){
 const {receipts,items,target,evidence}=tables(kind);
 // Keep the submission score snapshot stable even during concurrent scoring.
 await lockHomeworkStudent(db,kind,tenant,assignment,student);
 await lockHomeworkAssignment(db,kind,tenant,assignment);
 const {total,done}=await readHomeworkProgress(db,kind,tenant,assignment,student);
 if(!total||done!==total)throw new ClassroomFailure(409,`还有 ${Math.max(0,total-done)} 项练习未完成，请先完成有效录音评分`);
 // Preserve the original receipt on retries and on already submitted legacy homework.
 const changed=await db.query(`UPDATE ${receipts} SET status='submitted',submitted_at=clock_timestamp(),updated_at=clock_timestamp() WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3 AND status='in_progress' AND submitted_at IS NULL RETURNING submitted_at`,[tenant,assignment,student]);
 const own=await db.query(`SELECT submitted_at FROM ${receipts} WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3 AND submitted_at IS NOT NULL`,[tenant,assignment,student]);
 if(!own.rows.length)throw new ClassroomFailure(409,'当前作业状态不能提交，请联系老师');
 // Feedback is based on the latest valid score per assigned item as of that
 // student's first submission; later re-practice cannot alter that snapshot.
 const result=await db.query(`WITH ev AS (${evidence}), eligible AS (SELECT r.student_id,r.submitted_at FROM ${receipts} r WHERE r.tenant_id=$1 AND r.assignment_id=$2 AND r.submitted_at IS NOT NULL), latest AS (SELECT DISTINCT ON (ev.student_id,ev.target) ev.student_id,ev.target,ev.score,ev.model_version FROM ev JOIN eligible r ON r.student_id=ev.student_id JOIN ${items} i ON i.tenant_id=$1 AND i.assignment_id=$2 AND i.${target}=ev.target WHERE ev.at<=r.submitted_at AND ev.score BETWEEN 0 AND 100 ORDER BY ev.student_id,ev.target,ev.at DESC,ev.attempt DESC), scores AS (SELECT student_id,avg(score)::float8 AS average,count(*)::int AS n,count(DISTINCT model_version)::int AS versions,min(model_version) AS version FROM latest GROUP BY student_id), mine AS (SELECT * FROM scores WHERE student_id=$3) SELECT mine.average,mine.n,mine.versions,mine.version,(SELECT count(*)::int FROM eligible e JOIN eligible m ON m.student_id=$3 WHERE (e.submitted_at,e.student_id)<(m.submitted_at,m.student_id))+1 AS finish_order,(SELECT count(*)::int FROM scores s WHERE s.n=$4 AND s.versions=1 AND s.version=mine.version AND s.student_id<>$3) AS comparable_peers,(SELECT count(*)::int FROM eligible e WHERE e.student_id<>$3) AS submitted_peers,EXISTS(SELECT 1 FROM scores s WHERE s.n=$4 AND s.versions=1 AND s.version=mine.version AND s.student_id<>$3 AND s.average=mine.average) AS tied,NOT EXISTS(SELECT 1 FROM scores s WHERE s.n=$4 AND s.versions=1 AND s.version=mine.version AND s.average>mine.average) AS highest FROM mine`,[tenant,assignment,student,total]);
 const row=result.rows[0];
 const score=row&&row.n===total&&Number.isFinite(row.average)?Math.round(row.average*10)/10:null;
 const order=row?.finish_order??null;
 const highest=Boolean(score!==null&&row.versions===1&&row.version&&row.version!=='unspecified'&&row.comparable_peers>0&&row.comparable_peers===row.submitted_peers&&row.highest);
 const badges=[{code:'complete',label:'坚持完成'}];
 if(order===1)badges.push({code:'first',label:'本次第1个提交'});
 else if(order!==null&&order<=3)badges.push({code:'early',label:'交得快'});
 if(score!==null&&score>=90)badges.push({code:'high',label:'发音表现出色'});
 if(highest)badges.push({code:'highest',label:row.tied?'当前并列最高分':'当前最高分'});
 return {submitted:true,assignment_id:assignment,submitted_at:own.rows[0].submitted_at,new_submission:changed.rows.length===1,total,done,score,finish_order:order,badges,voice:order===1?'first':score!==null&&score>=90?'high':'complete'};
}
