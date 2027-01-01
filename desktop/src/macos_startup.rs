// SPDX-License-Identifier: GPL-3.0-or-later
// A double click that leads nowhere must say why. Finder shows nothing when a process ends early, and the home window only
// appears once its page reports ready, so every dead end of a start writes a line to ~/Library/Logs/MeguLit/startup.log
// (outside the profile, which may be the very thing that cannot be written) and shows an alert.
use std::{ffi::{c_char, CString}, io::Write, path::PathBuf, sync::atomic::{AtomicBool, Ordering}, time::{Duration, Instant, SystemTime, UNIX_EPOCH}};
use tauri::Manager;

extern "C" {
    fn megulit_startup_alert(kind: i32, detail: *const c_char, log: *const c_char) -> bool;
}
#[derive(Clone, Copy)]
enum Alert { Failed = 0, Outdated = 1, Waiting = 2 }

// The first page of a freshly unpacked app took up to 18 s on the Intel runners.
const PATIENCE: Duration = Duration::from_secs(45);
static ASKING: AtomicBool = AtomicBool::new(false);

// Automated runs have nobody to answer an alert.
fn unattended() -> bool {
    std::env::args().any(|arg| arg.starts_with("--headless") || matches!(arg.as_str(), "--service-self-test" | "--stop-instance" | "--home-window-self-test"))
}

fn log_file() -> Option<PathBuf> {
    Some(PathBuf::from(std::env::var_os("HOME")?).join("Library/Logs/MeguLit/startup.log"))
}

fn record(line: &str) {
    let Some(file) = log_file() else { return };
    let _ = file.parent().map(std::fs::create_dir_all);
    if std::fs::metadata(&file).is_ok_and(|m| m.len() > 256 * 1024) { let _ = std::fs::remove_file(&file); }
    let at = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    if let Ok(mut log) = std::fs::OpenOptions::new().create(true).append(true).open(file) {
        let _ = writeln!(log, "{at} pid={} {}", std::process::id(), line.replace('\n', " "));
    }
}

// True when the user chose to quit. Main thread only.
fn alert(kind: Alert, detail: &str) -> bool {
    let text = |value: &str| CString::new(value.replace('\0', " ")).unwrap_or_default();
    let log = log_file().map(|file| file.to_string_lossy().into_owned()).unwrap_or_default();
    unsafe { megulit_startup_alert(kind as i32, text(detail).as_ptr(), text(&log).as_ptr()) }
}

/// First thing in main(): from here on a start leaves at least one line, and a panic is written down and shown.
pub fn begin() {
    record(&format!("start {} {}", env!("CARGO_PKG_VERSION"), std::env::consts::ARCH));
    std::panic::set_hook(Box::new(|info| panicked(&info.to_string())));
}

/// Also called by the hook main() installs once it knows the profile folder.
pub fn panicked(what: &str) {
    record(&format!("failed {what}"));
    // A panic on another thread does not end the app.
    if std::thread::current().name() == Some("main") && !unattended() { alert(Alert::Failed, what); }
}

pub fn fail(what: &str) -> ! {
    record(&format!("failed {what}"));
    if !unattended() { alert(Alert::Failed, what); }
    std::process::exit(1);
}

pub fn shown() { record("window shown"); }

/// The system WebKit lacks what the pages are built on (yui-init.js): their window would never report ready.
pub fn outdated(app: &tauri::AppHandle) {
    record("failed system WebKit is older than 17");
    if unattended() || ASKING.swap(true, Ordering::SeqCst) { return; }
    let ui = app.clone();
    let _ = app.run_on_main_thread(move || { alert(Alert::Outdated, ""); quit(&ui); });
}

/// A window that has still not appeared is explained, and the user may go on waiting.
pub fn watch(app: &tauri::AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || { std::thread::sleep(PATIENCE); waiting(&app); });
}

fn waiting(app: &tauri::AppHandle) {
    let state = app.state::<crate::DesktopState>();
    if state.main_ready.load(Ordering::SeqCst) || state.exiting.load(Ordering::SeqCst) || ASKING.swap(true, Ordering::SeqCst) { return; }
    record("still no window");
    let ui = app.clone();
    let _ = app.run_on_main_thread(move || {
        let leave = alert(Alert::Waiting, "");
        ASKING.store(false, Ordering::SeqCst);
        if leave { quit(&ui); }
    });
}

fn quit(app: &tauri::AppHandle) {
    app.state::<crate::DesktopState>().exiting.store(true, Ordering::SeqCst);
    app.exit(1);
}

/// macOS keeps one process per app: opening it again from Finder, the Dock or Launchpad starts nothing and only sends this event.
/// A home window that was closed to the menu bar comes back; a start that has not got that far says so.
pub fn reopened(app: &tauri::AppHandle, started: Option<&Instant>) {
    if app.state::<crate::DesktopState>().main_ready.load(Ordering::SeqCst) { crate::reveal(app); }
    else if started.is_some_and(|at| at.elapsed() > Duration::from_secs(20)) { waiting(app); }
}
