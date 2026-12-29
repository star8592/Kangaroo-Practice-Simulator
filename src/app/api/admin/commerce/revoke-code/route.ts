import {NextRequest,NextResponse} from "next/server";
import {platformAdminPrincipal} from "@/lib/platform-admin-principal";
import {sameOriginMutation} from "@/lib/site-owner-bootstrap";
import {billingConfigured,billingPool} from "@/lib/billing-ledger";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const reply=(error:string,status:number)=>NextResponse.json({error},{status,headers});

export async function POST(req:NextRequest){
  const principal=platformAdminPrincipal(req.cookies);
  if(!principal)return reply("ADMIN_REQUIRED",403);
  if(process.env.SOCTHINK_ACTIVATION_REVOCATION_ENABLED!=="1")return reply("REVOCATION_NOT_ENABLED",503);
  if(!sameOriginMutation(req)||req.headers.get("sec-fetch-site")==="cross-site")return reply("CROSS_SITE_REQUEST",403);
  if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply("JSON_REQUIRED",415);
  if(!billingConfigured())return reply("BILLING_UNAVAILABLE",503);
  let body:unknown;
  try{body=await req.json()}catch{return reply("INVALID_REQUEST",400)}
  if(!body||typeof body!=="object")return reply("INVALID_REQUEST",400);
  const b=body as Record<string,unknown>;
  const codeId=typeof b.codeId==="string"?b.codeId.trim():"";
  const refundEvidence=typeof b.refundEvidence==="string"?b.refundEvidence.trim():"";
  if(!/^ac_[a-f0-9]{32}$/.test(codeId)||!refundEvidence||refundEvidence.length>500||
    b.refundVerified!==true)return reply("REFUND_ATTESTATION_REQUIRED",400);
  let release:(()=>void)|undefined;
  let rollback:(()=>Promise<unknown>)|undefined;
  try{
    const client=await billingPool().connect();
    release=()=>client.release();
    rollback=()=>client.query("ROLLBACK");
    await client.query("BEGIN");
    const found=await client.query<{state:"issued"|"redeemed"|"revoked";source_order_id:string|null}>(
      "SELECT state,source_order_id FROM commerce_activation_codes WHERE id=$1 FOR UPDATE",[codeId]);
    const code=found.rows[0];
    if(!code){await client.query("ROLLBACK");return reply("CODE_NOT_FOUND",404)}
    if(code.state==="revoked"){
      await client.query("COMMIT");
      return NextResponse.json({ok:true,alreadyRevoked:true},{status:200,headers});
    }
    if(code.source_order_id){
      const updated=await client.query(
        "UPDATE billing_orders SET state='refunded',refunded_at=COALESCE(refunded_at,now()) WHERE id=$1 AND state IN ('paid','refunded')",
        [code.source_order_id]);
      if(updated.rowCount!==1)throw new Error("ORDER_STATE_CONFLICT");
      await client.query(
        "UPDATE billing_item_entitlements SET revoked_at=COALESCE(revoked_at,now()) WHERE source_order_id=$1",
        [code.source_order_id]);
    }
    await client.query(
      "UPDATE commerce_activation_codes SET state='revoked',revoked_at=COALESCE(revoked_at,now()) WHERE id=$1",
      [codeId]);
    await client.query(
      "INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.revoke',$2,$3,'commerce-v1')",
      [principal.actorId,codeId,`manual_refund_verified:${refundEvidence}`]);
    await client.query("COMMIT");
    return NextResponse.json({ok:true,revoked:true},{status:200,headers});
  }catch{
    try{await rollback?.()}catch{}
    return reply("REVOCATION_UNAVAILABLE",503);
  }finally{release?.()}
}
