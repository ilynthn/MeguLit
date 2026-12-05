// SPDX-License-Identifier: GPL-3.0-or-later
use serde::Deserialize;
use std::{
    ffi::OsString,
    io,
    os::windows::{ffi::OsStringExt, io::{AsRawHandle, FromRawHandle, OwnedHandle}, process::CommandExt},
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
    let tauri::Error::Runtime(tauri_runtime::Error::CreateWebview(cause)) = error else { return None };
    match cause.downcast_ref::<wry::Error>()? {
        wry::Error::WebView2Error(webview2_com::Error::WindowsError(e)) => Some(e.code().0 as u32),
        _ => None,
    }
}

// Only invoked after ERROR_BUSY. Do not log command lines. CIM's creation time has microsecond precision.
#[derive(Deserialize)]
struct Browser { pid: u32, parent: u32, created: u64, command: String }

fn browsers() -> Option<Vec<Browser>> {
    let shell = PathBuf::from(std::env::var_os("SystemRoot")?).join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let query = r#"$ErrorActionPreference='Stop'
$env:PSModulePath=Join-Path $PSHOME Modules
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$found=@(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object CommandLine | ForEach-Object {
    @{pid=$_.ProcessId;parent=$_.ParentProcessId;created=$_.CreationDate.ToUniversalTime().ToFileTimeUtc();command=$_.CommandLine}
})
ConvertTo-Json -Compress -InputObject $found"#;
    let result = Command::new(shell).args(["-NoProfile", "-NonInteractive", "-Command", query])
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

fn matches_browser(command: &str, profile: &Path, host: &str) -> bool {
    let args = arguments(command);
    let args: Vec<_> = args.iter().filter_map(|a| a.to_str()).collect();
    let unique = |prefix: &str| {
        let mut values = args.iter().filter_map(|a| a.strip_prefix(prefix));
        let first = values.next()?;
        values.next().is_none().then_some(first)
    };
    let Some(dir) = unique("--user-data-dir=").map(Path::new) else { return false };
    args.contains(&"--embedded-browser-webview=1")
        && !args.iter().any(|a| a.starts_with("--type="))
        && unique("--webview-exe-name=").is_some_and(|name| name.eq_ignore_ascii_case(host))
        && (crate::single_instance::same_path(dir, profile)
            || crate::single_instance::same_path(dir, &profile.join("EBWebView")))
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

enum Owner { Orphan, Running(u32), Unknown }

fn owner(browser: &Browser, exe: &Path) -> Owner {
    if browser.parent == 0 { return Owner::Unknown; }
    match process(browser.parent, 0) {
        Err(e) if e.raw_os_error() == Some(ERROR_INVALID_PARAMETER as i32) => Owner::Orphan,
        Ok(parent) => {
            if started(&parent).is_some_and(|t| t / 10 > browser.created / 10)
                || unsafe { WaitForSingleObject(parent.as_raw_handle(), 0) } == WAIT_OBJECT_0 {
                return Owner::Orphan;
            }
            if browser.parent != std::process::id() && crate::single_instance::image_of(browser.parent)
                .is_some_and(|image| crate::single_instance::same_path(&image, exe)) {
                return Owner::Running(browser.parent);
            }
            Owner::Unknown
        }
        _ => Owner::Unknown,
    }
}

pub enum Recovery { Retry, Forwarded, Failed }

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

pub fn recover(error: &tauri::Error, root: &Path, profile: &Path) -> Recovery {
    if hresult(error) != Some(BUSY) { return Recovery::Failed; }
    let Ok(exe) = std::env::current_exe() else { return Recovery::Failed };
    let Some(name) = exe.file_name().and_then(|s| s.to_str()) else { return Recovery::Failed };
    let Some(rows) = browsers() else { return Recovery::Failed };
    let mut matches = rows.iter().filter(|b| matches_browser(&b.command, profile, name));
    // Each UDF has one browser process. Ambiguous ownership must leave all candidates alone.
    let Some(browser) = matches.next() else { return Recovery::Failed };
    if matches.next().is_some() { return Recovery::Failed; }
    let Ok(handle) = process(browser.pid, 0) else { return Recovery::Failed };
    if started(&handle).map(|t| t / 10) != Some(browser.created / 10) { return Recovery::Failed; }
    match owner(browser, &exe) {
        Owner::Orphan => {
            // WebView2 can be shared after the original parent has exited.
            if let Some(pid) = crate::single_instance::recorded_host(root, &exe) {
                return if crate::single_instance::activate_owner(root, pid) { Recovery::Forwarded } else { Recovery::Failed };
            }
            // This is the same process object inspected above, even if it exits concurrently.
            let Ok(terminate) = process(browser.pid, PROCESS_TERMINATE) else { return Recovery::Failed };
            if started(&terminate) != started(&handle) { return Recovery::Failed; }
            let h = terminate.as_raw_handle();
            if unsafe { TerminateProcess(h, 1) != 0 && WaitForSingleObject(h, u32::MAX) == WAIT_OBJECT_0 } {
                Recovery::Retry
            } else { Recovery::Failed }
        }
        Owner::Running(pid) if crate::single_instance::activate_owner(root, pid) => Recovery::Forwarded,
        _ => Recovery::Failed,
    }
}
