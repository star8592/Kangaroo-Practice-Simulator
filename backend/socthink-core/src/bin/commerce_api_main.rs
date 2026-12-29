use socthink_rust_core::commerce_api::router_from_env;
use std::{env, error::Error, net::SocketAddr};

fn parse_bind(value: Option<String>) -> Result<SocketAddr, Box<dyn Error + Send + Sync>> {
    let bind: SocketAddr = value
        .unwrap_or_else(|| "127.0.0.1:37872".to_string())
        .parse()?;
    if !bind.ip().is_loopback() {
        return Err("Commerce API is internal-only; refusing non-loopback bind".into());
    }
    Ok(bind)
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error + Send + Sync>> {
    if env::var("SOCTHINK_COMMERCE_REQUIRED").as_deref() != Ok("1") {
        return Err("SOCTHINK_COMMERCE_REQUIRED=1 is mandatory for the dedicated service".into());
    }
    let bind = parse_bind(env::var("SOCTHINK_RUST_BIND").ok())?;
    let app = router_from_env().await?;
    let listener = tokio::net::TcpListener::bind(bind).await?;
    eprintln!("SOCTHINK_COMMERCE_HTTP_READY bind={bind}");
    axum::serve(listener, app).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::parse_bind;
    use std::net::SocketAddr;

    #[test]
    fn commerce_listener_defaults_to_loopback() {
        assert_eq!(
            parse_bind(None).unwrap(),
            "127.0.0.1:37872".parse::<SocketAddr>().unwrap()
        );
    }

    #[test]
    fn commerce_listener_rejects_public_interfaces() {
        assert!(parse_bind(Some("0.0.0.0:37872".to_string())).is_err());
        assert!(parse_bind(Some("192.0.2.10:37872".to_string())).is_err());
        assert_eq!(
            parse_bind(Some("[::1]:37872".to_string())).unwrap(),
            "[::1]:37872".parse::<SocketAddr>().unwrap()
        );
    }
}
