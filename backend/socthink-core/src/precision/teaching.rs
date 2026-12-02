#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Hint,
    ShortLesson,
    RetryOriginal,
    IndependentTransfer,
    TeacherReview,
    Complete,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum State {
    Original,
    Remediation,
    Retry,
    Transfer,
    Done,
    Review,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Session {
    pub state: State,
    pub hints: u8,
    pub spent_minutes: u32,
}
#[derive(Debug, Clone, Copy)]
pub struct Policy {
    pub max_hints: u8,
    pub max_minutes: u32,
}
#[derive(Debug, Clone, Copy)]
pub enum Event {
    Attempt { correct: bool, assisted: bool },
    LessonFinished,
}
impl Session {
    pub fn new() -> Self {
        Self {
            state: State::Original,
            hints: 0,
            spent_minutes: 0,
        }
    }
    pub fn advance(
        &mut self,
        event: Event,
        minutes: u32,
        policy: Policy,
    ) -> Result<Action, &'static str> {
        if policy.max_minutes == 0
            || policy.max_hints == 0
            || matches!(self.state, State::Done | State::Review)
        {
            return Err("invalid policy or terminal session");
        }
        if !matches!(
            (self.state, event),
            (State::Remediation, Event::LessonFinished)
                | (
                    State::Original | State::Retry | State::Transfer,
                    Event::Attempt { .. }
                )
        ) {
            return Err("invalid transition");
        }
        self.spent_minutes = self
            .spent_minutes
            .checked_add(minutes)
            .ok_or("time overflow")?;
        if self.spent_minutes >= policy.max_minutes {
            self.state = State::Review;
            return Ok(Action::TeacherReview);
        }
        match (self.state, event) {
            (
                State::Original | State::Retry,
                Event::Attempt {
                    correct: true,
                    assisted: false,
                },
            ) => {
                self.state = State::Transfer;
                Ok(Action::IndependentTransfer)
            }
            (
                State::Original | State::Retry,
                Event::Attempt {
                    correct: true,
                    assisted: true,
                },
            ) => {
                self.state = State::Retry;
                Ok(Action::RetryOriginal)
            }
            (State::Original | State::Retry, Event::Attempt { correct: false, .. })
                if self.hints < policy.max_hints =>
            {
                self.hints += 1;
                Ok(Action::Hint)
            }
            (State::Original, Event::Attempt { correct: false, .. }) => {
                self.state = State::Remediation;
                Ok(Action::ShortLesson)
            }
            (State::Remediation, Event::LessonFinished) => {
                self.state = State::Retry;
                Ok(Action::RetryOriginal)
            }
            (
                State::Transfer,
                Event::Attempt {
                    correct: true,
                    assisted: false,
                },
            ) => {
                self.state = State::Done;
                Ok(Action::Complete)
            }
            _ => {
                self.state = State::Review;
                Ok(Action::TeacherReview)
            }
        }
    }
}
impl Default for Session {
    fn default() -> Self {
        Self::new()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn a(correct: bool, assisted: bool) -> Event {
        Event::Attempt { correct, assisted }
    }
    #[test]
    fn remediation_returns_original_then_transfer() {
        let mut s = Session::new();
        let p = Policy {
            max_hints: 1,
            max_minutes: 10,
        };
        assert_eq!(s.advance(a(false, false), 1, p), Ok(Action::Hint));
        assert_eq!(s.advance(a(false, false), 1, p), Ok(Action::ShortLesson));
        assert_eq!(
            s.advance(Event::LessonFinished, 2, p),
            Ok(Action::RetryOriginal)
        );
        assert_eq!(s.advance(a(true, true), 1, p), Ok(Action::RetryOriginal));
        assert_eq!(
            s.advance(a(true, false), 1, p),
            Ok(Action::IndependentTransfer)
        );
        assert_eq!(s.advance(a(true, false), 1, p), Ok(Action::Complete));
        assert!(s.advance(a(true, false), 1, p).is_err());
    }
    #[test]
    fn time_budget_and_invalid_transition() {
        let mut s = Session::new();
        let p = Policy {
            max_hints: 1,
            max_minutes: 3,
        };
        assert!(s.advance(Event::LessonFinished, 1, p).is_err());
        assert_eq!(s.spent_minutes, 0);
        assert_eq!(s.advance(a(false, false), 3, p), Ok(Action::TeacherReview));
    }
}
