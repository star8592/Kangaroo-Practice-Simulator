import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
// Only run against a freshly initialized, explicitly marked synthetic database.
const url=new URL(process.env.SOCTHINK_PLATFORM_DATABASE_URL||"invalid:");
assert.equal(url.hostname,"127.0.0.1");
assert.equal(url.pathname,"/teacher_bridge_fixture");
const marker=process.env.SOCTHINK_TEACHER_BRIDGE_FIXTURE;
assert(marker&&/^[a-f0-9]{32}$/.test(marker));
const data=fs.mkdtempSync(path.join(os.tmpdir(),"teacher-bridge-fixture-"));
process.env.SOCTHINK_USER_DATA_DIR=data;
process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY="fixture-backend-"+"a".repeat(48);
process.env.SOCTHINK_AI_TEACHER_SUBJECT_KEY="fixture-subject-"+"b".repeat(48);
const {NextRequest}=await import("next/server");
const {POST}=await import("../src/app/api/platform/authorization/verify/route");
const {authenticateOrCreateWechatParent,createParentSessionToken,PARENT_SESSION_COOKIE}=await import("../src/lib/parent-auth");
const {platformPool}=await import("../src/lib/platform-grants");
assert(process.env.SOCTHINK_PLATFORM_DATABASE_URL?.includes("127.0.0.1:"));
const user=authenticateOrCreateWechatParent({wechatId:"fixture-r040-union",unionId:"fixture-r040-union",openId:"fixture-r040-web",oauthMode:"website",name:"合成测试教师"});
const token=createParentSessionToken(user.id);
function request({product="ai-teacher",key=process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY,session=token,origin="",action=undefined as string|undefined}={}){
 return new NextRequest("https://socthink.cn/api/platform/authorization/verify",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key,cookie:PARENT_SESSION_COOKIE+"="+session,...(origin?{origin}:{})},body:JSON.stringify({product,...(action===undefined?{}:{action})})});
}
const db=platformPool();
try{
 const proof=await db.query("SELECT marker FROM public.teacher_bridge_fixture_marker");
 assert.deepEqual(proof.rows,[{marker}]);
 delete process.env.SOCTHINK_AI_TEACHER_ENABLED;
 assert.equal((await POST(request())).status,503);
 process.env.SOCTHINK_AI_TEACHER_ENABLED="1";
 assert.equal((await POST(request({origin:"https://socthink.cn"}))).status,403);
 assert.equal((await POST(request({key:"wrong"}))).status,401);
 assert.equal((await POST(request({session:"wrong"}))).status,401);
 assert.equal((await POST(request())).status,403);
 await db.query("INSERT INTO platform.role_grants(subject,capability,role,scope_kind,granted_by) VALUES($1,'english.vocabulary','teacher','product',$1)",[user.id]);
 assert.equal((await POST(request())).status,403);
 delete process.env.SOCTHINK_AI_TEACHER_SELF_REGISTER;
 assert.equal((await POST(request({action:"register"}))).status,403);
 process.env.SOCTHINK_AI_TEACHER_SELF_REGISTER="1";
 assert.equal((await POST(request())).status,403,"verify must remain read-only");
 assert.equal((await POST(request({action:"register",session:"wrong"}))).status,401);
 assert.equal((await POST(request({action:"register",origin:"https://socthink.cn"}))).status,403);
 const enroll=await Promise.all([POST(request({action:"register"})),POST(request({action:"register"}))]);
 assert(enroll.every(r=>r.status===200));
 const actual=await db.query("SELECT role,state FROM platform.role_grants WHERE subject=$1 AND capability='education.ai_teacher'",[user.id]);
 assert.deepEqual(actual.rows,[{role:"teacher",state:"active"}]);
 const audit=await db.query("SELECT action,actor FROM platform.role_grant_audit WHERE subject=$1 AND capability='education.ai_teacher'",[user.id]);
 assert.deepEqual(audit.rows,[{action:"grant",actor:user.id}]);
 const repeat=authenticateOrCreateWechatParent({wechatId:"fixture-r040-union",unionId:"fixture-r040-union",openId:"fixture-r064-mobile",oauthMode:"official_account",name:"合成教师"});
 assert.equal(repeat.id,user.id);

 const r=await POST(request());assert.equal(r.status,200);
 const p=await r.json();assert.match(p.subject,/^soc_[a-f0-9]{40}$/);assert.equal(p.custom_template_entitled,false);assert.equal(p.role_authorized,true);assert(!JSON.stringify(p).includes(user.id));
 assert.deepEqual(await (await POST(request())).json(),p);
 await db.query("UPDATE platform.role_grants SET state='revoked',revoked_at=now() WHERE subject=$1 AND capability='education.ai_teacher'",[user.id]);
 assert.equal((await POST(request())).status,403);
 assert.equal((await POST(request({action:"register"}))).status,403,"revocation must survive registration");
 console.log("PASS automatic registration, duplicate protection, same UnionID, explicit revoke, existing central handler, actual parent session signing, isolated PostgreSQL grant/read/revoke, no paid entitlement inheritance");
}finally{await db.end();fs.rmSync(data,{recursive:true,force:true})}
