import {NextRequest,NextResponse} from "next/server";
import {platformAdminPrincipal} from "@/lib/platform-admin-principal";
import {sameOriginMutation} from "@/lib/site-owner-bootstrap";
import {proxyCommerceRust} from "@/lib/commerce-rust-proxy";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const reply=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers});
export async function POST(req:NextRequest){
  if(process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED!=="1"||process.env.SOCTHINK_ACTIVATION_REVOCATION_ENABLED!=="1")return reply({error:"GIFT_REVOCATION_NOT_ENABLED"},503);
  const principal=platformAdminPrincipal(req.cookies);
  if(!principal)return reply({error:"ADMIN_REQUIRED"},403);
  if(!req.headers.get("origin")||req.headers.get("origin")!==req.nextUrl.origin||!sameOriginMutation(req)||req.headers.get("sec-fetch-site")==="cross-site")return reply({error:"CROSS_SITE_REQUEST"},403);
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply({error:"JSON_REQUIRED"},415);
  let body:unknown;try{body=await req.json()}catch{return reply({error:"INVALID_REQUEST"},400)}
  if(!body||typeof body!=="object")return reply({error:"INVALID_REQUEST"},400);
  const input=body as Record<string,unknown>;
  const codeId=typeof input.codeId==="string"?input.codeId.trim():"";
  const reason=typeof input.reason==="string"?input.reason.trim():"";
  if(!/^gac_[a-f0-9]{32}$/.test(codeId)||!reason||reason.length>500)return reply({error:"INVALID_REQUEST"},400);
  const result=await proxyCommerceRust("/internal/commerce/revoke-gift-code",{codeId,actorId:principal.actorId,reason});
  return reply(result.body,result.status);
}
