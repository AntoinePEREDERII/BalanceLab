//! BalanceLab desktop app: a thin Tauri 2 shell around the shared UI.
//! Logic lives in TypeScript; this crate only exposes OS access (spec §6.5).

pub mod bluetooth;
pub mod commands;
pub mod error;
pub mod recording;
pub mod serial;

/// Builds and runs the Tauri application.
///
/// # Errors
///
/// Returns the Tauri error when the app cannot start (for example, no webview).
pub fn run() -> tauri::Result<()> {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Opens the web flasher and the releases page in the system browser (#96).
        // The capability limits it to BalanceLab's own pages.
        .plugin(tauri_plugin_opener::init())
        .manage(bluetooth::BtState::default())
        .manage(serial::SerialState::default())
        .invoke_handler(tauri::generate_handler![
            commands::transport_list,
            commands::transport_open,
            commands::transport_send,
            commands::transport_close,
            commands::bt_scan,
            commands::bt_pair,
            commands::bt_pair_cancel,
            commands::input_start,
            commands::input_stop,
            recording::recording_save,
        ])
        .run(tauri::generate_context!())
}
