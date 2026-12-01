/**
 * Backend-only capability verification for gradual product federation.
 * Returning a product-scoped pseudonym, never raw parent/WeChat IDs.
 * This endpoint is independent of public workspace discovery.
 */
import {NextRequest} from "next/server";
import {answer} from "@/lib/platform-api";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {backendKeyMatches,englishSsoSubject,isEnglishSsoProduct} from "@/lib/english-sso-ticket";
import {activePlatformGrants} from "@/lib/platform-grants";
import {backendAuthorized,decision} from "@/lib/ai-teacher-authorization";

export const dynamic="force-dynamic";
export const runtime="nodejs";
export async function POST(req:NextRequest){
 if(req.headers.has("origin")||
    !req.headers.get("content-type")?.startsWith("application/json"))
  return answer({code:"SERVER_ONLY"},403);
 const raw=await req.text();
 if(raw.length>256)return answer({code:"BAD_REQUEST"},400);
 let product:unknown;
 try{product=(JSON.parse(raw) as {product?:unknown}).product}
 catch{return answer({code:"BAD_REQUEST"},400)}
 // Transitional read-only identity bridge. No new Next handler or data writes.
 if(product==="ai-teacher"){
  if(process.env.SOCTHINK_AI_TEACHER_ENABLED!=="1")return answer({code:"AUTH_UNAVAILABLE"},503);
  const backend=process.env.SOCTHINK_AI_TEACHER_BACKEND_KEY;
  const key=process.env.SOCTHINK_AI_TEACHER_SUBJECT_KEY;
  const supplied=req.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1]||"";
  if(!backendAuthorized(backend,supplied))return answer({code:"UNAUTHORIZED_BACKEND"},401);
  if(!key||key===backend)return answer({code:"AUTH_UNAVAILABLE"},503);
  const user=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
  if(!user?.active||!(user.wechatId||user.wechatOpenId))return answer({code:"WECHAT_SESSION_EXPIRED"},401);
  try{
   const result=decision(user.id,await activePlatformGrants(user.id),key);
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
