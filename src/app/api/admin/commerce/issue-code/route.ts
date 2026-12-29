import {NextRequest,NextResponse} from "next/server";
import {platformAdminPrincipal} from "@/lib/platform-admin-principal";
import {sameOriginMutation} from "@/lib/site-owner-bootstrap";
import {proxyCommerceRust} from "@/lib/commerce-rust-proxy";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const reply=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers});
const CHANNELS=new Set(["xiaohongshu_personal","manual_transfer","other_approved"]);

export async function POST(req:NextRequest){
  const principal=platformAdminPrincipal(req.cookies);
  if(!principal)return reply({error:"ADMIN_REQUIRED"},403);
  if(process.env.SOCTHINK_ACTIVATION_ISSUANCE_ENABLED!=="1")return reply({error:"ISSUANCE_NOT_ENABLED"},503);
  if(!req.headers.get("origin")||req.headers.get("origin")!==req.nextUrl.origin||
    !sameOriginMutation(req)||req.headers.get("sec-fetch-site")==="cross-site")return reply({error:"CROSS_SITE_REQUEST"},403);
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply({error:"JSON_REQUIRED"},415);
  if(Number(req.headers.get("content-length")||0)>4096)return reply({error:"REQUEST_TOO_LARGE"},413);
  let body:unknown;
  try{body=await req.json()}catch{return reply({error:"INVALID_REQUEST"},400)}
  if(!body||typeof body!=="object")return reply({error:"INVALID_REQUEST"},400);
  const b=body as Record<string,unknown>;
  const productId=typeof b.productId==="string"?b.productId.trim():"";
  const channel=typeof b.channel==="string"?b.channel.trim():"";
  const externalOrderId=typeof b.externalOrderId==="string"?b.externalOrderId.trim():"";
  const paymentEvidence=typeof b.paymentEvidence==="string"?b.paymentEvidence.trim():"";
  if(!/^[A-Za-z0-9_.-]{4,80}$/.test(productId)||!CHANNELS.has(channel)||
    !externalOrderId||externalOrderId.length>200||!paymentEvidence||paymentEvidence.length>500||
    b.paymentVerified!==true)return reply({error:"PAYMENT_ATTESTATION_REQUIRED"},400);
  const result=await proxyCommerceRust("/internal/commerce/issue-code",{
    productId,channel,externalOrderId,paymentEvidence,createdBy:principal.actorId
  });
  return reply(result.body,result.status);
}
