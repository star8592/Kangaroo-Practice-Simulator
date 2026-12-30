import {NextRequest,NextResponse} from "next/server";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {proxyCommerceRust} from "@/lib/commerce-rust-proxy";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const reply=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers});

/** Session/authentication gateway only. Rust owns voucher lookup, locking and entitlement writes. */
export async function POST(req:NextRequest){
  if(process.env.SOCTHINK_ACTIVATION_REDEMPTION_ENABLED!=="1"&&
    process.env.SOCTHINK_ACTIVATION_TEST_ENABLED!=="1"&&process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED!=="1")
    return reply({error:"ACTIVATION_NOT_ENABLED"},503);
  const parent=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
  if(!parent?.active)return reply({error:"LOGIN_REQUIRED"},401);
  if(!(parent.wechatId||parent.wechatOpenId))return reply({error:"WECHAT_VERIFICATION_REQUIRED"},403);
  const origin=req.headers.get("origin");
  if(!origin||origin!==req.nextUrl.origin)return reply({error:"CROSS_SITE_REQUEST"},403);
  if(req.headers.get("sec-fetch-site")==="cross-site")return reply({error:"CROSS_SITE_REQUEST"},403);
  if(Number(req.headers.get("content-length")||0)>1024)return reply({error:"REQUEST_TOO_LARGE"},413);
  let body:unknown;
  try{body=await req.json()}catch{return reply({error:"INVALID_REQUEST"},400)}
  if(!body||typeof body!=="object"||!("code" in body)||typeof (body as {code?:unknown}).code!=="string"||
    !/^[a-f0-9]{32}$/i.test((body as {code:string}).code.trim()))
    return reply({error:"INVALID_CODE"},400);
  const result=await proxyCommerceRust("/internal/commerce/redeem",{
    code:(body as {code:string}).code.trim().toLowerCase(),parentId:parent.id
  });
  return reply(result.body,result.status);
}
