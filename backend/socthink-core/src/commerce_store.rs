//! Transactional persistence for one-time activation vouchers.
//! Callers must supply the authenticated account ID from the server session.
//! Batch export is a one-time secret operation; never log returned plaintext codes.
use crate::commerce::{CodeVault, SealedCode};
use aes_gcm::aead::rand_core::RngCore;
use sqlx::{PgPool, Row, postgres::PgPoolOptions};
use std::time::Duration;

#[derive(Debug)]
pub enum CommerceError {
    Database(sqlx::Error),
    InvalidProduct,
    InvalidBatch,
    InvalidCode,
    AlreadyUsed,
    CorruptCode,
}
impl From<sqlx::Error> for CommerceError {
    fn from(value: sqlx::Error) -> Self {
        Self::Database(value)
    }
}
fn new_id(prefix: &str) -> Result<String, CommerceError> {
    let mut b = [0u8; 16];
    aes_gcm::aead::OsRng
        .try_fill_bytes(&mut b)
        .map_err(|_| CommerceError::CorruptCode)?;
    Ok(format!("{prefix}_{}", hex::encode(b)))
}
fn sealed_from_bytes(lookup: Vec<u8>, ciphertext: Vec<u8>) -> Result<SealedCode, CommerceError> {
    if lookup.len() != 32 || ciphertext.len() != 60 {
        return Err(CommerceError::CorruptCode);
    }
    let mut digest = [0u8; 32];
    digest.copy_from_slice(&lookup);
    Ok(SealedCode {
        lookup: digest,
        ciphertext,
    })
}

#[derive(Clone)]
pub struct CommerceStore {
    pool: PgPool,
}
impl CommerceStore {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
    pub async fn connect(url: &str) -> Result<Self, CommerceError> {
        let pool = PgPoolOptions::new()
            .max_connections(5)
            .acquire_timeout(Duration::from_secs(5))
            .connect(url)
            .await?;
        Ok(Self::new(pool))
    }

    /// Creates a bounded batch for a platform's native code-inventory delivery.
    /// Returned plaintext codes must be exported once over an authenticated admin path.
    pub async fn create_batch(
        &self,
        vault: &CodeVault,
        product_id: &str,
        channel: &str,
        created_by: &str,
        quantity: i32,
        key_version: i32,
    ) -> Result<(String, Vec<String>), CommerceError> {
        if !(1..=5000).contains(&quantity)
            || channel.trim().is_empty()
            || created_by.trim().is_empty()
            || key_version < 1
        {
            return Err(CommerceError::InvalidBatch);
        }
        let batch_id = new_id("batch")?;
        let mut tx = self.pool.begin().await?;
        let product=sqlx::query("SELECT enabled, product_kind, content_kind, content_id, amount_minor, currency, rights_approved, delivery_verified, access_restricted FROM billing_products WHERE id=$1 FOR SHARE")
            .bind(product_id).fetch_optional(&mut *tx).await?.ok_or(CommerceError::InvalidProduct)?;
        let enabled: bool = product.try_get("enabled")?;
        let kind: String = product.try_get("product_kind")?;
        let content_kind: Option<String> = product.try_get("content_kind")?;
        let content_id: Option<String> = product.try_get("content_id")?;
        let _: i64 = product.try_get("amount_minor")?;
        let _: String = product.try_get("currency")?;
        let rights: bool = product.try_get("rights_approved")?;
        let delivery: bool = product.try_get("delivery_verified")?;
        let restricted: bool = product.try_get("access_restricted")?;
        if !enabled
            || kind != "item"
            || !matches!(content_kind.as_deref(), Some("exam" | "resource"))
            || content_id.as_deref().unwrap_or("").is_empty()
            || !rights
            || !delivery
            || !restricted
        {
            return Err(CommerceError::InvalidProduct);
        }
        sqlx::query("INSERT INTO commerce_activation_batches(id,product_id,channel,quantity,created_by) VALUES($1,$2,$3,$4,$5)")
            .bind(&batch_id).bind(product_id).bind(channel).bind(quantity).bind(created_by)
            .execute(&mut *tx).await?;
        let mut codes = Vec::with_capacity(quantity as usize);
        for _ in 0..quantity {
            let id = new_id("ac")?;
            let (plain, sealed) = vault
                .issue_with_version(&id, key_version)
                .map_err(|_| CommerceError::CorruptCode)?;
            sqlx::query("INSERT INTO commerce_activation_codes(id,product_id,channel,lookup_digest,sealed_code,key_version,batch_id) VALUES($1,$2,$3,$4,$5,$6,$7)")
                .bind(&id).bind(product_id).bind(channel).bind(sealed.lookup.to_vec())
                .bind(&sealed.ciphertext).bind(key_version).bind(&batch_id)
                .execute(&mut *tx).await?;
            codes.push(plain);
        }
        tx.commit().await?;
        Ok((batch_id, codes))
    }

