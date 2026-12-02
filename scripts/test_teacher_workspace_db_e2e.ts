#!/usr/bin/env npx tsx
/** Disposable PG18, ordinary central-authorized teacher, two classes and private textbook homework. No production writes. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import net from "node:net";
import {spawnSync} from "node:child_process";

const root=fs.mkdtempSync(path.join(os.tmpdir(),"soc-classroom-e2e-"));
fs.chmodSync(root,0o700);
const data=path.join(root,"data"),socket=path.join(root,"sock"),users=path.join(root,"users"),recordings=path.join(root,"recordings");
for(const p of [socket,users,recordings])fs.mkdirSync(p,{mode:0o700});
process.env.SOCTHINK_USER_DATA_DIR=users;
process.env.SOCTHINK_CLASSROOM_RECORDINGS_DIR=recordings;
const referenceDir=path.join(root,"reference");fs.mkdirSync(referenceDir,{mode:0o700});
process.env.SOCTHINK_CLASSROOM_REFERENCE_DIR=referenceDir;
process.env.SOCTHINK_TEACHER_BOOKS_DIR=process.env.TEACHER_TEST_BOOKS_DIR||'/mnt/disk2/socthink-content-private/books';
const migrationDir=process.env.ACCENTLAB_MIGRATIONS_DIR||"";
if(!migrationDir)throw Error("Provide ACCENTLAB_MIGRATIONS_DIR");
const PG="/usr/lib/postgresql/18/bin",L="/usr/bin/psql";
function run(bin:string,args:string[],opts:Record<string,unknown>={}):string{
 const out=spawnSync(bin,args,{encoding:"utf8",timeout:120000,...opts});
 if(out.status!==0)throw Error([bin,args.join(" "),out.stderr,out.stdout].join("\n").slice(0,14000));
 return String(out.stdout||"").trim();
}
async function freePort():Promise<number>{
 const s=net.createServer();
 await new Promise<void>(resolve=>s.listen(0,"127.0.0.1",resolve));
 const address=s.address();
 if(typeof address==="string"||!address)throw Error("No test TCP port");
 const port=address.port;
 await new Promise<void>((resolve,reject)=>s.close(err=>err?reject(err):resolve()));
 return port;
}
async function main(){
const port=await freePort();
let started=false,success=false;
let closePool:(()=>Promise<void>)|null=null;
try {
  run(PG+"/initdb",["-D",data,"--no-instructions","--auth-local=trust","--auth-host=reject","--locale=C"]);
  fs.writeFileSync(path.join(data,"pg_hba.conf"),[
    "# Disposable loopback-only synthetic test instance",
    "local all all trust",
    "host all all 127.0.0.1/32 scram-sha-256",
    "host all all ::1/128 reject"
  ].join("\n")+"\n");
  run(PG+"/pg_ctl",["-D",data,"-l",path.join(root,"pg.log"),"-o",
    "-c listen_addresses=127.0.0.1 -c unix_socket_directories="+socket+" -p "+port,"-w","start"]);
  started=true;
  const adminCmd=(query:string)=>run(L,["-X","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres","-c",query]);
  for(let version=1;version<=7;version++){
    const filename="000"+version+"_"+
      ["accent_lab_core","accent_classroom_homework","accent_teacher_expected_roster",
       "accent_parent_join_approval","accent_class_wall_public_alias",
       "accent_assignment_claimed_at","accent_teacher_approval"][version-1]+".sql";
    run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres","-f",path.join(migrationDir,filename)]);
  }
  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres",
    "-f",path.resolve(process.cwd(),"ops/db/20261114_accent_teacher_admin_direct_grant.sql")]);
  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres","-f",path.resolve(process.cwd(),"ops/db/20261201_accent_short_readaloud.sql")]);
  // R56 additive metadata migration; this test stays isolated from production.
  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres",
    "-f",path.resolve(process.cwd(),"ops/db/20261119_accent_roleplay_speakers.sql")]);
  // Existing standalone class-invitation feature, required for unenrolled child flow.
  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres",
    "-f",path.resolve(process.cwd(),"ops/db/20261117_accent_independent_class_invitations.sql")]);
  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres",
    "-f",path.resolve(process.cwd(),"ops/db/20261120_accent_word_homework.sql")]);
  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres",
    "-f",path.resolve(process.cwd(),"ops/db/20261202_accent_personal_word_homework.sql")]);
  const migrateAssignmentWindow=()=>run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres","-f",path.resolve(process.cwd(),"ops/db/20261202_accent_assignment_window.sql")]);
  const privacyBefore=adminCmd("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='accent.showcase_shares'::regclass ORDER BY conname");
  migrateAssignmentWindow();
  if(adminCmd("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='accent.showcase_shares'::regclass ORDER BY conname")!==privacyBefore)throw Error("Recording privacy constraints changed");
  console.log("ASSIGNMENT_MIGRATION_PRIVACY_UNCHANGED_PASS");
  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres",
    "-f",path.resolve(process.cwd(),"ops/db/20261120_accent_teacher_book_page_reviews.sql")]);

  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres","-f",path.resolve(process.cwd(),"ops/db/013_platform_capability_grants.sql")]);
  const role="classroom_e2e_app";
  const password=crypto.randomBytes(18).toString("hex");
  adminCmd("CREATE ROLE "+role+" LOGIN PASSWORD '"+password+"' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS");
  adminCmd("GRANT USAGE ON SCHEMA accent TO "+role+"; GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA accent TO "+role+"; GRANT DELETE ON accent.class_expected_roster TO "+role);
  process.env.SOCTHINK_CLASSROOM_DATABASE_URL="postgresql://"+role+":"+password+"@127.0.0.1:"+port+"/postgres";
  adminCmd("GRANT USAGE ON SCHEMA platform TO "+role+"; GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA platform TO "+role+"; GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA platform TO "+role);
  process.env.SOCTHINK_PLATFORM_DATABASE_URL=process.env.SOCTHINK_CLASSROOM_DATABASE_URL;
  const {updatePlatformGrant,platformPool}=await import("../src/lib/platform-grants");
  const {NextRequest}=await import("next/server");
  const {GET,POST}=await import("../src/app/english/pronunciation/classroom-api/[...path]/route");
  const {createParentSessionToken,authenticateOrCreateWechatParent,PARENT_SESSION_COOKIE}=await import("../src/lib/parent-auth");
  const {bindSiteOwner}=await import("../src/lib/site-owner");
  const {classroomPool}=await import("../src/lib/classroom-web-core");
  closePool=async()=>{await Promise.all([classroomPool().end(),platformPool().end()]);};
  const nonce=crypto.randomBytes(6).toString("hex");
  const owner=authenticateOrCreateWechatParent({wechatId:"test-owner-"+nonce,name:"虚拟管理员"});
  const teacher=authenticateOrCreateWechatParent({wechatId:"test-teacher-"+nonce,name:"模拟普通英语老师"});
  const students=Array.from({length:5},(_,i)=>authenticateOrCreateWechatParent({
    wechatId:"test-student-"+(i+1)+"-"+nonce,name:"虚拟家长"+(i+1)
  }));
  bindSiteOwner({parent:owner,email:"isolated-owner@example.test",adminId:"isolated-fixture-admin"});
  await updatePlatformGrant(owner.id,{subject:teacher.id,capability:"english.pronunciation",role:"teacher",scopeKind:"product",scopeId:"",action:"grant"});
  const people=[owner,teacher,...students];
  const cookies=new Map(people.map(p=>[p.id,PARENT_SESSION_COOKIE+"="+createParentSessionToken(p.id)]));
  const BASE="https://socthink.cn/english/pronunciation/classroom-api/";
  async function api(who:typeof people[number]|null,method:"GET"|"POST",segments:string[],body?:Record<string,unknown>|Uint8Array,extra:Record<string,string>={},search?:string){
    const headers:Record<string,string>={"host":"socthink.cn","accept":"application/json",...extra};
    if(who)headers.cookie=cookies.get(who.id)!;
    if(method==="POST")headers.origin="https://socthink.cn";
    let wire:BodyInit|undefined;
    if(body instanceof Uint8Array){
      headers["content-type"]="audio/webm";
      headers["x-request-id"]=extra["x-request-id"]||crypto.randomUUID();
      wire=Buffer.from(body);
    }else if(body){
      headers["content-type"]="application/json";
      wire=JSON.stringify(body);
    }
    const req=new NextRequest(BASE+segments.join("/")+(search?"?q="+encodeURIComponent(search):""),{method,headers,body:wire});
    const response=method==="POST"?await POST(req,{params:Promise.resolve({path:segments})}):
      await GET(req,{params:Promise.resolve({path:segments})});
    let json:ReturnType<typeof JSON.parse>;
    if(response.headers.get("content-type")?.includes("application/json")){
      json=await response.json();
    }else json=await response.arrayBuffer();
    return {code:response.status,json};
  }
  function ok(result:Awaited<ReturnType<typeof api>>,code=200,label=""){
    if(result.code!==code)throw Error("FAIL "+label+": HTTP "+result.code+" "+JSON.stringify(result.json).slice(0,900));
    console.log("PASS",label,"HTTP",result.code);
    return result.json;
  }

  const ready=ok(await api(null,"GET",["health"]),200,"Application role verifies assignment schema without reading records");
  if(ready.assignment_window_schema!=="ready")throw Error("Missing schema readiness");
  adminCmd("ALTER TABLE accent.class_assignments RENAME COLUMN starts_at TO starts_at_test_missing");
  ok(await api(null,"GET",["health"]),503,"Missing migration column fails readiness");
  adminCmd("ALTER TABLE accent.class_assignments RENAME COLUMN starts_at_test_missing TO starts_at");
  ok(await api(null,"GET",["health"]),200,"Restored schema passes readiness");
  const access=ok(await api(teacher,"GET",["teacher","access"]),200,"Ordinary centrally authorized teacher");
  if(!access.approved||access.is_admin)throw Error("Wrong teacher role");
  const empty=ok(await api(teacher,"GET",["teacher","classes"]),200,"Initially empty class list");
  if(empty.classes.length)throw Error("Unexpected class");
  const first=ok(await api(teacher,"POST",["teacher","onboard"],{class_name:"隔离测试一班"}),200,"Create first class");
  const second=ok(await api(teacher,"POST",["teacher","classes","create"],{class_name:"隔离测试二班"}),200,"Create second class");
  const list=ok(await api(teacher,"GET",["teacher","classes"]),200,"Read back both persisted classes");
  if(first.class_id===second.class_id||list.classes.length!==2||!list.classes.some((c:{id:string})=>c.id===second.class_id))throw Error("Class creation not persisted");
  const base=["tenants",second.tenant_id,"classes",second.class_id];
  if(process.env.CLASSROOM_WINDOW_ONLY==="1"){
    const student=students[0];
    const day=(offset:number)=>new Date(Date.now()+offset*86400000+8*3600000).toISOString().slice(0,10);
    // Actual locally generated speech fixtures; no production scorer, storage or TTS service touched.
    for(const text of ["Hello there.","book"]){
      const key=crypto.createHash("sha256").update("kokoro-af_heart-v1\0"+text).digest("hex");
      const wav=path.join(root,key+".wav");
      run("/usr/bin/espeak-ng",["-v","en-us","-s","140","-w",wav,text]);
      run("/usr/bin/ffmpeg",["-v","error","-y","-i",wav,"-b:a","96k",path.join(referenceDir,key+".mp3")]);
    }
    const material=ok(await api(teacher,"POST",[...base,"materials"],{title:"Date test",sentences:["Hello there."],rights_confirmed:true}),200,"Import date test material");
    const catalog=ok(await api(teacher,"GET",[...base,"catalog"]),200,"Read date test material");
    const ids=catalog.items.filter((x:{sentence_set_id:string})=>x.sentence_set_id===material.set_id).map((x:{id:string})=>x.id);
    const task=ok(await api(teacher,"POST",[...base,"assignments"],{title:"Date test",sentence_set_id:material.set_id,sentence_ids:ids,start_date:day(-2),end_date:day(3)}),200,"Publish custom date range");
    const word=ok(await api(teacher,"POST",[...base,"word-assignments"],{title:"Word date test",words:["book"],rights_confirmed:true,start_date:day(-2),end_date:day(3)}),200,"Publish word date range");
    // Replay the migration against a long-lived link with an explicit false flag.
    // The test uses a synthetic token digest in the isolated database only.
    const componentDigest=crypto.randomBytes(32).toString("hex");
    adminCmd("INSERT INTO accent.assignment_invitation_links(tenant_id,assignment_id,token_digest,expires_at,is_group_share) VALUES('"+second.tenant_id+"','"+task.assignment_id+"',decode('"+componentDigest+"','hex'),now()+interval '10 days',false)");
    const snapshot=()=>adminCmd("SELECT id,is_group_share,expires_at,revoked_at FROM accent.assignment_invitation_links ORDER BY id");
    const linksBefore=snapshot();
    migrateAssignmentWindow();migrateAssignmentWindow();
    if(snapshot()!==linksBefore)throw Error("Migration replay changed explicit link metadata");
    if(adminCmd("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='accent.showcase_shares'::regclass ORDER BY conname")!==privacyBefore)throw Error("Replay changed recording privacy checks");
    console.log("ASSIGNMENT_MIGRATION_REPLAY_PASS");
    // Model a populated legacy link table before first installation.
    // These are synthetic data only: existing student and teacher records remain untouched.
    const shortDigest=crypto.randomBytes(32).toString("hex");
    const revokedDigest=crypto.randomBytes(32).toString("hex");
    for(const [digest,interval,revoked] of [[shortDigest,"2 hours","NULL"],[revokedDigest,"7 days","now()"]]){
      adminCmd("INSERT INTO accent.assignment_invitation_links(tenant_id,assignment_id,token_digest,expires_at,revoked_at) VALUES('"+second.tenant_id+"','"+task.assignment_id+"',decode('"+digest+"','hex'),now()+interval '"+interval+"',"+revoked+")");
    }
    const identitySnapshot=()=>adminCmd("SELECT id,assignment_id,token_digest,expires_at,revoked_at FROM accent.assignment_invitation_links ORDER BY id");
    const beforeLegacy=identitySnapshot();
    adminCmd("ALTER TABLE accent.assignment_invitation_links DROP COLUMN is_group_share");
    migrateAssignmentWindow();
    if(identitySnapshot()!==beforeLegacy)throw Error("Legacy token identity, expiry or revocation changed");
    const flag=(digest:string)=>adminCmd("SELECT is_group_share FROM accent.assignment_invitation_links WHERE token_digest=decode('"+digest+"','hex')");
    if(!/\bt\b/.test(flag(componentDigest))||!/\bf\b/.test(flag(shortDigest))||!/\bf\b/.test(flag(revokedDigest)))throw Error("Legacy group classification mismatch");
    console.log("ASSIGNMENT_MIGRATION_LEGACY_LINKS_PASS");
    // Restore the new-format group flag after the synthetic legacy simulation.
    // The test task deliberately has a short duration; legacy tasks used seven days.
    const realGroupDigest=crypto.createHash("sha256").update(task.share_url.split("/").pop()).digest("hex");
    adminCmd("UPDATE accent.assignment_invitation_links SET is_group_share=true WHERE token_digest=decode('"+realGroupDigest+"','hex')");
    // Restore the explicit non-group synthetic flag, then ensure replay respects it.
    adminCmd("UPDATE accent.assignment_invitation_links SET is_group_share=false WHERE token_digest=decode('"+componentDigest+"','hex')");
    const afterLegacy=snapshot();migrateAssignmentWindow();
    if(snapshot()!==afterLegacy)throw Error("Second migration altered explicit metadata");
    // Prove malformed partially installed schemas cannot pass the migration.
    adminCmd("ALTER TABLE accent.word_assignments ALTER COLUMN starts_at TYPE text USING starts_at::text");
    let wrongTypeRejected=false;
    try{migrateAssignmentWindow()}catch{wrongTypeRejected=true}
    if(!wrongTypeRejected)throw Error("Incorrect starts_at type was accepted");
    adminCmd("ALTER TABLE accent.word_assignments ALTER COLUMN starts_at TYPE timestamptz USING starts_at::timestamptz");
    migrateAssignmentWindow();
    console.log("ASSIGNMENT_MIGRATION_WRONG_TYPE_REJECTED_PASS");


    const invitation=ok(await api(teacher,"POST",[...base,"invitation","rotate"],{}),200,"Create class invitation");
    ok(await api(student,"POST",["class-join",second.tenant_id,second.class_id,invitation.url.split("/").pop()],{student_name:"测试学生",grade_label:"G5"}),200,"Join class");
    const requests=ok(await api(teacher,"GET",[...base,"join-requests"]),200,"Read join requests");
    ok(await api(teacher,"POST",[...base,"join-requests",requests.requests[0].id,"decision"],{approve:true}),200,"Approve student");
    const gp=["tenants",second.tenant_id,"a",task.share_url.split("/").pop()];
    const wp=["tenants",second.tenant_id,"w",word.share_url.split("/").pop()];
    const ts=["tenants",second.tenant_id,"assignments",task.assignment_id],ws=["tenants",second.tenant_id,"word-assignments",word.assignment_id];
    ok(await api(student,"GET",gp),200,"Original sentence share");
    ok(await api(student,"POST",[...gp,"claim"],{}),200,"Claim sentence");
    ok(await api(student,"GET",wp),200,"Original word share");
    ok(await api(student,"POST",[...gp,"submit"],{}),409,"Incomplete sentence homework cannot hand in");
    ok(await api(student,"POST",[...wp,"submit"],{}),409,"Incomplete word homework cannot hand in");

    ok(await api(student,"POST",["student","tenants",second.tenant_id,"word-assignments",word.assignment_id,"open"],{}),200,"Claim word");
    if(process.env.CLASSROOM_WINDOW_REAL_SCORING==="1"){
      const fetchOriginal=globalThis.fetch;
      globalThis.fetch=((input:RequestInfo|URL,init?:RequestInit)=>String(input)==="http://127.0.0.1:18099/pronunciation"?fetchOriginal("http://127.0.0.1:8099/pronunciation",init):fetchOriginal(input,init)) as typeof fetch;
      try{
        const sentence=ok(await api(student,"GET",gp),200,"Read isolated sentence before real scoring").items[0];
        const vocab=ok(await api(student,"GET",wp),200,"Read isolated word before real scoring").items[0];
        for(const [share,item,text] of [[gp,sentence.sentence_id,"Hello there."],[wp,vocab.item_id,"book"]] as [string[],string,string][]){
          const wav=path.join(root,"date-window-real-"+item+".wav"),webm=path.join(root,"date-window-real-"+item+".webm");
          run("/usr/bin/espeak-ng",["-v","en-us","-s","140","-w",wav,text]);
          run("/usr/bin/ffmpeg",["-v","error","-y","-i",wav,"-c:a","libopus",webm]);
          const score=ok(await api(student,"POST",[...share,"items",item,"attempts"],new Uint8Array(fs.readFileSync(webm)),{"x-homework-submit-mode":"explicit-v1"}),200,"Real score saved before explicit submission");
          if(score.submitted||!score.ready_to_submit||!Number.isFinite(score.score))throw Error("Invalid real scoring receipt");
          const receipt=ok(await api(student,"POST",[...share,"submit"],{}),200,"Real explicit hand-in");
          if(!receipt.submitted||!receipt.new_submission||receipt.done!==receipt.total||!Number.isFinite(receipt.score))throw Error("Invalid explicit submission");
          const again=ok(await api(student,"POST",[...share,"submit"],{}),200,"Retry same real hand-in");
          if(again.new_submission||again.submitted_at!==receipt.submitted_at||again.score!==receipt.score)throw Error("Submission receipt changed");
        }
      }finally{globalThis.fetch=fetchOriginal;}
      console.log("ASSIGNMENT_WINDOW_REAL_HANDIN_PASS");
    }

    ok(await api(student,"POST",[...ts,"window"],{end_date:day(20)}),403,"Nonteacher cannot change window");
    ok(await api(teacher,"POST",[...ts,"window"],{end_date:"2026-02-30"}),400,"Invalid date rejected");
    for(const [prefix,share] of [[ts,gp],[ws,wp]]){
      const result=ok(await api(teacher,"POST",[...prefix,"window"],{end_date:day(20)}),200,"Extend beyond seven days");
      if(!result.original_link_preserved)throw Error("Link not preserved");
      ok(await api(student,"GET",share),200,"Original link survives extension");
      ok(await api(teacher,"POST",[...prefix,"close"],{}),200,"Close task");
      ok(await api(student,"GET",share),404,"Closed task denies original link");
      ok(await api(teacher,"POST",[...prefix,"window"],{end_date:day(20)}),200,"Reopen same task");
      ok(await api(student,"GET",share),200,"Original link survives reopen");
    }
    const dir=ok(await api(student,"GET",["student","tenants",second.tenant_id,"classes",second.class_id,"assignments"]),200,"Read existing claims after reopen");
    if(dir.assignments.length!==2||!dir.assignments.every((x:{claimed:boolean})=>x.claimed))throw Error("Claim state lost");
    adminCmd("UPDATE accent.class_assignments SET due_at=now()-interval '1 second' WHERE id='"+task.assignment_id+"'");
    ok(await api(student,"GET",gp),404,"Expired sentence deadline denies link despite live token");
    adminCmd("UPDATE accent.word_assignments SET expires_at=now()-interval '1 millisecond' WHERE id='"+word.assignment_id+"'");
    ok(await api(student,"GET",wp),404,"Expired word deadline denies link");
    const futureTask=ok(await api(teacher,"POST",[...base,"assignments"],{title:"Future sentence",sentence_set_id:material.set_id,sentence_ids:ids,start_date:day(2),end_date:day(5)}),200,"Schedule future sentence task");
    const futureWord=ok(await api(teacher,"POST",[...base,"word-assignments"],{title:"Future word",words:["book"],rights_confirmed:true,start_date:day(2),end_date:day(5)}),200,"Schedule future word task");
    const upcoming=ok(await api(student,"GET",["student","tenants",second.tenant_id,"classes",second.class_id,"assignments"]),200,"Read upcoming and expired tasks");
    for(const t of [futureTask,futureWord]){
      const item=upcoming.assignments.find((x:{id:string})=>x.id===t.assignment_id);
      if(!item||item.availability!=="scheduled"||!item.starts_at||!item.due_at)throw Error("Scheduled metadata missing");
    }
    for(const t of [task,word])if(upcoming.assignments.find((x:{id:string})=>x.id===t.assignment_id)?.availability!=="closed")throw Error("Expired task remains open");
    ok(await api(student,"POST",["student","tenants",second.tenant_id,"assignments",futureTask.assignment_id,"open"],{}),409,"Future sentence direct entry denied");
    ok(await api(student,"POST",["student","tenants",second.tenant_id,"word-assignments",futureWord.assignment_id,"open"],{}),409,"Future word direct entry denied");
    ok(await api(student,"GET",["tenants",second.tenant_id,"a",futureTask.share_url.split("/").pop()]),404,"Future sentence share denied");
    ok(await api(student,"GET",["tenants",second.tenant_id,"w",futureWord.share_url.split("/").pop()]),404,"Future word share denied");
    const renewed=ok(await api(teacher,"POST",["tenants",second.tenant_id,"assignments",futureTask.assignment_id,"invite","renew"],{}),200,"Renew scheduled group link");
    if(new Date(renewed.expires_at).toISOString()!==new Date(day(6)+"T00:00:00+08:00").toISOString()||renewed.expires_in_days===7)throw Error("Renewed share advertised incorrect deadline");
    console.log("ASSIGNMENT_WINDOW_ISOLATED_DB_E2E_PASS");success=true;return;
  }
  const book=ok(await api(teacher,"GET",[...base,"books","kids-box-student-1"]),200,"Read private original textbook index");
  if(book.total_pdf_pages!==94||book.sections.length!==18)throw Error("Book index incorrect");
  const denied=await api(students[0],"GET",[...base,"books"]);
  if(denied.code!==403)throw Error("Unapproved student can read teacher books: "+denied.code);
  const draft=ok(await api(teacher,"GET",[...base,"books","kids-box-student-1","pages","16","ocr"]),200,"Read source-backed unit material");
  if(!draft.source_note?.candidate_text)throw Error("Source note unavailable");
  const text=draft.source_note.candidate_text;
  ok(await api(teacher,"POST",[...base,"books","kids-box-student-1","pages","16","review"],{text,expected_version:0,confirmed_original:true}),200,"Persist teacher review");
  const reviewed=ok(await api(teacher,"GET",[...base,"books","kids-box-student-1","pages","16","ocr"]),200,"Reload saved review");
  if(reviewed.review_status!=="teacher_verified"||reviewed.text_draft!==text)throw Error("Review not persisted");
  const sentences=reviewed.text_draft.split("\n").map((x:string)=>x.trim()).filter((x:string)=>x.length>=12&&x.length<=350);
  if(!sentences.length)throw Error("No suitable sentence");
  ok(await api(teacher,"POST",[...base,"materials"],{title:"Invalid heading",sentences:["♥New sentences学习句型："],rights_confirmed:true}),400,"Reject mixed-language textbook heading");
  const shortMaterial=ok(await api(teacher,"POST",[...base,"materials"],{title:"Short fixture",sentences:["Hello!","Hi!","Good morning!"],rights_confirmed:true}),200,"Accept real short English utterances");
  if(shortMaterial.count!==3)throw Error("Short target import mismatch");
  const material=ok(await api(teacher,"POST",[...base,"materials"],{title:"Unit 2 跟读",sentences,rights_confirmed:true}),200,"Import reviewed textbook sentences");
  const catalog=ok(await api(teacher,"GET",[...base,"catalog"]),200,"Read saved material");
  const ids=catalog.items.filter((x:{sentence_set_id:string})=>x.sentence_set_id===material.set_id).map((x:{id:string})=>x.id);
  if(ids.length!==sentences.length)throw Error("Material mismatch");
  for(let offset=0;offset<ids.length;offset+=5)ok(await api(teacher,"POST",[...base,"reference-prewarm"],{sentence_set_id:material.set_id,sentence_ids:ids.slice(offset,offset+5)}),200,"Prewarm approved assignment audio");
  ok(await api(students[0],"POST",[...base,"reference-prewarm"],{sentence_set_id:material.set_id,sentence_ids:ids.slice(0,1)}),403,"Reject nonteacher generation request");
  const assignment=ok(await api(teacher,"POST",[...base,"assignments"],{title:"Unit 2 作业",sentence_set_id:material.set_id,sentence_ids:ids}),200,"Publish assignment for second class");
  if(!assignment.share_url?.startsWith("https://socthink.cn/"))throw Error("Invalid share URL");
  const assignments=ok(await api(teacher,"GET",[...base,"assignments","list"]),200,"Verify assignment persisted");
  if(!assignments.assignments.some((x:{id:string})=>x.id===assignment.assignment_id))throw Error("Assignment missing");
  const other=ok(await api(teacher,"GET",["tenants",first.tenant_id,"classes",first.class_id,"assignments","list"]),200,"First class stays isolated");
  if(other.assignments.length)throw Error("Cross-class assignment leak");
  const report=ok(await api(teacher,"GET",["tenants",second.tenant_id,"assignments",assignment.assignment_id,"report"]),200,"Read actual assignment report");
  if(report.total!==0||report.submitted!==0)throw Error("Unexpected roster");
  const student=students[0];
  const directory=["student","tenants",second.tenant_id,"classes",second.class_id,"assignments"];
  const open=["student","tenants",second.tenant_id,"assignments",assignment.assignment_id,"open"];
  ok(await api(student,"GET",directory),403,"Unapproved student cannot list homework");
  ok(await api(student,"POST",open,{}),403,"Unapproved student cannot open homework");
  const invitation=ok(await api(teacher,"POST",[...base,"invitation","rotate"],{}),200,"Create class invitation");
  const joinPath=["class-join",second.tenant_id,second.class_id,invitation.url.split("/").pop()];
  const joined=ok(await api(student,"POST",joinPath,{student_name:"测试学生",grade_label:"G5"}),200,"Student applies after homework already published");
  if(joined.status!=="pending")throw Error("Expected pending");
  const requests=ok(await api(teacher,"GET",[...base,"join-requests"]),200,"Teacher reads application");
  ok(await api(teacher,"POST",[...base,"join-requests",requests.requests[0].id,"decision"],{approve:true}),200,"Approve student");
  const own=ok(await api(student,"GET",["student","classes"]),200,"Student reads approved class");
  if(own.classes.length!==1||own.classes[0].class_id!==second.class_id)throw Error("Wrong approved class");
  const tasks=ok(await api(student,"GET",directory),200,"Late joiner sees preexisting homework");
  if(tasks.assignments.length!==1||tasks.assignments[0].id!==assignment.assignment_id)throw Error("Published homework invisible");
  ok(await api(student,"GET",["student","tenants",first.tenant_id,"classes",first.class_id,"assignments"]),403,"Other class remains private");
  const direct=ok(await api(student,"POST",open,{}),200,"Open homework without teacher share link");
  const token=direct.practice_path.split("/").pop();
  const homework=ok(await api(student,"GET",["tenants",second.tenant_id,"a",token]),200,"Read exact assignment using issued path");
  if(homework.assignment_id!==assignment.assignment_id||homework.items.length!==ids.length)throw Error("Wrong task content");
  ok(await api(student,"POST",["tenants",second.tenant_id,"a",token,"claim"],{}),200,"Claim assignment");
  const {assignmentWindow}=await import("../src/lib/classroom-assignment-window");
  const fixed=assignmentWindow({start_date:"2026-11-30",end_date:"2026-12-05"},Date.parse("2026-12-02T06:00:00Z"));
  if(fixed.starts_at!=="2026-11-29T16:00:00.000Z"||fixed.due_at!=="2026-12-05T16:00:00.000Z")throw Error("Beijing date mismatch");
  const end=new Date(Date.now()+20*86400000+8*3600000).toISOString().slice(0,10);
  const win=["tenants",second.tenant_id,"assignments",assignment.assignment_id,"window"];
  const group=["tenants",second.tenant_id,"a",assignment.share_url.split("/").pop()];
  ok(await api(student,"POST",win,{end_date:end}),403,"Nonteacher cannot extend");
  ok(await api(teacher,"POST",win,{end_date:"2026-02-30"}),400,"Reject invalid calendar date");
  const extended=ok(await api(teacher,"POST",win,{end_date:end}),200,"Extend beyond original seven days");
  if(!extended.original_link_preserved)throw Error("Lost original share link");
  ok(await api(student,"GET",group),200,"Original group link survives extension");
  ok(await api(teacher,"POST",["tenants",second.tenant_id,"assignments",assignment.assignment_id,"close"],{}),200,"Close for date-window test");
  ok(await api(student,"GET",group),404,"Closed task denies original link");
  ok(await api(teacher,"POST",win,{end_date:end}),200,"Reopen same assignment");
  ok(await api(student,"GET",group),200,"Original group link works after reopening");
  const claimed=ok(await api(student,"GET",directory),200,"Claim reflected in student directory");
  if(!claimed.assignments[0].claimed)throw Error("Missing claim state");
  ok(await api(students[1],"GET",["tenants",second.tenant_id,"a",token]),403,"New token cannot expose homework to nonmember");
  const referencePath=["tenants",second.tenant_id,"a",token,"items",homework.items[0].sentence_id,"reference"];
  const prepared=ok(await api(student,"GET",referencePath),200,"Approved student can read pre-generated exact audio");
  if(!(prepared instanceof ArrayBuffer)||prepared.byteLength<3000)throw Error("Invalid pre-generated MP3");
  ok(await api(students[1],"GET",referencePath),403,"Unapproved student cannot read private reference audio");
  ok(await api(student,"GET",[...referencePath.slice(0,5),crypto.randomUUID(),"reference"]),404,"Nonassigned reference is denied");
  // Real synthetic clips generated by the isolated Kokoro word RPC canary.
  const wordFixtures=process.env.CLASSROOM_TEST_WORD_MP3_DIR;
  if(wordFixtures){
   const words=["one","Mr. Star","I","school"];
   for(const [i,word] of words.entries()){
    const digest=crypto.createHash("sha256").update("kokoro-af_heart-v1\0"+word).digest("hex");
    fs.copyFileSync(path.join(wordFixtures,"word-"+i+".mp3"),path.join(referenceDir,digest+".mp3"));
   }
   ok(await api(student,"POST",[...base,"word-reference-prewarm"],{words,rights_confirmed:true}),403,"Student cannot prewarm teacher word targets");
   ok(await api(teacher,"POST",[...base,"word-reference-prewarm"],{words,rights_confirmed:false}),400,"Unconfirmed rights denied");
   ok(await api(teacher,"POST",[...base,"word-reference-prewarm"],{words,rights_confirmed:true}),200,"Teacher can prewarm approved word cache");
   const wordAssignment=ok(await api(teacher,"POST",[...base,"word-assignments"],{title:"Test vocabulary",words,rights_confirmed:true}),200,"Publish prepared words");
   const wt=wordAssignment.share_url.split("/").pop(),wp=["tenants",second.tenant_id,"w",wt];
   const wordHomework=ok(await api(student,"GET",wp),200,"Student reads word homework");
   const wid=wordAssignment.assignment_id,dp=["student","tenants",second.tenant_id,"word-assignments",wid];
   const list=ok(await api(student,"GET",directory),200,"Unified student directory includes both kinds");
   if(!list.assignments.some((x:{id:string;kind:string})=>x.id===wid&&x.kind==='word')||!list.assignments.some((x:{kind:string})=>x.kind==='sentence'))throw Error("Missing unified assignment kinds");
   ok(await api(students[1],"POST",[...dp,"open"],{}),403,"Nonmember cannot open direct word homework");
   const opened=ok(await api(student,"POST",[...dp,"open"],{}),200,"Student claims word homework without share token");
   if(opened.practice_path!=="/english/pronunciation/app/w/"+second.tenant_id+"/"+wid)throw Error("Bad direct path");
   const dir2=ok(await api(student,"GET",directory),200,"Word claim reflected in directory");
   if(!dir2.assignments.find((x:{id:string})=>x.id===wid)?.claimed)throw Error("Word claim missing");
   const directPath=["tenants",second.tenant_id,"w",wid];
   ok(await api(student,"GET",directPath),200,"Direct word homework readable");
   ok(await api(students[1],"GET",directPath),403,"Direct UUID does not bypass enrollment");
   ok(await api(student,"GET",[...directPath,"items",wordHomework.items[0].item_id,"reference"]),200,"Direct word MP3 readable");
   ok(await api(student,"POST",[...directPath,"submit"],{}),409,"Incomplete vocabulary hand-in denied");
   ok(await api(students[1],"POST",[...directPath,"submit"],{}),403,"Nonmember vocabulary hand-in denied");
   ok(await api(students[1],"GET",[...directPath,"items",wordHomework.items[0].item_id,"reference"]),403,"Direct word audio denied to nonmember");
   const detail=ok(await api(student,"GET",[...dp,"detail"]),200,"Direct word details and own results");
   if(detail.task.items.length!==words.length||detail.history.receipt_status!=="in_progress")throw Error("Wrong direct word detail");
   ok(await api(students[1],"GET",[...dp,"detail"]),403,"Nonmember direct detail denied");
   ok(await api(student,"GET",wp),200,"Teacher's original word share link still works");
   const report=ok(await api(teacher,"GET",["tenants",second.tenant_id,"word-assignments",wid,"report"]),200,"Teacher sees own word assignment report");
   if(report.items.length!==words.length)throw Error("Teacher report missing words");

   if(wordHomework.items.length!==words.length)throw Error("Wrong word count");
   for(const item of wordHomework.items){const audio=ok(await api(student,"GET",[...wp,"items",item.item_id,"reference"]),200,"Authorized word audio");if(!(audio instanceof ArrayBuffer)||audio.byteLength<3000)throw Error("Invalid word audio");}
   ok(await api(students[1],"GET",[...wp,"items",wordHomework.items[0].item_id,"reference"]),403,"Nonmember word audio denied");
   ok(await api(null,"GET",[...wp,"items",wordHomework.items[0].item_id,"reference"]),401,"Anonymous word audio denied");
   ok(await api(student,"GET",[...wp,"items",crypto.randomUUID(),"reference"]),404,"Nonassigned word audio denied");
  }
  const wallPath=["tenants",second.tenant_id,"a",token,"wall"];
  const wall=ok(await api(student,"GET",wallPath),200,"Student wall works without a preentered roster");
  if(wall.cards.filter((c:{mine:boolean})=>c.mine).length!==1||wall.cards[0].avatar!=="🐬"||wall.cards[0].alias!=="测试学生")throw Error("Own avatar missing or wrong");
  ok(await api(teacher,"POST",[...base,"expected-roster"],{names:["名单上的其他姓名"]}),200,"Create roster without matching nickname");
  const withRoster=ok(await api(student,"GET",wallPath),200,"Approved student stays visible even when roster differs");
  if(withRoster.cards.filter((c:{mine:boolean})=>c.mine).length!==1)throw Error("Roster erased own avatar");
  // Use real synthetic speech and the local production-compatible scorer, never fabricated scores.
  const fetchOriginal=globalThis.fetch;
  globalThis.fetch=((input:RequestInfo|URL,init?:RequestInit)=>String(input)==="http://127.0.0.1:18099/pronunciation"?fetchOriginal("http://127.0.0.1:8099/pronunciation",init):fetchOriginal(input,init)) as typeof fetch;
  const submitPath=["tenants",second.tenant_id,"a",token,"submit"];
  ok(await api(student,"POST",submitPath,{}),409,"Incomplete sentence hand-in denied");
  ok(await api(students[1],"POST",submitPath,{}),403,"Nonmember sentence hand-in denied");
  ok(await api(null,"POST",submitPath,{}),401,"Anonymous hand-in denied");
  let lastAttempt:{score:number;submitted:boolean;attempt_id:string;ready_to_submit:boolean}|undefined;
  try{
    for(const [index,item] of homework.items.entries()){
      const wav=path.join(root,"canary-"+index+".wav"),webm=path.join(root,"canary-"+index+".webm");
      run("/usr/bin/espeak-ng",["-v","en-us","-s","145","-w",wav,item.sentence]);
      run("/usr/bin/ffmpeg",["-v","error","-y","-i",wav,"-c:a","libopus",webm]);
      lastAttempt=ok(await api(student,"POST",["tenants",second.tenant_id,"a",token,"items",item.sentence_id,"attempts"],new Uint8Array(fs.readFileSync(webm)),{"x-homework-submit-mode":"explicit-v1"}),200,"Real scoring for sentence "+(index+1));
      if(!lastAttempt||typeof lastAttempt.score!=="number"||lastAttempt.score<0||lastAttempt.score>100)throw Error("Real scorer missing valid score");
    }
  }finally{globalThis.fetch=fetchOriginal;}
  if(lastAttempt?.submitted||!lastAttempt?.ready_to_submit)throw Error("Explicit assignment not ready or prematurely submitted");
  const before=ok(await api(student,"GET",directory),200,"All recordings saved but not yet handed in");
  if(before.assignments.find((x:{id:string})=>x.id===assignment.assignment_id)?.submitted)throw Error("Unexpected submitted state");
  const receipt=ok(await api(student,"POST",submitPath,{}),200,"Explicit hand-in success reward");
  if(!receipt.submitted||!receipt.new_submission||receipt.done!==homework.items.length||receipt.finish_order!==1||receipt.voice!=="first"||typeof receipt.score!=="number"||receipt.score<0||receipt.score>100)throw Error("Invalid evidence-based reward receipt: "+JSON.stringify(receipt));
  if(!receipt.badges.some((b:{code:string})=>b.code==="first")||receipt.badges.some((b:{code:string})=>b.code==="highest"))throw Error("False or missing reward badge");
  const duplicate=ok(await api(student,"POST",submitPath,{}),200,"Repeated hand-in idempotent");
  if(duplicate.new_submission||duplicate.submitted_at!==receipt.submitted_at||duplicate.score!==receipt.score)throw Error("Changed submission snapshot");
  const completed=ok(await api(student,"GET",directory),200,"Student sees submitted homework");
  if(!completed.assignments.find((x:{id:string})=>x.id===assignment.assignment_id)?.submitted)throw Error("Submission state missing");
  const checked=ok(await api(teacher,"GET",["tenants",second.tenant_id,"assignments",assignment.assignment_id,"report"]),200,"Teacher sees submitted assignment and real score");
  if(checked.total!==1||checked.submitted!==1||checked.students[0].best_score===null)throw Error("Teacher report missing completed task");
  ok(await api(teacher,"POST",["tenants",second.tenant_id,"assignments",assignment.assignment_id,"feedback"],{student_id:checked.students[0].student_id,attempt_id:lastAttempt.attempt_id,comment:"测试反馈：继续练习。"}),200,"Teacher sends feedback");
  const history=ok(await api(student,"GET",["tenants",second.tenant_id,"assignments",assignment.assignment_id,"my-attempts"]),200,"Student sees own real result and teacher feedback");
  if(history.teacher_feedback.length!==1||!history.submitted||history.attempt_count!==homework.items.length)throw Error("Incomplete history");
  if(wordFixtures){
    const peer=students[1];
    ok(await api(peer,"POST",joinPath,{student_name:"另一位测试学生",grade_label:"G5"}),200,"Second synthetic student applies");
    const pending=ok(await api(teacher,"GET",[...base,"join-requests"]),200,"Read second student's pending application");
    const candidate=pending.requests.find((x:{student_name:string})=>x.student_name==="另一位测试学生");if(!candidate)throw Error("No second student request");
    ok(await api(teacher,"POST",[...base,"join-requests",candidate.id,"decision"],{approve:true}),200,"Approve second synthetic student");
    const shared=ok(await api(teacher,"POST",[...base,"word-assignments"],{title:"Submission ranking fixture",words:["school"],rights_confirmed:true}),200,"Create isolated one-word ranking fixture");
    const route=["tenants",second.tenant_id,"w",shared.share_url.split("/").pop()];
    const item=ok(await api(student,"GET",route),200,"Read ranking fixture").items[0];
    const wav=path.join(wordFixtures,"word-3.mp3"),webm=path.join(root,"word-rank-canary.webm");
    run("/usr/bin/ffmpeg",["-v","error","-y","-i",wav,"-c:a","libopus",webm]);
    const bytes=new Uint8Array(fs.readFileSync(webm));
    const headers={"x-homework-submit-mode":"explicit-v1"};
    const submit=[...route,"submit"];
    globalThis.fetch=((input:RequestInfo|URL,init?:RequestInit)=>String(input)==="http://127.0.0.1:18099/pronunciation"?fetchOriginal("http://127.0.0.1:8099/pronunciation",init):fetchOriginal(input,init)) as typeof fetch;
    try{
      const firstScore=ok(await api(student,"POST",[...route,"items",item.item_id,"attempts"],bytes,headers),200,"Real word score saved without submitting");
      if(firstScore.submitted||!firstScore.ready_to_submit)throw Error("Word score prematurely submitted");
      const first=ok(await api(student,"POST",submit,{}),200,"Word first submission reward");
      if(first.finish_order!==1||first.badges.some((b:{code:string})=>b.code==="highest"))throw Error("First award misclassified");
      const secondScore=ok(await api(peer,"POST",[...route,"items",item.item_id,"attempts"],bytes,headers),200,"Second real word score saved");
      if(secondScore.submitted||!secondScore.ready_to_submit)throw Error("Second word prematurely submitted");
      const secondReceipt=ok(await api(peer,"POST",submit,{}),200,"Second student submission reward");
      if(secondReceipt.finish_order!==2||secondReceipt.badges.some((b:{code:string})=>b.code==="first"))throw Error("Incorrect second rank");
      const comparable=firstScore.model_version===secondScore.model_version&&firstScore.model_version!=="unspecified";
      if(secondReceipt.badges.some((b:{code:string})=>b.code==="highest")!==(comparable&&secondScore.score>=firstScore.score))throw Error("Highest-score badge does not follow evidence");
      const replay=ok(await api(student,"POST",submit,{}),200,"First reward rechecked after second submission");
      if(replay.submitted_at!==first.submitted_at||replay.score!==first.score||replay.finish_order!==1||replay.new_submission)throw Error("Reward snapshot changed");
      const legacy=ok(await api(teacher,"POST",[...base,"word-assignments"],{title:"Legacy compatibility fixture",words:["school"],rights_confirmed:true}),200,"Create legacy fixture");
      const legacyRoute=["tenants",second.tenant_id,"w",legacy.share_url.split("/").pop()];const legacyItem=ok(await api(student,"GET",legacyRoute),200,"Read legacy fixture").items[0];
      const old=ok(await api(student,"POST",[...legacyRoute,"items",legacyItem.item_id,"attempts"],bytes),200,"Legacy client still auto-submits");if(!old.submitted)throw Error("Legacy auto-submission lost");
    }finally{globalThis.fetch=fetchOriginal;}
  }
  ok(await api(teacher,"POST",["tenants",second.tenant_id,"assignments",assignment.assignment_id,"close"],{}),200,"Teacher closes assignment");
  ok(await api(student,"POST",open,{}),409,"Closed assignment cannot reopen");
  console.log("TEACHER_WORKSPACE_DB_E2E_PASS classes=2 textbook_pages=94 assignment=1 student_denied=true isolated=true");
  success=true;
}finally {
  if(closePool){
    try{await closePool();console.log("ISOLATED_PG_POOL_CLOSED_PASS");}
    catch(err){success=false;console.error("ISOLATED_PG_POOL_CLOSE_FAIL",String(err));}
  }
  if(started){
    const stop=spawnSync(PG+"/pg_ctl",["-D",data,"-m","immediate","-w","stop"],
      {encoding:"utf8",timeout:20000});
    if(stop.status!==0)console.error("TEST_POSTGRES_STOP_ERROR",String(stop.stderr||"").slice(0,700));
  }
  fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  console.log("ISOLATED_TEST_STORAGE_CLEANED",success);
}
}
main().catch(err=>{console.error("CLASSROOM_NATIVE_E2E_FAIL",err instanceof Error?err.message:String(err));process.exitCode=1});
