import crypto from "node:crypto";
import {platformPool} from "./platform-grants";
import {validEmail,authenticateVerifiedTeacherEmail} from "./parent-auth";
import {authEmailStatus,sendAuthCode} from "./auth-email";
import {TEACHER_LOGIN_CONSENT_VERSION} from "./ai-teacher-login-policy";
const token=/^[A-Za-z0-9_-]{43}$/;
const digest=(s:string)=>crypto.createHash("sha256").update(s).digest("hex");
const pkce=(s:string)=>crypto.createHash("sha256").update(s,"ascii").digest("base64url");
export function teacherEmailEnabled(){
 const key=process.env.SOCTHINK_AI_TEACHER_EMAIL_CODE_KEY;
 const status=authEmailStatus();
 return process.env.SOCTHINK_AI_TEACHER_ENABLED==="1"&&process.env.SOCTHINK_AI_TEACHER_NATIVE_ENABLED==="1"&&process.env.SOCTHINK_AI_TEACHER_EMAIL_ENABLED==="1"&&!!key&&key.length>=32&&key!==process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY&&key!==process.env.SOCTHINK_AI_TEACHER_SUBJECT_KEY&&status.enabled&&(process.env.NODE_ENV!=="production"||status.productionReady);
}
function mac(value:string){
 if(!teacherEmailEnabled())throw new Error("EMAIL_AUTH_UNAVAILABLE");
 return crypto.createHmac("sha256",process.env.SOCTHINK_AI_TEACHER_EMAIL_CODE_KEY!).update(value).digest("hex");
}
export function normalizeTeacherEmail(value:unknown):string|null{
 if(typeof value!=="string")return null;
 const email=value.trim().toLowerCase();
 const parts=email.split("@");
 if(parts.length!==2)return null;
 const [local,domain]=parts;
 if(!validEmail(email)||local.length>64||!local||local.startsWith(".")||local.endsWith(".")||local.includes("..")||! /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)||!domain.includes(".")||!domain.split(".").every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x)))return null;
 return email;
}
export async function beginTeacherEmail(email:string,state:string,challenge:string,version:string){
 if(!teacherEmailEnabled()||!token.test(state)||!token.test(challenge)||version!==TEACHER_LOGIN_CONSENT_VERSION||normalizeTeacherEmail(email)!==email)throw new Error("EMAIL_AUTH_UNAVAILABLE");
 const e=mac("email:"+email),s=digest(state),code=String(crypto.randomInt(1000000)).padStart(6,"0");
 const hash=mac("code:"+e+":"+s+":"+code);
 const c=await platformPool().connect();
 try{
  await c.query("BEGIN");
  await c.query("SELECT pg_advisory_xact_lock(471662020)");
  await c.query("DELETE FROM platform.ai_teacher_email_challenges WHERE expires_at<=now()");
  await c.query("DELETE FROM platform.ai_teacher_email_send_limits WHERE window_started_at<=now()-interval '1 hour'");
  const globalBudget=await c.query<{n:number}>("SELECT coalesce(sum(sends),0)::int AS n FROM platform.ai_teacher_email_send_limits");
  if(globalBudget.rows[0].n>=300){await c.query("ROLLBACK");return false}
  const budget=await c.query("INSERT INTO platform.ai_teacher_email_send_limits(email_digest,window_started_at,last_sent_at,sends) SELECT $1,now(),now(),1 WHERE (SELECT count(*) FROM platform.ai_teacher_email_send_limits)<10000 ON CONFLICT(email_digest) DO UPDATE SET last_sent_at=now(),sends=platform.ai_teacher_email_send_limits.sends+1 WHERE platform.ai_teacher_email_send_limits.last_sent_at<=now()-interval '60 seconds' AND platform.ai_teacher_email_send_limits.sends<5 RETURNING email_digest",[e]);
  if(!budget.rowCount){await c.query("ROLLBACK");return false}
  await c.query("INSERT INTO platform.ai_teacher_email_challenges(email_digest,state_digest,challenge,code_mac,consent_version,issued_at,expires_at) VALUES($1,$2,$3,$4,$5,now(),now()+interval '10 minutes') ON CONFLICT(email_digest) DO UPDATE SET state_digest=EXCLUDED.state_digest,challenge=EXCLUDED.challenge,code_mac=EXCLUDED.code_mac,consent_version=EXCLUDED.consent_version,issued_at=EXCLUDED.issued_at,expires_at=EXCLUDED.expires_at,attempts=0,consumed=false",[e,s,challenge,hash,version]);
  await c.query("COMMIT");
 }catch(err){await c.query("ROLLBACK");throw err}finally{c.release()}
 try{await sendAuthCode({to:email,code,kind:"teacher-login"})}
 catch{await platformPool().query("DELETE FROM platform.ai_teacher_email_challenges WHERE email_digest=$1 AND state_digest=$2",[e,s]);throw new Error("EMAIL_DELIVERY_UNAVAILABLE")}
 return true;
}
export async function consumeTeacherEmail(email:string,state:string,verifier:string,code:string){
 if(!teacherEmailEnabled()||normalizeTeacherEmail(email)!==email||!token.test(state)||!token.test(verifier)||!/^\d{6}$/.test(code))return null;
 const e=mac("email:"+email),s=digest(state),challenge=pkce(verifier),hash=mac("code:"+e+":"+s+":"+code);
 const c=await platformPool().connect();
 try{
  await c.query("BEGIN");
  const q=await c.query<{code_mac:string;accepted_at:string;consent_version:string}>("SELECT code_mac,issued_at::text AS accepted_at,consent_version FROM platform.ai_teacher_email_challenges WHERE email_digest=$1 AND state_digest=$2 AND challenge=$3 AND expires_at>now() AND attempts<5 AND NOT consumed AND consent_version=$4 FOR UPDATE",[e,s,challenge,TEACHER_LOGIN_CONSENT_VERSION]);
  const row=q.rows[0];
  if(!row){await c.query("ROLLBACK");return null}
  const ok=crypto.timingSafeEqual(Buffer.from(row.code_mac,"hex"),Buffer.from(hash,"hex"));
  await c.query("UPDATE platform.ai_teacher_email_challenges SET attempts=attempts+1,consumed=$3 WHERE email_digest=$1 AND state_digest=$2",[e,s,ok]);
  await c.query("COMMIT");
  return ok?{consent_version:row.consent_version,accepted_at:row.accepted_at,challenge}:null;
 }catch(err){await c.query("ROLLBACK");throw err}finally{c.release()}
}
export async function resolveVerifiedTeacherEmail(email:string,allowCreate:boolean){
 // Serialize native email identity creation across service instances. The
 // shared legacy account JSON still needs a platform-wide transactional migration.
 const c=await platformPool().connect();
 try{
  await c.query("BEGIN");
  await c.query("SELECT pg_advisory_xact_lock(471662021)");
  const user=authenticateVerifiedTeacherEmail(email,allowCreate);
  await c.query("COMMIT");return user;
 }catch(err){await c.query("ROLLBACK");throw err}finally{c.release()}
}
