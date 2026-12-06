// SPDX-License-Identifier: GPL-3.0-or-later
use serde::Deserialize;
mod locks;
use std::{
    ffi::OsString,
    io,
    os::windows::{ffi::OsStringExt, fs::OpenOptionsExt, io::{AsRawHandle, FromRawHandle, OwnedHandle}, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
};
use windows_sys::Win32::{
    Foundation::{LocalFree, ERROR_INVALID_PARAMETER, FILETIME, WAIT_OBJECT_0},
    System::Threading::*,
    UI::Shell::CommandLineToArgvW,
};

const BUSY: u32 = 0x800700AA;

pub fn hresult(error: &tauri::Error) -> Option<u32> {
    if let tauri::Error::Io(error) = error {
        return error.raw_os_error().map(|n| if n > 0 { 0x80070000 | (n as u32 & 0xffff) } else { n as u32 });
    }
    let tauri::Error::Runtime(tauri_runtime::Error::CreateWebview(cause)) = error else { return None };
    match cause.downcast_ref::<wry::Error>()? {
        wry::Error::WebView2Error(webview2_com::Error::WindowsError(e)) => Some(e.code().0 as u32),
        _ => None,
    }
}

// Only invoked after creation fails. CIM's creation time has microsecond precision.
#[derive(Deserialize)]
struct Browser { pid: u32, parent: u32, created: u64, name: String, command: Option<String> }

fn processes(lockers: &[u32]) -> Option<Vec<Browser>> {
    let shell = PathBuf::from(std::env::var_os("SystemRoot")?).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let query = r#"$ErrorActionPreference='Stop'
$env:PSModulePath=Join-Path $PSHOME Modules
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$found=@(Get-CimInstance Win32_Process -Filter $env:MEGULIT_PROCESS_FILTER | ForEach-Object {
    @{pid=$_.ProcessId;parent=$_.ParentProcessId;created=$_.CreationDate.ToUniversalTime().ToFileTimeUtc();command=$_.CommandLine;name=$_.Name}
})
ConvertTo-Json -Compress -InputObject $found"#;
    let mut filter = String::from("Name='msedgewebview2.exe' OR Name='MicrosoftEdgeUpdate.exe'");
    for pid in lockers { filter.push_str(&format!(" OR ProcessId={pid}")); }
    let result = Command::new(shell).env("MEGULIT_PROCESS_FILTER", filter).args(["-NoProfile", "-NonInteractive", "-Command", query])
        .creation_flags(0x08000000).output().ok()?;
    if !result.status.success() { return None; }
    serde_json::from_slice(&result.stdout).ok()
}

fn arguments(command: &str) -> Vec<OsString> {
    let wide: Vec<_> = command.encode_utf16().chain(Some(0)).collect();
    let mut count = 0;
    unsafe {
        let argv = CommandLineToArgvW(wide.as_ptr(), &mut count);
        if argv.is_null() { return Vec::new(); }
        let args = std::slice::from_raw_parts(argv, count as usize).iter().skip(1).map(|&p| {
            let mut len = 0;
            while *p.add(len) != 0 { len += 1; }
            OsString::from_wide(std::slice::from_raw_parts(p, len))
        }).collect();
        LocalFree(argv.cast());
        args
    }
}

fn unique<'a>(args: &'a [OsString], prefix: &str) -> Option<&'a str> {
    let mut values = args.iter().filter_map(|s| s.to_str()?.strip_prefix(prefix));
    let first = values.next()?;
    values.next().is_none().then_some(first)
}

fn profile_argument<'a>(args: &'a [OsString], profile: &Path) -> Option<&'a Path> {
    let dir = Path::new(unique(args, "--user-data-dir=")?);
    (crate::single_instance::same_path(dir, profile) ||
        crate::single_instance::same_path(dir, &profile.join("EBWebView"))).then_some(dir)
}

