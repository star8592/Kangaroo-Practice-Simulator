import {mixedPair,mixedProgress,submitMixed} from "./classroom-mixed";
import {submitHomework} from "./classroom-submission";
import {readClassroomReference,prepareClassroomReferences} from "./classroom-reference-audio";
import type {NextRequest} from "next/server";
import {verifyClassInvitation} from "./classroom-invitations";
import {
  type Actor,ClassroomFailure,enrolled,ensureAccount,id,invite,jsonBody,tx,txt,classForAssignment,newShareToken,digest
} from "@/lib/classroom-web-core";

function grade(v:unknown):string{
  const s=txt(v,16,1);
  if(!/^(G[1-9]|G1[0-2]|[一二三四五六七八九]年级|初[一二三]|高[一二三]|一年级|二年级|三年级|四年级|五年级|六年级|七年级|八年级|九年级|其他|未填写)$/u.test(s))
    throw new ClassroomFailure(400,"请选择正确的年级");
  return s;
}
export async function studentHandler(req:NextRequest,p:string[],a:Actor):Promise<unknown|undefined>{
  // Every student-facing route is scoped to a verified family child session.
  // Guardian WeChat identity alone must never become the learner or own scores.
  if((p[0]==="student"||p[0]==="class-join"||(p[0]==="tenants"&&p[2]==="a"))&&!a.studentId)
    throw new ClassroomFailure(409,"请先完成学生账号绑定：填写学生姓名和年级后再进入作业");
  // Student self-directory works across teachers without enumerating any
  // other student's enrollment, protected by the explicit student RLS policy.
  if(p[0]==="student"&&p[1]==="classes"&&p.length===2&&req.method==="GET"){
    return tx({account:a.accountId},async db=>{
      const result=await db.query(["SELECT c.tenant_id,c.id AS class_id,c.title AS class_name,t.display_name AS teacher_name",
        "FROM accent.class_enrollments e JOIN accent.classes c",
        "ON c.tenant_id=e.tenant_id AND c.id=e.class_id",
        "JOIN accent.memberships m ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id",
        "JOIN accent.memberships t ON t.tenant_id=c.tenant_id AND t.account_id=c.lead_teacher_id",
        "WHERE e.account_id=$1 AND e.role='student' AND m.role='student' AND m.state='active'",
        "AND t.role='teacher' AND t.state='active'",
        "ORDER BY e.enrolled_at DESC LIMIT 100"].join(" "),[a.accountId]);
      return {classes:result.rows};
    });
  }
// Authenticated per-class task directory. Never query all teachers'
  // tenant data at once; RLS requires the real class tenant context and the
  // verified class enrollment before any assignments or feedback is read.
  if(p[0]==="student"&&p[1]==="tenants"&&p[3]==="classes"&&
    p[5]==="assignments"&&p.length===6&&req.method==="GET"){
    const tenant=id(p[2]),cl=id(p[4]);
    return tx({tenant,account:a.accountId},async db=>{
      await enrolled(db,a,tenant,cl);
      const rows=await db.query([
        "SELECT x.id,x.title,CASE WHEN x.due_at<=now() OR w.expires_at<=now() THEN 'closed' ELSE x.lifecycle END AS lifecycle,x.published_at,x.due_at,CASE WHEN w.id IS NULL THEN 'sentence' ELSE 'mixed' END AS kind,",
        "(SELECT count(*)::int FROM accent.word_assignment_items wi WHERE wi.tenant_id=w.tenant_id AND wi.assignment_id=w.id) AS word_count,",
        "(SELECT count(*)::int FROM accent.class_assignment_items i",
        "WHERE i.tenant_id=x.tenant_id AND i.assignment_id=x.id) AS sentence_count,",
        "CASE WHEN w.id IS NULL THEN coalesce(r.status,'not_started') WHEN r.submitted_at IS NOT NULL AND wr.submitted_at IS NOT NULL THEN 'submitted' WHEN r.claimed_at IS NOT NULL OR wr.claimed_at IS NOT NULL THEN 'in_progress' ELSE 'not_started' END AS receipt_status,",
        "(r.claimed_at IS NOT NULL OR wr.claimed_at IS NOT NULL) AS claimed,",
        "(coalesce(r.status,'') IN ('submitted','completed') AND (w.id IS NULL OR wr.submitted_at IS NOT NULL)) AS submitted,",
        "(SELECT count(*)::int FROM accent.assignment_attempt_links l",
        "WHERE l.tenant_id=x.tenant_id AND l.assignment_id=x.id AND l.student_id=$3)+(SELECT count(*)::int FROM accent.word_assignment_attempts wa WHERE wa.tenant_id=w.tenant_id AND wa.assignment_id=w.id AND wa.student_id=$3) AS attempt_count,",
        "(SELECT max(z.reference_score)::float8 FROM accent.assignment_attempt_links l",
        "JOIN accent.pronunciation_assessments z ON z.tenant_id=l.tenant_id AND z.attempt_id=l.attempt_id",
        "WHERE l.tenant_id=x.tenant_id AND l.assignment_id=x.id AND l.student_id=$3) AS best_score,",
        "(SELECT count(*)::int FROM accent.assignment_teacher_feedback f",
        "WHERE f.tenant_id=x.tenant_id AND f.assignment_id=x.id AND f.student_id=$3) AS feedback_count",
        "FROM accent.class_assignments x LEFT JOIN accent.assignment_receipts r",
        "ON r.tenant_id=x.tenant_id AND r.assignment_id=x.id AND r.student_id=$3",
         "LEFT JOIN accent.word_assignments w ON w.tenant_id=x.tenant_id AND w.id=x.id AND w.class_id=x.class_id AND w.assigned_by=x.assigned_by AND w.target_student_id IS NULL",
        "LEFT JOIN accent.word_assignment_receipts wr ON wr.tenant_id=w.tenant_id AND wr.assignment_id=w.id AND wr.student_id=$3",
"WHERE x.tenant_id=$1 AND x.class_id=$2 AND x.lifecycle IN ('published','closed')",
        "ORDER BY CASE WHEN x.lifecycle='published' AND (x.due_at IS NULL OR x.due_at>now()) THEN 0 ELSE 1 END,",
        "x.published_at DESC NULLS LAST,x.id LIMIT 100"
      ].join(" "),[tenant,cl,a.accountId]);
      const words=await db.query([
        "SELECT w.id,w.title,CASE WHEN w.expires_at>now() THEN 'published' ELSE 'closed' END AS lifecycle,w.created_at AS published_at,w.expires_at AS due_at,",
        "(SELECT count(*)::int FROM accent.word_assignment_items i WHERE i.tenant_id=w.tenant_id AND i.assignment_id=w.id) AS sentence_count,",
        "coalesce(r.status,'not_started') AS receipt_status,(r.claimed_at IS NOT NULL) AS claimed,coalesce(r.status='submitted',false) AS submitted,",
        "(SELECT count(*)::int FROM accent.word_assignment_attempts a WHERE a.tenant_id=w.tenant_id AND a.assignment_id=w.id AND a.student_id=$3) AS attempt_count,",
        "(SELECT max(a.score)::float8 FROM accent.word_assignment_attempts a WHERE a.tenant_id=w.tenant_id AND a.assignment_id=w.id AND a.student_id=$3) AS best_score,0 AS feedback_count",
        "FROM accent.word_assignments w LEFT JOIN accent.word_assignment_receipts r ON r.tenant_id=w.tenant_id AND r.assignment_id=w.id AND r.student_id=$3",
        "WHERE w.tenant_id=$1 AND w.class_id=$2 AND (w.target_student_id IS NULL OR w.target_student_id=$3) AND NOT EXISTS(SELECT 1 FROM accent.class_assignments s WHERE s.tenant_id=w.tenant_id AND s.id=w.id AND s.class_id=w.class_id AND s.assigned_by=w.assigned_by AND w.target_student_id IS NULL) ORDER BY (w.expires_at>now()) DESC,w.created_at DESC LIMIT 100"
      ].join(" "),[tenant,cl,a.accountId]);
      const assignments=[...rows.rows,...words.rows.map(x=>({...x,kind:'word'}))];
      assignments.sort((x,y)=>Number(y.lifecycle==='published')-Number(x.lifecycle==='published')||Number(new Date(y.published_at||0))-Number(new Date(x.published_at||0)));
      return {tenant_id:tenant,class_id:cl,assignments:assignments.slice(0,100)};
    });
  }
  // An approved student can open published homework from their own class,
  // without possessing a group share token. Use the existing short-lived
  // invitation path so recording and scoring retain their authorization checks.
  if(p[0]==="student"&&p[1]==="tenants"&&p[3]==="assignments"&&
    p[5]==="open"&&p.length===6&&req.method==="POST"){
    const tenant=id(p[2]),assignment=id(p[4]);
    return tx({tenant,account:a.accountId},async db=>{
      const cl=await classForAssignment(db,tenant,assignment);
      await enrolled(db,a,tenant,cl);
      const visible=await db.query("SELECT id FROM accent.class_assignments WHERE tenant_id=$1 AND id=$2 AND lifecycle='published' AND (due_at IS NULL OR due_at>now()) FOR SHARE",[tenant,assignment]);
      if(!visible.rows.length)throw new ClassroomFailure(409,"该作业已结束或尚未发布");
      const raw=newShareToken();
      await db.query("INSERT INTO accent.assignment_invitation_links(tenant_id,assignment_id,token_digest,expires_at) VALUES($1,$2,decode($3,'hex'),now()+interval '2 hours')",[tenant,assignment,digest(raw)]);
      return {practice_path:"/english/pronunciation/app/a/"+tenant+"/"+raw};
    });
  }
  // Read the exact lesson sentences without requiring the temporary group
  // share-token; no scoring/claim/receipt write privilege is granted here.
  if(p[0]==="student"&&p[1]==="tenants"&&p[3]==="assignments"&&
    p[5]==="items"&&p.length===6&&req.method==="GET"){
    const tenant=id(p[2]),assignment=id(p[4]);
    return tx({tenant,account:a.accountId},async db=>{
      const cl=await classForAssignment(db,tenant,assignment);
      await enrolled(db,a,tenant,cl);
      const visible=await db.query(
        "SELECT title,lifecycle FROM accent.class_assignments WHERE tenant_id=$1 AND id=$2 AND lifecycle IN ('published','closed')",
        [tenant,assignment]);
      if(!visible.rows.length)throw new ClassroomFailure(404,"作业不存在或尚未发布");
      const entries=await db.query([
        "SELECT i.ordinal,s.english_text AS sentence,i.speaker_label AS speaker FROM accent.class_assignment_items i",
        "JOIN accent.sentence_items s ON s.tenant_id=i.tenant_id AND s.id=i.sentence_id",
        "WHERE i.tenant_id=$1 AND i.assignment_id=$2 ORDER BY i.ordinal LIMIT 30"
      ].join(" "),[tenant,assignment]);
      const pair=await mixedPair(db,tenant,assignment);
      const vocabulary=pair?(await db.query("SELECT ordinal,target_word AS sentence FROM accent.word_assignment_items WHERE tenant_id=$1 AND assignment_id=$2 ORDER BY ordinal",[tenant,assignment])).rows:undefined;
      return {assignment_id:assignment, title:visible.rows[0].title,
        lifecycle:visible.rows[0].lifecycle,items:entries.rows,vocabulary};
    });
  }
  // Standalone teacher class invitation. The token identifies ONLY the class;
  // actual membership requires the student's existing WeChat session,
  // a non-placeholder display name, and teacher approval.
  if(p[0]==="class-join"&&p.length===4){
    const tenant=id(p[1]),cl=id(p[2]),token=p[3];
    if(req.method!=="GET"&&req.method!=="POST")return undefined;
    if(req.method==="POST"&&(!a.studentId||!a.gradeLabel))
      throw new ClassroomFailure(409,"请先完成学生姓名和年级设置");
    if(req.method==="POST")await jsonBody(req);
    const studentName=req.method==="POST"?txt(a.name,30,1):"";
    const gradeLabel=req.method==="POST"?grade(a.gradeLabel):"";
    return tx({tenant,account:a.accountId},async db=>{
      const invite=await db.query("SELECT rotation,enabled FROM accent.class_invitations WHERE tenant_id=$1 AND class_id=$2",[tenant,cl]);
      const entry=invite.rows[0];
      if(!entry?.enabled||!verifyClassInvitation(tenant,cl,entry.rotation,token))
        throw new ClassroomFailure(404,"班级邀请码已停用或失效，请联系老师获取新链接");
      const found=await db.query(["SELECT c.title AS class_name,c.lead_teacher_id,",
        "m.display_name AS teacher_name FROM accent.classes c",
        "JOIN accent.memberships m ON m.tenant_id=c.tenant_id AND m.account_id=c.lead_teacher_id",
        "WHERE c.tenant_id=$1 AND c.id=$2 AND m.role='teacher' AND m.state='active'"].join(" "),[tenant,cl]);
      if(!found.rows.length)throw new ClassroomFailure(404,"班级不存在");
      const classInfo=found.rows[0];
      const publicInfo={class_name:classInfo.class_name,teacher_name:classInfo.teacher_name};
      if(classInfo.lead_teacher_id===a.accountId)
        throw new ClassroomFailure(409,"老师不能使用自己的微信加入自己的学生班级");
      const enrolled=await db.query(["SELECT 1 FROM accent.class_enrollments e",
        "JOIN accent.memberships m ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id",
        "WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.account_id=$3",
        "AND e.role='student' AND m.role='student' AND m.state='active'"].join(" "),
        [tenant,cl,a.accountId]);
      if(enrolled.rows.length)return {...publicInfo,status:"approved",joined:true};
      const old=await db.query(["SELECT status FROM accent.class_join_requests",
        "WHERE tenant_id=$1 AND requested_class_id=$2 AND student_id=$3"].join(" "),
        [tenant,cl,a.accountId]);
      if(req.method==="GET")return {...publicInfo,status:old.rows[0]?.status||"new",joined:false};
      await ensureAccount(db,a);
      await db.query(["INSERT INTO accent.memberships(tenant_id,account_id,role,state,display_name)",
        "VALUES($1,$2,'student','invited',$3) ON CONFLICT(tenant_id,account_id) DO NOTHING"].join(" "),
        [tenant,a.accountId,studentName]);
      const m=await db.query("SELECT role,state FROM accent.memberships WHERE tenant_id=$1 AND account_id=$2 FOR UPDATE",
        [tenant,a.accountId]);
      if(m.rows[0]?.state==="paused"||m.rows[0]?.role!=="student")
        throw new ClassroomFailure(403,"该账号不能作为本班学生入班");
      await db.query(["INSERT INTO accent.class_join_requests",
        "(tenant_id,requested_class_id,assignment_id,student_id,student_name,grade_label)",
        "VALUES($1,$2,NULL,$3,$4,$5)",
        "ON CONFLICT(tenant_id,requested_class_id,student_id) DO UPDATE SET",
        "status='pending',student_name=EXCLUDED.student_name,",
        "grade_label=EXCLUDED.grade_label,assigned_class_id=NULL,",
        "reviewed_by=NULL,reviewed_at=NULL,updated_at=now()"].join(" "),
        [tenant,cl,a.accountId,studentName,gradeLabel]);
      return {...publicInfo,status:"pending",joined:false};
    });
  }
  if(p[0]!=="tenants"||p.length<4)return undefined;
  const tenant=id(p[1]),method=req.method;
  if(p[2]==="a"){
    const raw=p[3];
    if(p[4]==="items"&&p[6]==="reference"&&(p.length===7||p.length===8)&&method==="GET"){
      const sentence=id(p[5]);
      const expected=await tx({tenant,account:a.accountId},async db=>{
        const i=await invite(db,tenant,raw);await enrolled(db,a,tenant,i.classId);
        const q=await db.query<{english_text:string}>(["SELECT s.english_text FROM accent.class_assignment_items x",
          "JOIN accent.sentence_items s ON s.tenant_id=x.tenant_id AND s.id=x.sentence_id",
          "JOIN accent.sentence_sets ss ON ss.tenant_id=s.tenant_id AND ss.id=s.set_id",
          "JOIN accent.class_assignments aa ON aa.tenant_id=x.tenant_id AND aa.id=x.assignment_id",
          "WHERE x.tenant_id=$1 AND x.assignment_id=$2 AND x.sentence_id=$3 AND ss.content_status='approved'",
          "AND (ss.permission_scope='project_original' OR (ss.permission_scope='commercial_training' AND ss.owner_id=aa.assigned_by))"].join(" "),[tenant,i.assignment,sentence]);
        if(q.rows.length!==1)throw new ClassroomFailure(404,"此句不属于当前作业");return q.rows[0].english_text;
      });
      // A word is resolved only from the authorized assigned sentence, never arbitrary client text.
      const rawIndex=p.length===8?p[7]:null;
      let target=expected,kind:"sentence"|"word"="sentence";
      if(rawIndex!==null){
        if(!/^(0|[1-9][0-9]{0,2})$/.test(rawIndex))throw new ClassroomFailure(400,"单词位置无效");
        const words=expected.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g)||[];
        const word=words[Number(rawIndex)];
        if(!word)throw new ClassroomFailure(404,"本句没有这个单词");
        target=word.replace(/’/g,"'").toLowerCase();kind="word";
      }
      let audio=await readClassroomReference(target,kind);
      if(!audio){await prepareClassroomReferences([target],kind);audio=await readClassroomReference(target,kind);}
      if(!audio)throw new ClassroomFailure(404,"示范音频尚未准备好，请联系老师");
      return new Response(new Uint8Array(audio),{headers:{"Content-Type":"audio/mpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Reference-Voice":"kokoro-af-heart","X-Reference-Kind":kind}});
    }
    if(p[4]==="join"&&p.length===5&&method==="POST"){
      if(!a.studentId||!a.gradeLabel)throw new ClassroomFailure(409,"请先完成学生姓名和年级设置");
      await jsonBody(req);
      const studentName=txt(a.name,30,1),label=grade(a.gradeLabel);
      return tx({tenant,account:a.accountId},async db=>{
        const i=await invite(db,tenant,raw);
        await ensureAccount(db,a);
        await db.query(["INSERT INTO accent.memberships(tenant_id,account_id,role,state,display_name)",
          "VALUES($1,$2,'student','invited',$3) ON CONFLICT(tenant_id,account_id) DO NOTHING"].join(" "),
          [tenant,a.accountId,studentName]);
        const state=await db.query("SELECT state FROM accent.memberships WHERE tenant_id=$1 AND account_id=$2",
          [tenant,a.accountId]);
        if(state.rows[0]?.state==="paused")throw new ClassroomFailure(403,"该课堂账号已暂停");
        const existing=await db.query(["SELECT 1 FROM accent.class_enrollments WHERE tenant_id=$1 AND class_id=$2",
          "AND account_id=$3 AND role='student'"].join(" "),[tenant,i.classId,a.accountId]);
        if(existing.rows.length&&state.rows[0]?.state==="active")
          return {joined:true,status:"approved",assignment_id:i.assignment,title:i.title};
        await db.query(["INSERT INTO accent.class_join_requests",
          "(tenant_id,requested_class_id,assignment_id,student_id,student_name,grade_label)",
          "VALUES($1,$2,$3,$4,$5,$6)",
          "ON CONFLICT(tenant_id,requested_class_id,student_id)",
          "DO UPDATE SET status='pending',student_name=EXCLUDED.student_name,",
          "grade_label=EXCLUDED.grade_label,assignment_id=EXCLUDED.assignment_id,",
          "assigned_class_id=NULL,reviewed_by=NULL,reviewed_at=NULL,updated_at=now()"].join(" "),
          [tenant,i.classId,i.assignment,a.accountId,studentName,label]);
        return {joined:true,status:"pending",assignment_id:i.assignment,title:i.title};
      });
    }
    if(p[4]==="join-status"&&p.length===5&&method==="GET")
      return tx({tenant,account:a.accountId},async db=>{
        await ensureAccount(db,a);
        const i=await invite(db,tenant,raw);
        const m=await db.query(["SELECT 1 FROM accent.class_enrollments e JOIN accent.memberships m",
          "ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id",
          "WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.account_id=$3",
          "AND e.role='student' AND m.state='active'"].join(" "),
          [tenant,i.classId,a.accountId]);
        if(m.rows.length)return {status:"approved",joined:true};
        const s=await db.query(["SELECT status FROM accent.class_join_requests",
          "WHERE tenant_id=$1 AND requested_class_id=$2 AND student_id=$3"].join(" "),
          [tenant,i.classId,a.accountId]);
        return {status:s.rows[0]?.status||"new",joined:false};
      });
    if(p[4]==="submit"&&p.length===5&&method==="POST")return tx({tenant,account:a.accountId},async db=>{
      const i=await invite(db,tenant,raw);await enrolled(db,a,tenant,i.classId);
      return await mixedPair(db,tenant,i.assignment)?submitMixed(db,tenant,i.assignment,a.accountId):submitHomework(db,'sentence',tenant,i.assignment,a.accountId);
    });
    if(p[4]==="bundle"&&p.length===5&&method==="GET")return tx({tenant,account:a.accountId},async db=>{
      const i=await invite(db,tenant,raw);await enrolled(db,a,tenant,i.classId);
      const bundle=await mixedProgress(db,tenant,i.assignment,a.accountId);
      if(!bundle)throw new ClassroomFailure(404,"该作业不是混合作业");
      return bundle;
    });
    if(p[4]==="claim"&&p.length===5&&method==="POST")
      return tx({tenant,account:a.accountId},async db=>{
        const i=await invite(db,tenant,raw);await enrolled(db,a,tenant,i.classId);
        const q=await db.query(["INSERT INTO accent.assignment_receipts",
          "(tenant_id,assignment_id,student_id,status,claimed_at)",
          "VALUES($1,$2,$3,'in_progress',now())",
          "ON CONFLICT(tenant_id,assignment_id,student_id)",
          "DO UPDATE SET claimed_at=COALESCE(accent.assignment_receipts.claimed_at,now()),updated_at=now()",
          "RETURNING claimed_at"].join(" "),[tenant,i.assignment,a.accountId]);
        return {claimed:true,assignment_id:i.assignment,claimed_at:q.rows[0].claimed_at};
      });
    if(p.length===4&&method==="GET")
      return tx({tenant,account:a.accountId},async db=>{
        const i=await invite(db,tenant,raw);await enrolled(db,a,tenant,i.classId);
        const r=await db.query(["SELECT s.id AS sentence_id,s.english_text AS sentence,x.ordinal,x.speaker_label AS speaker,",
          "EXISTS(SELECT 1 FROM accent.assignment_attempt_links l JOIN accent.pronunciation_assessments p ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id WHERE l.tenant_id=x.tenant_id AND l.assignment_id=x.assignment_id AND l.sentence_id=x.sentence_id AND l.student_id=$3 AND p.reference_score BETWEEN 0 AND 100) AS completed",
          "FROM accent.class_assignment_items x JOIN accent.sentence_items s",
          "ON s.tenant_id=x.tenant_id AND s.id=x.sentence_id",
          "WHERE x.tenant_id=$1 AND x.assignment_id=$2 ORDER BY x.ordinal"].join(" "),
          [tenant,i.assignment,a.accountId]);
        return {assignment_id:i.assignment,title:i.title,student_id:a.accountId,items:r.rows,bundle:await mixedProgress(db,tenant,i.assignment,a.accountId)};
      });
    if(p[4]==="activity"&&p.length===5&&method==="GET")
      return tx({tenant,account:a.accountId},async db=>{
        const i=await invite(db,tenant,raw);await enrolled(db,a,tenant,i.classId);
        const r=await db.query(["SELECT (SELECT count(*)::int FROM accent.class_enrollments",
          "WHERE tenant_id=$1 AND class_id=$2 AND role='student') AS total,",
          "(SELECT count(*)::int FROM accent.assignment_receipts",
          "WHERE tenant_id=$1 AND assignment_id=$3 AND status IN ('submitted','completed')) AS submitted"].join(" "),
          [tenant,i.classId,i.assignment]);
        return r.rows[0];
      });
    if(p[4]==="wall"&&p.length===5&&method==="GET")
      return tx({tenant,account:a.accountId},async db=>{
        const i=await invite(db,tenant,raw);await enrolled(db,a,tenant,i.classId);
        const meta=await db.query("SELECT title FROM accent.classes WHERE tenant_id=$1 AND id=$2",
          [tenant,i.classId]);
        const roster=await db.query(["SELECT name,display_alias FROM accent.class_expected_roster",
          "WHERE tenant_id=$1 AND class_id=$2 ORDER BY added_at,name LIMIT 100"].join(" "),
          [tenant,i.classId]);
        const rows=await db.query(["SELECT e.account_id,m.display_name,r.status,r.claimed_at,r.submitted_at,",
          "(SELECT count(*)::int FROM accent.assignment_attempt_links l",
          "WHERE l.tenant_id=e.tenant_id AND l.assignment_id=$3 AND l.student_id=e.account_id) AS attempts,",
          "(SELECT max(p.reference_score)::float8 FROM accent.assignment_attempt_links l",
          "JOIN accent.pronunciation_assessments p",
          "ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
          "WHERE l.tenant_id=e.tenant_id AND l.assignment_id=$3 AND l.student_id=e.account_id) AS best_score",
          "FROM accent.class_enrollments e JOIN accent.memberships m",
          "ON m.tenant_id=e.tenant_id AND m.account_id=e.account_id",
          "LEFT JOIN accent.assignment_receipts r",
          "ON r.tenant_id=e.tenant_id AND r.student_id=e.account_id AND r.assignment_id=$3",
          "WHERE e.tenant_id=$1 AND e.class_id=$2 AND e.role='student' AND m.state='active'",
          "ORDER BY e.enrolled_at,e.account_id"].join(" "),
          [tenant,i.classId,i.assignment]);
        const animals=[['小海豚','🐬'],['小狐狸','🦊'],['小考拉','🐨'],['小熊猫','🐼'],['小企鹅','🐧'],['小海豹','🦭'],['小松鼠','🐿️'],['小兔子','🐰']];
        const matched=new Set<string>();
        const makeCard=(index:number,alias:string|null,found:typeof rows.rows[number]|undefined)=>({
          slot:index+1,alias:found?.account_id===a.accountId?found.display_name:alias||animals[index%animals.length][0]+(index>=animals.length?String(index+1):""),
          avatar:animals[index%animals.length][1],mine:found?.account_id===a.accountId,
          submitted:Boolean(found?.submitted_at),claimed:Boolean(found?.claimed_at),
          claim_order:null,finish_order:null
        });
        const ordered=roster.rows.map((r,index)=>{
          const candidates=rows.rows.filter(x=>String(x.display_name).trim().toLowerCase()===String(r.name).trim().toLowerCase());
          const found=candidates.length===1&&!matched.has(candidates[0].account_id)?candidates[0]:undefined;
          if(found)matched.add(found.account_id);
          return makeCard(index,r.display_alias,found);
        });
        // Every approved account gets exactly one card, even when the teacher
        // has not entered a roster or the student's nickname differs from it.
        for(const row of rows.rows)if(!matched.has(row.account_id))ordered.push(makeCard(ordered.length,null,row));
        const me=rows.rows.find(r=>r.account_id===a.accountId);
        return {assignment_id:i.assignment,title:i.title,class_name:meta.rows[0]?.title||"英语班",
          expected_total:roster.rows.length,enrolled_total:rows.rows.length,
          claimed_total:rows.rows.filter(r=>r.claimed_at).length,
          submitted:rows.rows.filter(r=>r.submitted_at).length,
          scoreboard_public:false,privacy:"shared_class_roster_names",cards:ordered,
          my:{enrolled:true,name:me?.display_name||null,claimed:Boolean(me?.claimed_at),
            submitted:Boolean(me?.submitted_at),attempts:me?.attempts||0,
            best_score:me?.best_score??null,reward:me?.submitted_at?"已完成":"继续加油"}};
      });
    return undefined;
  }
  if(p[2]==="assignments"&&p.length===5&&p[4]==="my-attempts"&&method==="GET"){
    const assignment=id(p[3]);
    return tx({tenant,account:a.accountId},async db=>{
      const cl=await classForAssignment(db,tenant,assignment);await enrolled(db,a,tenant,cl);
      const r=await db.query(["SELECT l.attempt_id,l.sentence_id,p.reference_score::float8 AS score,",
        "l.linked_at AS time,p.model_version",
        "FROM accent.assignment_attempt_links l JOIN accent.pronunciation_assessments p",
        "ON p.tenant_id=l.tenant_id AND p.attempt_id=l.attempt_id",
        "WHERE l.tenant_id=$1 AND l.assignment_id=$2 AND l.student_id=$3",
        "ORDER BY l.linked_at DESC LIMIT 250"].join(" "),[tenant,assignment,a.accountId]);
      const receipt=await db.query(["SELECT status FROM accent.assignment_receipts",
        "WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3"].join(" "),
        [tenant,assignment,a.accountId]);
      const state=receipt.rows[0]?.status||"in_progress";
      // Only the authenticated student can read feedback addressed to this
      // exact assignment and account; do not enumerate classmates or teachers.
      const feedback=await db.query(["SELECT id AS feedback_id,attempt_id,word_position,comment,created_at AS at,(audio_data IS NOT NULL AND audio_expires_at>now()) AS has_audio",
        "FROM accent.assignment_teacher_feedback",
        "WHERE tenant_id=$1 AND assignment_id=$2 AND student_id=$3",
        "ORDER BY created_at DESC LIMIT 100"].join(" "),
        [tenant,assignment,a.accountId]);
      const bundle=await mixedProgress(db,tenant,assignment,a.accountId);
      const wordAttempts=bundle?(await db.query("SELECT a.id AS attempt_id,a.score,a.recorded_at AS time,a.model_version,i.target_word AS word FROM accent.word_assignment_attempts a JOIN accent.word_assignment_items i ON i.tenant_id=a.tenant_id AND i.assignment_id=a.assignment_id AND i.id=a.item_id WHERE a.tenant_id=$1 AND a.assignment_id=$2 AND a.student_id=$3 ORDER BY a.recorded_at DESC LIMIT 150",[tenant,assignment,a.accountId])).rows:undefined;
      return {student_id:a.accountId,assignment_id:assignment,attempt_count:r.rows.length,
        receipt_status:bundle?(bundle.submitted?"submitted":"in_progress"):state,submitted:bundle?bundle.submitted:["submitted","completed"].includes(state),bundle,word_attempts:wordAttempts,
        attempts:r.rows,teacher_feedback:feedback.rows};
    });
  }
  return undefined;
}
