import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {NextRequest} from "next/server";
import {readVerifiedDigitalResource} from "../src/lib/digital-resource-file";
import {DIGITAL_SALES_POLICY_VERSION} from "../src/lib/digital-sales-policy";
import {startPaidCareerSession,getPaidCareerSessionAvailability,claimPaidCareerRound,
 finishPaidCareerRound,restoreUnservedCareerSession,CareerCreditsRequired,CareerSessionUnavailable,CareerRoundUnavailable}
 from "../src/lib/career-service-ledger";
import { billingPool,closeBillingPoolForTests,createBillingOrder,
  settleVerifiedOrder,refundVerifiedOrder,consumeUsage,verifiedGrantsForParent,hasVerifiedItemEntitlement,hasTemporaryTestItemEntitlement,hasGiftItemEntitlement,
  verifiedParentsForStudent,linkVerifiedFamilyMember,closeVerifiedNativeOrder,BillingConflictError,
  
  BillingQuotaExceededError,recordVerifiedNativeNotification,
  attestVerifiedOrganizationOwner,verifiedVocabularyOrganizationEntitlements,
  type VerifiedPaymentReceipt } from "../src/lib/billing-ledger";

const testUrl = new URL(process.env.SOCTHINK_BILLING_DATABASE_URL || "postgres://invalid/invalid");
if (!process.env.SOCTHINK_BILLING_DATABASE_URL ||
    process.env.SOCTHINK_BILLING_TEST_ISOLATED !== "1" ||
    !["127.0.0.1", "localhost"].includes(testUrl.hostname) ||
    !testUrl.pathname.endsWith("_ci")) {
  throw new Error("Refusing to run outside localhost isolated *_ci billing test database");
}

