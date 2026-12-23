import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {NextRequest} from "next/server";

async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"kps-family-link-"));
 const old=process.env.SOCTHINK_USER_DATA_DIR;
 process.env.SOCTHINK_USER_DATA_DIR=root;
 try{
  const auth=await import("../src/lib/auth");
  const parentAuth=await import("../src/lib/parent-auth");
  const family=await import("../src/lib/family-store");
  const {PUT,GET,POST}=await import("../src/app/api/family/students/route");
  const a=parentAuth.authenticateOrCreateWechatParent({wechatId:"wx_a",openId:"op_a",name:"Family A"});
  const b=parentAuth.authenticateOrCreateWechatParent({wechatId:"wx_b",openId:"op_b",name:"Family B"});
  const s=auth.createStudent({username:"existing_child",candidateNo:"EXIST100",name:"原学生",grade:3,pin:"334455"});
  const url="https://socthink.cn/api/family/students";
  function request(parentId:string|null,username:string,pin:string){
   const cookie=parentId?{cookie:parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(parentId)}:undefined;
   return new NextRequest(url,{method:"PUT",headers:{"content-type":"application/json",origin:"https://socthink.cn",host:"socthink.cn",...cookie},body:JSON.stringify({username,pin})});
  }
  assert.equal((await PUT(request(null,s.username,"334455"))).status,401,"parent authentication mandatory");
  const crossSite=request(a.id,s.username,"334455");
  crossSite.headers.set("origin","https://evil.example");
  assert.equal((await PUT(crossSite)).status,403,"cross-origin family mutation rejected");
  assert.equal((await PUT(request(a.id,s.username,"000000"))).status,401,"wrong pin rejected");
  assert.equal(family.familyOwnsStudent(a.id,s.id),false);
  const first=await PUT(request(a.id,s.username,"334455"));
  assert.equal(first.status,200,await first.text().catch(()=>"?"));
  assert.equal(family.familyOwnsStudent(a.id,s.id),true);
  const {learnerId}=await import("../src/lib/classroom-web-core");
  const legacyClassroomId=learnerId(a.id);
  const firstStudentClassroomId=learnerId(s.id);
  assert.equal(family.classroomAccountIdForStudent(a.id,s.id,legacyClassroomId,firstStudentClassroomId),legacyClassroomId,
    "a single-child family inherits its legacy classroom account to preserve attempts");
  assert.equal(family.classroomAccountIdForStudent(a.id,s.id,legacyClassroomId,firstStudentClassroomId),legacyClassroomId,
    "student classroom identity is stable across requests");
  const {POST:activateStudent}=await import("../src/app/api/family/active-student/route");
  const {actor}=await import("../src/lib/classroom-web-core");
  const parentCookie=parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(a.id);
  const guardianActor=actor(new NextRequest("https://socthink.cn/english/pronunciation/classroom-api/me",{
   headers:{host:"socthink.cn",cookie:parentCookie+"; "+auth.SESSION_COOKIE+"="+auth.createFamilyPracticeSessionToken(a.id)}
  }));
  assert.equal(guardianActor.studentId,undefined,"legacy family-practice session is not mistaken for a registered child");
  assert.equal(guardianActor.accountId,learnerId(a.id),"first-time guardian can reach student setup before binding");
  const activated=await activateStudent(new NextRequest("https://socthink.cn/api/family/active-student",{
   method:"POST",headers:{"content-type":"application/json",origin:"https://socthink.cn",host:"socthink.cn",cookie:parentCookie},
   body:JSON.stringify({studentId:s.id})
  }));
  assert.equal(activated.status,200,"parent can activate only a family-owned student");
  const studentCookie=activated.cookies.get(auth.SESSION_COOKIE)?.value;
  assert.ok(studentCookie,"activation issues a signed student session");
  const classroomActor=actor(new NextRequest("https://socthink.cn/english/pronunciation/classroom-api/me",{
   headers:{host:"socthink.cn",cookie:parentCookie+"; "+auth.SESSION_COOKIE+"="+studentCookie}
  }));
  assert.equal(classroomActor.studentId,s.id,"classroom identity resolves to real student ID");
  assert.equal(classroomActor.name,s.name,"student display name comes from server account");
  assert.equal(classroomActor.gradeLabel,"G3","student grade comes from server account");
  assert.equal(classroomActor.accountId,legacyClassroomId,"single-child binding preserves legacy classroom ID");
  assert.equal(classroomActor.accountId,learnerId(a.id),"legacy classroom identity continuity is deterministic");
  assert.equal(classroomActor.authSubject,"socthink:parent:"+a.id,
    "shared legacy classroom account keeps the guardian subject for teacher compatibility");
  const teacherActor=actor(new NextRequest("https://socthink.cn/english/pronunciation/classroom-api/teacher/access",{
   headers:{host:"socthink.cn",cookie:parentCookie+"; "+auth.SESSION_COOKIE+"="+studentCookie}
  }));
  assert.equal(teacherActor.studentId,undefined,"teacher endpoints retain guardian/teacher context");
  assert.equal(teacherActor.accountId,learnerId(a.id),"teacher account remains separate from a selected sibling context");
  const siteLearner=auth.userFromRequest(new NextRequest("https://socthink.cn/api/student/me",{
   headers:{host:"socthink.cn",cookie:parentCookie+"; "+auth.SESSION_COOKIE+"="+studentCookie}
  }));
  assert.equal(siteLearner?.id,s.id,"all student APIs resolve the selected real child account");
  assert.equal(siteLearner?.grade,3,"the selected child's grade is available to student APIs");
  assert.equal((await PUT(request(a.id,"EXIST100","334455"))).status,200,"idempotent link");
  assert.equal((await PUT(request(b.id,s.username,"334455"))).status,409,"other family cannot claim");
  assert.equal(family.familyOwnsStudent(b.id,s.id),false);
  const response=await GET(new NextRequest(url,{headers:{cookie:parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(a.id)}}));
  const data=await response.json();
  assert.equal(data.students.length,1);
  assert.equal(data.students[0].id,s.id);
  assert.equal(data.students[0].pinHash,undefined);
  assert.equal(auth.loadUsers().filter(x=>x.role==="student").length,1,"must not duplicate the learner");
  const familyCookie=parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(a.id);
  const crossSiteCreate=await POST(new NextRequest(url,{method:"POST",headers:{
    "content-type":"application/json",origin:"https://evil.example",host:"socthink.cn",cookie:familyCookie,
  },body:JSON.stringify({name:"不应创建",grade:2})}));
  assert.equal(crossSiteCreate.status,403,"cross-origin family child creation rejected");
  const created=await POST(new NextRequest(url,{method:"POST",headers:{
    "content-type":"application/json",origin:"https://socthink.cn",host:"socthink.cn",cookie:familyCookie,
  },body:JSON.stringify({name:"新孩子",grade:2})}));
  const createdBody=await created.json();
  assert.equal(created.status,201,JSON.stringify(createdBody));
  assert.equal(family.familyOwnsStudent(a.id,createdBody.student.id),true,"one-click child belongs to family");
  assert.equal(createdBody.student.pinHash,undefined,"auto-generated PIN hash is never sent to the client");
  const crossSitePatch=await (await import("../src/app/api/family/students/route")).PATCH(new NextRequest(url,{
    method:"PATCH",headers:{"content-type":"application/json",origin:"https://evil.example",host:"socthink.cn",cookie:familyCookie},
    body:JSON.stringify({id:createdBody.student.id,name:"不应修改"}),
  }));
  assert.equal(crossSitePatch.status,403,"cross-origin family student update rejected");
  const secondStudentId=createdBody.student.id;
  const secondClassroomId="student-classroom-account-second";
  assert.equal(family.classroomAccountIdForStudent(a.id,secondStudentId,legacyClassroomId,secondClassroomId),secondClassroomId,
    "a second child receives an isolated classroom identity");
  assert.equal(family.classroomAccountIdForStudent(a.id,s.id,legacyClassroomId,firstStudentClassroomId),legacyClassroomId,
    "adding a sibling never changes the first child's stable identity");
  const cParent=parentAuth.authenticateOrCreateWechatParent({wechatId:"wx_c",openId:"op_c",name:"Family C"});
  const c1=auth.createStudent({username:"c_child_1",candidateNo:"CCHILD01",name:"孩子甲",grade:1,pin:"112233"});
  const c2=auth.createStudent({username:"c_child_2",candidateNo:"CCHILD02",name:"孩子乙",grade:2,pin:"223344"});
  family.addStudentToFamily(cParent.id,c1.id);family.addStudentToFamily(cParent.id,c2.id);
  assert.equal(family.classroomAccountIdForStudent(cParent.id,c1.id,"legacy-c", "child-c1"),"child-c1",
    "multi-child families never inherit the ambiguous legacy guardian identity");
  assert.equal(family.classroomAccountIdForStudent(cParent.id,c2.id,"legacy-c", "child-c2"),"child-c2",
    "siblings receive distinct classroom identities");
  assert.equal(auth.authenticate(createdBody.student.username,"1234"),null,"new family child cannot use trivial PIN");
  console.log("FAMILY_LINK_SECURITY=PASS requires_both_credentials=true preserves_student_id=true exclusive_family=true idempotent=true");
 }finally{
  if(old===undefined)delete process.env.SOCTHINK_USER_DATA_DIR;
  else process.env.SOCTHINK_USER_DATA_DIR=old;
  fs.rmSync(root,{recursive:true,force:true});
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});
