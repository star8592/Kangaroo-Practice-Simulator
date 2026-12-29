use socthink_rust_core::commerce_api::router_from_env;
use std::{env, error::Error, net::SocketAddr};

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error + Send + Sync>> {
    if env::var("SOCTHINK_COMMERCE_REQUIRED").as_deref() != Ok("1") {
        return Err("SOCTHINK_COMMERCE_REQUIRED=1 is mandatory for the dedicated service".into());
    }
    let bind: SocketAddr = env::var("SOCTHINK_RUST_BIND")
        .unwrap_or_else(|_| "127.0.0.1:37872".to_string())
        .parse()?;
    if !bind.ip().is_loopback() {
        return Err("Commerce API is internal-only; refusing non-loopback bind".into());
    }
    let app = router_from_env().await?;
    let listener = tokio::net::TcpListener::bind(bind).await?;
    eprintln!("SOCTHINK_COMMERCE_HTTP_READY bind={bind}");
    axum::serve(listener, app).await?;
    Ok(())
}
