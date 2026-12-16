//! Running the app: configuration, the database, errors, the HTTP server,
//! the Windows service and the embedded web frontend.

pub mod config;
pub mod db;
pub mod error;
pub mod server;
#[cfg(windows)]
pub mod service;
pub mod web;
