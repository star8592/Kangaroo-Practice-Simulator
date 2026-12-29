import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const doc=readFileSync('docs/commerce/XHS_VIRTUAL_COUPON_V1.md','utf8');
for(const api of ['common.getCategories','common.getDeliveryRule','product.createItemAndSku','order.couponDelivery','order.couponList','order.couponVerify','msg_fulfillment_coupon_status_change','msg_fulfillment_soon_cancel','afterSale.getAfterSaleInfo','afterSale.auditReturns']) assert.ok(doc.includes(api),`missing platform contract: ${api}`);
for(const invariant of ['VIRTUAL_COUPON','idempotentId','delivery_pending','reconciliation_required','billing_orders','redapp','未核销','不得']) assert.ok(doc.includes(invariant),`missing safety invariant: ${invariant}`);
assert.match(doc,/不得.*推定|不能从 API 存在推定/);
assert.ok(doc.includes('不伪造核销'), 'must prohibit fabricated redemption');
console.log('XHS_VIRTUAL_COUPON_CONTRACT=PASS API_surface category_gate idempotency refund_reconciliation redapp_scope_separation');
