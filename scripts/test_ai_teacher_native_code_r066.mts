import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
const url=new URL(process.env.SOCTHINK_PLATFORM_DATABASE_URL||"invalid:");
assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/teacher_native_fixture");
const marker=process.env.SOCTHINK_NATIVE_FIXTURE;assert(marker&&/^[a-f0-9]{32}$/.test(marker));
const data=fs.mkdtempSync(path.join(os.tmpdir(),"native-teacher-fixture-"));
process.env.SOCTHINK_USER_DATA_DIR=data;
process.env.SOCTHINK_AI_TEACHER_SUBJECT_KEY="synthetic-"+"b".repeat(48);
process.env.SOCTHINK_AI_TEACHER_ENABLED="1";
const {authenticateOrCreateWechatParent,createParentSessionToken}=await import("../src/lib/parent-auth");
const {platformPool,enrollAiTeacherPersonalWorkspace}=await import("../src/lib/platform-grants");
const {issueNativeTeacherCode:issue,redeemNativeTeacherCode:redeem,exchangeNativeTeacherSession:exchange,verifyNativeTeacherSession:verify,revokeNativeTeacherSession:logout}=await import("../src/lib/ai-teacher-native-code");
const db=platformPool();
const random=()=>crypto.randomBytes(32).toString("base64url");
const verifier=random(),state=random(),challenge=crypto.createHash("sha256").update(verifier).digest("base64url");
try{
 assert.deepEqual((await db.query("SELECT marker FROM public.teacher_native_fixture_marker")).rows,[{marker}]);
 const user=authenticateOrCreateWechatParent({wechatId:"fixture-r066",unionId:"fixture-r066",openId:"fixture-r066-web",oauthMode:"website",name:"合成教师"});
 const session=createParentSessionToken(user.id);
 delete process.env.SOCTHINK_AI_TEACHER_NATIVE_ENABLED;
 await assert.rejects(issue(session,challenge,state));
 process.env.SOCTHINK_AI_TEACHER_NATIVE_ENABLED="1";
 assert.equal(await issue(session,challenge,state),null);
 await enrollAiTeacherPersonalWorkspace(user.id);
 assert.equal(await issue("invalid",challenge,state),null);
 assert.equal(await issue(session,"invalid",state),null);
 const ticket=await issue(session,challenge,state);assert(ticket);
 const stored=(await db.query("SELECT code_digest FROM platform.ai_teacher_native_codes")).rows;
 assert.deepEqual(stored,[{code_digest:crypto.createHash("sha256").update(ticket.code).digest("hex")}]);
 assert.equal(await redeem(ticket.code,random(),state),null);
 assert.equal(await redeem(ticket.code,verifier,random()),null);
 const results=await Promise.all(Array.from({length:12},()=>redeem(ticket.code,verifier,state)));
 const valid=results.filter(x=>x!==null);assert.equal(valid.length,1);assert.match(valid[0]!.principal.subject,/^soc_[a-f0-9]{40}$/);
 assert.equal(valid[0]!.principal.custom_template_entitled,false);
 assert.equal(await redeem(ticket.code,verifier,state),null);
 const expired=await issue(session,challenge,state);assert(expired);
 await db.query("UPDATE platform.ai_teacher_native_codes SET expires_at=now()-interval '1 second'");
 assert.equal(await redeem(expired.code,verifier,state),null);
 const c1=await issue(session,challenge,state);assert(c1);
 const native=await exchange(c1.code,verifier,state);assert(native);
 assert.equal(native.expires_in,30*24*60*60);
 assert.deepEqual(await verify(native.session),native.principal);
 assert.equal(await verify(random()),null);
 assert.deepEqual((await db.query("SELECT token_digest FROM platform.ai_teacher_native_sessions")).rows,[{token_digest:crypto.createHash("sha256").update(native.session).digest("hex")}]);
 await logout(native.session);assert.equal(await verify(native.session),null);
 const c2=await issue(session,challenge,state);assert(c2);
 const expiredSession=await exchange(c2.code,verifier,state);assert(expiredSession);
 await db.query("UPDATE platform.ai_teacher_native_sessions SET expires_at=now()-interval '1 second'");
 assert.equal(await verify(expiredSession.session),null);
 const c3=await issue(session,challenge,state);assert(c3);
 const active=await exchange(c3.code,verifier,state);assert(active);
 const c4=await issue(session,challenge,state);assert(c4);
 const versioned=await exchange(c4.code,verifier,state);assert(versioned);
 const file=path.join(data,"parents.json");
 const parents=JSON.parse(fs.readFileSync(file,"utf8"));
 parents.find((p:{id:string})=>p.id===user.id).sessionVersion++;
 fs.writeFileSync(file,JSON.stringify(parents));
 assert.equal(await verify(versioned.session),null);
 assert.equal(await issue(session,challenge,state),null);
 const freshSession=createParentSessionToken(user.id);
 const c5=await issue(freshSession,challenge,state);assert(c5);
 const active2=await exchange(c5.code,verifier,state);assert(active2);
 assert(await verify(active2.session));

 // Exercise the complete server-side native WeChat exchange without contacting
 // WeChat: the provider responses are synthetic and the real account secret
 // never enters the test process.
 process.env.SOCTHINK_AI_TEACHER_NATIVE_ENABLED="1";
 process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY="synthetic-backend-"+"x".repeat(48);
 process.env.WECHAT_ANDROID_APPID="wx"+"a".repeat(16);
 process.env.WECHAT_ANDROID_SECRET="synthetic-wechat-app-secret";
 const {POST}=await import("../src/app/api/platform/authorization/verify/route");
 const originalFetch=globalThis.fetch;
 let omitUnionId=false;
 let upstreamUnavailable=false;
 let providerCalls=0;
 globalThis.fetch=(async(input:RequestInfo|URL,init?:RequestInit)=>{
   providerCalls++;
   assert.equal(init?.redirect,"error");
   assert(init?.signal instanceof AbortSignal);
   if(upstreamUnavailable)return new Response("{}",{status:503});
   const u=new URL(input instanceof Request?input.url:String(input));
   if(u.pathname==="/sns/oauth2/access_token"){
     const token:Record<string,unknown>={access_token:"fixture-access-token",openid:"fixture-r066-android",scope:"snsapi_userinfo"};
     if(!omitUnionId)token.unionid="fixture-r066";
     return new Response(JSON.stringify(token),{status:200,headers:{"content-type":"application/json"}});
   }
   if(u.pathname==="/sns/userinfo"){
     const profile:Record<string,unknown>={openid:"fixture-r066-android",nickname:"合成教师"};
     if(!omitUnionId)profile.unionid="fixture-r066";
     return new Response(JSON.stringify(profile),{status:200,headers:{"content-type":"application/json"}});
   }
   throw new Error("unexpected provider URL");
 }) as typeof fetch;
 const androidVerifier=random(),androidState=random();
 const androidChallenge=crypto.createHash("sha256").update(androidVerifier).digest("base64url");
 const nativeBody={product:"ai-teacher",action:"native-wechat-exchange",code:"android-auth-code-fixture-0001",verifier:androidVerifier,state:androidState};
 const beginBody={product:"ai-teacher",action:"native-wechat-issue",state:androidState,challenge:androidChallenge,consent_version:"teacher-20261206-v2",consent_accepted:true};
 const nativeRequest=(body:unknown=nativeBody,contentType="application/json")=>new NextRequest("http://127.0.0.1/api/platform/authorization/verify",{
   method:"POST",
   headers:{authorization:"Bearer "+process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY,"content-type":contentType},
   body:JSON.stringify(body),
 });
 try{
   const originalParents=fs.readFileSync(file,"utf8");
   const originalTickets=(await db.query("SELECT count(*)::int AS n FROM platform.ai_teacher_native_codes")).rows[0].n;
   assert.equal((await POST(nativeRequest())).status,401);
   assert.equal((await POST(nativeRequest({...beginBody,consent_accepted:false}))).status,400);
   assert.equal((await POST(nativeRequest({...beginBody,consent_version:"outdated"}))).status,400);
   assert.equal((await POST(nativeRequest({...beginBody,consent_accepted:undefined}))).status,400);
   assert.equal((await db.query("SELECT count(*)::int AS n FROM platform.ai_teacher_login_consent")).rows[0].n,0);
   assert.equal((await POST(nativeRequest(beginBody))).status,200);
   assert.equal((await POST(nativeRequest(beginBody))).status,409);
   assert.equal((await POST(nativeRequest({...nativeBody,verifier:random()}))).status,401);
   assert.equal((await POST(nativeRequest({...nativeBody,challenge:random()}))).status,400);
   assert.equal((await POST(nativeRequest({...nativeBody,oversize:"x".repeat(1024)}))).status,400);
   assert.equal((await POST(nativeRequest(nativeBody,"application/json-invalid"))).status,403);
   const oldWebsiteAppId=process.env.WECHAT_WEBSITE_APPID;
   process.env.WECHAT_WEBSITE_APPID=process.env.WECHAT_ANDROID_APPID;
   assert.equal((await POST(nativeRequest())).status,503);
   if(oldWebsiteAppId===undefined)delete process.env.WECHAT_WEBSITE_APPID;else process.env.WECHAT_WEBSITE_APPID=oldWebsiteAppId;
   assert.equal(providerCalls,0,"invalid request must not consume provider code");
   assert.equal(fs.readFileSync(file,"utf8"),originalParents,"invalid request must not mutate account");
   assert.equal((await db.query("SELECT count(*)::int AS n FROM platform.ai_teacher_native_codes")).rows[0].n,originalTickets);
   upstreamUnavailable=true;
   assert.equal((await POST(nativeRequest())).status,503);
   assert.equal(fs.readFileSync(file,"utf8"),originalParents,"provider outage must not mutate account");
   upstreamUnavailable=false;
   assert.equal((await POST(nativeRequest())).status,401,"failed upstream exchange cannot be replayed");
   const expiredState=random();
   assert.equal((await POST(nativeRequest({...beginBody,state:expiredState}))).status,200);
   await db.query("UPDATE platform.ai_teacher_wechat_attempts SET expires_at=now()-interval '1 second'");
   assert.equal((await POST(nativeRequest({...nativeBody,state:expiredState}))).status,401);
   assert.equal((await POST(nativeRequest(beginBody))).status,200);
   const replies=await Promise.all(Array.from({length:12},()=>POST(nativeRequest())));
   assert.equal(replies.filter(r=>r.status===200).length,1);
   assert.equal(replies.filter(r=>r.status===401).length,11);
   const nativeResponse=replies.find(r=>r.status===200)!;
   assert.equal(nativeResponse.status,200);
   const nativePayload=await nativeResponse.json() as {session:string;principal:{subject:string;product:string}};
   assert.equal(nativePayload.principal.product,"ai-teacher");
   assert.deepEqual(await verify(nativePayload.session),nativePayload.principal);
   const linked=JSON.parse(fs.readFileSync(file,"utf8"));
   assert.equal(linked.length,1,"Android OpenID must link to the existing website UnionID account");
   assert.equal(linked[0].id,user.id);
   assert.equal(linked[0].wechatAndroidOpenId,"fixture-r066-android");
   const consentRows=(await db.query("SELECT account_id,consent_version,accepted_at<=verified_at AS ordered FROM platform.ai_teacher_login_consent")).rows;
   assert.deepEqual(consentRows,[{account_id:user.id,consent_version:"teacher-20261206-v2",ordered:true}]);
   console.log("PASS explicit teacher consent required, verified identity bound receipt, server timestamps, one receipt under concurrent redemption");

   const missingConfig=process.env.WECHAT_ANDROID_APPID;
   delete process.env.WECHAT_ANDROID_APPID;
   assert.equal((await POST(nativeRequest())).status,503);
   process.env.WECHAT_ANDROID_APPID=missingConfig;

   omitUnionId=true;
   const missingState=random();
   assert.equal((await POST(nativeRequest({...beginBody,state:missingState}))).status,200);
   const missingUnionResponse=await POST(nativeRequest({...nativeBody,state:missingState,code:"android-auth-code-fixture-0002"}));
   assert.equal(missingUnionResponse.status,409);
   assert.equal((await missingUnionResponse.json() as {code:string}).code,"WECHAT_UNIONID_REQUIRED");
   const stillOne=JSON.parse(fs.readFileSync(file,"utf8"));
   assert.equal(stillOne.length,1,"missing UnionID must not create a duplicate account");

   const originRequest=new NextRequest("http://127.0.0.1/api/platform/authorization/verify",{
     method:"POST",headers:{authorization:"Bearer "+process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY,"content-type":"application/json",origin:"https://socthink.cn"},body:JSON.stringify(nativeBody),
   });
   assert.equal((await POST(originRequest)).status,403);
 }finally{
   globalThis.fetch=originalFetch;
 }

 // Native-only teacher identity must not fabricate parent consent or guardian status.
 const newIdentity={wechatId:"fixture-native-only",unionId:"fixture-native-only",openId:"fixture-native-only-app",oauthMode:"android_app" as const,name:"新教师"};
 const beforeNativeOnly=fs.readFileSync(file,"utf8");
 assert.throws(()=>authenticateOrCreateWechatParent(newIdentity,{allowCreate:false}),/WECHAT_ACCOUNT_REGISTRATION_DISABLED/);
 assert.equal(fs.readFileSync(file,"utf8"),beforeNativeOnly);
 const nativeOnly=authenticateOrCreateWechatParent(newIdentity,{allowCreate:true});
 assert.equal(nativeOnly.termsAcceptedAt,0);
 assert.equal(nativeOnly.guardianConfirmedAt,0);
 assert.equal(await issue(createParentSessionToken(nativeOnly.id),challenge,state),null,"identity alone grants no teacher rights");
 await enrollAiTeacherPersonalWorkspace(nativeOnly.id);
 const roles=(await db.query("SELECT role,scope_kind,scope_id FROM platform.role_grants WHERE subject=$1 AND state='active'",[nativeOnly.id])).rows;
 assert.deepEqual(roles,[{role:"teacher",scope_kind:"product",scope_id:""}]);
 assert.equal(authenticateOrCreateWechatParent(newIdentity,{allowCreate:false}).id,nativeOnly.id);
 assert.equal(JSON.parse(fs.readFileSync(file,"utf8")).find((x:{id:string})=>x.id===nativeOnly.id).guardianConfirmedAt,0);
 console.log("PASS native-only identity does not fabricate guardian consent, disabled registration is read-only, identity alone grants no product rights, personal teacher only");
 // Synthetic outbox only, never deliver actual messages or use live accounts.
 process.env.AUTH_EMAIL_PROVIDER="outbox";
 process.env.SOCTHINK_AI_TEACHER_EMAIL_ENABLED="1";
 process.env.SOCTHINK_AI_TEACHER_EMAIL_CODE_KEY="fixture-email-key-"+ "q".repeat(48);
 process.env.SOCTHINK_AI_TEACHER_SELF_REGISTER="1";
 delete process.env.WECHAT_ANDROID_APPID;
 delete process.env.WECHAT_ANDROID_SECRET;
 const email="teacher-fixture@example.test",es=random(),ev=random();
 const ec=crypto.createHash("sha256").update(ev).digest("base64url");
 const eb={product:"ai-teacher",action:"native-email-issue",email,state:es,challenge:ec,consent_version:"teacher-20261206-v2",consent_accepted:true};
 const er=(body:unknown)=>new NextRequest("http://127.0.0.1/api/platform/authorization/verify",{method:"POST",headers:{authorization:"Bearer "+process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY,"content-type":"application/json"},body:JSON.stringify(body)});
 assert.equal((await POST(er({...eb,consent_accepted:false}))).status,400);
 assert.equal((await POST(er(eb))).status,200);
 assert.equal((await POST(er(eb))).status,429);
 const mail=JSON.parse(fs.readFileSync(path.join(data,"email-outbox.jsonl"),"utf8").trim().split("\n").at(-1)!);
 assert.equal(mail.to,email);assert.equal(mail.kind,"teacher-login");assert.match(mail.code,/^\d{6}$/);
 const exb={product:"ai-teacher",action:"native-email-exchange",email,state:es,verifier:ev,code:mail.code};
 assert.equal((await POST(er({...exb,verifier:random()}))).status,401);
 assert.equal((await POST(er({...exb,code:mail.code==="000000"?"111111":"000000"}))).status,401);
 const emailReplies=await Promise.all(Array.from({length:12},()=>POST(er(exb))));
 assert.equal(emailReplies.filter(r=>r.status===200).length,1);
 assert.equal(emailReplies.filter(r=>r.status===401).length,11);
 const emailSession=await emailReplies.find(r=>r.status===200)!.json();
 assert.deepEqual(await verify(emailSession.session),emailSession.principal);
 const emailRows=JSON.parse(fs.readFileSync(file,"utf8")).filter((x:{email?:string})=>x.email===email);
 assert.equal(emailRows.length,1);assert.equal(emailRows[0].guardianConfirmedAt,0);assert(!emailRows[0].wechatId);
 assert.equal((await db.query("SELECT count(*)::int AS n FROM platform.ai_teacher_login_consent WHERE account_id=$1",[emailRows[0].id])).rows[0].n,1);
 await logout(emailSession.session);assert.equal(await verify(emailSession.session),null);
 await db.query("UPDATE platform.ai_teacher_email_send_limits SET last_sent_at=now()-interval '61 seconds'");
 const es2=random(),ev2=random(),ec2=crypto.createHash("sha256").update(ev2).digest("base64url");
 assert.equal((await POST(er({...eb,state:es2,challenge:ec2}))).status,200);
 const mail2=JSON.parse(fs.readFileSync(path.join(data,"email-outbox.jsonl"),"utf8").trim().split("\n").at(-1)!);
 const ex2={...exb,state:es2,verifier:ev2,code:mail2.code};
 for(let i=0;i<5;i++)assert.equal((await POST(er({...ex2,code:mail2.code==="000000"?"111111":"000000"}))).status,401);
 assert.equal((await POST(er(ex2))).status,401);
 console.log("PASS email-only login without WeChat config, consent, send cooldown, wrong verifier, wrong OTP, concurrent single use, same central identity, logout and five-attempt lockout");
 const revoked=await issue(freshSession,challenge,state);assert(revoked);
 await db.query("UPDATE platform.role_grants SET state='revoked',revoked_at=now() WHERE subject=$1",[user.id]);
 assert.equal(await redeem(revoked.code,verifier,state),null);
 assert.equal(await verify(active2.session),null);
 assert.equal(await issue(session,challenge,state),null);
 console.log("PASS registered WeChat state, expiry and 12 concurrent exchanges exactly one, bounded request body, pre-exchange challenge validation, separate AppID, provider outage, native PKCE, hash-only code, 12 concurrent exchanges exactly one, WeChat Android token exchange, UnionID account linking, no duplicate account without UnionID, feature flags, origin rejection, expiry, replay, revoked grant, opaque native session, logout and central account version invalidation");
}finally{await db.end();fs.rmSync(data,{recursive:true,force:true})}
