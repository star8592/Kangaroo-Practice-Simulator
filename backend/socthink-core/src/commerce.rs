//! Rust-owned, isolated voucher preview API.
//!
//! This module deliberately refuses production configuration. It reads the
//! existing WeChat parent session and site-owner records without modifying
//! them, and uses the central billing database's isolated voucher draft schema.
//! It never creates a second identity store or payment ledger.
use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use hmac::{Hmac, Mac};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::Sha256;
use sqlx::{PgPool, Row, postgres::PgPoolOptions};
use std::{
    env, fs,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};
use url::Url;

type HmacSha256 = Hmac<Sha256>;
const PARENT_SESSION_COOKIE: &str = "socthink_parent_session";
const SESSION_SECRET_FILE: &str = "parent-session-secret.txt";
const PARENTS_FILE: &str = "parents.json";
const SITE_OWNER_FILE: &str = "site-owner-binding.json";

#[derive(Clone)]
pub struct CommerceState {
    pool: PgPool,
    user_data_dir: PathBuf,
    public_origin: String,
    lookup_key: Vec<u8>,
    research_archive_key: Option<Vec<u8>>,
    research_ticket_key: Option<Vec<u8>>,
    legacy_research_archive_fixture: bool,
}

impl CommerceState {
    pub async fn from_env() -> Result<Self, Box<dyn std::error::Error + Send + Sync>> {
        let node_env = env::var("NODE_ENV").unwrap_or_default();
        let preview_flag = env::var("SOCTHINK_VOUCHER_PREVIEW").unwrap_or_default();
        let database_url = env::var("SOCTHINK_BILLING_DATABASE_URL")?;
        let public_origin = env::var("SOCTHINK_PUBLIC_ORIGIN")?;
        let lookup_key_hex = env::var("SOCTHINK_VOUCHER_PREVIEW_LOOKUP_KEY")?;
        if !voucher_preview_gate(
            &node_env,
            &preview_flag,
            &database_url,
            &public_origin,
            &lookup_key_hex,
        ) {
            return Err(
                "voucher preview is disabled outside an isolated localhost *_ci database".into(),
            );
        }

        let user_data_dir = PathBuf::from(env::var("SOCTHINK_USER_DATA_DIR")?);
        if !user_data_dir.is_dir()
            || !user_data_dir.join(SESSION_SECRET_FILE).is_file()
            || !user_data_dir.join(PARENTS_FILE).is_file()
        {
            return Err("existing parent identity store is unavailable".into());
        }
        let lookup_key = decode_hex(&lookup_key_hex).ok_or("invalid voucher lookup key")?;
        let research_archive_key = match env::var("SOCTHINK_RESEARCH_ARCHIVE_KEY") {
            Ok(v) => Some(
                decode_hex(&v)
                    .filter(|k| k != &lookup_key)
                    .ok_or("invalid or reused archive key")?,
            ),
            Err(env::VarError::NotPresent) => None,
            Err(e) => return Err(e.into()),
        };
        let research_ticket_key = match env::var("SOCTHINK_RESEARCH_TICKET_KEY") {
            Ok(v) => Some(
                decode_hex(&v)
                    .filter(|k| k != &lookup_key && Some(k) != research_archive_key.as_ref())
                    .ok_or("invalid or reused research ticket key")?,
            ),
            Err(env::VarError::NotPresent) => None,
            Err(e) => return Err(e.into()),
        };
        // Explicit opt-in to old synthetic fixture ingestion, never default.
        let legacy_research_archive_fixture = match env::var("SOCTHINK_RESEARCH_LEGACY_FIXTURE") {
            Err(env::VarError::NotPresent) => false,
            Ok(v) if v == "0" => false,
            Ok(v) if v == "1" => true,
            _ => return Err("invalid research fixture flag".into()),
        };
        let pool = PgPoolOptions::new()
            .max_connections(8)
            .connect(&database_url)
            .await?;

        Ok(Self {
            pool,
            user_data_dir,
            public_origin,
            lookup_key,
            research_archive_key,
            research_ticket_key,
            legacy_research_archive_fixture,
        })
    }
}

pub fn commerce_router(state: CommerceState) -> Router {
    Router::new()
        .route("/healthz", get(health))
        .route("/api/platform/admin/commerce", get(admin_commerce))
        .route(
            "/internal/research/wuhan/archive",
            post(archive_research_report).layer(DefaultBodyLimit::max(262144)),
        )
        .route(
            "/internal/research/wuhan/complete-scoring",
            post(complete_scoring_report).layer(DefaultBodyLimit::max(262144)),
        )
        .route(
            "/api/platform/research/wuhan/tickets/{paper}",
            post(issue_research_ticket).layer(DefaultBodyLimit::max(128)),
        )
        .route(
            "/internal/research/wuhan/check-attempt",
            post(check_research_attempt).layer(DefaultBodyLimit::max(512)),
        )
        .route(
            "/internal/research/wuhan/claim-ticket",
            post(claim_research_ticket).layer(DefaultBodyLimit::max(512)),
        )
        .route("/api/platform/billing/exam-access", get(exam_access))
        .route(
            "/api/platform/research/wuhan/reports/{id}",
            get(research_report),
        )
        .route(
            "/api/platform/billing/redeem",
            post(redeem_voucher).layer(DefaultBodyLimit::max(256)),
        )
        .with_state(state)
}

async fn health() -> &'static str {
    "ok"
}

fn voucher_preview_gate(
    node_env: &str,
    preview_flag: &str,
    database_url: &str,
    public_origin: &str,
    lookup_key_hex: &str,
) -> bool {
    if node_env == "production" || preview_flag != "1" || decode_hex(lookup_key_hex).is_none() {
        return false;
    }
    let Ok(database) = Url::parse(database_url) else {
        return false;
    };
    let Ok(origin) = Url::parse(public_origin) else {
        return false;
    };
    let local_database = matches!(database.host_str(), Some("127.0.0.1" | "localhost"));
    let local_origin = matches!(origin.host_str(), Some("127.0.0.1" | "localhost"));
    let isolated_database = database.path().trim_start_matches('/').ends_with("_ci");
    local_database && local_origin && isolated_database
}

