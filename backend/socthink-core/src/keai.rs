//! Little Number Lab learning records, adaptive plan and role-scoped dashboard.
//! This module is the authoritative API/data boundary for /v1/keai/*.
use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use chrono::{DateTime, Duration as ChronoDuration, NaiveDate, Utc};
use chrono_tz::Asia::Shanghai;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, HashMap, HashSet, VecDeque},
    env,
    fs::{self, File, OpenOptions},
    io::{BufRead, BufReader, Read, Seek, SeekFrom, Write},
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

const CLIENT_HEADER: &str = "x-keai-client";
const CLIENT_HEADER_VALUE: &str = "little-number-lab";
const MAX_EVENTS: usize = 50_000;
const MAX_EVENT_BYTES: u64 = 48 * 1024 * 1024;

fn default_sequence_length() -> i32 {
    1
}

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
    client_event_id: Option<String>,
    client_retry: Option<bool>,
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
    range_max: Option<i32>,
    direction: Option<String>,
    sequence_length: Option<i32>,
    material_id: Option<String>,
    arrangement: Option<String>,
    frame_mode: Option<String>,
    total_count: Option<i32>,
    visible_count: Option<i32>,
    review_of_session_id: Option<String>,
    review_day_offset: Option<i32>,
    response_times_ms: Option<Vec<i64>>,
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
    #[serde(default)]
    range_max: i32,
    #[serde(default)]
    direction: Option<String>,
    #[serde(default = "default_sequence_length")]
    sequence_length: i32,
    #[serde(default)]
    material_id: Option<String>,
    #[serde(default)]
    arrangement: Option<String>,
    #[serde(default)]
    frame_mode: Option<String>,
    #[serde(default)]
    total_count: Option<i32>,
    #[serde(default)]
    visible_count: Option<i32>,
    #[serde(default)]
    review_of_session_id: Option<String>,
    #[serde(default)]
    review_day_offset: Option<i32>,
    #[serde(default)]
    response_times_ms: Vec<i64>,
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
            path_direction: "forward".into(),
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
    #[serde(skip_serializing_if = "Option::is_none")]
    material_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    arrangement: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    frame_mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    review_of_session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    review_day_offset: Option<i32>,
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
    max_range: u32,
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
    scope: Option<String>,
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
            scope: None,
        }
    }

    fn for_scope(&self, scope: &str) -> Result<Self, String> {
        if scope.len() != 64 || !scope.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return Err("INVALID_SCOPE".into());
        }
        Ok(Self {
            inner: Arc::clone(&self.inner),
            scope: Some(scope.to_ascii_lowercase()),
        })
    }

    fn data_dir(&self) -> PathBuf {
        match &self.scope {
            Some(scope) => self.inner.dir.join(scope),
            None => self.inner.dir.clone(),
        }
    }

    fn ensure_dir(&self) -> Result<(), String> {
        fs::create_dir_all(&self.inner.dir).map_err(|error| format!("STORE: {error}"))?;
        let dir = self.data_dir();
        fs::create_dir_all(&dir).map_err(|error| format!("STORE: {error}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&self.inner.dir, fs::Permissions::from_mode(0o700))
                .map_err(|error| format!("STORE: {error}"))?;
            if self.scope.is_some() {
                fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))
                    .map_err(|error| format!("STORE: {error}"))?;
            }
        }
        Ok(())
    }

    fn path(&self, name: &str) -> PathBuf {
        self.data_dir().join(name)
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
        if input
            .client_event_id
            .as_deref()
            .is_some_and(|id| id.len() != 32 || !id.bytes().all(|b| b.is_ascii_hexdigit()))
        {
            return Err("INVALID_EVENT_ID".into());
        }
        if !valid_game(&input.game_id) {
            return Err("INVALID_GAME".into());
        }
        if !(0..=100).contains(&input.expected) {
            return Err("INVALID_EXPECTED".into());
        }
        let skipped = input.skipped.unwrap_or(false);
        let range_max = input.range_max.unwrap_or(4);
        if !(1..=100).contains(&range_max) {
            return Err("INVALID_RANGE".into());
        }
        let direction = if input.game_id == "path" {
            let value = input.direction.unwrap_or_else(|| "forward".into());
            if !matches!(value.as_str(), "forward" | "backward") {
                return Err("INVALID_DIRECTION".into());
            }
            Some(value)
        } else {
            if input.direction.is_some() {
                return Err("INVALID_DIRECTION".into());
            }
            None
        };
        let sequence_length = input.sequence_length.unwrap_or(1);
        if !(1..=3).contains(&sequence_length) || (input.game_id != "path" && sequence_length != 1)
        {
            return Err("INVALID_SEQUENCE_LENGTH".into());
        }
        let material_id = input.material_id.clone();
        if material_id
            .as_deref()
            .is_some_and(|value| !valid_material_id(value))
        {
            return Err("INVALID_MATERIAL".into());
        }
        let arrangement = input.arrangement.clone();
        if arrangement
            .as_deref()
            .is_some_and(|value| !valid_arrangement_for_game(&input.game_id, value))
        {
            return Err("INVALID_ARRANGEMENT".into());
        }
        let frame_mode = input.frame_mode.clone();
        let total_count = input.total_count;
        let visible_count = input.visible_count;
        match (input.game_id.as_str(), frame_mode.as_deref()) {
            ("frames", Some("build")) => {
                if total_count.is_some_and(|value| value != input.expected)
                    || visible_count.is_some()
                {
                    return Err("INVALID_FRAME_COUNTS".into());
                }
            }
            ("frames", Some("hidden")) => {
                let total = total_count.unwrap_or(0);
                let visible = visible_count.unwrap_or(0);
                if !(2..=100).contains(&total)
                    || !(1..total).contains(&visible)
                    || input.expected != total - visible
                    || range_max < total
                    || arrangement.as_deref() != Some("five-frame-hidden")
                {
                    return Err("INVALID_FRAME_COUNTS".into());
                }
            }
            ("frames", None) => {
                if total_count.is_some() || visible_count.is_some() {
                    return Err("INVALID_FRAME_COUNTS".into());
                }
            }
            (_, None) => {
                if total_count.is_some() || visible_count.is_some() {
                    return Err("INVALID_FRAME_COUNTS".into());
                }
            }
            _ => return Err("INVALID_FRAME_MODE".into()),
        }
        let session_id = input
            .session_id
            .clone()
            .filter(|value| valid_session_id(value))
            .unwrap_or_else(random_hex_16);
        let review_of_session_id = input.review_of_session_id.clone();
        let review_day_offset = input.review_day_offset;
        match (review_of_session_id.as_deref(), review_day_offset) {
            (Some(source), Some(offset))
                if valid_session_id(source) && source != session_id && matches!(offset, 2 | 3) => {}
            (None, None) => {}
            _ => return Err("INVALID_REVIEW_LINK".into()),
        }
        if let Some(source_id) = review_of_session_id.as_deref() {
            let source_rows: Vec<KeaiEvent> = self
                .read_events()?
                .into_iter()
                .filter(|event| {
                    event.session_id == source_id
                        && event.game_id == input.game_id
                        && event.range_max == range_max
                        && event.review_of_session_id.is_none()
                        && event.correct
                        && !event.skipped
                })
                .collect();
            if source_rows.is_empty()
                || !source_rows
                    .iter()
                    .any(|event| event.material_id.is_some() && event.arrangement.is_some())
                || material_id.is_none()
                || arrangement.is_none()
                || source_rows
                    .iter()
                    .any(|event| event.material_id == material_id)
                || source_rows
                    .iter()
                    .any(|event| event.arrangement == arrangement)
            {
                return Err("REVIEW_REQUIRES_NEW_MATERIAL_AND_ARRANGEMENT".into());
            }
        }
        if !skipped
            && !input
                .answer
                .is_some_and(|answer| (0..=100).contains(&answer))
        {
            return Err("INVALID_ANSWER".into());
        }
        if input
            .answer
            .is_some_and(|answer| !(0..=100).contains(&answer))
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
        if wrong_answers.len() > 8 || wrong_answers.iter().any(|value| !(0..=100).contains(value)) {
            return Err("INVALID_WRONG_ANSWERS".into());
        }
        let response_times_present = input.response_times_ms.is_some();
        let response_times_ms = input.response_times_ms.unwrap_or_default();
        if response_times_present
            && (response_times_ms.len() > 12
                || response_times_ms.len() > attempts as usize
                || response_times_ms
                    .iter()
                    .any(|value| !(0..=duration_ms).contains(value))
                || response_times_ms.windows(2).any(|pair| pair[0] > pair[1])
                || (!skipped && response_times_ms.len() != attempts as usize))
        {
            return Err("INVALID_RESPONSE_TIMELINE".into());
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
        let event = KeaiEvent {
            id: input.client_event_id.clone().unwrap_or_else(random_hex_16),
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
            response_times_ms,
            range_max,
            direction,
            sequence_length,
            material_id,
            arrangement,
            frame_mode,
            total_count,
            visible_count,
            review_of_session_id,
            review_day_offset,
            error_type,
            created_at: now_ms(),
        };
        self.ensure_dir()?;
        let _guard = self
            .inner
            .write_lock
            .lock()
            .map_err(|_| "STORE_LOCK".to_string())?;
        if input.client_retry.unwrap_or(false) && input.client_event_id.is_some() {
            if let Some(previous) = self
                .read_events()?
                .into_iter()
                .find(|row| row.id == event.id)
            {
                return Ok(
                    json!({"id":previous.id,"correct":previous.correct,"independent":previous.independent}),
                );
            }
        }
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
        let now = now_ms();
        let events = self.read_events()?;
        let skills = build_skill_stats(&events);
        let config = self.read_config();
        let weakest = skills
            .iter()
            .filter(|item| item.rounds >= 3 && item.independent_rate.is_some())
            .min_by(|left, right| {
                left.independent_rate
                    .unwrap_or(1.0)
                    .total_cmp(&right.independent_rate.unwrap_or(1.0))
            });
        let override_range = match config.range_limit.as_str() {
            "3" => Some(3),
            "4" => Some(4),
            "5" => Some(5),
            "10" => Some(10),
            _ => None,
        };
        // Expand the shared quantity band only when both one-to-one counting
        // and number-to-quantity mapping have evidence at the current band.
        let quantity_range = next_quantity_range(&events);
        let count_range = override_range.unwrap_or(quantity_range);
        let collect_range = override_range.unwrap_or(quantity_range);
        let path_direction = config.path_direction.as_str();
        let path_range = next_path_range(&events, quantity_range, path_direction, override_range);
        let direction = Some(path_direction.to_string());
        let mut tasks = vec![
            PlanTask {
                id: "daily-count".into(),
                game_id: "count".into(),
                title: "点点数数".into(),
                goal: "每个苹果只数一次，最后说出一共有几个。".into(),
                duration_minutes: 3,
                range_max: count_range,
                direction: None,
                material_id: None,
                arrangement: None,
                frame_mode: None,
                review_of_session_id: None,
                review_day_offset: None,
                caregiver_tip:
                    "请可爱自己用手指或触屏点每个物品一次；数完再问一共有几个。不要替她报数。"
                        .into(),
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
                material_id: None,
                arrangement: None,
                frame_mode: None,
                review_of_session_id: None,
                review_day_offset: None,
                caregiver_tip: "先听数量，再一个一个取物；拿错时重新排一排验证，不直接告诉答案。"
                    .into(),
                order: 2,
            },
            PlanTask {
                id: "daily-path".into(),
                game_id: "path".into(),
                title: if path_direction == "backward" {
                    "小兔子小范围倒退".into()
                } else {
                    "小兔子接数小路".into()
                },
                goal: if path_direction == "backward" {
                    "在3以内，从小兔子站着的数字向后退一步。".into()
                } else {
                    "从熟悉的数字开始，向前走一步。".into()
                },
                duration_minutes: 3,
                range_max: path_range,
                direction,
                material_id: None,
                arrangement: None,
                frame_mode: None,
                review_of_session_id: None,
                review_day_offset: None,
                caregiver_tip: if path_direction == "backward" {
                    "仅作教师观察或短时体验，范围不超过3；若混乱，马上回到实物和顺数。".into()
                } else {
                    "从中间数字出发，依次点出后面两个数字；每次只走一格，不要求从1背到10，也不追求速度。"
                        .into()
                },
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
        if let Some(review_task) = due_review_tasks(&events, now).into_iter().next()
            && let Some(index) = tasks.iter().position(|task| task.game_id == "path")
        {
            // Keep the daily plan short: a due retention check replaces the
            // exploratory number-path task; the latter remains available in free play.
            tasks[index] = review_task;
        }
        for (index, task) in tasks.iter_mut().enumerate() {
            task.order = index + 1;
            task.id = format!("{}-{}", date_key(now), task.id);
        }
        let stage = if config.range_limit != "auto" {
            format!("教师观察 · 1～{}", config.range_limit)
        } else if count_range >= 10 && collect_range >= 10 {
            "十以内数量关系 · 1～10".into()
        } else if count_range >= 5 && collect_range >= 5 {
            "数量结构建立 · 1～5".into()
        } else if count_range >= 4 && collect_range >= 4 {
            "数量对应 · 1～4".into()
        } else {
            "数感重建 · 1～3".into()
        };
        Ok(DailyPlan {
            date: date_key(now),
            stage,
            note: if tasks.iter().any(|task| task.review_day_offset.is_some()) {
                "今天安排了一项小小回忆探险：会更换物品和摆放方式，不提前提示答案；其余训练仍保持短时、低压力。".into()
            } else {
                "基线观察覆盖1–4，日常训练先从1–3开始。点数和按数取物需要跨日期独立完成、换材料迁移，并通过隔日回忆后，才逐步扩到1–4、1–5和1–10；倒数暂不作为默认日常任务。".into()
            },
            tasks,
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
        let today_review_keys: Vec<String> = today_events
            .iter()
            .filter_map(|event| {
                event
                    .review_of_session_id
                    .as_ref()
                    .zip(event.review_day_offset)
                    .map(|(source, offset)| format!("{source}:{offset}"))
            })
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
            "todayReviewKeys": today_review_keys,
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
                "todayReviewKeys": today_review_keys,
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
            "analysisWindowMaxRounds": MAX_EVENTS,
            "lessonGameStats": lesson_game_stats(&events, role),
            "activityGameStats": if role == KeaiRole::Caregiver { Value::Null } else { activity_game_stats(&events, role) },
        });
        match role {
            KeaiRole::Caregiver => {}
            KeaiRole::Parent => {
                result["skills"] = serde_json::to_value(skills).unwrap_or(Value::Null);
                result["trend"] = trend;
                result["retention"] = retention_summary(&events, now);
            }
            KeaiRole::Teacher => {
                result["skills"] = serde_json::to_value(skills).unwrap_or(Value::Null);
                result["trend"] = trend;
                result["settings"] =
                    serde_json::to_value(self.read_config()).unwrap_or(Value::Null);
                result["errors"] = error_distribution(&events);
                result["evidence"] = Value::Array(recent);
                result["retention"] = retention_summary(&events, now);
                result["retentionEvidence"] = Value::Array(
                    events
                        .iter()
                        .rev()
                        .filter(|event| event.review_of_session_id.is_some())
                        .take(20)
                        .map(|event| retention_view(event, &events))
                        .collect(),
                );
            }
        }
        Ok(result)
    }
}

// Aggregate retained event history, not the role's truncated recent evidence list.
fn lesson_phase(session: &str) -> Option<(&str, &str)> {
    let mut segments = session.splitn(3, '-');
    let lesson = segments.next()?.strip_prefix("kl")?;
    let phase = segments.next()?;
    let suffix = segments.next()?;
    if lesson.len() != 2
        || !lesson.bytes().all(|b| b.is_ascii_digit())
        || lesson == "00"
        || !matches!(phase, "a" | "b" | "h")
        || suffix.is_empty()
    {
        return None;
    }
    Some((lesson, phase))
}

fn activity_stats(rows: &[&KeaiEvent], role: KeaiRole) -> Value {
    let rounds = rows.len();
    let skipped = rows.iter().filter(|e| e.skipped).count();
    let valid = rounds - skipped;
    let independent = rows
        .iter()
        .filter(|e| !e.skipped && e.correct && e.independent)
        .count();
    let assisted = rows
        .iter()
        .filter(|e| !e.skipped && e.correct && !e.independent)
        .count();
    let unsuccessful = valid - independent - assisted;
    let days = rows
        .iter()
        .map(|e| date_key(e.created_at))
        .collect::<HashSet<_>>();
    let sessions = rows.iter().map(|e| &e.session_id).collect::<HashSet<_>>();
    let today = date_key(now_ms());
    let mut value = json!({
        "rounds": rounds, "validRounds": valid, "skipped": skipped,
        "sessions": sessions.len(), "practiceDays": days.len(),
        "todayRounds": rows.iter().filter(|e| date_key(e.created_at) == today).count(),
        "lastPlayedAt": rows.iter().map(|e| e.created_at).max(),
    });
    if role != KeaiRole::Caregiver {
        value["independent"] = json!(independent);
        value["assisted"] = json!(assisted);
        value["unsuccessful"] = json!(unsuccessful);
        value["independentRate"] = if valid == 0 {
            Value::Null
        } else {
            json!(independent as f64 / valid as f64)
        };
        value["accuracy"] = if valid == 0 {
            Value::Null
        } else {
            json!((independent + assisted) as f64 / valid as f64)
        };
    }
    if role == KeaiRole::Teacher {
        let mut durations: Vec<i64> = rows
            .iter()
            .filter(|e| !e.skipped && e.duration_ms > 0)
            .map(|e| e.duration_ms)
            .collect();
        durations.sort_unstable();
        let median = if durations.is_empty() {
            None
        } else {
            Some((durations[(durations.len() - 1) / 2] + durations[durations.len() / 2]) / 2)
        };
        let mut errors = BTreeMap::new();
        let mut hints = BTreeMap::new();
        let mut expected = BTreeMap::new();
        let mut daily = BTreeMap::<String, [usize; 4]>::new();
        for e in rows.iter().filter(|e| !e.skipped) {
            if let Some(kind) = &e.error_type {
                *errors.entry(kind.as_str()).or_insert(0usize) += 1;
            }
            *hints.entry(e.hint_level).or_insert(0usize) += 1;
            let target = expected.entry(e.expected).or_insert([0usize; 3]);
            target[0] += 1;
            target[1] += usize::from(e.correct && e.independent);
            target[2] += usize::from(e.correct);
            let day = daily.entry(date_key(e.created_at)).or_default();
            day[0] += 1;
            day[1] += usize::from(e.correct && e.independent);
            day[2] += usize::from(e.correct && !e.independent);
            day[3] += usize::from(!e.correct);
        }
        value["medianDurationMs"] = json!(median);
        value["timedRounds"] = json!(durations.len());
        value["totalAttempts"] = json!(
            rows.iter()
                .filter(|e| !e.skipped)
                .map(|e| i64::from(e.attempts))
                .sum::<i64>()
        );
        value["retryRounds"] = json!(rows.iter().filter(|e| !e.skipped && e.attempts > 1).count());
        value["hintRounds"] = json!(
            rows.iter()
                .filter(|e| !e.skipped && e.hint_level > 0)
                .count()
        );
        value["errors"] = json!(
            errors
                .into_iter()
                .map(|(id, count)| json!({"id":id,"label":error_label(id),"count":count}))
                .collect::<Vec<_>>()
        );
        value["hints"] = json!(
            hints
                .into_iter()
                .map(|(level, count)| json!({"level":level,"count":count}))
                .collect::<Vec<_>>()
        );
        value["targets"] = json!(expected.into_iter().map(|(target,counts)| json!({"target":target,"rounds":counts[0],"independent":counts[1],"correct":counts[2]})).collect::<Vec<_>>());
        value["daily"] = json!(daily.into_iter().rev().take(14).map(|(date,counts)| json!({"date":date,"rounds":counts[0],"independent":counts[1],"assisted":counts[2],"unsuccessful":counts[3]})).collect::<Vec<_>>());
    }
    value
}

fn lesson_game_stats(events: &[KeaiEvent], role: KeaiRole) -> Value {
    let mut groups = BTreeMap::<(&str, &str, &str), Vec<&KeaiEvent>>::new();
    for e in events {
        if let Some((lesson, phase)) = lesson_phase(&e.session_id) {
            groups
                .entry((lesson, phase, &e.game_id))
                .or_default()
                .push(e);
        }
    }
    json!(
        groups
            .into_iter()
            .map(|((lesson, phase, game), rows)| {
                let mut stats = activity_stats(&rows, role);
                stats["lessonId"] = json!(lesson);
                stats["phase"] = json!(phase);
                stats["gameId"] = json!(game);
                stats
            })
            .collect::<Vec<_>>()
    )
}

fn activity_game_stats(events: &[KeaiEvent], role: KeaiRole) -> Value {
    let mut groups = BTreeMap::<&str, Vec<&KeaiEvent>>::new();
    for e in events {
        groups.entry(&e.game_id).or_default().push(e);
    }
    json!(
        groups
            .into_iter()
            .map(|(game, rows)| {
                let mut stats = activity_stats(&rows, role);
                stats["gameId"] = json!(game);
                stats
            })
            .collect::<Vec<_>>()
    )
}

fn local_date(timestamp_ms: i64) -> NaiveDate {
    DateTime::<Utc>::from_timestamp_millis(timestamp_ms)
        .unwrap_or_else(Utc::now)
        .with_timezone(&Shanghai)
        .date_naive()
}

fn due_review_tasks(events: &[KeaiEvent], now: i64) -> Vec<PlanTask> {
    let today = local_date(now);
    let mut sessions: HashMap<String, Vec<&KeaiEvent>> = HashMap::new();
    for event in events.iter().filter(|event| {
        event.review_of_session_id.is_none()
            && matches!(event.game_id.as_str(), "count" | "collect")
    }) {
        sessions
            .entry(event.session_id.clone())
            .or_default()
            .push(event);
    }

    let attempted: HashSet<(&str, i32)> = events
        .iter()
        .filter_map(|event| {
            event
                .review_of_session_id
                .as_deref()
                .zip(event.review_day_offset)
        })
        .collect();
    let mut candidates: Vec<(NaiveDate, i64, i32, PlanTask)> = Vec::new();
    for (session_id, rows) in sessions {
        if !rows.iter().any(|event| event.correct && !event.skipped)
            || !rows
                .iter()
                .any(|event| event.material_id.is_some() && event.arrangement.is_some())
        {
            continue;
        }
        let Some(source_time) = rows.iter().map(|event| event.created_at).max() else {
            continue;
        };
        let source_day = local_date(source_time);
        let game_id = rows[0].game_id.as_str();
        let range_max = rows
            .iter()
            .filter(|event| event.correct && !event.skipped)
            .map(|event| event.range_max.max(1) as u32)
            .max()
            .unwrap_or(3)
            .min(100);
        let used_materials: HashSet<&str> = rows
            .iter()
            .filter(|event| event.range_max as u32 == range_max && event.correct && !event.skipped)
            .filter_map(|event| event.material_id.as_deref())
            .collect();
        let used_arrangements: HashSet<&str> = rows
            .iter()
            .filter(|event| event.range_max as u32 == range_max && event.correct && !event.skipped)
            .filter_map(|event| event.arrangement.as_deref())
            .collect();
        let material_options: &[&str] = if game_id == "count" {
            &["apple", "duck", "flower", "star", "toy", "shell"]
        } else {
            &["strawberry", "apple", "orange", "banana", "pear", "grape"]
        };
        let arrangement_options: &[&str] = &["row", "cluster", "scattered", "circle", "vertical"];
        let Some(material_id) = material_options
            .iter()
            .find(|value| !used_materials.contains(**value))
            .map(|value| value.to_string())
        else {
            continue;
        };
        let Some(arrangement) = arrangement_options
            .iter()
            .find(|value| !used_arrangements.contains(**value))
            .map(|value| value.to_string())
        else {
            continue;
        };

        for offset in [2_i32, 3_i32] {
            let already_attempted = attempted.contains(&(session_id.as_str(), offset));
            if already_attempted {
                continue;
            }
            let due_day = source_day + ChronoDuration::days(offset as i64);
            let late_days = (today - due_day).num_days();
            // A missed day is not lost immediately; keep a small grace window,
            // but do not turn months of inactivity into an endless review queue.
            if !(0..=3).contains(&late_days) {
                continue;
            }
            let title = format!("小小回忆探险 · 第{}天", offset);
            let (goal, caregiver_tip) = if game_id == "count" {
                (
                    "换一种小物件和摆法，再点一点看看还记不记得。",
                    "不提前提醒上次答案；让孩子自己观察、点数，完成后再用实物验证。",
                )
            } else {
                (
                    "换一种小物件和摆法，再按数量完成小订单。",
                    "先让孩子独立看、独立取；不要提示上次的摆法，结束后再一起验证。",
                )
            };
            candidates.push((
                due_day,
                source_time,
                offset,
                PlanTask {
                    id: format!("review-{}-{}", session_id, offset),
                    game_id: game_id.into(),
                    title,
                    goal: goal.into(),
                    duration_minutes: 2,
                    range_max,
                    direction: None,
                    material_id: Some(material_id.clone()),
                    arrangement: Some(arrangement.clone()),
                    frame_mode: None,
                    review_of_session_id: Some(session_id.clone()),
                    review_day_offset: Some(offset),
                    caregiver_tip: caregiver_tip.into(),
                    order: 0,
                },
            ));
        }
    }
    candidates.sort_by_key(|(due_day, source_time, offset, _)| (*due_day, *source_time, *offset));
    candidates.into_iter().map(|(_, _, _, task)| task).collect()
}

#[cfg(test)]
fn skill_is_stable(item: &SkillStat) -> bool {
    item.independent + item.assisted >= 6
        && item.practice_days >= 3
        && item.independent_rate.is_some_and(|rate| rate >= 0.8)
}

fn next_path_range(
    events: &[KeaiEvent],
    quantity_range: u32,
    direction: &str,
    override_range: Option<u32>,
) -> u32 {
    match override_range {
        Some(value) if direction == "backward" => value.min(3),
        Some(value) => value.min(10),
        None if direction == "backward" => 3,
        None => {
            let has_forward_evidence = events.iter().any(|event| {
                event.skill_id == "number_sequence"
                    && event.direction.as_deref() == Some("forward")
                    && !event.skipped
                    && event.range_max > 0
            });
            let cap = quantity_range.saturating_add(1).min(10);
            if has_forward_evidence {
                next_training_range(events, "number_sequence", Some("forward")).min(cap)
            } else {
                4.min(cap)
            }
        }
    }
}

fn next_quantity_range(events: &[KeaiEvent]) -> u32 {
    next_quantity_training_range(events, "one_to_one")
        .min(next_quantity_training_range(events, "quantity_mapping"))
}

fn next_quantity_training_range(events: &[KeaiEvent], skill_id: &str) -> u32 {
    let matches_practice = |event: &&KeaiEvent| {
        event.skill_id == skill_id
            && event.review_of_session_id.is_none()
            && !event.skipped
            && event.range_max > 0
    };
    let current_range = events
        .iter()
        .rev()
        .find(matches_practice)
        .map(|event| event.range_max as u32)
        .unwrap_or(0);
    if current_range < 3 {
        return 3;
    }
    let current_rows: Vec<&KeaiEvent> = events
        .iter()
        .filter(|event| {
            event.skill_id == skill_id
                && event.review_of_session_id.is_none()
                && event.range_max as u32 == current_range
                && !event.skipped
        })
        .collect();
    let practice_days: HashSet<String> = current_rows
        .iter()
        .map(|event| date_key(event.created_at))
        .collect();
    let independent = current_rows
        .iter()
        .filter(|event| event.correct && event.independent)
        .count();
    let independent_rate = independent as f64 / current_rows.len().max(1) as f64;
    let materials: HashSet<&str> = current_rows
        .iter()
        .filter_map(|event| event.material_id.as_deref())
        .collect();
    let arrangements: HashSet<&str> = current_rows
        .iter()
        .filter_map(|event| event.arrangement.as_deref())
        .collect();
    let enough_practice = current_rows.len() >= 6 && practice_days.len() >= 3;
    let transfer_evidence = materials.len() >= 2 && arrangements.len() >= 2;
    let retention_evidence = has_delayed_transfer_retention(events, skill_id, current_range);
    let stable =
        enough_practice && independent_rate >= 0.8 && transfer_evidence && retention_evidence;

    match current_range {
        3 => {
            if stable {
                4
            } else {
                3
            }
        }
        4 => {
            if stable {
                5
            } else if enough_practice && independent_rate < 0.8 {
                3
            } else {
                4
            }
        }
        5 => {
            if stable {
                10
            } else if enough_practice && independent_rate < 0.8 {
                4
            } else {
                5
            }
        }
        10.. => current_range.min(10),
        _ => 3,
    }
}

fn review_session_groups<'a>(events: &'a [KeaiEvent]) -> HashMap<String, Vec<&'a KeaiEvent>> {
    let mut groups: HashMap<String, Vec<&KeaiEvent>> = HashMap::new();
    for event in events
        .iter()
        .filter(|event| event.review_of_session_id.is_some())
    {
        groups
            .entry(event.session_id.clone())
            .or_default()
            .push(event);
    }
    groups
}

