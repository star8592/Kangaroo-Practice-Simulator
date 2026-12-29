-- Record the operator's external payment verification evidence alongside
-- the one-code-per-order issuance batch. This is an attestation record, not
-- a provider callback or a substitute for provider-side payment verification.
BEGIN;
ALTER TABLE commerce_activation_batches
  ADD COLUMN IF NOT EXISTS external_order_id text,
  ADD COLUMN IF NOT EXISTS payment_evidence text;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='commerce_activation_batches_external_order_length') THEN
    ALTER TABLE commerce_activation_batches ADD CONSTRAINT commerce_activation_batches_external_order_length
      CHECK (external_order_id IS NULL OR length(trim(external_order_id)) BETWEEN 1 AND 200);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='commerce_activation_batches_payment_evidence_length') THEN
    ALTER TABLE commerce_activation_batches ADD CONSTRAINT commerce_activation_batches_payment_evidence_length
      CHECK (payment_evidence IS NULL OR length(trim(payment_evidence)) BETWEEN 1 AND 500);
  END IF;
END $$;
COMMIT;
