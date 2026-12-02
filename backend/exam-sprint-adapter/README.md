# SOC THINK exam sprint host adapter (candidate)

This is a tested internal integration seam, not a public API or a new long-lived service.
It pins the approved SocthinkLearningEngine revision in Cargo.toml and Cargo.lock.
No duplicated optimization, accounts, payment, persistence, grading or content authority.
The platform must resolve the local exam date, verified learner completion IDs, approved
candidate records and net daily budgets from trusted server state. Never pass browser
assertions of completion or raw candidate scores directly to this process.

JSON v1 input on stdin, one JSON response on stdout; max input 128 KiB; no private
student identifiers or answers in the schema. Dates are ISO local calendar dates,
today inclusive and exam date exclusive, including leap days; 0–366 day horizon,
zero budget for rest days. The 18-candidate engine limit remains in effect.
A host must enforce sleep, breaks, authorization, rights, versioned evidence and
request deadlines before use. Errors fail closed. Benefit is not exposed as exam points.
The adapter exposes today-only planning, not an optimal multi-day schedule.

Validation: on the approved Z890 development machine, private Git fetch at the pinned
revision succeeded; cargo test --locked --offline and cargo clippy --locked --offline
--all-targets -- -D warnings passed. CI credential scope and target ABI still require
independent validation. This crate is isolated from the current production catalogue
build and is not routed, deployed, or connected to real student records.

Build: CARGO_NET_GIT_FETCH_WITH_CLI=true cargo build --locked
Run from trusted server-side code only. Do not expose stdin contract as a public route.
