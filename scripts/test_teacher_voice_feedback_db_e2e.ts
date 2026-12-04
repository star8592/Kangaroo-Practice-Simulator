#!/usr/bin/env npx tsx
/** Disposable PG18: teacher feedback migration, real audio transport, same-class and nonmember ACLs. No production writes or scoring calls. */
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
    "-f",path.resolve(process.cwd(),"ops/db/20261120_accent_teacher_book_page_reviews.sql")]);

  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres","-f",path.resolve(process.cwd(),"ops/db/013_platform_capability_grants.sql")]);
  run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres","-f",path.resolve(process.cwd(),"ops/db/20261202_accent_personal_word_homework.sql")]);
  for(let repeat=0;repeat<2;repeat++)run(L,["-X","-q","-v","ON_ERROR_STOP=1","-h",socket,"-p",String(port),"-d","postgres","-f",path.resolve(process.cwd(),"ops/db/20261201_accent_teacher_voice_feedback.sql")]);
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
  async function api(who:typeof people[number]|null,method:"GET"|"POST",segments:string[],body?:Record<string,unknown>|Uint8Array|FormData,extra:Record<string,string>={},search?:string){
    const headers:Record<string,string>={"host":"socthink.cn","accept":"application/json",...extra};
    if(who)headers.cookie=cookies.get(who.id)!;
    if(method==="POST")headers.origin="https://socthink.cn";
    let wire:BodyInit|undefined;
    if(body instanceof FormData){wire=body;}else if(body instanceof Uint8Array){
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


  const first=ok(await api(teacher,"POST",["teacher","onboard"],{class_name:"隔离点评班"}),200,"Create class");
  const base=["tenants",first.tenant_id,"classes",first.class_id];
  const material=ok(await api(teacher,"POST",[...base,"materials"],{title:"Synthetic feedback",sentences:["Good morning!"],rights_confirmed:true}),200,"Import synthetic sentence");
  const catalog=ok(await api(teacher,"GET",[...base,"catalog"]),200,"Read catalog");
  const sentence=catalog.items.find((x:{sentence_set_id:string})=>x.sentence_set_id===material.set_id);
  if(!sentence)throw Error("Missing fixture sentence");
  const wav=path.join(root,"fixture.wav"),mp3=path.join(root,"fixture.mp3"),webm=path.join(root,"fixture.webm");
  run("/usr/bin/espeak-ng",["-v","en-us","-s","145","-w",wav,"Good morning!"]);
  run("/usr/bin/ffmpeg",["-v","error","-y","-i",wav,"-c:a","libmp3lame",mp3]);
  run("/usr/bin/ffmpeg",["-v","error","-y","-i",wav,"-c:a","libopus",webm]);
  const digest=crypto.createHash("sha256").update("kokoro-af_heart-v1\0Good morning!").digest("hex");
  fs.copyFileSync(mp3,path.join(referenceDir,digest+".mp3"));
  const assignment=ok(await api(teacher,"POST",[...base,"assignments"],{title:"Synthetic task",sentence_set_id:material.set_id,sentence_ids:[sentence.id]}),200,"Publish synthetic task");
  const reportPath=["tenants",first.tenant_id,"assignments",assignment.assignment_id];
  const invite=ok(await api(teacher,"POST",[...base,"invitation","rotate"],{}),200,"Class invite");
  const joinPath=["class-join",first.tenant_id,first.class_id,invite.url.split("/").pop()];
  const token=assignment.share_url.split("/").pop();
  const studentIds:string[]=[];
  for(let i=0;i<2;i++){
    ok(await api(students[i],"POST",joinPath,{student_name:"学生"+(i+1),grade_label:"G5"}),200,"Apply");
    const pending=ok(await api(teacher,"GET",[...base,"join-requests"]),200,"Read pending");
    ok(await api(teacher,"POST",[...base,"join-requests",pending.requests[0].id,"decision"],{approve:true}),200,"Approve student");
    const homework=ok(await api(students[i],"GET",["tenants",first.tenant_id,"a",token]),200,"Read assigned homework");
    studentIds.push(homework.student_id);
    ok(await api(students[i],"POST",["tenants",first.tenant_id,"a",token,"claim"],{}),200,"Claim homework");
  }
  const wordWav=path.join(root,"word.wav"),wordMp3=path.join(root,"word.mp3");
  run("/usr/bin/espeak-ng",["-v","en-us","-w",wordWav,"morning"]);
  run("/usr/bin/ffmpeg",["-v","error","-y","-i",wordWav,"-c:a","libmp3lame",wordMp3]);
  fs.copyFileSync(wordMp3,path.join(referenceDir,crypto.createHash("sha256").update("kokoro-af_heart-v1\0morning").digest("hex")+".mp3"));
  ok(await api(teacher,"POST",[...base,"word-assignments"],{title:"Wrong endpoint",words:["morning"],rights_confirmed:true,target_student_id:studentIds[0]}),400,"Class-wide endpoint cannot silently publish a personal task");
  const personal=ok(await api(teacher,"POST",[...base,"personal-word-assignments"],{title:"个人单词复习",words:["morning"],rights_confirmed:true,target_student_id:studentIds[0]}),200,"Create personal vocabulary task");
  const personalPath=["tenants",first.tenant_id,"w",personal.share_url.split("/").pop()];
  const directPath=["tenants",first.tenant_id,"w",personal.assignment_id];
  const ownWords=ok(await api(students[0],"GET",personalPath),200,"Personal task owner can use share link");
  ok(await api(students[1],"GET",personalPath),404,"Classmate cannot use personal share link");
  ok(await api(students[1],"GET",directPath),404,"Classmate cannot use direct UUID");
  ok(await api(students[1],"GET",[...personalPath,"items",ownWords.items[0].item_id,"reference"]),404,"Classmate cannot obtain personal audio");
  ok(await api(students[0],"GET",[...personalPath,"items",ownWords.items[0].item_id,"reference"]),200,"Owner obtains individual word audio");
  const dir=["student","tenants",first.tenant_id,"classes",first.class_id,"assignments"];
  const ownDir=ok(await api(students[0],"GET",dir),200,"Owner task directory");
  const otherDir=ok(await api(students[1],"GET",dir),200,"Classmate task directory");
  if(!ownDir.assignments.some((x:{id:string})=>x.id===personal.assignment_id)||otherDir.assignments.some((x:{id:string})=>x.id===personal.assignment_id))throw Error("Personal task visibility violation");
  ok(await api(students[1],"POST",["student","tenants",first.tenant_id,"word-assignments",personal.assignment_id,"open"],{}),404,"Classmate cannot claim personal task");
  ok(await api(students[1],"POST",[...personalPath,"items",ownWords.items[0].item_id,"attempts"],new Uint8Array(fs.readFileSync(webm))),404,"Classmate cannot submit personal recording");
  const general=ok(await api(teacher,"POST",[...base,"word-assignments"],{title:"Class-wide task",words:["morning"],rights_confirmed:true}),200,"Existing class-wide vocabulary remains available");
  ok(await api(students[1],"GET",["tenants",first.tenant_id,"w",general.share_url.split("/").pop()]),200,"Classmate can access normal class-wide task");
  const {tx}=await import("../src/lib/classroom-web-core");
  await tx({tenant:first.tenant_id,account:studentIds[1]},async db=>{
   for(const table of ["word_assignments","word_assignment_items","word_assignment_receipts","word_assignment_attempts"]){
    const key=table==="word_assignments"?"id":"assignment_id";
    const result=await db.query("SELECT count(*)::int AS n FROM accent."+table+" WHERE tenant_id=$1 AND "+key+"=$2",[first.tenant_id,personal.assignment_id]);
    if(result.rows[0].n!==0)throw Error("DB audience policy leaked "+table);
   }
   console.log("PASS old unfiltered queries cannot see private word assignment or child rows");
  });
  if(process.env.CLASSROOM_REAL_RETEST==="1"){
   const original=globalThis.fetch;
   globalThis.fetch=((input:RequestInfo|URL,init?:RequestInit)=>String(input)==="http://127.0.0.1:18099/pronunciation"?original("http://127.0.0.1:8099/pronunciation",init):original(input,init)) as typeof fetch;
   try{
    for(const [index,text] of ["evening","morning"].entries()){
     const recording=path.join(root,"retest-"+index+".webm"),source=path.join(root,"retest-"+index+".wav");
     run("/usr/bin/espeak-ng",["-v","en-us","-s","130","-w",source,text]);
     run("/usr/bin/ffmpeg",["-v","error","-y","-i",source,"-c:a","libopus",recording]);
     const result=ok(await api(students[0],"POST",[...personalPath,"items",ownWords.items[0].item_id,"attempts"],new Uint8Array(fs.readFileSync(recording))),200,"Real scorer retest "+(index+1));
     if(typeof result.score!=="number"||result.score<0||result.score>100)throw Error("No valid score");
     console.log("Actual synthetic score",index+1,result.score,result.model_version);
    }
   }finally{globalThis.fetch=original;}
  }
  const report=ok(await api(teacher,"GET",["tenants",first.tenant_id,"word-assignments",personal.assignment_id,"report"]),200,"Teacher personal word report");
  if(report.total!==1||report.students[0].student_id!==studentIds[0])throw Error("Personal report audience mismatch");
  if(process.env.CLASSROOM_REAL_RETEST==="1"){
   const e=report.retest_evidence[0];
   if(!e||e.attempt_count!==2||e.first_attempt_id===e.latest_attempt_id||Math.abs(e.delta-(e.latest_score-e.first_score))>0.11)throw Error("Retest evidence missing or wrong");
   console.log("PASS real scorer same target and model comparison",e.first_score,e.latest_score,e.delta);
   ok(await api(students[0],"GET",["tenants",first.tenant_id,"word-recordings",e.latest_attempt_id]),200,"Own retest recording");
   ok(await api(students[1],"GET",["tenants",first.tenant_id,"word-recordings",e.latest_attempt_id]),404,"Classmate cannot read personal retest recording");
  }
  ok(await api(teacher,"POST",[...base,"personal-word-assignments"],{title:"Invalid target",words:["morning"],rights_confirmed:true,target_student_id:crypto.randomUUID()}),403,"Reject nonmember target");
  const empty=ok(await api(teacher,"GET",[...reportPath,"review",studentIds[0]]),200,"Teacher can review unpracticed task");
  if(empty.practiced!==0||empty.average!==null)throw Error("Unpracticed task must not fabricate a grade");
  let reviewedAttempt:string|null=null;
  if(process.env.CLASSROOM_REAL_TIMING==="1"){
   const original=globalThis.fetch;
   let calls=0;
   globalThis.fetch=((input:RequestInfo|URL,init?:RequestInit)=>{
    if(String(input)!=="http://127.0.0.1:18099/pronunciation")return original(input,init);
    if(!(init?.body instanceof FormData)||init.body.get("speech_timing")!=="true")throw Error("Missing sentence timing opt-in");
    calls++;return original("http://127.0.0.1:8099/pronunciation",init);
   }) as typeof fetch;
   try{
    const route=["tenants",first.tenant_id,"a",token,"items",sentence.id,"attempts"],bytes=new Uint8Array(fs.readFileSync(webm));
    const requestId=crypto.randomUUID();
    const result=ok(await api(students[0],"POST",route,bytes,{"x-request-id":requestId}),200,"Real sentence score with timing");
    reviewedAttempt=result.attempt_id;
    if(!result.assessment?.speech_timing||result.assessment.speech_timing.duration_ms<=0)throw Error("Scorer timing absent");
    const again=ok(await api(students[0],"POST",route,bytes,{"x-request-id":requestId}),200,"Repeat exact request");
    if(calls!==1||!again.duplicate||again.attempt_id!==result.attempt_id)throw Error("Idempotency violation");
    const measured=await tx({tenant:first.tenant_id,account:studentIds[0]},async db=>{
     const r=await db.query("SELECT duration_ms FROM accent.pronunciation_attempts WHERE tenant_id=$1 AND id=$2",[first.tenant_id,result.attempt_id]);return r.rows[0].duration_ms;
    });
    if(measured!==result.assessment.speech_timing.duration_ms)throw Error("Measured duration not persisted");
    const analyzed=ok(await api(teacher,"GET",[...reportPath,"review",studentIds[0]]),200,"Teacher reads measured timing evidence");
    if(analyzed.timing_coverage!==1||analyzed.items[0].speech_timing.duration_ms!==measured)throw Error("Teacher timing mismatch");
    const other=ok(await api(teacher,"GET",[...reportPath,"review",studentIds[1]]),200,"Other student's empty review");
    if(other.timing_coverage!==0||other.practiced!==0)throw Error("Timing leaked across students");
    console.log("REAL_CLASSROOM_TIMING_PASS",JSON.stringify({duration_ms:measured,timing:analyzed.items[0].speech_timing,score:result.score,worker_calls:calls}));
   }finally{globalThis.fetch=original;}
  }
  ok(await api(students[0],"GET",[...reportPath,"review",studentIds[0]]),403,"Student cannot read teacher review");
  ok(await api(teacher,"POST",[...reportPath,"feedback"],{student_id:studentIds[0],word_position:0,comment:"Synthetic invalid"}),400,"Word feedback requires recording");
  if(reviewedAttempt){
   ok(await api(teacher,"POST",[...reportPath,"feedback"],{student_id:studentIds[0],attempt_id:reviewedAttempt,word_position:2,comment:"Synthetic invalid"}),400,"Word index cannot exceed original sentence");
   ok(await api(teacher,"POST",[...reportPath,"feedback"],{student_id:studentIds[1],attempt_id:reviewedAttempt,word_position:1,comment:"Synthetic wrong owner"}),403,"Word feedback cannot use other student's recording");
  }
  const form=new FormData();form.set("student_id",studentIds[0]);form.set("comment","Good job!\nKeep practicing.");
  if(reviewedAttempt){form.set("attempt_id",reviewedAttempt);form.set("word_position","1");}
  form.set("audio",new Blob([new Uint8Array(fs.readFileSync(webm))],{type:"audio/webm"}),"feedback.webm");
  ok(await api(students[1],"POST",[...reportPath,"feedback"],form),403,"Student cannot send teacher feedback");
  const saved=ok(await api(teacher,"POST",[...reportPath,"feedback"],form),200,"Teacher sends real WebM and multiline feedback");
  const audioPath=[...reportPath,"feedback-audio",saved.feedback_id];
  const audio=ok(await api(students[0],"GET",audioPath),200,"Intended student reads feedback audio");
  if(!(audio instanceof ArrayBuffer)||!Buffer.from(audio).equals(fs.readFileSync(webm)))throw Error("Feedback audio bytes mismatch");
  ok(await api(teacher,"GET",audioPath),200,"Teacher replays own feedback");
  ok(await api(students[1],"GET",audioPath),403,"Other student in same class cannot read audio");
  ok(await api(students[2],"GET",audioPath),403,"Nonmember cannot read audio");
  ok(await api(null,"GET",audioPath),401,"Anonymous cannot read audio");
  const own=ok(await api(students[0],"GET",[...reportPath,"my-attempts"]),200,"Intended student receives feedback");
  if(own.teacher_feedback.length!==1||!own.teacher_feedback[0].has_audio||own.teacher_feedback[0].comment!=="Good job!\nKeep practicing.")throw Error("Wrong feedback metadata");
  if(reviewedAttempt&&(own.teacher_feedback[0].attempt_id!==reviewedAttempt||own.teacher_feedback[0].word_position!==1))throw Error("Word feedback target lost");
  if(reviewedAttempt){
   const same=ok(await api(teacher,"GET",[...reportPath,"review",studentIds[0]]),200,"Teaching focus derived from ordinary feedback");
   const f=same.teaching_focus_evidence;
   if(f.targets!==1||f.ground_truth!==false||f.words[0].word!=="morning"||f.words[0].focused_positions!==1)throw Error("Teaching focus mismatch");
   const otherFocus=ok(await api(teacher,"GET",[...reportPath,"review",studentIds[1]]),200,"Other student review focus");
   if(otherFocus.teaching_focus_evidence.targets!==0)throw Error("Teaching focus leaked");
   console.log("TEACHING_FOCUS_PASS",JSON.stringify(f));
  }

  const other=ok(await api(students[1],"GET",[...reportPath,"my-attempts"]),200,"Other student reads own history");
  if(other.teacher_feedback.length!==0)throw Error("Feedback leaked to classmate");
  adminCmd("UPDATE accent.assignment_teacher_feedback SET audio_expires_at=now()-interval '1 second' WHERE id='"+saved.feedback_id+"'");
  ok(await api(students[0],"GET",audioPath),404,"Expired audio denied");
  const expired=ok(await api(students[0],"GET",[...reportPath,"my-attempts"]),200,"Text survives audio expiry");
  if(expired.teacher_feedback.length!==1||expired.teacher_feedback[0].has_audio)throw Error("Expiry metadata mismatch");
  console.log("TEACHER_VOICE_FEEDBACK_DB_E2E_PASS migration_idempotent=true exact_bytes=true same_class_isolation=true expiry=true");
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
