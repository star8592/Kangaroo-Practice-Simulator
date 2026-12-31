//! Loopback-only commerce API. Next.js authenticates the browser session and
//! signs a short-lived internal request; Rust owns all billing DB mutations.
use crate::{
    commerce::CodeVault,
    commerce_store::{CommerceError, CommerceStore},
};
use axum::{
    Json, Router,
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
};
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::{
    env,
    error::Error,
    sync::Arc,
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Clone)]
struct CommerceApiState {
    store: CommerceStore,
    vault: Arc<CodeVault>,
    hmac_key: [u8; 32],
    issuance_enabled: bool,
    redemption_enabled: bool,
    revocation_enabled: bool,
    test_enabled: bool,
    gift_enabled: bool,
}

fn hex_key(name: &str) -> Result<[u8; 32], Box<dyn Error + Send + Sync>> {
    let raw = env::var(name)?;
    let bytes = hex::decode(raw.trim())?;
    if bytes.len() != 32 {
        return Err(format!("{name} must be 32 bytes of hex").into());
    }
    let mut key = [0u8; 32];
    key.copy_from_slice(&bytes);
    Ok(key)
}

fn signed_request(headers: &HeaderMap, path: &str, body: &[u8], key: &[u8; 32]) -> bool {
    if body.len() > 8192 {
        return false;
    }
    let Some(timestamp) = headers
        .get("x-socthink-timestamp")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<i64>().ok())
    else {
        return false;
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|v| v.as_secs() as i64)
        .unwrap_or_default();
    if timestamp.abs_diff(now) > 60 {
        return false;
    }
    let Some(signature) = headers
        .get("x-socthink-signature")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| hex::decode(v).ok())
    else {
        return false;
    };
    let Ok(mut mac) = <Hmac<Sha256> as Mac>::new_from_slice(key) else {
        return false;
    };
    mac.update(timestamp.to_string().as_bytes());
    mac.update(b"\n");
    mac.update(path.as_bytes());
    mac.update(b"\n");
    mac.update(body);
    mac.verify_slice(&signature).is_ok()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct IssueRequest {
    product_id: String,
    channel: String,
    external_order_id: String,
    payment_evidence: String,
    created_by: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct IssueResponse {
    ok: bool,
    code: String,
    code_id: String,
    replayed: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct IssueTestRequest {
    product_id: String,
    test_parent_id: String,
    actor_id: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct IssueTestResponse {
    ok: bool,
    code: String,
    code_id: String,
    expires_at: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct IssueGiftRequest {
    product_id: String,
    actor_id: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct IssueGiftResponse {
    ok: bool,
    code: String,
    code_id: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RevokeGiftRequest {
    code_id: String,
    actor_id: String,
    reason: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RedeemRequest {
    code: String,
    parent_id: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RedeemResponse {
    ok: bool,
    order_id: String,
    already_redeemed: bool,
    test_mode: bool,
    gift_mode: bool,
    expires_at: Option<String>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LookupRequest {
    lookup: String,
    actor_id: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LookupResponse {
    ok: bool,
    items: Vec<serde_json::Value>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RevokeRequest {
    code_id: String,
    external_order_id: String,
    actor_id: String,
    reason: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OkResponse {
    ok: bool,
    revoked: bool,
}

fn error_response(error: CommerceError) -> (StatusCode, Json<serde_json::Value>) {
    let (status, code) = match error {
        CommerceError::InvalidProduct => (StatusCode::CONFLICT, "PRODUCT_NOT_APPROVED_FOR_SALE"),
        CommerceError::InvalidBatch => (StatusCode::BAD_REQUEST, "INVALID_REQUEST"),
        CommerceError::InvalidCode => (StatusCode::NOT_FOUND, "INVALID_CODE"),
        CommerceError::AlreadyUsed => (StatusCode::CONFLICT, "CODE_ALREADY_USED"),
        CommerceError::RefundOrderMismatch => (StatusCode::CONFLICT, "REFUND_ORDER_MISMATCH"),
        CommerceError::TestCodeExpired => (StatusCode::GONE, "TEST_CODE_EXPIRED"),
        CommerceError::TestCodeAccountMismatch => {
            (StatusCode::FORBIDDEN, "TEST_CODE_ACCOUNT_MISMATCH")
        }
        CommerceError::GiftCodeAccountMismatch => {
            (StatusCode::FORBIDDEN, "GIFT_CODE_ACCOUNT_MISMATCH")
        }
        CommerceError::GiftCodeRevoked => (StatusCode::GONE, "CODE_REVOKED"),
        CommerceError::CorruptCode => (
            StatusCode::SERVICE_UNAVAILABLE,
            "COMMERCE_CRYPTO_UNAVAILABLE",
        ),
        CommerceError::Database(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            "COMMERCE_DATABASE_UNAVAILABLE",
        ),
    };
    (status, Json(serde_json::json!({"error": code})))
}

async fn healthz(State(state): State<CommerceApiState>) -> impl IntoResponse {
    match state.store.health_check().await {
        Ok(()) => (
            StatusCode::OK,
            Json(serde_json::json!({"ok":true,"service":"commerce"})),
        )
            .into_response(),
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"ok":false,"error":"COMMERCE_DATABASE_UNAVAILABLE"})),
        )
            .into_response(),
    }
}

async fn issue_code(
    State(state): State<CommerceApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    const PATH: &str = "/internal/commerce/issue-code";
    if !state.issuance_enabled {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error":"ISSUANCE_NOT_ENABLED"})),
        )
            .into_response();
    }
    if !state.redemption_enabled {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error":"REDEMPTION_NOT_ENABLED"})),
        )
            .into_response();
    }
    if !state.revocation_enabled {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error":"REVOCATION_NOT_ENABLED"})),
        )
            .into_response();
    }
    if !signed_request(&headers, PATH, &body, &state.hmac_key) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"INTERNAL_AUTH_REQUIRED"})),
        )
            .into_response();
    }
    let input: IssueRequest = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"INVALID_REQUEST"})),
            )
                .into_response();
        }
    };
    match state
        .store
        .issue_for_external_order(
            &state.vault,
            &input.product_id,
            &input.channel,
            &input.external_order_id,
            &input.created_by,
            &input.payment_evidence,
            state.vault.current_version(),
        )
        .await
    {
        Ok((code_id, code, replayed)) => {
            let status = if replayed {
                StatusCode::OK
            } else {
                StatusCode::CREATED
            };
            (
                status,
                Json(IssueResponse {
                    ok: true,
                    code,
                    code_id,
                    replayed,
                }),
            )
                .into_response()
        }
        Err(error) => {
            let (status, body) = error_response(error);
            (status, body).into_response()
        }
    }
}

