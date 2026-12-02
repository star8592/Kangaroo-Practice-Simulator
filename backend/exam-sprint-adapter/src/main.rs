use std::io::{self, Read};
fn main() -> Result<(), &'static str> {
    const LIMIT: u64 = 128 * 1024;
    let mut bytes = Vec::new();
    io::stdin()
        .take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "input read failed")?;
    if bytes.len() as u64 > LIMIT {
        return Err("input too large");
    }
    let request = serde_json::from_slice(&bytes).map_err(|_| "invalid request schema")?;
    let response = socthink_exam_sprint_adapter::evaluate(request)?;
    println!(
        "{}",
        serde_json::to_string(&response).map_err(|_| "serialization failed")?
    );
    Ok(())
}
