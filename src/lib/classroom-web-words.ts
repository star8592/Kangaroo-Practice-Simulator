import {publicationId,lockPublication} from "./classroom-publication";
import {mixedPair,mixedProgress,submitMixed,lockMixedLifecycle} from "./classroom-mixed";
import {classroomDeadline} from "./classroom-deadline";
import {manualSubmission,submitHomework,lockHomeworkStudent,lockHomeworkAssignment,readHomeworkProgress} from "./classroom-submission";
import crypto from "node:crypto";
import path from "node:path";
import {readFile,unlink} from "node:fs/promises";
import type {NextRequest} from "next/server";
import type {PoolClient} from "pg";
import {classInvitationLink} from "./classroom-invitations";
import {type Actor,ClassroomFailure,digest,enrolled,id,jsonBody,newShareToken,teacher,tx,txt} from "./classroom-web-core";
import {readClassroomReference,prepareClassroomReferences} from "./classroom-reference-audio";
import {buildWordRetestEvidence} from "./classroom-teacher-review";
import {scoreClassroomAudio,saveClassroomRecording,classroomRecordingRoot} from "./classroom-web-assessment";

/** Strict target words, not 12-character pseudo-sentences.
 * Caller/teacher owns exact word spelling; punctuation-only and translations
 * cannot be turned into targets. Scores are separate from sentence scores.
 */
