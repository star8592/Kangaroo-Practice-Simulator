import {NextRequest,NextResponse} from "next/server";
import {platformAdminPrincipal} from "@/lib/platform-admin-principal";
import {sameOriginMutation} from "@/lib/site-owner-bootstrap";
import {billingConfigured,billingPool} from "@/lib/billing-ledger";
import {recoverActivationCode,sealActivationCode} from "@/lib/activation-vault";
import {randomBytes} from "node:crypto";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const reply=(error:string,status:number)=>NextResponse.json({error},{status,headers});
const newId=(prefix:string)=>prefix+"_"+randomBytes(16).toString("hex");
const CHANNELS=new Set(["xiaohongshu_personal","manual_transfer","other_approved"]);

export async function POST(req:NextRequest){
  if(process.env.SOCTHINK_ACTIVATION_ISSUANCE_ENABLED!=="1")return reply("ISSUANCE_NOT_ENABLED",503);
  const principal=platformAdminPrincipal(req.cookies);
  if(!principal)return reply("ADMIN_REQUIRED",403);
  if(!sameOriginMutation(req)||req.headers.get("sec-fetch-site")==="cross-site")return reply("CROSS_SITE_REQUEST",403);
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply("JSON_REQUIRED",415);
  if(!billingConfigured())return reply("BILLING_UNAVAILABLE",503);
  let body:unknown;
  try{body=await req.json()}catch{return reply("INVALID_REQUEST",400)}
  if(!body||typeof body!=="object")return reply("INVALID_REQUEST",400);
  const b=body as Record<string,unknown>;
  const productId=typeof b.productId==="string"?b.productId.trim():"";
  const channel=typeof b.channel==="string"?b.channel.trim():"";
  const externalOrderId=typeof b.externalOrderId==="string"?b.externalOrderId.trim():"";
  const paymentEvidence=typeof b.paymentEvidence==="string"?b.paymentEvidence.trim():"";
  if(!/^[A-Za-z0-9_.-]{4,80}$/.test(productId)||!CHANNELS.has(channel)||
    !externalOrderId||externalOrderId.length>200||!paymentEvidence||paymentEvidence.length>500||
    b.paymentVerified!==true)return reply("PAYMENT_ATTESTATION_REQUIRED",400);
  const version=Number(process.env.SOCTHINK_ACTIVATION_CURRENT_KEY_VERSION||"1");
  if(!Number.isInteger(version)||version<1||version>4)return reply("ACTIVATION_KEY_UNAVAILABLE",503);
  let release:(()=>void)|undefined;
  let rollback:(()=>Promise<unknown>)|undefined;
  try{
    // Validate key material before acquiring a database connection.
    const test=sealActivationCode("key-preflight",version);
    if(test.sealed.length!==60||test.lookup.length!==32)return reply("ACTIVATION_KEY_UNAVAILABLE",503);
    const client=await billingPool().connect();
    release=()=>client.release();
    rollback=()=>client.query("ROLLBACK");
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      [`commerce-external-order:${channel}:${externalOrderId}`]);
    const existing=await client.query<{
      id:string;product_id:string;state:"issued"|"redeemed"|"revoked";
      key_version:number;sealed_code:Buffer;lookup_digest:Buffer;
    }>(
      "SELECT id,product_id,state,key_version,sealed_code,lookup_digest FROM commerce_activation_codes WHERE channel=$1 AND external_order_id=$2 FOR UPDATE",
      [channel,externalOrderId]);
    if(existing.rows[0]){
      const row=existing.rows[0];
      if(row.product_id!==productId||row.state!=="issued"){
        await client.query("ROLLBACK");return reply("ORDER_ALREADY_PROCESSED_OR_MISMATCHED",409);
      }
      const code=recoverActivationCode(row.id,row.key_version,row.sealed_code,row.lookup_digest);
      await client.query("COMMIT");
      return NextResponse.json({ok:true,code,codeId:row.id,replayed:true},{status:200,headers});
    }
    const product=await client.query<{
      enabled:boolean;product_kind:string;content_kind:string|null;content_id:string|null;
      rights_approved:boolean;delivery_verified:boolean;access_restricted:boolean;
    }>(
      "SELECT enabled,product_kind,content_kind,content_id,rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 FOR SHARE",
      [productId]);
    const item=product.rows[0];
    if(!item||!item.enabled||item.product_kind!=="item"||
      !["exam","resource"].includes(item.content_kind||"")||!item.content_id||
      !item.rights_approved||!item.delivery_verified||!item.access_restricted){
      await client.query("ROLLBACK");return reply("PRODUCT_NOT_APPROVED_FOR_SALE",409);
    }
    const batchId=newId("batch");
    const codeId=newId("ac");
    const {code,sealed,lookup}=sealActivationCode(codeId,version);
    await client.query(
      "INSERT INTO commerce_activation_batches(id,product_id,channel,quantity,created_by,external_order_id,payment_evidence) VALUES($1,$2,$3,1,$4,$5,$6)",
      [batchId,productId,channel,principal.actorId,externalOrderId,paymentEvidence]);
    await client.query(
      "INSERT INTO commerce_activation_codes(id,product_id,channel,external_order_id,lookup_digest,sealed_code,key_version,batch_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [codeId,productId,channel,externalOrderId,lookup,sealed,version,batchId]);
    await client.query(
      "INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.issue',$2,$3,'commerce-v1')",
      [principal.actorId,codeId,`manual_payment_verified:${paymentEvidence}`]);
    await client.query("COMMIT");
    return NextResponse.json({ok:true,code,codeId,replayed:false},{status:201,headers});
  }catch{
    try{await rollback?.()}catch{}
    return reply("ISSUANCE_UNAVAILABLE",503);
  }finally{release?.()}
}