fn has_delayed_transfer_retention(events: &[KeaiEvent], skill_id: &str, range: u32) -> bool {
    review_session_groups(events).values().any(|rows| {
        let Some(review) = rows.first() else {
            return false;
        };
        if review.skill_id != skill_id
            || review.range_max as u32 != range
            || !matches!(review.review_day_offset, Some(2 | 3))
            || rows.iter().filter(|event| !event.skipped).count() < 2
            || rows
                .iter()
                .filter(|event| !event.skipped && event.correct && event.independent)
                .count()
                < 2
            || !rows.iter().any(|event| {
                actual_review_delay_days(events, event).is_some_and(|days| (2..=3).contains(&days))
            })
        {
            return false;
        }
        let Some(source_session_id) = review.review_of_session_id.as_deref() else {
            return false;
        };
        let source_rows: Vec<&KeaiEvent> = events
            .iter()
            .filter(|source| {
                source.session_id == source_session_id
                    && source.skill_id == skill_id
                    && source.review_of_session_id.is_none()
                    && source.range_max as u32 == range
            })
            .collect();
        let review_materials: HashSet<&str> = rows
            .iter()
            .filter_map(|event| event.material_id.as_deref())
            .collect();
        let review_arrangements: HashSet<&str> = rows
            .iter()
            .filter_map(|event| event.arrangement.as_deref())
            .collect();
        let changed_material = review_materials.iter().any(|material| {
            source_rows
                .iter()
                .all(|source| source.material_id.as_deref() != Some(*material))
        });
        let changed_arrangement = review_arrangements.iter().any(|arrangement| {
            source_rows
                .iter()
                .all(|source| source.arrangement.as_deref() != Some(*arrangement))
        });
        !source_rows.is_empty() && changed_material && changed_arrangement
    })
}

