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
    routing::post,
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
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct RevokeRequest {
    code_id: String,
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
            }),
        )
            .into_response(),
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
        .revoke(&input.code_id, &input.actor_id, &input.reason)
        .await
    {
        Ok(()) => (
            StatusCode::OK,
            Json(OkResponse {
                ok: true,
                revoked: true,
            }),
        )
            .into_response(),
        Err(error) => {
            let (status, body) = error_response(error);
            (status, body).into_response()
        }
    }
}

/// No commerce routes are mounted unless every private dependency is present.
/// The parent service remains loopback-only; this is not a public payment API.
pub async fn router_from_env() -> Result<Router, Box<dyn Error + Send + Sync>> {
    let (Ok(database_url), Ok(internal_key_raw)) = (
        env::var("SOCTHINK_BILLING_DATABASE_URL"),
        env::var("SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY"),
    ) else {
        return Ok(Router::new());
    };
    let internal_key = hex::decode(internal_key_raw.trim())?;
    if internal_key.len() != 32 {
        return Err("SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY must be 32 bytes of hex".into());
    }
    let mut hmac_key = [0u8; 32];
    hmac_key.copy_from_slice(&internal_key);

    let current_version: i32 = env::var("SOCTHINK_ACTIVATION_CURRENT_KEY_VERSION")
        .unwrap_or_else(|_| "1".into())
        .parse()?;
    let mut keys = Vec::new();
    for version in 1..=4 {
        let enc_name = format!("SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V{version}");
        let lookup_name = format!("SOCTHINK_ACTIVATION_LOOKUP_KEY_V{version}");
        let enc = env::var(&enc_name);
        let lookup = env::var(&lookup_name);
        match (enc, lookup) {
            (Ok(_), Err(_)) | (Err(_), Ok(_)) => {
                return Err(format!("both {enc_name} and {lookup_name} must be configured").into());
            }
            (Ok(_), Ok(_)) => keys.push((version, hex_key(&enc_name)?, hex_key(&lookup_name)?)),
            (Err(_), Err(_)) => {}
        }
    }
    let vault =
        Arc::new(CodeVault::new_versioned(current_version, keys).map_err(|e| e.to_string())?);
    let store = CommerceStore::connect(&database_url)
        .await
        .map_err(|error| {
            std::io::Error::other(format!("commerce database unavailable: {error:?}"))
        })?;
    let state = CommerceApiState {
        store,
        vault,
        hmac_key,
        issuance_enabled: env::var("SOCTHINK_ACTIVATION_ISSUANCE_ENABLED").as_deref() == Ok("1"),
        redemption_enabled: env::var("SOCTHINK_ACTIVATION_REDEMPTION_ENABLED").as_deref()
            == Ok("1"),
        revocation_enabled: env::var("SOCTHINK_ACTIVATION_REVOCATION_ENABLED").as_deref()
            == Ok("1"),
    };
    Ok(Router::new()
        .route("/internal/commerce/issue-code", post(issue_code))
        .route("/internal/commerce/redeem", post(redeem_code))
        .route("/internal/commerce/revoke-code", post(revoke_code))
        .with_state(state))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    fn signed_headers(path: &str, body: &[u8], key: &[u8; 32]) -> HeaderMap {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs()
            .to_string();
        let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(key).unwrap();
        mac.update(timestamp.as_bytes());
        mac.update(b"\n");
        mac.update(path.as_bytes());
        mac.update(b"\n");
        mac.update(body);
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-socthink-timestamp",
            HeaderValue::from_str(&timestamp).unwrap(),
        );
        headers.insert(
            "x-socthink-signature",
            HeaderValue::from_str(&hex::encode(mac.finalize().into_bytes())).unwrap(),
        );
        headers
    }

    #[test]
    fn internal_hmac_binds_path_and_exact_body() {
        let key = [7u8; 32];
        let body = br#"{"productId":"sku-1"}"#;
        let headers = signed_headers("/internal/commerce/issue-code", body, &key);
        assert!(signed_request(
            &headers,
            "/internal/commerce/issue-code",
            body,
            &key
        ));
        assert!(!signed_request(
            &headers,
            "/internal/commerce/revoke-code",
            body,
            &key
        ));
        assert!(!signed_request(
            &headers,
            "/internal/commerce/issue-code",
            br#"{"productId":"sku-2"}"#,
            &key
        ));
        assert!(!signed_request(
            &headers,
            "/internal/commerce/issue-code",
            &[b'x'; 8193],
            &key
        ));
    }
}
