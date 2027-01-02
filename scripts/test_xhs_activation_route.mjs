import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const route=readFileSync("src/app/api/activation/redeem/route.ts","utf8");
for(const term of [
  '(process.env.SOCTHINK_ACTIVATION_REDEMPTION_ENABLED!=="1"&&',
  'SOCTHINK_ACTIVATION_TEST_ENABLED!=="1"&&process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED!=="1")',
  'parentFromSessionToken',
  'PARENT_SESSION_COOKIE',
  'proxyCommerceRust',
  'CROSS_SITE_REQUEST',
  'ACTIVATION_NOT_ENABLED'
]) assert.ok(route.includes(term),`activation gateway missing invariant: ${term}`);
for(const forbidden of ['billingPool','client.query','createHmac','FOR UPDATE','billing_item_entitlements'])
  assert.ok(!route.includes(forbidden),`activation gateway must delegate domain work to Rust: ${forbidden}`);

const issueRoute=readFileSync("src/app/api/admin/commerce/issue-code/route.ts","utf8");
for(const term of [
  'platformAdminPrincipal(req.cookies)','sameOriginMutation(req)',
  'SOCTHINK_ACTIVATION_ISSUANCE_ENABLED!=="1"','paymentVerified!==true',
  'paymentEvidence','proxyCommerceRust'
]) assert.ok(issueRoute.includes(term),`issue-code gateway missing invariant: ${term}`);
const testIssueRoute=readFileSync("src/app/api/admin/commerce/issue-test-code/route.ts","utf8");
for(const term of ['SOCTHINK_ACTIVATION_TEST_ENABLED!=="1"','platformAdminPrincipal(req.cookies)',
  'parentFromSessionToken','PARENT_SESSION_COOKIE','PARENT_WECHAT_VERIFICATION_REQUIRED','sameOriginMutation(req)','testParentId:parent.id','proxyCommerceRust'])
  assert.ok(testIssueRoute.includes(term),`admin test-code route missing security invariant: ${term}`);
assert.ok(!testIssueRoute.includes('paymentVerified'), 'test-code route must not pretend to verify payment');
const revokeRoute=readFileSync("src/app/api/admin/commerce/revoke-code/route.ts","utf8");
const lookupRoute=readFileSync("src/app/api/admin/commerce/lookup-activation/route.ts","utf8");
for(const term of ['platformAdminPrincipal(req.cookies)','sameOriginMutation(req)','lookup.length>200','proxyCommerceRust'])
  assert.ok(lookupRoute.includes(term),`lookup route missing admin/security invariant: ${term}`);
const rustApi=readFileSync("backend/socthink-core/src/commerce_api.rs","utf8");
assert.ok(rustApi.includes('/internal/commerce/lookup-activation'), 'Rust API must expose signed admin lookup');
assert.ok(rustApi.includes('/internal/commerce/issue-test-code'), 'Rust API must expose signed admin test issuance');
assert.ok(rustApi.includes('test_enabled'), 'Rust test-code feature must be independently gated');
const rustStore=readFileSync("backend/socthink-core/src/commerce_store.rs","utf8");
assert.ok(rustStore.includes('external_order_id.as_deref() != Some(expected_external_order_id)'), 'revocation must bind to the exact original external order');
assert.ok(rustStore.includes('refund_evidence={reason}'), 'refund evidence must be retained in the audit record');
assert.ok(rustStore.includes("commerce.activation.lookup"), 'admin lookup must be audited');
assert.ok(rustStore.includes("commerce.activation.test.issue"), 'admin test issuance must be audited');
assert.ok(rustStore.includes("billing_test_item_entitlements"), 'test redemption must use isolated temporary entitlements');
assert.ok(rustStore.includes('sha256:{lookup_digest}'), 'raw order identifiers must not be copied into lookup audit resource keys');
assert.ok(rustStore.includes('lookup must not expose buyer account identifiers'), 'lookup must not expose buyer account identifiers');
for(const term of [
  'platformAdminPrincipal(req.cookies)','sameOriginMutation(req)',
  'SOCTHINK_ACTIVATION_REVOCATION_ENABLED!=="1"','refundVerified!==true','externalOrderId.length>200',
  'refundEvidence','externalOrderId','proxyCommerceRust'
]) assert.ok(revokeRoute.includes(term),`revoke-code gateway missing invariant: ${term}`);
for(const [file,source] of [
  ["issue-code",issueRoute],["revoke-code",revokeRoute]
]) for(const forbidden of ['billingPool','client.query','createCipheriv','createHmac','FOR UPDATE'])
  assert.ok(!source.includes(forbidden),`${file} gateway must not own business logic: ${forbidden}`);

const proxy=readFileSync("src/lib/commerce-rust-proxy.ts","utf8");
for(const term of ['createHmac("sha256"','x-socthink-timestamp','x-socthink-signature',
  '127.0.0.1:37872','AbortSignal.timeout','/internal/commerce/'])
  assert.ok(proxy.includes(term),`Rust proxy missing security invariant: ${term}`);
console.log("XHS_COMMERCE_GATEWAYS=PASS signed-session admin-gate same-origin HMAC-loopback Rust-proxy no-Node-DB");

const activationUi=readFileSync("src/app/activation/activation-form.tsx","utf8");
assert.ok(activationUi.includes('result.error||result.code'),"buyer activation UI must consume the Rust gateway error field");
for(const code of ["PRODUCT_NOT_APPROVED_FOR_SALE","COMMERCE_CRYPTO_UNAVAILABLE","COMMERCE_DATABASE_UNAVAILABLE","REDEMPTION_NOT_ENABLED"])
  assert.ok(activationUi.includes(code),`buyer activation UI must map backend error ${code}`);
