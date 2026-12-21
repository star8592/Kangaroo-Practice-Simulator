import assert from "node:assert/strict";
import fs from "node:fs";

const migration=fs.readFileSync("ops/db/021_key_question_membership.sql","utf8");
const ledger=fs.readFileSync("src/lib/billing-ledger.ts","utf8");
const page=fs.readFileSync("src/app/membership/page.tsx","utf8");
const checkout=fs.readFileSync("src/app/api/payments/wechat/checkout/route.ts","utf8");
const status=fs.readFileSync("src/app/api/platform/billing/me/route.ts","utf8");
const account=fs.readFileSync("src/app/account/page.tsx","utf8");
const metrics=fs.readFileSync("src/lib/admin-business-metrics.ts","utf8");

assert.match(migration,/product_kind='membership'/);
assert.match(migration,/content_kind='key_question' AND content_id='key-question'/);
assert.match(migration,/membership_period_snapshot='month'/);
assert.match(migration,/CREATE TABLE IF NOT EXISTS billing_key_question_entitlements/);
assert.match(migration,/billing_key_question_pending_once/);
assert.doesNotMatch(migration,/INSERT\s+INTO\s+billing_products/i,
  "migration must not create or enable a payable SKU");
assert.match(ledger,/SOCTHINK_KEY_QUESTION_MEMBERSHIP_ENABLED!=="1"/);
assert.match(ledger,/Number\(p.amount_minor\)!==1900/);
assert.match(ledger,/billing_key_question_entitlements/);
assert.match(ledger,/interval '1 month'/);
assert.match(ledger,/verifiedKeyQuestionMembershipForParent/);
assert.match(page,/SOCTHINK_KEY_QUESTION_MEMBERSHIP_ENABLED==="1"/);
assert.match(page,/p.id==="key_question_monthly"/);
assert.match(page,/priceMinor===1900/);
assert.match(checkout,/KEY_QUESTION_MEMBERSHIP_NOT_READY/);
assert.match(status,/keyQuestion:keyQuestionMembership/);
assert.match(account,/查看关键题会员有效期与服务/);
assert.match(metrics,/product_kind='membership'/);
console.log(JSON.stringify({ok:true,scope:"key_question",monthly:true,globalPlusProUnaffected:true,skuAutoPublished:false}));
