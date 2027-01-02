// SPDX-License-Identifier: GPL-3.0-or-later
// How the setup window ended (setup/setup-runtime.ps1 Get-SetupExitCode). A window the user closed, or one that installed into
// another folder, used to count as "the runtime is unavailable" and was reported as a failed start (#3076, #2007).
// Stands alone: validation/setup-outcome.test.cjs builds it with rustc.
#[derive(Debug, PartialEq)]
pub enum Setup {
    /// The runtime is there: go on starting.
    Ready,
    /// The user closed the window, or the program now runs from the folder they chose. Nothing failed.
    Left,
    /// Setup did not get the runtime in place; the reason is for this PC's own log.
    Failed(String),
}

pub fn outcome(code: Option<i32>, ready: bool) -> Setup {
    match code {
        Some(0) if ready => Setup::Ready,
        Some(0) => Setup::Failed("files missing after setup".into()),
        Some(2 | 3) => Setup::Left,
        Some(code) => Setup::Failed(format!("setup exit {code}")),
        None => Setup::Failed("setup exit unknown".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closing_the_setup_window_is_not_a_failed_start() {
        assert_eq!(outcome(Some(2), false), Setup::Left);
        assert_eq!(outcome(Some(3), false), Setup::Left);
    }

    #[test]
    fn a_setup_that_did_not_work_still_is_one() {
        assert_eq!(outcome(Some(0), true), Setup::Ready);
        for (code, ready) in [(Some(0), false), (Some(1), false), (Some(1), true), (Some(-1), false), (None, false)] {
            assert!(matches!(outcome(code, ready), Setup::Failed(_)), "{code:?} {ready}");
        }
    }
}