async fn issue_test_code(
    State(state): State<CommerceApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    const PATH: &str = "/internal/commerce/issue-test-code";
    if !state.test_enabled {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error":"TEST_ISSUANCE_NOT_ENABLED"})),
        )
            .into_response();
    }
    if !signed_request(&headers, PATH, &body, &state.hmac_key) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"INTERNAL_AUTH_REQUIRED"})),
        )
            .into_response();
    }
    let input: IssueTestRequest = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"INVALID_REQUEST"})),
            )
                .into_response();
        }
    };
    match state
        .store
        .issue_test_code(
            &state.vault,
            &input.product_id,
            &input.test_parent_id,
            &input.actor_id,
            state.vault.current_version(),
        )
        .await
    {
        Ok((code_id, code, expires_at)) => (
            StatusCode::CREATED,
            Json(IssueTestResponse {
                ok: true,
                code,
                code_id,
                expires_at,
            }),
        )
            .into_response(),
        Err(error) => {
            let (status, body) = error_response(error);
            (status, body).into_response()
        }
    }
}

async fn issue_gift_code(
    State(state): State<CommerceApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    const PATH: &str = "/internal/commerce/issue-gift-code";
    if !state.gift_enabled {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error":"GIFT_ISSUANCE_NOT_ENABLED"})),
        )
            .into_response();
    }
    if !signed_request(&headers, PATH, &body, &state.hmac_key) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"INTERNAL_AUTH_REQUIRED"})),
        )
            .into_response();
    }
    let input: IssueGiftRequest = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"INVALID_REQUEST"})),
            )
                .into_response();
        }
    };
    match state
        .store
        .issue_gift_code(
            &state.vault,
            &input.product_id,
            &input.actor_id,
            state.vault.current_version(),
        )
        .await
    {
        Ok((code_id, code)) => (
            StatusCode::CREATED,
            Json(IssueGiftResponse {
                ok: true,
                code,
                code_id,
            }),
        )
            .into_response(),
        Err(error) => {
            let (status, body) = error_response(error);
            (status, body).into_response()
        }
    }
}

