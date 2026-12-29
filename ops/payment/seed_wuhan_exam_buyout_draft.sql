-- Draft only; never opens payment. Existing rows are preserved.
BEGIN;
INSERT INTO billing_products
 (id,tier,period,product_kind,content_kind,content_id,title_zh,amount_minor,currency,
  enabled,rights_approved,delivery_verified,access_restricted)
VALUES ('wuhan_2027_speaking_buyout_v1',NULL,NULL,'item','exam','english-speaking:wuhan-2027',
 '武汉2027中考英语听说机考模拟软件',3990,'CNY',false,false,false,false)
ON CONFLICT(id) DO NOTHING;
COMMIT;
