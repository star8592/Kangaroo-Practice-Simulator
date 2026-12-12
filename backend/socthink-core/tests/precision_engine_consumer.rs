use socthink_rust_core::precision::{learner_model::TimeBudget, profile::*, strategy::*};
use std::collections::BTreeMap;
#[test]
fn pinned_external_engine_can_plan() {
    let p = ExamProfile {
        id: "synthetic".into(),
        version: "1".into(),
        source_ref: "fixture".into(),
        subjects: vec![Subject {
            id: "math".into(),
            max_points: 100,
            minimum_points: 0,
        }],
    };
    let t = [Task {
        id: "review".into(),
        subject: "math".into(),
        group: "g".into(),
        minutes: 20,
        benefit: 5,
        prerequisites: vec![],
    }];
    let budget = TimeBudget {
        available_minutes: 40,
        protected_minutes: 10,
    }
    .learning_minutes()
    .unwrap();
    assert_eq!(
        plan(
            &p,
            &t,
            budget,
            &BTreeMap::new(),
            &BTreeMap::from([("g".into(), 4)])
        )
        .unwrap()
        .unwrap()
        .benefit,
        4
    );
}