const db=billingPool();
function receipt(orderId:string, eventId:string, transactionId:string, amountMinor=3900):VerifiedPaymentReceipt {
  return {provider:"wechat_pay",orderId,eventId,transactionId,amountMinor,
    currency:"CNY",payloadSha256:crypto.createHash("sha256").update(eventId).digest("hex"),
    verifiedAt:new Date(),signatureVerified:true,providerStatusConfirmed:true};
}
async function run() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"socthink-digital-fixture-"));
  const userdir=fs.mkdtempSync(path.join(os.tmpdir(),"socthink-buyer-fixture-"));
  process.env.SOCTHINK_DIGITAL_FILES_DIR=dir;
  process.env.SOCTHINK_USER_DATA_DIR=userdir;
  const {canOpenItemExam}=await import("../src/lib/item-access-server");
  const parentAuth=await import("../src/lib/parent-auth");
  const {GET:downloadResource}=await import("../src/app/api/resources/download/[resourceId]/route");
  const resourceId="original_training_fixture";
  const bytes=Buffer.from("Original independently-authored study checklist. Private delivery fixture.\n","utf8");
  const digest=crypto.createHash("sha256").update(bytes).digest("hex");
  const digestDir=path.join(dir,digest.slice(0,2));
  fs.mkdirSync(digestDir,{recursive:true,mode:0o700});
  const digestFile=path.join(digestDir,digest+".bin");
  fs.writeFileSync(digestFile,bytes,{mode:0o600});
  const fileMeta={
    sha256:digest,size_bytes:bytes.length,file_name:"原创复习清单.txt",mime_type:"text/plain"
  };
  assert.deepEqual(await readVerifiedDigitalResource(fileMeta),bytes);
  const downloadUrl="https://socthink.cn/api/resources/download/"+resourceId;
  const owner=parentAuth.authenticateOrCreateWechatParent({
    wechatId:"wx_resource_ledger_fixture_owner",openId:"resource_fixture_owner_openid"
  });
  const stranger=parentAuth.authenticateOrCreateWechatParent({
    wechatId:"wx_resource_ledger_fixture_stranger",openId:"resource_fixture_stranger_openid"
  });
  const authed=(accountId:string)=>new NextRequest(downloadUrl,{headers:{
    cookie:parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(accountId)
  }});
  const target={params:Promise.resolve({resourceId})};
  assert.equal((await downloadResource(new NextRequest(downloadUrl),target)).status,401);
  await db.query(fs.readFileSync("ops/db/001_billing_entitlements.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/002_wechat_reconciliation.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/003_native_notification_inbox.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/004_item_purchases.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/005_digital_resource_delivery.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/006_unique_active_item_orders.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/007_native_close_proof.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/008_digital_sales_consent.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/009_assessment_report_rights.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/010_career_interview_service_sessions.sql","utf8"));
  // Both additive migrations must be repeatable in an isolated database.
  await db.query(fs.readFileSync("ops/db/010_career_interview_service_sessions.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/011_career_monthly_and_per_use.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/011_career_monthly_and_per_use.sql","utf8"));
  await db.query("DO $$ BEGIN CREATE ROLE socthink_billing NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
  await db.query(fs.readFileSync("ops/db/015_platform_organization_seats.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/015_platform_organization_seats.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/021_commerce_activation_codes.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/022_activation_order_evidence.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/022_activation_order_evidence.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/023_admin_test_activation_codes.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/023_admin_test_activation_codes.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/024_gift_activation_codes.sql","utf8"));
  await db.query(fs.readFileSync("ops/db/024_gift_activation_codes.sql","utf8"));
  const commerceRoleAccess=await db.query<{read:boolean;insert:boolean;update:boolean;erase:boolean}>(
    "SELECT has_table_privilege('socthink_billing','commerce_activation_batches','SELECT') AS read,"+
    "has_table_privilege('socthink_billing','commerce_activation_batches','INSERT') AS insert,"+
    "has_table_privilege('socthink_billing','commerce_activation_batches','UPDATE') AS update,"+
    "has_table_privilege('socthink_billing','commerce_activation_batches','DELETE') AS erase");
  assert.deepEqual(commerceRoleAccess.rows[0],{read:true,insert:true,update:true,erase:true});
  const testRoleAccess=await db.query<{read:boolean;insert:boolean;update:boolean;grant_read:boolean;grant_insert:boolean;grant_update:boolean}>(
    "SELECT has_table_privilege('socthink_billing','commerce_activation_test_codes','SELECT') AS read,"+
    "has_table_privilege('socthink_billing','commerce_activation_test_codes','INSERT') AS insert,"+
    "has_table_privilege('socthink_billing','commerce_activation_test_codes','UPDATE') AS update,"+
    "has_table_privilege('socthink_billing','billing_test_item_entitlements','SELECT') AS grant_read,"+
    "has_table_privilege('socthink_billing','billing_test_item_entitlements','INSERT') AS grant_insert,"+
    "has_table_privilege('socthink_billing','billing_test_item_entitlements','UPDATE') AS grant_update");
  assert.deepEqual(testRoleAccess.rows[0],{read:true,insert:true,update:true,grant_read:true,grant_insert:true,grant_update:true});
  const giftRoleAccess=await db.query<{read:boolean;insert:boolean;update:boolean;grant_read:boolean;grant_insert:boolean;grant_update:boolean}>(
    "SELECT has_table_privilege('socthink_billing','commerce_activation_gift_codes','SELECT') AS read,"+
    "has_table_privilege('socthink_billing','commerce_activation_gift_codes','INSERT') AS insert,"+
    "has_table_privilege('socthink_billing','commerce_activation_gift_codes','UPDATE') AS update,"+
    "has_table_privilege('socthink_billing','billing_gift_item_entitlements','SELECT') AS grant_read,"+
    "has_table_privilege('socthink_billing','billing_gift_item_entitlements','INSERT') AS grant_insert,"+
    "has_table_privilege('socthink_billing','billing_gift_item_entitlements','UPDATE') AS grant_update");
  assert.deepEqual(giftRoleAccess.rows[0],{read:true,insert:true,update:true,grant_read:true,grant_insert:true,grant_update:true});
  const orgRoleAccess=await db.query<{
    read:boolean;insert:boolean;update:boolean;erase:boolean}>(
    "SELECT has_table_privilege('socthink_billing','billing_organization_entitlements','SELECT') AS read,"+
    "has_table_privilege('socthink_billing','billing_organization_entitlements','INSERT') AS insert,"+
    "has_table_privilege('socthink_billing','billing_organization_entitlements','UPDATE') AS update,"+
    "has_table_privilege('socthink_billing','billing_organization_entitlements','DELETE') AS erase");
  assert.equal(orgRoleAccess.rows[0].read,true);
  assert.equal(orgRoleAccess.rows[0].insert,true);
  assert.equal(orgRoleAccess.rows[0].update,true);
  assert.equal(orgRoleAccess.rows[0].erase,false);
  const consent={policyVersion:DIGITAL_SALES_POLICY_VERSION,acceptedAt:new Date()};
  // Native real orders are rejected without customer-initiated confirmation.
  await assert.rejects(()=>createBillingOrder("par_noconsent","plus_month","wechat_native"),
    BillingConflictError);
  // The caller uses a throwaway database; no production fixture or customer data.
  await db.query("TRUNCATE billing_gift_item_entitlements,commerce_activation_gift_codes,billing_test_item_entitlements,commerce_activation_test_codes,billing_usage_events,billing_usage_buckets,billing_family_links,billing_item_entitlements,billing_entitlements,billing_payment_events,billing_orders,billing_products,billing_resource_assets RESTART IDENTITY CASCADE");
  assert.equal((await downloadResource(authed(owner.id),target)).status,403);
  assert.equal((await downloadResource(new NextRequest(downloadUrl,{headers:{
    ...Object.fromEntries(authed(owner.id).headers.entries()),
    authorization:"Bearer unrelated_miniapp_token"
  }}),target)).status,401);
  await db.query("INSERT INTO billing_products(id,tier,period,amount_minor,currency,enabled) VALUES('plus_month','plus','month',3900,'CNY',true)");
  const one=await createBillingOrder("par_test01","plus_month");
  assert.equal(one.priceMinor,3900);
  await assert.rejects(()=>settleVerifiedOrder(receipt(one.id,"bad-amount","wx-01",1)),BillingConflictError);
  assert.equal((await db.query("SELECT state FROM billing_orders WHERE id=$1",[one.id])).rows[0].state,"pending");
  const paid=await settleVerifiedOrder(receipt(one.id,"paid-01","wx-01"));
  assert.equal(paid.created,true);
  assert.equal((await settleVerifiedOrder(receipt(one.id,"paid-01","wx-01"))).created,false);
  assert.equal((await verifiedGrantsForParent("par_test01")).length,1);

  process.env.SOCTHINK_ITEM_ACCESS_ENFORCED="1";
  assert.equal(await canOpenItemExam("uncharged-public-exam",null),true);

  // Item SKUs are independent of PLUS/PRO subscriptions and fail closed until
  // human rights review and real content-delivery checks are both complete.
  await db.query(`INSERT INTO billing_products
    (id,tier,period,product_kind,content_kind,content_id,title_zh,amount_minor,currency,enabled)
    VALUES('exam_sample_a',NULL,NULL,'item','exam','verified-sample-a','已核实样卷',199,'CNY',true)`);
  await assert.rejects(()=>createBillingOrder("par_item01","exam_sample_a"),BillingConflictError);
  await db.query("UPDATE billing_products SET rights_approved=true WHERE id='exam_sample_a'");
  await assert.rejects(()=>createBillingOrder("par_item01","exam_sample_a"),BillingConflictError);
  await db.query("UPDATE billing_products SET delivery_verified=true,access_restricted=true WHERE id='exam_sample_a'");
  await assert.rejects(()=>createBillingOrder("par_no_policy","exam_sample_a",
    "wechat_native"),BillingConflictError);
  await assert.rejects(()=>createBillingOrder("par_wrong_policy","exam_sample_a",
    "wechat_native",{policyVersion:"unknown",acceptedAt:new Date()}),
    BillingConflictError);
  assert.equal(await canOpenItemExam("verified-sample-a",null),false);
  assert.equal(await canOpenItemExam("verified-sample-a","par_item01"),false);
  const item=await createBillingOrder("par_item01","exam_sample_a","wechat_native",consent);
  assert.equal(item.priceMinor,199);
  const consentStored=await db.query<{sales_policy_version:string;sales_policy_accepted_at:Date}>(`
    SELECT sales_policy_version,sales_policy_accepted_at
    FROM billing_orders WHERE id=$1`,[item.id]);
  assert.equal(consentStored.rows[0].sales_policy_version,DIGITAL_SALES_POLICY_VERSION);
  assert.ok(consentStored.rows[0].sales_policy_accepted_at instanceof Date);
  await assert.rejects(()=>db.query(
    "UPDATE billing_orders SET sales_policy_version=NULL,sales_policy_accepted_at=NULL WHERE id=$1",
    [item.id]));
  const subscriberConsent=await db.query<{sales_policy_version:string|null}>(
    "SELECT sales_policy_version FROM billing_orders WHERE id=$1",[one.id]);
  assert.equal(subscriberConsent.rows[0].sales_policy_version,null);
  assert.equal(await hasVerifiedItemEntitlement("par_item01","exam","verified-sample-a"),false);
  const itemReceipt={...receipt(item.id,"item-paid-01","item-tx-01",199),provider:"wechat_native" as const};
  await assert.rejects(()=>settleVerifiedOrder({...itemReceipt,amountMinor:200}),BillingConflictError);
  const itemPaid=await settleVerifiedOrder(itemReceipt);
  assert.equal(itemPaid.created,true);
  assert.equal(itemPaid.tier,null);
  assert.equal((await settleVerifiedOrder(itemReceipt)).created,false);
  assert.equal(await hasVerifiedItemEntitlement("par_item01","exam","verified-sample-a"),true);
  assert.equal(await canOpenItemExam("verified-sample-a","par_item01"),true);
  assert.equal(await canOpenItemExam("verified-sample-a","par_stranger"),false);
  // Checkout flag removal cannot bypass an already-sold item entitlement.
  delete process.env.SOCTHINK_ITEM_ACCESS_ENFORCED;
  assert.equal(await canOpenItemExam("verified-sample-a","par_item01"),true);
  assert.equal(await canOpenItemExam("verified-sample-a","par_stranger"),false);
  process.env.SOCTHINK_ITEM_ACCESS_ENFORCED="1";
  await assert.rejects(()=>createBillingOrder("par_item01","exam_sample_a","wechat_native",consent),BillingConflictError);
  assert.equal(await hasVerifiedItemEntitlement("par_stranger","exam","verified-sample-a"),false);
  assert.equal(await hasVerifiedItemEntitlement("par_item01","resource","verified-sample-a"),false);
  assert.equal((await verifiedGrantsForParent("par_item01")).length,0);
  // Existing orders retain immutable content even after catalog changes.
  await db.query("UPDATE billing_products SET content_id='different-content',enabled=false WHERE id='exam_sample_a'");
  assert.equal(await hasVerifiedItemEntitlement("par_item01","exam","verified-sample-a"),true);
  assert.equal(await hasVerifiedItemEntitlement("par_item01","exam","different-content"),false);
  assert.equal((await refundVerifiedOrder({...itemReceipt,eventId:"item-refund-01"})).revoked,true);
  assert.equal(await hasVerifiedItemEntitlement("par_item01","exam","verified-sample-a"),false);
  assert.equal(await canOpenItemExam("verified-sample-a","par_item01"),false);

  // A premium report is a typed item in the SAME immutable billing ledger.
  // Payment never unlocks until a provider-verified settlement grants rights.
  const reportInstrumentId="ipip-big-five-50-cn-preview";
  await db.query(`INSERT INTO billing_products
    (id,tier,period,product_kind,content_kind,content_id,title_zh,amount_minor,currency,enabled,
     rights_approved,delivery_verified,access_restricted)
    VALUES('report_ipip50_v1',NULL,NULL,'item','report',$1,'大五人格完整个人探索报告',1290,'CNY',true,
     true,true,true)`,[reportInstrumentId]);
  await db.query(`INSERT INTO billing_products
    (id,tier,period,product_kind,content_kind,content_id,title_zh,amount_minor,currency,enabled)
    VALUES('report_career30_v1',NULL,NULL,'item','report','career-interest-exploration-30',
      '职业兴趣详细探索报告',990,'CNY',false)`);
  // The same single-buyer pilot used by paid resource SKUs also works for
  // premium reports. Never reveal a pilot price or checkout to anonymous or
  // any other WeChat user while the public Native checkout remains disabled.
  const pilotKeys=[
    "SOCTHINK_WECHAT_NATIVE_PRODUCT_APPROVED",
    "SOCTHINK_WECHAT_NATIVE_RECONCILIATION_ENABLED",
    "SOCTHINK_WEB_NATIVE_PAYMENTS_ENABLED",
    "SOCTHINK_PAYMENT_SURFACE","PAYMENT_PROVIDER","SOCTHINK_PUBLIC_ORIGIN",
    "SOCTHINK_WECHAT_NATIVE_PILOT_ENABLED",
    "SOCTHINK_WECHAT_NATIVE_PILOT_BUYER_ID",
    "SOCTHINK_WECHAT_NATIVE_PILOT_PRODUCT_ID",
  ] as const;
  const priorPilot=Object.fromEntries(pilotKeys.map(k=>[k,process.env[k]]));
  Object.assign(process.env,{
    SOCTHINK_WECHAT_NATIVE_PRODUCT_APPROVED:"1",
    SOCTHINK_WECHAT_NATIVE_RECONCILIATION_ENABLED:"1",
    SOCTHINK_WEB_NATIVE_PAYMENTS_ENABLED:"0",
    SOCTHINK_PAYMENT_SURFACE:"web-native",PAYMENT_PROVIDER:"wechat_native",
    SOCTHINK_PUBLIC_ORIGIN:"https://socthink.cn",
    SOCTHINK_WECHAT_NATIVE_PILOT_ENABLED:"1",
    SOCTHINK_WECHAT_NATIVE_PILOT_BUYER_ID:owner.id,
    SOCTHINK_WECHAT_NATIVE_PILOT_PRODUCT_ID:"report_ipip50_v1",
  });
  const {GET:reportOffer}=await import("../src/app/api/assessment-reports/offer/route");
  const offerUrl="https://socthink.cn/api/assessment-reports/offer?instrumentId="+reportInstrumentId;
  const offerFor=(accountId?:string)=>reportOffer(new NextRequest(offerUrl,{
    headers:accountId?{cookie:parentAuth.PARENT_SESSION_COOKIE+"="+
      parentAuth.createParentSessionToken(accountId)}:{},
  }));
  try {
    const anonymous=await (await offerFor()).json() as {available:boolean;productId?:string};
    assert.equal(anonymous.available,false,"pilot-only pricing must not reach anonymous visitors");
    assert.equal(anonymous.productId,undefined);
    const other=await (await offerFor(stranger.id)).json() as {available:boolean};
    assert.equal(other.available,false,"pilot-only offer cannot reach a different logged-in user");
    const approved=await (await offerFor(owner.id)).json() as
      {available:boolean;productId?:string;priceMinor?:number;owned:boolean};
    assert.equal(approved.available,true);
    assert.equal(approved.productId,"report_ipip50_v1");
    assert.equal(approved.priceMinor,1290,"price must come from server billing ledger");
    assert.equal(approved.owned,false,"pending/unpaid buyer must not be considered entitled");
    process.env.SOCTHINK_WECHAT_NATIVE_PILOT_PRODUCT_ID="report_career30_v1";
    const wrongSku=await (await offerFor(owner.id)).json() as {available:boolean};
    assert.equal(wrongSku.available,false,"pilot whitelist cannot sell a different report");
  } finally {
    for(const key of pilotKeys){
      const value=priorPilot[key];
      if(value===undefined)delete process.env[key];
      else process.env[key]=value;
    }
  }
  await assert.rejects(()=>createBillingOrder(owner.id,"report_career30_v1","wechat_native",consent),
    BillingConflictError);
  const reportOrder=await createBillingOrder(owner.id,"report_ipip50_v1","wechat_native",consent);
  assert.equal(reportOrder.priceMinor,1290);
  assert.equal(await hasVerifiedItemEntitlement(owner.id,"report",reportInstrumentId),false);
  process.env.SOCTHINK_PUBLIC_ORIGIN="https://socthink.cn";
  const {POST:loadPremiumReport}=await import("../src/app/api/assessment-reports/full/route");
  const reportCookie=parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(owner.id);
  const rawAnswers=Object.fromEntries(Array.from({length:50},(_,i)=>["ipip-50-"+(i+1),3]));
  const premiumBody=JSON.stringify({instrumentId:reportInstrumentId,answers:rawAnswers});
  const premiumRequest=(cookie:string,body=premiumBody)=>new NextRequest(
    "https://socthink.cn/api/assessment-reports/full",{
      method:"POST",headers:{"content-type":"application/json",
        origin:"https://socthink.cn",cookie},
      body
    });
  assert.equal((await loadPremiumReport(premiumRequest(reportCookie))).status,403,
    "unpaid answers cannot receive premium report");
  const verifiedReportReceipt={...receipt(reportOrder.id,"report-paid-01","report-tx-01",1290),
     provider:"wechat_native" as const};
  await assert.rejects(()=>settleVerifiedOrder({...verifiedReportReceipt,amountMinor:999}),
    BillingConflictError);
  assert.equal(await hasVerifiedItemEntitlement(owner.id,"report",reportInstrumentId),false);
  assert.equal((await settleVerifiedOrder(verifiedReportReceipt)).created,true);
  assert.equal(await hasVerifiedItemEntitlement(owner.id,"report",reportInstrumentId),true);
  assert.equal(await hasVerifiedItemEntitlement(stranger.id,"report",reportInstrumentId),false);
  const {GET:getUnifiedEntitlements}=await import("../src/app/api/platform/billing/me/route");
  const billingSession=(id:string)=>getUnifiedEntitlements(new NextRequest(
    "https://socthink.cn/api/platform/billing/me",
    {headers:{cookie:parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(id)}}));
  const settledOwn=await billingSession(owner.id);
  assert.equal(settledOwn.status,200);
  const settledBody=await settledOwn.json() as {entitlements:{
    platform:{items:Array<{kind:string;id:string}>};vocabulary:{state:string}}};
  assert(settledBody.entitlements.platform.items.some(x=>x.kind==="report"&&x.id===reportInstrumentId));
  assert.equal(settledBody.entitlements.vocabulary.state,"not-onboarded");
  const settledOther=await (await billingSession(stranger.id)).json() as {
    entitlements:{platform:{items:Array<{kind:string;id:string}>}}};
  assert(!settledOther.entitlements.platform.items.some(x=>x.id===reportInstrumentId));
  const premiumResponse=await loadPremiumReport(premiumRequest(reportCookie));
  assert.equal(premiumResponse.status,200);
  const fullReport=await premiumResponse.json() as {report:{dimensions:unknown[];kind:string;version:string}};
  assert.equal(fullReport.report.kind,"personal-exploration-report");
  assert.equal(fullReport.report.version,"ipip50-zh-draft-1.0");
  assert.equal(fullReport.report.dimensions.length,5);
  const strangerCookie=parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(stranger.id);
  assert.equal((await loadPremiumReport(premiumRequest(strangerCookie))).status,403);
  assert.equal((await loadPremiumReport(premiumRequest(reportCookie,
    JSON.stringify({instrumentId:reportInstrumentId,answers:{}})))).status,400);
  await assert.rejects(()=>createBillingOrder(owner.id,"report_ipip50_v1","wechat_native",consent),
    BillingConflictError);
  assert.equal((await refundVerifiedOrder({...verifiedReportReceipt,eventId:"report-refund-01"})).revoked,true);
  assert.equal(await hasVerifiedItemEntitlement(owner.id,"report",reportInstrumentId),false);
  const refundedBody=await (await billingSession(owner.id)).json() as {
    entitlements:{platform:{items:Array<{kind:string;id:string}>}}};
  assert(!refundedBody.entitlements.platform.items.some(x=>x.id===reportInstrumentId),
    "refund must revoke the same centralized module entitlement without manual sync");
  assert.equal((await loadPremiumReport(premiumRequest(reportCookie))).status,403,
    "refund revokes report content access");

  // Central Vocabulary organization seats: no new merchant or forged org buyer.
  // Nothing here can call WeChat: receipts are synthetic, DB isolated *_ci.
  const orgId=crypto.randomUUID(),otherOrgId=crypto.randomUUID();
  const sourceSku="vocab_seats_demo_30d";
  await db.query(
    "INSERT INTO billing_products(id,tier,period,product_kind,content_kind,content_id,"+
    "title_zh,amount_minor,currency,enabled,rights_approved,delivery_verified,access_restricted,"+
    "organization_seats,organization_days) VALUES($1,NULL,NULL,'organization','vocab_seats',"+
    "'vocabulary','词语星球机构三十席隔离测试',3900,'CNY',true,true,true,true,30,30)",[sourceSku]);
  assert.equal((await verifiedVocabularyOrganizationEntitlements(orgId)).length,0);
  await assert.rejects(()=>createBillingOrder(owner.id,sourceSku,"wechat_native",consent,
    {organizationId:orgId}),BillingConflictError,"organization checkout disabled by default");
  const previousFlag=process.env.SOCTHINK_ORG_SEATS_CHECKOUT_ENABLED;
  process.env.SOCTHINK_ORG_SEATS_CHECKOUT_ENABLED="1";
  try {
    await assert.rejects(()=>createBillingOrder(owner.id,sourceSku,"wechat_native",consent,
      {organizationId:orgId}),BillingConflictError,"must attest current org owner");
    await assert.rejects(()=>attestVerifiedOrganizationOwner({
      buyerParentId:owner.id,organizationId:"not-a-uuid",verifiedSubject:"soc_"+"a".repeat(40),
    }),BillingConflictError);
    await attestVerifiedOrganizationOwner({buyerParentId:owner.id,organizationId:orgId,
      verifiedSubject:"soc_"+"a".repeat(40)});
    await assert.rejects(()=>attestVerifiedOrganizationOwner({
      buyerParentId:stranger.id,organizationId:orgId,verifiedSubject:"soc_"+"b".repeat(40),
    }),BillingConflictError,"another buyer cannot seize a live binding");
    await assert.rejects(()=>createBillingOrder(stranger.id,sourceSku,"wechat_native",consent,
      {organizationId:orgId}),BillingConflictError);
    await assert.rejects(()=>createBillingOrder(owner.id,sourceSku,"wechat_native",consent,
      {organizationId:otherOrgId}),BillingConflictError);
    const orgOrder=await createBillingOrder(owner.id,sourceSku,"wechat_native",consent,
      {organizationId:orgId});
    await assert.rejects(()=>createBillingOrder(owner.id,sourceSku,"wechat_native",consent,
      {organizationId:orgId}),BillingConflictError,"duplicate pending is rejected");
    const snapshot=await db.query<{organization_seats_snapshot:number;organization_days_snapshot:number;
      organization_id:string}>(
      "SELECT organization_seats_snapshot,organization_days_snapshot,organization_id FROM billing_orders WHERE id=$1",
      [orgOrder.id]);
    assert.equal(snapshot.rows[0].organization_seats_snapshot,30);
    assert.equal(snapshot.rows[0].organization_days_snapshot,30);
    assert.equal(snapshot.rows[0].organization_id,orgId);
    await db.query("UPDATE billing_products SET organization_seats=100,organization_days=90 WHERE id=$1",[sourceSku]);
    const orgReceipt={...receipt(orgOrder.id,"org-paid-01","org-tx-01",3900),
      provider:"wechat_native" as const};
    await assert.rejects(()=>settleVerifiedOrder({...orgReceipt,amountMinor:1}),
      BillingConflictError,"price cannot be supplied by client");
    assert.equal((await verifiedVocabularyOrganizationEntitlements(orgId)).length,0);
    assert.equal((await settleVerifiedOrder(orgReceipt)).created,true);
    assert.equal((await settleVerifiedOrder(orgReceipt)).created,false,"duplicate callback must not add seats");
    const activeOrg=await verifiedVocabularyOrganizationEntitlements(orgId);
    await assert.rejects(()=>createBillingOrder(owner.id,sourceSku,"wechat_native",consent,
      {organizationId:orgId}),BillingConflictError,"no duplicate active contract or overlapping renewal");
    assert.equal(activeOrg.length,1);
    assert.equal(activeOrg[0].seatLimit,30,"paid order snapshot controls purchased seats");
    assert.equal((await verifiedVocabularyOrganizationEntitlements(otherOrgId)).length,0);
    assert.equal((await refundVerifiedOrder({...orgReceipt,eventId:"org-refund-01"})).revoked,true);
    assert.equal((await verifiedVocabularyOrganizationEntitlements(orgId)).length,0,
      "verified refund must revoke org rights within the same payment ledger");
    const afterRefund=await createBillingOrder(owner.id,sourceSku,"wechat_native",consent,
      {organizationId:orgId});
    assert.notEqual(afterRefund.id,orgOrder.id,"refunded organization may purchase anew");
    assert.equal((await verifiedVocabularyOrganizationEntitlements(orgId)).length,0,
      "pending replacement order cannot grant any seats");
    assert.equal((await db.query(
      "SELECT count(*)::int AS n FROM billing_organization_entitlements WHERE source_order_id=$1 AND revoked_at IS NOT NULL",
      [orgOrder.id])).rows[0].n,1);
    console.log("BILLING_ORGANIZATION_SEATS=PASS owner_bind, pending_idempotency, immutable_snapshot, verified_settle, refund_revoke");
  } finally {
    if(previousFlag===undefined)delete process.env.SOCTHINK_ORG_SEATS_CHECKOUT_ENABLED;
    else process.env.SOCTHINK_ORG_SEATS_CHECKOUT_ENABLED=previousFlag;
  }

  // A downloadable asset is NOT sellable merely because its SKU exists.
  // Exact private bytes, independent asset approval and settled order are required.
  await db.query(`INSERT INTO billing_products
    (id,tier,period,product_kind,content_kind,content_id,title_zh,amount_minor,currency,enabled,
      rights_approved,delivery_verified,access_restricted)
    VALUES('digital_pack_a',NULL,NULL,'item','resource',$1,'原创数学复习清单',299,'CNY',true,
      true,true,true)`,[resourceId]);
  await assert.rejects(()=>createBillingOrder(owner.id,"digital_pack_a","wechat_native",consent),BillingConflictError);
  await db.query(`INSERT INTO billing_resource_assets
    (resource_id,sha256,size_bytes,file_name,mime_type)
    VALUES($1,$2,$3,$4,$5)`,
    [resourceId,digest,bytes.length,fileMeta.file_name,fileMeta.mime_type]);
  await assert.rejects(()=>createBillingOrder(owner.id,"digital_pack_a","wechat_native",consent),BillingConflictError);
  await db.query("UPDATE billing_resource_assets SET rights_approved=true,delivery_verified=true WHERE resource_id=$1",[resourceId]);

  fs.writeFileSync(digestFile,Buffer.alloc(bytes.length,88));
  await assert.rejects(()=>createBillingOrder(owner.id,"digital_pack_a","wechat_native",consent),BillingConflictError);
  fs.writeFileSync(digestFile,bytes);
  // Simultaneous HTTP checkout clicks cannot create two payable QR orders.
  const concurrent=await Promise.allSettled(
    Array.from({length:4},()=>createBillingOrder("par_concurrent01","digital_pack_a","wechat_native",consent)));
  assert.equal(concurrent.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(concurrent.filter(x=>x.status==="rejected"&&x.reason instanceof BillingConflictError).length,3);
  const uniquePending=await db.query<{count:number}>(`
    SELECT COUNT(*)::int AS count FROM billing_orders
     WHERE payer_parent_id='par_concurrent01' AND product_kind='item'
      AND content_kind='resource' AND content_id=$1 AND state='pending'`,[resourceId]);
  assert.equal(uniquePending.rows[0].count,1);
  const pendingId=concurrent.find(x=>x.status==="fulfilled")!.value.id;
  // Even an accidental direct DB transition cannot mark pending as CLOSED
  // without durable provider proof: enforce this at the schema boundary.
  await assert.rejects(()=>db.query(
    "UPDATE billing_orders SET state='closed' WHERE id=$1",[pendingId]));
  const proof={orderId:pendingId,
    payloadSha256:crypto.createHash("sha256").update("official-signed-closed").digest("hex"),
    verifiedAt:new Date(),signatureVerified:true as const,
    providerClosedConfirmed:true as const};
  await assert.rejects(()=>closeVerifiedNativeOrder({...proof,providerClosedConfirmed:false as never}),
    BillingConflictError);
  assert.equal((await closeVerifiedNativeOrder(proof)).closed,true);
  assert.equal((await closeVerifiedNativeOrder(proof)).closed,false);
  assert.equal((await db.query("SELECT state FROM billing_orders WHERE id=$1",[pendingId])).rows[0].state,"closed");
  // Only a signed official closed query can release the pending slot.
  const reopened=await createBillingOrder("par_concurrent01","digital_pack_a","wechat_native",consent);
  assert.ok(reopened.id!==pendingId);
  const closeEvidence=await db.query<{
    closed_at:Date|null;close_provider_payload_sha256:string|null
  }>("SELECT closed_at,close_provider_payload_sha256 FROM billing_orders WHERE id=$1",
    [pendingId]);
  assert.ok(closeEvidence.rows[0].closed_at);
  assert.equal(closeEvidence.rows[0].close_provider_payload_sha256,proof.payloadSha256);
  await settleVerifiedOrder({...receipt(reopened.id,"reopen-paid-01","reopen-tx-01",299),
    provider:"wechat_native" as const});
  await assert.rejects(()=>closeVerifiedNativeOrder({...proof,orderId:reopened.id}),
    BillingConflictError);
  assert.equal(await hasVerifiedItemEntitlement("par_concurrent01","resource",resourceId),true);
  const resourceOrder=await createBillingOrder(owner.id,"digital_pack_a","wechat_native",consent);
  assert.equal(resourceOrder.priceMinor,299);
  assert.equal((await downloadResource(authed(owner.id),target)).status,403);
  const resourceReceipt={...receipt(resourceOrder.id,"resource-paid-01","resource-tx-01",299),
    provider:"wechat_native" as const};
  await settleVerifiedOrder(resourceReceipt);
  // Versioned content is immutable after any real sale, even if SKU is edited.
  await assert.rejects(()=>db.query(
    "UPDATE billing_resource_assets SET sha256=$1 WHERE resource_id=$2",
    ["a".repeat(64),resourceId]));
  await assert.rejects(()=>db.query(
    "DELETE FROM billing_resource_assets WHERE resource_id=$1",[resourceId]));
  assert.equal(await hasVerifiedItemEntitlement(owner.id,"resource",resourceId),true);
  await assert.rejects(()=>createBillingOrder(owner.id,"digital_pack_a","wechat_native",consent),BillingConflictError);
  assert.equal((await downloadResource(authed(stranger.id),target)).status,403);
  const delivery=await downloadResource(authed(owner.id),target);
  assert.equal(delivery.status,200);
  assert.deepEqual(Buffer.from(await delivery.arrayBuffer()),bytes);
  assert.equal(delivery.headers.get("Cache-Control"),"private, no-store, max-age=0");
  assert.match(delivery.headers.get("Content-Disposition")||"",/filename\*=UTF-8''/);
  assert.equal(delivery.headers.get("Content-Type"),"text/plain");
  const traversal=await downloadResource(authed(owner.id),{
    params:Promise.resolve({resourceId:"../etc/passwd"})
  });
  assert.equal(traversal.status,404);
  fs.writeFileSync(digestFile,Buffer.alloc(bytes.length,33));
  assert.equal((await downloadResource(authed(owner.id),target)).status,503);
  fs.unlinkSync(digestFile);
  const substitute=path.join(dir,"substitute.txt");
  fs.writeFileSync(substitute,bytes);
  fs.symlinkSync(substitute,digestFile);
  assert.equal((await downloadResource(authed(owner.id),target)).status,503);
  fs.unlinkSync(digestFile);
  fs.writeFileSync(digestFile,bytes);
  assert.equal((await downloadResource(authed(owner.id),target)).status,200);
  await db.query("UPDATE billing_resource_assets SET rights_approved=false WHERE resource_id=$1",[resourceId]);
  assert.equal((await downloadResource(authed(owner.id),target)).status,503);
  await db.query("UPDATE billing_resource_assets SET rights_approved=true WHERE resource_id=$1",[resourceId]);
  await refundVerifiedOrder({...resourceReceipt,eventId:"resource-refund-01"});
  assert.equal(await hasVerifiedItemEntitlement(owner.id,"resource",resourceId),false);
  // A verified refund releases the unique slot so the buyer can repurchase.
  const repurchase=await createBillingOrder(owner.id,"digital_pack_a","wechat_native",consent);
  assert.ok(repurchase.id!==resourceOrder.id);
  await assert.rejects(()=>createBillingOrder(owner.id,"digital_pack_a","wechat_native",consent),
    BillingConflictError);
  assert.equal((await downloadResource(authed(owner.id),target)).status,403);
  fs.rmSync(dir,{recursive:true,force:true});

  // Native payment uses the exact same PostgreSQL orders and entitlements.
  const native=await createBillingOrder("par_native01","plus_month","wechat_native",consent);
  assert.equal((await db.query("SELECT provider FROM billing_orders WHERE id=$1",[native.id])).rows[0].provider,"wechat_native");
  const beforeAttempt=await db.query(
    "SELECT reconcile_checked_at FROM billing_orders WHERE id=$1",[native.id]);
  assert.equal(beforeAttempt.rows[0].reconcile_checked_at,null);
  await db.query("UPDATE billing_orders SET reconcile_checked_at=now() WHERE id=$1",[native.id]);
  assert.ok((await db.query(
    "SELECT reconcile_checked_at IS NOT NULL AS checked FROM billing_orders WHERE id=$1",
    [native.id])).rows[0].checked);
  // Signed callbacks ACK only after durable order-row storage; a callback
  // is NOT a verified payment and must never grant entitlements on its own.
  const signedNotice={
    orderId:native.id,eventId:"notify-native-001",
    transactionId:"native-tx-01",amountMinor:3900,currency:"CNY" as const,
    payloadSha256:crypto.createHash("sha256").update("official-signed-callback-fixture").digest("hex"),
    signatureVerified:true as const,signedTradeMatched:true as const,
  };
  assert.equal(await recordVerifiedNativeNotification(signedNotice),"recorded");
  assert.equal(await recordVerifiedNativeNotification(signedNotice),"recorded");
  const storedNotice=await db.query(
    "SELECT state,notification_transaction_id,notification_event_id,notification_received_at IS NOT NULL AS received,reconcile_checked_at FROM billing_orders WHERE id=$1",
    [native.id]);
  assert.equal(storedNotice.rows[0].state,"pending");
  assert.equal(storedNotice.rows[0].notification_transaction_id,"native-tx-01");
  assert.equal(storedNotice.rows[0].notification_event_id,"notify-native-001");
  assert.equal(storedNotice.rows[0].received,true);
  assert.equal(storedNotice.rows[0].reconcile_checked_at,null);
  assert.equal((await verifiedGrantsForParent("par_native01")).length,0);
  await assert.rejects(()=>recordVerifiedNativeNotification({
    ...signedNotice,amountMinor:3901,
  }),BillingConflictError);
  await assert.rejects(()=>recordVerifiedNativeNotification({
    ...signedNotice,transactionId:"native-tx-conflict",
  }),BillingConflictError);
  await assert.rejects(()=>recordVerifiedNativeNotification({
    ...signedNotice,payloadSha256:"invalid",
  }),BillingConflictError);
  await assert.rejects(()=>recordVerifiedNativeNotification({
    ...signedNotice,signatureVerified:false as never,
  }),BillingConflictError);
  await assert.rejects(()=>recordVerifiedNativeNotification({
    ...signedNotice,orderId:one.id,
  }),BillingConflictError);
  const nativeReceipt={...receipt(native.id,"native-paid-01","native-tx-01"),provider:"wechat_native" as const};
  assert.equal((await settleVerifiedOrder(nativeReceipt)).created,true);
  assert.equal((await settleVerifiedOrder(nativeReceipt)).created,false);
  assert.equal(await recordVerifiedNativeNotification(signedNotice),"already_settled");
  assert.equal((await verifiedGrantsForParent("par_native01")).length,1);
  assert.equal((await refundVerifiedOrder({...nativeReceipt,eventId:"native-refund-01"})).revoked,true);
  assert.equal((await verifiedGrantsForParent("par_native01")).length,0);
  assert.equal(await recordVerifiedNativeNotification(signedNotice),"already_settled");
  await assert.rejects(()=>settleVerifiedOrder({...nativeReceipt,provider:"wechat_pay"}),BillingConflictError);

  const two=await createBillingOrder("par_test01","plus_month");
  const renewal=await settleVerifiedOrder(receipt(two.id,"paid-02","wx-02"));
  assert.equal(renewal.created,true);
  const terms=await db.query("SELECT starts_at,ends_at FROM billing_entitlements WHERE payer_parent_id='par_test01' ORDER BY starts_at");
  assert.equal(terms.rows.length,2);
  assert.ok(new Date(terms.rows[1].starts_at).getTime()>=new Date(terms.rows[0].ends_at).getTime());
  assert.equal((await verifiedGrantsForParent("par_attacker")).length,0);

  await linkVerifiedFamilyMember("par_test01","stu_test01",new Date());
  assert.deepEqual(await verifiedParentsForStudent("stu_test01"),["par_test01"]);
  assert.deepEqual(await verifiedParentsForStudent("stu_stranger"),[]);

  // Concurrent reservations must not overdraw the bucket.
  const day=new Date("2026-10-08T00:00:00Z");
  const end=new Date("2026-10-09T00:00:00Z");
  const quota={parentId:"par_test01",capability:"solution_ai",periodStart:day,periodEnd:end,capacity:2,units:1};
  const attempts=await Promise.allSettled(Array.from({length:4},(_,i)=>
    consumeUsage({...quota,idempotencyKey:"req-"+i,actionId:"job-"+i})));
  assert.equal(attempts.filter(x=>x.status==="fulfilled").length,2);
  assert.equal(attempts.filter(x=>x.status==="rejected" && x.reason instanceof BillingQuotaExceededError).length,2);
  const bucket=(await db.query("SELECT used,capacity FROM billing_usage_buckets WHERE payer_parent_id='par_test01'")).rows[0];
  assert.deepEqual(bucket,{used:2,capacity:2});
  const duplicate=await consumeUsage({...quota,idempotencyKey:"req-0",actionId:"job-0"});
  assert.equal(duplicate.duplicated,true);
  await assert.rejects(()=>consumeUsage({...quota,idempotencyKey:"req-0",actionId:"different"}),BillingConflictError);

  // Simultaneous replays of one idempotency key only consume one unit.
  const sameKey={...quota,capability:"quota_replay",capacity:1,idempotencyKey:"replay-key",actionId:"same-job"};
  const replays=await Promise.all([
    consumeUsage(sameKey),
    consumeUsage(sameKey),
  ]);
  assert.equal(replays.filter(x=>!x.duplicated).length,1);
  assert.equal(replays.filter(x=>x.duplicated).length,1);
  assert.equal((await db.query("SELECT used FROM billing_usage_buckets WHERE capability='quota_replay'")).rows[0].used,1);

  // Refund ends entitlement without deleting historical learning data.
  const refunded=await refundVerifiedOrder(receipt(one.id,"refund-01","wx-01"));
  assert.equal(refunded.revoked,true);
  assert.equal((await refundVerifiedOrder(receipt(one.id,"refund-01","wx-01"))).revoked,false);
  assert.equal((await verifiedGrantsForParent("par_test01")).length,0); // renewal starts after first term
  await refundVerifiedOrder(receipt(two.id,"refund-02","wx-02"));
  assert.equal((await db.query("SELECT count(*)::int AS count FROM billing_entitlements WHERE revoked_at IS NOT NULL")).rows[0].count,3);
  await assert.rejects(()=>settleVerifiedOrder(receipt(one.id,"paid-new","wx-01")),BillingConflictError);
  // Paid AI interviews are a distinct SERVICE product. This is a synthetic
  // 2-session purchase inside the isolated PostgreSQL CI database only.
  const buyer="par_career_demo";
  const profileId="campus-software";
  await db.query(`INSERT INTO billing_products
    (id,tier,period,product_kind,content_kind,content_id,title_zh,
     amount_minor,currency,service_sessions,service_billing_mode,enabled)
    VALUES('career_ai_campus_2',NULL,NULL,'service','career_interview','campus-software',
     '研发模拟面试两场',399,'CNY',2,'per_use',true)`);
  await assert.rejects(()=>createBillingOrder(buyer,"career_ai_campus_2","wechat_native",consent),BillingConflictError);
  await db.query("UPDATE billing_products SET rights_approved=true,delivery_verified=true,access_restricted=true WHERE id='career_ai_campus_2'");
  await assert.rejects(()=>startPaidCareerSession({buyerId:buyer,profileId,clientRequestId:crypto.randomUUID()}),CareerCreditsRequired);
  const order=await createBillingOrder(buyer,"career_ai_campus_2","wechat_native",consent);
  await assert.rejects(()=>createBillingOrder(buyer,"career_ai_campus_2","wechat_native",consent),BillingConflictError);
  const readOrder=await db.query<{service_sessions_snapshot:number}>(
    "SELECT service_sessions_snapshot FROM billing_orders WHERE id=$1",[order.id]);
  assert.equal(readOrder.rows[0].service_sessions_snapshot,2);
  // Later edits to SKU quantities cannot change the amount of credit bought.
  await db.query("UPDATE billing_products SET service_sessions=10 WHERE id='career_ai_campus_2'");
  assert.equal((await getPaidCareerSessionAvailability(buyer,profileId)).remainingSessions,0);
  const careerPaidReceipt={...receipt(order.id,"career-paid-01","career-tx-01",399),provider:"wechat_native" as const};
  await assert.rejects(()=>settleVerifiedOrder({...careerPaidReceipt,amountMinor:398}),BillingConflictError);
  assert.equal((await settleVerifiedOrder(careerPaidReceipt)).created,true);
  assert.equal((await settleVerifiedOrder(careerPaidReceipt)).created,false);
  assert.equal((await getPaidCareerSessionAvailability(buyer,profileId)).remainingSessions,2);
  assert.equal((await getPaidCareerSessionAvailability("par_other",profileId)).remainingSessions,0);
  const nonce=crypto.randomUUID();
  const oneSession=await startPaidCareerSession({buyerId:buyer,profileId,clientRequestId:nonce});
  assert.equal(oneSession.duplicated,false);
  const identical=await startPaidCareerSession({buyerId:buyer,profileId,clientRequestId:nonce});
  assert.equal(identical.sessionId,oneSession.sessionId);
  assert.equal(identical.duplicated,true);
  const attemptsService=await Promise.allSettled(Array.from({length:3},()=>
    startPaidCareerSession({buyerId:buyer,profileId,clientRequestId:crypto.randomUUID()})));
  assert.equal(attemptsService.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(attemptsService.filter(x=>x.status==="rejected"&&x.reason instanceof CareerCreditsRequired).length,2);
  assert.equal((await getPaidCareerSessionAvailability(buyer,profileId)).remainingSessions,0);
  await assert.rejects(()=>claimPaidCareerRound({buyerId:"par_stranger",profileId,
    sessionId:oneSession.sessionId,questionId:"cs-project"}),CareerSessionUnavailable);
  const claim=await claimPaidCareerRound({buyerId:buyer,profileId,sessionId:oneSession.sessionId,questionId:"cs-project"});
  await assert.rejects(()=>claimPaidCareerRound({buyerId:buyer,profileId,
    sessionId:oneSession.sessionId,questionId:"cs-project"}),CareerRoundUnavailable);
  assert.equal(await finishPaidCareerRound({sessionId:oneSession.sessionId,questionId:"cs-project",
    claimToken:claim.claimToken,success:false}),true);
  const retry=await claimPaidCareerRound({buyerId:buyer,profileId,
    sessionId:oneSession.sessionId,questionId:"cs-project"});
  assert.notEqual(retry.claimToken,claim.claimToken);
  assert.equal(await finishPaidCareerRound({sessionId:oneSession.sessionId,questionId:"cs-project",
    claimToken:retry.claimToken,success:true}),true);
  assert.equal(await finishPaidCareerRound({sessionId:oneSession.sessionId,questionId:"cs-project",
    claimToken:claim.claimToken,success:true}),false);
  await assert.rejects(()=>claimPaidCareerRound({buyerId:buyer,profileId,
    sessionId:oneSession.sessionId,questionId:"cs-project"}),CareerRoundUnavailable);
  await assert.rejects(()=>claimPaidCareerRound({buyerId:buyer,profileId,
    sessionId:oneSession.sessionId,questionId:"sp-supplier"}),CareerSessionUnavailable);
  const reversed=await refundVerifiedOrder({...careerPaidReceipt,eventId:"career-refund-01"});
  assert.equal(reversed.revoked,true);
  assert.equal((await getPaidCareerSessionAvailability(buyer,profileId)).available,false);
  await assert.rejects(()=>startPaidCareerSession({buyerId:buyer,profileId,clientRequestId:nonce}),CareerSessionUnavailable);
  await assert.rejects(()=>claimPaidCareerRound({buyerId:buyer,profileId,
    sessionId:oneSession.sessionId,questionId:"cs-intro"}),CareerSessionUnavailable);
  // The monthly product is a 30-day fixed period, with a fixed session quota.
  const monthlyBuyer="par_career_monthly";
  await db.query(`INSERT INTO billing_products
    (id,tier,period,product_kind,content_kind,content_id,title_zh,
     amount_minor,currency,service_sessions,service_billing_mode,
     enabled,rights_approved,delivery_verified,access_restricted)
    VALUES('career_ai_monthly_test',NULL,NULL,'service','career_interview','campus-software',
     '研发模拟面试30天',1299,'CNY',30,'monthly',true,true,true,true)`);
  const monthlyOrder=await createBillingOrder(monthlyBuyer,"career_ai_monthly_test","wechat_native",consent);
  const monthlySnapshot=await db.query<{service_sessions_snapshot:number;service_billing_mode_snapshot:string}>(
    "SELECT service_sessions_snapshot,service_billing_mode_snapshot FROM billing_orders WHERE id=$1",[monthlyOrder.id]);
  assert.equal(monthlySnapshot.rows[0].service_sessions_snapshot,30);
  assert.equal(monthlySnapshot.rows[0].service_billing_mode_snapshot,"monthly");
  await db.query("UPDATE billing_products SET service_sessions=45 WHERE id='career_ai_monthly_test'");
  const monthReceipt={...receipt(monthlyOrder.id,"monthly-paid-one","monthly-tx-one",1299),provider:"wechat_native" as const};
  assert.equal((await settleVerifiedOrder(monthReceipt)).created,true);
  assert.equal((await settleVerifiedOrder(monthReceipt)).created,false);
  const dateRows=await db.query<{billing_mode:string;purchased_sessions:number;valid_from:Date;expires_at:Date}>(
    "SELECT billing_mode,purchased_sessions,valid_from,expires_at FROM billing_career_session_grants WHERE source_order_id=$1",
    [monthlyOrder.id]);
  assert.equal(dateRows.rows[0].billing_mode,"monthly");
  assert.equal(dateRows.rows[0].purchased_sessions,30);
  assert.equal(dateRows.rows[0].expires_at.getTime()-dateRows.rows[0].valid_from.getTime(),30*86400000);
  assert.equal((await getPaidCareerSessionAvailability(monthlyBuyer,profileId)).monthlyRemaining,30);
  const monthSession=await startPaidCareerSession({buyerId:monthlyBuyer,profileId,clientRequestId:crypto.randomUUID()});
  assert.ok(monthSession.sessionId.startsWith("cais_"));
  assert.equal((await getPaidCareerSessionAvailability(monthlyBuyer,profileId)).monthlyRemaining,29);
  // A first AI call that produced no valid answer must restore its single paid quota.
  const failedSession=await startPaidCareerSession({
    buyerId:monthlyBuyer,profileId,clientRequestId:crypto.randomUUID()
  });
  const failedClaim=await claimPaidCareerRound({buyerId:monthlyBuyer,profileId,
    sessionId:failedSession.sessionId,questionId:"cs-project"});
  assert.equal((await getPaidCareerSessionAvailability(monthlyBuyer,profileId)).monthlyRemaining,28);
  assert.equal(await restoreUnservedCareerSession({
    buyerId:monthlyBuyer,profileId,sessionId:failedSession.sessionId
  }),false,"In-flight AI requests must not be refunded");
  assert.equal(await finishPaidCareerRound({sessionId:failedSession.sessionId,
    questionId:"cs-project",claimToken:failedClaim.claimToken,success:false}),true);
  assert.equal(await restoreUnservedCareerSession({
    buyerId:monthlyBuyer,profileId,sessionId:failedSession.sessionId
  }),true,"Entirely unserved first AI session must restore exactly one paid credit");
  assert.equal((await getPaidCareerSessionAvailability(monthlyBuyer,profileId)).monthlyRemaining,29);
  assert.equal(await restoreUnservedCareerSession({
    buyerId:monthlyBuyer,profileId,sessionId:failedSession.sessionId
  }),false,"Repeated restores must be idempotent");
  await assert.rejects(()=>claimPaidCareerRound({
    buyerId:monthlyBuyer,profileId,sessionId:failedSession.sessionId,questionId:"cs-intro"
  }),CareerSessionUnavailable);
  // Early renewal extends the original 30-day term rather than overlapping it.
  const renewalOrder=await createBillingOrder(monthlyBuyer,"career_ai_monthly_test","wechat_native",consent);
  assert.equal((await settleVerifiedOrder({...receipt(renewalOrder.id,"monthly-paid-two","monthly-tx-two",1299),provider:"wechat_native" as const})).created,true);
  const periods=await db.query<{valid_from:Date;expires_at:Date}>(
    "SELECT valid_from,expires_at FROM billing_career_session_grants WHERE payer_parent_id=$1 ORDER BY valid_from",
    [monthlyBuyer]);
  assert.equal(periods.rows.length,2);
  assert.equal(periods.rows[1].valid_from.getTime(),periods.rows[0].expires_at.getTime());
  assert.equal((await getPaidCareerSessionAvailability(monthlyBuyer,profileId)).monthlyRemaining,29);
  // Both modes can be owned together; expiring monthly sessions are used first.
  const oneOffOrder=await createBillingOrder(monthlyBuyer,"career_ai_campus_2","wechat_native",consent);
  const oneOffReceipt={...receipt(oneOffOrder.id,"mixed-mode-paid","mixed-mode-tx",399),provider:"wechat_native" as const};
  await settleVerifiedOrder(oneOffReceipt);
  const combined=await getPaidCareerSessionAvailability(monthlyBuyer,profileId);
  assert.equal(combined.perUseRemaining,10);
  assert.equal(combined.monthlyRemaining,29);
  const combinedSession=await startPaidCareerSession({buyerId:monthlyBuyer,profileId,clientRequestId:crypto.randomUUID()});
  assert.ok(combinedSession.sessionId.startsWith("cais_"));
  const chosen=await getPaidCareerSessionAvailability(monthlyBuyer,profileId);
  assert.equal(chosen.monthlyRemaining,28);
  assert.equal(chosen.perUseRemaining,10);
  await refundVerifiedOrder({...oneOffReceipt,eventId:"mixed-mode-refund"});
  assert.equal((await getPaidCareerSessionAvailability(monthlyBuyer,profileId)).perUseRemaining,0);
  // Test expiry only in isolated fixtures; never mutate real paid customer grants.
  await db.query(`UPDATE billing_career_session_grants
    SET valid_from=now()-interval '31 days',expires_at=now()-interval '1 day'
    WHERE source_order_id=$1`,[monthlyOrder.id]);
  assert.equal((await getPaidCareerSessionAvailability(monthlyBuyer,profileId)).monthlyRemaining,0);
  await assert.rejects(()=>startPaidCareerSession({buyerId:monthlyBuyer,profileId,
    clientRequestId:crypto.randomUUID()}),CareerCreditsRequired);
  // A session started before the end of a term can finish its two-hour window.
  const lastRound=await claimPaidCareerRound({buyerId:monthlyBuyer,profileId,
    sessionId:monthSession.sessionId,questionId:"cs-intro"});
  assert.equal(await finishPaidCareerRound({sessionId:monthSession.sessionId,questionId:"cs-intro",
    claimToken:lastRound.claimToken,success:true}),true);
  assert.equal(await restoreUnservedCareerSession({buyerId:monthlyBuyer,profileId,
    sessionId:monthSession.sessionId}),false,"Successful AI rounds forbid restoring session credits");
  // Admin-issued activation codes: payment attestation, encryption, per-order idempotency.
  const {createAdmin,createSessionToken,SESSION_COOKIE}=await import("../src/lib/auth");
  const admin=createAdmin({username:"commerce-admin-fixture",name:"Commerce Admin Fixture",pin:"fixture-pin-2026"});
  const adminToken=createSessionToken(admin.id);
  process.env.SOCTHINK_ACTIVATION_ISSUANCE_ENABLED="1";
  process.env.SOCTHINK_ACTIVATION_CURRENT_KEY_VERSION="1";
  process.env.SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V1 ||= "11".repeat(32);
  process.env.SOCTHINK_ACTIVATION_LOOKUP_KEY_V1 ||= "22".repeat(32);
  process.env.SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY ||= "33".repeat(32);
  const issueProduct="activation_issue_fixture";
  await db.query("INSERT INTO billing_products(id,tier,period,product_kind,content_kind,content_id,title_zh,amount_minor,currency,enabled,rights_approved,delivery_verified,access_restricted) VALUES($1,NULL,NULL,'item','exam','activation_issue_fixture_content','激活码集成测试',3990,'CNY',true,true,true,true)",[issueProduct]);
  const {POST:issueActivationCode}=await import("../src/app/api/admin/commerce/issue-code/route");
  process.env.SOCTHINK_ACTIVATION_TEST_ENABLED="1";
  const {POST:issueAdminTestCode}=await import("../src/app/api/admin/commerce/issue-test-code/route");
  const issueTestRequest=()=>new NextRequest("http://localhost:3000/api/admin/commerce/issue-test-code",{
    method:"POST",headers:{"content-type":"application/json","origin":"http://localhost:3000",
      "host":"localhost:3000","sec-fetch-site":"same-origin",
      "cookie":SESSION_COOKIE+"="+adminToken+"; "+parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(owner.id)},
    body:JSON.stringify({productId:issueProduct})});
  const issueRequest=(payload:Record<string,unknown>)=>new NextRequest(
    "http://localhost:3000/api/admin/commerce/issue-code",
    {method:"POST",headers:{
      "content-type":"application/json","origin":"http://localhost:3000","host":"localhost:3000",
      "sec-fetch-site":"same-origin","cookie":SESSION_COOKIE+"="+adminToken
    },body:JSON.stringify(payload)});
  const issuePayload={productId:issueProduct,channel:"manual_transfer",externalOrderId:"fixture-order-001",
    paymentEvidence:"fixture-provider-transaction-001",paymentVerified:true};
  const testOrdersBefore=await db.query<{n:string}>("SELECT count(*)::text AS n FROM billing_orders WHERE payer_parent_id=$1 AND product_id=$2",[owner.id,issueProduct]);
  const testIssue=await issueAdminTestCode(issueTestRequest());
  assert.equal(testIssue.status,201);
  const testIssueBody=await testIssue.json() as {ok:boolean;code:string;codeId:string;expiresAt:string};
  assert.equal(testIssueBody.ok,true);
  assert.match(testIssueBody.code,/^[a-f0-9]{32}$/);
  assert.match(testIssueBody.codeId,/^tac_[a-f0-9]{32}$/);
  assert.ok(testIssueBody.expiresAt);
  const {POST:redeemActivation}=await import("../src/app/api/activation/redeem/route");
  const redeemTest=(parentId:string,token:string)=>new NextRequest("http://localhost:3000/api/activation/redeem",{
    method:"POST",headers:{"content-type":"application/json","origin":"http://localhost:3000",
      cookie:parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(parentId)},
    body:JSON.stringify({code:token})});
  const wrongAccountTest=await redeemActivation(redeemTest(stranger.id,testIssueBody.code));
  assert.equal(wrongAccountTest.status,403);
  assert.equal((await wrongAccountTest.json() as {error:string}).error,"TEST_CODE_ACCOUNT_MISMATCH");
  const testRedeem=await redeemActivation(redeemTest(owner.id,testIssueBody.code));
  assert.equal(testRedeem.status,200);
  const testRedeemBody=await testRedeem.json() as {ok:boolean;testMode:boolean;expiresAt:string;orderId:string;alreadyRedeemed:boolean};
  assert.equal(testRedeemBody.ok,true);
  assert.equal(testRedeemBody.testMode,true);
  assert.ok(testRedeemBody.expiresAt);
  assert.match(testRedeemBody.orderId,/^tent_[a-f0-9]{32}$/);
  assert.equal(await hasVerifiedItemEntitlement(owner.id,"exam","activation_issue_fixture_content"),false,
    "temporary test access must not appear as paid ownership");
  assert.equal(await hasTemporaryTestItemEntitlement(owner.id,"exam","activation_issue_fixture_content"),true);
  assert.equal(await canOpenItemExam("activation_issue_fixture_content",owner.id),true);
  assert.equal(await canOpenItemExam("activation_issue_fixture_content",stranger.id),false);
  const testReplay=await redeemActivation(redeemTest(owner.id,testIssueBody.code));
  assert.equal(testReplay.status,200);
  assert.equal((await testReplay.json() as {alreadyRedeemed:boolean}).alreadyRedeemed,true);
  const testOrdersAfter=await db.query<{n:string}>("SELECT count(*)::text AS n FROM billing_orders WHERE payer_parent_id=$1 AND product_id=$2",[owner.id,issueProduct]);
  assert.equal(testOrdersAfter.rows[0].n,testOrdersBefore.rows[0].n,"admin test activation must not create billing orders");
  await db.query("UPDATE billing_test_item_entitlements SET granted_at=now()-interval '61 minutes',expires_at=now()-interval '1 minute' WHERE id=$1",[testRedeemBody.orderId]);
  assert.equal(await hasTemporaryTestItemEntitlement(owner.id,"exam","activation_issue_fixture_content"),false,
    "temporary test entitlement must stop granting access after expiry");
  console.log("ADMIN_TEST_ACTIVATION=PASS (account-bound; no billing order; expires after 60 minutes)");
  // Permanent, zero-revenue gift path: first redemption binds the account.
  process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED="1";
  const {POST:issueGiftCode}=await import("../src/app/api/admin/commerce/issue-gift-code/route");
  const giftIssueRequest=()=>new NextRequest("http://localhost:3000/api/admin/commerce/issue-gift-code",{
    method:"POST",headers:{"content-type":"application/json","origin":"http://localhost:3000",
      "host":"localhost:3000","sec-fetch-site":"same-origin","cookie":SESSION_COOKIE+"="+adminToken},
    body:JSON.stringify({productId:issueProduct})});
  const giftIssue=await issueGiftCode(giftIssueRequest());
  assert.equal(giftIssue.status,201);
  const giftBody=await giftIssue.json() as {ok:boolean;code:string;codeId:string};
  assert.equal(giftBody.ok,true);
  assert.match(giftBody.code,/^[a-f0-9]{32}$/);
  assert.match(giftBody.codeId,/^gac_[a-f0-9]{32}$/);
  const giftOrdersBefore=await db.query<{n:string}>("SELECT count(*)::text AS n FROM billing_orders WHERE payer_parent_id=$1 AND product_id=$2",[owner.id,issueProduct]);
  const giftRedeem=await redeemActivation(redeemTest(owner.id,giftBody.code));
  assert.equal(giftRedeem.status,200);
  const giftRedeemBody=await giftRedeem.json() as {ok:boolean;giftMode:boolean;orderId:string;alreadyRedeemed:boolean};
  assert.equal(giftRedeemBody.ok,true);
  assert.equal(giftRedeemBody.giftMode,true);
  assert.match(giftRedeemBody.orderId,/^gent_[a-f0-9]{32}$/);
  assert.equal(await hasVerifiedItemEntitlement(owner.id,"exam","activation_issue_fixture_content"),false);
  assert.equal(await hasGiftItemEntitlement(owner.id,"exam","activation_issue_fixture_content"),true);
  assert.equal(await canOpenItemExam("activation_issue_fixture_content",owner.id),true);
  assert.equal(await canOpenItemExam("activation_issue_fixture_content",stranger.id),false);
  const wrongGiftAccount=await redeemActivation(redeemTest(stranger.id,giftBody.code));
  assert.equal(wrongGiftAccount.status,403);
  assert.equal((await wrongGiftAccount.json() as {error:string}).error,"GIFT_CODE_ACCOUNT_MISMATCH");
  process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED="0";
  assert.equal(await canOpenItemExam("activation_issue_fixture_content",owner.id),true,"pausing new gift codes must not revoke existing access");
  process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED="1";
  const giftReplay=await redeemActivation(redeemTest(owner.id,giftBody.code));
  assert.equal(giftReplay.status,200);
  assert.equal((await giftReplay.json() as {alreadyRedeemed:boolean}).alreadyRedeemed,true);
  const giftOrdersAfter=await db.query<{n:string}>("SELECT count(*)::text AS n FROM billing_orders WHERE payer_parent_id=$1 AND product_id=$2",[owner.id,issueProduct]);
  assert.equal(giftOrdersAfter.rows[0].n,giftOrdersBefore.rows[0].n,"gift redemption must not create revenue orders");
  process.env.SOCTHINK_ACTIVATION_REVOCATION_ENABLED="1";
  const {POST:revokeGift}=await import("../src/app/api/admin/commerce/revoke-gift-code/route");
  const giftRevokeRequest=(reason:string)=>new NextRequest("http://localhost:3000/api/admin/commerce/revoke-gift-code",{
    method:"POST",headers:{"content-type":"application/json","origin":"http://localhost:3000",
      "host":"localhost:3000","sec-fetch-site":"same-origin","cookie":SESSION_COOKIE+"="+adminToken},
    body:JSON.stringify({codeId:giftBody.codeId,reason})});
  assert.equal((await revokeGift(giftRevokeRequest("test gift revoke"))).status,200);
  assert.equal(await hasGiftItemEntitlement(owner.id,"exam","activation_issue_fixture_content"),false);
  const revokedGift=await redeemActivation(redeemTest(owner.id,giftBody.code));
  assert.equal(revokedGift.status,410);
  assert.equal((await revokedGift.json() as {error:string}).error,"CODE_REVOKED");
  assert.equal((await revokeGift(giftRevokeRequest("test gift revoke"))).status,200);
  await db.query("DELETE FROM billing_gift_item_entitlements WHERE source_gift_code_id=$1",[giftBody.codeId]);
  await db.query("DELETE FROM commerce_activation_gift_codes WHERE id=$1",[giftBody.codeId]);
  // Simultaneous first redemption by two different authenticated accounts.
  const raceIssue=await issueGiftCode(giftIssueRequest());
  assert.equal(raceIssue.status,201);
  const raceCode=await raceIssue.json() as {code:string;codeId:string};
  const competing=await Promise.all([owner.id,stranger.id].map(id=>redeemActivation(redeemTest(id,raceCode.code))));
  assert.deepEqual(competing.map(r=>r.status).sort(),[200,403]);
  const winner=competing[0].status===200?owner.id:stranger.id;
  const raceRows=await db.query<{payer_parent_id:string}>("SELECT payer_parent_id FROM billing_gift_item_entitlements WHERE source_gift_code_id=$1",[raceCode.codeId]);
  assert.deepEqual(raceRows.rows,[{payer_parent_id:winner}]);
  await db.query("DELETE FROM billing_gift_item_entitlements WHERE source_gift_code_id=$1",[raceCode.codeId]);
  await db.query("DELETE FROM commerce_activation_gift_codes WHERE id=$1",[raceCode.codeId]);
  console.log("ADMIN_GIFT_ACTIVATION=PASS (first-account-binding; concurrent-single-winner; permanent; replay-safe; no revenue; revocable)");
  const firstIssue=await issueActivationCode(issueRequest(issuePayload));
  assert.equal(firstIssue.status,201);
  const firstBody=await firstIssue.json() as {code:string;codeId:string;replayed:boolean};
  assert.match(firstBody.code,/^[a-f0-9]{32}$/);
  // Administrator order lookup must use the Rust ledger and omit plaintext secrets.
  const {POST:lookupActivation}=await import("../src/app/api/admin/commerce/lookup-activation/route");
  const lookupRequest=(lookup:string)=>new NextRequest(
    "http://localhost:3000/api/admin/commerce/lookup-activation",
    {method:"POST",headers:{"content-type":"application/json","origin":"http://localhost:3000",
      "host":"localhost:3000","sec-fetch-site":"same-origin","cookie":SESSION_COOKIE+"="+adminToken},
      body:JSON.stringify({lookup})});
  const lookedUp=await lookupActivation(lookupRequest("fixture-order-001"));
  assert.equal(lookedUp.status,200);
  const lookupBody=await lookedUp.json() as {ok:boolean;items:Array<Record<string,unknown>>};
  assert.equal(lookupBody.ok,true);
  assert.equal(lookupBody.items.length,1);
  assert.equal(lookupBody.items[0].codeId,firstBody.codeId);
  assert.equal(lookupBody.items[0].externalOrderId,"fixture-order-001");
  assert.equal(lookupBody.items[0].state,"issued");
  assert.equal("code" in lookupBody.items[0],false,"lookup must never expose plaintext activation codes");
  assert.equal("parentId" in lookupBody.items[0],false,"lookup must not expose buyer account identifiers");
  const lookupAudit=await db.query<{actor_id:string;resource_key:string}>(
    "SELECT actor_id,resource_key FROM billing_access_audit WHERE capability='commerce.activation.lookup' ORDER BY id DESC LIMIT 1");
  assert.equal(lookupAudit.rows[0].actor_id,admin.id);
  assert.match(lookupAudit.rows[0].resource_key,/^sha256:/);
  assert.equal(lookupAudit.rows[0].resource_key.includes("fixture-order-001"),false);
  const missingLookup=await lookupActivation(lookupRequest("missing-order-999"));
  assert.equal(missingLookup.status,200);
  assert.equal(((await missingLookup.json()) as {items:unknown[]}).items.length,0);
  assert.equal(firstBody.replayed,false);
  const secondIssue=await issueActivationCode(issueRequest(issuePayload));
  assert.equal(secondIssue.status,200);
  const secondBody=await secondIssue.json() as {code:string;codeId:string;replayed:boolean};
  assert.equal(secondBody.code,firstBody.code);
  assert.equal(secondBody.codeId,firstBody.codeId);
  assert.equal(secondBody.replayed,true);
  const sealedRow=await db.query<{sealed_code:Buffer;lookup_digest:Buffer;key_version:number}>(
    "SELECT sealed_code,lookup_digest,key_version FROM commerce_activation_codes WHERE id=$1",[firstBody.codeId]);
  assert.equal(sealedRow.rows[0].sealed_code.length,60);
  assert.equal(sealedRow.rows[0].key_version,1);
  assert.ok(!sealedRow.rows[0].sealed_code.includes(Buffer.from(firstBody.code)));
  const {recoverActivationCode}=await import("../src/lib/activation-vault");
  assert.equal(recoverActivationCode(firstBody.codeId,1,sealedRow.rows[0].sealed_code,sealedRow.rows[0].lookup_digest),firstBody.code);
  const mismatch=await issueActivationCode(issueRequest({...issuePayload,productId:"different_product"}));
  assert.equal(mismatch.status,409);
  const missingEvidence=await issueActivationCode(issueRequest({...issuePayload,paymentEvidence:"",externalOrderId:"fixture-order-002"}));
  assert.equal(missingEvidence.status,400);
  // Complete the buyer activation and verified-refund revocation path on the same ledger.
  process.env.SOCTHINK_ACTIVATION_REDEMPTION_ENABLED="1";
  const redeemRequest=(parentId:string)=>new NextRequest("http://localhost:3000/api/activation/redeem",{
    method:"POST",headers:{"content-type":"application/json","origin":"http://localhost:3000",
      cookie:parentAuth.PARENT_SESSION_COOKIE+"="+parentAuth.createParentSessionToken(parentId)},
    body:JSON.stringify({code:firstBody.code})});
  const redeemed=await redeemActivation(redeemRequest(owner.id));
  assert.equal(redeemed.status,200);
  const redeemedBody=await redeemed.json() as {orderId:string;alreadyRedeemed?:boolean};
  assert.ok(redeemedBody.orderId);
  const replayRedeem=await redeemActivation(redeemRequest(owner.id));
  assert.equal(replayRedeem.status,200);
  assert.equal((await replayRedeem.json() as {alreadyRedeemed?:boolean}).alreadyRedeemed,true);
  const crossAccount=await redeemActivation(redeemRequest(stranger.id));
  assert.equal(crossAccount.status,409);
  process.env.SOCTHINK_ACTIVATION_REVOCATION_ENABLED="1";
  const {POST:revokeActivation}=await import("../src/app/api/admin/commerce/revoke-code/route");
  const revokeRequest=(payload:Record<string,unknown>)=>new NextRequest(
    "http://localhost:3000/api/admin/commerce/revoke-code",
    {method:"POST",headers:{"content-type":"application/json","origin":"http://localhost:3000",
      "host":"localhost:3000","sec-fetch-site":"same-origin","cookie":SESSION_COOKIE+"="+adminToken},
      body:JSON.stringify(payload)});
  const revoked=await revokeActivation(revokeRequest({codeId:firstBody.codeId,externalOrderId:"fixture-order-001",
    refundVerified:true,refundEvidence:"fixture-provider-refund-001"}));
  assert.equal(revoked.status,200);
  const rightsAfterRefund=await db.query<{state:string;revoked:boolean}>(
    "SELECT o.state,e.revoked_at IS NOT NULL AS revoked FROM billing_orders o JOIN billing_item_entitlements e ON e.source_order_id=o.id WHERE o.id=$1",
    [redeemedBody.orderId]);
  assert.equal(rightsAfterRefund.rows[0].state,"refunded");
  assert.equal(rightsAfterRefund.rows[0].revoked,true);
  assert.equal((await revokeActivation(revokeRequest({codeId:firstBody.codeId,externalOrderId:"fixture-order-001",
    refundVerified:true,refundEvidence:"fixture-provider-refund-001"}))).status,200);
  assert.equal((await revokeActivation(revokeRequest({codeId:firstBody.codeId,externalOrderId:"wrong-order-id",
    refundVerified:true,refundEvidence:"fixture-provider-refund-001"}))).status,409);
  assert.equal((await issueActivationCode(issueRequest(issuePayload))).status,409);
  await db.query("DELETE FROM billing_test_item_entitlements WHERE source_test_code_id=$1",[testIssueBody.codeId]);
  await db.query("DELETE FROM commerce_activation_test_codes WHERE id=$1",[testIssueBody.codeId]);
  await db.query("DELETE FROM billing_item_entitlements WHERE source_order_id=$1",[redeemedBody.orderId]);
  await db.query("DELETE FROM commerce_activation_codes WHERE id=$1",[firstBody.codeId]);
  await db.query("DELETE FROM commerce_activation_batches WHERE external_order_id='fixture-order-001'");
  await db.query("DELETE FROM billing_orders WHERE id=$1",[redeemedBody.orderId]);
  await db.query("DELETE FROM billing_products WHERE id=$1",[issueProduct]);
  fs.rmSync(userdir,{recursive:true,force:true});
  console.log("ACTIVATION_ISSUANCE=PASS admin-session payment-attestation encrypted-at-rest order-idempotency replay-rejection");
  console.log("CAREER_MONTHLY_AND_PER_USE=PASS two modes, 30-day term, quota, early renewal, expiry and active-session finish");
  console.log("CAREER_PAID_SESSIONS=PASS settled-only; immutable-quantity; 4-way-concurrency; idempotency; single-round; retry; cross-owner; refund-revoke");
  console.log("BILLING_LEDGER_PASS order-payment, renewal, refund, owner isolation, 4-way quota concurrency, idempotency");
}
run().then(()=>closeBillingPoolForTests()).catch(async e=>{
  console.error("BILLING_LEDGER_FAIL",e);await closeBillingPoolForTests();process.exitCode=1;
});
