import {createHmac,randomBytes} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {billingConfigured,billingPool} from "@/lib/billing-ledger";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const reply=(code:string,status:number)=>NextResponse.json({code},{status,headers});
const newId=(prefix:string)=>prefix+"_"+randomBytes(12).toString("hex");

function lookupDigests(code:string):Buffer[]{
  const normalized=code.trim().toLowerCase();
  if(!/^[a-f0-9]{32}$/.test(normalized))throw new Error("INVALID_CODE");
  const digests:Buffer[]=[];
  for(let version=1;version<=4;version++){
    const raw=process.env[`SOCTHINK_ACTIVATION_LOOKUP_KEY_V${version}`]?.trim()||"";
    if(!raw)continue;
    if(!/^[a-f0-9]{64}$/i.test(raw))throw new Error("ACTIVATION_KEY_MISCONFIGURED");
    digests.push(createHmac("sha256",Buffer.from(raw,"hex")).update(normalized,"utf8").digest());
  }
  if(!digests.length)throw new Error("ACTIVATION_KEY_UNAVAILABLE");
  return digests;
}

/** Redeems a one-time bearer voucher for the account in the signed parent session.
 * The code itself is the sales-channel delivery credential; this route does not
 * claim to query Xiaohongshu order/payment/refund APIs.
 */
export async function POST(req:NextRequest){
  if(process.env.SOCTHINK_ACTIVATION_REDEMPTION_ENABLED!=="1")
    return reply("ACTIVATION_NOT_ENABLED",503);
  const parent=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
  if(!parent?.active)return reply("LOGIN_REQUIRED",401);
  if(!billingConfigured())return reply("BILLING_UNAVAILABLE",503);
  let body:unknown;
  try{body=await req.json()}catch{return reply("INVALID_REQUEST",400)}
  if(!body||typeof body!=="object"||!("code" in body)||typeof (body as {code?:unknown}).code!=="string")
    return reply("INVALID_CODE",400);
  let digests:Buffer[];
  try{digests=lookupDigests((body as {code:string}).code)}
  catch(e){return reply(e instanceof Error&&e.message==="INVALID_CODE"?"INVALID_CODE":"ACTIVATION_UNAVAILABLE",e instanceof Error&&e.message==="INVALID_CODE"?400:503)}
  const origin=req.headers.get("origin");
  if(origin&&origin!==req.nextUrl.origin)return reply("CROSS_SITE_REQUEST",403);
  if(req.headers.get("sec-fetch-site")==="cross-site")return reply("CROSS_SITE_REQUEST",403);
  if(Number(req.headers.get("content-length")||0)>1024)return reply("REQUEST_TOO_LARGE",413);
  let release:(()=>void)|undefined;
  let rollback:(()=>Promise<unknown>)|undefined;
  try{
    const client=await billingPool().connect();
    release=()=>client.release();
    rollback=()=>client.query("ROLLBACK");
    await client.query("BEGIN");
    const found=await client.query<{
      id:string;product_id:string;state:"issued"|"redeemed"|"revoked";
      source_order_id:string|null;redeemed_by_parent_id:string|null;
    }>(
      "SELECT id,product_id,state,source_order_id,redeemed_by_parent_id FROM commerce_activation_codes WHERE lookup_digest=ANY($1::bytea[]) FOR UPDATE",
      [digests]);
    const voucher=found.rows[0];
    if(!voucher){await client.query("ROLLBACK");return reply("INVALID_CODE",404)}
    if(voucher.state==="redeemed"){
      await client.query("ROLLBACK");
      return voucher.redeemed_by_parent_id===parent.id&&voucher.source_order_id
        ?NextResponse.json({ok:true,orderId:voucher.source_order_id,alreadyRedeemed:true},{status:200,headers})
        :reply("CODE_ALREADY_USED",409);
    }
    if(voucher.state!=="issued"){await client.query("ROLLBACK");return reply("CODE_REVOKED",410)}
    const product=await client.query<{
      amount_minor:string;currency:string;content_kind:"exam"|"resource";content_id:string;
      title_zh:string;enabled:boolean;rights_approved:boolean;delivery_verified:boolean;access_restricted:boolean;
    }>(
      "SELECT amount_minor,currency,content_kind,content_id,title_zh,enabled,rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 FOR SHARE",
      [voucher.product_id]);
    const item=product.rows[0];
    if(!item||!item.enabled||!item.rights_approved||!item.delivery_verified||!item.access_restricted||
      !item.content_kind||!item.content_id||!item.title_zh?.trim()){
      await client.query("ROLLBACK");return reply("PRODUCT_UNAVAILABLE",409);
    }
    const orderId=newId("ord");
    await client.query(
      "INSERT INTO billing_orders(id,payer_parent_id,product_id,price_minor,currency,provider,state,paid_at,product_kind,content_kind,content_id,title_snapshot) VALUES($1,$2,$3,$4,$5,'activation_code','paid',now(),'item',$6,$7,$8)",
      [orderId,parent.id,voucher.product_id,item.amount_minor,item.currency,item.content_kind,item.content_id,item.title_zh]);
    await client.query(
      "INSERT INTO billing_item_entitlements(id,payer_parent_id,source_order_id,content_kind,content_id,granted_at) VALUES($1,$2,$3,$4,$5,now())",
      [newId("ent"),parent.id,orderId,item.content_kind,item.content_id]);
    const updated=await client.query(
      "UPDATE commerce_activation_codes SET state='redeemed',source_order_id=$2,redeemed_by_parent_id=$3,redeemed_at=now() WHERE id=$1 AND state='issued'",
      [voucher.id,orderId,parent.id]);
    if(updated.rowCount!==1)throw new Error("VOUCHER_CONCURRENT_UPDATE");
    await client.query("COMMIT");
    return NextResponse.json({ok:true,orderId},{status:200,headers});
  }catch{
    try{await rollback?.()}catch{}
    return reply("ACTIVATION_UNAVAILABLE",503);
  }finally{release?.()}
}
