//! Monotonic clock used to timestamp reports.

use std::time::Instant;

/// A monotonic clock in microseconds. Tests use a virtual clock.
pub trait MonotonicClock {
    /// Microseconds since an arbitrary, fixed origin. Never decreases.
    fn now_us(&self) -> u64;
}

/// The system monotonic clock, with its origin at construction.
#[derive(Debug, Clone, Copy)]
pub struct StdClock {
    origin: Instant,
}

impl StdClock {
    /// A clock whose origin is now.
    #[must_use]
    pub fn new() -> Self {
        Self {
            origin: Instant::now(),
        }
    }

    /// A clock with the given origin, so several devices share one time base.
    #[must_use]
    pub fn with_origin(origin: Instant) -> Self {
        Self { origin }
    }
}

impl Default for StdClock {
    fn default() -> Self {
        Self::new()
    }
}

impl MonotonicClock for StdClock {
    fn now_us(&self) -> u64 {
        u64::try_from(self.origin.elapsed().as_micros()).unwrap_or(u64::MAX)
    }
}

#[cfg(test)]
mod tests {
    use super::{MonotonicClock, StdClock};
    use std::time::{Duration, Instant};

    #[test]
    fn std_clock_counts_from_its_origin() {
        let origin = Instant::now().checked_sub(Duration::from_millis(5));
        let Some(origin) = origin else { return };
        let clock = StdClock::with_origin(origin);
        let first = clock.now_us();
        assert!(first >= 5_000);
        assert!(clock.now_us() >= first);
        assert!(StdClock::default().now_us() < 60_000_000);
    }
}