fn decode_hex(value: &str) -> Option<Vec<u8>> {
    if value.len() != 64 || !value.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let mut result = Vec::with_capacity(32);
    for pair in value.as_bytes().chunks_exact(2) {
        let hi = (pair[0] as char).to_digit(16)?;
        let lo = (pair[1] as char).to_digit(16)?;
        result.push(((hi << 4) | lo) as u8);
    }
    Some(result)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionClaims {
    uid: String,
    #[serde(default)]
    ver: Option<u64>,
    exp: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ParentRecord {
    id: String,
    #[serde(default)]
    active: Option<bool>,
    #[serde(default)]
    session_version: Option<u64>,
    #[serde(default)]
    wechat_id: Option<String>,
    #[serde(default)]
    wechat_open_id: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SiteOwnerBinding {
    version: u8,
    parent_id: String,
    contact_email: String,
    bound_at: f64,
    granted_by_admin_id: String,
}

fn valid_parent_id(value: &str) -> bool {
    let Some(hex) = value.strip_prefix("par_") else {
        return false;
    };
    (16..=48).contains(&hex.len())
        && hex
            .bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn valid_contact_email(value: &str) -> bool {
    if value.len() > 254 || value.chars().any(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = value.split_once('@') else {
        return false;
    };
    !local.is_empty()
        && !domain.is_empty()
        && !domain.contains('@')
        && domain.split('.').count() >= 2
        && domain.split('.').all(|part| !part.is_empty())
}

fn valid_site_owner_binding(binding: &SiteOwnerBinding, user_id: &str) -> bool {
    binding.version == 1
        && valid_parent_id(&binding.parent_id)
        && binding.parent_id == user_id
        && valid_contact_email(&binding.contact_email)
        && binding.bound_at.is_finite()
        && !binding.granted_by_admin_id.trim().is_empty()
}

fn cookie_value(headers: &HeaderMap, name: &str) -> Option<String> {
    let raw = headers.get(header::COOKIE)?.to_str().ok()?;
    raw.split(';').find_map(|part| {
        let (key, value) = part.trim().split_once('=')?;
        (key == name).then(|| value.trim().to_string())
    })
}

fn current_parent(headers: &HeaderMap, state: &CommerceState) -> Option<ParentRecord> {
    let token = cookie_value(headers, PARENT_SESSION_COOKIE)?;
    if token.len() > 4096 {
        return None;
    }
    let (body, signature) = token.split_once('.')?;
    if body.is_empty() || signature.is_empty() || signature.contains('.') {
        return None;
    }

    let secret = fs::read_to_string(state.user_data_dir.join(SESSION_SECRET_FILE)).ok()?;
    let signature_bytes = URL_SAFE_NO_PAD.decode(signature).ok()?;
    let mut mac = HmacSha256::new_from_slice(secret.trim().as_bytes()).ok()?;
    mac.update(body.as_bytes());
    mac.verify_slice(&signature_bytes).ok()?;

    let claims: SessionClaims = serde_json::from_slice(&URL_SAFE_NO_PAD.decode(body).ok()?).ok()?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
    if claims.uid.is_empty() || claims.exp < now {
        return None;
    }

    let parents_raw = fs::read_to_string(state.user_data_dir.join(PARENTS_FILE)).ok()?;
    let parents: Vec<ParentRecord> = serde_json::from_str(&parents_raw).ok()?;
    let user = parents.into_iter().find(|p| p.id == claims.uid)?;
    if user.active.unwrap_or(true) == false
        || user.session_version.unwrap_or(1).max(1) != claims.ver.unwrap_or(1)
        || !(user
            .wechat_id
            .as_deref()
            .is_some_and(|v| !v.trim().is_empty())
            || user
                .wechat_open_id
                .as_deref()
                .is_some_and(|v| !v.trim().is_empty()))
    {
        return None;
    }
    Some(user)
}

fn is_site_owner(user: &ParentRecord, state: &CommerceState) -> bool {
    let raw = match fs::read_to_string(state.user_data_dir.join(SITE_OWNER_FILE)) {
        Ok(value) => value,
        Err(_) => return false,
    };
    serde_json::from_str::<SiteOwnerBinding>(&raw)
        .map(|binding| valid_site_owner_binding(&binding, &user.id))
        .unwrap_or(false)
}

fn private_json(status: StatusCode, body: Value) -> Response {
    let mut response = (status, Json(body)).into_response();
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store, max-age=0"),
    );
    response
        .headers_mut()
        .insert(header::VARY, HeaderValue::from_static("Cookie"));
    response
}

// This route exists only inside the already gated localhost commerce preview.
// No public upload or caller-supplied owner; the research archive cannot bill.
async fn research_report(
    State(state): State<CommerceState>,
    Path(id): Path<String>,
    headers: HeaderMap,
) -> Response {
    let user = match auth_or_response(&headers, &state) {
        Ok(u) => u,
        Err(r) => return r,
    };
    if id.len() != 32
        || !id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return private_json(StatusCode::NOT_FOUND, json!({"code":"REPORT_NOT_FOUND"}));
    }
    let result = sqlx::query_scalar::<_, Option<Value>>(
        "SELECT exam_access_draft.read_research_report($1,$2)",
    )
    .bind(&user.id)
    .bind(&id)
    .fetch_one(&state.pool)
    .await;
    match result {
        Ok(Some(report)) => private_json(StatusCode::OK, report),
        Ok(None) if env::var("SOCTHINK_WUHAN_ASYNC_PREVIEW").as_deref() == Ok("1") => {
            // Same authenticated owner scope. A queue receipt is not a report.
            let job = sqlx::query_scalar::<_, Option<Value>>(
                "SELECT exam_access_draft.read_research_scoring($1,$2)",
            )
            .bind(&user.id)
            .bind(&id)
            .fetch_one(&state.pool)
            .await;
            match job {
                Ok(Some(job)) => match job.get("state").and_then(Value::as_str) {
                    Some("queued" | "leased") => private_json(StatusCode::ACCEPTED,
                        json!({"code":"SCORING_PENDING","attempt_id":id,"state":job["state"],"billable":false})),
                    Some("failed") => private_json(StatusCode::OK,
                        json!({"code":"SCORING_FAILED","attempt_id":id,"state":"failed","billable":false})),
                    _ => private_json(StatusCode::SERVICE_UNAVAILABLE,json!({"code":"TEMPORARILY_UNAVAILABLE"})),
                },
                Ok(None) => private_json(StatusCode::NOT_FOUND,json!({"code":"REPORT_NOT_FOUND"})),
                Err(_) => private_json(StatusCode::SERVICE_UNAVAILABLE,json!({"code":"TEMPORARILY_UNAVAILABLE"})),
            }
        }
        Ok(None) => private_json(StatusCode::NOT_FOUND, json!({"code":"REPORT_NOT_FOUND"})),
        Err(_) => private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        ),
    }
}

// Independently validate optional practice points at the trusted archive
// boundary. Historical candidate-only reports remain readable; unknown
// extra point fields must not silently become a grade.
fn research_practice_valid(kind: &str, state: &str, c: &Value) -> bool {
    let Some(p) = c.get("practice_content") else {
        return true;
    };
    let rev = c.get("machine_rule_revision").and_then(Value::as_str);
    if kind != "answer" {
        return p.is_null();
    }
    let Some(rev) = rev else { return false };
    if rev.len() != 64
        || !rev
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return false;
    }
    let expected = match state {
        "reference_match" => json!({"earned":1,"possible":1,"basis":"automatic_content_match"}),
        "known_mismatch" => json!({"earned":0,"possible":1,"basis":"automatic_known_mismatch"}),
        "unanswered" => json!({"earned":0,"possible":1,"basis":"no_answer_audio"}),
        "needs_review" => Value::Null,
        _ => return false,
    };
    *p == expected
}

// Optional R81 descriptive fluency evidence. Independently recompute ratios;
// no model inference or official scoring at the archive boundary.
fn research_fluency_valid(state: &str, d: &Value) -> bool {
    let Some(e) = d.get("fluency_evidence") else {
        return true;
    };
    if e.is_null() {
        return true;
    }
    if !matches!(
        state,
        "reference_text_matched" | "reference_text_differs" | "asr_disagreement"
    ) {
        return false;
    }
    let t = &d["timing"];
    let (Some(duration), Some(speech), Some(segments), Some(gaps), Some(longest)) = (
        t["duration_ms"].as_u64(),
        t["speech_ms"].as_u64(),
        t["speech_segments"].as_u64(),
        t["internal_gap_count"].as_u64(),
        t["longest_internal_gap_ms"].as_u64(),
    ) else {
        return false;
    };
    if duration == 0
        || duration > 90000
        || speech == 0
        || speech > duration
        || segments == 0
        || segments > 600
        || gaps != segments - 1
        || longest > duration - speech
        || (gaps == 0 && longest != 0)
    {
        return false;
    }
    fn words(v: &Value) -> Option<Vec<String>> {
        let s = v.as_str()?;
        if s.len() > 2400 || s.chars().any(|c| c.is_alphabetic() && !c.is_ascii()) {
            return None;
        }
        let w: Vec<_> = s
            .to_ascii_lowercase()
            .replace("rain water", "rainwater")
            .split(|c: char| !c.is_ascii_alphanumeric())
            .filter(|x| !x.is_empty())
            .map(str::to_owned)
            .collect();
        (!w.is_empty()).then_some(w)
    }
    let (Some(a), Some(b)) = (words(&d["primary_text"]), words(&d["secondary_text"])) else {
        return false;
    };
    let agree = a == b;
    if agree == (state == "asr_disagreement") {
        return false;
    }
    let n = (agree && (5..=500).contains(&a.len()) && duration >= 2000 && speech >= 1000)
        .then_some(a.len() as u64);
    let ratio = |n: u64, d: u64| (n + d / 2) / d;
    *e == json!({"schema_version":1,"basis":"vad_with_optional_dual_asr_word_count",
      "speech_activity_percent":ratio(speech*100,duration),"internal_pause_count":gaps,
      "longest_internal_pause_ms":longest,"agreed_recognized_words":n,
      "recording_words_per_minute":n.map(|n|ratio(n*60000,duration)),
      "active_speech_words_per_minute":n.map(|n|ratio(n*60000,speech))})
}

// Validate the complete ordered task manifest and objective keys independently
// of the sender. Frozen projection of the current research rubric revision.
// Validate shape, bank binding, unique sorted indices and score separation.
fn research_retell_valid(report: &Value, item: &Value, c: &Value) -> bool {
    let Some(e) = c.get("retell_coverage") else {
        return true;
    };
    if e.is_null() {
        return true;
    }
    if item["kind"] != "retell"
        || !matches!(
            item["state"].as_str(),
            Some("partial_reference" | "reference_match")
        )
        || c["practice_content"] != Value::Null
    {
        return false;
    }
    let bank: Value =
        serde_json::from_str(include_str!("../../../src/lib/wuhan-review-reference.json"))
            .expect("review projection");
    let Some(groups) = bank["retellGroups"]
        .as_array()
        .and_then(|v| {
            v.iter()
                .find(|g| g["paperId"] == report["paper_id"] && g["taskId"] == item["task_id"])
        })
        .and_then(|g| g["groups"].as_array())
    else {
        return false;
    };
    let Some(rev) = c["machine_rule_revision"].as_str() else {
        return false;
    };
    if rev.len() != 64
        || !rev
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        || report["machine_rule_revision"] != rev
    {
        return false;
    }
    if e.as_object().map(|o| o.len()) != Some(5)
        || e["schema_version"] != 1
        || e["basis"] != "independent_bounded_fact_groups"
        || e["bank_sha256"] != bank["retellBankSha256"]
        || e["total_groups"].as_u64() != Some(groups.len() as u64)
    {
        return false;
    }
    let Some(indices) = e["confirmed_indices"].as_array() else {
        return false;
    };
    let mut prev = None;
    !indices.is_empty()
        && indices.iter().all(|i| {
            let Some(n) = i.as_u64() else { return false };
            if n >= groups.len() as u64 || prev.is_some_and(|p| p >= n) {
                return false;
            }
            prev = Some(n);
            true
        })
}

fn research_report_valid(r: &Value) -> bool {
    let contract: Value = serde_json::from_str(include_str!("wuhan-research-report-contract.json"))
        .expect("frozen research contract");
    if r.get("rubric_sha256") != contract.get("rubricSha256")
        || r.get("finalized") != Some(&Value::Bool(true))
        || r.get("billable") != Some(&Value::Bool(false))
        || r.get("official_score") != Some(&Value::Bool(false))
        || r.get("total_score") != Some(&Value::Null)
        || r["report_status"] != "research"
        || r["total_tasks"] != 18
    {
        return false;
    }
    let Some(paper) = contract["papers"]
        .as_array()
        .and_then(|p| p.iter().find(|p| p["paperId"] == r["paper_id"]))
    else {
        return false;
    };
    let (Some(items), Some(tasks)) = (r["items"].as_array(), paper["tasks"].as_array()) else {
        return false;
    };
    if items.len() != 18 || tasks.len() != 18 {
        return false;
    }
    let mut correct = 0;
    let mut wrong = 0;
    let mut submitted = 0;
    for (item, t) in items.iter().zip(tasks) {
        if item["task_id"] != t["taskId"] || item["kind"] != t["kind"] {
            return false;
        }
        let Some(state) = item["state"].as_str() else {
            return false;
        };
        let Some(c) = item.get("candidate") else {
            return false;
        };
        if state == "not_submitted" {
            if !c.is_null() {
                return false;
            }
            continue;
        }
        submitted += 1;
        if c["scope"]["attempt_id"] != r["attempt_id"]
            || c["scope"]["paper_id"] != r["paper_id"]
            || c["scope"]["task_id"] != t["taskId"]
        {
            return false;
        }
        if !research_retell_valid(r, item, c)
            || c["diagnosis"]
                .get("retell_coverage")
                .is_some_and(|v| !v.is_null())
        {
            return false;
        }
        if !research_practice_valid(t["kind"].as_str().unwrap_or(""), state, c) {
            return false;
        }
        if t["kind"] == "read"
            && c["diagnosis"]
                .get("practice_content")
                .is_some_and(|v| !v.is_null())
        {
            return false;
        }
        match t["kind"].as_str() {
            Some("choice") => {
                let Some(sel) = c["selected_option"].as_u64() else {
                    return false;
                };
                if sel >= t["optionCount"].as_u64().unwrap_or(0) {
                    return false;
                }
                let expected = if Some(sel) == t["correctOption"].as_u64() {
                    "correct"
                } else {
                    "incorrect"
                };
                if state != expected || c["status"] != expected {
                    return false;
                }
                if expected == "correct" {
                    correct += 1
                } else {
                    wrong += 1
                }
            }
            Some("read") => {
                let d = &c["diagnosis"];
                if !matches!(
                    state,
                    "unanswered"
                        | "needs_review"
                        | "reference_text_matched"
                        | "reference_text_differs"
                        | "asr_disagreement"
                ) || d["status"] != state
                    || d.get("pronunciation_score") != Some(&Value::Null)
                    || d["official_score"] != false
                    || d["human_review_required"] != true
                    || !research_fluency_valid(state, d)
                {
                    return false;
                }
            }
            Some("answer" | "retell") => {
                if !matches!(
                    state,
                    "unanswered"
                        | "needs_review"
                        | "reference_match"
                        | "known_mismatch"
                        | "partial_reference"
                ) || c["status"] != state
                    || c.get("reference_content_score") != Some(&Value::Null)
                    || c["official_score"] != false
                    || c["human_review_required"] != true
                {
                    return false;
                }
                if state == "partial_reference" && t["kind"] != "retell" {
                    return false;
                }
            }
            _ => return false,
        }
    }
    r["submitted"] == submitted
        && r["choice_correct"] == correct
        && r["choice_incorrect"] == wrong
        && r["choice_unsubmitted"] == 8 - correct - wrong
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ResearchArchiveEnvelope {
    owner_id: String,
    report: Value,
}
// Isolated loopback service-to-service transport only; do not add a Next rewrite.
// Signed body includes the account binding and complete immutable payload.
async fn archive_research_report(
    State(state): State<CommerceState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let Some(key) = state.research_archive_key.as_ref() else {
        return private_json(StatusCode::NOT_FOUND, json!({"code":"DISABLED"}));
    };
    if headers.contains_key(header::ORIGIN) || headers.contains_key(header::COOKIE) {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"INTERNAL_ONLY"}));
    }
    let signature = headers
        .get("x-research-signature")
        .and_then(|v| v.to_str().ok())
        .and_then(decode_hex);
    let mut mac = HmacSha256::new_from_slice(key).expect("validated key");
    mac.update(b"wuhan-research-archive-v1\0");
    mac.update(&body);
    if !signature.is_some_and(|sig| mac.verify_slice(&sig).is_ok()) {
        return private_json(
            StatusCode::UNAUTHORIZED,
            json!({"code":"INVALID_SIGNATURE"}),
        );
    }
    let Ok(envelope) = serde_json::from_slice::<ResearchArchiveEnvelope>(&body) else {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"}));
    };
    let Some(id) = envelope.report.get("attempt_id").and_then(Value::as_str) else {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"}));
    };
    if !valid_parent_id(&envelope.owner_id)
        || id.len() != 32
        || !id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"}));
    }
    let parents = fs::read_to_string(state.user_data_dir.join(PARENTS_FILE))
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<ParentRecord>>(&s).ok());
    if !parents.is_some_and(|ps| {
        ps.iter().any(|p| {
            p.id == envelope.owner_id
                && p.active.unwrap_or(true)
                && (p.wechat_id.as_deref().is_some_and(|s| !s.trim().is_empty())
                    || p.wechat_open_id
                        .as_deref()
                        .is_some_and(|s| !s.trim().is_empty()))
        })
    }) {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"UNKNOWN_ACCOUNT"}));
    }
    if !research_report_valid(&envelope.report) {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"}));
    }
    let archive_sql = if state.legacy_research_archive_fixture {
        "SELECT exam_access_draft.archive_research_report($1,$2,$3)"
    } else {
        "SELECT exam_access_draft.archive_claimed_research_report($1,$2,$3)"
    };
    let result = sqlx::query_scalar::<_, String>(archive_sql)
        .bind(&envelope.owner_id)
        .bind(id)
        .bind(&envelope.report)
        .fetch_one(&state.pool)
        .await;
    match result.as_deref() {
        Ok("archived" | "already_archived") => private_json(
            StatusCode::OK,
            json!({"code":result.unwrap(),"attempt_id":id,"billable":false}),
        ),
        Ok("conflict") => private_json(StatusCode::CONFLICT, json!({"code":"REPORT_CONFLICT"})),
        Ok("invalid") => private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"})),
        _ => private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        ),
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ScoringCompleteEnvelope {
    owner_id: String,
    lease_id: String,
    manifest_sha256: String,
    report: Value,
}
// Candidate loopback-only signed completion, never a browser route.
async fn complete_scoring_report(
    State(state): State<CommerceState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if env::var("SOCTHINK_WUHAN_ASYNC_PREVIEW").as_deref() != Ok("1") || state.legacy_research_archive_fixture {
        return private_json(StatusCode::NOT_FOUND, json!({"code":"DISABLED"}));
    }
    let Some(key) = state.research_archive_key.as_ref() else {
        return private_json(StatusCode::NOT_FOUND, json!({"code":"DISABLED"}));
    };
    complete_scoring_bound(&state.pool, &state.user_data_dir, key, headers, body).await
}
// Shared narrow archive boundary; no voucher or payment operations.
async fn complete_scoring_bound(pool: &PgPool, user_data_dir: &std::path::Path, key: &[u8], headers: HeaderMap, body: Bytes) -> Response {
    if headers.contains_key(header::ORIGIN) || headers.contains_key(header::COOKIE) {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"INTERNAL_ONLY"}));
    }
    let signature = headers
        .get("x-research-signature")
        .and_then(|v| v.to_str().ok())
        .and_then(decode_hex);
    let mut mac = HmacSha256::new_from_slice(key).expect("validated key");
    mac.update(b"wuhan-research-async-complete-v1\0");
    mac.update(&body);
    if !signature.is_some_and(|sig| mac.verify_slice(&sig).is_ok()) {
        return private_json(
            StatusCode::UNAUTHORIZED,
            json!({"code":"INVALID_SIGNATURE"}),
        );
    }
    let Ok(envelope) = serde_json::from_slice::<ScoringCompleteEnvelope>(&body) else {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"}));
    };
    let Some(id) = envelope.report.get("attempt_id").and_then(Value::as_str) else {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"}));
    };
    if !valid_parent_id(&envelope.owner_id)
        || id.len() != 32
        || !id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"}));
    }
    let parents = fs::read_to_string(user_data_dir.join(PARENTS_FILE))
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<ParentRecord>>(&s).ok());
    let Some(parent) = parents.and_then(|ps| ps.into_iter().find(|p|
        p.id == envelope.owner_id && p.active.unwrap_or(true)
        && (p.wechat_id.as_deref().is_some_and(|s| !s.trim().is_empty())
            || p.wechat_open_id.as_deref().is_some_and(|s| !s.trim().is_empty()))
    )) else {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"UNKNOWN_ACCOUNT"}));
    };
    let bound = sqlx::query_scalar::<_, Option<i64>>(
        "SELECT exam_access_draft.inspect_research_attempt_access($1,$2,$3)",
    ).bind(id).bind(&envelope.owner_id)
    .bind(envelope.report["paper_id"].as_str().unwrap_or(""))
    .fetch_one(pool).await;
    match bound {
        Ok(Some(version)) if Some(version) == i64::try_from(parent.session_version.unwrap_or(1).max(1)).ok() => (),
        Ok(_) => return private_json(StatusCode::CONFLICT, json!({"code":"ATTEMPT_NOT_AVAILABLE"})),
        Err(_) => return private_json(StatusCode::SERVICE_UNAVAILABLE, json!({"code":"TEMPORARILY_UNAVAILABLE"})),
    }
    if !research_report_valid(&envelope.report) {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"}));
    }
    if envelope.lease_id.len() != 36
        || !envelope.lease_id.bytes().enumerate().all(|(i,b)| if [8,13,18,23].contains(&i) { b==b'-' } else { b.is_ascii_digit() || (b'a'..=b'f').contains(&b) })
        || decode_hex(&envelope.manifest_sha256).is_none() {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_BINDING"}));
    }
    let result = sqlx::query_scalar::<_, String>(
        "SELECT exam_access_draft.complete_research_scoring($1,$2,$3::uuid,$4,$5)",
    )
        .bind(&envelope.owner_id)
        .bind(id)
        .bind(&envelope.lease_id)
        .bind(&envelope.manifest_sha256)
        .bind(&envelope.report)
        .fetch_one(pool)
        .await;
    match result.as_deref() {
        Ok("completed") => private_json(
            StatusCode::OK,
            json!({"code":result.unwrap(),"attempt_id":id,"billable":false}),
        ),
        Ok("conflict" | "stale_lease" | "manifest_conflict" | "not_available" | "archive_conflict") => private_json(StatusCode::CONFLICT, json!({"code":"REPORT_CONFLICT"})),
        Ok("invalid") => private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REPORT"})),
        _ => private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        ),
    }
}