fn matches_browser(command: &str, profile: &Path, host: &str) -> bool {
    let args = arguments(command);
    profile_argument(&args, profile).is_some()
        && args.iter().any(|a| a == "--embedded-browser-webview=1")
        && !args.iter().any(|a| a.to_str().is_some_and(|s| s.starts_with("--type=")))
        && unique(&args, "--webview-exe-name=").is_some_and(|s| s.eq_ignore_ascii_case(host))
}

fn process(pid: u32, access: u32) -> io::Result<OwnedHandle> {
    let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE | access, 0, pid) };
    if h.is_null() { Err(io::Error::last_os_error()) } else { Ok(unsafe { OwnedHandle::from_raw_handle(h) }) }
}

fn started(process: &OwnedHandle) -> Option<u64> {
    let mut times = [FILETIME::default(); 4];
    let [birth, exit, kernel, user] = &mut times;
    if unsafe { GetProcessTimes(process.as_raw_handle(), birth, exit, kernel, user) } == 0 { return None; }
    Some((u64::from(birth.dwHighDateTime) << 32) | u64::from(birth.dwLowDateTime))
}

enum Owner { Orphan, Current, Running(u32), Unknown }

fn owner(browser: &Browser, exe: &Path) -> Owner {
    if browser.parent == 0 { return Owner::Unknown; }
    match process(browser.parent, 0) {
        Err(e) if e.raw_os_error() == Some(ERROR_INVALID_PARAMETER as i32) => Owner::Orphan,
        Ok(parent) => {
            if started(&parent).is_some_and(|t| t / 10 > browser.created / 10)
                || unsafe { WaitForSingleObject(parent.as_raw_handle(), 0) } == WAIT_OBJECT_0 {
                return Owner::Orphan;
            }
            if browser.parent == std::process::id() { return Owner::Current; }
            if crate::single_instance::image_of(browser.parent)
                .is_some_and(|image| crate::single_instance::same_path(&image, exe)) {
                return Owner::Running(browser.parent);
            }
            Owner::Unknown
        }
        _ => Owner::Unknown,
    }
}

pub enum Recovery { Retry, Fresh, Forwarded, Failed }

fn fallback_dir(base: &Path) -> PathBuf { base.with_file_name("webview-recovery") }
fn slot(base: &Path, n: u32) -> PathBuf {
    fallback_dir(base).join(format!("{}-{n}", base.file_name().unwrap().to_string_lossy()))
}

fn selected_slot(base: &Path) -> Option<PathBuf> {
    std::fs::read_to_string(base.with_extension("active-profile")).ok()
        .and_then(|s| s.parse::<u32>().ok()).filter(|&n| n > 0)
        .map(|n| slot(base, n)).filter(|p| p.is_dir())
}

// elevation.cjs protects cache (it holds update packages) but grants the interactive
// user Modify on data. An elevated host may create directories that its browser cannot use.
fn data_base(base: &Path) -> PathBuf {
    let install = base.parent().and_then(Path::parent).expect("profile under installation cache");
    install.join("data/cache").join(base.file_name().expect("named profile"))
}

pub fn active_profile(base: &Path) -> PathBuf {
    selected_slot(&data_base(base)).or_else(|| selected_slot(base)).unwrap_or_else(|| base.to_owned())
}

