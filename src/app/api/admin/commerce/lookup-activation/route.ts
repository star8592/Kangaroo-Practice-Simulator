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
  if(!req.headers.get("origin")||req.headers.get("origin")!==req.nextUrl.origin||
    !sameOriginMutation(req)||req.headers.get("sec-fetch-site")==="cross-site")return reply({error:"CROSS_SITE_REQUEST"},403);
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply({error:"JSON_REQUIRED"},415);
  if(Number(req.headers.get("content-length")||0)>2048)return reply({error:"REQUEST_TOO_LARGE"},413);
  let body:unknown;
  try{
    const raw=await req.text();
    if(Buffer.byteLength(raw,"utf8")>2048)return reply({error:"REQUEST_TOO_LARGE"},413);
    body=JSON.parse(raw);
  }catch{return reply({error:"INVALID_REQUEST"},400)}
  if(!body||typeof body!=="object")return reply({error:"INVALID_REQUEST"},400);
  const lookup=typeof (body as Record<string,unknown>).lookup==="string"
    ?((body as Record<string,unknown>).lookup as string).trim():"";
  if(!lookup||lookup.length>200)return reply({error:"LOOKUP_REQUIRED"},400);
  const result=await proxyCommerceRust("/internal/commerce/lookup-activation",{lookup,actorId:principal.actorId});
  return reply(result.body,result.status);
}
