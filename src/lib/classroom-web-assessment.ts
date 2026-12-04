import {mixedPair,lockMixedLifecycle} from "./classroom-mixed";
import crypto from "node:crypto";
import {manualSubmission,lockHomeworkStudent,lockHomeworkAssignment,readHomeworkProgress} from "./classroom-submission";
import path from "node:path";
import {mkdir,readFile,writeFile,unlink} from "node:fs/promises";
import {NextRequest} from "next/server";
import {buildTeacherReview,buildWeakWordCandidates,readSpeechTiming,buildClassWordSummary,buildTeachingFocusEvidence} from "./classroom-teacher-review";
import {
  type Actor,ClassroomFailure,teacher,enrolled,invite,
  tx,id,jsonBody,classForAssignment
} from "@/lib/classroom-web-core";

export const classroomRecordingRoot=()=>process.env.SOCTHINK_CLASSROOM_RECORDINGS_DIR?.trim()||
  "/var/lib/socthink/accent-classroom/recordings";
function int(v:unknown,lo:number,hi:number):number|null{
  if(v===null||v===undefined)return null;
  if(typeof v!=="number"||!Number.isInteger(v)||v<lo||v>hi)
    throw new ClassroomFailure(400,"参数无效");
  return v;
}
// Feedback allows line breaks but retains the existing length and plain-text boundary.
export function teacherFeedbackText(value:unknown):string{
  if(typeof value!=="string")throw new ClassroomFailure(400,"请填写点评内容");
  const text=value.replace(/\r\n?/g,"\n").trim();
  if([...text].length<1||[...text].length>500||/[<>]/.test(text)||
    [...text].some(ch=>ch!=="\n"&&(ch.charCodeAt(0)<32||ch.charCodeAt(0)===127)))
    throw new ClassroomFailure(400,"点评内容须为1—500字的纯文本");
  return text;
}
export async function scoreClassroomAudio(expected:string,bytes:Uint8Array,mime:string,speechTiming=false):Promise<Record<string,unknown>>{
  const form=new FormData();
  form.append("expected_text",expected);form.append("lang","en");
  if(speechTiming)form.append("speech_timing","true");
  form.append("file",new Blob([new Uint8Array(bytes)],{type:mime}),mime==="audio/mp4"?"voice.mp4":"voice.webm");
  let response:Response;
  try{
    response=await fetch("http://127.0.0.1:18099/pronunciation",{
      method:"POST",body:form,signal:AbortSignal.timeout(35000),cache:"no-store"
    });
  }catch(e){
    const timed=e instanceof Error&&(e.name==="TimeoutError"||e.name==="AbortError");
    throw new ClassroomFailure(timed?504:502,timed?"评分超时，请重试同一录音":"发音评分暂不可用");
  }
  if(!response.ok)throw new ClassroomFailure(502,"评分引擎暂时拒绝录音");
  let result:Record<string,unknown>;
  try{result=await response.json() as Record<string,unknown>}
  catch{throw new ClassroomFailure(502,"评分数据格式不正确")}
  const value=result.score;
  if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>100)
    throw new ClassroomFailure(502,"评分引擎未返回有效分数");
  return result;
}
export async function saveClassroomRecording(tenant:string,attempt:string,mime:string,data:Uint8Array):Promise<string>{
  const dir=path.join(classroomRecordingRoot(),id(tenant));
  await mkdir(dir,{recursive:true,mode:0o700});
  const rel=id(tenant)+"/"+id(attempt)+(mime==="audio/mp4"?".mp4":".webm");
  await writeFile(path.join(classroomRecordingRoot(),rel),data,{flag:"wx",mode:0o600});
  return rel;
}
export async function assessmentHandler(req:NextRequest,p:string[],a:Actor):
  Promise<unknown|Response|undefined>{
  if(p[0]!=="tenants"||p.length<4)return undefined;
  const tenant=id(p[1]);
  if(p[2]==="a"&&p[4]==="items"&&p[6]==="attempts"&&p.length===7&&req.method==="POST"){
    const share=p[3],sentence=id(p[5]),mime=(req.headers.get("content-type")||"").split(";")[0].trim();
    const requestId=id(req.headers.get("x-request-id")||"");
    if(mime!=="audio/webm"&&mime!=="audio/mp4")
      throw new ClassroomFailure(415,"只支持 WebM/MP4 录音");
    const reported=Number(req.headers.get("content-length")||"0");
    if(reported>2*1024*1024)throw new ClassroomFailure(413,"录音超过 2MB");
    const bytes=new Uint8Array(await req.arrayBuffer());
    if(bytes.byteLength<1024||bytes.byteLength>2*1024*1024)
      throw new ClassroomFailure(413,"录音大小无效");
    return tx({tenant,account:a.accountId},async db=>{
      const invitation=await invite(db,tenant,share);
      await enrolled(db,a,tenant,invitation.classId);
      if(await mixedPair(db,tenant,invitation.assignment)){
        await lockMixedLifecycle(db,tenant,invitation.assignment);
        if(!(await mixedPair(db,tenant,invitation.assignment))?.active)throw new ClassroomFailure(409,"整份作业已结束");
      }
      const sentenceRow=await db.query(["SELECT s.english_text FROM accent.class_assignment_items i",
        "JOIN accent.sentence_items s ON s.tenant_id=i.tenant_id AND s.id=i.sentence_id",
        "WHERE i.tenant_id=$1 AND i.assignment_id=$2 AND i.sentence_id=$3"].join(" "),
        [tenant,invitation.assignment,sentence]);
      if(!sentenceRow.rows.length)throw new ClassroomFailure(403,"此句不属于当前作业");
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        ["classroom:"+tenant+":"+invitation.assignment+":"+a.accountId+":"+requestId]);
      const existing=await db.query(["SELECT l.attempt_id,p.result_json FROM accent.assignment_attempt_links l",
        "JOIN accent.pronunciation_assessments p",
        "ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
        "WHERE l.tenant_id=$1 AND l.assignment_id=$2 AND l.student_id=$3 AND l.client_request_id=$4"].join(" "),
        [tenant,invitation.assignment,a.accountId,requestId]);
      if(existing.rows.length){
        const x=existing.rows[0],r=await db.query(["SELECT status FROM accent.assignment_receipts",
          "WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3"].join(" "),
          [tenant,invitation.assignment,a.accountId]);
        const progress=await readHomeworkProgress(db,'sentence',tenant,invitation.assignment,a.accountId);
        return {duplicate:true,attempt_id:x.attempt_id,score:x.result_json?.score,ready_to_submit:progress.total>0&&progress.done===progress.total,
          assessment:x.result_json,submitted:["submitted","completed"].includes(r.rows[0]?.status),student_id:a.accountId};
      }
      const count=await db.query(["SELECT count(*)::int AS n FROM accent.assignment_attempt_links",
        "WHERE tenant_id=$1 AND student_id=$2 AND linked_at>now()-interval '1 hour'"].join(" "),
        [tenant,a.accountId]);
      if(count.rows[0].n>=40)throw new ClassroomFailure(429,"练习次数过多，请稍后再试");
      const result=await scoreClassroomAudio(sentenceRow.rows[0].english_text,bytes,mime,true);
      const timing=readSpeechTiming(result.speech_timing);
      await lockHomeworkStudent(db,'sentence',tenant,invitation.assignment,a.accountId);
      const attempt=crypto.randomUUID(),session=crypto.randomUUID();
      const saved=await saveClassroomRecording(tenant,attempt,mime,bytes);
      try{
        await db.query(["INSERT INTO accent.practice_sessions(tenant_id,id,student_id,class_id)",
          "VALUES($1,$2,$3,$4)"].join(" "),[tenant,session,a.accountId,invitation.classId]);
        await db.query(["INSERT INTO accent.pronunciation_attempts",
          "(tenant_id,id,session_id,sentence_id,student_id,recording_asset_key,status,duration_ms,audio_retention_until)",
          "VALUES($1,$2,$3,$4,$5,$6,'scored',$7,now()+interval '30 days')"].join(" "),
          [tenant,attempt,session,sentence,a.accountId,saved,timing?.duration_ms??0]);
        await db.query(["INSERT INTO accent.pronunciation_assessments",
          "(tenant_id,attempt_id,model_id,model_version,reference_score,result_json)",
          "VALUES($1,$2,$3,$4,$5,$6::jsonb)"].join(" "),
          [tenant,attempt,String(result.engine||"OpenPronounce").slice(0,120),
            String(result.engine_version||"unspecified").slice(0,120),result.score,JSON.stringify(result)]);
        await db.query(["INSERT INTO accent.assignment_attempt_links",
          "(tenant_id,assignment_id,sentence_id,student_id,attempt_id,client_request_id,linked_at)",
          "VALUES($1,$2,$3,$4,$5,$6,clock_timestamp())"].join(" "),
          [tenant,invitation.assignment,sentence,a.accountId,attempt,requestId]);
        await db.query(["INSERT INTO accent.assignment_receipts",
          "(tenant_id,assignment_id,student_id,status,claimed_at)",
          "VALUES($1,$2,$3,'in_progress',now())",
          "ON CONFLICT(tenant_id,assignment_id,student_id) DO NOTHING"].join(" "),
          [tenant,invitation.assignment,a.accountId]);
        const progress=await readHomeworkProgress(db,'sentence',tenant,invitation.assignment,a.accountId);
        const complete=progress.total>0&&progress.done===progress.total;
        if(complete&&!manualSubmission(req.headers)&&!await mixedPair(db,tenant,invitation.assignment)){
          await lockHomeworkAssignment(db,'sentence',tenant,invitation.assignment);
          await db.query(["UPDATE accent.assignment_receipts",
            "SET status='submitted',submitted_at=COALESCE(submitted_at,clock_timestamp()),updated_at=now()",
            "WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3",
            "AND status='in_progress'"].join(" "),
            [tenant,invitation.assignment,a.accountId]);
        }
        const state=await db.query("SELECT submitted_at FROM accent.assignment_receipts WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3",[tenant,invitation.assignment,a.accountId]);
        return {duplicate:false,attempt_id:attempt,score:result.score,
          assessment:result,submitted:Boolean(state.rows[0]?.submitted_at),ready_to_submit:complete,student_id:a.accountId};
      }catch(e){
        await unlink(path.join(classroomRecordingRoot(),saved)).catch(()=>undefined);
        throw e;
      }
    });
  }
  if(p[2]==="assignments"&&p.length>=5){
    const assignment=id(p[3]);
    if(p[4]==="report"&&p.length===5&&req.method==="GET")
      return tx({tenant,account:a.accountId},async db=>{
        const cl=await classForAssignment(db,tenant,assignment);await teacher(db,a,tenant,cl);
        const students=await db.query(["SELECT e.account_id AS student_id,m.display_name AS name,",
          "(SELECT count(*)::int FROM accent.assignment_attempt_links l",
          "WHERE l.tenant_id=e.tenant_id AND l.student_id=e.account_id AND l.assignment_id=$3) AS attempts,",
          "(SELECT max(p.reference_score)::float8 FROM accent.assignment_attempt_links l",
          "JOIN accent.pronunciation_assessments p ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
          "WHERE l.tenant_id=e.tenant_id AND l.student_id=e.account_id AND l.assignment_id=$3) AS best_score,",
          "(r.claimed_at IS NOT NULL) AS claimed,(r.status IN ('submitted','completed')) AS submitted",
          "FROM accent.class_enrollments e JOIN accent.memberships m",
          "ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id",
          "LEFT JOIN accent.assignment_receipts r",
          "ON r.tenant_id=e.tenant_id AND r.student_id=e.account_id AND r.assignment_id=$3",
          "WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.role='student' AND m.state='active'",
          "ORDER BY m.display_name LIMIT 200"].join(" "),[tenant,cl,assignment]);
        const history=await db.query(["SELECT l.attempt_id,l.student_id,p.reference_score::float8 AS score,",
          "l.linked_at AS at,p.model_version FROM accent.assignment_attempt_links l",
          "JOIN accent.pronunciation_assessments p ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
          "WHERE l.tenant_id=$1 AND l.assignment_id=$2 ORDER BY l.linked_at DESC LIMIT 500"].join(" "),
          [tenant,assignment]);
        const feedback=await db.query(["SELECT id AS feedback_id,student_id,attempt_id,word_position,comment,created_at AS at,(audio_data IS NOT NULL AND audio_expires_at>now()) AS has_audio",
          "FROM accent.assignment_teacher_feedback WHERE tenant_id=$1 AND assignment_id=$2",
          "ORDER BY created_at DESC LIMIT 250"].join(" "),[tenant,assignment]);
        const words=await db.query([
          "SELECT * FROM (SELECT DISTINCT ON (l.student_id,l.sentence_id) l.student_id,l.sentence_id,s.english_text AS sentence,",
          "jsonb_build_object('differences',p.result_json->'differences') AS result_json,l.linked_at",
          "FROM accent.assignment_attempt_links l JOIN accent.pronunciation_assessments p ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
          "JOIN accent.sentence_items s ON s.tenant_id=l.tenant_id AND s.id=l.sentence_id",
          "JOIN accent.class_enrollments e ON e.tenant_id=l.tenant_id AND e.class_id=$3 AND e.account_id=l.student_id AND e.role='student'",
          "JOIN accent.memberships m ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id AND m.state='active'",
          "WHERE l.tenant_id=$1 AND l.assignment_id=$2 ORDER BY l.student_id,l.sentence_id,l.linked_at DESC,l.attempt_id DESC) latest",
          "ORDER BY linked_at DESC LIMIT 5001"].join(" "),[tenant,assignment,cl]);
        const pair=await mixedPair(db,tenant,assignment);
        const vocabulary=pair?(await db.query(["SELECT e.account_id AS student_id,",
          "(SELECT count(DISTINCT wa.item_id)::int FROM accent.word_assignment_attempts wa WHERE wa.tenant_id=e.tenant_id AND wa.assignment_id=$3 AND wa.student_id=e.account_id) AS word_done,",
          "(SELECT count(*)::int FROM accent.word_assignment_items wi WHERE wi.tenant_id=e.tenant_id AND wi.assignment_id=$3) AS word_total,",
          "(SELECT max(wa.score)::float8 FROM accent.word_assignment_attempts wa WHERE wa.tenant_id=e.tenant_id AND wa.assignment_id=$3 AND wa.student_id=e.account_id) AS word_best_score,",
          "(SELECT count(DISTINCT l.sentence_id)::int FROM accent.assignment_attempt_links l JOIN accent.pronunciation_assessments p ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id WHERE l.tenant_id=e.tenant_id AND l.assignment_id=$3 AND l.student_id=e.account_id AND p.reference_score BETWEEN 0 AND 100) AS sentence_done,",
          "(SELECT count(*)::int FROM accent.class_assignment_items si WHERE si.tenant_id=e.tenant_id AND si.assignment_id=$3) AS sentence_total,",
          "wr.submitted_at IS NOT NULL AS word_submitted,wr.claimed_at IS NOT NULL AS word_claimed",
          "FROM accent.class_enrollments e JOIN accent.memberships m ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id",
          "LEFT JOIN accent.word_assignment_receipts wr ON wr.tenant_id=e.tenant_id AND wr.assignment_id=$3 AND wr.student_id=e.account_id",
          "WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.role='student' AND m.state='active' ORDER BY m.display_name LIMIT 200"].join(" "),[tenant,cl,assignment])).rows:[];
        const byStudent=new Map(vocabulary.map(v=>[v.student_id,v]));
        const reportStudents=students.rows.map(s=>{
          if(!pair)return s;
          const v=byStudent.get(s.student_id);
          return {...s,...v,claimed:Boolean(s.claimed||v?.word_claimed),submitted:Boolean(s.submitted&&v?.word_submitted)};
        });
        return {assignment_id:assignment,total:students.rows.length,
          kind:pair?"mixed":"sentence",submitted:reportStudents.filter(x=>x.submitted).length,students:reportStudents,
          attempt_history:history.rows,teacher_feedback:feedback.rows,suspected_words:buildClassWordSummary(words.rows.slice(0,5000)),suspected_words_context_limit:5000,suspected_words_truncated:words.rows.length>5000};
      });
    if(p[4]==="review"&&p.length===6&&req.method==="GET"){
      const student=id(p[5]);
      return tx({tenant,account:a.accountId},async db=>{
        const cl=await classForAssignment(db,tenant,assignment);await teacher(db,a,tenant,cl);
        const member=await db.query("SELECT 1 FROM accent.class_enrollments e JOIN accent.memberships m ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.account_id=$3 AND e.role='student' AND m.state='active'",[tenant,cl,student]);
        if(!member.rows.length)throw new ClassroomFailure(403,"该学生不属于本班");
        const required=await db.query("SELECT count(*)::int AS n FROM accent.class_assignment_items WHERE tenant_id=$1 AND assignment_id=$2",[tenant,assignment]);
        const evidence=await db.query(["SELECT DISTINCT ON (l.sentence_id) l.sentence_id,l.attempt_id,",
          "s.english_text AS sentence,p.reference_score::float8 AS score,p.result_json",
          "FROM accent.assignment_attempt_links l JOIN accent.pronunciation_assessments p",
          "ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
          "JOIN accent.sentence_items s ON s.tenant_id=l.tenant_id AND s.id=l.sentence_id",
          "JOIN accent.class_assignment_items i ON i.tenant_id=l.tenant_id AND i.assignment_id=l.assignment_id AND i.sentence_id=l.sentence_id",
          "WHERE l.tenant_id=$1 AND l.assignment_id=$2 AND l.student_id=$3",
          "ORDER BY l.sentence_id,l.linked_at DESC,l.attempt_id DESC"].join(" "),[tenant,assignment,student]);
        const recent=await db.query(["SELECT * FROM (SELECT DISTINCT ON (l.assignment_id,l.sentence_id) l.assignment_id,l.sentence_id,",
          "s.english_text AS sentence,p.result_json,l.linked_at",
          "FROM accent.assignment_attempt_links l JOIN accent.class_assignments a ON a.tenant_id=l.tenant_id AND a.id=l.assignment_id",
          "JOIN accent.pronunciation_assessments p ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
          "JOIN accent.sentence_items s ON s.tenant_id=l.tenant_id AND s.id=l.sentence_id",
          "WHERE l.tenant_id=$1 AND a.class_id=$2 AND l.student_id=$3 AND l.linked_at>now()-interval '90 days'",
          "ORDER BY l.assignment_id,l.sentence_id,l.linked_at DESC,l.attempt_id DESC) recent ORDER BY linked_at DESC LIMIT 300"].join(" "),[tenant,cl,student]);
        const focus=await db.query(["SELECT * FROM (SELECT DISTINCT ON (f.attempt_id,f.word_position) f.attempt_id,f.word_position,s.english_text AS sentence,f.created_at,",
          "jsonb_build_object('differences',p.result_json->'differences') AS result_json",
          "FROM accent.assignment_teacher_feedback f JOIN accent.assignment_attempt_links l",
          "ON l.tenant_id=f.tenant_id AND l.assignment_id=f.assignment_id AND l.student_id=f.student_id AND l.attempt_id=f.attempt_id",
          "JOIN accent.sentence_items s ON s.tenant_id=l.tenant_id AND s.id=l.sentence_id",
          "LEFT JOIN accent.pronunciation_assessments p ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
          "WHERE f.tenant_id=$1 AND f.assignment_id=$2 AND f.student_id=$3 AND f.teacher_id=$4 AND f.word_position IS NOT NULL",
          "ORDER BY f.attempt_id,f.word_position,f.created_at DESC,f.id DESC) recent_focus ORDER BY created_at DESC,attempt_id,word_position LIMIT 301"].join(" "),[tenant,assignment,student,a.accountId]);
        return {...buildTeacherReview(required.rows[0].n,evidence.rows),weak_word_candidates:buildWeakWordCandidates(recent.rows),weak_word_window_days:90,weak_word_context_limit:300,
          teaching_focus_evidence:buildTeachingFocusEvidence(focus.rows.slice(0,300)),teaching_focus_context_limit:300,teaching_focus_truncated:focus.rows.length>300};
      });
    }
    if(p[4]==="feedback-audio"&&p.length===6&&req.method==="GET"){
      const feedback=id(p[5]);
      return tx({tenant,account:a.accountId},async db=>{
        const cl=await classForAssignment(db,tenant,assignment);
        const r=await db.query("SELECT student_id,audio_data,audio_mime FROM accent.assignment_teacher_feedback WHERE tenant_id=$1 AND assignment_id=$2 AND id=$3 AND audio_expires_at>now()",[tenant,assignment,feedback]);
        if(!r.rows.length)throw new ClassroomFailure(404,"语音点评不存在或已过期");
        const f=r.rows[0];
        if(f.student_id===a.accountId)await enrolled(db,a,tenant,cl);else await teacher(db,a,tenant,cl);
        if(!f.audio_data||!["audio/webm","audio/mp4"].includes(f.audio_mime))throw new ClassroomFailure(404,"语音点评不可用");
        return new Response(new Uint8Array(f.audio_data),{headers:{"Content-Type":f.audio_mime,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
      });
    }
    if(p[4]==="feedback"&&p.length===5&&req.method==="POST"){
      let body:Record<string,unknown>,audio:Buffer|null=null,mime:string|null=null;
      if(req.headers.get("content-type")?.startsWith("multipart/form-data")){
        const length=Number(req.headers.get("content-length")||"0");
        if(length>1100000)throw new ClassroomFailure(413,"语音点评超过 1MB");
        const raw=await req.arrayBuffer();
        if(raw.byteLength>1100000)throw new ClassroomFailure(413,"语音点评超过 1MB");
        let form:FormData;
        try{form=await new Response(raw,{headers:{"content-type":req.headers.get("content-type")!}}).formData()}
        catch{throw new ClassroomFailure(400,"语音点评格式不正确")}
        const file=form.get("audio");
        if(!(file instanceof Blob)||file.size<1024||file.size>1048576)
          throw new ClassroomFailure(413,"语音点评大小无效");
        mime=file.type.split(";")[0];
        if(mime!=="audio/webm"&&mime!=="audio/mp4")throw new ClassroomFailure(415,"只支持 WebM/MP4 录音");
        audio=Buffer.from(await file.arrayBuffer());
        const webm=audio.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
        const mp4=audio.subarray(4,8).toString("ascii")==="ftyp";
        if((mime==="audio/webm"&&!webm)||(mime==="audio/mp4"&&!mp4))throw new ClassroomFailure(415,"录音内容格式无效");
        const word=form.get("word_position");
        body={student_id:form.get("student_id"),attempt_id:form.get("attempt_id")||null,word_position:word?Number(word):null,comment:form.get("comment")||"老师语音点评"};
      }else body=await jsonBody(req);
      const student=id(body.student_id as string),
        attempt=body.attempt_id==null?null:id(body.attempt_id as string),
        position=int(body.word_position,0,180),comment=teacherFeedbackText(body.comment);
      return tx({tenant,account:a.accountId},async db=>{
        const cl=await classForAssignment(db,tenant,assignment);await teacher(db,a,tenant,cl);
        const ok=await db.query(["SELECT 1 FROM accent.assignment_receipts r",
          "JOIN accent.class_enrollments e ON e.tenant_id=r.tenant_id",
          "AND e.account_id=r.student_id AND e.class_id=$3 AND e.role='student'",
          "JOIN accent.memberships m ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id AND m.state='active'",
          "WHERE r.tenant_id=$1 AND r.assignment_id=$2 AND r.student_id=$4"].join(" "),
          [tenant,assignment,cl,student]);
        if(!ok.rows.length)throw new ClassroomFailure(403,"该学生不属于本作业");
        if(position!==null&&!attempt)throw new ClassroomFailure(400,"请先选择需要点评的录音");
        if(attempt){
          const linked=await db.query(["SELECT s.english_text AS sentence FROM accent.assignment_attempt_links l",
            "JOIN accent.sentence_items s ON s.tenant_id=l.tenant_id AND s.id=l.sentence_id",
            "WHERE l.tenant_id=$1 AND l.assignment_id=$2 AND l.student_id=$3 AND l.attempt_id=$4"].join(" "),
            [tenant,assignment,student,attempt]);
          if(!linked.rows.length)throw new ClassroomFailure(403,"录音不属于该学生");
          const tokens=String(linked.rows[0].sentence).match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g)||[];
          if(position!==null&&position>=tokens.length)throw new ClassroomFailure(400,"点评单词不属于该录音的原句");
        }
        const feedbackId=crypto.randomUUID();
        await db.query(["INSERT INTO accent.assignment_teacher_feedback",
          "(tenant_id,id,assignment_id,student_id,teacher_id,attempt_id,word_position,comment,audio_mime,audio_data,audio_expires_at)",
          "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $9::text IS NOT NULL THEN now()+interval '30 days' ELSE NULL END)"].join(" "),
          [tenant,feedbackId,assignment,student,a.accountId,attempt,position,comment,mime,audio]);
        return {saved:true,feedback_id:feedbackId};
      });
    }
  }
  if(p[2]==="recordings"&&p.length===4&&req.method==="GET"){
    const attempt=id(p[3]);
    return tx({tenant,account:a.accountId},async db=>{
      const r=await db.query(["SELECT t.recording_asset_key,t.student_id,a.class_id",
        "FROM accent.pronunciation_attempts t",
        "JOIN accent.assignment_attempt_links l ON l.tenant_id=t.tenant_id AND l.attempt_id=t.id",
        "JOIN accent.class_assignments a ON a.tenant_id=l.tenant_id AND a.id=l.assignment_id",
        "WHERE t.tenant_id=$1 AND t.id=$2 AND t.status<>'deleted'",
        "AND t.recording_deleted_at IS NULL AND t.audio_retention_until>now() LIMIT 1"].join(" "),
        [tenant,attempt]);
      if(!r.rows.length)throw new ClassroomFailure(404,"录音已过期或不存在");
      const x=r.rows[0];
      if(x.student_id!==a.accountId)await teacher(db,a,tenant,x.class_id);
      const ext=String(x.recording_asset_key||"");
      if(ext!==tenant+"/"+attempt+".mp4"&&ext!==tenant+"/"+attempt+".webm")
        throw new ClassroomFailure(404,"录音路径无效");
      const data=await readFile(path.join(classroomRecordingRoot(),ext)).catch(()=>null);
      if(!data)throw new ClassroomFailure(404,"录音文件不可用");
      return new Response(new Uint8Array(data),{status:200,headers:{
        "Content-Type":ext.endsWith(".mp4")?"audio/mp4":"audio/webm",
        "Cache-Control":"private, no-store",
        "X-Content-Type-Options":"nosniff"
      }});
    });
  }
  return undefined;
}