fn reserve_slot(base: &Path) -> io::Result<(u32, PathBuf)> {
    std::fs::create_dir_all(fallback_dir(base))?;
    for n in 1..=u32::MAX {
        let path = slot(base, n);
        match std::fs::create_dir(&path) {
            Ok(()) => return Ok((n, path)),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(io::Error::other("No available WebView profile directory"))
}

// CREATE_NEW never opens an existing file. Closing the handle removes only our probe,
// and tests the create/delete access needed for a transient browser lock file.
fn probe_file(dir: &Path) -> io::Result<()> {
    use std::sync::atomic::{AtomicU32, Ordering};
    static NEXT: AtomicU32 = AtomicU32::new(0);
    const FILE_FLAG_DELETE_ON_CLOSE: u32 = 0x04000000;
    let name = format!(".megulit-probe-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed));
    std::fs::OpenOptions::new().write(true).create_new(true).share_mode(0)
        .custom_flags(FILE_FLAG_DELETE_ON_CLOSE).open(dir.join(name)).map(drop)
}

pub enum Selection { Legacy(u32), Data(u32) }

pub fn reserve_profile(base: &Path) -> io::Result<(Selection, PathBuf)> {
    match reserve_slot(&data_base(base)) {
        Ok((n, path)) => Ok((Selection::Data(n), path)),
        Err(error) => {
            crate::yui::write_detail("~webview-fallback-failed", &format!("reserve-data win32-{}", error.raw_os_error().unwrap_or(0)));
            let (n, path) = reserve_slot(base)?;
            Ok((Selection::Legacy(n), path))
        }
    }
}

pub fn remember_profile(base: &Path, selection: Selection) -> io::Result<()> {
    match selection {
        Selection::Data(n) => write_selection(&data_base(base), n),
        Selection::Legacy(n) => {
            write_selection(base, n)?;
            // The preferred store could be read-only. Only invalidate a receipt if it exists.
            let prior = data_base(base).with_extension("active-profile");
            if prior.is_file() { std::fs::remove_file(prior)?; }
            Ok(())
        }
    }
}

fn write_selection(base: &Path, n: u32) -> io::Result<()> {
    use std::io::Write;
    let tmp = base.with_extension(format!("active-profile-{}-{n}.tmp", std::process::id()));
    let mut file = std::fs::File::create_new(&tmp)?;
    write!(file, "{n}")?;
    drop(file);
    std::fs::rename(tmp, base.with_extension("active-profile"))
}

pub fn label(root: &Path, path: &Path) -> String {
    path.strip_prefix(root).ok().map(|p| p.to_string_lossy().replace('\\', "/")).unwrap_or_else(|| "<profile>".into())
}

#[test]
fn match_only_the_browser_for_the_exact_profile_and_host() {
    let cache = std::env::temp_dir().join("WebView profile tests");
    for elevated in [true, false] {
        for name in ["webview-profile", "smoke-profile", "moji-web-profile", "kanji-go-profile"] {
            let profile = crate::browser_profile(&cache, name, elevated);
            let args = format!(r#"browser.exe --embedded-browser-webview=1 --webview-exe-name=MeguLit.exe --user-data-dir="{}\EBWebView""#, profile.display());
            let matches = |args: &str| matches_browser(args, &profile, "megulit.exe");
            assert!(matches(&args));
            assert!(!matches(&args.replace("EBWebView", "EBWebView-copy")));
            assert!(!matches(&args.replace("MeguLit.exe", "Other.exe")));
            assert!(!matches(&format!("{args} --type=renderer")));
            assert!(!matches(&format!("{args} --user-data-dir=other")));
        }
    }
}

// Only sample processes using this UDF or holding one of its lock files. Journal paths are
// relative to this installation. The full command line can contain account and debugging data.
fn inventory(error: &tauri::Error, root: &Path, profile: &Path) -> Option<Vec<Browser>> {
    let code = hresult(error).map(|c| format!("0x{c:08X}")).unwrap_or_else(|| "unknown".into());
    let version = tauri::webview_version().unwrap_or_else(|_| "unknown".into());
    let probe = probe_file(&profile.join("EBWebView"))
        .map(|_| String::from("ok")).unwrap_or_else(|e| format!("win32-{}", e.raw_os_error().unwrap_or(0)));
    let source = match error {
        tauri::Error::Io(_) => "host-io",
        tauri::Error::Runtime(tauri_runtime::Error::CreateWebview(_)) => "webview-create",
        _ => "other",
    };
    crate::yui::write_detail("~webview-profile-error", &format!(
        "{code} dir={} runtime={version} extra-args={} source={source} absolute={} host-file-probe={probe} runtime-override={} elevation-task-receipt={}", label(root, profile),
        std::env::var_os("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").is_some(), profile.is_absolute(),
        std::env::var_os("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER").is_some(), root.join("elevated-task.json").is_file()));
    let locked = locks::inspect(profile);
    let Some(rows) = processes(&locked) else {
        crate::yui::write_detail("~webview-profile-process", "inventory unavailable");
        return None;
    };
    let mut seen = false;
    let browsers = rows.iter().filter(|r| r.name.eq_ignore_ascii_case("msedgewebview2.exe"));
    crate::yui::write_detail("~webview-process-snapshot", &format!("browser-rows={} unreadable-command={} edgeupdate-rows={}",
        browsers.clone().count(), browsers.filter(|r| r.command.as_deref().unwrap_or("").is_empty()).count(),
        rows.iter().filter(|r| r.name.eq_ignore_ascii_case("MicrosoftEdgeUpdate.exe")).count()));
    for row in &rows {
        let args = arguments(row.command.as_deref().unwrap_or(""));
        let path = profile_argument(&args, profile);
        if path.is_none() && !locked.contains(&row.pid) { continue; }
        let dir = path.map(|p| if crate::single_instance::same_path(p, profile) {
            label(root, profile)
        } else { label(root, &profile.join("EBWebView")) }).unwrap_or_else(|| "not-matched".into());
        crate::yui::write_detail("~webview-profile-process", &format!(
            "{} pid={} parent={} user-data-dir={dir} lock-holder={}", row.name, row.pid, row.parent, locked.contains(&row.pid)));
        seen = true;
    }
    if !seen { crate::yui::write_detail("~webview-profile-process", "no matching process observed"); }
    Some(rows)
}

pub fn diagnose(error: &tauri::Error, root: &Path, profile: &Path) {
    let _ = inventory(error, root, profile);
}

fn forward(root: &Path, pid: u32) -> Recovery {
    if crate::single_instance::activate_owner(root, pid) { Recovery::Forwarded } else { Recovery::Failed }
}

pub fn recover(error: &tauri::Error, root: &Path, profile: &Path, allow_cleanup: bool) -> Recovery {
    let rows = inventory(error, root, profile);
    let Ok(exe) = std::env::current_exe() else { return Recovery::Failed };
    let Some(name) = exe.file_name().and_then(|s| s.to_str()) else { return Recovery::Failed };
    // Parentage alone cannot tell us whether a second MeguLit still shares the browser.
    match crate::single_instance::checked_recorded_host(root, &exe) {
        Ok(Some(pid)) => return forward(root, pid),
        Err(_) => {
            crate::yui::write_detail("~webview-profile-owner", "registered host unverifiable");
            return Recovery::Failed;
        }
        Ok(None) => {}
    }
    let Some(rows) = rows else { return Recovery::Failed };
    let mut orphan = None;
    let mut count = 0;
    for row in &rows {
        if !row.name.eq_ignore_ascii_case("msedgewebview2.exe")
            || !matches_browser(row.command.as_deref().unwrap_or(""), profile, name) { continue; }
        count += 1;
        match owner(row, &exe) {
            Owner::Running(pid) => return forward(root, pid),
            Owner::Unknown => return Recovery::Failed,
            Owner::Current => {}
            Owner::Orphan => orphan = Some(row),
        }
    }
    let Some(code) = hresult(error) else { return Recovery::Failed };
    if let Some(browser) = orphan.filter(|_| allow_cleanup && count == 1 && code == BUSY) {
        if let Ok(handle) = process(browser.pid, PROCESS_TERMINATE) {
            if started(&handle).map(|t| t / 10) == Some(browser.created / 10) {
                let h = handle.as_raw_handle();
                if unsafe { TerminateProcess(h, 1) != 0 && WaitForSingleObject(h, u32::MAX) == WAIT_OBJECT_0 } {
                    return Recovery::Retry;
                }
            }
        }
    }
    // The original UDF is preserved even when it is unwritable or corrupt. A new directory
    // also lets a controller use different environment options/runtime from a foreign browser.
    Recovery::Fresh
}
