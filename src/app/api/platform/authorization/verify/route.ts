/**
 * Backend-only capability verification for gradual product federation.
 * Returning a product-scoped pseudonym, never raw parent/WeChat IDs.
 * This endpoint is independent of public workspace discovery.
 */
import {NextRequest} from "next/server";
import {answer} from "@/lib/platform-api";
import {PARENT_SESSION_COOKIE,parentFromSessionToken,authenticateOrCreateWechatParent,createParentSessionToken,platformTeacherAccountById} from "@/lib/parent-auth";
import {wechatAndroidConfigured,wechatAndroidUserInfo} from "@/lib/wechat-parent-auth";
import {backendKeyMatches,englishSsoSubject,isEnglishSsoProduct} from "@/lib/english-sso-ticket";
import {activePlatformGrants,enrollAiTeacherPersonalWorkspace} from "@/lib/platform-grants";
import {verifyNativeTeacherSession,issueNativeTeacherCode,exchangeNativeTeacherSession,revokeNativeTeacherSession,issueWechatNativeAttempt,consumeWechatNativeAttempt,recordTeacherLoginConsent} from "@/lib/ai-teacher-native-code";
import {backendAuthorized,decision} from "@/lib/ai-teacher-authorization";

import {teacherEmailEnabled,normalizeTeacherEmail,beginTeacherEmail,consumeTeacherEmail,resolveVerifiedTeacherEmail} from "@/lib/ai-teacher-email-login";
import {TEACHER_LOGIN_CONSENT_VERSION} from "@/lib/ai-teacher-login-policy";