async fn revoke_gift_code(
    State(state): State<CommerceApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    const PATH: &str = "/internal/commerce/revoke-gift-code";
    if !state.gift_enabled || !state.revocation_enabled {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error":"GIFT_REVOCATION_NOT_ENABLED"})),
        )
            .into_response();
    }
    if !signed_request(&headers, PATH, &body, &state.hmac_key) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"INTERNAL_AUTH_REQUIRED"})),
        )
            .into_response();
    }
    let input: RevokeGiftRequest = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"INVALID_REQUEST"})),
            )
                .into_response();
        }
    };
    match state
        .store
        .revoke_gift_code(&input.code_id, &input.actor_id, &input.reason)
        .await
    {
        Ok(revoked) => (StatusCode::OK, Json(OkResponse { ok: true, revoked })).into_response(),
        Err(error) => {
            let (status, body) = error_response(error);
            (status, body).into_response()
        }
    }
}

async fn redeem_code(
    State(state): State<CommerceApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    const PATH: &str = "/internal/commerce/redeem";
    if !signed_request(&headers, PATH, &body, &state.hmac_key) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"INTERNAL_AUTH_REQUIRED"})),
        )
            .into_response();
    }
    let input: RedeemRequest = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"INVALID_REQUEST"})),
            )
                .into_response();
        }
    };
    if !state.gift_enabled && !state.test_enabled && !state.redemption_enabled {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error":"REDEMPTION_NOT_ENABLED"})),
        )
            .into_response();
    }
    if state.gift_enabled {
        match state
            .store
            .redeem_gift_code(&state.vault, &input.code, &input.parent_id)
            .await
        {
            Ok(Some((entitlement_id, already_redeemed))) => {
                return (
                    StatusCode::OK,
                    Json(RedeemResponse {
                        ok: true,
                        order_id: entitlement_id,
                        already_redeemed,
                        test_mode: false,
                        gift_mode: true,
                        expires_at: None,
                    }),
                )
                    .into_response();
            }
            Ok(None) => {}
            Err(error) => {
                let (status, body) = error_response(error);
                return (status, body).into_response();
            }
        }
    }
    if state.test_enabled {
        match state
            .store
            .redeem_test_code(&state.vault, &input.code, &input.parent_id)
            .await
        {
            Ok(Some((entitlement_id, already_redeemed, expires_at))) => {
                return (
                    StatusCode::OK,
                    Json(RedeemResponse {
                        ok: true,
                        order_id: entitlement_id,
                        already_redeemed,
                        test_mode: true,
                        gift_mode: false,
                        expires_at: Some(expires_at),
                    }),
                )
                    .into_response();
            }
            Ok(None) => {}
            Err(error) => {
                let (status, body) = error_response(error);
                return (status, body).into_response();
            }
        }
    }
    if !state.redemption_enabled {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error":"REDEMPTION_NOT_ENABLED"})),
        )
            .into_response();
    }
    match state
        .store
        .redeem(&state.vault, &input.code, &input.parent_id)
        .await
    {
        Ok((order_id, already_redeemed)) => (
            StatusCode::OK,
            Json(RedeemResponse {
                ok: true,
                order_id,
                already_redeemed,
                test_mode: false,
                gift_mode: false,
                expires_at: None,
            }),
        )
            .into_response(),
        Err(error) => {
            let (status, body) = error_response(error);
            (status, body).into_response()
        }
    }
}

