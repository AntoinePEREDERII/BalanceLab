//! Errors returned to the UI. Serialised as `NativeError` in `apps/desktop/src/native.ts`.

use serde::Serialize;

/// Error returned by every native command. Serialised with `kind` as the tag.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum NativeError {
    /// The command exists but has no implementation yet.
    NotImplemented {
        /// Name of the command, as the UI calls it.
        command: &'static str,
        /// Human-readable explanation, in English.
        message: String,
    },
}

impl NativeError {
    /// Builds the error for a command that is declared but not implemented.
    #[must_use]
    pub fn not_implemented(command: &'static str) -> Self {
        Self::NotImplemented {
            command,
            message: format!("{command} is not implemented yet"),
        }
    }
}

impl std::fmt::Display for NativeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotImplemented { message, .. } => f.write_str(message),
        }
    }
}

impl std::error::Error for NativeError {}
