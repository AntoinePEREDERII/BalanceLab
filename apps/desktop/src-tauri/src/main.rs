//! Entry point of the BalanceLab desktop app.

// No console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() -> std::process::ExitCode {
    match balancelab_desktop::run() {
        Ok(()) => std::process::ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("BalanceLab could not start: {error}");
            std::process::ExitCode::FAILURE
        }
    }
}
