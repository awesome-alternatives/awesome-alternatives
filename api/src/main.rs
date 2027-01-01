mod body;
mod cache;
mod catalog;
mod config;
mod cors;
mod details;
mod embedding;
mod filters;
#[cfg(test)]
mod fixtures;
mod github_app;
mod history;
mod interpret;
mod jev;
mod jev_budget;
mod lexical;
mod limits;
mod mcp;
mod memory;
mod peer;
mod precomputed;
mod qualifiers;
mod readme;
mod refresh;
mod routes;
mod search;
mod semantic;
mod state;
mod tool_details;
mod upstream;
mod vocabulary;
mod window;

use std::net::SocketAddr;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use governor::{Quota, RateLimiter};
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;

use crate::config::Config;
use crate::details::Details;
use crate::embedding::{Embedder, LocalModel, Model};
use crate::github_app::App;
use crate::history::{History, Postgres};
use crate::jev::JevClient;
use crate::jev_budget::MeteredJev;
use crate::precomputed::Precomputed;
use crate::refresh::Refresh;
use crate::search::Search;
use crate::state::{AppState, Loaded, Reload};
use crate::upstream::{Auth, Upstream};
use crate::vocabulary::Vocabulary;

const LIMITER_SWEEP: Duration = Duration::from_secs(60);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const OUTBOUND_TIMEOUT: Duration = Duration::from_secs(10);

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .init();

    if std::env::args().nth(1).as_deref() == Some("fetch-model") {
        LocalModel::load()?;
        tracing::info!("embedding model downloaded");
        return Ok(());
    }

    let config = Config::from_env()?;
    if std::env::args().nth(1).as_deref() == Some("wait-quiescent") {
        return wait_quiescent(config.bind.port()).await;
    }
    let http = reqwest::Client::builder()
        .user_agent(concat!(
            "awesome-alternatives-api/",
            env!("CARGO_PKG_VERSION")
        ))
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(OUTBOUND_TIMEOUT)
        .build()?;
    if std::env::args().nth(1).as_deref() == Some("embed-catalog") {
        return embed_catalog(&config, &http).await;
    }
    let catalog = catalog::load(&config.catalog_source, &http).await?;
    tracing::info!(tools = catalog.tools.len(), source = %config.catalog_source, "catalog loaded");

    let jev = config.jev.map(|j| {
        MeteredJev::new(
            JevClient::new(http.clone(), &j.base_url, j.api_key, j.model),
            j.limits,
        )
    });
    if jev.is_none() {
        tracing::warn!(
            "TYPESAFE_API_KEY is not set: Jev is disabled, search runs on the local model and keywords only"
        );
    }
    if config.refresh.webhook_secret.is_none() {
        tracing::warn!("GITHUB_WEBHOOK_SECRET is not set: POST /webhooks/github answers 503");
    }
    let app = config
        .github_app
        .map(|settings| App::new(http.clone(), &config.github_api, settings).map(Arc::new))
        .transpose()?;
    if app.is_none() {
        tracing::warn!(
            "DISPATCH_APP_ID or DISPATCH_PRIVATE_KEY is not set: release-triggered refreshes are disabled, both refresh endpoints answer 503, and GitHub reads use GITHUB_TOKEN if set"
        );
    }
    let auth = Auth::select(app.clone(), config.github_token);
    if matches!(auth, Auth::Anonymous) {
        tracing::warn!(
            "neither the GitHub App nor GITHUB_TOKEN is configured: README and security tabs share GitHub's 60 requests an hour, cached for 12 hours per tool"
        );
    }
    let refresh = Refresh::new(config.refresh, http.clone(), app);
    let upstream = Upstream::new(
        http.clone(),
        &config.github_api,
        &config.scorecard_api,
        auth,
    );
    let embedder = load_embedder().await;
    let shared = Arc::new(cache::open(config.valkey).await);
    let history = match config.database_url.as_deref() {
        Some(url) => History::new(Box::new(Postgres::lazy(url)?), Arc::clone(&shared)),
        None => {
            tracing::warn!("DATABASE_URL is not set: GET /v1/tools/{{slug}}/history answers 503");
            History::disabled()
        }
    };
    let search = Search::new(
        jev,
        embedder,
        config.search_cache_bytes,
        Arc::clone(&shared),
    )
    .with_precomputed(load_precomputed(config.embeddings_path.as_deref()));
    let loaded = Loaded::build(catalog, search.model(), None).await;
    let state = AppState::new(
        loaded,
        search,
        Details::new(upstream, config.details_cache_bytes, shared),
        RateLimiter::keyed(Quota::per_minute(config.searches_per_minute)),
        RateLimiter::keyed(Quota::per_minute(config.details_per_minute)),
        config.trust_proxy,
        refresh,
    )
    .with_history(history)
    .with_mcp_limiter(RateLimiter::keyed(Quota::per_minute(
        config.mcp_searches_per_minute,
    )))
    .with_allowed_origins(&config.allowed_origins);
    tokio::spawn(forget_idle_clients(state.clone()));
    tokio::spawn(reload_catalog(
        state.clone(),
        config.catalog_source,
        config.catalog_refresh,
        http,
    ));

    let app = routes::router(state, config.limits)
        .layer(cors::layer(&config.allowed_origins)?)
        .layer(TraceLayer::new_for_http());
    let listener = tokio::net::TcpListener::bind(config.bind).await?;
    tracing::info!(bind = %config.bind, "listening");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown())
    .await?;
    Ok(())
}

