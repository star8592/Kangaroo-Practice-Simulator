//! Transactional persistence for one-time activation vouchers.
//! Callers must supply the authenticated account ID from the server session.
//! Batch export is a one-time secret operation; never log returned plaintext codes.
use crate::commerce::{CodeVault, SealedCode};
use aes_gcm::aead::rand_core::RngCore;
use sha2::{Digest, Sha256};
use sqlx::{PgConnection, PgPool, Row, postgres::PgPoolOptions};
use std::{
    fs::{self, OpenOptions},
    io::Read,
    os::unix::fs::OpenOptionsExt,
    path::Path,
    time::Duration,
};

#[derive(Debug)]
pub enum CommerceError {
    Database(sqlx::Error),
    InvalidProduct,
    InvalidBatch,
    InvalidCode,
    AlreadyUsed,
    RefundOrderMismatch,
    TestCodeExpired,
    TestCodeAccountMismatch,
    GiftCodeAccountMismatch,
    GiftCodeRevoked,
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
#[derive(Clone, Debug)]
struct SaleSnapshot {
    price_minor: i64,
    currency: String,
    content_kind: String,
    content_id: String,
    title: String,
    resource_sha256: Option<String>,
    resource_size_bytes: Option<i64>,
    resource_file_name: Option<String>,
    resource_mime_type: Option<String>,
}

fn verify_private_resource_file(
    root: &Path,
    sha256: &str,
    size_bytes: i64,
    file_name: &str,
    mime_type: &str,
) -> Result<(), CommerceError> {
    const MAX_BYTES: i64 = 100 * 1024 * 1024;
    const MIME_TYPES: &[&str] = &[
        "application/pdf",
        "application/zip",
        "application/octet-stream",
        "text/plain",
        "text/csv",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ];
    if !root.is_absolute()
        || !root.exists()
        || !sha256.bytes().all(|b| b.is_ascii_hexdigit())
        || sha256.len() != 64
        || size_bytes < 1
        || size_bytes > MAX_BYTES
        || file_name.trim().is_empty()
        || file_name.len() > 180
        || file_name.contains('/')
        || file_name.contains(char::from(92))
        || file_name.chars().any(char::is_control)
        || !MIME_TYPES.contains(&mime_type)
    {
        return Err(CommerceError::InvalidProduct);
    }
    let root = fs::canonicalize(root).map_err(|_| CommerceError::InvalidProduct)?;
    let cwd = fs::canonicalize(std::env::current_dir().map_err(|_| CommerceError::InvalidProduct)?)
        .map_err(|_| CommerceError::InvalidProduct)?;
    if root == cwd || root.starts_with(cwd.join("public")) {
        return Err(CommerceError::InvalidProduct);
    }
    let prefix = root.join(&sha256[..2]);
    let prefix_meta = fs::symlink_metadata(&prefix).map_err(|_| CommerceError::InvalidProduct)?;
    if !prefix_meta.is_dir() || prefix_meta.file_type().is_symlink() {
        return Err(CommerceError::InvalidProduct);
    }
    let path = prefix.join(format!("{sha256}.bin"));
    let mut file = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_CLOEXEC | libc::O_NONBLOCK)
        .open(path)
        .map_err(|_| CommerceError::InvalidProduct)?;
    let metadata = file.metadata().map_err(|_| CommerceError::InvalidProduct)?;
    if !metadata.is_file() || metadata.len() != size_bytes as u64 {
        return Err(CommerceError::InvalidProduct);
    }
    let mut hash = Sha256::new();
    let mut chunk = [0u8; 1024 * 1024];
    let mut read_total = 0i64;
    loop {
        let count = file
            .read(&mut chunk)
            .map_err(|_| CommerceError::InvalidProduct)?;
        if count == 0 {
            break;
        }
        read_total += count as i64;
        if read_total > MAX_BYTES || read_total > size_bytes {
            return Err(CommerceError::InvalidProduct);
        }
        hash.update(&chunk[..count]);
    }
    if read_total != size_bytes || hex::encode(hash.finalize()) != sha256 {
        return Err(CommerceError::InvalidProduct);
    }
    Ok(())
}

impl SaleSnapshot {
    fn verify_resource(&self) -> Result<(), CommerceError> {
        if self.content_kind == "exam" {
            if self.resource_sha256.is_some()
                || self.resource_size_bytes.is_some()
                || self.resource_file_name.is_some()
                || self.resource_mime_type.is_some()
            {
                return Err(CommerceError::InvalidProduct);
            }
            return Ok(());
        }
        if self.content_kind != "resource" {
            return Err(CommerceError::InvalidProduct);
        }
        let root = std::env::var("SOCTHINK_DIGITAL_FILES_DIR")
            .map_err(|_| CommerceError::InvalidProduct)?;
        verify_private_resource_file(
            Path::new(&root),
            self.resource_sha256
                .as_deref()
                .ok_or(CommerceError::InvalidProduct)?,
            self.resource_size_bytes
                .ok_or(CommerceError::InvalidProduct)?,
            self.resource_file_name
                .as_deref()
                .ok_or(CommerceError::InvalidProduct)?,
            self.resource_mime_type
                .as_deref()
                .ok_or(CommerceError::InvalidProduct)?,
        )
    }
}