async fn lookup_activation_codes(
    State(state): State<CommerceApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    const PATH: &str = "/internal/commerce/lookup-activation";
    if !signed_request(&headers, PATH, &body, &state.hmac_key) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"INTERNAL_AUTH_REQUIRED"})),
        )
            .into_response();
    }
    let input: LookupRequest = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"INVALID_REQUEST"})),
            )
                .into_response();
        }
    };
    match state
        .store
        .lookup_activation_codes(&input.lookup, &input.actor_id)
        .await
    {
        Ok(items) => (StatusCode::OK, Json(LookupResponse { ok: true, items })).into_response(),
        Err(error) => {
            let (status, body) = error_response(error);
            (status, body).into_response()
        }
    }
}

async fn revoke_code(
    State(state): State<CommerceApiState>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    const PATH: &str = "/internal/commerce/revoke-code";
    if !signed_request(&headers, PATH, &body, &state.hmac_key) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"INTERNAL_AUTH_REQUIRED"})),
        )
            .into_response();
    }
    let input: RevokeRequest = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"INVALID_REQUEST"})),
            )
                .into_response();
        }
    };
    match state
        .store
        .revoke(
            &input.code_id,
            &input.external_order_id,
            &input.actor_id,
            &input.reason,
        )
        .await
    {
        Ok(revoked) => (StatusCode::OK, Json(OkResponse { ok: true, revoked })).into_response(),
        Err(error) => {
            let (status, body) = error_response(error);
            (status, body).into_response()
        }
    }
}

fn disabled_or_required(
    reason: &'static str,
    required: bool,
) -> Result<Router, Box<dyn Error + Send + Sync>> {
    if required {
        return Err(reason.into());
    }
    eprintln!("{reason}");
    Ok(Router::new())
}