async fn wait_quiescent(port: u16) -> Result<(), Box<dyn std::error::Error>> {
    let http = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(2))
        .build()?;
    let url = format!("http://127.0.0.1:{port}/quiesce");
    let mut ticker = tokio::time::interval(std::time::Duration::from_secs(1));
    loop {
        ticker.tick().await;
        match http.get(&url).send().await {
            Ok(response) if response.status().is_success() => {
                tracing::info!("safe to stop");
                return Ok(());
            }
            Ok(_) => {}
            Err(error) => {
                tracing::info!(%error, "the API no longer answers, nothing left to drain");
                return Ok(());
            }
        }
    }
}

async fn embed_catalog(
    config: &Config,
    http: &reqwest::Client,
) -> Result<(), Box<dyn std::error::Error>> {
    let path = config
        .embeddings_path
        .as_deref()
        .ok_or("EMBEDDINGS_PATH is not set")?;
    let catalog = catalog::load(&config.catalog_source, http).await?;
    let vocabulary = Vocabulary::of(&catalog.tools, &catalog.products, &catalog.categories);
    let texts = semantic::texts(&catalog.tools, &catalog.products, &vocabulary);
    let model = Model::new(Arc::new(LocalModel::load()?));
    Precomputed::embed(&LocalModel::id(), &model, &texts)
        .await?
        .write(path)?;
    tracing::info!(texts = texts.len(), path = %path.display(), "catalog embedded");
    Ok(())
}

fn load_precomputed(path: Option<&Path>) -> Precomputed {
    let Some(path) = path else {
        return Precomputed::default();
    };
    match Precomputed::read(path, &LocalModel::id()) {
        Ok(precomputed) => {
            tracing::info!(vectors = precomputed.len(), "precomputed embeddings loaded");
            precomputed
        }
        Err(error) => {
            tracing::warn!(
                %error,
                path = %path.display(),
                "precomputed embeddings unusable, embedding the whole catalog"
            );
            Precomputed::default()
        }
    }
}

async fn load_embedder() -> Option<Arc<dyn Embedder>> {
    match tokio::task::spawn_blocking(LocalModel::load).await {
        Ok(Ok(model)) => {
            tracing::info!("local embedding model loaded");
            Some(Arc::new(model))
        }
        Ok(Err(error)) => {
            tracing::warn!(%error, "local embedding model unavailable, search uses keywords only");
            None
        }
        Err(error) => {
            tracing::warn!(%error, "loading the embedding model failed, search uses keywords only");
            None
        }
    }
}

async fn forget_idle_clients(state: AppState) {
    let mut ticker = tokio::time::interval(LIMITER_SWEEP);
    loop {
        ticker.tick().await;
        state.limiter.retain_recent();
        state.details_limiter.retain_recent();
        state.mcp_limiter.retain_recent();
    }
}

async fn reload_catalog(
    state: AppState,
    source: String,
    every: std::time::Duration,
    http: reqwest::Client,
) {
    let mut ticker = tokio::time::interval(every);
    ticker.tick().await;
    loop {
        ticker.tick().await;
        match catalog::load(&source, &http).await {
            Ok(catalog) => {
                let tools = catalog.tools.len();
                match state.replace(catalog).await {
                    Reload::Unchanged => tracing::info!("catalog unchanged, keeping the index"),
                    Reload::Rebuilt => tracing::info!(tools, "catalog refreshed"),
                }
            }
            Err(error) => {
                tracing::warn!(%error, "catalog refresh failed, keeping the previous one")
            }
        }
    }
}

async fn shutdown() {
    let ctrl_c = async {
        tokio::signal::ctrl_c().await.ok();
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = ctrl_c => {}
        () = terminate => {}
    }
}
