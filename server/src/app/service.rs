//! Windows service entry point. The installer registers the executable as the
//! `MIESCVolunteerCheckIn` service with the `service` argument; the Service Control
//! Manager then calls into `service_main` below.

use std::ffi::OsString;
use std::sync::Mutex;
use std::time::Duration;

use windows_service::service::{
    ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus, ServiceType,
};
use windows_service::service_control_handler::{self, ServiceControlHandlerResult};
use windows_service::{define_windows_service, service_dispatcher};

use crate::app::config::Config;

pub const SERVICE_NAME: &str = "MIESCVolunteerCheckIn";

define_windows_service!(ffi_service_main, service_main);

/// Blocks until the service is stopped. Fails if not launched by the SCM.
pub fn run() -> anyhow::Result<()> {
    service_dispatcher::start(SERVICE_NAME, ffi_service_main)?;
    Ok(())
}

fn service_main(_args: Vec<OsString>) {
    if let Err(e) = run_service() {
        tracing::error!(error = %e, "service failed");
    }
}

fn run_service() -> anyhow::Result<()> {
    let config = Config::from_env()?;
    init_file_logging(&config)?;

    let (stop_tx, stop_rx) = tokio::sync::oneshot::channel::<()>();
    let stop_tx = Mutex::new(Some(stop_tx));

    let status_handle =
        service_control_handler::register(SERVICE_NAME, move |control| match control {
            ServiceControl::Stop | ServiceControl::Shutdown => {
                if let Some(tx) = stop_tx.lock().unwrap().take() {
                    let _ = tx.send(());
                }
                ServiceControlHandlerResult::NoError
            }
            ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
            _ => ServiceControlHandlerResult::NotImplemented,
        })?;

    let set_state = |state: ServiceState, exit_code: u32| {
        status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: state,
            controls_accepted: if state == ServiceState::Running {
                ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN
            } else {
                ServiceControlAccept::empty()
            },
            exit_code: ServiceExitCode::Win32(exit_code),
            checkpoint: 0,
            wait_hint: Duration::from_secs(10),
            process_id: None,
        })
    };

    set_state(ServiceState::Running, 0)?;

    let runtime = tokio::runtime::Runtime::new()?;
    let result = runtime.block_on(crate::app::server::run(config, async {
        let _ = stop_rx.await;
    }));
    if let Err(e) = &result {
        tracing::error!(error = %e, "server exited with an error");
    }

    set_state(ServiceState::Stopped, if result.is_ok() { 0 } else { 1 })?;
    result
}

fn init_file_logging(config: &Config) -> anyhow::Result<()> {
    std::fs::create_dir_all(&config.data_dir)?;
    let file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(config.log_path())?;
    tracing_subscriber::fmt()
        .with_ansi(false)
        .with_writer(Mutex::new(file))
        .init();
    Ok(())
}