export const dynamic="force-dynamic";
export const runtime="nodejs";
// Both web and native use the same existing central identity and enrollment path.
async function teacherAccess(accountId:string,key:string,allowEnrollment:boolean){
 let result=decision(accountId,await activePlatformGrants(accountId),key);
 if(!result&&allowEnrollment&&process.env.SOCTHINK_AI_TEACHER_SELF_REGISTER==="1"){
  await enrollAiTeacherPersonalWorkspace(accountId);
  result=decision(accountId,await activePlatformGrants(accountId),key);
 }
 return result;
}
// Read the stream with a byte limit, not an unbounded req.text() allocation.
async function boundedBody(req:NextRequest,limit:number):Promise<string|null>{
 const size=req.headers.get("content-length");
 if(size!==null&&(!/^\d+$/.test(size)||Number(size)>limit))return null;
 const reader=req.body?.getReader();
 if(!reader)return null;
 try{
  const chunks:Uint8Array[]=[];let total=0;
  while(true){
   const {done,value}=await reader.read();if(done)break;
   total+=value.byteLength;
   if(total>limit){await reader.cancel();return null}
   chunks.push(value);
  }
  return new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks,total));
 }catch{return null}finally{reader.releaseLock()}
}
export async function POST(req:NextRequest){
 if(req.headers.has("origin")||
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
  return answer({code:"SERVER_ONLY"},403);
 const raw=await boundedBody(req,1024);
 if(raw===null)return answer({code:"BAD_REQUEST"},400);
 let product:unknown;let action:unknown;let nativeSession:unknown;let challenge:unknown;let state:unknown;let code:unknown;let verifier:unknown;let consentVersion:unknown;let consentAccepted:unknown;let email:unknown;
 try{const body=JSON.parse(raw) as {product?:unknown;action?:unknown;native_session?:unknown;challenge?:unknown;state?:unknown;code?:unknown;verifier?:unknown;consent_version?:unknown;consent_accepted?:unknown;email?:unknown};product=body.product;action=body.action;nativeSession=body.native_session;challenge=body.challenge;state=body.state;code=body.code;verifier=body.verifier;consentVersion=body.consent_version;consentAccepted=body.consent_accepted;email=body.email}
 catch{return answer({code:"BAD_REQUEST"},400)}
 // Default verification remains read-only. Explicit opt-in enrollment is separate from verification.
 if(product==="ai-teacher"){
  if(process.env.SOCTHINK_AI_TEACHER_ENABLED!=="1")return answer({code:"AUTH_UNAVAILABLE"},503);
  const backend=process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY;
  const key=process.env.SOCTHINK_AI_TEACHER_SUBJECT_KEY;
  const supplied=req.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1]||"";
  if(!backendAuthorized(backend,supplied))return answer({code:"UNAUTHORIZED_BACKEND"},401);
  if(!key||key===backend)return answer({code:"AUTH_UNAVAILABLE"},503);
  if(action==="native-email-issue"||action==="native-email-exchange"){
   if(!teacherEmailEnabled())return answer({code:"EMAIL_AUTH_UNAVAILABLE"},503);
   const normalized=normalizeTeacherEmail(email);
   if(req.headers.has("cookie")||!normalized||typeof state!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(state))return answer({code:"BAD_REQUEST"},400);
   try{
    if(action==="native-email-issue"){
     if(typeof challenge!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(challenge)||consentVersion!==TEACHER_LOGIN_CONSENT_VERSION||consentAccepted!==true)return answer({code:"TEACHER_CONSENT_REQUIRED"},400);
     return await beginTeacherEmail(normalized,state,challenge,consentVersion)?answer({ok:true,expires_in:600,resend_after:60}):answer({code:"EMAIL_RATE_LIMIT"},429);
    }
    if(typeof code!=="string"||!/^\d{6}$/.test(code)||typeof verifier!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(verifier))return answer({code:"BAD_REQUEST"},400);
    const attempt=await consumeTeacherEmail(normalized,state,verifier,code);
    if(!attempt)return answer({code:"EMAIL_CODE_INVALID"},401);
    const user=await resolveVerifiedTeacherEmail(normalized,process.env.SOCTHINK_AI_TEACHER_SELF_REGISTER==="1");
    await recordTeacherLoginConsent(user.id,attempt);
    if(!await teacherAccess(user.id,key,true))return answer({code:"PRODUCT_GRANT_REQUIRED"},403);
    const ticket=await issueNativeTeacherCode(createParentSessionToken(user.id),attempt.challenge,state);
    const result=ticket?await exchangeNativeTeacherSession(ticket.code,verifier,state):null;
    return result?answer(result):answer({code:"NATIVE_CODE_INVALID"},401);
   }catch(error){
    const reason=error instanceof Error?error.message:"";
    if(reason==="EMAIL_REGISTRATION_DISABLED")return answer({code:"PRODUCT_GRANT_REQUIRED"},403);
    if(reason==="EMAIL_ACCOUNT_CONFLICT")return answer({code:"EMAIL_ACCOUNT_CONFLICT"},409);
    return answer({code:"EMAIL_AUTH_UNAVAILABLE"},503);
   }
  }
  if(action==="native-wechat-issue"){
   if(process.env.SOCTHINK_AI_TEACHER_NATIVE_ENABLED!=="1"||!wechatAndroidConfigured())return answer({code:"WECHAT_ANDROID_NOT_CONFIGURED"},503);
   if(req.headers.has("cookie")||typeof state!=="string"||typeof challenge!=="string"||
      !/^[A-Za-z0-9_-]{43}$/.test(state)||!/^[A-Za-z0-9_-]{43}$/.test(challenge))return answer({code:"BAD_REQUEST"},400);
   if(consentVersion!==TEACHER_LOGIN_CONSENT_VERSION||consentAccepted!==true)return answer({code:"TEACHER_CONSENT_REQUIRED"},400);
   try{return await issueWechatNativeAttempt(state,challenge,consentVersion)?answer({ok:true}):answer({code:"NATIVE_ATTEMPT_UNAVAILABLE"},409)}
   catch{return answer({code:"PLATFORM_AUTH_UNAVAILABLE"},503)}
  }
  if(action==="native-wechat-exchange"){
   if(process.env.SOCTHINK_AI_TEACHER_NATIVE_ENABLED!=="1")return answer({code:"AUTH_UNAVAILABLE"},503);
   if(req.headers.has("cookie")||typeof code!=="string"||
      typeof verifier!=="string"||typeof state!=="string"||challenge!==undefined||
      !/^[A-Za-z0-9_-]{16,256}$/.test(code)||
      !/^[A-Za-z0-9_-]{43}$/.test(verifier)||
      !/^[A-Za-z0-9_-]{43}$/.test(state))return answer({code:"BAD_REQUEST"},400);
   if(!wechatAndroidConfigured())return answer({code:"WECHAT_ANDROID_NOT_CONFIGURED"},503);
   try{
    const registeredAttempt=await consumeWechatNativeAttempt(state,verifier);
    if(!registeredAttempt)return answer({code:"NATIVE_ATTEMPT_INVALID"},401);
    const identity=await wechatAndroidUserInfo(code);
    const user=authenticateOrCreateWechatParent(identity,{allowCreate:process.env.SOCTHINK_AI_TEACHER_SELF_REGISTER==="1"});
    if(!user.active||!(user.wechatId||user.wechatOpenId))return answer({code:"WECHAT_SESSION_EXPIRED"},401);
    await recordTeacherLoginConsent(user.id,registeredAttempt);
    if(!await teacherAccess(user.id,key,true))return answer({code:"PRODUCT_GRANT_REQUIRED"},403);
    const parentSession=createParentSessionToken(user.id);
    const ticket=await issueNativeTeacherCode(parentSession,registeredAttempt.challenge,state);
    if(!ticket)return answer({code:"NATIVE_ISSUE_DENIED"},403);
    const result=await exchangeNativeTeacherSession(ticket.code,verifier,state);
    return result?answer(result):answer({code:"NATIVE_CODE_INVALID"},401);
   }catch(error){
    const reason=error instanceof Error?error.message:"";
    if(reason==="WECHAT_ACCOUNT_REGISTRATION_DISABLED")return answer({code:"PRODUCT_GRANT_REQUIRED"},403);
    if(reason==="WECHAT_CODE_INVALID")return answer({code:"WECHAT_CODE_INVALID"},401);
    if(reason==="WECHAT_UNIONID_REQUIRED")return answer({code:"WECHAT_UNIONID_REQUIRED"},409);
    if(reason==="WECHAT_CROSS_APP_ACCOUNT_CONFLICT"||reason==="WECHAT_UNIONID_MISMATCH"||reason==="WECHAT_OPENID_MISMATCH")
     return answer({code:"WECHAT_ACCOUNT_CONFLICT"},409);
    return answer({code:"PLATFORM_AUTH_UNAVAILABLE"},503);
   }
  }
  if(action==="native-exchange"){
   if(req.headers.has("cookie")||typeof code!=="string"||typeof verifier!=="string"||typeof state!=="string")return answer({code:"BAD_REQUEST"},400);
   try{
    const result=await exchangeNativeTeacherSession(code,verifier,state);
    return result?answer(result):answer({code:"NATIVE_CODE_INVALID"},401);
   }catch{return answer({code:"PLATFORM_AUTH_UNAVAILABLE"},503)}
  }
  if(action==="native-logout"){
   if(req.headers.has("cookie")||typeof nativeSession!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(nativeSession))return answer({code:"BAD_NATIVE_SESSION"},401);
   try{await revokeNativeTeacherSession(nativeSession);return answer({ok:true})}
   catch{return answer({code:"PLATFORM_AUTH_UNAVAILABLE"},503)}
  }
  if(action==="native-verify"){
   if(req.headers.has("cookie")||typeof nativeSession!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(nativeSession))return answer({code:"BAD_NATIVE_SESSION"},401);
   try{
    const result=await verifyNativeTeacherSession(nativeSession);
    return result?answer(result):answer({code:"NATIVE_SESSION_EXPIRED"},401);
   }catch{return answer({code:"PLATFORM_AUTH_UNAVAILABLE"},503)}
  }
  if(nativeSession!==undefined)return answer({code:"BAD_REQUEST"},400);
  const user=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
  if(!user?.active||!platformTeacherAccountById(user.id))return answer({code:"ACCOUNT_SESSION_EXPIRED"},401);
  if(action==="native-issue"){
   if(process.env.SOCTHINK_AI_TEACHER_NATIVE_ENABLED!=="1")return answer({code:"AUTH_UNAVAILABLE"},503);
   if(typeof challenge!=="string"||typeof state!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(challenge)||!/^[A-Za-z0-9_-]{43}$/.test(state))return answer({code:"BAD_REQUEST"},400);
   try{
    if(!await teacherAccess(user.id,key,true))return answer({code:"PRODUCT_GRANT_REQUIRED"},403);
    const result=await issueNativeTeacherCode(req.cookies.get(PARENT_SESSION_COOKIE)!.value,challenge,state);
    return result?answer(result):answer({code:"NATIVE_ISSUE_DENIED"},403);
   }catch{return answer({code:"PLATFORM_AUTH_UNAVAILABLE"},503)}
  }
  if(action!==undefined&&action!=="register")return answer({code:"BAD_REQUEST"},400);
  try{
   const result=await teacherAccess(user.id,key,action==="register");
   return result?answer(result):answer({code:"PRODUCT_GRANT_REQUIRED"},403);
  }catch{return answer({code:"PLATFORM_AUTH_UNAVAILABLE"},503)}
 }
 if(!isEnglishSsoProduct(product))return answer({code:"INVALID_PRODUCT"},400);
 const secret=req.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1]||"";
 if(!backendKeyMatches(product,secret))return answer({code:"UNAUTHORIZED_BACKEND"},401);
 const u=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
 if(!u?.active||!(u.wechatId||u.wechatOpenId))
  return answer({code:"WECHAT_SESSION_EXPIRED"},401);
 try{
  const grants=await activePlatformGrants(u.id);
  const capability="english."+product;
  const authorized=grants.some(g=>g.capability===capability&&
    g.scopeKind==="product"&&(g.role==="teacher"||g.role==="module-admin"));
  return answer({product,subject:englishSsoSubject(product,u.id),authorized});
 }catch{return answer({code:"PLATFORM_AUTH_UNAVAILABLE"},503)}
}
