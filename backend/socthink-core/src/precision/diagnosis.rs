use std::collections::{BTreeMap, BTreeSet};
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Evidence {
    pub event_id: String,
    pub item_id: String,
    pub skill_id: String,
    pub correct: bool,
    pub assisted: bool,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mastery {
    Insufficient,
    NeedsReview,
    Candidate,
}
/// Conservative, provisional evidence summary. Never a calibrated probability.
pub fn assess(
    events: &[Evidence],
    skill: &str,
    min_distinct: usize,
) -> Result<Mastery, &'static str> {
    if skill.trim().is_empty() || min_distinct < 2 {
        return Err("invalid diagnosis policy");
    }
    let mut seen = BTreeSet::new();
    let mut items = BTreeMap::new();
    for e in events {
        if e.event_id.trim().is_empty()
            || e.item_id.trim().is_empty()
            || e.skill_id.trim().is_empty()
            || !seen.insert(&e.event_id)
        {
            return Err("invalid or duplicate event");
        }
        if e.skill_id == skill && !e.assisted {
            // A prior independent mistake is not erased by repeating the same item.
            items
                .entry(&e.item_id)
                .and_modify(|v| *v &= e.correct)
                .or_insert(e.correct);
        }
    }
    if items.len() < min_distinct {
        return Ok(Mastery::Insufficient);
    }
    Ok(if items.values().all(|v| *v) {
        Mastery::Candidate
    } else {
        Mastery::NeedsReview
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    fn e(id: &str, item: &str, correct: bool, assisted: bool) -> Evidence {
        Evidence {
            event_id: id.into(),
            item_id: item.into(),
            skill_id: "rotation".into(),
            correct,
            assisted,
        }
    }
    #[test]
    fn assisted_or_repeated_is_not_independent_mastery() {
        assert_eq!(
            assess(
                &[
                    e("1", "a", true, false),
                    e("2", "a", true, false),
                    e("3", "b", true, true)
                ],
                "rotation",
                2
            ),
            Ok(Mastery::Insufficient)
        );
        assert_eq!(
            assess(
                &[e("1", "a", true, false), e("2", "b", true, false)],
                "rotation",
                2
            ),
            Ok(Mastery::Candidate)
        );
        assert_eq!(
            assess(
                &[
                    e("1", "a", false, false),
                    e("2", "a", true, false),
                    e("3", "b", true, false)
                ],
                "rotation",
                2
            ),
            Ok(Mastery::NeedsReview)
        );
        assert!(
            assess(
                &[e("1", "a", true, false), e("1", "b", true, false)],
                "rotation",
                2
            )
            .is_err()
        );
    }
}
