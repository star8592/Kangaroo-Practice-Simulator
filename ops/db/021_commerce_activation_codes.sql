BEGIN;
CREATE TABLE IF NOT EXISTS commerce_activation_batches (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES billing_products(id),
  channel text NOT NULL CHECK (length(trim(channel)) > 0),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 5000),
  created_by text NOT NULL CHECK (length(trim(created_by)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS commerce_activation_codes (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES billing_products(id),
  channel text NOT NULL CHECK (length(trim(channel)) > 0),
  external_order_id text,
  lookup_digest bytea NOT NULL UNIQUE CHECK (octet_length(lookup_digest)=32),
  sealed_code bytea NOT NULL CHECK (octet_length(sealed_code)=60),
  key_version integer NOT NULL CHECK (key_version > 0),
  state text NOT NULL DEFAULT 'issued' CHECK (state IN ('issued','redeemed','revoked')),
  source_order_id text UNIQUE REFERENCES billing_orders(id),
  redeemed_by_parent_id text,
  batch_id text REFERENCES commerce_activation_batches(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz,
  revoked_at timestamptz,
  CHECK (external_order_id IS NULL OR length(trim(external_order_id)) > 0),
  CHECK (state <> 'redeemed' OR (source_order_id IS NOT NULL AND redeemed_at IS NOT NULL AND redeemed_by_parent_id IS NOT NULL)),
  CHECK (state <> 'issued' OR (source_order_id IS NULL AND redeemed_at IS NULL AND revoked_at IS NULL AND redeemed_by_parent_id IS NULL)),
  CHECK ((state = 'revoked') = (revoked_at IS NOT NULL)),
  CHECK ((source_order_id IS NULL) = (redeemed_at IS NULL)),
  UNIQUE(channel,external_order_id)
);
CREATE INDEX IF NOT EXISTS commerce_activation_codes_batch_idx
  ON commerce_activation_codes(batch_id);
CREATE INDEX IF NOT EXISTS commerce_activation_codes_redeemed_owner_idx
  ON commerce_activation_codes(redeemed_by_parent_id, redeemed_at DESC)
  WHERE state='redeemed';

-- The dedicated production billing role is created by the earlier billing
-- bootstrap. New tables are not covered by its historical GRANT ALL TABLES,
-- so explicitly grant only the CRUD rights required by CommerceStore.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='socthink_billing') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON commerce_activation_batches, commerce_activation_codes
      TO socthink_billing;
  END IF;
END $$;
COMMIT;