#[derive(Clone)]
struct WuhanArchiveState { pool: PgPool, user_data_dir: PathBuf, key: Vec<u8> }
fn wuhan_archive_db_gate(db: &str, mode: &str) -> bool {
    let Ok(url)=Url::parse(db) else { return false; };
    if !matches!(url.scheme(),"postgres"|"postgresql") || !matches!(url.host_str(),Some("127.0.0.1"|"localhost")) { return false; }
    match mode {
        "production" => url.path()=="/socthink_wuhan_scoring_prod" && url.username()=="wuhan_scoring_archive_runtime",
        "test" => url.path().ends_with("_ci"),
        _ => false,
    }
}
pub async fn wuhan_private_archive_router() -> Result<Router, Box<dyn std::error::Error + Send + Sync>> {
    if env::var("SOCTHINK_WUHAN_PRIVATE_ARCHIVE").as_deref()!=Ok("1") { return Err("private archive disabled".into()); }
    let mode=env::var("SOCTHINK_WUHAN_ARCHIVE_MODE")?;
    let db=match env::var("SOCTHINK_WUHAN_ARCHIVE_DB_FILE") {
        Ok(path)=>{
            use std::os::unix::fs::PermissionsExt;
            let m=fs::symlink_metadata(&path)?;
            if !m.is_file() || m.permissions().mode() & 0o077 != 0 || m.len()>4096 {return Err("private archive database credential required".into());}
            fs::read_to_string(path)?.trim().to_owned()
        },
        Err(_) if mode=="test"=>env::var("SOCTHINK_WUHAN_ARCHIVE_DATABASE_URL")?,
        Err(_)=>return Err("archive database credential required".into()),
    };
    if !wuhan_archive_db_gate(&db,&mode) { return Err("dedicated archive database required".into()); }
    let user_data_dir=PathBuf::from(env::var("SOCTHINK_USER_DATA_DIR")?);
    if !user_data_dir.is_absolute() || !user_data_dir.join(PARENTS_FILE).is_file() { return Err("live identity store unavailable".into()); }
    let path=PathBuf::from(env::var("SOCTHINK_WUHAN_ARCHIVE_KEY_FILE")?);
    let m=fs::symlink_metadata(&path)?;
    use std::os::unix::fs::PermissionsExt;
    if !m.is_file() || m.permissions().mode() & 0o077 != 0 || m.len()>128 { return Err("private regular key file required".into()); }
    let key=decode_hex(fs::read_to_string(path)?.trim()).ok_or("invalid archive key")?;
    let pool=PgPoolOptions::new().max_connections(2).connect(&db).await?;
    let ready:bool=sqlx::query_scalar("SELECT has_function_privilege(current_user,'exam_access_draft.complete_research_scoring(text,text,uuid,text,jsonb)','EXECUTE')").fetch_one(&pool).await?;
    if !ready { return Err("archive role unavailable".into()); }
    let restricted:bool=sqlx::query_scalar("SELECT NOT has_table_privilege(current_user,'exam_access_draft.research_scoring_stage','SELECT') AND NOT has_function_privilege(current_user,'exam_access_draft.archive_research_report(text,text,jsonb)','EXECUTE') AND NOT has_function_privilege(current_user,'exam_access_draft.claim_research_scoring()','EXECUTE') AND has_function_privilege(current_user,'exam_access_draft.inspect_scoring_stage_access(text,uuid)','EXECUTE')").fetch_one(&pool).await?;
    if !restricted {return Err("archive role too broad or missing scoped access".into());}
    Ok(Router::new()
        .route("/healthz", get(health))
        .route("/internal/research/wuhan/complete-scoring",post(wuhan_private_complete).layer(DefaultBodyLimit::max(262144)))
        .route("/internal/research/wuhan/check-scoring-access",post(wuhan_private_access).layer(DefaultBodyLimit::max(1024)))
        .with_state(WuhanArchiveState{pool,user_data_dir,key}))
}
async fn wuhan_private_complete(State(state):State<WuhanArchiveState>,headers:HeaderMap,body:Bytes)->Response {
    complete_scoring_bound(&state.pool,&state.user_data_dir,&state.key,headers,body).await
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WuhanScoringAccess { owner_id:String, attempt_id:String, paper_id:String, lease_id:String }
async fn wuhan_private_access(State(state):State<WuhanArchiveState>,headers:HeaderMap,body:Bytes)->Response {
    if headers.contains_key(header::ORIGIN)||headers.contains_key(header::COOKIE) {
        return private_json(StatusCode::FORBIDDEN,json!({"code":"INTERNAL_ONLY"}));
    }
    let mut mac=HmacSha256::new_from_slice(&state.key).expect("validated key");
    mac.update(b"wuhan-scoring-access-v1\0");mac.update(&body);
    if !headers.get("x-research-signature").and_then(|v|v.to_str().ok()).and_then(decode_hex).is_some_and(|sig|mac.verify_slice(&sig).is_ok()){
        return private_json(StatusCode::UNAUTHORIZED,json!({"code":"INVALID_SIGNATURE"}));
    }
    let Ok(r)=serde_json::from_slice::<WuhanScoringAccess>(&body) else {return private_json(StatusCode::BAD_REQUEST,json!({"code":"INVALID_BINDING"}));};
    if !valid_parent_id(&r.owner_id)||r.attempt_id.len()!=32||!r.attempt_id.bytes().all(|b|b.is_ascii_digit()||(b'a'..=b'f').contains(&b))
      ||!valid_research_paper(&r.paper_id)||r.lease_id.len()!=36||!r.lease_id.bytes().enumerate().all(|(i,b)|if [8,13,18,23].contains(&i){b==b'-'}else{b.is_ascii_digit()||(b'a'..=b'f').contains(&b)}){
        return private_json(StatusCode::BAD_REQUEST,json!({"code":"INVALID_BINDING"}));
    }
    let parents=fs::read_to_string(state.user_data_dir.join(PARENTS_FILE)).ok().and_then(|s|serde_json::from_str::<Vec<ParentRecord>>(&s).ok());
    let Some(parent)=parents.and_then(|ps|ps.into_iter().find(|p|p.id==r.owner_id&&p.active.unwrap_or(true)&&(p.wechat_id.as_deref().is_some_and(|s|!s.trim().is_empty())||p.wechat_open_id.as_deref().is_some_and(|s|!s.trim().is_empty())))) else {
        return private_json(StatusCode::FORBIDDEN,json!({"code":"ACCESS_DENIED"}));
    };
    let bound=sqlx::query_scalar::<_,Option<i64>>("SELECT exam_access_draft.inspect_research_attempt_access($1,$2,$3)").bind(&r.attempt_id).bind(&r.owner_id).bind(&r.paper_id).fetch_one(&state.pool).await;
    let version=match bound {Ok(Some(v)) if Some(v)==i64::try_from(parent.session_version.unwrap_or(1).max(1)).ok()=>v,_=>return private_json(StatusCode::FORBIDDEN,json!({"code":"ACCESS_DENIED"}))};
    let lease=sqlx::query_scalar::<_,bool>("SELECT exam_access_draft.inspect_scoring_stage_access($1,$2::uuid)").bind(&r.attempt_id).bind(&r.lease_id).fetch_one(&state.pool).await;
    match lease {Ok(true)=>private_json(StatusCode::OK,json!({"code":"ACCESS_CONFIRMED","session_version":version})),_=>private_json(StatusCode::FORBIDDEN,json!({"code":"ACCESS_DENIED"}))}
}
#[cfg(test)]
#[test]
fn wuhan_archive_db_isolation() {
    assert!(wuhan_archive_db_gate("postgres://wuhan_scoring_archive_runtime@127.0.0.1/socthink_wuhan_scoring_prod","production"));
    assert!(!wuhan_archive_db_gate("postgres://wuhan_scoring_archive_runtime@127.0.0.1/socthink_billing_prod","production"));
    assert!(!wuhan_archive_db_gate("postgres://postgres@127.0.0.1/socthink_wuhan_scoring_prod","production"));
    assert!(!wuhan_archive_db_gate("postgres://wuhan_scoring_archive_runtime@remote.invalid/socthink_wuhan_scoring_prod","production"));
    assert!(wuhan_archive_db_gate("postgres://postgres@localhost/wuhan_stage_ci","test"));
}

fn valid_research_paper(p: &str) -> bool {
    matches!(
        p,
        "WH01" | "WH02" | "WH03" | "WH04" | "WH05" | "WH06" | "WH07" | "WH08" | "WH09" | "WH10"
    )
}
async fn issue_research_ticket(
    State(state): State<CommerceState>,
    Path(paper): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if state.research_ticket_key.is_none() {
        return private_json(StatusCode::NOT_FOUND, json!({"code":"DISABLED"}));
    }
    if headers.get(header::ORIGIN).and_then(|v| v.to_str().ok())
        != Some(state.public_origin.as_str())
        || headers.get("sec-fetch-site").and_then(|v| v.to_str().ok()) == Some("cross-site")
    {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"INVALID_ORIGIN"}));
    }
    let user = match auth_or_response(&headers, &state) {
        Ok(u) => u,
        Err(r) => return r,
    };
    // No caller-supplied account, identity override, consent or payment claim.
    if !body.is_empty() || !valid_research_paper(&paper) || !valid_parent_id(&user.id) {
        return private_json(
            StatusCode::BAD_REQUEST,
            json!({"code":"INVALID_TICKET_REQUEST"}),
        );
    }
    let Ok(version) = i64::try_from(user.session_version.unwrap_or(1).max(1)) else {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"INVALID_SESSION"}));
    };
    // current_parent verified the exact cookie signature. Limit the grant
    // to that session's original expiry as well as the 120s ceiling.
    let session_exp = cookie_value(&headers, PARENT_SESSION_COOKIE)
        .and_then(|t| t.split_once('.').map(|(body, _)| body.to_owned()))
        .and_then(|body| URL_SAFE_NO_PAD.decode(body).ok())
        .and_then(|raw| serde_json::from_slice::<SessionClaims>(&raw).ok())
        .and_then(|c| i64::try_from(c.exp).ok());
    let Some(session_exp) = session_exp else {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"INVALID_SESSION"}));
    };
    match sqlx::query_scalar::<_, Option<Value>>(
        "SELECT exam_access_draft.issue_research_ticket($1,$2,$3,$4)",
    )
    .bind(&user.id)
    .bind(version)
    .bind(&paper)
    .bind(session_exp)
    .fetch_one(&state.pool)
    .await
    {
        Ok(Some(v)) => private_json(StatusCode::OK, v),
        Ok(None) => private_json(
            StatusCode::TOO_MANY_REQUESTS,
            json!({"code":"TICKET_LIMIT"}),
        ),
        Err(_) => private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        ),
    }
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ClaimResearchTicket {
    ticket: String,
    paper_id: String,
}
async fn claim_research_ticket(
    State(state): State<CommerceState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let Some(key) = state.research_ticket_key.as_ref() else {
        return private_json(StatusCode::NOT_FOUND, json!({"code":"DISABLED"}));
    };
    if headers.contains_key(header::ORIGIN) || headers.contains_key(header::COOKIE) {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"INTERNAL_ONLY"}));
    }
    let signature = headers
        .get("x-research-ticket-signature")
        .and_then(|v| v.to_str().ok())
        .and_then(decode_hex);
    let mut mac = HmacSha256::new_from_slice(key).expect("validated key");
    mac.update(b"wuhan-research-ticket-v1\0");
    mac.update(&body);
    if !signature.is_some_and(|sig| mac.verify_slice(&sig).is_ok()) {
        return private_json(
            StatusCode::UNAUTHORIZED,
            json!({"code":"INVALID_SIGNATURE"}),
        );
    }
    let Ok(c) = serde_json::from_slice::<ClaimResearchTicket>(&body) else {
        return private_json(
            StatusCode::BAD_REQUEST,
            json!({"code":"INVALID_TICKET_REQUEST"}),
        );
    };
    if !valid_research_paper(&c.paper_id)
        || c.ticket.len() != 64
        || !c
            .ticket
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return private_json(
            StatusCode::BAD_REQUEST,
            json!({"code":"INVALID_TICKET_REQUEST"}),
        );
    }
    let unavailable = || {
        private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        )
    };
    let rejected = || {
        private_json(
            StatusCode::NOT_FOUND,
            json!({"code":"TICKET_NOT_AVAILABLE"}),
        )
    };
    let bound = match sqlx::query_scalar::<_, Option<Value>>(
        "SELECT exam_access_draft.inspect_research_ticket($1,$2)",
    )
    .bind(&c.ticket)
    .bind(&c.paper_id)
    .fetch_one(&state.pool)
    .await
    {
        Ok(Some(v)) => v,
        Ok(None) => return rejected(),
        Err(_) => return unavailable(),
    };
    let (Some(owner), Some(version)) = (
        bound["owner_id"].as_str(),
        bound["session_version"].as_i64(),
    ) else {
        return unavailable();
    };
    // Re-read the existing account state, including session revocation. This is
    // a handoff, not a replacement for verified guardian consent.
    let parents = fs::read_to_string(state.user_data_dir.join(PARENTS_FILE))
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<ParentRecord>>(&s).ok());
    let Some(parents) = parents else {
        return unavailable();
    };
    if !parents.iter().any(|p| {
        p.id == owner
            && p.active.unwrap_or(true)
            && i64::try_from(p.session_version.unwrap_or(1).max(1)).ok() == Some(version)
            && (p.wechat_id.as_deref().is_some_and(|s| !s.trim().is_empty())
                || p.wechat_open_id
                    .as_deref()
                    .is_some_and(|s| !s.trim().is_empty()))
    }) {
        return rejected();
    }
    match sqlx::query_scalar::<_, Option<Value>>(
        "SELECT exam_access_draft.claim_research_ticket($1,$2,$3,$4)",
    )
    .bind(&c.ticket)
    .bind(&c.paper_id)
    .bind(owner)
    .bind(version)
    .fetch_one(&state.pool)
    .await
    {
        Ok(Some(v)) => private_json(StatusCode::OK, v),
        Ok(None) => rejected(),
        Err(_) => unavailable(),
    }
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CheckResearchAttempt {
    attempt_id: String,
    owner_id: String,
    paper_id: String,
}
async fn check_research_attempt(
    State(state): State<CommerceState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let Some(key) = state.research_ticket_key.as_ref() else {
        return private_json(StatusCode::NOT_FOUND, json!({"code":"DISABLED"}));
    };
    if headers.contains_key(header::ORIGIN) || headers.contains_key(header::COOKIE) {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"INTERNAL_ONLY"}));
    }
    let sig = headers
        .get("x-research-ticket-signature")
        .and_then(|v| v.to_str().ok())
        .and_then(decode_hex);
    let mut mac = HmacSha256::new_from_slice(key).expect("validated key");
    mac.update(b"wuhan-research-access-v1\0");
    mac.update(&body);
    if !sig.is_some_and(|s| mac.verify_slice(&s).is_ok()) {
        return private_json(
            StatusCode::UNAUTHORIZED,
            json!({"code":"INVALID_SIGNATURE"}),
        );
    }
    let Ok(c) = serde_json::from_slice::<CheckResearchAttempt>(&body) else {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REQUEST"}));
    };
    if !valid_parent_id(&c.owner_id)
        || !valid_research_paper(&c.paper_id)
        || c.attempt_id.len() != 32
        || !c
            .attempt_id
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_REQUEST"}));
    }
    let rejected = || {
        private_json(
            StatusCode::NOT_FOUND,
            json!({"code":"ATTEMPT_NOT_AVAILABLE"}),
        )
    };
    let unavailable = || {
        private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        )
    };
    let version = match sqlx::query_scalar::<_, Option<i64>>(
        "SELECT exam_access_draft.inspect_research_attempt_access($1,$2,$3)",
    )
    .bind(&c.attempt_id)
    .bind(&c.owner_id)
    .bind(&c.paper_id)
    .fetch_one(&state.pool)
    .await
    {
        Ok(Some(v)) => v,
        Ok(None) => return rejected(),
        Err(_) => return unavailable(),
    };
    let Some(parents) = fs::read_to_string(state.user_data_dir.join(PARENTS_FILE))
        .ok()
        .and_then(|s| serde_json::from_str::<Vec<ParentRecord>>(&s).ok())
    else {
        return unavailable();
    };
    if !parents.iter().any(|p| {
        p.id == c.owner_id
            && p.active.unwrap_or(true)
            && i64::try_from(p.session_version.unwrap_or(1).max(1)).ok() == Some(version)
            && (p.wechat_id.as_deref().is_some_and(|s| !s.trim().is_empty())
                || p.wechat_open_id
                    .as_deref()
                    .is_some_and(|s| !s.trim().is_empty()))
    }) {
        return rejected();
    }
    private_json(
        StatusCode::OK,
        json!({"attempt_id":c.attempt_id,"allowed":true,"billable":false}),
    )
}
fn auth_or_response(headers: &HeaderMap, state: &CommerceState) -> Result<ParentRecord, Response> {
    current_parent(headers, state)
        .ok_or_else(|| private_json(StatusCode::UNAUTHORIZED, json!({"code":"LOGIN_REQUIRED"})))
}

