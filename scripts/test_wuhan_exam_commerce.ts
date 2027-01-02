import assert from "node:assert/strict";
import fs from "node:fs";
import {WUHAN_EXAM_PRODUCT_ID,WUHAN_EXAM_CONTENT_ID,WUHAN_EXAM_PRICE_MINOR,WUHAN_EXAM_TITLE,
 isWuhanExamReserved,wuhanProductSaleReady,isWuhanFreeFullEntry,WUHAN_FREE_FULL_SIMULATOR,wuhanInventoryCycleOpen} from "../src/lib/wuhan-exam-commerce";
const product={product_kind:"item",content_kind:"exam",content_id:WUHAN_EXAM_CONTENT_ID,
 amount_minor:WUHAN_EXAM_PRICE_MINOR,currency:"CNY",title_zh:WUHAN_EXAM_TITLE,
 rights_approved:true,delivery_verified:true,access_restricted:true};
const enabled={SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED:"1"};
const globalItemsOnly={SOCTHINK_ITEM_ACCESS_ENFORCED:"1"};
assert.equal(wuhanProductSaleReady(WUHAN_EXAM_PRODUCT_ID,product,{}),false);
assert.equal(wuhanProductSaleReady(WUHAN_EXAM_PRODUCT_ID,product,enabled),true);
const fullTrial="https://socthink.cn"+WUHAN_FREE_FULL_SIMULATOR;
assert.equal(isWuhanFreeFullEntry(fullTrial,{}),false,"public full trial must remain disabled by default");
assert.equal(isWuhanFreeFullEntry(fullTrial,{SOCTHINK_WUHAN_FULL_TRIAL_ENABLED:"1"}),true);
for(const bad of [
  fullTrial+"&extra=1",
  fullTrial.replace("set=WH01","set=WH02"),
  fullTrial.replace("mode=simulation","mode=practice"),
  fullTrial.replace("access=full-trial","access=full-trial&access=full-trial"),
  fullTrial.replace("/exam-simulator?","/exam-trial-wuhan?"),
]) assert.equal(isWuhanFreeFullEntry(bad,{SOCTHINK_WUHAN_FULL_TRIAL_ENABLED:"1"}),false,bad);
assert.equal(wuhanProductSaleReady(WUHAN_EXAM_PRODUCT_ID,product,globalItemsOnly),false,
  "global item-sales switch must not enable the Wuhan SKU by itself");
const activation=fs.readFileSync("ops/payment/activate_wuhan_exam_buyout.sql","utf8");
assert.ok(activation.includes("WUHAN_BUYOUT_DRAFT_SKU_MISSING_OR_MISMATCHED") &&
  activation.includes("WUHAN_BUYOUT_ACTIVATION_POSTCHECK_FAILED"),
  "production activation must verify the exact SKU before and after the write");
assert.ok(activation.includes("enabled=true") && activation.includes("rights_approved=true") &&
  activation.includes("delivery_verified=true") && activation.includes("access_restricted=true"),
  "activation must approve exact product rights/delivery while retaining item-level access control");
const seed=fs.readFileSync("ops/payment/seed_wuhan_exam_buyout_draft.sql","utf8");
assert.ok(seed.includes("3990,'CNY',false,false,false,true)"),
  "draft SKU must be disabled and access-restricted until rights/delivery are explicitly verified");
assert.ok(seed.includes("ON CONFLICT(id) DO NOTHING"), "draft seed must preserve an existing product row");
const nginx=fs.readFileSync("ops/payment/wuhan_exam_entry_nginx.conf.candidate","utf8");
assert.ok(nginx.includes("error_page 401 403 = @socthink_wuhan_buyout_redirect;"),
  "unpaid Wuhan access must issue an explicit external redirect");
assert.ok(nginx.includes("location @socthink_wuhan_buyout_redirect") &&
  nginx.includes("return 302 /assessments/english-speaking/wuhan-buyout;"),
  "buyout redirect must carry a Location header rather than an internal 302 body");
const checkout=fs.readFileSync("src/app/api/payments/wechat/checkout/route.ts","utf8");
assert.ok(checkout.includes('(!wuhanReserved && process.env.SOCTHINK_ITEM_ACCESS_ENFORCED!=="1")'),
  "Wuhan checkout must bypass only the global item flag after exact Wuhan-specific approval");
assert.equal(wuhanProductSaleReady("foreign_sku",product,enabled),false);
for(const [field,value] of Object.entries({product_kind:"service",content_kind:"resource",content_id:"other",
 amount_minor:1,currency:"USD",title_zh:"other",rights_approved:false,delivery_verified:false,access_restricted:false})){
 assert.equal(wuhanProductSaleReady(WUHAN_EXAM_PRODUCT_ID,{...product,[field]:value},enabled),false,field);
}
assert.equal(isWuhanExamReserved("foreign_sku",WUHAN_EXAM_CONTENT_ID),true);
assert.equal(isWuhanExamReserved(WUHAN_EXAM_PRODUCT_ID,"foreign_content"),true);
assert.equal(isWuhanExamReserved("another_sku","another_exam"),false);
console.log("Wuhan buyout: exact SKU, price, rights, delivery, access and disabled-default checks passed");

const cycle={SOCTHINK_WUHAN_2027_CARD_ACCESS_END:"2027-07-01T00:00:00+08:00"};
assert.equal(wuhanInventoryCycleOpen({},0),true);
assert.equal(wuhanInventoryCycleOpen(cycle,Date.parse("2027-06-30T23:59:59+08:00")),true);
assert.equal(wuhanInventoryCycleOpen(cycle,Date.parse(cycle.SOCTHINK_WUHAN_2027_CARD_ACCESS_END)),false);
assert.equal(wuhanInventoryCycleOpen({SOCTHINK_WUHAN_2027_CARD_ACCESS_END:"invalid"}),false);
console.log("Wuhan inventory cycle configuration checks passed");
