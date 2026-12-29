import {NextRequest,NextResponse} from "next/server";
import {platformAdminPrincipal} from "@/lib/platform-admin-principal";
import {sameOriginMutation} from "@/lib/site-owner-bootstrap";
import {proxyCommerceRust} from "@/lib/commerce-rust-proxy";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const reply=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers});

export async function POST(req:NextRequest){
  const principal=platformAdminPrincipal(req.cookies);
  if(!principal)return reply({error:"ADMIN_REQUIRED"},403);
  if(process.env.SOCTHINK_ACTIVATION_REVOCATION_ENABLED!=="1")return reply({error:"REVOCATION_NOT_ENABLED"},503);
  if(!req.headers.get("origin")||req.headers.get("origin")!==req.nextUrl.origin||
    !sameOriginMutation(req)||req.headers.get("sec-fetch-site")==="cross-site")return reply({error:"CROSS_SITE_REQUEST"},403);
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply({error:"JSON_REQUIRED"},415);
  if(Number(req.headers.get("content-length")||0)>4096)return reply({error:"REQUEST_TOO_LARGE"},413);
  let body:unknown;
  try{body=await req.json()}catch{return reply({error:"INVALID_REQUEST"},400)}
  if(!body||typeof body!=="object")return reply({error:"INVALID_REQUEST"},400);
  const b=body as Record<string,unknown>;
  const codeId=typeof b.codeId==="string"?b.codeId.trim():"";
  const externalOrderId=typeof b.externalOrderId==="string"?b.externalOrderId.trim():"";
  const refundEvidence=typeof b.refundEvidence==="string"?b.refundEvidence.trim():"";
  if(!/^ac_[a-f0-9]{32}$/.test(codeId)||!externalOrderId||externalOrderId.length>200||
    !refundEvidence||refundEvidence.length>500||
    b.refundVerified!==true)return reply({error:"REFUND_ATTESTATION_REQUIRED"},400);
  const result=await proxyCommerceRust("/internal/commerce/revoke-code",{
    codeId,externalOrderId,actorId:principal.actorId,reason:refundEvidence
  });
  return reply(result.body,result.status);
}
