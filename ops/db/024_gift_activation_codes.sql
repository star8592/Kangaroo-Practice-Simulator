-- Zero-revenue gift cards: first redemption binds account; no paid order.
BEGIN;
CREATE TABLE IF NOT EXISTS commerce_activation_gift_codes (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES billing_products(id),
  created_by text NOT NULL CHECK (length(trim(created_by)) BETWEEN 1 AND 200),
  lookup_digest bytea NOT NULL UNIQUE CHECK (octet_length(lookup_digest)=32),
  sealed_code bytea NOT NULL CHECK (octet_length(sealed_code)=60),
  key_version integer NOT NULL CHECK (key_version > 0),
  content_kind text NOT NULL CHECK (content_kind='exam'),
  content_id text NOT NULL CHECK (length(trim(content_id)) BETWEEN 1 AND 200),
  title_snapshot text NOT NULL CHECK (length(trim(title_snapshot)) BETWEEN 1 AND 240),
  resource_sha256 text,
  resource_size_bytes bigint,
  resource_file_name text,
  resource_mime_type text,
  state text NOT NULL DEFAULT 'issued' CHECK (state IN ('issued','redeemed','revoked')),
  redeemed_by_parent_id text,
  redeemed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (state <> 'redeemed' OR (redeemed_at IS NOT NULL AND redeemed_by_parent_id IS NOT NULL)),
  CHECK (state <> 'issued' OR (redeemed_by_parent_id IS NULL AND redeemed_at IS NULL AND revoked_at IS NULL)),
  CHECK ((state='revoked') = (revoked_at IS NOT NULL)),
  CHECK (
    (resource_sha256 IS NULL AND resource_size_bytes IS NULL
      AND resource_file_name IS NULL AND resource_mime_type IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS commerce_activation_gift_codes_parent_idx
  ON commerce_activation_gift_codes(redeemed_by_parent_id,created_at DESC);
CREATE INDEX IF NOT EXISTS commerce_activation_gift_codes_issued_idx
  ON commerce_activation_gift_codes(created_at) WHERE state='issued';
CREATE TABLE IF NOT EXISTS billing_gift_item_entitlements (
  id text PRIMARY KEY,
  payer_parent_id text NOT NULL CHECK (length(trim(payer_parent_id)) BETWEEN 1 AND 200),
  source_gift_code_id text NOT NULL UNIQUE REFERENCES commerce_activation_gift_codes(id),
  content_kind text NOT NULL CHECK (content_kind='exam'),
  content_id text NOT NULL CHECK (length(trim(content_id)) BETWEEN 1 AND 200),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS billing_gift_item_entitlements_active_idx
  ON billing_gift_item_entitlements(payer_parent_id,content_kind,content_id)
  WHERE revoked_at IS NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='socthink_billing') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE
      ON commerce_activation_gift_codes, billing_gift_item_entitlements
      TO socthink_billing;
  END IF;
END $$;
COMMIT;