    /// Issues exactly one code for a verified external sales-channel order.
    /// The caller must authenticate the operator and independently verify the
    /// platform payment/order before calling. Replays recover the same code;
    /// they never mint a second code for the same (channel, external_order_id).
    pub async fn issue_for_external_order(
        &self,
        vault: &CodeVault,
        product_id: &str,
        channel: &str,
        external_order_id: &str,
        created_by: &str,
        payment_evidence: &str,
        key_version: i32,
    ) -> Result<(String, String, bool), CommerceError> {
        if channel.trim().is_empty()
            || external_order_id.trim().is_empty()
            || external_order_id.len() > 200
            || created_by.trim().is_empty()
            || payment_evidence.trim().is_empty()
            || payment_evidence.len() > 500
            || key_version < 1
        {
            return Err(CommerceError::InvalidBatch);
        }
        let mut tx = self.pool.begin().await?;
        // Serialize identical external order retries before checking/inserting.
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))")
            .bind(format!(
                "commerce-external-order:{channel}:{external_order_id}"
            ))
            .execute(&mut *tx)
            .await?;
        if let Some(row) = sqlx::query(
            "SELECT id,product_id,lookup_digest,sealed_code,state,key_version FROM commerce_activation_codes WHERE channel=$1 AND external_order_id=$2 FOR UPDATE"
        ).bind(channel).bind(external_order_id).fetch_optional(&mut *tx).await? {
            let state: String = row.try_get("state")?;
            let existing_product: String = row.try_get("product_id")?;
            if state != "issued" || existing_product != product_id {
                return Err(CommerceError::AlreadyUsed);
            }
            let id: String = row.try_get("id")?;
            let sealed = sealed_from_bytes(row.try_get("lookup_digest")?, row.try_get("sealed_code")?)?;
            let key_version: i32 = row.try_get("key_version")?;
            let code = vault.recover_with_version(&id, &sealed, key_version).map_err(|_| CommerceError::CorruptCode)?;
            tx.commit().await?;
            return Ok((id, code, true));
        }
        let product=sqlx::query("SELECT enabled, product_kind, content_kind, content_id, rights_approved, delivery_verified, access_restricted FROM billing_products WHERE id=$1 FOR SHARE")
            .bind(product_id).fetch_optional(&mut *tx).await?.ok_or(CommerceError::InvalidProduct)?;
        let enabled: bool = product.try_get("enabled")?;
        let kind: String = product.try_get("product_kind")?;
        let content_kind: Option<String> = product.try_get("content_kind")?;
        let content_id: Option<String> = product.try_get("content_id")?;
        let rights: bool = product.try_get("rights_approved")?;
        let delivery: bool = product.try_get("delivery_verified")?;
        let restricted: bool = product.try_get("access_restricted")?;
        if !enabled
            || kind != "item"
            || !matches!(content_kind.as_deref(), Some("exam" | "resource"))
            || content_id.as_deref().unwrap_or("").is_empty()
            || !rights
            || !delivery
            || !restricted
        {
            return Err(CommerceError::InvalidProduct);
        }
        let batch_id = new_id("batch")?;
        let code_id = new_id("ac")?;
        let (plain, sealed) = vault
            .issue_with_version(&code_id, key_version)
            .map_err(|_| CommerceError::CorruptCode)?;
        sqlx::query("INSERT INTO commerce_activation_batches(id,product_id,channel,quantity,created_by,external_order_id,payment_evidence) VALUES($1,$2,$3,1,$4,$5,$6)")
            .bind(&batch_id).bind(product_id).bind(channel).bind(created_by).bind(external_order_id).bind(payment_evidence)
            .execute(&mut *tx).await?;
        sqlx::query("INSERT INTO commerce_activation_codes(id,product_id,channel,external_order_id,lookup_digest,sealed_code,key_version,batch_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)")
            .bind(&code_id).bind(product_id).bind(channel).bind(external_order_id)
            .bind(sealed.lookup.to_vec()).bind(&sealed.ciphertext).bind(key_version).bind(&batch_id)
            .execute(&mut *tx).await?;
        tx.commit().await?;
        Ok((code_id, plain, false))
    }

    /// Redeems a bearer voucher for the account already authenticated by the web session.
    /// The voucher is the sales-channel delivery credential; this does not query the platform.
    pub async fn redeem(
        &self,
        vault: &CodeVault,
        code: &str,
        authenticated_parent_id: &str,
    ) -> Result<(String, bool), CommerceError> {
        if authenticated_parent_id.trim().is_empty() {
            return Err(CommerceError::InvalidCode);
        }
        let digests = vault
            .lookup_all(code)
            .map_err(|_| CommerceError::InvalidCode)?;
        let digest_bytes: Vec<Vec<u8>> = digests.iter().map(|d| d.to_vec()).collect();
        let mut tx = self.pool.begin().await?;
        let row=sqlx::query("SELECT id,product_id,sealed_code,lookup_digest,state,source_order_id,redeemed_by_parent_id,key_version FROM commerce_activation_codes WHERE lookup_digest=ANY($1::bytea[]) FOR UPDATE")
            .bind(digest_bytes).fetch_optional(&mut *tx).await?.ok_or(CommerceError::InvalidCode)?;
        let id: String = row.try_get("id")?;
        let product_id: String = row.try_get("product_id")?;
        let state: String = row.try_get("state")?;
        if state != "issued" {
            let existing_owner: Option<String> = row.try_get("redeemed_by_parent_id")?;
            let existing_order: Option<String> = row.try_get("source_order_id")?;
            if state == "redeemed" && existing_owner.as_deref() == Some(authenticated_parent_id) {
                return Ok((existing_order.ok_or(CommerceError::CorruptCode)?, true));
            }
            return Err(CommerceError::AlreadyUsed);
        }
        let sealed = sealed_from_bytes(row.try_get("lookup_digest")?, row.try_get("sealed_code")?)?;
        let key_version: i32 = row.try_get("key_version")?;
        let recovered = vault
            .recover_with_version(&id, &sealed, key_version)
            .map_err(|_| CommerceError::CorruptCode)?;
        if recovered != code.to_ascii_lowercase() {
            return Err(CommerceError::InvalidCode);
        }
        let product=sqlx::query("SELECT amount_minor,currency,content_kind,content_id,title_zh,enabled,rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 FOR SHARE")
            .bind(&product_id).fetch_optional(&mut *tx).await?.ok_or(CommerceError::InvalidProduct)?;
        let amount: i64 = product.try_get("amount_minor")?;
        let currency: String = product.try_get("currency")?;
        let content_kind: String = product.try_get("content_kind")?;
        let content_id: String = product.try_get("content_id")?;
        let title: String = product.try_get("title_zh")?;
        if !product.try_get::<bool, _>("enabled")?
            || !product.try_get::<bool, _>("rights_approved")?
            || !product.try_get::<bool, _>("delivery_verified")?
            || !product.try_get::<bool, _>("access_restricted")?
        {
            return Err(CommerceError::InvalidProduct);
        }
        let order_id = new_id("ord")?;
        sqlx::query("INSERT INTO billing_orders(id,payer_parent_id,product_id,price_minor,currency,provider,state,paid_at,product_kind,content_kind,content_id,title_snapshot) VALUES($1,$2,$3,$4,$5,'activation_code','paid',now(),'item',$6,$7,$8)")
            .bind(&order_id).bind(authenticated_parent_id).bind(&product_id).bind(amount).bind(&currency)
            .bind(&content_kind).bind(&content_id).bind(&title).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO billing_item_entitlements(id,payer_parent_id,source_order_id,content_kind,content_id,granted_at) VALUES($1,$2,$3,$4,$5,now())")
            .bind(new_id("ent")?).bind(authenticated_parent_id).bind(&order_id).bind(&content_kind).bind(&content_id)
            .execute(&mut *tx).await?;
        sqlx::query("UPDATE commerce_activation_codes SET state='redeemed',source_order_id=$2,redeemed_by_parent_id=$3,redeemed_at=now() WHERE id=$1 AND state='issued'")
            .bind(&id).bind(&order_id).bind(authenticated_parent_id).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok((order_id, false))
    }

    /// Operator-confirmed revocation. External refund evidence must be verified before calling.
    pub async fn revoke(
        &self,
        code_id: &str,
        actor_id: &str,
        reason: &str,
    ) -> Result<(), CommerceError> {
        if actor_id.trim().is_empty() || reason.trim().is_empty() {
            return Err(CommerceError::InvalidCode);
        }
        let mut tx = self.pool.begin().await?;
        let row = sqlx::query(
            "SELECT state,source_order_id FROM commerce_activation_codes WHERE id=$1 FOR UPDATE",
        )
        .bind(code_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(CommerceError::InvalidCode)?;
        let state: String = row.try_get("state")?;
        let order: Option<String> = row.try_get("source_order_id")?;
        if state == "revoked" {
            tx.commit().await?;
            return Ok(());
        }
        if let Some(order_id) = order {
            sqlx::query("UPDATE billing_orders SET state='refunded',refunded_at=now() WHERE id=$1 AND state='paid'")
                .bind(&order_id).execute(&mut *tx).await?;
            sqlx::query("UPDATE billing_item_entitlements SET revoked_at=now() WHERE source_order_id=$1 AND revoked_at IS NULL")
                .bind(&order_id).execute(&mut *tx).await?;
        }
        sqlx::query("UPDATE commerce_activation_codes SET state='revoked',revoked_at=now() WHERE id=$1 AND state IN ('issued','redeemed')")
            .bind(code_id).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.revoke',$2,$3,'commerce-v1')")
            .bind(actor_id).bind(code_id).bind(reason).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commerce::CodeVault;

    #[tokio::test]
    #[ignore = "requires an isolated PostgreSQL database via SOCTHINK_COMMERCE_TEST_DATABASE_URL"]
    async fn postgres_batch_redeem_external_order_idempotency_and_revoke() {
        let url = std::env::var("SOCTHINK_COMMERCE_TEST_DATABASE_URL")
            .expect("isolated commerce test database URL is required");
        let store = CommerceStore::connect(&url).await.unwrap();
        let product_id = "commerce-test-product";
        sqlx::query("INSERT INTO billing_products(id,amount_minor,currency,enabled,product_kind,content_kind,content_id,rights_approved,delivery_verified,access_restricted,title_zh) VALUES($1,3990,'CNY',true,'item','exam','wuhan-english-listening','true','true','true','武汉英语听说机考训练') ON CONFLICT(id) DO UPDATE SET enabled=true,rights_approved=true,delivery_verified=true,access_restricted=true")
            .bind(product_id).execute(&store.pool).await.unwrap();
        let vault = CodeVault::new([11; 32], [22; 32]).unwrap();
        let (external_code_id, external_code, replayed) = store
            .issue_for_external_order(
                &vault,
                product_id,
                "xiaohongshu_personal",
                "xhs-test-order-001",
                "operator-test",
                "test-payment-evidence-001",
                1,
            )
            .await
            .unwrap();
        assert!(!replayed);
        let (same_id, same_code, replayed) = store
            .issue_for_external_order(
                &vault,
                product_id,
                "xiaohongshu_personal",
                "xhs-test-order-001",
                "operator-test",
                "test-payment-evidence-001",
                1,
            )
            .await
            .unwrap();
        assert!(replayed);
        assert_eq!(external_code_id, same_id);
        assert_eq!(external_code, same_code);
        assert!(matches!(
            store
                .issue_for_external_order(
                    &vault,
                    "different-product",
                    "xiaohongshu_personal",
                    "xhs-test-order-001",
                    "operator-test",
                    "test-payment-evidence-001",
                    1,
                )
                .await,
            Err(CommerceError::AlreadyUsed)
        ));
        let (batch, codes) = store
            .create_batch(
                &vault,
                product_id,
                "xiaohongshu_personal",
                "operator-test",
                2,
                1,
            )
            .await
            .unwrap();
        assert_eq!(codes.len(), 2);
        let (order, replayed) = store
            .redeem(&vault, &codes[0], "par_test_account")
            .await
            .unwrap();
        assert!(!replayed);
        let (replayed_order, replayed) = store
            .redeem(&vault, &codes[0], "par_test_account")
            .await
            .unwrap();
        assert!(replayed);
        assert_eq!(replayed_order, order);
        assert!(matches!(
            store.redeem(&vault, &codes[0], "par_other_account").await,
            Err(CommerceError::AlreadyUsed)
        ));
        let owner: String = sqlx::query(
            "SELECT payer_parent_id FROM billing_item_entitlements WHERE source_order_id=$1",
        )
        .bind(&order)
        .fetch_one(&store.pool)
        .await
        .unwrap()
        .try_get("payer_parent_id")
        .unwrap();
        assert_eq!(owner, "par_test_account");
        let code_id: String = sqlx::query_scalar(
            "SELECT id FROM commerce_activation_codes WHERE batch_id=$1 AND lookup_digest=$2",
        )
        .bind(&batch)
        .bind(vault.lookup(&codes[0]).unwrap().to_vec())
        .fetch_one(&store.pool)
        .await
        .unwrap();
        store
            .revoke(&code_id, "operator-test", "verified test refund")
            .await
            .unwrap();
        let revoked: bool = sqlx::query_scalar(
            "SELECT revoked_at IS NOT NULL FROM billing_item_entitlements WHERE source_order_id=$1",
        )
        .bind(&order)
        .fetch_one(&store.pool)
        .await
        .unwrap();
        assert!(revoked);
        let remaining: String =
            sqlx::query_scalar("SELECT state FROM commerce_activation_codes WHERE id=$1")
                .bind(&code_id)
                .fetch_one(&store.pool)
                .await
                .unwrap();
        assert_eq!(remaining, "revoked");
        sqlx::query("DELETE FROM commerce_activation_codes WHERE channel='xiaohongshu_personal' AND external_order_id='xhs-test-order-001'")
            .execute(&store.pool)
            .await
            .unwrap();
        sqlx::query("DELETE FROM commerce_activation_batches WHERE product_id=$1 AND channel='xiaohongshu_personal' AND created_by='operator-test' AND quantity=1")
            .bind(product_id)
            .execute(&store.pool)
            .await
            .unwrap();
        sqlx::query("DELETE FROM commerce_activation_codes WHERE batch_id=$1")
            .bind(&batch)
            .execute(&store.pool)
            .await
            .unwrap();
        sqlx::query("DELETE FROM commerce_activation_batches WHERE id=$1")
            .bind(&batch)
            .execute(&store.pool)
            .await
            .unwrap();
        sqlx::query("DELETE FROM billing_item_entitlements WHERE source_order_id=$1")
            .bind(&order)
            .execute(&store.pool)
            .await
            .unwrap();
        sqlx::query("DELETE FROM billing_orders WHERE id=$1")
            .bind(&order)
            .execute(&store.pool)
            .await
            .unwrap();
        sqlx::query("DELETE FROM billing_products WHERE id=$1")
            .bind(product_id)
            .execute(&store.pool)
            .await
            .unwrap();
    }
}
