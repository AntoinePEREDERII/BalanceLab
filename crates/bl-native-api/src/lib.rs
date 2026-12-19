//! Local WebSocket API on 127.0.0.1 for external games (spec §6.5).
//!
//! Stub created by the monorepo bootstrap (issue #1). Logic stays in TypeScript;
//! this crate only gives the TypeScript stack access to the operating system.

/// Name of this crate, as Cargo knows it.
pub const CRATE_NAME: &str = env!("CARGO_PKG_NAME");

#[cfg(test)]
mod tests {
    use super::CRATE_NAME;

    #[test]
    fn crate_name_is_set() {
        assert_eq!(CRATE_NAME, "bl-native-api");
    }
}