#[derive(Debug, Deserialize)]
struct AdminFilters {
    state: Option<String>,
    q: Option<String>,
}

fn parse_admin_filters(input: AdminFilters) -> (String, String) {
    let state = match input.state.as_deref() {
        Some("unclaimed" | "activated" | "expired" | "refunded" | "inconsistent") => {
            input.state.unwrap()
        }
        _ => "all".to_string(),
    };
    let q = input
        .q
        .unwrap_or_default()
        .trim()
        .chars()
        .take(128)
        .collect::<String>();
    (state, q)
}

async fn admin_commerce(
    State(state): State<CommerceState>,
    Query(filters): Query<AdminFilters>,
    headers: HeaderMap,
) -> Response {
    let user = match auth_or_response(&headers, &state) {
        Ok(user) => user,
        Err(response) => return response,
    };
    if !is_site_owner(&user, &state) {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"FORBIDDEN"}));
    }
    let (filter_state, q) = parse_admin_filters(filters);
    let result = sqlx::query(
        r#"
        WITH vouchers AS (
          SELECT u.channel,u.merchant_id,u.order_line_id,u.unit_index,u.sku,u.owner_id,
           r.central_order_id,r.amount_minor,u.capacity,g.capacity-g.used AS remaining,u.expires_at,u.paid_at,
           CASE WHEN u.revoked_at IS NOT NULL OR o.state='refunded' THEN 'refunded'
            WHEN u.expires_at<=now() THEN 'expired'
            WHEN u.claimed_at IS NOT NULL AND o.state='paid' AND g.revoked_at IS NULL AND g.source_order_id IS NOT NULL THEN 'activated'
            WHEN u.claimed_at IS NULL AND r.central_order_id IS NULL THEN 'unclaimed'
            ELSE 'inconsistent' END AS status
          FROM voucher_draft.units u JOIN voucher_draft.order_receipts r USING(channel,merchant_id,order_line_id,unit_index)
          LEFT JOIN billing_orders o ON o.id=r.central_order_id
          LEFT JOIN exam_access_draft.grants g ON g.source_order_id=r.central_order_id
        ), counts AS (
          SELECT count(*)::int AS total,
           count(*) FILTER(WHERE status='unclaimed')::int AS unclaimed,
           count(*) FILTER(WHERE status='activated')::int AS activated,
           count(*) FILTER(WHERE status='expired')::int AS expired,
           count(*) FILTER(WHERE status='refunded')::int AS refunded,
           count(*) FILTER(WHERE status='inconsistent')::int AS inconsistent,
           COALESCE(sum(amount_minor) FILTER(WHERE status='unclaimed'),0)::text AS unclaimed_paid_minor
          FROM vouchers
        ), selected AS (
          SELECT channel,merchant_id,order_line_id,unit_index,sku,owner_id,central_order_id,status,
           amount_minor::text,capacity,remaining,expires_at::text AS expires_at
          FROM vouchers WHERE ($1='all' OR status=$1)
          AND ($2='' OR order_line_id=$2 OR central_order_id=$2 OR owner_id=$2)
          ORDER BY paid_at DESC,channel,merchant_id,order_line_id,unit_index LIMIT 100
        )
        SELECT (SELECT row_to_json(counts) FROM counts)::jsonb AS counts,
         COALESCE((SELECT json_agg(selected) FROM selected),'[]'::json)::jsonb AS rows
        "#,
    )
    .bind(&filter_state)
    .bind(&q)
    .fetch_one(&state.pool)
    .await;

    match result {
        Ok(row) => {
            let counts: Value = match row.try_get("counts") {
                Ok(value) => value,
                Err(_) => {
                    return private_json(
                        StatusCode::SERVICE_UNAVAILABLE,
                        json!({"code":"TEMPORARILY_UNAVAILABLE"}),
                    );
                }
            };
            let rows: Value = match row.try_get("rows") {
                Ok(value) => value,
                Err(_) => {
                    return private_json(
                        StatusCode::SERVICE_UNAVAILABLE,
                        json!({"code":"TEMPORARILY_UNAVAILABLE"}),
                    );
                }
            };
            private_json(
                StatusCode::OK,
                json!({
                    "counts": counts,
                    "rows": rows,
                    "state": filter_state,
                    "q": q,
                    "limit": 100,
                    "preview": true
                }),
            )
        }
        Err(_) => private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        ),
    }
}

