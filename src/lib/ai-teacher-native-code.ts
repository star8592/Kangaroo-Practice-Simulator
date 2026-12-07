/** Central-only native teacher code exchange; not an HTTP handler or session issuer. */
import crypto from "node:crypto";
import {platformPool,activePlatformGrants} from "./platform-grants";
import {parentFromSessionToken,activeParentSessionVersion,platformTeacherAccountById} from "./parent-auth";
import {decision} from "./ai-teacher-authorization";
import {TEACHER_LOGIN_CONSENT_VERSION} from "./ai-teacher-login-policy";
const token=/^[A-Za-z0-9_-]{43}$/;
const verifierPattern=/^[A-Za-z0-9._~-]{43,128}$/;
const digest=(s:string)=>crypto.createHash("sha256").update(s).digest("hex");
const pkce=(s:string)=>crypto.createHash("sha256").update(s,"ascii").digest("base64url");
function configured(){
 const key=process.env.SOCTHINK_AI_TEACHER_SUBJECT_KEY;
 if(process.env.SOCTHINK_AI_TEACHER_ENABLED!=="1"||process.env.SOCTHINK_AI_TEACHER_NATIVE_ENABLED!=="1"||!key||key.length<32||key.length>256||key===process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY)throw new Error("native authorization unavailable");
 return key;
}
// Caller must enforce same-origin browser POST, verified login consent and rate limit.
export async function issueNativeTeacherCode(session:string,challenge:string,state:string){
 const key=configured();
 if(!token.test(challenge)||!token.test(state))return null;
 const u=parentFromSessionToken(session);
 if(!u?.active||!platformTeacherAccountById(u.id))return null;
 if(!decision(u.id,await activePlatformGrants(u.id),key))return null;
 const code=crypto.randomBytes(32).toString("base64url");
 const db=platformPool();
 await db.query("DELETE FROM platform.ai_teacher_native_codes WHERE code_digest IN (SELECT code_digest FROM platform.ai_teacher_native_codes WHERE expires_at<=now() LIMIT 128)");
 await db.query("INSERT INTO platform.ai_teacher_native_codes(code_digest,challenge,state,account_id,session_version,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '75 seconds')",[digest(code),challenge,state,u.id,u.sessionVersion]);
 return {code,state};
}
// Atomic DELETE RETURNING: at most one successful redemption across workers.
export async function redeemNativeTeacherCode(code:string,verifier:string,state:string){
 const key=configured();
 if(!token.test(code)||!verifierPattern.test(verifier)||!token.test(state))return null;
 const q=await platformPool().query<{account_id:string;session_version:number}>("DELETE FROM platform.ai_teacher_native_codes WHERE code_digest=$1 AND challenge=$2 AND state=$3 AND expires_at>now() RETURNING account_id,session_version",[digest(code),pkce(verifier),state]);
 const row=q.rows[0];
 if(!row||activeParentSessionVersion(row.account_id)!==row.session_version||!platformTeacherAccountById(row.account_id))return null;
 const principal=decision(row.account_id,await activePlatformGrants(row.account_id),key);
 if(!principal||activeParentSessionVersion(row.account_id)!==row.session_version)return null;
 // The session issuer must bind this version and revalidate on every use.
 return {principal,accountId:row.account_id,sessionVersion:row.session_version};
}

