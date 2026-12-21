-- Key Question is a product-scoped monthly membership, not global PLUS/PRO.
-- It reuses the single verified WeChat order ledger and leaves existing SKUs untouched.
-- No SKU is inserted or enabled by this migration.
BEGIN;

ALTER TABLE billing_orders
  ADD COLUMN IF NOT EXISTS membership_period_snapshot text;

ALTER TABLE billing_products DROP CONSTRAINT IF EXISTS billing_products_shape_check;
ALTER TABLE billing_products ADD CONSTRAINT billing_products_shape_check CHECK (
  (product_kind='subscription' AND tier IN ('plus','pro')
    AND period IN ('month','year') AND content_kind IS NULL AND content_id IS NULL
    AND service_sessions IS NULL AND service_billing_mode IS NULL
    AND organization_seats IS NULL AND organization_days IS NULL)
  OR
  (product_kind='item' AND tier IS NULL AND period IS NULL
    AND service_sessions IS NULL AND service_billing_mode IS NULL
    AND organization_seats IS NULL AND organization_days IS NULL
    AND content_kind IN ('exam','resource','report')
    AND content_id IS NOT NULL AND length(content_id) BETWEEN 1 AND 200
    AND title_zh IS NOT NULL AND length(trim(title_zh)) BETWEEN 2 AND 120)
  OR
  (product_kind='service' AND tier IS NULL AND period IS NULL
    AND content_kind='career_interview'
    AND content_id IN ('campus-software','social-procurement')
    AND service_billing_mode IN ('per_use','monthly')
    AND ((service_billing_mode='per_use' AND service_sessions BETWEEN 1 AND 20)
      OR (service_billing_mode='monthly' AND service_sessions BETWEEN 1 AND 60))
    AND organization_seats IS NULL AND organization_days IS NULL
    AND amount_minor>0 AND currency='CNY'
    AND title_zh IS NOT NULL AND length(trim(title_zh)) BETWEEN 2 AND 120)
  OR
  (product_kind='organization' AND tier IS NULL AND period IS NULL
    AND content_kind='vocab_seats' AND content_id='vocabulary'
    AND service_sessions IS NULL AND service_billing_mode IS NULL
    AND organization_seats BETWEEN 1 AND 10000
    AND organization_days BETWEEN 1 AND 366
    AND amount_minor>0 AND currency='CNY'
    AND title_zh IS NOT NULL AND length(trim(title_zh)) BETWEEN 2 AND 120)
  OR
  (product_kind='membership' AND tier IS NULL AND period='month'
    AND content_kind='key_question' AND content_id='key-question'
    AND service_sessions IS NULL AND service_billing_mode IS NULL
    AND organization_seats IS NULL AND organization_days IS NULL
    AND amount_minor>0 AND currency='CNY'
    AND rights_approved=true AND delivery_verified=true AND access_restricted=true
    AND title_zh IS NOT NULL AND length(trim(title_zh)) BETWEEN 2 AND 120)
);

ALTER TABLE billing_orders DROP CONSTRAINT IF EXISTS billing_orders_item_shape_check;
ALTER TABLE billing_orders ADD CONSTRAINT billing_orders_item_shape_check CHECK (
  (product_kind='subscription' AND content_kind IS NULL AND content_id IS NULL
    AND service_sessions_snapshot IS NULL AND service_billing_mode_snapshot IS NULL
    AND organization_id IS NULL AND organization_seats_snapshot IS NULL
    AND organization_days_snapshot IS NULL AND membership_period_snapshot IS NULL)
  OR
  (product_kind='item' AND content_kind IN ('exam','resource','report')
    AND content_id IS NOT NULL AND length(content_id) BETWEEN 1 AND 200
    AND service_sessions_snapshot IS NULL AND service_billing_mode_snapshot IS NULL
    AND organization_id IS NULL AND organization_seats_snapshot IS NULL
    AND organization_days_snapshot IS NULL AND membership_period_snapshot IS NULL)
  OR
  (product_kind='service' AND content_kind='career_interview'
    AND content_id IN ('campus-software','social-procurement')
    AND service_billing_mode_snapshot IN ('per_use','monthly')
    AND ((service_billing_mode_snapshot='per_use' AND service_sessions_snapshot BETWEEN 1 AND 20)
      OR (service_billing_mode_snapshot='monthly' AND service_sessions_snapshot BETWEEN 1 AND 60))
    AND organization_id IS NULL AND organization_seats_snapshot IS NULL
    AND organization_days_snapshot IS NULL AND membership_period_snapshot IS NULL)
  OR
  (product_kind='organization' AND content_kind='vocab_seats' AND content_id='vocabulary'
    AND service_sessions_snapshot IS NULL AND service_billing_mode_snapshot IS NULL
    AND organization_id IS NOT NULL AND organization_seats_snapshot BETWEEN 1 AND 10000
    AND organization_days_snapshot BETWEEN 1 AND 366 AND membership_period_snapshot IS NULL)
  OR
  (product_kind='membership' AND content_kind='key_question' AND content_id='key-question'
    AND service_sessions_snapshot IS NULL AND service_billing_mode_snapshot IS NULL
    AND organization_id IS NULL AND organization_seats_snapshot IS NULL
    AND organization_days_snapshot IS NULL AND membership_period_snapshot='month')
);

CREATE TABLE IF NOT EXISTS billing_key_question_entitlements (
  source_order_id text PRIMARY KEY REFERENCES billing_orders(id),
  payer_parent_id text NOT NULL,
  valid_from timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(valid_until>valid_from)
);
CREATE INDEX IF NOT EXISTS billing_key_question_active_idx
  ON billing_key_question_entitlements(payer_parent_id,valid_until DESC)
  WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS billing_key_question_active_sku_once
  ON billing_products(content_kind,content_id,period)
  WHERE product_kind='membership' AND enabled=true;
CREATE UNIQUE INDEX IF NOT EXISTS billing_key_question_pending_once
  ON billing_orders(payer_parent_id,product_id)
  WHERE product_kind='membership' AND state='pending';

DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='socthink_billing') THEN
    GRANT SELECT, INSERT, UPDATE ON billing_key_question_entitlements TO socthink_billing;
  END IF;
END $$;
COMMIT;
