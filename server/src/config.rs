use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::PathBuf;

pub const DEFAULT_PORT: u16 = 8420;

/// Runtime configuration, read from environment variables.
///
/// - `VCI_PORT`: port to listen on (default 8420)
/// - `VCI_BIND`: address to bind (default 127.0.0.1; use 0.0.0.0 to allow other devices on the LAN)
/// - `VCI_DATA_DIR`: where the database and logs live
///   (default: a `data` folder next to the program in release builds, `./data` in debug builds)
#[derive(Debug, Clone)]
pub struct Config {
    pub addr: SocketAddr,
    pub data_dir: PathBuf,
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let port = match std::env::var("VCI_PORT") {
            Ok(p) => p.parse()?,
            Err(_) => DEFAULT_PORT,
        };
        let ip: IpAddr = match std::env::var("VCI_BIND") {
            Ok(b) => b.parse()?,
            Err(_) => IpAddr::V4(Ipv4Addr::LOCALHOST),
        };
        let data_dir = match std::env::var_os("VCI_DATA_DIR") {
            Some(d) => PathBuf::from(d),
            None => default_data_dir(),
        };
        Ok(Self {
            addr: SocketAddr::new(ip, port),
            data_dir,
        })
    }

    pub fn database_path(&self) -> PathBuf {
        self.data_dir.join("miesc-volunteer-check-in.db")
    }

    pub fn log_path(&self) -> PathBuf {
        self.data_dir.join("server.log")
    }
}

fn default_data_dir() -> PathBuf {
    if cfg!(debug_assertions) {
        return PathBuf::from("data");
    }
    // Next to the installed program, e.g.
    // C:\Program Files\FIM District Escanaba Event\MIESC Volunteer Check-In\data.
    // The installer limits this folder to SYSTEM and Administrators.
    std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join("data")))
        .unwrap_or_else(|| PathBuf::from("data"))
}
