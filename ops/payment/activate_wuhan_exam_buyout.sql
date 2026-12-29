-- Explicit operator-approved production activation for the Wuhan 2027 buyout.
-- Run only after verifying the published original-training app, working score
-- backend, private item entitlement gate, and customer-facing price/policy page.
BEGIN;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM billing_products
    WHERE content_kind='exam' AND content_id='english-speaking:wuhan-2027'
      AND id <> 'wuhan_2027_speaking_buyout_v1'
  ) THEN
    RAISE EXCEPTION 'WUHAN_CONTENT_ID_ALREADY_BOUND_TO_ANOTHER_SKU';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM billing_products
    WHERE id='wuhan_2027_speaking_buyout_v1'
      AND product_kind='item' AND content_kind='exam'
      AND content_id='english-speaking:wuhan-2027'
      AND amount_minor=3990 AND currency='CNY'
      AND title_zh='武汉2027中考英语听说机考模拟软件'
  ) THEN
    RAISE EXCEPTION 'WUHAN_BUYOUT_DRAFT_SKU_MISSING_OR_MISMATCHED';
  END IF;
END $$;
UPDATE billing_products
SET enabled=true,
    rights_approved=true,
    delivery_verified=true,
    access_restricted=true
WHERE id='wuhan_2027_speaking_buyout_v1'
  AND product_kind='item'
  AND content_kind='exam'
  AND content_id='english-speaking:wuhan-2027'
  AND amount_minor=3990
  AND currency='CNY'
  AND title_zh='武汉2027中考英语听说机考模拟软件';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM billing_products
    WHERE id='wuhan_2027_speaking_buyout_v1'
      AND enabled=true AND rights_approved=true
      AND delivery_verified=true AND access_restricted=true
  ) THEN
    RAISE EXCEPTION 'WUHAN_BUYOUT_ACTIVATION_POSTCHECK_FAILED';
  END IF;
END $$;
COMMIT;
