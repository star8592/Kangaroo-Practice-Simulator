import {NextRequest,NextResponse} from "next/server";
import {platformAdminPrincipal} from "@/lib/platform-admin-principal";
import {sameOriginMutation} from "@/lib/site-owner-bootstrap";
import {WUHAN_EXAM_PRODUCT_ID,wuhanInventoryCycleOpen} from "@/lib/wuhan-exam-commerce";
import {proxyCommerceRust} from "@/lib/commerce-rust-proxy";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const reply=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers});

/** Admin-only, zero-revenue gift issuance. No payment attestation or billing order. */
export async function POST(req:NextRequest){
  if(process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED!=="1")return reply({error:"GIFT_ISSUANCE_NOT_ENABLED"},503);
  const principal=platformAdminPrincipal(req.cookies);
  if(!principal)return reply({error:"ADMIN_REQUIRED"},403);
  if(!req.headers.get("origin")||req.headers.get("origin")!==req.nextUrl.origin||
    !sameOriginMutation(req)||req.headers.get("sec-fetch-site")==="cross-site")return reply({error:"CROSS_SITE_REQUEST"},403);
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply({error:"JSON_REQUIRED"},415);
  if(Number(req.headers.get("content-length")||0)>2048)return reply({error:"REQUEST_TOO_LARGE"},413);
  let body:unknown;
  try{body=await req.json()}catch{return reply({error:"INVALID_REQUEST"},400)}
  if(!body||typeof body!=="object")return reply({error:"INVALID_REQUEST"},400);
  const productId=typeof (body as Record<string,unknown>).productId==="string"
    ?((body as Record<string,unknown>).productId as string).trim():"";
  if(!/^[A-Za-z0-9_.-]{4,80}$/.test(productId))return reply({error:"INVALID_PRODUCT"},400);
  if(productId===WUHAN_EXAM_PRODUCT_ID&&!wuhanInventoryCycleOpen())return reply({error:"PRODUCT_UNAVAILABLE"},409);
  const result=await proxyCommerceRust("/internal/commerce/issue-gift-code",{
    productId,actorId:principal.actorId
  });
  return reply(result.body,result.status);
}
