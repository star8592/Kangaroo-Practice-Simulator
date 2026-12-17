//! Little Number Lab learning records, adaptive plan and role-scoped dashboard.
//! This module is the authoritative API/data boundary for /v1/keai/*.
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use chrono_tz::Asia::Shanghai;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    env,
    fs::{self, File, OpenOptions},
    io::{BufRead, BufReader, Read, Seek, SeekFrom, Write},
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use subtle::ConstantTimeEq;

type HmacSha256 = Hmac<Sha256>;
const SESSION_COOKIE: &str = "keai_session";
const CLIENT_HEADER: &str = "x-keai-client";
const CLIENT_HEADER_VALUE: &str = "little-number-lab";
const MAX_EVENTS: usize = 20_000;
const MAX_EVENT_BYTES: u64 = 12 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum KeaiRole {
    Caregiver,
    Parent,
    Teacher,
}

impl KeaiRole {
    fn as_str(self) -> &'static str {
        match self {
            Self::Caregiver => "caregiver",
            Self::Parent => "parent",
            Self::Teacher => "teacher",
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct EventInput {
    session_id: Option<String>,
    game_id: String,
    expected: i32,
    answer: Option<i32>,
    attempts: Option<i32>,
    hint_level: Option<i32>,
    duration_ms: Option<i64>,
    interaction_count: Option<i32>,
    wrong_answers: Option<Vec<i32>>,
    skipped: Option<bool>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct KeaiEvent {
    id: String,
    session_id: String,
    game_id: String,
    skill_id: String,
    expected: i32,
    answer: Option<i32>,
    correct: bool,
    independent: bool,
    assisted: bool,
    skipped: bool,
    attempts: i32,
    hint_level: i32,
    duration_ms: i64,
    interaction_count: i32,
    wrong_answers: Vec<i32>,
    error_type: Option<String>,
    created_at: i64,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct TeachingConfig {
    range_limit: String,
    path_direction: String,
}

impl Default for TeachingConfig {
    fn default() -> Self {
        Self {
            range_limit: "auto".into(),
            path_direction: "backward".into(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlanTask {
    id: String,
    game_id: String,
    title: String,
    goal: String,
    duration_minutes: u32,
    range_max: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    direction: Option<String>,
    caregiver_tip: String,
    order: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct DailyPlan {
    date: String,
    stage: String,
    tasks: Vec<PlanTask>,
    note: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SkillStat {
    game_id: String,
    game_title: String,
    skill_id: String,
    skill_label: String,
    rounds: usize,
    independent: usize,
    assisted: usize,
    skipped: usize,
    independent_rate: Option<f64>,
    error_count: usize,
    practice_days: usize,
    last_played_at: Option<i64>,
}

#[derive(Clone)]
pub struct KeaiStore {
    inner: Arc<KeaiStoreInner>,
}

struct KeaiStoreInner {
    dir: PathBuf,
    write_lock: Mutex<()>,
    rate_limits: Mutex<HashMap<String, RateEntry>>,
}

struct RateEntry {
    started: Instant,
    count: u32,
}

#[derive(Debug, Serialize, Deserialize)]
struct SessionPayload {
    role: KeaiRole,
    exp: i64,
    nonce: String,
}

impl KeaiStore {
    pub fn from_env() -> Self {
        let dir = env::var("SOCTHINK_KEAI_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("private/keai"));
        Self::new(dir)
    }

    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self {
            inner: Arc::new(KeaiStoreInner {
                dir: dir.into(),
                write_lock: Mutex::new(()),
                rate_limits: Mutex::new(HashMap::new()),
            }),
        }
    }

    fn ensure_dir(&self) -> Result<(), String> {
        fs::create_dir_all(&self.inner.dir).map_err(|error| format!("STORE: {error}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&self.inner.dir, fs::Permissions::from_mode(0o700))
                .map_err(|error| format!("STORE: {error}"))?;
        }
        Ok(())
    }

    fn path(&self, name: &str) -> PathBuf {
        self.inner.dir.join(name)
    }

    fn read_events(&self) -> Result<Vec<KeaiEvent>, String> {
        self.ensure_dir()?;
        let path = self.path("events.jsonl");
        if !path.exists() {
            return Ok(Vec::new());
        }
        let mut file = File::open(path).map_err(|error| format!("STORE: {error}"))?;
        let file_len = file
            .metadata()
            .map_err(|error| format!("STORE: {error}"))?
            .len();
        if file_len > MAX_EVENT_BYTES {
            file.seek(SeekFrom::Start(file_len - MAX_EVENT_BYTES))
                .map_err(|error| format!("STORE: {error}"))?;
        }
        let mut reader = BufReader::new(file);
        let mut queue = VecDeque::with_capacity(MAX_EVENTS);
        let mut line = String::new();
        if file_len > MAX_EVENT_BYTES {
            // Skip the first partial JSONL record at the bounded tail boundary.
            reader
                .read_line(&mut line)
                .map_err(|error| format!("STORE: {error}"))?;
        }
        loop {
            line.clear();
            let bytes = reader
                .read_line(&mut line)
                .map_err(|error| format!("STORE: {error}"))?;
            if bytes == 0 {
                break;
            }
            if let Ok(event) = serde_json::from_str::<KeaiEvent>(line.trim())
                && valid_game(&event.game_id)
            {
                if queue.len() == MAX_EVENTS {
                    queue.pop_front();
                }
                queue.push_back(event);
            }
        }
        Ok(queue.into_iter().collect())
    }

    fn append_event(&self, input: EventInput) -> Result<Value, String> {
        if !valid_game(&input.game_id) {
            return Err("INVALID_GAME".into());
        }
        if !(0..=20).contains(&input.expected) {
            return Err("INVALID_EXPECTED".into());
        }
        let skipped = input.skipped.unwrap_or(false);
        if !skipped
            && !input
                .answer
                .is_some_and(|answer| (0..=20).contains(&answer))
        {
            return Err("INVALID_ANSWER".into());
        }
        if input
            .answer
            .is_some_and(|answer| !(0..=20).contains(&answer))
        {
            return Err("INVALID_ANSWER".into());
        }
        let attempts = input.attempts.unwrap_or(1);
        let hint_level = input.hint_level.unwrap_or(0);
        let duration_ms = input.duration_ms.unwrap_or(0);
        let interaction_count = input.interaction_count.unwrap_or(0);
        if !(1..=12).contains(&attempts)
            || !(0..=3).contains(&hint_level)
            || !(0..=900_000).contains(&duration_ms)
            || !(0..=100).contains(&interaction_count)
        {
            return Err("INVALID_METRICS".into());
        }
        let wrong_answers = input.wrong_answers.unwrap_or_default();
        if wrong_answers.len() > 8 || wrong_answers.iter().any(|value| !(0..=20).contains(value)) {
            return Err("INVALID_WRONG_ANSWERS".into());
        }
        let correct = !skipped && input.answer == Some(input.expected);
        let independent = correct && attempts == 1 && hint_level == 0;
        let error_type = if skipped {
            Some("skipped".to_string())
        } else if let Some(first_wrong) = wrong_answers.first() {
            error_type_for(&input.game_id, input.expected, *first_wrong)
        } else if !correct {
            input
                .answer
                .and_then(|answer| error_type_for(&input.game_id, input.expected, answer))
        } else if attempts > 1 {
            Some("recovered_after_retry".into())
        } else {
            None
        };
        let session_id = input
            .session_id
            .filter(|value| valid_session_id(value))
            .unwrap_or_else(random_hex_16);
        let event = KeaiEvent {
            id: random_hex_16(),
            session_id,
            game_id: input.game_id.clone(),
            skill_id: game_skill(&input.game_id).unwrap().0.into(),
            expected: input.expected,
            answer: input.answer,
            correct,
            independent,
            assisted: correct && !independent,
            skipped,
            attempts,
            hint_level,
            duration_ms,
            interaction_count,
            wrong_answers,
            error_type,
            created_at: now_ms(),
        };
        self.ensure_dir()?;
        let _guard = self
            .inner
            .write_lock
            .lock()
            .map_err(|_| "STORE_LOCK".to_string())?;
        let path = self.path("events.jsonl");
        let mut options = OpenOptions::new();
        options.create(true).append(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options
            .open(path)
            .map_err(|error| format!("STORE: {error}"))?;
        let line = serde_json::to_vec(&event).map_err(|error| format!("STORE: {error}"))?;
        file.write_all(&line)
            .map_err(|error| format!("STORE: {error}"))?;
        file.write_all(b"\n")
            .map_err(|error| format!("STORE: {error}"))?;
        file.flush().map_err(|error| format!("STORE: {error}"))?;
        Ok(json!({ "id": event.id, "correct": event.correct, "independent": event.independent }))
    }

    fn read_config(&self) -> TeachingConfig {
        let path = self.path("teaching-config.json");
        fs::read_to_string(path)
            .ok()
            .and_then(|raw| serde_json::from_str::<TeachingConfig>(&raw).ok())
            .filter(valid_config)
            .unwrap_or_default()
    }

    fn save_config(&self, config: TeachingConfig) -> Result<(), String> {
        if !valid_config(&config) {
            return Err("INVALID_TEACHING_CONFIG".into());
        }
        self.ensure_dir()?;
        let _guard = self
            .inner
            .write_lock
            .lock()
            .map_err(|_| "STORE_LOCK".to_string())?;
        self.write_json_atomic("teaching-config.json", &config)
    }

    fn write_json_atomic<T: Serialize>(&self, name: &str, value: &T) -> Result<(), String> {
        let target = self.path(name);
        let temporary = self.path(&format!("{name}.{}.tmp", random_hex_16()));
        let bytes = serde_json::to_vec_pretty(value).map_err(|error| format!("STORE: {error}"))?;
        let mut options = OpenOptions::new();
        options.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options
            .open(&temporary)
            .map_err(|error| format!("STORE: {error}"))?;
        file.write_all(&bytes)
            .map_err(|error| format!("STORE: {error}"))?;
        file.sync_all().map_err(|error| format!("STORE: {error}"))?;
        fs::rename(&temporary, &target).map_err(|error| format!("STORE: {error}"))?;
        Ok(())
    }

    fn verify_access_code(&self, candidate: &str) -> Option<KeaiRole> {
        if !(24..=128).contains(&candidate.len()) {
            return None;
        }
        let actual = format!("{:x}", Sha256::digest(candidate.as_bytes()));
        let raw = fs::read_to_string(self.path("access-codes.json")).ok()?;
        let hashes: HashMap<String, String> = serde_json::from_str(&raw).ok()?;
        for role in [KeaiRole::Caregiver, KeaiRole::Parent, KeaiRole::Teacher] {
            let Some(stored) = hashes.get(role.as_str()) else {
                continue;
            };
            if stored.len() == actual.len()
                && actual.as_bytes().ct_eq(stored.as_bytes()).unwrap_u8() == 1
            {
                return Some(role);
            }
        }
        None
    }

    fn session_secret(&self) -> Result<String, String> {
        self.ensure_dir()?;
        let path = self.path("session-secret.txt");
        if !path.exists() {
            let secret = random_hex_bytes(48)?;
            let mut options = OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600);
            }
            match options.open(&path) {
                Ok(mut file) => {
                    file.write_all(secret.as_bytes())
                        .map_err(|error| format!("STORE: {error}"))?;
                    file.sync_all().map_err(|error| format!("STORE: {error}"))?;
                }
                Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {}
                Err(error) => return Err(format!("STORE: {error}")),
            }
        }
        fs::read_to_string(path)
            .map(|value| value.trim().to_string())
            .map_err(|error| format!("STORE: {error}"))
    }

    fn create_session(&self, role: KeaiRole) -> Result<String, String> {
        let payload = SessionPayload {
            role,
            exp: now_seconds() + 30 * 24 * 60 * 60,
            nonce: random_hex_16(),
        };
        let payload = URL_SAFE_NO_PAD
            .encode(serde_json::to_vec(&payload).map_err(|error| error.to_string())?);
        let secret = self.session_secret()?;
        let mut mac =
            HmacSha256::new_from_slice(secret.as_bytes()).map_err(|_| "SESSION_SECRET_INVALID")?;
        mac.update(payload.as_bytes());
        let signature = URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes());
        Ok(format!("{payload}.{signature}"))
    }

    fn role_from_session(&self, token: &str) -> Option<KeaiRole> {
        if token.len() > 2048 {
            return None;
        }
        let (payload, signature) = token.split_once('.')?;
        if payload.is_empty() || signature.is_empty() || signature.contains('.') {
            return None;
        }
        let secret = self.session_secret().ok()?;
        let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).ok()?;
        mac.update(payload.as_bytes());
        let signature = URL_SAFE_NO_PAD.decode(signature).ok()?;
        mac.verify_slice(&signature).ok()?;
        let bytes = URL_SAFE_NO_PAD.decode(payload).ok()?;
        let value: SessionPayload = serde_json::from_slice(&bytes).ok()?;
        if value.exp <= now_seconds() {
            return None;
        }
        Some(value.role)
    }

    fn role_from_headers(&self, headers: &HeaderMap) -> Option<KeaiRole> {
        let cookie = headers.get(header::COOKIE)?.to_str().ok()?;
        let token = cookie.split(';').find_map(|part| {
            let (name, value) = part.trim().split_once('=')?;
            (name == SESSION_COOKIE).then_some(value)
        })?;
        self.role_from_session(token)
    }

    fn rate_allowed(&self, key: &str, limit: u32, window: Duration) -> bool {
        let Ok(mut rates) = self.inner.rate_limits.lock() else {
            return false;
        };
        let now = Instant::now();
        let entry = rates.entry(key.to_string()).or_insert(RateEntry {
            started: now,
            count: 0,
        });
        if now.duration_since(entry.started) >= window {
            entry.started = now;
            entry.count = 0;
        }
        entry.count = entry.count.saturating_add(1);
        entry.count <= limit
    }

    fn plan(&self) -> Result<DailyPlan, String> {
        let events = self.read_events()?;
        let skills = build_skill_stats(&events);
        let config = self.read_config();
        let stable = |skill_id: &str| {
            skills
                .iter()
                .find(|item| item.skill_id == skill_id)
                .is_some_and(skill_is_stable)
        };
        let weakest = skills
            .iter()
            .filter(|item| item.rounds >= 3 && item.independent_rate.is_some())
            .min_by(|left, right| {
                left.independent_rate
                    .unwrap_or(1.0)
                    .total_cmp(&right.independent_rate.unwrap_or(1.0))
            });
        let override_range = match config.range_limit.as_str() {
            "5" => Some(5),
            "10" => Some(10),
            _ => None,
        };
        let count_range = override_range.unwrap_or(if stable("one_to_one") { 10 } else { 5 });
        let collect_range =
            override_range.unwrap_or(if stable("quantity_mapping") { 10 } else { 5 });
        let path_range = override_range.unwrap_or(if stable("number_sequence") { 10 } else { 5 });
        let direction = match config.path_direction.as_str() {
            "forward" => Some("forward".to_string()),
            "mixed" => None,
            _ => Some("backward".to_string()),
        };
        let mut tasks = vec![
            PlanTask {
                id: "daily-count".into(),
                game_id: "count".into(),
                title: "苹果点点名".into(),
                goal: "每个苹果只数一次，最后说出一共有几个。".into(),
                duration_minutes: 3,
                range_max: count_range,
                direction: None,
                caregiver_tip: "让孩子自己点物品，不要替她报数；数完再问一共有几个。".into(),
                order: 1,
            },
            PlanTask {
                id: "daily-collect".into(),
                game_id: "collect".into(),
                title: "水果小订单".into(),
                goal: "听到数量后，拿出一样多的水果。".into(),
                duration_minutes: 3,
                range_max: collect_range,
                direction: None,
                caregiver_tip: "拿错时先请她重新摆一排，再慢慢点数验证。".into(),
                order: 2,
            },
            PlanTask {
                id: "daily-path".into(),
                game_id: "path".into(),
                title: if config.path_direction == "forward" {
                    "小兔子向前走".into()
                } else if config.path_direction == "mixed" {
                    "小兔子数字小路".into()
                } else {
                    "小兔子倒着走".into()
                },
                goal: match config.path_direction.as_str() {
                    "forward" => "从熟悉的数字开始，向前走一步。".to_string(),
                    "mixed" => "向前或向后各走一步，观察数字怎样变化。".to_string(),
                    _ => "从熟悉的数字开始，向后退一步。".to_string(),
                },
                duration_minutes: 3,
                range_max: path_range,
                direction,
                caregiver_tip: "让孩子边走边数，不追求速度；遇到困难时回到更小的范围。".into(),
                order: 3,
            },
        ];
        if let Some(weakest) = weakest
            && let Some(index) = tasks
                .iter()
                .position(|task| task.game_id == weakest.game_id)
            && index > 0
        {
            let item = tasks.remove(index);
            tasks.insert(0, item);
        }
        for (index, task) in tasks.iter_mut().enumerate() {
            task.order = index + 1;
            task.id = format!("{}-{}", date_key(now_ms()), task.id);
        }
        let core_stable =
            stable("one_to_one") && stable("quantity_mapping") && stable("number_sequence");
        let stage = if config.range_limit != "auto" {
            format!("教师设置 · 1～{}", config.range_limit)
        } else if core_stable {
            "数字关系 · 1～10".into()
        } else {
            "数感起步 · 1～5".into()
        };
        Ok(DailyPlan {
            date: date_key(now_ms()),
            stage,
            tasks,
            note:
                "每天短时练习即可。完成质量比题量和速度更重要；只有跨日期稳定独立完成后才扩大范围。"
                    .into(),
        })
    }

    fn dashboard(&self, role: KeaiRole) -> Result<Value, String> {
        let events = self.read_events()?;
        let now = now_ms();
        let today = date_key(now);
        let last_week = now - 7 * 24 * 60 * 60 * 1000;
        let today_events: Vec<&KeaiEvent> = events
            .iter()
            .filter(|event| date_key(event.created_at) == today)
            .collect();
        let week_events: Vec<&KeaiEvent> = events
            .iter()
            .filter(|event| event.created_at >= last_week)
            .collect();
        let completed: Vec<&KeaiEvent> = events.iter().filter(|event| event.correct).collect();
        let independent = completed.iter().filter(|event| event.independent).count();
        let assisted = completed.iter().filter(|event| event.assisted).count();
        let skipped = events.iter().filter(|event| event.skipped).count();
        let today_game_ids: Vec<String> = today_events
            .iter()
            .filter(|event| event.correct)
            .map(|event| event.game_id.clone())
            .collect::<HashSet<_>>()
            .into_iter()
            .collect();
        let summary = json!({
            "totalRounds": events.len(),
            "todayRounds": today_events.len(),
            "weekRounds": week_events.len(),
            "independentRounds": independent,
            "assistedRounds": assisted,
            "skippedRounds": skipped,
            "independentRate": if completed.is_empty() { Value::Null } else { json!(independent as f64 / completed.len() as f64) },
            "todayGames": today_game_ids.len(),
            "todayGameIds": today_game_ids,
        });
        let skills = build_skill_stats(&events);
        let trend = build_trend(&events, now);
        let recent: Vec<Value> = events
            .iter()
            .rev()
            .take(30)
            .map(|event| recent_view(event, role))
            .collect();
        let recent_for_role = if role == KeaiRole::Caregiver {
            recent.iter().take(6).cloned().collect::<Vec<_>>()
        } else if role == KeaiRole::Parent {
            recent.iter().take(12).cloned().collect::<Vec<_>>()
        } else {
            recent.clone()
        };
        let role_summary = match role {
            KeaiRole::Caregiver => json!({
                "totalRounds": events.len(),
                "todayRounds": today_events.len(),
                "todayGames": today_game_ids.len(),
                "todayGameIds": today_game_ids,
            }),
            KeaiRole::Parent => json!({
                "totalRounds": events.len(),
                "weekRounds": week_events.len(),
                "independentRounds": independent,
                "assistedRounds": assisted,
                "independentRate": if completed.is_empty() { Value::Null } else { json!(independent as f64 / completed.len() as f64) },
            }),
            KeaiRole::Teacher => summary,
        };
        let plan = self.plan()?;
        let mut result = json!({
            "role": role.as_str(),
            "childLabel": "可爱",
            "asOf": now,
            "summary": role_summary,
            "dailyPlan": plan,
            "recent": recent_for_role,
        });
        match role {
            KeaiRole::Caregiver => {}
            KeaiRole::Parent => {
                result["skills"] = serde_json::to_value(skills).unwrap_or(Value::Null);
                result["trend"] = trend;
            }
            KeaiRole::Teacher => {
                result["skills"] = serde_json::to_value(skills).unwrap_or(Value::Null);
                result["trend"] = trend;
                result["settings"] =
                    serde_json::to_value(self.read_config()).unwrap_or(Value::Null);
                result["errors"] = error_distribution(&events);
                result["evidence"] = Value::Array(recent);
            }
        }
        Ok(result)
    }
}

fn skill_is_stable(item: &SkillStat) -> bool {
    item.independent + item.assisted >= 5
        && item.practice_days >= 2
        && item.independent_rate.is_some_and(|rate| rate >= 0.8)
}

fn valid_config(config: &TeachingConfig) -> bool {
    matches!(config.range_limit.as_str(), "auto" | "5" | "10")
        && matches!(
            config.path_direction.as_str(),
            "backward" | "forward" | "mixed"
        )
}

fn valid_game(game_id: &str) -> bool {
    game_skill(game_id).is_some()
}

fn game_skill(game_id: &str) -> Option<(&'static str, &'static str, &'static str)> {
    match game_id {
        "count" => Some(("one_to_one", "点点数数", "一一对应与点数")),
        "collect" => Some(("quantity_mapping", "小小商店", "数字与数量对应")),
        "path" => Some(("number_sequence", "数字小路", "顺数与倒数")),
        "detect" => Some(("number_order", "数字侦探", "数字顺序与缺失数")),
        "frames" => Some(("cardinality", "数字积木", "数量结构与总数")),
        "rhythm" => Some(("auditory_quantity", "节奏乐队", "听觉数量感")),
        _ => None,
    }
}

fn error_type_for(game_id: &str, expected: i32, answer: i32) -> Option<String> {
    let value = match game_id {
        "count" => {
            if answer < expected {
                "undercount"
            } else {
                "overcount"
            }
        }
        "collect" => {
            if answer < expected {
                "quantity_too_few"
            } else {
                "quantity_too_many"
            }
        }
        "path" => "sequence_confusion",
        "detect" => "missing_number_confusion",
        "frames" => "quantity_structure_confusion",
        "rhythm" => "auditory_quantity_confusion",
        _ => return None,
    };
    Some(value.into())
}

fn valid_session_id(value: &str) -> bool {
    (8..=80).contains(&value.len())
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

fn now_seconds() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

fn date_key(timestamp_ms: i64) -> String {
    DateTime::<Utc>::from_timestamp_millis(timestamp_ms)
        .unwrap_or_else(Utc::now)
        .with_timezone(&Shanghai)
        .format("%Y-%m-%d")
        .to_string()
}

fn random_hex_bytes(length: usize) -> Result<String, String> {
    let mut bytes = vec![0_u8; length];
    File::open("/dev/urandom")
        .and_then(|mut file| file.read_exact(&mut bytes))
        .map_err(|error| format!("RANDOM: {error}"))?;
    Ok(bytes.iter().map(|byte| format!("{byte:02x}")).collect())
}

fn random_hex_16() -> String {
    random_hex_bytes(16).unwrap_or_else(|_| format!("fallback-{}", now_ms()))
}

fn build_skill_stats(events: &[KeaiEvent]) -> Vec<SkillStat> {
    let mut result = Vec::new();
    for game_id in ["count", "collect", "path", "detect", "frames", "rhythm"] {
        let Some((skill_id, game_title, skill_label)) = game_skill(game_id) else {
            continue;
        };
        let rows: Vec<&KeaiEvent> = events
            .iter()
            .filter(|event| event.game_id == game_id)
            .collect();
        let completed: Vec<&KeaiEvent> =
            rows.iter().copied().filter(|event| event.correct).collect();
        let independent = completed.iter().filter(|event| event.independent).count();
        let assisted = completed.iter().filter(|event| event.assisted).count();
        let skipped = rows.iter().filter(|event| event.skipped).count();
        let error_count = rows
            .iter()
            .filter(|event| {
                event
                    .error_type
                    .as_deref()
                    .is_some_and(|kind| kind != "skipped" && kind != "recovered_after_retry")
            })
            .count();
        let practice_days: HashSet<String> = rows
            .iter()
            .map(|event| date_key(event.created_at))
            .collect();
        result.push(SkillStat {
            game_id: game_id.into(),
            game_title: game_title.into(),
            skill_id: skill_id.into(),
            skill_label: skill_label.into(),
            rounds: rows.len(),
            independent,
            assisted,
            skipped,
            independent_rate: if completed.is_empty() {
                None
            } else {
                Some(independent as f64 / completed.len() as f64)
            },
            error_count,
            practice_days: practice_days.len(),
            last_played_at: rows.last().map(|event| event.created_at),
        });
    }
    result
}

fn build_trend(events: &[KeaiEvent], now: i64) -> Value {
    let today = DateTime::<Utc>::from_timestamp_millis(now)
        .unwrap_or_else(Utc::now)
        .with_timezone(&Shanghai)
        .date_naive();
    let mut days = Vec::new();
    for offset in (0..7).rev() {
        let day = today - ChronoDuration::days(offset);
        let key = day.format("%Y-%m-%d").to_string();
        let rows: Vec<&KeaiEvent> = events
            .iter()
            .filter(|event| date_key(event.created_at) == key)
            .collect();
        days.push(json!({
            "date": day.format("%m-%d").to_string(),
            "rounds": rows.len(),
            "independent": rows.iter().filter(|event| event.independent).count(),
        }));
    }
    Value::Array(days)
}

fn recent_view(event: &KeaiEvent, role: KeaiRole) -> Value {
    let (_, game_title, skill_label) =
        game_skill(&event.game_id).unwrap_or(("", "游戏", "数学能力"));
    match role {
        KeaiRole::Caregiver => json!({
            "id": event.id, "gameId": event.game_id, "gameTitle": game_title,
            "correct": event.correct, "independent": event.independent,
            "assisted": event.assisted, "skipped": event.skipped, "createdAt": event.created_at,
        }),
        KeaiRole::Parent => json!({
            "id": event.id, "gameId": event.game_id, "gameTitle": game_title,
            "skillLabel": skill_label, "correct": event.correct,
            "independent": event.independent, "assisted": event.assisted,
            "skipped": event.skipped, "createdAt": event.created_at,
        }),
        KeaiRole::Teacher => json!({
            "id": event.id, "gameId": event.game_id, "gameTitle": game_title,
            "skillLabel": skill_label, "expected": event.expected, "answer": event.answer,
            "correct": event.correct, "independent": event.independent,
            "assisted": event.assisted, "skipped": event.skipped,
            "attempts": event.attempts, "hintLevel": event.hint_level,
            "durationMs": event.duration_ms, "errorType": event.error_type,
            "errorLabel": event.error_type.as_deref().map(error_label),
            "createdAt": event.created_at,
        }),
    }
}

fn error_label(value: &str) -> &'static str {
    match value {
        "undercount" => "点数偏少",
        "overcount" => "点数偏多",
        "quantity_too_few" => "取物偏少",
        "quantity_too_many" => "取物偏多",
        "sequence_confusion" => "数序混乱",
        "missing_number_confusion" => "缺失数字判断",
        "quantity_structure_confusion" => "数量结构混淆",
        "auditory_quantity_confusion" => "听觉数量对应",
        "skipped" => "主动跳过",
        "recovered_after_retry" => "重试后完成",
        _ => "其他",
    }
}

fn error_distribution(events: &[KeaiEvent]) -> Value {
    let mut counts: HashMap<String, usize> = HashMap::new();
    for event in events {
        if let Some(kind) = &event.error_type {
            *counts.entry(kind.clone()).or_default() += 1;
        }
    }
    let mut items: Vec<(String, usize)> = counts.into_iter().collect();
    items.sort_by_key(|item| std::cmp::Reverse(item.1));
    Value::Array(
        items
            .into_iter()
            .map(|(id, count)| {
                json!({
                    "id": id, "label": error_label(&id), "count": count,
                })
            })
            .collect(),
    )
}

fn request_client_ok(headers: &HeaderMap) -> bool {
    headers
        .get(CLIENT_HEADER)
        .and_then(|value| value.to_str().ok())
        == Some(CLIENT_HEADER_VALUE)
}

fn secure_request(headers: &HeaderMap) -> bool {
    headers
        .get("x-forwarded-proto")
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.split(',').next().unwrap_or("").trim() == "https")
        || headers
            .get(header::ORIGIN)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.starts_with("https://"))
}

fn client_key(headers: &HeaderMap) -> String {
    headers
        .get("x-forwarded-for")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(',').next())
        .or_else(|| {
            headers
                .get("x-real-ip")
                .and_then(|value| value.to_str().ok())
        })
        .unwrap_or("unknown")
        .trim()
        .chars()
        .take(80)
        .collect()
}

fn no_store(mut response: Response) -> Response {
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store, max-age=0"),
    );
    response
}

fn error_response(status: StatusCode, message: &str) -> Response {
    no_store((status, Json(json!({ "error": message }))).into_response())
}

async fn get_plan(State(store): State<KeaiStore>, headers: HeaderMap) -> Response {
    if store.role_from_headers(&headers).is_none() {
        return error_response(StatusCode::UNAUTHORIZED, "请先由阿姨、家长或老师解锁游戏");
    }
    match store.plan() {
        Ok(plan) => {
            no_store(Json(serde_json::to_value(plan).unwrap_or(Value::Null)).into_response())
        }
        Err(_) => error_response(StatusCode::SERVICE_UNAVAILABLE, "训练计划暂时不可用"),
    }
}

async fn post_event(
    State(store): State<KeaiStore>,
    headers: HeaderMap,
    Json(input): Json<EventInput>,
) -> Response {
    if !request_client_ok(&headers) {
        return error_response(StatusCode::FORBIDDEN, "无效操作来源");
    }
    if store.role_from_headers(&headers).is_none() {
        return error_response(StatusCode::UNAUTHORIZED, "请先由阿姨、家长或老师解锁游戏");
    }
    if !store.rate_allowed(
        &format!("events:{}", client_key(&headers)),
        90,
        Duration::from_secs(60),
    ) {
        return error_response(StatusCode::TOO_MANY_REQUESTS, "提交过于频繁");
    }
    match store.append_event(input) {
        Ok(result) => no_store((StatusCode::CREATED, Json(json!({ "saved": true, "id": result["id"], "correct": result["correct"], "independent": result["independent"] }))).into_response()),
        Err(message) if message.starts_with("INVALID_") => error_response(StatusCode::BAD_REQUEST, "学习记录格式无效"),
        Err(_) => error_response(StatusCode::SERVICE_UNAVAILABLE, "暂时无法保存学习记录"),
    }
}

async fn get_access(State(store): State<KeaiStore>, headers: HeaderMap) -> Response {
    let role = store.role_from_headers(&headers);
    no_store(
        Json(json!({ "authenticated": role.is_some(), "role": role.map(KeaiRole::as_str) }))
            .into_response(),
    )
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct AccessInput {
    code: String,
}

async fn post_access(
    State(store): State<KeaiStore>,
    headers: HeaderMap,
    Json(input): Json<AccessInput>,
) -> Response {
    if !request_client_ok(&headers) {
        return error_response(StatusCode::FORBIDDEN, "请从本页面提交访问码");
    }
    if !store.rate_allowed(
        &format!("access:{}", client_key(&headers)),
        12,
        Duration::from_secs(600),
    ) {
        return error_response(StatusCode::TOO_MANY_REQUESTS, "尝试次数过多，请稍后再试");
    }
    let Some(role) = store.verify_access_code(&input.code) else {
        return error_response(StatusCode::UNAUTHORIZED, "访问码不正确");
    };
    let token = match store.create_session(role) {
        Ok(value) => value,
        Err(_) => return error_response(StatusCode::SERVICE_UNAVAILABLE, "访问服务暂时不可用"),
    };
    let secure = secure_request(&headers);
    let cookie = format!(
        "{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000{}",
        if secure { "; Secure" } else { "" }
    );
    let mut response =
        Json(json!({ "authenticated": true, "role": role.as_str() })).into_response();
    if let Ok(value) = HeaderValue::from_str(&cookie) {
        response.headers_mut().insert(header::SET_COOKIE, value);
    }
    no_store(response)
}

async fn delete_access(headers: HeaderMap) -> Response {
    if !request_client_ok(&headers) {
        return error_response(StatusCode::FORBIDDEN, "无效操作来源");
    }
    let secure = secure_request(&headers);
    let cookie = format!(
        "{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0{}",
        if secure { "; Secure" } else { "" }
    );
    let mut response = Json(json!({ "authenticated": false })).into_response();
    if let Ok(value) = HeaderValue::from_str(&cookie) {
        response.headers_mut().insert(header::SET_COOKIE, value);
    }
    no_store(response)
}

async fn get_dashboard(State(store): State<KeaiStore>, headers: HeaderMap) -> Response {
    let Some(role) = store.role_from_headers(&headers) else {
        return error_response(StatusCode::UNAUTHORIZED, "需要访问权限");
    };
    match store.dashboard(role) {
        Ok(value) => no_store(Json(value).into_response()),
        Err(_) => error_response(StatusCode::SERVICE_UNAVAILABLE, "学习档案暂时不可用"),
    }
}

async fn post_settings(
    State(store): State<KeaiStore>,
    headers: HeaderMap,
    Json(config): Json<TeachingConfig>,
) -> Response {
    if !request_client_ok(&headers) {
        return error_response(StatusCode::FORBIDDEN, "无效操作来源");
    }
    if store.role_from_headers(&headers) != Some(KeaiRole::Teacher) {
        return error_response(StatusCode::FORBIDDEN, "只有老师可以调整教学设置");
    }
    if !valid_config(&config) {
        return error_response(StatusCode::BAD_REQUEST, "教学设置无效，未保存");
    }
    match store.save_config(config.clone()) {
        Ok(()) => no_store(Json(json!({ "saved": true, "settings": config })).into_response()),
        Err(_) => error_response(StatusCode::SERVICE_UNAVAILABLE, "教学设置暂时无法保存"),
    }
}

pub fn router(store: KeaiStore) -> Router {
    Router::new()
        .route("/v1/keai/plan", get(get_plan))
        .route("/v1/keai/events", post(post_event))
        .route(
            "/v1/keai/access",
            get(get_access).post(post_access).delete(delete_access),
        )
        .route("/v1/keai/dashboard", get(get_dashboard))
        .route("/v1/keai/settings", post(post_settings))
        .layer(DefaultBodyLimit::max(4096))
        .with_state(store)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store() -> KeaiStore {
        let dir = std::env::temp_dir().join(format!(
            "keai-rust-test-{}-{}",
            std::process::id(),
            random_hex_16()
        ));
        KeaiStore::new(dir)
    }

    #[test]
    fn records_are_derived_and_retries_keep_the_original_error_type() {
        let store = temp_store();
        let input: EventInput = serde_json::from_value(json!({
            "sessionId": "session-test-001",
            "gameId": "count",
            "expected": 3,
            "answer": 3,
            "attempts": 2,
            "hintLevel": 1,
            "durationMs": 5300,
            "interactionCount": 3,
            "wrongAnswers": [2],
            "skipped": false
        }))
        .unwrap();
        let result = store.append_event(input).unwrap();
        assert_eq!(result["correct"], true);
        assert_eq!(result["independent"], false);
        let events = store.read_events().unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].skill_id, "one_to_one");
        assert_eq!(events[0].error_type.as_deref(), Some("undercount"));
        assert!(events[0].assisted);
    }

    #[test]
    fn access_codes_are_hashed_and_sessions_are_signed() {
        let store = temp_store();
        store.ensure_dir().unwrap();
        let code = "keai-test-caregiver-access-code-2026";
        let hash = format!("{:x}", Sha256::digest(code.as_bytes()));
        fs::write(
            store.path("access-codes.json"),
            json!({
                "caregiver": hash,
                "parent": "0".repeat(64),
                "teacher": "1".repeat(64),
            })
            .to_string(),
        )
        .unwrap();
        assert_eq!(store.verify_access_code(code), Some(KeaiRole::Caregiver));
        let token = store.create_session(KeaiRole::Caregiver).unwrap();
        assert_eq!(store.role_from_session(&token), Some(KeaiRole::Caregiver));
        assert_eq!(store.role_from_session(&(token + "x")), None);
    }

    #[test]
    fn adaptive_promotion_ignores_skipped_rounds() {
        let mostly_skipped = SkillStat {
            game_id: "count".into(),
            game_title: "点点数数".into(),
            skill_id: "one_to_one".into(),
            skill_label: "一一对应与点数".into(),
            rounds: 7,
            independent: 3,
            assisted: 0,
            skipped: 4,
            independent_rate: Some(1.0),
            error_count: 0,
            practice_days: 3,
            last_played_at: None,
        };
        assert!(!skill_is_stable(&mostly_skipped));
        let mastered = SkillStat {
            rounds: 6,
            independent: 5,
            assisted: 1,
            skipped: 0,
            practice_days: 2,
            ..mostly_skipped
        };
        assert!(skill_is_stable(&mastered));
    }

    #[test]
    fn teacher_settings_are_validated_and_persisted() {
        let store = temp_store();
        let config = TeachingConfig {
            range_limit: "5".into(),
            path_direction: "forward".into(),
        };
        store.save_config(config).unwrap();
        assert_eq!(store.read_config().range_limit, "5");
        assert_eq!(store.read_config().path_direction, "forward");
    }

    #[test]
    fn dashboard_data_is_role_scoped() {
        let store = temp_store();
        let input: EventInput = serde_json::from_value(json!({
            "sessionId": "session-test-002", "gameId": "count", "expected": 4,
            "answer": 4, "attempts": 1, "hintLevel": 0, "durationMs": 4200,
            "interactionCount": 4, "wrongAnswers": [], "skipped": false
        }))
        .unwrap();
        store.append_event(input).unwrap();
        let caregiver = store.dashboard(KeaiRole::Caregiver).unwrap();
        assert!(caregiver.get("skills").is_none());
        assert!(caregiver["recent"][0].get("attempts").is_none());
        let parent = store.dashboard(KeaiRole::Parent).unwrap();
        assert!(parent.get("skills").is_some());
        assert!(parent.get("errors").is_none());
        let teacher = store.dashboard(KeaiRole::Teacher).unwrap();
        assert!(teacher.get("skills").is_some());
        assert!(teacher.get("evidence").is_some());
        assert!(teacher.get("settings").is_some());
    }
}