/// Commerce remains optional in the shared catalogue process. A dedicated
/// commerce service sets SOCTHINK_COMMERCE_REQUIRED=1 so missing DB/keys
/// fail startup instead of silently serving an empty router.
pub async fn router_from_env() -> Result<Router, Box<dyn Error + Send + Sync>> {
    let required = env::var("SOCTHINK_COMMERCE_REQUIRED").as_deref() == Ok("1");
    let (Ok(database_url), Ok(internal_key_raw)) = (
        env::var("SOCTHINK_BILLING_DATABASE_URL"),
        env::var("SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY"),
    ) else {
        return disabled_or_required(
            "COMMERCE_CONFIG_MISSING: billing database or internal HMAC key",
            required,
        );
    };
    let internal_key = match hex::decode(internal_key_raw.trim()) {
        Ok(value) if value.len() == 32 => value,
        _ => {
            return disabled_or_required("COMMERCE_CONFIG_INVALID: internal HMAC key", required);
        }
    };
    let mut hmac_key = [0u8; 32];
    hmac_key.copy_from_slice(&internal_key);

    let current_version: i32 = match env::var("SOCTHINK_ACTIVATION_CURRENT_KEY_VERSION")
        .unwrap_or_else(|_| "1".into())
        .parse()
    {
        Ok(value) if value > 0 => value,
        _ => {
            return disabled_or_required(
                "COMMERCE_CONFIG_INVALID: activation key version",
                required,
            );
        }
    };
    let mut keys = Vec::new();
    for version in 1..=4 {
        let enc_name = format!("SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V{version}");
        let lookup_name = format!("SOCTHINK_ACTIVATION_LOOKUP_KEY_V{version}");
        let enc = env::var(&enc_name);
        let lookup = env::var(&lookup_name);
        match (enc, lookup) {
            (Ok(_), Err(_)) | (Err(_), Ok(_)) => {
                return disabled_or_required(
                    "COMMERCE_CONFIG_INVALID: activation key pair incomplete",
                    required,
                );
            }
            (Ok(_), Ok(_)) => {
                let encryption = match hex_key(&enc_name) {
                    Ok(value) => value,
                    Err(_) => {
                        return disabled_or_required(
                            "COMMERCE_CONFIG_INVALID: activation encryption key",
                            required,
                        );
                    }
                };
                let lookup = match hex_key(&lookup_name) {
                    Ok(value) => value,
                    Err(_) => {
                        return disabled_or_required(
                            "COMMERCE_CONFIG_INVALID: activation lookup key",
                            required,
                        );
                    }
                };
                keys.push((version, encryption, lookup));
            }
            (Err(_), Err(_)) => {}
        }
    }
    if keys
        .iter()
        .any(|(_, encryption, lookup)| *encryption == hmac_key || *lookup == hmac_key)
    {
        return disabled_or_required(
            "COMMERCE_CONFIG_INVALID: HMAC key overlaps activation key",
            required,
        );
    }
    let vault = match CodeVault::new_versioned(current_version, keys) {
        Ok(value) => Arc::new(value),
        Err(_) => {
            return disabled_or_required("COMMERCE_CONFIG_INVALID: activation key ring", required);
        }
    };
    let store = match CommerceStore::connect(&database_url).await {
        Ok(value) => value,
        Err(_) => {
            return disabled_or_required("COMMERCE_DATABASE_UNAVAILABLE", required);
        }
    };
    let state = CommerceApiState {
        store,
        vault,
        hmac_key,
        issuance_enabled: env::var("SOCTHINK_ACTIVATION_ISSUANCE_ENABLED").as_deref() == Ok("1"),
        redemption_enabled: env::var("SOCTHINK_ACTIVATION_REDEMPTION_ENABLED").as_deref()
            == Ok("1"),
        revocation_enabled: env::var("SOCTHINK_ACTIVATION_REVOCATION_ENABLED").as_deref()
            == Ok("1"),
        gift_enabled: env::var("SOCTHINK_ACTIVATION_GIFT_ENABLED").as_deref() == Ok("1"),
        test_enabled: env::var("SOCTHINK_ACTIVATION_TEST_ENABLED").as_deref() == Ok("1"),
    };
    eprintln!(
        "SOCTHINK_COMMERCE_API_READY issuance={} redemption={} revocation={} test={} gift={}",
        env::var("SOCTHINK_ACTIVATION_ISSUANCE_ENABLED").as_deref() == Ok("1"),
        env::var("SOCTHINK_ACTIVATION_REDEMPTION_ENABLED").as_deref() == Ok("1"),
        env::var("SOCTHINK_ACTIVATION_REVOCATION_ENABLED").as_deref() == Ok("1"),
        env::var("SOCTHINK_ACTIVATION_TEST_ENABLED").as_deref() == Ok("1"),
        env::var("SOCTHINK_ACTIVATION_GIFT_ENABLED").as_deref() == Ok("1"),
    );
    Ok(Router::new()
        .route("/internal/commerce/healthz", get(healthz))
        .route("/internal/commerce/issue-code", post(issue_code))
        .route("/internal/commerce/issue-test-code", post(issue_test_code))
        .route("/internal/commerce/issue-gift-code", post(issue_gift_code))
        .route(
            "/internal/commerce/revoke-gift-code",
            post(revoke_gift_code),
        )
        .route("/internal/commerce/redeem", post(redeem_code))
        .route("/internal/commerce/revoke-code", post(revoke_code))
        .route(
            "/internal/commerce/lookup-activation",
            post(lookup_activation_codes),
        )
        .with_state(state))
}

#[cfg(test)]
mod runtime_mode_tests {
    use super::*;

    #[test]
    fn dedicated_commerce_mode_fails_closed_but_shared_catalog_mode_remains_optional() {
        assert!(disabled_or_required("required config missing", true).is_err());
        assert!(disabled_or_required("optional config missing", false).is_ok());
    }
}
