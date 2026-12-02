use std::collections::BTreeSet;
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Subject {
    pub id: String,
    pub max_points: u32,
    pub minimum_points: u32,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExamProfile {
    pub id: String,
    pub version: String,
    pub source_ref: String,
    pub subjects: Vec<Subject>,
}
impl ExamProfile {
    pub fn validate(&self) -> Result<u32, &'static str> {
        if [&self.id, &self.version, &self.source_ref]
            .iter()
            .any(|s| s.trim().is_empty())
            || self.subjects.is_empty()
        {
            return Err("missing profile identity or evidence");
        }
        let mut ids = BTreeSet::new();
        let mut total = 0u32;
        for s in &self.subjects {
            if s.id.trim().is_empty()
                || !ids.insert(&s.id)
                || s.max_points == 0
                || s.minimum_points > s.max_points
            {
                return Err("invalid subject");
            }
            total = total.checked_add(s.max_points).ok_or("score overflow")?;
        }
        Ok(total)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn distinct_exam_shapes_and_invalid_cutoff() {
        for (id, counts) in [
            ("synthetic-middle", vec![100, 120, 80]),
            ("synthetic-high", vec![150, 100]),
            ("synthetic-graduate", vec![100, 150, 150, 100]),
        ] {
            let mut p = ExamProfile {
                id: id.into(),
                version: "fixture-v1".into(),
                source_ref: "synthetic-not-official".into(),
                subjects: counts
                    .iter()
                    .enumerate()
                    .map(|(i, n)| Subject {
                        id: i.to_string(),
                        max_points: *n,
                        minimum_points: 0,
                    })
                    .collect(),
            };
            assert_eq!(p.validate(), Ok(counts.iter().sum()));
            p.subjects[0].minimum_points = p.subjects[0].max_points + 1;
            assert!(p.validate().is_err());
        }
    }
}
