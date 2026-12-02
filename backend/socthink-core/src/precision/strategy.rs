use std::collections::{BTreeMap, BTreeSet};
#[derive(Debug, Clone)]
pub struct Task {
    pub id: String,
    pub subject: String,
    pub group: String,
    pub minutes: u32,
    /// Synthetic or separately estimated net benefit in fixed-point units; not actual exam points.
    pub benefit: u32,
    pub prerequisites: Vec<String>,
}
#[derive(Debug, PartialEq, Eq)]
pub struct Plan {
    pub tasks: Vec<String>,
    pub minutes: u32,
    pub benefit: u64,
}
/// Small exact reference solver (<= 18 candidates); no external services.
/// Group caps prevent double-counting overlapping improvement opportunities.
pub fn optimize(
    tasks: &[Task],
    budget: u32,
    floors: &BTreeMap<String, u32>,
    caps: &BTreeMap<String, u32>,
) -> Result<Option<Plan>, &'static str> {
    if tasks.len() > 18 {
        return Err("candidate limit");
    }
    let mut ids = BTreeSet::new();
    for t in tasks {
        if t.id.trim().is_empty()
            || t.subject.trim().is_empty()
            || t.minutes == 0
            || !ids.insert(t.id.as_str())
            || !caps.contains_key(&t.group)
        {
            return Err("invalid task");
        }
    }
    let positions: BTreeMap<_, _> = tasks
        .iter()
        .enumerate()
        .map(|(i, t)| (t.id.as_str(), i))
        .collect();
    let mut deps = vec![0usize; tasks.len()];
    for (i, t) in tasks.iter().enumerate() {
        for dep in &t.prerequisites {
            let pos = *positions.get(dep.as_str()).ok_or("unknown prerequisite")?;
            if pos == i {
                return Err("self prerequisite");
            }
            deps[i] |= 1 << pos;
        }
    }
    // Compute transitive closure and reject cyclic prerequisites.
    for k in 0..tasks.len() {
        for i in 0..tasks.len() {
            if deps[i] & (1 << k) != 0 {
                deps[i] |= deps[k];
            }
        }
    }
    if deps.iter().enumerate().any(|(i, d)| d & (1 << i) != 0) {
        return Err("cyclic prerequisite");
    }
    let mut best: Option<Plan> = None;
    for mask in 0usize..(1usize << tasks.len()) {
        let mut time = 0u64;
        let mut subjects = BTreeMap::<&str, u64>::new();
        let mut gains = BTreeMap::<&str, u64>::new();
        let mut selected = Vec::new();
        let mut feasible = true;
        for (i, t) in tasks.iter().enumerate() {
            if mask & (1 << i) == 0 {
                continue;
            }
            if mask & deps[i] != deps[i] {
                feasible = false;
                break;
            }
            time += u64::from(t.minutes);
            if time > u64::from(budget) {
                feasible = false;
                break;
            }
            *subjects.entry(&t.subject).or_default() += u64::from(t.minutes);
            *gains.entry(&t.group).or_default() += u64::from(t.benefit);
            selected.push(t.id.clone());
        }
        if !feasible
            || floors
                .iter()
                .any(|(s, f)| subjects.get(s.as_str()).copied().unwrap_or(0) < u64::from(*f))
        {
            continue;
        }
        let benefit = gains
            .iter()
            .map(|(g, v)| (*v).min(u64::from(caps[*g])))
            .sum();
        selected.sort();
        let p = Plan {
            tasks: selected,
            minutes: time as u32,
            benefit,
        };
        if best.as_ref().is_none_or(|b| {
            p.benefit > b.benefit
                || (p.benefit == b.benefit && (p.minutes, &p.tasks) < (b.minutes, &b.tasks))
        }) {
            best = Some(p);
        }
    }
    Ok(best)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn t(id: &str, subject: &str, group: &str, minutes: u32, benefit: u32, deps: &[&str]) -> Task {
        Task {
            id: id.into(),
            subject: subject.into(),
            group: group.into(),
            minutes,
            benefit,
            prerequisites: deps.iter().map(|s| s.to_string()).collect(),
        }
    }
    #[test]
    fn budget_floors_caps_dependencies() {
        let tasks = vec![
            t("base", "math", "geometry", 20, 3, &[]),
            t("hard", "math", "geometry", 30, 9, &["base"]),
            t("language", "lang", "reading", 20, 5, &[]),
            t("duplicate", "math", "geometry", 30, 10, &[]),
        ];
        let floors = BTreeMap::from([("math".into(), 20), ("lang".into(), 20)]);
        let caps = BTreeMap::from([("geometry".into(), 8), ("reading".into(), 5)]);
        let p = optimize(&tasks, 70, &floors, &caps).unwrap().unwrap();
        assert_eq!(p.benefit, 13);
        assert_eq!(p.minutes, 50);
        assert_eq!(p.tasks, vec!["duplicate", "language"]);
        assert_eq!(optimize(&tasks, 30, &floors, &caps), Ok(None));
        let mut cyc = tasks.clone();
        cyc[0].prerequisites = vec!["hard".into()];
        assert!(optimize(&cyc, 70, &floors, &caps).is_err());
        let plan = optimize(&tasks[..3], 70, &floors, &caps).unwrap().unwrap();
        assert_eq!(plan.tasks, vec!["base", "hard", "language"]);
    }
}