// Native sessions are opaque, product-specific, revocable and never a parent cookie.
const SESSION_TTL_SECONDS=30*24*60*60;
export async function exchangeNativeTeacherSession(code:string,verifier:string,state:string){
 const authorized=await redeemNativeTeacherCode(code,verifier,state);
 if(!authorized)return null;
 const session=crypto.randomBytes(32).toString("base64url");
 const db=platformPool();
 await db.query("DELETE FROM platform.ai_teacher_native_sessions WHERE token_digest IN (SELECT token_digest FROM platform.ai_teacher_native_sessions WHERE expires_at<=now() LIMIT 128)");
 await db.query("INSERT INTO platform.ai_teacher_native_sessions(token_digest,account_id,session_version,expires_at) VALUES($1,$2,$3,now()+make_interval(secs=>$4))",[digest(session),authorized.accountId,authorized.sessionVersion,SESSION_TTL_SECONDS]);
 return {session,expires_in:SESSION_TTL_SECONDS,principal:authorized.principal};
}
export async function verifyNativeTeacherSession(session:string){
 const key=configured();
 if(!token.test(session))return null;
 const q=await platformPool().query<{account_id:string;session_version:number}>("SELECT account_id,session_version FROM platform.ai_teacher_native_sessions WHERE token_digest=$1 AND expires_at>now()",[digest(session)]);
 const r=q.rows[0];
 if(!r||activeParentSessionVersion(r.account_id)!==r.session_version||!platformTeacherAccountById(r.account_id))return null;
 const principal=decision(r.account_id,await activePlatformGrants(r.account_id),key);
 if(activeParentSessionVersion(r.account_id)!==r.session_version)return null;
 return principal;
}
// Logout remains possible even if product rollout is disabled.
export async function revokeNativeTeacherSession(session:string){
 if(!token.test(session))return;
 await platformPool().query("DELETE FROM platform.ai_teacher_native_sessions WHERE token_digest=$1",[digest(session)]);
}

// Application-side state/verifier binding before invoking WeChat. This is not
// a claim that WeChat itself supports OAuth PKCE.
export async function issueWechatNativeAttempt(state:string,challenge:string,consentVersion:string){
 configured();
 if(!token.test(state)||!token.test(challenge)||consentVersion!==TEACHER_LOGIN_CONSENT_VERSION)return false;
 const c=await platformPool().connect();
 try{
  await c.query("BEGIN");
  // Serialize the bounded allocation across processes; prevent an unbounded
  // table when anonymous callers repeatedly start but never finish login.
  await c.query("SELECT pg_advisory_xact_lock(471662018)");
  await c.query("DELETE FROM platform.ai_teacher_wechat_attempts WHERE expires_at<=now()");
  const q=await c.query("INSERT INTO platform.ai_teacher_wechat_attempts(state_digest,challenge,expires_at,consent_version,consent_accepted_at) SELECT $1,$2,now()+interval '5 minutes',$3,now() WHERE (SELECT count(*) FROM platform.ai_teacher_wechat_attempts)<10000 ON CONFLICT DO NOTHING RETURNING state_digest",[digest(state),challenge,consentVersion]);
  await c.query("COMMIT");
  return q.rowCount===1;
 }catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}
}
export async function consumeWechatNativeAttempt(state:string,verifier:string){
 configured();
 if(!token.test(state)||!token.test(verifier))return null;
 const challenge=pkce(verifier);
 const q=await platformPool().query<{challenge:string;consent_version:string;accepted_at:string}>("DELETE FROM platform.ai_teacher_wechat_attempts WHERE state_digest=$1 AND challenge=$2 AND expires_at>now() AND consent_version=$3 AND consent_accepted_at IS NOT NULL RETURNING challenge,consent_version,consent_accepted_at::text AS accepted_at",[digest(state),challenge,TEACHER_LOGIN_CONSENT_VERSION]);
 return q.rows[0]??null;
}

export async function recordTeacherLoginConsent(accountId:string,attempt:{consent_version:string;accepted_at:string}){
 configured();
 if(!/^par_[a-f0-9]{18}$/.test(accountId)||attempt.consent_version!==TEACHER_LOGIN_CONSENT_VERSION)throw new Error("invalid verified consent");
 await platformPool().query("INSERT INTO platform.ai_teacher_login_consent(account_id,consent_version,accepted_at) VALUES($1,$2,$3::timestamptz) ON CONFLICT(account_id,consent_version) DO NOTHING",[accountId,attempt.consent_version,attempt.accepted_at]);
}
