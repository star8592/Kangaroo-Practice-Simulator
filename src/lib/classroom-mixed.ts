import type {PoolClient} from 'pg';
import {ClassroomFailure} from './classroom-web-core';
import {lockHomeworkStudent,readHomeworkProgress,submitHomework} from './classroom-submission';

// The first compatible release is the safe rollback target: it understands
// existing bundles but does not create new ones. A later normal code release
// changes this default to true. The explicit switch also lets an authorized
// operator suspend creation without disabling practice, history or hand-in.
const MIXED_CREATION_DEFAULT=false;
export function mixedCreationEnabled(){
 const setting=process.env.SOCTHINK_MIXED_HOMEWORK_CREATE;
 return setting==="1"||(setting!=="0"&&MIXED_CREATION_DEFAULT);
}

// New mixed assignments deliberately use a single UUID across the two
// existing component tables. Standalone assignments have independently
// generated UUIDs. Match the entire tenant/class/teacher identity and reject
// a personal-word component. Never infer a pair from title or date similarity.
export async function mixedPair(db:PoolClient,tenant:string,assignment:string){
 const r=await db.query<{class_id:string;active:boolean}>(
  "SELECT s.class_id,(s.lifecycle='published' AND s.due_at>now() AND w.expires_at>now()) AS active FROM accent.class_assignments s JOIN accent.word_assignments w ON w.tenant_id=s.tenant_id AND w.id=s.id AND w.class_id=s.class_id AND w.assigned_by=s.assigned_by WHERE s.tenant_id=$1 AND s.id=$2 AND w.target_student_id IS NULL",[tenant,assignment]);
 return r.rows[0]??null;
}
// Shared lifecycle lock: take it before reading component state for scoring
// or final submission, and exclusively before the teacher changes dates.
// Shared locks let different students practise concurrently.
export async function lockMixedLifecycle(db:PoolClient,tenant:string,assignment:string,write=false){
 const fn=write?'pg_advisory_xact_lock':'pg_advisory_xact_lock_shared';
 await db.query('SELECT '+fn+'(hashtextextended($1,0))',['mixed-lifecycle:'+tenant+':'+assignment]);
}
export async function mixedProgress(db:PoolClient,tenant:string,assignment:string,student:string){
 const pair=await mixedPair(db,tenant,assignment);
 if(!pair)return null;
 const sentence=await readHomeworkProgress(db,'sentence',tenant,assignment,student);
 const word=await readHomeworkProgress(db,'word',tenant,assignment,student);
 const receipt=await db.query("SELECT s.submitted_at AS sentence_at,w.submitted_at AS word_at FROM accent.assignment_receipts s JOIN accent.word_assignment_receipts w ON w.tenant_id=s.tenant_id AND w.assignment_id=s.assignment_id AND w.student_id=s.student_id WHERE s.tenant_id=$1 AND s.assignment_id=$2 AND s.student_id=$3",[tenant,assignment,student]);
 const own=receipt.rows[0];
 return {kind:'mixed' as const,assignment_id:assignment,active:pair.active,
  sentence,word,done:sentence.done+word.done,total:sentence.total+word.total,
  submitted:Boolean(own?.sentence_at&&own?.word_at),
  ready_to_submit:pair.active&&sentence.total>0&&word.total>0&&sentence.done===sentence.total&&word.done===word.total,
  word_practice_path:'/english/pronunciation/app/w/'+tenant+'/'+assignment};
}
export async function submitMixed(db:PoolClient,tenant:string,assignment:string,student:string){
 // Both component receipts are committed or rolled back by the caller's tx.
 // Lock in fixed order; component scoring obtains only its own student lock.
 await lockMixedLifecycle(db,tenant,assignment);
 await lockHomeworkStudent(db,'sentence',tenant,assignment,student);
 await lockHomeworkStudent(db,'word',tenant,assignment,student);
 const progress=await mixedProgress(db,tenant,assignment,student);
 if(!progress?.active)throw new ClassroomFailure(409,'作业已结束');
 if(!progress.ready_to_submit)throw new ClassroomFailure(409,'请完成全部单词和句子练习后再提交');
 const sentence=await submitHomework(db,'sentence',tenant,assignment,student);
 const word=await submitHomework(db,'word',tenant,assignment,student);
 const submittedAt=new Date(Math.max(Date.parse(sentence.submitted_at),Date.parse(word.submitted_at))).toISOString();
 // Do not mix scores from different scoring modalities or claim class rank.
 return {submitted:true,kind:'mixed',assignment_id:assignment,submitted_at:submittedAt,
  new_submission:sentence.new_submission||word.new_submission,
  done:progress.done,total:progress.total,score:null,finish_order:null,
  component_scores:{sentence:sentence.score,word:word.score},
  badges:[{code:'complete',label:'全部练习已完成'}],voice:'complete'};
}
