import assert from "node:assert/strict";
import fs from "node:fs";
import {WUHAN_EXAM_PRODUCT_ID,WUHAN_EXAM_CONTENT_ID,WUHAN_EXAM_PRICE_MINOR,WUHAN_EXAM_TITLE,
 isWuhanExamReserved,wuhanProductSaleReady} from "../src/lib/wuhan-exam-commerce";
const product={product_kind:"item",content_kind:"exam",content_id:WUHAN_EXAM_CONTENT_ID,
 amount_minor:WUHAN_EXAM_PRICE_MINOR,currency:"CNY",title_zh:WUHAN_EXAM_TITLE,
 rights_approved:true,delivery_verified:true,access_restricted:true};
const enabled={SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED:"1"};
const globalItemsOnly={SOCTHINK_ITEM_ACCESS_ENFORCED:"1"};
assert.equal(wuhanProductSaleReady(WUHAN_EXAM_PRODUCT_ID,product,{}),false);
assert.equal(wuhanProductSaleReady(WUHAN_EXAM_PRODUCT_ID,product,enabled),true);
assert.equal(wuhanProductSaleReady(WUHAN_EXAM_PRODUCT_ID,product,globalItemsOnly),false,
  "global item-sales switch must not enable the Wuhan SKU by itself");
const seed=fs.readFileSync("ops/payment/seed_wuhan_exam_buyout_draft.sql","utf8");
assert.ok(seed.includes("3990,'CNY',false,false,false,true)"),
  "draft SKU must be disabled and access-restricted until rights/delivery are explicitly verified");
assert.ok(seed.includes("ON CONFLICT(id) DO NOTHING"), "draft seed must preserve an existing product row");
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