export function validWordTarget(value:unknown):string {
 if(typeof value!=="string")throw new ClassroomFailure(400,"单词内容不是文本");
 const word=value.trim().replace(/\s+/g," ");
 if(word.length>60||!/^(?:(?:Mr|Mrs|Ms)\. )?[A-Za-z]+(?:['-][A-Za-z]+)*(?: [A-Za-z]+(?:['-][A-Za-z]+)*){0,3}$/.test(word))
  throw new ClassroomFailure(400,"请只填写英文单词或不超过4词的英文短语");
 return word;
}
export function words(value:unknown):string[]{
 if(!Array.isArray(value)||value.length<1||value.length>40)
  throw new ClassroomFailure(400,"一次请选择1—40个单词或短语");
 const approved=value.map(validWordTarget);
 if(new Set(approved.map(x=>x.toLowerCase())).size!==approved.length)
  throw new ClassroomFailure(400,"单词列表包含重复内容");
 return approved;
}
async function wordInvite(db:PoolClient,tenant:string,raw:string,actor:Actor){
 const found=await db.query([
  "SELECT id,class_id,title,target_student_id FROM accent.word_assignments",
  "WHERE tenant_id=$1 AND token_digest=decode($2,'hex') AND expires_at>now()"
 ].join(" "),[tenant,digest(raw)]);
 if(!found.rows.length)throw new ClassroomFailure(404,"单词作业链接已过期或不存在");
 if(found.rows[0].target_student_id&&found.rows[0].target_student_id!==actor.accountId)throw new ClassroomFailure(403,"这份个人复习作业不属于当前账号");
 return found.rows[0] as {id:string;class_id:string;title:string};
}
// Direct entry is an identifier, never an invitation or a credential.
// Each request independently verifies the current enrollment and task expiry.
async function directWordAssignment(db:PoolClient,tenant:string,raw:string,actor:Actor,allowClosed=false){
 const found=await db.query("SELECT id,class_id,title,target_student_id,expires_at>now() AS active FROM accent.word_assignments WHERE tenant_id=$1 AND id=$2",[tenant,id(raw)]);
 if(!found.rows.length)throw new ClassroomFailure(404,"单词作业不存在");
 const assignment=found.rows[0];await enrolled(db,actor,tenant,assignment.class_id);
 if(assignment.target_student_id&&assignment.target_student_id!==actor.accountId)throw new ClassroomFailure(403,"这份个人复习作业不属于当前账号");
 const pair=await mixedPair(db,tenant,assignment.id);
 if(!allowClosed&&pair&&!pair.active)throw new ClassroomFailure(409,"整份作业已结束");
 if(!allowClosed&&!assignment.active)throw new ClassroomFailure(409,"单词作业已结束");
 return assignment as {id:string;class_id:string;title:string;active:boolean};
}
function shareUrl(tenant:string,raw:string){
 return "https://socthink.cn/english/pronunciation/app/w/"+tenant+"/"+raw;
}
async function listWordProgress(db:PoolClient,tenant:string,assignment:string,student:string){
 const attempts=await db.query([
  "SELECT a.id AS attempt_id,a.item_id,a.score,a.model_version,a.recorded_at",
  "FROM accent.word_assignment_attempts a WHERE a.tenant_id=$1",
  "AND a.assignment_id=$2 AND a.student_id=$3",
  "ORDER BY a.recorded_at DESC LIMIT 150"
 ].join(" "),[tenant,assignment,student]);
 const receipt=await db.query([
  "SELECT status,claimed_at,submitted_at FROM accent.word_assignment_receipts",
  "WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3"
 ].join(" "),[tenant,assignment,student]);
 return {attempts:attempts.rows,status:receipt.rows[0]?.status||"not_started",
  submitted:receipt.rows[0]?.status==="submitted"};
}
export async function wordHomeworkHandler(req:NextRequest,p:string[],actor:Actor):Promise<unknown|Response|undefined>{
 if(p[0]==="student"&&p[1]==="tenants"&&p[3]==="word-assignments"&&p.length===6){
  const tenant=id(p[2]),assignmentId=id(p[4]);
  if(p[5]==="open"&&req.method==="POST")return tx({tenant,account:actor.accountId},async db=>{
   await directWordAssignment(db,tenant,assignmentId,actor);
   await db.query("INSERT INTO accent.word_assignment_receipts(tenant_id,assignment_id,student_id,status) VALUES($1,$2,$3,'in_progress') ON CONFLICT(tenant_id,assignment_id,student_id) DO NOTHING",[tenant,assignmentId,actor.accountId]);
   return {practice_path:"/english/pronunciation/app/w/"+tenant+"/"+assignmentId};
  });
  if(p[5]==="detail"&&req.method==="GET")return tx({tenant,account:actor.accountId},async db=>{
   const w=await directWordAssignment(db,tenant,assignmentId,actor,true);
   const items=await db.query("SELECT ordinal,target_word AS sentence FROM accent.word_assignment_items WHERE tenant_id=$1 AND assignment_id=$2 ORDER BY ordinal",[tenant,assignmentId]);
   const progress=await listWordProgress(db,tenant,assignmentId,actor.accountId);
   return {task:{assignment_id:assignmentId,title:w.title,lifecycle:w.active?'published':'closed',items:items.rows},history:{receipt_status:progress.status,submitted:progress.submitted,attempt_count:progress.attempts.length,attempts:progress.attempts.map(x=>({attempt_id:x.attempt_id,score:x.score,time:x.recorded_at,model_version:x.model_version})),teacher_feedback:[]}};
  });
  return undefined;
 }
 if(p[0]!=="tenants"||p.length<4)return undefined;
 const tenant=id(p[1]);
 // Teacher-owned creation, listing and reports use the SAME verified class ACL.
 if(p[2]==="classes"&&p.length===5&&p[4]==="word-reference-prewarm"&&req.method==="POST"){
  const cl=id(p[3]),body=await jsonBody(req,4000),targets=words(body.words);
  if(targets.length>5||body.rights_confirmed!==true)throw new ClassroomFailure(400,"每批最多5个已确认教学权限的词汇");
  await tx({tenant,account:actor.accountId},async db=>{await teacher(db,actor,tenant,cl);});
  await prepareClassroomReferences(targets,'word');return {ready:true,count:targets.length};
 }
 if(p[2]==="classes"&&p.length===5&&(p[4]==="word-assignments"||req.method==="POST"&&["personal-word-assignments","word-assignments-idempotent","personal-word-assignments-idempotent"].includes(p[4]))){
  const cl=id(p[3]);
  if(req.method==="POST"){
   const body=await jsonBody(req,16000);
   const title=txt(body.title,160,2),targets=words(body.words);
   const due=classroomDeadline(body);
   const personal=p[4].startsWith("personal-word-assignments");
   const dedup=p[4].endsWith("-idempotent");
   if(dedup&&typeof body.end_date!=="string")throw new ClassroomFailure(400,"请明确设置作业截止日期");
   const target=personal?id(body.target_student_id as string):null;
   if(!personal&&body.target_student_id!=null)throw new ClassroomFailure(400,"个人作业请使用个人复习接口");
   if(body.rights_confirmed!==true)throw new ClassroomFailure(400,"请确认教材内容可用于本班教学");
   const raw=newShareToken(),assignment=dedup?publicationId("word-assignment",[tenant,actor.accountId,cl,target,title,body.end_date,targets]):crypto.randomUUID();
   return tx({tenant,account:actor.accountId},async db=>{
    await teacher(db,actor,tenant,cl);
    if(target){
     const member=await db.query("SELECT 1 FROM accent.class_enrollments e JOIN accent.memberships m ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.account_id=$3 AND e.role='student' AND m.role='student' AND m.state='active'",[tenant,cl,target]);
     if(!member.rows.length)throw new ClassroomFailure(403,"该学生不属于本班");
    }
    if(dedup){
     await lockPublication(db,tenant,assignment);
     const previous=await db.query("SELECT title,target_student_id,expires_at FROM accent.word_assignments WHERE tenant_id=$1 AND id=$2 AND class_id=$3 AND assigned_by=$4 AND target_student_id IS NOT DISTINCT FROM $5::uuid",[tenant,assignment,cl,actor.accountId,target]);
     if(previous.rows.length){
      const content=await db.query("SELECT target_word FROM accent.word_assignment_items WHERE tenant_id=$1 AND assignment_id=$2 ORDER BY ordinal",[tenant,assignment]);
      if(previous.rows[0].title!==title||JSON.stringify(content.rows.map(x=>x.target_word))!==JSON.stringify(targets)||await mixedPair(db,tenant,assignment))throw new ClassroomFailure(409,"已发布作业内容不同，请核对历史作业");
      return {assignment_id:assignment,title,count:targets.length,share_url:null,target_student_id:target,expires_at:previous.rows[0].expires_at,replayed:true};
     }
    }
    for(const target of targets)if(!await readClassroomReference(target,'word'))throw new ClassroomFailure(409,"单词示范音尚未准备好，请重新发布");
    await db.query([
     "INSERT INTO accent.word_assignments",
     "(tenant_id,id,class_id,assigned_by,title,token_digest,expires_at,target_student_id)",
     "VALUES($1,$2,$3,$4,$5,decode($6,'hex'),$8,$7)"
    ].join(" "),[tenant,assignment,cl,actor.accountId,title,digest(raw),target,due]);
    for(let i=0;i<targets.length;i++)
     await db.query([
      "INSERT INTO accent.word_assignment_items(tenant_id,assignment_id,ordinal,target_word)",
      "VALUES($1,$2,$3,$4)"
     ].join(" "),[tenant,assignment,i+1,targets[i]]);
    return {assignment_id:assignment,title,count:targets.length,share_url:shareUrl(tenant,raw),target_student_id:target};
   });
  }
  if(req.method==="GET")return tx({tenant,account:actor.accountId},async db=>{
   await teacher(db,actor,tenant,cl);
   const result=await db.query([
    "SELECT a.id,a.title,a.created_at,a.expires_at,a.target_student_id,",
    "(SELECT count(*)::int FROM accent.word_assignment_items i WHERE i.tenant_id=a.tenant_id AND i.assignment_id=a.id) AS word_count,",
    "(SELECT count(*)::int FROM accent.word_assignment_receipts r WHERE r.tenant_id=a.tenant_id AND r.assignment_id=a.id AND r.status='submitted') AS submitted",
    "FROM accent.word_assignments a WHERE a.tenant_id=$1 AND a.class_id=$2 AND NOT EXISTS(SELECT 1 FROM accent.class_assignments s WHERE s.tenant_id=a.tenant_id AND s.id=a.id AND s.class_id=a.class_id AND s.assigned_by=a.assigned_by AND a.target_student_id IS NULL)",
    "ORDER BY a.created_at DESC LIMIT 100"
   ].join(" "),[tenant,cl]);
   return {assignments:result.rows};
  });
 }
 if(p[2]==="word-assignments"&&p.length===5&&["renew","close","window"].includes(p[4])&&req.method==="POST"){
  const assignment=id(p[3]);
  return tx({tenant,account:actor.accountId},async db=>{
   const r=await db.query("SELECT class_id,title,target_student_id,expires_at,created_at FROM accent.word_assignments WHERE tenant_id=$1 AND id=$2 FOR UPDATE",
    [tenant,assignment]);
   if(!r.rows.length)throw new ClassroomFailure(404,"单词作业不存在");
   await teacher(db,actor,tenant,r.rows[0].class_id);
   if(await mixedPair(db,tenant,assignment))throw new ClassroomFailure(409,"请在整份混合作业中管理截止日期和分享链接");
   if(p[4]==="window"){
    const due=classroomDeadline(await jsonBody(req),Date.now(),true);
    const changed=await db.query("UPDATE accent.word_assignments SET expires_at=$3 WHERE tenant_id=$1 AND id=$2 AND created_at<$3 RETURNING id,expires_at",[tenant,assignment,due]);
    if(!changed.rows.length)throw new ClassroomFailure(409,"无法调整该作业截止日期");
    return {...changed.rows[0],due_at:changed.rows[0].expires_at,original_link_preserved:true};
   }
   if(p[4]==="close"){
    await db.query("UPDATE accent.word_assignments SET expires_at=GREATEST(now(),created_at+interval '1 microsecond') WHERE tenant_id=$1 AND id=$2",
     [tenant,assignment]);
    return {closed:true,assignment_id:assignment};
   }
   if(Date.parse(r.rows[0].expires_at)<=Date.now())throw new ClassroomFailure(409,"请先重新开放该作业");
   const raw=newShareToken();
   await db.query([
    "UPDATE accent.word_assignments SET token_digest=decode($3,'hex')",
    "WHERE tenant_id=$1 AND id=$2"
   ].join(" "),[tenant,assignment,digest(raw)]);
   return {renewed:true,assignment_id:assignment,title:r.rows[0].title,share_url:shareUrl(tenant,raw),target_student_id:r.rows[0].target_student_id};
  });
 }
 if(p[2]==="word-assignments"&&p.length===5&&p[4]==="report"&&req.method==="GET"){
  const assignment=id(p[3]);
  return tx({tenant,account:actor.accountId},async db=>{
   const r=await db.query("SELECT class_id,title,target_student_id FROM accent.word_assignments WHERE tenant_id=$1 AND id=$2",[tenant,assignment]);
   if(!r.rows.length)throw new ClassroomFailure(404,"未找到这份单词作业");
   await teacher(db,actor,tenant,r.rows[0].class_id);
   const students=await db.query([
    "SELECT e.account_id AS student_id,m.display_name AS name,",
    "(SELECT count(*)::int FROM accent.word_assignment_attempts a WHERE a.tenant_id=e.tenant_id AND a.assignment_id=$3 AND a.student_id=e.account_id) AS attempts,",
    "(SELECT max(a.score)::float8 FROM accent.word_assignment_attempts a WHERE a.tenant_id=e.tenant_id AND a.assignment_id=$3 AND a.student_id=e.account_id) AS best_score,",
    "(SELECT count(DISTINCT a.item_id)::int FROM accent.word_assignment_attempts a WHERE a.tenant_id=e.tenant_id AND a.assignment_id=$3 AND a.student_id=e.account_id) AS completed_words,",
    "COALESCE(r.status='submitted',false) AS submitted",
    "FROM accent.class_enrollments e JOIN accent.memberships m ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id",
    "LEFT JOIN accent.word_assignment_receipts r ON r.tenant_id=e.tenant_id AND r.assignment_id=$3 AND r.student_id=e.account_id",
    "WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.role='student' AND m.state='active' AND ($4::uuid IS NULL OR e.account_id=$4)",
    "ORDER BY m.display_name LIMIT 200"
   ].join(" "),[tenant,r.rows[0].class_id,assignment,r.rows[0].target_student_id]);
   const items=await db.query([
    "SELECT i.id,i.target_word,i.ordinal,round(avg(a.score)::numeric,1)::float8 AS average_score,",
    "count(DISTINCT a.student_id)::int AS student_count",
    "FROM accent.word_assignment_items i LEFT JOIN accent.word_assignment_attempts a",
    "ON a.tenant_id=i.tenant_id AND a.assignment_id=i.assignment_id AND a.item_id=i.id",
    "WHERE i.tenant_id=$1 AND i.assignment_id=$2",
    "GROUP BY i.id,i.target_word,i.ordinal ORDER BY i.ordinal"
   ].join(" "),[tenant,assignment]);
   const history=await db.query([
    "SELECT a.id AS attempt_id,a.student_id,i.target_word AS word,",
    "a.score,a.model_version,a.result_json->>'engine' AS engine,a.recorded_at AS at FROM accent.word_assignment_attempts a",
    "JOIN accent.word_assignment_items i ON i.tenant_id=a.tenant_id AND i.id=a.item_id",
    "WHERE a.tenant_id=$1 AND a.assignment_id=$2",
    "ORDER BY a.recorded_at DESC,a.id DESC LIMIT 300"
   ].join(" "),[tenant,assignment]);
   return {assignment_id:assignment,title:r.rows[0].title,
    total:students.rows.length,submitted:students.rows.filter(x=>x.submitted).length,
    students:students.rows,items:items.rows,attempt_history:history.rows,retest_evidence:r.rows[0].target_student_id?buildWordRetestEvidence(history.rows):[],retest_window_limit:300};
  });
 }
 if(p[2]==="w"&&(p.length===4||p.length===5||p.length===7)){
  const raw=p[3];
  const direct=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(raw);
  const resolve=(db:PoolClient)=>direct?directWordAssignment(db,tenant,raw,actor):wordInvite(db,tenant,raw,actor);
  if(p.length===4&&req.method==="GET")return tx({tenant,account:actor.accountId},async db=>{
   const assignment=await resolve(db);
   // A valid link cannot enroll a student or disclose other students' records.
   const exists=await db.query([
    "SELECT 1 FROM accent.class_enrollments e JOIN accent.memberships m",
    "ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id",
    "WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.account_id=$3",
    "AND e.role='student' AND m.role='student' AND m.state='active'"
   ].join(" "),[tenant,assignment.class_id,actor.accountId]);
   if(!exists.rows.length){
    const invite=await db.query("SELECT rotation,enabled FROM accent.class_invitations WHERE tenant_id=$1 AND class_id=$2",
     [tenant,assignment.class_id]);
    const joinUrl=invite.rows[0]?.enabled?
      classInvitationLink(tenant,assignment.class_id,invite.rows[0].rotation):null;
    return {status:"join_required",assignment_id:assignment.id,title:assignment.title,join_url:joinUrl,items:[]};
   }
   const items=await db.query([
    "SELECT i.id AS item_id,i.target_word AS word,i.ordinal,",
    "EXISTS(SELECT 1 FROM accent.word_assignment_attempts a WHERE a.tenant_id=i.tenant_id AND a.assignment_id=i.assignment_id AND a.item_id=i.id AND a.student_id=$3 AND a.score BETWEEN 0 AND 100) AS completed FROM accent.word_assignment_items i",
    "WHERE i.tenant_id=$1 AND i.assignment_id=$2 ORDER BY i.ordinal"
   ].join(" "),[tenant,assignment.id,actor.accountId]);
   const progress=await listWordProgress(db,tenant,assignment.id,actor.accountId);
   return {assignment_id:assignment.id,title:assignment.title,
    items:items.rows,...progress,bundle:await mixedProgress(db,tenant,assignment.id,actor.accountId)};
  });
  if(p.length===5&&p[4]==="submit"&&req.method==="POST")return tx({tenant,account:actor.accountId},async db=>{
   const assignment=await resolve(db);await enrolled(db,actor,tenant,assignment.class_id);
   return await mixedPair(db,tenant,assignment.id)?submitMixed(db,tenant,assignment.id,actor.accountId):submitHomework(db,'word',tenant,assignment.id,actor.accountId);
  });
  if(p.length===7&&p[4]==="items"&&p[6]==="reference"&&req.method==="GET"){
   const item=id(p[5]);
   const expected=await tx({tenant,account:actor.accountId},async db=>{
    const assignment=await resolve(db);await enrolled(db,actor,tenant,assignment.class_id);
    const found=await db.query("SELECT target_word FROM accent.word_assignment_items WHERE tenant_id=$1 AND assignment_id=$2 AND id=$3",[tenant,assignment.id,item]);
    if(found.rows.length!==1)throw new ClassroomFailure(404,"单词不属于当前作业");return validWordTarget(found.rows[0].target_word);
   });
   const audio=await readClassroomReference(expected,'word');
   if(!audio)throw new ClassroomFailure(404,"单词示范音正在准备，请稍后重试");
   return new Response(new Uint8Array(audio),{headers:{"Content-Type":"audio/mpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Reference-Voice":"kokoro-af-heart"}});
  }
  if(p.length===7&&p[4]==="items"&&p[6]==="attempts"&&req.method==="POST"){
   const item=id(p[5]),requestId=id(req.headers.get("x-request-id")||"");
   const mime=(req.headers.get("content-type")||"").split(";")[0].trim();
   if(mime!=="audio/webm"&&mime!=="audio/mp4")throw new ClassroomFailure(415,"仅支持 WebM/MP4 录音");
   if(Number(req.headers.get("content-length")||0)>2*1024*1024)
    throw new ClassroomFailure(413,"录音超过2MB");
   const bytes=new Uint8Array(await req.arrayBuffer());
   if(bytes.length<1024||bytes.length>2*1024*1024)
    throw new ClassroomFailure(413,"录音内容过短或超出2MB");
   return tx({tenant,account:actor.accountId},async db=>{
    const assignment=await resolve(db);
    await enrolled(db,actor,tenant,assignment.class_id);
    if(await mixedPair(db,tenant,assignment.id)){
     await lockMixedLifecycle(db,tenant,assignment.id);
     if(!(await mixedPair(db,tenant,assignment.id))?.active)throw new ClassroomFailure(409,"整份作业已结束");
    }
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      ["word:"+tenant+":"+assignment.id+":"+actor.accountId+":"+requestId]);
    const existing=await db.query([
     "SELECT id,score,item_id FROM accent.word_assignment_attempts",
     "WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3 AND client_request_id=$4"
    ].join(" "),[tenant,assignment.id,actor.accountId,requestId]);
    if(existing.rows.length){
     // A retried HTTP request is only idempotent for the SAME vocabulary item.
     // Reject a reused request ID for a different word instead of returning the
     // previous word's grade under the wrong question.
     if(existing.rows[0].item_id!==item)
      throw new ClassroomFailure(409,"录音请求编号已属于另一单词，请重新录音");
     const status=await listWordProgress(db,tenant,assignment.id,actor.accountId);
     const progress=await readHomeworkProgress(db,'word',tenant,assignment.id,actor.accountId);
     return {duplicate:true,attempt_id:existing.rows[0].id,score:existing.rows[0].score,submitted:status.submitted,ready_to_submit:progress.total>0&&progress.done===progress.total};
    }
    const found=await db.query([
     "SELECT target_word FROM accent.word_assignment_items WHERE tenant_id=$1 AND assignment_id=$2 AND id=$3"
    ].join(" "),[tenant,assignment.id,item]);
    if(!found.rows.length)throw new ClassroomFailure(403,"单词不属于当前作业");
    const usage=await db.query([
     "SELECT count(*)::int AS n FROM accent.word_assignment_attempts",
     "WHERE tenant_id=$1 AND student_id=$2 AND recorded_at>now()-interval '1 hour'"
    ].join(" "),[tenant,actor.accountId]);
    if(usage.rows[0].n>=40)throw new ClassroomFailure(429,"练习次数较多，请稍后重试");
    // The server chooses the exact target; never accept a score or word from the browser.
    const result=await scoreClassroomAudio(found.rows[0].target_word,bytes,mime);
    await lockHomeworkStudent(db,'word',tenant,assignment.id,actor.accountId);
    const attempt=crypto.randomUUID();
    const file=await saveClassroomRecording(tenant,attempt,mime,bytes);
    try{
     await db.query([
      "INSERT INTO accent.word_assignment_attempts",
      "(tenant_id,id,assignment_id,item_id,student_id,client_request_id,score,model_version,result_json,recording_asset_key,audio_retention_until,recorded_at)",
      "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,now()+interval '30 days',clock_timestamp())"
     ].join(" "),[tenant,attempt,assignment.id,item,actor.accountId,requestId,
      result.score,String(result.engine_version||"unspecified").slice(0,120),JSON.stringify(result),file]);
     await db.query([
      "INSERT INTO accent.word_assignment_receipts(tenant_id,assignment_id,student_id,status)",
      "VALUES($1,$2,$3,'in_progress') ON CONFLICT(tenant_id,assignment_id,student_id) DO NOTHING"
     ].join(" "),[tenant,assignment.id,actor.accountId]);
     const progress=await readHomeworkProgress(db,'word',tenant,assignment.id,actor.accountId);
     const complete=progress.total>0&&progress.done===progress.total;
     if(complete&&!manualSubmission(req.headers)&&!await mixedPair(db,tenant,assignment.id)){
      await lockHomeworkAssignment(db,'word',tenant,assignment.id);
      await db.query("UPDATE accent.word_assignment_receipts SET status='submitted',submitted_at=COALESCE(submitted_at,clock_timestamp()),updated_at=now() WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3 AND status='in_progress'",[tenant,assignment.id,actor.accountId]);
     }
     const state=await listWordProgress(db,tenant,assignment.id,actor.accountId);
     return {duplicate:false,attempt_id:attempt,score:result.score,submitted:state.submitted,ready_to_submit:complete,
      model_version:String(result.engine_version||"unspecified").slice(0,120)};
    }catch(e){await unlink(path.join(classroomRecordingRoot(),file)).catch(()=>undefined);throw e}
   });
  }
 }
 if(p[2]==="word-recordings"&&p.length===4&&req.method==="GET"){
  const attempt=id(p[3]);
  return tx({tenant,account:actor.accountId},async db=>{
   const r=await db.query([
    "SELECT a.student_id,a.recording_asset_key,w.class_id",
    "FROM accent.word_assignment_attempts a JOIN accent.word_assignments w",
    "ON w.tenant_id=a.tenant_id AND w.id=a.assignment_id",
    "WHERE a.tenant_id=$1 AND a.id=$2 AND a.recording_deleted_at IS NULL AND a.audio_retention_until>now()"
   ].join(" "),[tenant,attempt]);
   if(!r.rows.length)throw new ClassroomFailure(404,"录音已过期或不存在");
   const x=r.rows[0];
   if(x.student_id!==actor.accountId)await teacher(db,actor,tenant,x.class_id);
   const key=String(x.recording_asset_key||"");
   if(key!==tenant+"/"+attempt+".mp4"&&key!==tenant+"/"+attempt+".webm")
    throw new ClassroomFailure(404,"录音位置无效");
   const data=await readFile(path.join(classroomRecordingRoot(),key)).catch(()=>null);
   if(!data)throw new ClassroomFailure(404,"录音文件已不可用");
   return new Response(new Uint8Array(data),{status:200,headers:{
    "Content-Type":key.endsWith(".mp4")?"audio/mp4":"audio/webm",
    "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"
   }});
  });
 }
 return undefined;
}