async fn load_sale_snapshot(
    connection: &mut PgConnection,
    product_id: &str,
) -> Result<SaleSnapshot, CommerceError> {
    let product = sqlx::query(
        "SELECT enabled,product_kind,content_kind,content_id,amount_minor,currency,title_zh,rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 FOR SHARE"
    )
    .bind(product_id).fetch_optional(&mut *connection).await?.ok_or(CommerceError::InvalidProduct)?;
    let enabled: bool = product.try_get("enabled")?;
    let kind: String = product.try_get("product_kind")?;
    let content_kind: Option<String> = product.try_get("content_kind")?;
    let content_id: Option<String> = product.try_get("content_id")?;
    let price_minor: i64 = product.try_get("amount_minor")?;
    let currency: String = product.try_get("currency")?;
    let title: Option<String> = product.try_get("title_zh")?;
    let rights: bool = product.try_get("rights_approved")?;
    let delivery: bool = product.try_get("delivery_verified")?;
    let restricted: bool = product.try_get("access_restricted")?;
    let content_kind = content_kind.ok_or(CommerceError::InvalidProduct)?;
    let content_id = content_id
        .filter(|v| !v.trim().is_empty())
        .ok_or(CommerceError::InvalidProduct)?;
    let title = title
        .filter(|v| !v.trim().is_empty())
        .ok_or(CommerceError::InvalidProduct)?;
    if !enabled
        || kind != "item"
        || !matches!(content_kind.as_str(), "exam" | "resource")
        || !rights
        || !delivery
        || !restricted
        || price_minor <= 0
        || currency.len() != 3
        || !currency.bytes().all(|b| b.is_ascii_uppercase())
    {
        return Err(CommerceError::InvalidProduct);
    }
    let (resource_sha256, resource_size_bytes, resource_file_name, resource_mime_type) =
        if content_kind == "resource" {
            let asset = sqlx::query(
                "SELECT sha256,size_bytes,file_name,mime_type FROM billing_resource_assets WHERE resource_id=$1 AND rights_approved=true AND delivery_verified=true FOR SHARE"
            ).bind(&content_id).fetch_optional(&mut *connection).await?.ok_or(CommerceError::InvalidProduct)?;
            (
                Some(String::from(asset.try_get::<String, _>("sha256")?.trim())),
                Some(asset.try_get("size_bytes")?),
                Some(asset.try_get("file_name")?),
                Some(asset.try_get("mime_type")?),
            )
        } else {
            (None, None, None, None)
        };
    let snapshot = SaleSnapshot {
        price_minor,
        currency,
        content_kind,
        content_id,
        title,
        resource_sha256,
        resource_size_bytes,
        resource_file_name,
        resource_mime_type,
    };
    snapshot.verify_resource()?;
    Ok(snapshot)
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
    pub async fn health_check(&self) -> Result<(), CommerceError> {
        sqlx::query("SELECT 1").execute(&self.pool).await?;
        Ok(())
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
        let snapshot = load_sale_snapshot(&mut *tx, product_id).await?;
        sqlx::query("INSERT INTO commerce_activation_batches(id,product_id,channel,quantity,created_by) VALUES($1,$2,$3,$4,$5)")
            .bind(&batch_id).bind(product_id).bind(channel).bind(quantity).bind(created_by)
            .execute(&mut *tx).await?;
        let mut codes = Vec::with_capacity(quantity as usize);
        for _ in 0..quantity {
            let id = new_id("ac")?;
            let (plain, sealed) = vault
                .issue_with_version(&id, key_version)
                .map_err(|_| CommerceError::CorruptCode)?;
            sqlx::query("INSERT INTO commerce_activation_codes(id,product_id,channel,lookup_digest,sealed_code,key_version,price_minor,currency,content_kind,content_id,title_snapshot,resource_sha256,resource_size_bytes,resource_file_name,resource_mime_type,batch_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)")
                .bind(&id).bind(product_id).bind(channel).bind(sealed.lookup.to_vec())
                .bind(&sealed.ciphertext).bind(key_version)
                .bind(snapshot.price_minor).bind(&snapshot.currency).bind(&snapshot.content_kind)
                .bind(&snapshot.content_id).bind(&snapshot.title)
                .bind(&snapshot.resource_sha256).bind(snapshot.resource_size_bytes)
                .bind(&snapshot.resource_file_name).bind(&snapshot.resource_mime_type)
                .bind(&batch_id).execute(&mut *tx).await?;
            codes.push(plain);
        }
        tx.commit().await?;
        Ok((batch_id, codes))
    }

    /// Issues a short-lived, zero-revenue test code bound to the current admin's
    /// authenticated parent account. Redemption creates only a temporary test
    /// entitlement; it never creates a billing order or paid revenue record.
    pub async fn issue_test_code(
        &self,
        vault: &CodeVault,
        product_id: &str,
        test_parent_id: &str,
        actor_id: &str,
        key_version: i32,
    ) -> Result<(String, String, String), CommerceError> {
        if test_parent_id.trim().is_empty()
            || test_parent_id.len() > 200
            || actor_id.trim().is_empty()
            || actor_id.len() > 200
            || key_version < 1
        {
            return Err(CommerceError::InvalidBatch);
        }
        let mut tx = self.pool.begin().await?;
        let snapshot = load_sale_snapshot(&mut *tx, product_id).await?;
        if snapshot.content_kind != "exam" {
            return Err(CommerceError::InvalidProduct);
        }
        snapshot.verify_resource()?;
        let code_id = new_id("tac")?;
        let (plain, sealed) = vault
            .issue_with_version(&code_id, key_version)
            .map_err(|_| CommerceError::CorruptCode)?;
        let expires_at: String = sqlx::query_scalar(
            "INSERT INTO commerce_activation_test_codes(id,product_id,test_parent_id,created_by,lookup_digest,sealed_code,key_version,content_kind,content_id,title_snapshot,resource_sha256,resource_size_bytes,resource_file_name,resource_mime_type,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now()+interval '10 minutes') RETURNING expires_at::text"
        )
        .bind(&code_id)
        .bind(product_id)
        .bind(test_parent_id)
        .bind(actor_id)
        .bind(sealed.lookup.to_vec())
        .bind(&sealed.ciphertext)
        .bind(key_version)
        .bind(&snapshot.content_kind)
        .bind(&snapshot.content_id)
        .bind(&snapshot.title)
        .bind(&snapshot.resource_sha256)
        .bind(snapshot.resource_size_bytes)
        .bind(&snapshot.resource_file_name)
        .bind(&snapshot.resource_mime_type)
        .fetch_one(&mut *tx)
        .await?;
        sqlx::query("INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.test.issue',$2,'one_time_test_code;code_ttl_minutes=10;entitlement_ttl_minutes=60','commerce-test-v1')")
            .bind(actor_id)
            .bind(&code_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok((code_id, plain, expires_at))
    }

    /// Test-code redemption is account-bound, single-use, and time-limited.
    /// It writes only to billing_test_item_entitlements, never billing_orders.
    pub async fn redeem_test_code(
        &self,
        vault: &CodeVault,
        code: &str,
        authenticated_parent_id: &str,
    ) -> Result<Option<(String, bool, String)>, CommerceError> {
        if authenticated_parent_id.trim().is_empty() {
            return Err(CommerceError::InvalidCode);
        }
        let digests = vault
            .lookup_all(code)
            .map_err(|_| CommerceError::InvalidCode)?;
        let digest_bytes: Vec<Vec<u8>> = digests.iter().map(|d| d.to_vec()).collect();
        let mut tx = self.pool.begin().await?;
        let row = sqlx::query(
            "SELECT id,product_id,test_parent_id,lookup_digest,sealed_code,key_version,content_kind,content_id,title_snapshot,resource_sha256,resource_size_bytes,resource_file_name,resource_mime_type,state,expires_at > now() AS code_valid,redeemed_by_parent_id FROM commerce_activation_test_codes WHERE lookup_digest=ANY($1::bytea[]) FOR UPDATE"
        )
        .bind(digest_bytes)
        .fetch_optional(&mut *tx)
        .await?;
        let Some(row) = row else {
            tx.rollback().await?;
            return Ok(None);
        };
        let id: String = row.try_get("id")?;
        let bound_parent: String = row.try_get("test_parent_id")?;
        if bound_parent != authenticated_parent_id {
            return Err(CommerceError::TestCodeAccountMismatch);
        }
        let state: String = row.try_get("state")?;
        if state == "redeemed" {
            let existing = sqlx::query(
                "SELECT id,expires_at::text AS expires_at,expires_at > now() AND revoked_at IS NULL AS active FROM billing_test_item_entitlements WHERE source_test_code_id=$1"
            )
            .bind(&id)
            .fetch_optional(&mut *tx)
            .await?;
            let Some(existing) = existing else {
                return Err(CommerceError::CorruptCode);
            };
            if !existing.try_get::<bool, _>("active")? {
                return Err(CommerceError::TestCodeExpired);
            }
            let entitlement_id: String = existing.try_get("id")?;
            let expires_at: String = existing.try_get("expires_at")?;
            tx.commit().await?;
            return Ok(Some((entitlement_id, true, expires_at)));
        }
        if state != "issued" {
            return Err(CommerceError::AlreadyUsed);
        }
        if !row.try_get::<bool, _>("code_valid")? {
            return Err(CommerceError::TestCodeExpired);
        }
        let sealed = sealed_from_bytes(row.try_get("lookup_digest")?, row.try_get("sealed_code")?)?;
        let key_version: i32 = row.try_get("key_version")?;
        let recovered = vault
            .recover_with_version(&id, &sealed, key_version)
            .map_err(|_| CommerceError::CorruptCode)?;
        if recovered != code.to_ascii_lowercase() {
            return Err(CommerceError::InvalidCode);
        }
        let product_id: String = row.try_get("product_id")?;
        let content_kind: String = row.try_get("content_kind")?;
        if content_kind != "exam" {
            return Err(CommerceError::InvalidProduct);
        }
        let content_id: String = row.try_get("content_id")?;
        let title: String = row.try_get("title_snapshot")?;
        let resource_sha256: Option<String> = row.try_get("resource_sha256")?;
        let resource_size_bytes: Option<i64> = row.try_get("resource_size_bytes")?;
        let resource_file_name: Option<String> = row.try_get("resource_file_name")?;
        let resource_mime_type: Option<String> = row.try_get("resource_mime_type")?;
        let approval = sqlx::query(
            "SELECT rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 FOR SHARE"
        )
        .bind(&product_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(CommerceError::InvalidProduct)?;
        if !approval.try_get::<bool, _>("rights_approved")?
            || !approval.try_get::<bool, _>("delivery_verified")?
            || !approval.try_get::<bool, _>("access_restricted")?
        {
            return Err(CommerceError::InvalidProduct);
        }
        let snapshot = SaleSnapshot {
            price_minor: 0,
            currency: "CNY".to_string(),
            content_kind: content_kind.clone(),
            content_id: content_id.clone(),
            title,
            resource_sha256: resource_sha256.clone(),
            resource_size_bytes,
            resource_file_name: resource_file_name.clone(),
            resource_mime_type: resource_mime_type.clone(),
        };
        snapshot.verify_resource()?;
        let entitlement_id = new_id("tent")?;
        let expires_at: String = sqlx::query_scalar(
            "INSERT INTO billing_test_item_entitlements(id,payer_parent_id,source_test_code_id,content_kind,content_id,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '60 minutes') RETURNING expires_at::text"
        )
        .bind(&entitlement_id)
        .bind(authenticated_parent_id)
        .bind(&id)
        .bind(&content_kind)
        .bind(&content_id)
        .fetch_one(&mut *tx)
        .await?;
        sqlx::query("UPDATE commerce_activation_test_codes SET state='redeemed',redeemed_by_parent_id=$2,redeemed_at=now() WHERE id=$1 AND state='issued'")
            .bind(&id)
            .bind(authenticated_parent_id)
            .execute(&mut *tx)
            .await?;
        sqlx::query("INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.test.redeem',$2,'temporary_entitlement_granted;ttl_minutes=60','commerce-test-v1')")
            .bind(authenticated_parent_id)
            .bind(&id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok(Some((entitlement_id, false, expires_at)))
    }

    pub async fn issue_gift_code(
        &self,
        vault: &CodeVault,
        product_id: &str,
        actor_id: &str,
        key_version: i32,
    ) -> Result<(String, String), CommerceError> {
        if actor_id.trim().is_empty() || actor_id.len() > 200 || key_version < 1 {
            return Err(CommerceError::InvalidBatch);
        }
        let mut tx = self.pool.begin().await?;
        let snapshot = load_sale_snapshot(&mut tx, product_id).await?;
        if snapshot.content_kind != "exam" {
            return Err(CommerceError::InvalidProduct);
        }
        snapshot.verify_resource()?;
        let code_id = new_id("gac")?;
        let (plain, sealed) = vault
            .issue_with_version(&code_id, key_version)
            .map_err(|_| CommerceError::CorruptCode)?;
        sqlx::query(
            "INSERT INTO commerce_activation_gift_codes(id,product_id,created_by,lookup_digest,sealed_code,key_version,content_kind,content_id,title_snapshot,resource_sha256,resource_size_bytes,resource_file_name,resource_mime_type) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)"
        )
        .bind(&code_id)
        .bind(product_id)
        .bind(actor_id)
        .bind(sealed.lookup.to_vec())
        .bind(&sealed.ciphertext)
        .bind(key_version)
        .bind(&snapshot.content_kind)
        .bind(&snapshot.content_id)
        .bind(&snapshot.title)
        .bind(&snapshot.resource_sha256)
        .bind(snapshot.resource_size_bytes)
        .bind(&snapshot.resource_file_name)
        .bind(&snapshot.resource_mime_type)
        .execute(&mut *tx)
        .await?;
        sqlx::query("INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.gift.issue',$2,'zero_revenue_gift_code','commerce-gift-v1')")
            .bind(actor_id)
            .bind(&code_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok((code_id, plain))
    }

    /// Gift-code redemption binds the first authenticated account permanently.
    /// It writes only to billing_gift_item_entitlements, never billing_orders.
    pub async fn redeem_gift_code(
        &self,
        vault: &CodeVault,
        code: &str,
        authenticated_parent_id: &str,
    ) -> Result<Option<(String, bool)>, CommerceError> {
        if authenticated_parent_id.trim().is_empty() {
            return Err(CommerceError::InvalidCode);
        }
        let digests = vault
            .lookup_all(code)
            .map_err(|_| CommerceError::InvalidCode)?;
        let digest_bytes: Vec<Vec<u8>> = digests.iter().map(|d| d.to_vec()).collect();
        let mut tx = self.pool.begin().await?;
        let row = sqlx::query(
            "SELECT id,product_id,lookup_digest,sealed_code,key_version,content_kind,content_id,title_snapshot,resource_sha256,resource_size_bytes,resource_file_name,resource_mime_type,state,redeemed_by_parent_id FROM commerce_activation_gift_codes WHERE lookup_digest=ANY($1::bytea[]) FOR UPDATE"
        )
        .bind(digest_bytes)
        .fetch_optional(&mut *tx)
        .await?;
        let Some(row) = row else {
            tx.rollback().await?;
            return Ok(None);
        };
        let id: String = row.try_get("id")?;
        let bound_parent: Option<String> = row.try_get("redeemed_by_parent_id")?;
        if bound_parent
            .as_deref()
            .is_some_and(|p| p != authenticated_parent_id)
        {
            return Err(CommerceError::GiftCodeAccountMismatch);
        }
        let state: String = row.try_get("state")?;
        if state == "redeemed" {
            let existing = sqlx::query(
                "SELECT id,revoked_at IS NULL AS active FROM billing_gift_item_entitlements WHERE source_gift_code_id=$1"
            )
            .bind(&id)
            .fetch_optional(&mut *tx)
            .await?;
            let Some(existing) = existing else {
                return Err(CommerceError::CorruptCode);
            };
            if !existing.try_get::<bool, _>("active")? {
                return Err(CommerceError::GiftCodeRevoked);
            }
            let entitlement_id: String = existing.try_get("id")?;
            tx.commit().await?;
            return Ok(Some((entitlement_id, true)));
        }
        if state == "revoked" {
            return Err(CommerceError::GiftCodeRevoked);
        }
        if state != "issued" {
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
        let product_id: String = row.try_get("product_id")?;
        let content_kind: String = row.try_get("content_kind")?;
        if content_kind != "exam" {
            return Err(CommerceError::InvalidProduct);
        }
        let content_id: String = row.try_get("content_id")?;
        let title: String = row.try_get("title_snapshot")?;
        let resource_sha256: Option<String> = row.try_get("resource_sha256")?;
        let resource_size_bytes: Option<i64> = row.try_get("resource_size_bytes")?;
        let resource_file_name: Option<String> = row.try_get("resource_file_name")?;
        let resource_mime_type: Option<String> = row.try_get("resource_mime_type")?;
        let approval = sqlx::query(
            "SELECT rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 FOR SHARE"
        )
        .bind(&product_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(CommerceError::InvalidProduct)?;
        if !approval.try_get::<bool, _>("rights_approved")?
            || !approval.try_get::<bool, _>("delivery_verified")?
            || !approval.try_get::<bool, _>("access_restricted")?
        {
            return Err(CommerceError::InvalidProduct);
        }
        let snapshot = SaleSnapshot {
            price_minor: 0,
            currency: "CNY".to_string(),
            content_kind: content_kind.clone(),
            content_id: content_id.clone(),
            title,
            resource_sha256: resource_sha256.clone(),
            resource_size_bytes,
            resource_file_name: resource_file_name.clone(),
            resource_mime_type: resource_mime_type.clone(),
        };
        snapshot.verify_resource()?;
        let entitlement_id = new_id("gent")?;
        sqlx::query(
            "INSERT INTO billing_gift_item_entitlements(id,payer_parent_id,source_gift_code_id,content_kind,content_id) VALUES($1,$2,$3,$4,$5)"
        )
        .bind(&entitlement_id)
        .bind(authenticated_parent_id)
        .bind(&id)
        .bind(&content_kind)
        .bind(&content_id)
        .execute(&mut *tx)
        .await?;
        sqlx::query("UPDATE commerce_activation_gift_codes SET state='redeemed',redeemed_by_parent_id=$2,redeemed_at=now() WHERE id=$1 AND state='issued'")
            .bind(&id)
            .bind(authenticated_parent_id)
            .execute(&mut *tx)
            .await?;
        sqlx::query("INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.gift.redeem',$2,'permanent_gift_entitlement_granted','commerce-gift-v1')")
            .bind(authenticated_parent_id)
            .bind(&id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok(Some((entitlement_id, false)))
    }

    /// Revokes an admin-issued gift code and its permanent entitlement.
    /// A reason is mandatory and audited; this never mutates paid orders.
    pub async fn revoke_gift_code(
        &self,
        code_id: &str,
        actor_id: &str,
        reason: &str,
    ) -> Result<bool, CommerceError> {
        if code_id.trim().is_empty()
            || code_id.len() > 200
            || actor_id.trim().is_empty()
            || actor_id.len() > 200
            || reason.trim().is_empty()
            || reason.len() > 500
        {
            return Err(CommerceError::InvalidCode);
        }
        let mut tx = self.pool.begin().await?;
        let row =
            sqlx::query("SELECT state FROM commerce_activation_gift_codes WHERE id=$1 FOR UPDATE")
                .bind(code_id)
                .fetch_optional(&mut *tx)
                .await?
                .ok_or(CommerceError::InvalidCode)?;
        let state: String = row.try_get("state")?;
        if state == "revoked" {
            tx.commit().await?;
            return Ok(false);
        }
        sqlx::query("UPDATE billing_gift_item_entitlements SET revoked_at=now() WHERE source_gift_code_id=$1 AND revoked_at IS NULL")
            .bind(code_id).execute(&mut *tx).await?;
        sqlx::query("UPDATE commerce_activation_gift_codes SET state='revoked',revoked_at=now() WHERE id=$1 AND state IN ('issued','redeemed')")
            .bind(code_id).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.gift.revoke',$2,$3,'commerce-gift-v1')")
            .bind(actor_id).bind(code_id).bind(format!("reason={reason}")).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(true)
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
        let snapshot = load_sale_snapshot(&mut *tx, product_id).await?;
        let batch_id = new_id("batch")?;
        let code_id = new_id("ac")?;
        let (plain, sealed) = vault
            .issue_with_version(&code_id, key_version)
            .map_err(|_| CommerceError::CorruptCode)?;
        sqlx::query("INSERT INTO commerce_activation_batches(id,product_id,channel,quantity,created_by,external_order_id,payment_evidence) VALUES($1,$2,$3,1,$4,$5,$6)")
            .bind(&batch_id).bind(product_id).bind(channel).bind(created_by).bind(external_order_id).bind(payment_evidence)
            .execute(&mut *tx).await?;
        sqlx::query("INSERT INTO commerce_activation_codes(id,product_id,channel,external_order_id,lookup_digest,sealed_code,key_version,price_minor,currency,content_kind,content_id,title_snapshot,resource_sha256,resource_size_bytes,resource_file_name,resource_mime_type,batch_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)")
            .bind(&code_id).bind(product_id).bind(channel).bind(external_order_id)
            .bind(sealed.lookup.to_vec()).bind(&sealed.ciphertext).bind(key_version)
            .bind(snapshot.price_minor).bind(&snapshot.currency).bind(&snapshot.content_kind)
            .bind(&snapshot.content_id).bind(&snapshot.title)
            .bind(&snapshot.resource_sha256).bind(snapshot.resource_size_bytes)
            .bind(&snapshot.resource_file_name).bind(&snapshot.resource_mime_type)
            .bind(&batch_id).execute(&mut *tx).await?;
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
        let row=sqlx::query("SELECT id,product_id,sealed_code,lookup_digest,state,source_order_id,redeemed_by_parent_id,key_version,price_minor,currency,content_kind,content_id,title_snapshot,resource_sha256,resource_size_bytes,resource_file_name,resource_mime_type FROM commerce_activation_codes WHERE lookup_digest=ANY($1::bytea[]) FOR UPDATE")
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
        // The voucher is the immutable sale record. The current SKU may have
        // changed price/title/content mapping since the external payment.
        let amount: i64 = row.try_get("price_minor")?;
        let currency: String = row.try_get("currency")?;
        let content_kind: String = row.try_get("content_kind")?;
        let content_id: String = row.try_get("content_id")?;
        let title: String = row.try_get("title_snapshot")?;
        let resource_sha256: Option<String> = row.try_get("resource_sha256")?;
        let resource_size_bytes: Option<i64> = row.try_get("resource_size_bytes")?;
        let resource_file_name: Option<String> = row.try_get("resource_file_name")?;
        let resource_mime_type: Option<String> = row.try_get("resource_mime_type")?;

        // Current rights can be revoked, but mutable price/content fields never
        // replace the paid snapshot.
        let approval = sqlx::query(
            "SELECT rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 FOR SHARE"
        ).bind(&product_id).fetch_optional(&mut *tx).await?.ok_or(CommerceError::InvalidProduct)?;
        if !approval.try_get::<bool, _>("rights_approved")?
            || !approval.try_get::<bool, _>("delivery_verified")?
            || !approval.try_get::<bool, _>("access_restricted")?
        {
            return Err(CommerceError::InvalidProduct);
        }
        let snapshot = SaleSnapshot {
            price_minor: amount,
            currency: currency.clone(),
            content_kind: content_kind.clone(),
            content_id: content_id.clone(),
            title: title.clone(),
            resource_sha256,
            resource_size_bytes,
            resource_file_name,
            resource_mime_type,
        };
        if content_kind == "resource" {
            let asset = sqlx::query(
                "SELECT sha256,size_bytes,file_name,mime_type FROM billing_resource_assets WHERE resource_id=$1 AND rights_approved=true AND delivery_verified=true FOR SHARE"
            ).bind(&content_id).fetch_optional(&mut *tx).await?.ok_or(CommerceError::InvalidProduct)?;
            let current_sha: String = asset.try_get::<String, _>("sha256")?.trim().to_string();
            let current_size: i64 = asset.try_get("size_bytes")?;
            let current_name: String = asset.try_get("file_name")?;
            let current_mime: String = asset.try_get("mime_type")?;
            if snapshot.resource_sha256.as_deref() != Some(current_sha.as_str())
                || snapshot.resource_size_bytes != Some(current_size)
                || snapshot.resource_file_name.as_deref() != Some(current_name.as_str())
                || snapshot.resource_mime_type.as_deref() != Some(current_mime.as_str())
            {
                return Err(CommerceError::InvalidProduct);
            }
        }
        snapshot.verify_resource()?;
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

    /// Exact-match lookup for the authenticated commerce administrator.
    /// Results omit plaintext codes and buyer identifiers; the access audit is
    /// committed in the same transaction as the lookup.
    pub async fn lookup_activation_codes(
        &self,
        lookup: &str,
        actor_id: &str,
    ) -> Result<Vec<serde_json::Value>, CommerceError> {
        let lookup = lookup.trim();
        if lookup.is_empty() || lookup.len() > 200 || actor_id.trim().is_empty() {
            return Err(CommerceError::InvalidCode);
        }
        let mut tx = self.pool.begin().await?;
        let rows = sqlx::query(
            "SELECT c.id,c.product_id,c.channel,c.external_order_id,c.state,c.price_minor,c.currency,c.title_snapshot,c.created_at::text AS created_at,c.redeemed_at::text AS redeemed_at,c.revoked_at::text AS revoked_at,c.source_order_id,bo.state AS source_order_state FROM commerce_activation_codes c LEFT JOIN billing_orders bo ON bo.id=c.source_order_id WHERE c.id=$1 OR c.external_order_id=$1 ORDER BY c.created_at DESC LIMIT 20",
        )
        .bind(lookup)
        .fetch_all(&mut *tx)
        .await?;
        let items: Result<Vec<serde_json::Value>, CommerceError> = rows
            .into_iter()
            .map(|row| {
                Ok(serde_json::json!({
                    "codeId": row.try_get::<String, _>("id")?,
                    "productId": row.try_get::<String, _>("product_id")?,
                    "channel": row.try_get::<String, _>("channel")?,
                    "externalOrderId": row.try_get::<Option<String>, _>("external_order_id")?,
                    "state": row.try_get::<String, _>("state")?,
                    "priceMinor": row.try_get::<i64, _>("price_minor")?,
                    "currency": row.try_get::<String, _>("currency")?,
                    "title": row.try_get::<String, _>("title_snapshot")?,
                    "createdAt": row.try_get::<String, _>("created_at")?,
                    "redeemedAt": row.try_get::<Option<String>, _>("redeemed_at")?,
                    "revokedAt": row.try_get::<Option<String>, _>("revoked_at")?,
                    "sourceOrderId": row.try_get::<Option<String>, _>("source_order_id")?,
                    "sourceOrderState": row.try_get::<Option<String>, _>("source_order_state")?
                }))
            })
            .collect();
        let items = items?;
        let lookup_digest = hex::encode(Sha256::digest(lookup.as_bytes()));
        let decision = format!("exact_match_lookup;result_count={}", items.len());
        sqlx::query("INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.lookup',$2,$3,'commerce-v1')")
            .bind(actor_id)
            .bind(format!("sha256:{lookup_digest}"))
            .bind(decision)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        Ok(items)
    }

    /// Operator-confirmed revocation. External refund evidence must be verified before calling.
    pub async fn revoke(
        &self,
        code_id: &str,
        expected_external_order_id: &str,
        actor_id: &str,
        reason: &str,
    ) -> Result<bool, CommerceError> {
        if actor_id.trim().is_empty()
            || reason.trim().is_empty()
            || expected_external_order_id.trim().is_empty()
            || expected_external_order_id.len() > 200
            || reason.len() > 500
        {
            return Err(CommerceError::InvalidCode);
        }
        let mut tx = self.pool.begin().await?;
        let row = sqlx::query(
            "SELECT state,source_order_id,external_order_id FROM commerce_activation_codes WHERE id=$1 FOR UPDATE",
        )
        .bind(code_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(CommerceError::InvalidCode)?;
        let state: String = row.try_get("state")?;
        let order: Option<String> = row.try_get("source_order_id")?;
        let external_order_id: Option<String> = row.try_get("external_order_id")?;
        if external_order_id.as_deref() != Some(expected_external_order_id) {
            return Err(CommerceError::RefundOrderMismatch);
        }
        if state == "revoked" {
            tx.commit().await?;
            return Ok(false);
        }
        if let Some(order_id) = order {
            sqlx::query("UPDATE billing_orders SET state='refunded',refunded_at=now() WHERE id=$1 AND state='paid'")
                .bind(&order_id).execute(&mut *tx).await?;
            sqlx::query("UPDATE billing_item_entitlements SET revoked_at=now() WHERE source_order_id=$1 AND revoked_at IS NULL")
                .bind(&order_id).execute(&mut *tx).await?;
        }
        sqlx::query("UPDATE commerce_activation_codes SET state='revoked',revoked_at=now() WHERE id=$1 AND state IN ('issued','redeemed')")
            .bind(code_id).execute(&mut *tx).await?;
        let audit_decision =
            format!("external_order={expected_external_order_id};refund_evidence={reason}");
        sqlx::query("INSERT INTO billing_access_audit(actor_id,capability,resource_key,decision,policy_version) VALUES($1,'commerce.activation.revoke',$2,$3,'commerce-v1')")
            .bind(actor_id).bind(code_id).bind(audit_decision).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commerce::CodeVault;

    #[test]
    fn private_resource_requires_real_file_and_exact_sha256() {
        use std::{fs, os::unix::fs::symlink};
        let mut random = [0u8; 16];
        aes_gcm::aead::OsRng.try_fill_bytes(&mut random).unwrap();
        let root = std::env::temp_dir().join(format!("socthink-resource-{}", hex::encode(random)));
        fs::create_dir_all(&root).unwrap();
        let bytes = b"private approved resource fixture";
        let digest = hex::encode(Sha256::digest(bytes));
        let prefix = root.join(&digest[..2]);
        fs::create_dir_all(&prefix).unwrap();
        let file = prefix.join(format!("{digest}.bin"));
        assert!(
            verify_private_resource_file(
                &root,
                &digest,
                bytes.len() as i64,
                "fixture.pdf",
                "application/pdf"
            )
            .is_err()
        );
        fs::write(&file, bytes).unwrap();
        assert!(
            verify_private_resource_file(
                &root,
                &digest,
                bytes.len() as i64,
                "fixture.pdf",
                "application/pdf"
            )
            .is_ok()
        );
        fs::write(&file, b"tampered").unwrap();
        assert!(
            verify_private_resource_file(
                &root,
                &digest,
                bytes.len() as i64,
                "fixture.pdf",
                "application/pdf"
            )
            .is_err()
        );
        fs::remove_file(&file).unwrap();
        let outside = root.join("outside.bin");
        fs::write(&outside, bytes).unwrap();
        symlink(&outside, &file).unwrap();
        assert!(
            verify_private_resource_file(
                &root,
                &digest,
                bytes.len() as i64,
                "fixture.pdf",
                "application/pdf"
            )
            .is_err()
        );
        fs::remove_dir_all(&root).unwrap();
    }

    #[tokio::test]
    #[ignore = "requires an isolated PostgreSQL database via SOCTHINK_COMMERCE_TEST_DATABASE_URL"]
    async fn postgres_batch_redeem_external_order_idempotency_and_revoke() {
        let url = std::env::var("SOCTHINK_COMMERCE_TEST_DATABASE_URL")
            .expect("isolated commerce test database URL is required");
        let store = CommerceStore::connect(&url).await.unwrap();
        // Use the exact production Wuhan buyout SKU/content mapping so card
        // redemption is proven to grant the same entitlement as direct WeChat.
        let product_id = "wuhan_2027_speaking_buyout_v1";
        sqlx::query("INSERT INTO billing_products(id,amount_minor,currency,enabled,product_kind,content_kind,content_id,rights_approved,delivery_verified,access_restricted,title_zh) VALUES($1,3990,'CNY',true,'item','exam','english-speaking:wuhan-2027',true,true,true,'武汉2027中考英语听说机考模拟软件') ON CONFLICT(id) DO UPDATE SET amount_minor=3990,currency='CNY',enabled=true,product_kind='item',content_kind='exam',content_id='english-speaking:wuhan-2027',title_zh='武汉2027中考英语听说机考模拟软件',rights_approved=true,delivery_verified=true,access_restricted=true")
            .bind(product_id).execute(&store.pool).await.unwrap();
        let vault = CodeVault::new([11; 32], [22; 32]).unwrap();
        let orders_before_test: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM billing_orders WHERE payer_parent_id='par_test_account' AND product_id=$1"
        ).bind(product_id).fetch_one(&store.pool).await.unwrap();
        let (test_code_id, test_code, test_code_expires) = store
            .issue_test_code(&vault, product_id, "par_test_account", "operator-test", 1)
            .await
            .unwrap();
        assert_eq!(test_code.len(), 32);
        assert!(test_code_id.starts_with("tac_"));
        assert!(!test_code_expires.is_empty());
        assert!(matches!(
            store
                .redeem_test_code(&vault, &test_code, "par_other_account")
                .await,
            Err(CommerceError::TestCodeAccountMismatch)
        ));
        let (test_entitlement_id, test_replayed, test_entitlement_expires) = store
            .redeem_test_code(&vault, &test_code, "par_test_account")
            .await
            .unwrap()
            .unwrap();
        assert!(!test_replayed);
        assert!(!test_entitlement_expires.is_empty());
        let (same_test_entitlement, test_replayed, _) = store
            .redeem_test_code(&vault, &test_code, "par_test_account")
            .await
            .unwrap()
            .unwrap();
        assert!(test_replayed);
        assert_eq!(same_test_entitlement, test_entitlement_id);
        let test_grant: (String,String,String) = sqlx::query_as(
            "SELECT payer_parent_id,content_kind,content_id FROM billing_test_item_entitlements WHERE id=$1"
        ).bind(&test_entitlement_id).fetch_one(&store.pool).await.unwrap();
        assert_eq!(
            test_grant,
            (
                "par_test_account".into(),
                "exam".into(),
                "english-speaking:wuhan-2027".into()
            )
        );
        let orders_after_test: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM billing_orders WHERE payer_parent_id='par_test_account' AND product_id=$1"
        ).bind(product_id).fetch_one(&store.pool).await.unwrap();
        assert_eq!(
            orders_after_test, orders_before_test,
            "test redemption must not create billing orders or revenue"
        );
        let expiring_test_code = store
            .issue_test_code(&vault, product_id, "par_test_account", "operator-test", 1)
            .await
            .unwrap();
        sqlx::query("UPDATE commerce_activation_test_codes SET created_at=now()-interval '11 minutes',expires_at=now()-interval '1 minute' WHERE id=$1")
            .bind(&expiring_test_code.0).execute(&store.pool).await.unwrap();
        assert!(matches!(
            store
                .redeem_test_code(&vault, &expiring_test_code.1, "par_test_account")
                .await,
            Err(CommerceError::TestCodeExpired)
        ));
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
        let lookup = store
            .lookup_activation_codes("xhs-test-order-001", "operator-test")
            .await
            .unwrap();
        assert_eq!(lookup.len(), 1);
        assert_eq!(lookup[0]["codeId"], external_code_id);
        assert_eq!(lookup[0]["state"], "issued");
        assert!(
            lookup[0].get("code").is_none(),
            "lookup must never expose plaintext activation codes"
        );
        assert!(
            lookup[0].get("parentId").is_none(),
            "lookup must not expose buyer account identifiers"
        );
        let lookup_audit: (String, String) = sqlx::query_as(
            "SELECT capability,resource_key FROM billing_access_audit WHERE actor_id='operator-test' AND capability='commerce.activation.lookup' ORDER BY id DESC LIMIT 1"
        ).fetch_one(&store.pool).await.unwrap();
        assert_eq!(lookup_audit.0, "commerce.activation.lookup");
        assert!(lookup_audit.1.starts_with("sha256:"));
        assert!(!lookup_audit.1.contains("xhs-test-order-001"));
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
        // Mutate the SKU after voucher issuance; redemption must preserve the paid snapshot.
        sqlx::query("UPDATE billing_products SET amount_minor=4990,content_id='mutated-content',title_zh='已变更商品' WHERE id=$1")
            .bind(product_id).execute(&store.pool).await.unwrap();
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
        let entitlement: (String,String,String) = sqlx::query_as(
            "SELECT payer_parent_id,content_kind,content_id FROM billing_item_entitlements WHERE source_order_id=$1",
        )
        .bind(&order)
        .fetch_one(&store.pool)
        .await
        .unwrap();
        assert_eq!(
            entitlement,
            (
                "par_test_account".to_string(),
                "exam".to_string(),
                "english-speaking:wuhan-2027".to_string()
            )
        );
        let sale: (i64, String, String, String) = sqlx::query_as(
            "SELECT price_minor,currency,content_id,title_snapshot FROM billing_orders WHERE id=$1",
        )
        .bind(&order)
        .fetch_one(&store.pool)
        .await
        .unwrap();
        assert_eq!(
            sale,
            (
                3990,
                "CNY".to_string(),
                "english-speaking:wuhan-2027".to_string(),
                "武汉2027中考英语听说机考模拟软件".to_string()
            )
        );
        let code_id: String = sqlx::query_scalar(
            "SELECT id FROM commerce_activation_codes WHERE batch_id=$1 AND lookup_digest=$2",
        )
        .bind(&batch)
        .bind(vault.lookup(&codes[0]).unwrap().to_vec())
        .fetch_one(&store.pool)
        .await
        .unwrap();
        sqlx::query("UPDATE commerce_activation_codes SET external_order_id='commerce-store-test-order' WHERE id=$1")
            .bind(&code_id).execute(&store.pool).await.unwrap();
        assert!(matches!(
            store
                .revoke(
                    &code_id,
                    "wrong-external-order",
                    "operator-test",
                    "verified test refund"
                )
                .await,
            Err(CommerceError::RefundOrderMismatch)
        ));
        store
            .revoke(
                &code_id,
                "commerce-store-test-order",
                "operator-test",
                "verified test refund",
            )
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
        sqlx::query("DELETE FROM billing_test_item_entitlements WHERE source_test_code_id IN (SELECT id FROM commerce_activation_test_codes WHERE created_by='operator-test' AND test_parent_id='par_test_account')")
            .execute(&store.pool).await.unwrap();
        sqlx::query("DELETE FROM commerce_activation_test_codes WHERE created_by='operator-test' AND test_parent_id='par_test_account'")
            .execute(&store.pool).await.unwrap();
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

    #[tokio::test]
    #[ignore = "requires isolated PostgreSQL and SOCTHINK_DIGITAL_FILES_DIR"]
    async fn postgres_resource_issue_and_redeem_require_approved_intact_asset() {
        let url = std::env::var("SOCTHINK_COMMERCE_TEST_DATABASE_URL").unwrap();
        let root = std::path::PathBuf::from(std::env::var("SOCTHINK_DIGITAL_FILES_DIR").unwrap());
        let store = CommerceStore::connect(&url).await.unwrap();
        let vault = CodeVault::new([31; 32], [32; 32]).unwrap();
        let product_id = "commerce-resource-product";
        let resource_id = "commerce-resource-test";
        let order_ref = format!("xhs-resource-test-{}", new_id("run").unwrap());
        let bytes = b"verified private commerce resource fixture";
        let digest = hex::encode(Sha256::digest(bytes));
        let prefix = root.join(&digest[..2]);
        std::fs::create_dir_all(&prefix).unwrap();
        let file = prefix.join(format!("{digest}.bin"));
        std::fs::write(&file, b"tampered").unwrap();

        sqlx::query("INSERT INTO billing_resource_assets(resource_id,sha256,size_bytes,file_name,mime_type,rights_approved,delivery_verified) VALUES($1,$2,$3,'wuhan-english-listening.pdf','application/pdf',true,true) ON CONFLICT(resource_id) DO UPDATE SET sha256=EXCLUDED.sha256,size_bytes=EXCLUDED.size_bytes,file_name=EXCLUDED.file_name,mime_type=EXCLUDED.mime_type,rights_approved=true,delivery_verified=true")
            .bind(resource_id).bind(&digest).bind(bytes.len() as i64)
            .execute(&store.pool).await.unwrap();
        sqlx::query("INSERT INTO billing_products(id,amount_minor,currency,enabled,product_kind,content_kind,content_id,rights_approved,delivery_verified,access_restricted,title_zh) VALUES($1,990,'CNY',true,'item','resource',$2,true,true,true,'武汉英语听说配套资料') ON CONFLICT(id) DO UPDATE SET amount_minor=990,currency='CNY',enabled=true,product_kind='item',content_kind='resource',content_id=EXCLUDED.content_id,rights_approved=true,delivery_verified=true,access_restricted=true,title_zh='武汉英语听说配套资料'")
            .bind(product_id).bind(resource_id).execute(&store.pool).await.unwrap();

        assert!(matches!(
            store
                .issue_for_external_order(
                    &vault,
                    product_id,
                    "xiaohongshu_personal",
                    &order_ref,
                    "operator-test",
                    "resource-payment-evidence",
                    1
                )
                .await,
            Err(CommerceError::InvalidProduct)
        ));
        std::fs::write(&file, bytes).unwrap();
        let (code_id, code, replayed) = store
            .issue_for_external_order(
                &vault,
                product_id,
                "xiaohongshu_personal",
                &order_ref,
                "operator-test",
                "resource-payment-evidence",
                1,
            )
            .await
            .unwrap();
        assert!(!replayed);

        std::fs::write(&file, b"tampered after issue").unwrap();
        assert!(matches!(
            store.redeem(&vault, &code, "par_resource_test").await,
            Err(CommerceError::InvalidProduct)
        ));
        std::fs::write(&file, bytes).unwrap();
        let (order_id, replayed) = store
            .redeem(&vault, &code, "par_resource_test")
            .await
            .unwrap();
        assert!(!replayed);
        let sale: (i64, String, String, String) = sqlx::query_as(
            "SELECT price_minor,currency,content_id,title_snapshot FROM billing_orders WHERE id=$1",
        )
        .bind(&order_id)
        .fetch_one(&store.pool)
        .await
        .unwrap();
        assert_eq!(
            sale,
            (
                990,
                "CNY".into(),
                resource_id.into(),
                "武汉英语听说配套资料".into()
            )
        );
        let _ = code_id;
    }
}
