import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {NextRequest} from "next/server";
import {billingPool,closeBillingPoolForTests,createBillingOrder,settleVerifiedOrder,refundVerifiedOrder,
  BillingConflictError,type VerifiedPaymentReceipt} from "../src/lib/billing-ledger";
import {DIGITAL_SALES_POLICY_VERSION} from "../src/lib/digital-sales-policy";
import {WUHAN_EXAM_PRODUCT_ID,WUHAN_EXAM_PRICE_MINOR} from "../src/lib/wuhan-exam-commerce";
const url=new URL(process.env.SOCTHINK_BILLING_DATABASE_URL||"postgres://invalid/invalid");
if(process.env.SOCTHINK_BILLING_TEST_ISOLATED!=="1"||!["localhost","127.0.0.1"].includes(url.hostname)||!url.pathname.endsWith("_wuhan_ci"))
  throw new Error("isolated local Wuhan CI database required");
async function run(){
 const db=billingPool();
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"wuhan-buyer-ci-"));
 process.env.SOCTHINK_USER_DATA_DIR=tmp;
 try{
  for(const name of fs.readdirSync("ops/db").sort().filter(name=>/^00[1-9]_.*sql$/.test(name)||/^01[01]_.*sql$/.test(name)))
    await db.query(fs.readFileSync("ops/db/"+name,"utf8"));
  const draft=fs.readFileSync("ops/payment/seed_wuhan_exam_buyout_draft.sql","utf8");
  await db.query(draft); await db.query(draft);
  const a=await import("../src/lib/parent-auth");
  const owner=a.authenticateOrCreateWechatParent({wechatId:"wx_wuhan_ci_owner",openId:"wuhan_ci_owner"});
  const stranger=a.authenticateOrCreateWechatParent({wechatId:"wx_wuhan_ci_stranger",openId:"wuhan_ci_stranger"});
  const {GET:billingMe}=await import("../src/app/api/platform/billing/me/route");
  const endpoint="https://socthink.cn/api/platform/billing/me";
  const request=(id?:string,originalUri?:string)=>new NextRequest(endpoint,{headers:{
    ...(id?{cookie:a.PARENT_SESSION_COOKIE+"="+a.createParentSessionToken(id)}:{}),
    ...(originalUri?{"x-socthink-exam-original-uri":originalUri}:{}),
  }});
  const guard=(id?:string,paper="wuhan-2027")=>billingMe(request(id,"/english/pronunciation/app/exam-simulator?paper="+paper));
  const consent={policyVersion:DIGITAL_SALES_POLICY_VERSION,acceptedAt:new Date()};
  const make=()=>createBillingOrder(owner.id,WUHAN_EXAM_PRODUCT_ID,"wechat_native",consent);
  const owned=async(id?:string)=>{
    const response=await billingMe(request(id));
    if(!response.ok)return false;
    return (await response.json()).entitlements.platform.wuhanExam.owned===true;
  };
  assert.equal(await owned(),false);
  assert.equal(await owned(owner.id),false);
  // Enforcement off means the preview remains available even to anonymous users.
  assert.equal((await guard()).status,204);
  assert.equal((await guard(owner.id)).status,204);
  await assert.rejects(make,BillingConflictError);
  await db.query("UPDATE billing_products SET enabled=true,rights_approved=true,delivery_verified=true,access_restricted=true WHERE id=$1",[WUHAN_EXAM_PRODUCT_ID]);
  delete process.env.SOCTHINK_ITEM_ACCESS_ENFORCED;
  delete process.env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED;
  await assert.rejects(make,BillingConflictError);
  process.env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED="1";
  assert.equal(process.env.SOCTHINK_ITEM_ACCESS_ENFORCED,undefined,
    "Wuhan purchase must not activate global item sales");
  assert.equal((await guard()).status,401);
  assert.equal((await guard(owner.id)).status,403);
  assert.equal((await guard(undefined,"beijing-2026")).status,204);
  const order=await make();
  assert.equal(order.priceMinor,WUHAN_EXAM_PRICE_MINOR);
  assert.equal(await owned(owner.id),false);
  await assert.rejects(make,BillingConflictError);
  const verified:VerifiedPaymentReceipt={provider:"wechat_native",orderId:order.id,eventId:"wuhan-ci-paid",
    transactionId:"wuhan-ci-transaction",amountMinor:WUHAN_EXAM_PRICE_MINOR,currency:"CNY",
    payloadSha256:crypto.createHash("sha256").update("isolated synthetic provider fixture").digest("hex"),
    verifiedAt:new Date(),signatureVerified:true,providerStatusConfirmed:true};
  await assert.rejects(()=>settleVerifiedOrder({...verified,amountMinor:1}),BillingConflictError);
  assert.equal(await owned(owner.id),false);
  assert.equal((await settleVerifiedOrder(verified)).created,true);
  assert.equal((await settleVerifiedOrder(verified)).created,false);
  assert.equal(await owned(owner.id),true);
  assert.equal((await guard(owner.id)).status,204);
  assert.equal((await guard(stranger.id)).status,403);
  assert.equal(await owned(stranger.id),false);
  assert.equal(await owned(),false);
  await assert.rejects(make,BillingConflictError);
  delete process.env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED;
  assert.equal((await guard()).status,204); // pausing enforcement restores historical preview
  assert.equal(await owned(owner.id),true); // pausing new sales does not erase the paid owner
  assert.equal((await refundVerifiedOrder({...verified,eventId:"wuhan-ci-refund"})).revoked,true);
  assert.equal(await owned(owner.id),false);
  process.env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED="1";
  assert.equal((await guard(owner.id)).status,403);
  const grants=await db.query("SELECT count(*)::int AS n FROM billing_item_entitlements");
  assert.equal(grants.rows[0].n,1);
  console.log("Wuhan isolated PostgreSQL buyout: disabled draft, no unpaid/underpaid grant, purchase, replay, identity isolation, duplicate order rejection, sale pause, refund revoke passed.");
 }finally{await closeBillingPoolForTests();fs.rmSync(tmp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