async fn exam_access(State(state): State<CommerceState>, headers: HeaderMap) -> Response {
    let user = match auth_or_response(&headers, &state) {
        Ok(user) => user,
        Err(response) => return response,
    };
    let result = sqlx::query(
        r#"
        SELECT
          COALESCE((SELECT sum(remaining) FROM exam_access_draft.active_grants
            WHERE owner_id=$1 AND exam_key='wuhan-2027'),0)::text AS remaining,
          COALESCE((SELECT array_agg(paper_id ORDER BY paper_id) FROM exam_access_draft.paper_registry
            WHERE exam_key='wuhan-2027'
            AND exam_access_draft.can_open_paper($1,exam_key,paper_id)),ARRAY[]::text[]) AS papers,
          (SELECT count(*)::int FROM exam_access_draft.active_grants
            WHERE owner_id=$1 AND exam_key='wuhan-2027') AS active_cards
        "#,
    )
    .bind(&user.id)
    .fetch_one(&state.pool)
    .await;

    match result {
        Ok(row) => {
            let remaining: String = row.try_get("remaining").unwrap_or_else(|_| "0".to_string());
            let papers: Vec<String> = row.try_get("papers").unwrap_or_default();
            let active_cards: i32 = row.try_get("active_cards").unwrap_or(0);
            private_json(
                StatusCode::OK,
                json!({
                    "examKey": "wuhan-2027",
                    "remainingScoredAttempts": remaining.parse::<i64>().unwrap_or(0),
                    "availablePaperIds": papers,
                    "activeCards": active_cards,
                    "preview": true
                }),
            )
        }
        Err(_) => private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        ),
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RedeemBody {
    code: String,
}

fn valid_preview_code(code: &str) -> bool {
    let Some(rest) = code.strip_prefix("SOC-1-") else {
        return false;
    };
    rest.len() == 32
        && rest
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn lookup_digest(code: &str, key: &[u8]) -> Option<String> {
    let mut mac = HmacSha256::new_from_slice(key).ok()?;
    mac.update(b"soc-voucher-lookup\0");
    mac.update(code.as_bytes());
    Some(
        mac.finalize()
            .into_bytes()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect(),
    )
}

async fn redeem_voucher(
    State(state): State<CommerceState>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if body.len() > 256 {
        return private_json(
            StatusCode::PAYLOAD_TOO_LARGE,
            json!({"code":"INVALID_CODE"}),
        );
    }
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let fetch_site = headers
        .get("sec-fetch-site")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if origin != state.public_origin || fetch_site == "cross-site" {
        return private_json(StatusCode::FORBIDDEN, json!({"code":"INVALID_ORIGIN"}));
    }
    let user = match auth_or_response(&headers, &state) {
        Ok(user) => user,
        Err(response) => return response,
    };
    let request: RedeemBody = match serde_json::from_slice(&body) {
        Ok(value) => value,
        Err(_) => return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_CODE"})),
    };
    let code = request.code.trim();
    if !valid_preview_code(code) {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_CODE"}));
    }
    let Some(digest) = lookup_digest(code, &state.lookup_key) else {
        return private_json(StatusCode::BAD_REQUEST, json!({"code":"INVALID_CODE"}));
    };
    let result = sqlx::query("SELECT voucher_draft.claim_exam($1,$2) AS result")
        .bind(digest)
        .bind(&user.id)
        .fetch_one(&state.pool)
        .await;
    match result {
        Ok(row) => match row.try_get::<String, _>("result").as_deref() {
            Ok("claimed" | "already_claimed") => {
                private_json(StatusCode::OK, json!({"code":"ACTIVATED"}))
            }
            _ => private_json(StatusCode::CONFLICT, json!({"code":"VOUCHER_UNAVAILABLE"})),
        },
        Err(_) => private_json(
            StatusCode::SERVICE_UNAVAILABLE,
            json!({"code":"TEMPORARILY_UNAVAILABLE"}),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn site_owner_binding_matches_existing_fail_closed_validation() {
        let valid = SiteOwnerBinding {
            version: 1,
            parent_id: "par_aaaaaaaaaaaaaaaa".to_string(),
            contact_email: "owner@example.test".to_string(),
            bound_at: 1.0,
            granted_by_admin_id: "admin-fixture".to_string(),
        };
        assert!(valid_site_owner_binding(&valid, "par_aaaaaaaaaaaaaaaa"));
        assert!(!valid_site_owner_binding(&valid, "par_bbbbbbbbbbbbbbbb"));
        let mut malformed = SiteOwnerBinding { ..valid };
        malformed.version = 2;
        assert!(!valid_site_owner_binding(
            &malformed,
            "par_aaaaaaaaaaaaaaaa"
        ));
        let mut malformed = SiteOwnerBinding {
            version: 1,
            parent_id: "par_AAAAAAAAAAAAAAAA".to_string(),
            contact_email: "owner@example.test".to_string(),
            bound_at: 1.0,
            granted_by_admin_id: "admin-fixture".to_string(),
        };
        assert!(!valid_site_owner_binding(
            &malformed,
            "par_AAAAAAAAAAAAAAAA"
        ));
        malformed.parent_id = "par_aaaaaaaaaaaaaaaa".to_string();
        malformed.contact_email = "not-an-email".to_string();
        assert!(!valid_site_owner_binding(
            &malformed,
            "par_aaaaaaaaaaaaaaaa"
        ));
    }

    #[test]
    fn preview_gate_is_local_ci_only() {
        let key = "ab".repeat(32);
        assert!(voucher_preview_gate(
            "development",
            "1",
            "postgres://localhost/wuhan_ci",
            "http://localhost:3000",
            &key
        ));
        assert!(!voucher_preview_gate(
            "production",
            "1",
            "postgres://localhost/wuhan_ci",
            "http://localhost:3000",
            &key
        ));
        assert!(!voucher_preview_gate(
            "development",
            "1",
            "postgres://db.example/wuhan_ci",
            "http://localhost:3000",
            &key
        ));
        assert!(!voucher_preview_gate(
            "development",
            "1",
            "postgres://localhost/production",
            "http://localhost:3000",
            &key
        ));
        assert!(!voucher_preview_gate(
            "development",
            "0",
            "postgres://localhost/wuhan_ci",
            "http://localhost:3000",
            &key
        ));
    }

    #[test]
    fn admin_filter_accepts_inconsistent_status() {
        let (state, q) = parse_admin_filters(AdminFilters {
            state: Some("inconsistent".to_string()),
            q: Some(" order-line ".to_string()),
        });
        assert_eq!(state, "inconsistent");
        assert_eq!(q, "order-line");
    }

    #[test]
    fn voucher_code_format_is_strict() {
        assert!(valid_preview_code("SOC-1-0123456789abcdefghijklmnopqrstuv"));
        assert!(!valid_preview_code(
            "SOC-2-0123456789abcdefghijklmnopqrstuv"
        ));
        assert!(!valid_preview_code("SOC-1-0123456789abcdefghijklmnopqrstu"));
        assert!(!valid_preview_code(
            "SOC-1-0123456789abcdefghijklmnopqrstuv="
        ));
    }

    #[test]
    fn lookup_digest_is_domain_separated_and_deterministic() {
        let key = vec![7u8; 32];
        let one = lookup_digest("SOC-1-0123456789abcdefghijklmnopqrstuv", &key).unwrap();
        let two = lookup_digest("SOC-1-0123456789abcdefghijklmnopqrstuv", &key).unwrap();
        assert_eq!(one, two);
        assert_eq!(one.len(), 64);
        assert_ne!(
            one,
            lookup_digest("SOC-1-0123456789abcdefghijklmnopqrstuv", &[8u8; 32]).unwrap()
        );
    }
}

#[cfg(test)]
mod research_practice_tests {
    use super::*;
    #[test]
    fn practice_points_are_consistent_with_machine_evidence() {
        let rev = "a".repeat(64);
        let good = json!({"machine_rule_revision":rev,"practice_content":{"earned":1,"possible":1,"basis":"automatic_content_match"}});
        assert!(research_practice_valid("answer", "reference_match", &good));
        assert!(!research_practice_valid("answer", "known_mismatch", &good));
        assert!(!research_practice_valid("answer", "needs_review", &good));
        assert!(!research_practice_valid(
            "read",
            "reference_text_matched",
            &good
        ));
        assert!(!research_practice_valid(
            "retell",
            "partial_reference",
            &good
        ));
        assert!(!research_practice_valid("choice", "correct", &good));
        assert!(!research_practice_valid(
            "answer",
            "reference_match",
            &json!({"practice_content":good["practice_content"]})
        ));
        assert!(!research_practice_valid(
            "answer",
            "reference_match",
            &json!({"machine_rule_revision":"bad","practice_content":good["practice_content"]})
        ));
        for invalid in [
            json!(100),
            json!({"earned":100,"possible":1,"basis":"automatic_content_match"}),
            json!({"earned":1,"possible":0,"basis":"automatic_content_match"}),
            json!({"earned":1,"possible":1,"basis":"automatic_content_match","official":true}),
        ] {
            assert!(!research_practice_valid(
                "answer",
                "reference_match",
                &json!({"machine_rule_revision":rev,"practice_content":invalid})
            ));
        }
        assert!(research_practice_valid(
            "answer",
            "needs_review",
            &json!({"machine_rule_revision":rev,"practice_content":null})
        ));
        assert!(research_practice_valid(
            "answer",
            "unanswered",
            &json!({"machine_rule_revision":rev,"practice_content":{"earned":0,"possible":1,"basis":"no_answer_audio"}})
        ));
        assert!(research_practice_valid(
            "answer",
            "reference_match",
            &json!({"status":"reference_match"})
        ));
    }
}

#[cfg(test)]
mod research_fluency_tests {
    use super::*;
    #[test]
    fn recompute_descriptive_evidence_and_reject_inconsistent_fields() {
        let mut d = json!({"primary_text":"Trees also slow rainwater as it reaches the ground.","secondary_text":"Trees also slow rainwater as it reaches the ground.","timing":{"duration_ms":3558,"speech_ms":3558,"speech_segments":1,"internal_gap_count":0,"longest_internal_gap_ms":0},"fluency_evidence":{"schema_version":1,"basis":"vad_with_optional_dual_asr_word_count","speech_activity_percent":100,"internal_pause_count":0,"longest_internal_pause_ms":0,"agreed_recognized_words":9,"recording_words_per_minute":152,"active_speech_words_per_minute":152}});
        assert!(research_fluency_valid("reference_text_matched", &d));
        assert!(!research_fluency_valid("unanswered", &d));
        d["fluency_evidence"]["recording_words_per_minute"] = json!(999);
        assert!(!research_fluency_valid("reference_text_matched", &d));
        d["fluency_evidence"]["recording_words_per_minute"] = json!(152);
        d["secondary_text"] = json!("Trees also sow rainwater as it reaches the ground.");
        assert!(!research_fluency_valid("asr_disagreement", &d));
        for k in [
            "agreed_recognized_words",
            "recording_words_per_minute",
            "active_speech_words_per_minute",
        ] {
            d["fluency_evidence"][k] = Value::Null;
        }
        assert!(research_fluency_valid("asr_disagreement", &d));
        d["timing"]["speech_ms"] = json!(4000);
        assert!(!research_fluency_valid("asr_disagreement", &d));
        assert!(research_fluency_valid("unanswered", &json!({})));
    }
}
