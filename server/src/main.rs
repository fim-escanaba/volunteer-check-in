mod abbreviations;
mod api;
mod auth;
mod coi;
mod config;
mod db;
mod error;
mod hats;
mod import;
mod notes;
mod radio;
mod roles;
mod sponsor_logos;
mod server;
#[cfg(windows)]
mod service;
mod users;
mod web;

const USAGE: &str = "\
Usage: miesc-volunteer-check-in [run|service]

  run      Run the server in this console (default). Ctrl+C to stop.
  service  Run as a Windows service. Only the Service Control Manager uses this.

Environment: VCI_PORT, VCI_BIND, VCI_DATA_DIR (see README).";

fn main() -> anyhow::Result<()> {
    let command = std::env::args().nth(1);
    match command.as_deref() {
        None | Some("run") => run_console(),
        #[cfg(windows)]
        Some("service") => service::run(),
        _ => {
            eprintln!("{USAGE}");
            std::process::exit(2);
        }
    }
}

#[tokio::main]
async fn run_console() -> anyhow::Result<()> {
    tracing_subscriber::fmt().init();
    let config = config::Config::from_env()?;
    server::run(config, async {
        let _ = tokio::signal::ctrl_c().await;
    })
    .await
}