fn next_training_range(events: &[KeaiEvent], skill_id: &str, direction: Option<&str>) -> u32 {
    let matches_skill = |event: &&KeaiEvent| {
        event.skill_id == skill_id
            && direction.is_none_or(|expected| event.direction.as_deref() == Some(expected))
            && !event.skipped
            && event.range_max > 0
    };
    let current_range = events
        .iter()
        .rev()
        .find(matches_skill)
        .map(|event| event.range_max as u32)
        .unwrap_or(0);
    if current_range < 3 {
        return 3;
    }
    let current_rows: Vec<&KeaiEvent> = events
        .iter()
        .filter(|event| {
            event.skill_id == skill_id
                && event.range_max as u32 == current_range
                && !event.skipped
                && direction.is_none_or(|expected| event.direction.as_deref() == Some(expected))
        })
        .collect();
    let practice_days: HashSet<String> = current_rows
        .iter()
        .map(|event| date_key(event.created_at))
        .collect();
    let independent = current_rows
        .iter()
        .filter(|event| event.correct && event.independent)
        .count();
    let enough_evidence = current_rows.len() >= 6 && practice_days.len() >= 3;
    let independent_rate = independent as f64 / current_rows.len().max(1) as f64;
    let stable = enough_evidence && independent_rate >= 0.8;

    match current_range {
        3 => {
            if stable {
                4
            } else {
                3
            }
        }
        4 => {
            if stable {
                5
            } else if enough_evidence {
                3
            } else {
                4
            }
        }
        5 => {
            if stable {
                10
            } else if enough_evidence {
                4
            } else {
                5
            }
        }
        10.. => {
            if stable {
                current_range.min(10)
            } else if enough_evidence {
                5
            } else {
                current_range.min(10)
            }
        }
        _ => 3,
    }
}

