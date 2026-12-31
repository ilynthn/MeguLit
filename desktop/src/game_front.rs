// SPDX-License-Identifier: GPL-3.0-or-later
//! A started game's window comes to the front (2026-12-25, cloud runs: now and then it opened behind MeguLit's main window). The game is
//! no child of this process: the service starts it, often through a locale helper, and Windows lets only the program in front, or one it
//! gave that right to, put a window there. After the click on Start that is MeguLit itself, so this process hands the front on.
use std::ffi::c_void;
use windows_sys::Win32::UI::WindowsAndMessaging::{AllowSetForegroundWindow, EnumWindows, GetForegroundWindow, GetWindow, GetWindowLongW,
    GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible, SetForegroundWindow, ASFW_ANY, GWL_EXSTYLE, GW_OWNER, WS_EX_TOOLWINDOW};

/// Buttons that open a folder, a web page or Steam (core/explorer.cjs). As administrator the desktop's Explorer opens them, asked by a
/// hidden helper of the service that has no right to the front: the folder opened behind MeguLit, 4 of 4 times (2026-12-31).
pub fn opens(request: &serde_json::Value) -> bool {
    match request["action"].as_str().unwrap_or("") {
        "charts_open" | "daily_open" | "diagnostics_reveal" | "engine_wiki_open" | "jp_import_reveal" | "jp_restore_steam"
        | "library_open_directory" | "logs_export_reveal" | "novel_reveal_file" | "open_source" | "remote_game_open_directory"
        | "seed_producer_open" => true,
        "cn_guide_fix" => request["kind"] == "reveal",
        "novel_download_settings" => request["operation"] == "open",
        _ => false,
    }
}

/// Before the start: the game (or what a button opens) may take the front by itself. The right ends with the player's next click or key
/// (see `hand_over`).
pub fn allow() { unsafe { AllowSetForegroundWindow(ASFW_ANY); } }

fn pid_of(window: *mut c_void) -> u32 { let mut pid = 0; if !window.is_null() { unsafe { GetWindowThreadProcessId(window, &mut pid); } } pid }

/// Only MeguLit's own window gives way (0: nothing is in front). A program the player went to meanwhile stays where it is.
fn gives_way(front: u32, own: u32) -> bool { front == own || front == 0 }

struct Search { pid: u32, best: *mut c_void, area: i64 }
unsafe extern "system" fn visit(window: *mut c_void, search: isize) -> i32 {
    let s = &mut *(search as *mut Search);
    if pid_of(window) != s.pid || IsWindowVisible(window) == 0 || IsIconic(window) != 0 || !GetWindow(window, GW_OWNER).is_null()
        || GetWindowLongW(window, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW != 0 { return 1; }
    let mut r = std::mem::zeroed();
    GetWindowRect(window, &mut r);
    let area = (r.right - r.left) as i64 * (r.bottom - r.top) as i64;
    if area > s.area { s.area = area; s.best = window; }
    1
}

/// The game's window is there: in front of MeguLit with it, if it is not yet.
pub fn hand_over(game: u32) -> bool {
    unsafe {
        if game == 0 || game == std::process::id() || !gives_way(pid_of(GetForegroundWindow()), std::process::id()) { return false; }
        let mut s = Search { pid: game, best: std::ptr::null_mut(), area: 0 };
        EnumWindows(Some(visit), &mut s as *mut Search as isize);
        !s.best.is_null() && SetForegroundWindow(s.best) != 0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_our_own_window_gives_way() {
        assert!(gives_way(7, 7));
        assert!(gives_way(0, 7));
        assert!(!gives_way(9, 7));
    }
    #[test]
    fn only_a_button_that_opens_something_hands_the_front_on() {
        use serde_json::json;
        assert!(opens(&json!({ "action": "library_open_directory", "item": "game:1" })));
        assert!(opens(&json!({ "action": "novel_download_settings", "operation": "open" })));
        assert!(!opens(&json!({ "action": "novel_download_settings", "operation": "save" })));
        assert!(!opens(&json!({ "action": "cn_guide_fix", "kind": "swap" })));
        assert!(!opens(&json!({ "action": "home" })));
        assert!(!opens(&json!({})));
    }
    #[test]
    fn a_game_without_a_window_changes_nothing() { assert!(!hand_over(0)); assert!(!hand_over(std::process::id())); }
}
