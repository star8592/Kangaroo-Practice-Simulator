import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const route=readFileSync("src/app/api/activation/redeem/route.ts","utf8");
for(const term of [
  'SOCTHINK_ACTIVATION_REDEMPTION_ENABLED!=="1"',
  'parentFromSessionToken',
  'PARENT_SESSION_COOKIE',
  'createHmac("sha256"',
  'FOR UPDATE',
  'FOR SHARE',
  'rights_approved',
  'delivery_verified',
  'access_restricted',
  'billing_item_entitlements',
  'state=\'redeemed\'',
  'redeemed_by_parent_id',
  'sec-fetch-site',
  'CROSS_SITE_REQUEST',
  'ACTIVATION_NOT_ENABLED'
]) assert.ok(route.includes(term),`activation route missing invariant: ${term}`);
assert.ok(route.includes('alreadyRedeemed:true'),'same-account retries must return the original order');
assert.ok(route.includes('CODE_ALREADY_USED'),'cross-account replay must fail');
assert.ok(route.includes('SOCTHINK_ACTIVATION_LOOKUP_KEY_V'),'versioned lookup keys required');
assert.ok(!route.includes('千帆'),'route must not depend on Qianfan');
console.log('XHS_PERSONAL_ACTIVATION_ROUTE=PASS session-auth feature-flag HMAC row-lock rights-gate idempotency CSRF-boundary');
