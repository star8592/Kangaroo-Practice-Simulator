import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const doc=readFileSync('docs/commerce/XHS_VIRTUAL_COUPON_V1.md','utf8');
for(const api of [
  'common.getCategories','common.getDeliveryRule','product.createItemAndSku',
  'order.couponDelivery','order.couponList','order.couponVerify',
  'msg_fulfillment_coupon_status_change','msg_fulfillment_soon_cancel',
  'afterSale.getAfterSaleInfo','afterSale.auditReturns'
]) assert.ok(doc.includes(api),`missing platform contract: ${api}`);

for(const invariant of [
  'VIRTUAL_COUPON','idempotentId','delivery_pending','reconciliation_required',
  'billing_orders','redapp','未核销','不得','virtualCategoryTypes',
  'DELIVERY_ONLY','DELIVERY_THEN_REDEEM','数学训练/教育软件激活权益'
]) assert.ok(doc.includes(invariant),`missing safety/eligibility invariant: ${invariant}`);

assert.match(doc,/不得.*推定|不能从 API 存在推定/);
assert.ok(doc.includes('不伪造核销'), 'must prohibit fabricated redemption');
assert.ok(doc.includes('小红书渠道保持 `disabled`'), 'XHS must remain disabled before merchant eligibility evidence');
assert.ok(doc.includes('商家后台目标店铺的末级类目截图/导出'), 'merchant category evidence must be required');
console.log('XHS_VIRTUAL_COUPON_CONTRACT=PASS API_surface category_gate merchant_evidence idempotency refund_reconciliation redapp_scope_separation');