fn valid_config(config: &TeachingConfig) -> bool {
    matches!(config.range_limit.as_str(), "auto" | "3" | "4" | "5" | "10")
        && matches!(config.path_direction.as_str(), "backward" | "forward")
}

fn valid_game(game_id: &str) -> bool {
    game_skill(game_id).is_some()
}

fn valid_material_id(value: &str) -> bool {
    matches!(
        value,
        "apple"
            | "duck"
            | "flower"
            | "star"
            | "strawberry"
            | "orange"
            | "banana"
            | "pear"
            | "grape"
            | "toy"
            | "block"
            | "shell"
    )
}

fn valid_arrangement_for_game(game_id: &str, value: &str) -> bool {
    match game_id {
        "count" | "collect" => matches!(
            value,
            "row" | "cluster" | "scattered" | "circle" | "vertical"
        ),
        "frames" => matches!(value, "five-frame-standard" | "five-frame-hidden"),
        _ => false,
    }
}

fn game_skill(game_id: &str) -> Option<(&'static str, &'static str, &'static str)> {
    match game_id {
        "count" => Some(("one_to_one", "点点数数", "一一对应与点数")),
        "collect" => Some(("quantity_mapping", "小小商店", "数字与数量对应")),
        "path" => Some(("number_sequence", "数字小路", "任意起点接数")),
        "detect" => Some(("number_order", "数字侦探", "数字顺序与缺失数")),
        "frames" => Some(("cardinality", "数字积木", "数量结构与总数")),
        "compare" => Some(("quantity_comparison", "数量比大小", "数量比较")),
        "bonds" => Some(("number_bonds", "数字好朋友", "部分与整体")),
        "pattern" => Some(("pattern_recognition", "规律列车", "模式识别与规律")),
        "shape" => Some(("geometry_properties", "形状小侦探", "平面图形与属性")),
        "measure" => Some(("measurement_units", "长度小工匠", "非标准单位测量")),
        "classify" => Some(("classification_sets", "分类小侦探", "属性分类与集合")),
        "balance" => Some(("equivalence_balance", "天平平衡", "等量关系与未知数")),
        "area" => Some(("area_arrays", "铺砖小工匠", "面积与阵列结构")),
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
        "compare" => "quantity_comparison_confusion",
        "bonds" => "part_whole_confusion",
        "pattern" => "pattern_sequence_confusion",
        "shape" => "shape_attribute_confusion",
        "measure" => "unit_measurement_confusion",
        "classify" => "classification_confusion",
        "balance" => "equivalence_confusion",
        "area" => "area_array_confusion",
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

fn actual_review_delay_days(events: &[KeaiEvent], review: &KeaiEvent) -> Option<i64> {
    let source_session_id = review.review_of_session_id.as_deref()?;
    let source_time = events
        .iter()
        .filter(|event| {
            event.session_id == source_session_id && event.review_of_session_id.is_none()
        })
        .map(|event| event.created_at)
        .max()?;
    Some((local_date(review.created_at) - local_date(source_time)).num_days())
}

fn retention_view(event: &KeaiEvent, events: &[KeaiEvent]) -> Value {
    let mut view = recent_view(event, KeaiRole::Teacher);
    view["actualDelayDays"] = actual_review_delay_days(events, event)
        .map(|days| json!(days))
        .unwrap_or(Value::Null);
    view
}

fn retention_summary(events: &[KeaiEvent], now: i64) -> Value {
    let groups = review_session_groups(events);
    let completed: Vec<&Vec<&KeaiEvent>> = groups
        .values()
        .filter(|rows| rows.iter().any(|event| !event.skipped))
        .collect();
    let on_schedule: Vec<&Vec<&KeaiEvent>> = completed
        .iter()
        .copied()
        .filter(|rows| {
            rows.iter().any(|event| {
                actual_review_delay_days(events, event).is_some_and(|days| (2..=3).contains(&days))
            })
        })
        .collect();
    let retained = on_schedule
        .iter()
        .filter(|rows| {
            rows.iter()
                .filter(|event| !event.skipped && event.correct && event.independent)
                .count()
                >= 2
        })
        .count();
    let assisted = on_schedule
        .iter()
        .filter(|rows| {
            let independent = rows
                .iter()
                .filter(|event| !event.skipped && event.correct && event.independent)
                .count();
            independent < 2
                && rows
                    .iter()
                    .any(|event| !event.skipped && event.correct && !event.independent)
        })
        .count();
    let late = completed.len().saturating_sub(on_schedule.len());
    let skipped = groups
        .values()
        .filter(|rows| rows.iter().all(|event| event.skipped))
        .count();
    let pending = due_review_tasks(events, now).len();
    json!({
        "pending": pending,
        "attempts": groups.len(),
        "completed": completed.len(),
        "onSchedule": on_schedule.len(),
        "retained": retained,
        "assisted": assisted,
        "late": late,
        "skipped": skipped,
        "independentRate": if on_schedule.is_empty() { Value::Null } else { json!(retained as f64 / on_schedule.len() as f64) },
    })
}

fn build_skill_stats(events: &[KeaiEvent]) -> Vec<SkillStat> {
    let mut result = Vec::new();
    for game_id in [
        "count", "collect", "path", "detect", "frames", "rhythm", "compare", "bonds", "pattern",
        "shape", "measure", "classify", "balance", "area",
    ] {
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
            max_range: rows
                .iter()
                .map(|event| event.range_max.max(0) as u32)
                .max()
                .unwrap_or(0),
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
            "id": event.id, "sessionId": event.session_id,
            "gameId": event.game_id, "gameTitle": game_title,
            "skillLabel": skill_label, "expected": event.expected, "answer": event.answer,
            "correct": event.correct, "independent": event.independent,
            "assisted": event.assisted, "skipped": event.skipped,
            "attempts": event.attempts, "hintLevel": event.hint_level,
            "responseTimesMs": event.response_times_ms,
            "rangeMax": event.range_max, "direction": event.direction,
            "sequenceLength": event.sequence_length,
            "materialId": event.material_id, "arrangement": event.arrangement,
            "frameMode": event.frame_mode, "totalCount": event.total_count,
            "visibleCount": event.visible_count,
            "reviewOfSessionId": event.review_of_session_id,
            "reviewDayOffset": event.review_day_offset,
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

fn request_scoped_store(store: &KeaiStore, headers: &HeaderMap) -> Result<KeaiStore, Response> {
    if !request_client_ok(headers) {
        return Err(error_response(StatusCode::FORBIDDEN, "无效操作来源"));
    }
    let scope = headers
        .get("x-keai-scope")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("");
    store
        .for_scope(scope)
        .map_err(|_| error_response(StatusCode::FORBIDDEN, "学习档案授权无效"))
}

async fn get_plan(State(root): State<KeaiStore>, headers: HeaderMap) -> Response {
    let store = match request_scoped_store(&root, &headers) {
        Ok(store) => store,
        Err(response) => return response,
    };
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
    let store = match request_scoped_store(&store, &headers) {
        Ok(store) => store,
        Err(response) => return response,
    };
    if !store.rate_allowed(
        &format!(
            "events:{}:{}",
            store.scope.as_deref().unwrap_or("default"),
            client_key(&headers)
        ),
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

#[derive(Deserialize)]
struct DashboardQuery {
    role: Option<KeaiRole>,
}

async fn get_dashboard(
    State(root): State<KeaiStore>,
    headers: HeaderMap,
    Query(query): Query<DashboardQuery>,
) -> Response {
    let store = match request_scoped_store(&root, &headers) {
        Ok(store) => store,
        Err(response) => return response,
    };
    let role = query.role.unwrap_or(KeaiRole::Caregiver);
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
    let store = match request_scoped_store(&store, &headers) {
        Ok(store) => store,
        Err(response) => return response,
    };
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

    fn fixture_event(
        skill_id: &str,
        range_max: i32,
        direction: Option<&str>,
        correct: bool,
        day_offset: i64,
    ) -> KeaiEvent {
        let now = now_ms();
        KeaiEvent {
            id: random_hex_16(),
            session_id: format!("session-fixture-{day_offset}"),
            game_id: (if skill_id == "one_to_one" {
                "count"
            } else if skill_id == "quantity_mapping" {
                "collect"
            } else {
                "path"
            })
            .into(),
            skill_id: skill_id.into(),
            expected: 2,
            answer: Some(if correct { 2 } else { 1 }),
            correct,
            independent: correct,
            assisted: false,
            skipped: false,
            attempts: 1,
            hint_level: 0,
            duration_ms: 1200,
            interaction_count: 2,
            wrong_answers: if correct { vec![] } else { vec![1] },
            response_times_ms: vec![],
            range_max,
            direction: direction.map(str::to_string),
            sequence_length: if skill_id == "number_sequence" && direction == Some("forward") {
                2
            } else {
                1
            },
            material_id: if matches!(skill_id, "one_to_one" | "quantity_mapping") {
                Some(["apple", "duck", "flower"][day_offset as usize % 3].into())
            } else {
                None
            },
            arrangement: if matches!(skill_id, "one_to_one" | "quantity_mapping") {
                Some(["row", "cluster", "scattered"][day_offset as usize % 3].into())
            } else {
                None
            },
            frame_mode: None,
            total_count: None,
            visible_count: None,
            review_of_session_id: None,
            review_day_offset: None,
            error_type: None,
            created_at: now - day_offset * 24 * 60 * 60 * 1000,
        }
    }

    fn fixture_review_event(
        skill_id: &str,
        range_max: i32,
        source_session_id: &str,
        offset: i32,
    ) -> KeaiEvent {
        let mut event = fixture_event(skill_id, range_max, None, true, 0);
        event.id = random_hex_16();
        event.session_id = format!("review-session-{skill_id}-{offset}");
        event.material_id = Some("shell".into());
        event.arrangement = Some("circle".into());
        event.review_of_session_id = Some(source_session_id.into());
        event.review_day_offset = Some(offset);
        event.created_at = now_ms();
        event
    }

    fn add_two_review_rounds(
        events: &mut Vec<KeaiEvent>,
        skill_id: &str,
        range_max: i32,
        source_session_id: &str,
        offset: i32,
    ) {
        for _ in 0..2 {
            events.push(fixture_review_event(
                skill_id,
                range_max,
                source_session_id,
                offset,
            ));
        }
    }

    #[test]
    fn api_store_access_requires_internal_proxy_marker_and_valid_scope_hash() {
        let store = temp_store();
        let mut headers = HeaderMap::new();
        assert!(request_scoped_store(&store, &headers).is_err());

        headers.insert(CLIENT_HEADER, HeaderValue::from_static(CLIENT_HEADER_VALUE));
        assert!(request_scoped_store(&store, &headers).is_err());

        let scope = "a".repeat(64);
        headers.insert("x-keai-scope", HeaderValue::from_str(&scope).unwrap());
        assert!(request_scoped_store(&store, &headers).is_ok());
    }

    #[test]
    fn scoped_stores_isolate_each_childs_events_and_settings() {
        let root = temp_store();
        let first = root.for_scope(&"a".repeat(64)).unwrap();
        let second = root.for_scope(&"b".repeat(64)).unwrap();
        assert!(root.for_scope("not-a-hash").is_err());
        first
            .save_config(TeachingConfig {
                range_limit: "4".into(),
                path_direction: "forward".into(),
            })
            .unwrap();
        assert_eq!(first.read_config().range_limit, "4");
        assert_eq!(second.read_config().range_limit, "auto");
        assert_ne!(first.path("events.jsonl"), second.path("events.jsonl"));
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
            "skipped": false,
            "rangeMax": 4
        }))
        .unwrap();
        let result = store.append_event(input).unwrap();
        assert_eq!(result["correct"], true);
        assert_eq!(result["independent"], false);
        let events = store.read_events().unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].skill_id, "one_to_one");
        assert_eq!(events[0].range_max, 4);
        assert_eq!(events[0].direction, None);
        assert_eq!(events[0].sequence_length, 1);
        assert_eq!(events[0].error_type.as_deref(), Some("undercount"));
        assert!(events[0].assisted);
        // Older clients remain readable and simply have no response timeline.
        assert!(events[0].response_times_ms.is_empty());
    }

    #[test]
    fn response_timeline_is_bounded_monotonic_and_teacher_visible() {
        let store = temp_store();
        let input: EventInput = serde_json::from_value(json!({
            "sessionId": "session-response-001",
            "gameId": "count",
            "expected": 3,
            "answer": 3,
            "attempts": 2,
            "hintLevel": 1,
            "durationMs": 5300,
            "interactionCount": 3,
            "wrongAnswers": [2],
            "skipped": false,
            "rangeMax": 4,
            "responseTimesMs": [1800, 5300]
        }))
        .unwrap();
        store.append_event(input).unwrap();
        let events = store.read_events().unwrap();
        assert_eq!(events[0].response_times_ms, vec![1800, 5300]);
        let teacher = recent_view(&events[0], KeaiRole::Teacher);
        assert_eq!(teacher["responseTimesMs"], json!([1800, 5300]));

        let invalid: EventInput = serde_json::from_value(json!({
            "sessionId": "session-response-invalid",
            "gameId": "count",
            "expected": 3,
            "answer": 3,
            "attempts": 2,
            "hintLevel": 1,
            "durationMs": 5300,
            "interactionCount": 3,
            "wrongAnswers": [2],
            "skipped": false,
            "rangeMax": 4,
            "responseTimesMs": [5300, 1800]
        }))
        .unwrap();
        assert_eq!(
            store.append_event(invalid).unwrap_err(),
            "INVALID_RESPONSE_TIMELINE"
        );

        let caregiver = recent_view(&events[0], KeaiRole::Caregiver);
        let parent = recent_view(&events[0], KeaiRole::Parent);
        assert!(caregiver.get("responseTimesMs").is_none());
        assert!(parent.get("responseTimesMs").is_none());

        let oversized: EventInput = serde_json::from_value(json!({
            "sessionId": "session-response-oversized",
            "gameId": "count",
            "expected": 3,
            "answer": 3,
            "attempts": 12,
            "hintLevel": 3,
            "durationMs": 5300,
            "interactionCount": 12,
            "wrongAnswers": [2, 2, 2, 2, 2, 2, 2, 2],
            "skipped": false,
            "rangeMax": 4,
            "responseTimesMs": [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300]
        }))
        .unwrap();
        assert_eq!(
            store.append_event(oversized).unwrap_err(),
            "INVALID_RESPONSE_TIMELINE"
        );
    }

    #[test]
    fn delayed_review_is_due_on_day_two_with_new_material_and_arrangement() {
        let events = vec![
            fixture_event("one_to_one", 3, None, true, 2),
            fixture_event("one_to_one", 3, None, true, 2),
        ];
        let tasks = due_review_tasks(&events, now_ms());
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].review_day_offset, Some(2));
        assert_eq!(
            tasks[0].review_of_session_id.as_deref(),
            Some("session-fixture-2")
        );
        assert!(
            tasks[0]
                .material_id
                .as_deref()
                .is_some_and(|value| value != "flower")
        );
        assert!(
            tasks[0]
                .arrangement
                .as_deref()
                .is_some_and(|value| value != "scattered")
        );
        assert_eq!(tasks[0].duration_minutes, 2);
    }

    #[test]
    fn delayed_review_day_three_remains_after_day_two_was_attempted() {
        let mut events = vec![
            fixture_event("one_to_one", 3, None, true, 2),
            fixture_event("one_to_one", 3, None, true, 2),
        ];
        events.push(fixture_review_event(
            "one_to_one",
            3,
            "session-fixture-2",
            2,
        ));
        let tasks = due_review_tasks(&events, now_ms() + 24 * 60 * 60 * 1000);
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].review_day_offset, Some(3));
    }

    #[test]
    fn continuous_practice_retry_is_idempotent() {
        let store = temp_store();
        let data = json!({"sessionId":"session-continuous-01","gameId":"count",
            "expected":100,"answer":100,"rangeMax":100,"clientEventId":"0123456789abcdef0123456789abcdef"});
        let first: EventInput = serde_json::from_value(data.clone()).unwrap();
        let first_receipt = store.append_event(first).unwrap();
        let mut retry = data;
        retry["clientRetry"] = json!(true);
        let receipt = store
            .append_event(serde_json::from_value(retry).unwrap())
            .unwrap();
        assert_eq!(receipt, first_receipt);
        assert_eq!(store.read_events().unwrap().len(), 1);
    }

    #[test]
    #[ignore = "capacity benchmark: executes 50,050 real isolated JSONL writes"]
    fn capacity_benchmark_50050_learning_rounds() {
        let root = temp_store();
        let scope_id = "a".repeat(64);
        let store = root.for_scope(&scope_id).unwrap();
        let start = std::time::Instant::now();
        for i in 0..50_050 {
            let number = (i % 100) + 1;
            let game = if i % 2 == 0 { "count" } else { "collect" };
            let input: EventInput = serde_json::from_value(json!({
                "sessionId":format!("kl01-a-capacity-{}",i/10),
                "gameId":game,"expected":number,"answer":number,"rangeMax":100,
                "materialId":"apple","arrangement":"row","attempts":1,"interactionCount":10
            }))
            .unwrap();
            assert!(
                store.append_event(input).unwrap()["correct"]
                    .as_bool()
                    .unwrap()
            );
        }
        let write_time = start.elapsed();
        let path = store.path("events.jsonl");
        let bytes = fs::metadata(&path).unwrap().len();
        let disk_rounds = BufReader::new(File::open(&path).unwrap()).lines().count();
        let start = std::time::Instant::now();
        let report = store.dashboard(KeaiRole::Teacher).unwrap();
        let report_time = start.elapsed();
        assert_eq!(disk_rounds, 50_050);
        assert_eq!(report["summary"]["totalRounds"], json!(50_000));
        assert_eq!(report["summary"]["independentRounds"], json!(50_000));
        assert!(
            root.for_scope(&"b".repeat(64))
                .unwrap()
                .read_events()
                .unwrap()
                .is_empty()
        );
        eprintln!(
            "CAPACITY_OK disk={} analyzed={} bytes={} write_ms={} report_ms={}",
            disk_rounds,
            report["summary"]["totalRounds"],
            bytes,
            write_time.as_millis(),
            report_time.as_millis()
        );
        fs::remove_dir_all(&root.inner.dir).unwrap();
    }

    #[test]
    fn extended_keai_ranges_accept_valid_hundred_and_reject_overflow() {
        let store = temp_store();
        let event: EventInput = serde_json::from_value(json!({
            "sessionId":"session-hundred-001","gameId":"collect","expected":100,
            "answer":100,"rangeMax":100,"materialId":"grape","arrangement":"row",
            "attempts":1,"interactionCount":10
        }))
        .unwrap();
        store.append_event(event).unwrap();
        let invalid: EventInput = serde_json::from_value(json!({
            "sessionId":"session-hundred-002","gameId":"count","expected":101,
            "answer":101,"rangeMax":101
        }))
        .unwrap();
        assert_eq!(store.append_event(invalid).unwrap_err(), "INVALID_EXPECTED");
        let frames: EventInput = serde_json::from_value(json!({
            "sessionId":"session-hundred-003","gameId":"frames","expected":37,
            "answer":37,"rangeMax":100,"materialId":"block","arrangement":"five-frame-hidden",
            "frameMode":"hidden","totalCount":100,"visibleCount":63
        }))
        .unwrap();
        store.append_event(frames).unwrap();
        assert_eq!(store.read_events().unwrap().len(), 2);
    }

    #[test]
    fn hidden_five_frame_event_records_part_whole_evidence() {
        let store = temp_store();
        let input: EventInput = serde_json::from_value(json!({
            "sessionId": "session-frame-001",
            "gameId": "frames",
            "expected": 1,
            "answer": 1,
            "attempts": 1,
            "hintLevel": 0,
            "durationMs": 2500,
            "interactionCount": 1,
            "wrongAnswers": [],
            "skipped": false,
            "rangeMax": 3,
            "materialId": "block",
            "arrangement": "five-frame-hidden",
            "frameMode": "hidden",
            "totalCount": 3,
            "visibleCount": 2
        }))
        .unwrap();
        store.append_event(input).unwrap();
        let events = store.read_events().unwrap();
        assert_eq!(events[0].frame_mode.as_deref(), Some("hidden"));
        assert_eq!(events[0].total_count, Some(3));
        assert_eq!(events[0].visible_count, Some(2));
        assert_eq!(events[0].expected, 1);
    }

    #[test]
    fn hidden_five_frame_event_rejects_inconsistent_part_whole_counts() {
        let store = temp_store();
        let input: EventInput = serde_json::from_value(json!({
            "sessionId": "session-frame-002",
            "gameId": "frames",
            "expected": 2,
            "answer": 2,
            "rangeMax": 3,
            "materialId": "block",
            "arrangement": "five-frame-hidden",
            "frameMode": "hidden",
            "totalCount": 3,
            "visibleCount": 2
        }))
        .unwrap();
        assert_eq!(
            store.append_event(input).unwrap_err(),
            "INVALID_FRAME_COUNTS"
        );
    }

    #[test]
    fn daily_plan_replaces_exploration_with_due_review_without_adding_a_fourth_task() {
        let store = temp_store();
        store.ensure_dir().unwrap();
        let events = vec![
            fixture_event("one_to_one", 3, None, true, 2),
            fixture_event("one_to_one", 3, None, true, 2),
        ];
        let contents = events
            .iter()
            .map(|event| serde_json::to_string(event).unwrap())
            .collect::<Vec<_>>()
            .join("\n");
        std::fs::write(store.path("events.jsonl"), format!("{contents}\n")).unwrap();
        let plan = store.plan().unwrap();
        assert_eq!(plan.tasks.len(), 3);
        assert!(!plan.tasks.iter().any(|task| task.game_id == "path"));
        let review = plan
            .tasks
            .iter()
            .find(|task| task.review_day_offset == Some(2))
            .unwrap();
        assert_eq!(review.game_id, "count");
        assert!(review.material_id.is_some());
        assert!(review.arrangement.is_some());
    }

    #[test]
    fn review_event_requires_a_real_source_and_new_material_and_arrangement() {
        let store = temp_store();
        let source: EventInput = serde_json::from_value(json!({
            "sessionId": "session-source-003", "gameId": "count", "expected": 2,
            "answer": 2, "rangeMax": 3, "materialId": "apple", "arrangement": "row"
        }))
        .unwrap();
        store.append_event(source).unwrap();
        let invalid: EventInput = serde_json::from_value(json!({
            "sessionId": "session-review-003", "gameId": "count", "expected": 2,
            "answer": 2, "rangeMax": 3, "materialId": "apple", "arrangement": "cluster",
            "reviewOfSessionId": "session-source-003", "reviewDayOffset": 2
        }))
        .unwrap();
        assert_eq!(
            store.append_event(invalid).unwrap_err(),
            "REVIEW_REQUIRES_NEW_MATERIAL_AND_ARRANGEMENT"
        );
        let valid: EventInput = serde_json::from_value(json!({
            "sessionId": "session-review-004", "gameId": "count", "expected": 2,
            "answer": 2, "rangeMax": 3, "materialId": "duck", "arrangement": "cluster",
            "reviewOfSessionId": "session-source-003", "reviewDayOffset": 2
        }))
        .unwrap();
        assert!(store.append_event(valid).is_ok());
    }

    #[test]
    fn late_review_does_not_count_as_two_or_three_day_retention() {
        let mut events = Vec::new();
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event("one_to_one", 3, None, true, day));
            }
        }
        events.push(fixture_event("one_to_one", 3, None, true, 4));
        events.push(fixture_event("one_to_one", 3, None, true, 4));
        events.push(fixture_review_event(
            "one_to_one",
            3,
            "session-fixture-4",
            2,
        ));
        assert_eq!(next_quantity_training_range(&events, "one_to_one"), 3);
    }

    #[test]
    fn adaptive_promotion_ignores_skipped_rounds() {
        let mostly_skipped = SkillStat {
            game_id: "count".into(),
            game_title: "点点数数".into(),
            skill_id: "one_to_one".into(),
            skill_label: "一一对应与点数".into(),
            rounds: 7,
            max_range: 4,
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
            practice_days: 3,
            ..mostly_skipped
        };
        assert!(skill_is_stable(&mastered));
    }

    #[test]
    fn personalized_plan_starts_at_one_to_three_and_forward_counting() {
        let store = temp_store();
        let plan = store.plan().unwrap();
        assert_eq!(plan.stage, "数感重建 · 1～3");
        let count = plan
            .tasks
            .iter()
            .find(|task| task.game_id == "count")
            .unwrap();
        let collect = plan
            .tasks
            .iter()
            .find(|task| task.game_id == "collect")
            .unwrap();
        assert_eq!(count.range_max, 3);
        assert_eq!(collect.range_max, 3);
        let path = plan
            .tasks
            .iter()
            .find(|task| task.game_id == "path")
            .unwrap();
        assert_eq!(path.range_max, 4);
        assert_eq!(path.direction.as_deref(), Some("forward"));
        assert!(path.goal.contains("向前走一步"));
        assert!(path.caregiver_tip.contains("后面两个数字"));
        assert!(plan.note.contains("倒数暂不作为默认日常任务"));
    }

    #[test]
    fn quantity_range_starts_at_three_and_waits_for_delayed_transfer_retention() {
        assert_eq!(next_quantity_training_range(&[], "one_to_one"), 3);
        let mut events = Vec::new();
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event("one_to_one", 3, None, true, day));
            }
        }
        // Six independent rounds across three days are not enough by themselves.
        assert_eq!(next_quantity_training_range(&events, "one_to_one"), 3);
        add_two_review_rounds(&mut events, "one_to_one", 3, "session-fixture-2", 2);
        assert_eq!(next_quantity_training_range(&events, "one_to_one"), 4);
    }

    #[test]
    fn adaptive_range_requires_six_independent_rounds_across_three_days() {
        let mut events = Vec::new();
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event(
                    "number_sequence",
                    4,
                    Some("forward"),
                    true,
                    day,
                ));
            }
        }
        assert_eq!(
            next_training_range(&events, "number_sequence", Some("forward")),
            5
        );

        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event(
                    "number_sequence",
                    5,
                    Some("forward"),
                    true,
                    day,
                ));
            }
        }
        assert_eq!(
            next_training_range(&events, "number_sequence", Some("forward")),
            10
        );

        for day in 0..3 {
            events.push(fixture_event(
                "number_sequence",
                10,
                Some("forward"),
                true,
                day,
            ));
            events.push(fixture_event(
                "number_sequence",
                10,
                Some("forward"),
                false,
                day,
            ));
        }
        assert_eq!(
            next_training_range(&events, "number_sequence", Some("forward")),
            5
        );
    }

    #[test]
    fn quantity_band_waits_for_both_counting_and_quantity_mapping() {
        let mut events = Vec::new();
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event("one_to_one", 4, None, true, day));
            }
        }
        assert_eq!(next_quantity_range(&events), 3);
        add_two_review_rounds(&mut events, "one_to_one", 4, "session-fixture-2", 2);
        assert_eq!(next_quantity_range(&events), 3);
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event("quantity_mapping", 4, None, true, day));
            }
        }
        assert_eq!(next_quantity_range(&events), 4);
        add_two_review_rounds(&mut events, "quantity_mapping", 4, "session-fixture-2", 2);
        assert_eq!(next_quantity_range(&events), 5);
    }

    #[test]
    fn forward_sequence_range_cannot_outrun_the_current_quantity_band() {
        let mut events = Vec::new();
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event(
                    "number_sequence",
                    4,
                    Some("forward"),
                    true,
                    day,
                ));
                events.push(fixture_event(
                    "number_sequence",
                    5,
                    Some("forward"),
                    true,
                    day,
                ));
            }
        }
        let sequence_range = next_training_range(&events, "number_sequence", Some("forward"));
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event("one_to_one", 3, None, true, day));
                events.push(fixture_event("quantity_mapping", 3, None, true, day));
            }
        }
        add_two_review_rounds(&mut events, "one_to_one", 3, "session-fixture-2", 2);
        add_two_review_rounds(&mut events, "quantity_mapping", 3, "session-fixture-2", 2);
        let quantity_range = next_quantity_range(&events);
        assert_eq!(sequence_range, 10);
        assert_eq!(quantity_range, 4);
        assert_eq!(sequence_range.min(quantity_range), 4);
    }

    #[test]
    fn forward_path_starts_as_a_four_number_baseline_and_advances_only_with_quantity_evidence() {
        assert_eq!(next_path_range(&[], 3, "forward", None), 4);
        assert_eq!(next_path_range(&[], 3, "backward", None), 3);

        let mut events = Vec::new();
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event(
                    "number_sequence",
                    4,
                    Some("forward"),
                    true,
                    day,
                ));
            }
        }
        // A strong sequence result cannot outrun the quantity work by more than one.
        assert_eq!(next_path_range(&events, 3, "forward", None), 4);
        assert_eq!(next_path_range(&events, 4, "forward", None), 5);

        let mut weak = Vec::new();
        for day in 0..3 {
            for _ in 0..2 {
                weak.push(fixture_event(
                    "number_sequence",
                    4,
                    Some("forward"),
                    false,
                    day,
                ));
            }
        }
        assert_eq!(next_path_range(&weak, 4, "forward", None), 3);
    }

    #[test]
    fn manual_backward_observation_is_capped_at_three() {
        let store = temp_store();
        store
            .save_config(TeachingConfig {
                range_limit: "10".into(),
                path_direction: "backward".into(),
            })
            .unwrap();
        let plan = store.plan().unwrap();
        let path = plan
            .tasks
            .iter()
            .find(|task| task.game_id == "path")
            .unwrap();
        assert_eq!(path.range_max, 3);
        assert_eq!(path.direction.as_deref(), Some("backward"));
        assert!(path.goal.contains("3以内"));
    }

    #[test]
    fn backward_sequence_is_not_used_for_forward_promotion() {
        let mut events = Vec::new();
        for day in 0..3 {
            for _ in 0..2 {
                events.push(fixture_event(
                    "number_sequence",
                    5,
                    Some("backward"),
                    true,
                    day,
                ));
            }
        }
        assert_eq!(
            next_training_range(&events, "number_sequence", Some("forward")),
            3
        );
    }

    #[test]
    fn teacher_settings_are_validated_and_persisted() {
        let store = temp_store();
        assert_eq!(store.read_config().path_direction, "forward");
        let config = TeachingConfig {
            range_limit: "5".into(),
            path_direction: "forward".into(),
        };
        store.save_config(config).unwrap();
        assert_eq!(store.read_config().range_limit, "5");
        assert_eq!(store.read_config().path_direction, "forward");
    }

    #[test]
    fn lesson_analytics_keeps_full_history_and_role_boundaries() {
        let mut events = Vec::new();
        for index in 0..40 {
            let mut e = fixture_event("one_to_one", 3, None, true, index % 3);
            e.session_id = format!("kl01-a-session-{}", index / 4);
            if index == 0 {
                e.skipped = true;
                e.correct = false;
                e.independent = false;
            }
            if index == 1 {
                e.independent = false;
                e.assisted = true;
                e.attempts = 2;
                e.hint_level = 1;
            }
            if index == 2 {
                e.correct = false;
                e.independent = false;
                e.error_type = Some("undercount".into());
            }
            events.push(e);
        }
        let mut home = fixture_event("one_to_one", 3, None, true, 0);
        home.session_id = "kl01-h-session-home".into();
        events.push(home);
        events.push(fixture_event("one_to_one", 3, None, true, 0));
        assert_eq!(lesson_phase("kl01-a-"), None);
        assert_eq!(lesson_phase("klxx-a-session"), None);
        let teacher = lesson_game_stats(&events, KeaiRole::Teacher);
        assert_eq!(teacher[0]["rounds"], 40);
        assert_eq!(teacher[0]["validRounds"], 39);
        assert_eq!(teacher[0]["skipped"], 1);
        assert_eq!(teacher[0]["independent"], 37);
        assert_eq!(teacher[0]["assisted"], 1);
        assert_eq!(teacher[0]["unsuccessful"], 1);
        assert_eq!(teacher[0]["hintRounds"], 1);
        assert_eq!(teacher[0]["medianDurationMs"], 1200);
        assert_eq!(teacher[0]["errors"][0]["id"], "undercount");
        assert_eq!(teacher[1]["phase"], "h");
        assert_eq!(
            activity_game_stats(&events, KeaiRole::Teacher)[0]["rounds"],
            42
        );
        let parent = lesson_game_stats(&events, KeaiRole::Parent);
        assert_eq!(parent[0]["independent"], 37);
        assert!(parent[0].get("errors").is_none());
        let caregiver = lesson_game_stats(&events, KeaiRole::Caregiver);
        assert_eq!(caregiver[0]["rounds"], 40);
        assert!(caregiver[0].get("independent").is_none());
    }

    #[test]
    fn dashboard_data_is_role_scoped() {
        let store = temp_store();
        store.ensure_dir().unwrap();
        let mut source = fixture_event("one_to_one", 4, None, true, 2);
        source.session_id = "session-test-002".into();
        source.material_id = Some("apple".into());
        source.arrangement = Some("row".into());
        std::fs::write(
            store.path("events.jsonl"),
            format!("{}\n", serde_json::to_string(&source).unwrap()),
        )
        .unwrap();
        let review: EventInput = serde_json::from_value(json!({
            "sessionId": "session-review-002", "gameId": "count", "expected": 3,
            "answer": 3, "attempts": 1, "hintLevel": 0, "durationMs": 3200,
            "interactionCount": 3, "wrongAnswers": [], "skipped": false,
            "rangeMax": 4, "materialId": "duck", "arrangement": "cluster",
            "reviewOfSessionId": "session-test-002", "reviewDayOffset": 2
        }))
        .unwrap();
        store.append_event(review).unwrap();
        let review_second: EventInput = serde_json::from_value(json!({
            "sessionId": "session-review-002", "gameId": "count", "expected": 2,
            "answer": 2, "attempts": 1, "hintLevel": 0, "durationMs": 2800,
            "interactionCount": 2, "wrongAnswers": [], "skipped": false,
            "rangeMax": 4, "materialId": "duck", "arrangement": "cluster",
            "reviewOfSessionId": "session-test-002", "reviewDayOffset": 2
        }))
        .unwrap();
        store.append_event(review_second).unwrap();
        let caregiver = store.dashboard(KeaiRole::Caregiver).unwrap();
        assert!(caregiver.get("skills").is_none());
        assert!(caregiver["recent"][0].get("attempts").is_none());
        assert!(caregiver.get("retention").is_none());
        assert!(caregiver["summary"]["todayReviewKeys"].as_array().is_some());
        let parent = store.dashboard(KeaiRole::Parent).unwrap();
        assert!(parent.get("skills").is_some());
        assert_eq!(parent["retention"]["completed"], 1);
        assert_eq!(parent["retention"]["retained"], 1);
        assert!(parent.get("errors").is_none());
        let teacher = store.dashboard(KeaiRole::Teacher).unwrap();
        assert!(teacher.get("skills").is_some());
        assert!(teacher.get("evidence").is_some());
        assert!(teacher.get("settings").is_some());
        assert_eq!(teacher["retentionEvidence"][0]["reviewDayOffset"], 2);
        assert_eq!(teacher["retentionEvidence"][0]["materialId"], "duck");
        assert_eq!(teacher["retentionEvidence"][0]["actualDelayDays"], 2);
    }
}
