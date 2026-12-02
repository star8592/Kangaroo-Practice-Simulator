//! Host-only pure adapter. No account, database, HTTP endpoint or grading authority.
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use socthink_engine::{
    profile::{ExamProfile, Subject},
    strategy::{
        Task,
        sprint::{SprintWindow, plan_today},
    },
};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Request {
    schema_version: u32,
    today: String,
    exam_date: String,
    daily_minutes: Vec<u32>,
    profile: ProfileInput,
    candidates: Vec<TaskInput>,
    verified_completed_task_ids: Vec<String>,
    subject_floors: BTreeMap<String, u32>,
    group_caps: BTreeMap<String, u32>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ProfileInput {
    id: String,
    version: String,
    source_ref: String,
    subjects: Vec<SubjectInput>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SubjectInput {
    id: String,
    max_points: u32,
    minimum_points: u32,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct TaskInput {
    id: String,
    subject: String,
    group: String,
    minutes: u32,
    benefit: u32,
    prerequisites: Vec<String>,
}
#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Response {
    schema_version: u32,
    days_remaining: usize,
    remaining_minutes: u32,
    today_budget: u32,
    status: &'static str,
    ordered_task_ids: Vec<String>,
    planned_minutes: u32,
}
fn date(s: &str) -> Result<NaiveDate, &'static str> {
    let parsed = NaiveDate::parse_from_str(s, "%Y-%m-%d").map_err(|_| "invalid calendar date")?;
    if parsed.format("%Y-%m-%d").to_string() != s {
        return Err("invalid calendar date format");
    }
    Ok(parsed)
}
/// Call exclusively with trusted server-side profile, task and evidence records.
/// 'today' is the exam locality's date; do not accept browser-supplied completion assertions.
pub fn evaluate(r: Request) -> Result<Response, &'static str> {
    if r.schema_version != 1 {
        return Err("unsupported schema version");
    }
    let days = date(&r.exam_date)?
        .signed_duration_since(date(&r.today)?)
        .num_days();
    if !(0..=366).contains(&days) || days as usize != r.daily_minutes.len() {
        return Err("calendar window mismatch or unsupported horizon");
    }
    if r.daily_minutes.iter().any(|&m| m > 1440) {
        return Err("daily minutes exceed calendar day");
    }
    if r.candidates.len() > 18 || r.verified_completed_task_ids.len() > 4096 {
        return Err("candidate or completion limit");
    }
    let completed: BTreeSet<_> = r.verified_completed_task_ids.iter().cloned().collect();
    if completed.len() != r.verified_completed_task_ids.len() {
        return Err("duplicate completion ID");
    }
    let profile = ExamProfile {
        id: r.profile.id,
        version: r.profile.version,
        source_ref: r.profile.source_ref,
        subjects: r
            .profile
            .subjects
            .into_iter()
            .map(|s| Subject {
                id: s.id,
                max_points: s.max_points,
                minimum_points: s.minimum_points,
            })
            .collect(),
    };
    let tasks: Vec<_> = r
        .candidates
        .into_iter()
        .map(|t| Task {
            id: t.id,
            subject: t.subject,
            group: t.group,
            minutes: t.minutes,
            benefit: t.benefit,
            prerequisites: t.prerequisites,
        })
        .collect();
    let p = plan_today(
        &profile,
        &SprintWindow {
            daily_minutes: r.daily_minutes,
        },
        &tasks,
        &completed,
        &r.subject_floors,
        &r.group_caps,
    )?;
    let (status, ordered_task_ids, planned_minutes) = match p.today {
        None => ("infeasible", vec![], 0),
        Some(plan) if p.days_remaining == 0 => ("exam_day", plan.tasks, plan.minutes),
        Some(plan) if p.today_budget == 0 => ("rest_day", plan.tasks, plan.minutes),
        Some(plan) if plan.tasks.is_empty() => ("no_task", plan.tasks, plan.minutes),
        Some(plan) => ("ready", plan.tasks, plan.minutes),
    };
    Ok(Response {
        schema_version: 1,
        days_remaining: p.days_remaining,
        remaining_minutes: p.remaining_minutes,
        today_budget: p.today_budget,
        status,
        ordered_task_ids,
        planned_minutes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    fn fixture() -> Value {
        json!({"schemaVersion":1,"today":"2028-02-28","examDate":"2028-03-01",
            "dailyMinutes":[10,20],"profile":{"id":"synthetic","version":"1","sourceRef":"fixture",
            "subjects":[{"id":"math","maxPoints":120,"minimumPoints":0}]},
            "candidates":[{"id":"base","subject":"math","group":"g","minutes":10,"benefit":2,"prerequisites":[]},
            {"id":"advanced","subject":"math","group":"g","minutes":20,"benefit":9,"prerequisites":["base"]}],
            "verifiedCompletedTaskIds":[],"subjectFloors":{},"groupCaps":{"g":20}})
    }
    fn run(v: Value) -> Result<Response, &'static str> {
        evaluate(serde_json::from_value(v).unwrap())
    }
    #[test]
    fn leap_day_and_verified_replan() {
        let mut v = fixture();
        let p = run(v.clone()).unwrap();
        assert_eq!(
            (p.days_remaining, p.remaining_minutes, p.planned_minutes),
            (2, 30, 10)
        );
        assert_eq!(p.ordered_task_ids, vec!["base"]);
        v["today"] = json!("2028-02-29");
        v["dailyMinutes"] = json!([20]);
        v["candidates"].as_array_mut().unwrap().remove(0);
        v["verifiedCompletedTaskIds"] = json!(["base"]);
        assert_eq!(run(v).unwrap().ordered_task_ids, vec!["advanced"]);
    }
    #[test]
    fn rejects_calendar_mismatch_and_invalid_date() {
        let mut v = fixture();
        v["examDate"] = json!("2028-02-30");
        assert!(run(v.clone()).is_err());
        v["examDate"] = json!("2028-03-02");
        assert!(run(v.clone()).is_err());
        v["examDate"] = json!("2028-03-01");
        v["dailyMinutes"] = json!([1441, 0]);
        assert!(run(v).is_err());
    }
    #[test]
    fn exam_day_rest_and_infeasible_are_distinct() {
        let mut v = fixture();
        v["dailyMinutes"] = json!([0, 20]);
        assert_eq!(run(v.clone()).unwrap().status, "rest_day");
        v["subjectFloors"] = json!({"math":1});
        assert_eq!(run(v.clone()).unwrap().status, "infeasible");
        v["subjectFloors"] = json!({});
        v["today"] = json!("2028-03-01");
        v["dailyMinutes"] = json!([]);
        assert_eq!(run(v).unwrap().status, "exam_day");
    }
    #[test]
    fn duplicate_completion_and_unexpected_field_rejected() {
        let mut v = fixture();
        v["verifiedCompletedTaskIds"] = json!(["unrelated", "unrelated"]);
        assert!(run(v.clone()).is_err());
        v["studentName"] = json!("never accepted");
        assert!(serde_json::from_value::<Request>(v).is_err());
    }
}
