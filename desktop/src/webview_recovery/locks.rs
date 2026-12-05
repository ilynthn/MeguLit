// SPDX-License-Identifier: GPL-3.0-or-later
use std::{fs, os::windows::{ffi::OsStrExt, fs::OpenOptionsExt}, path::{Path, PathBuf}, ptr};
use windows_sys::Win32::{Foundation::ERROR_MORE_DATA, System::RestartManager::*};

struct Session(u32);
impl Drop for Session {
    fn drop(&mut self) { unsafe { RmEndSession(self.0); } }
}

// Read-only Restart Manager inventory. It can identify a scanner or another program
// which has no --user-data-dir argument at all. Never ask it to shut anything down.
fn lockers(files: &[PathBuf]) -> Result<Vec<u32>, u32> {
    if files.is_empty() { return Ok(Vec::new()); }
    let mut session = 0;
    let mut key = [0u16; CCH_RM_SESSION_KEY as usize + 1];
    unsafe {
        let status = RmStartSession(&mut session, 0, key.as_mut_ptr());
        if status != 0 { return Err(status); }
        let session = Session(session);
        let names: Vec<Vec<u16>> = files.iter().map(|f| f.as_os_str().encode_wide().chain(Some(0)).collect()).collect();
        let pointers: Vec<_> = names.iter().map(|n| n.as_ptr()).collect();
        let status = RmRegisterResources(session.0, pointers.len() as u32, pointers.as_ptr(), 0, ptr::null(), 0, ptr::null());
        if status != 0 { return Err(status); }
        let (mut needed, mut count, mut reason) = (0, 0, 0);
        let mut rows = Vec::<RM_PROCESS_INFO>::new();
        loop {
            let out = if rows.is_empty() { ptr::null_mut() } else { rows.as_mut_ptr() };
            let status = RmGetList(session.0, &mut needed, &mut count, out, &mut reason);
            if status == 0 { return Ok(rows[..count as usize].iter().map(|r| r.Process.dwProcessId).collect()); }
            if status != ERROR_MORE_DATA || needed <= rows.len() as u32 { return Err(status); }
            rows.resize_with(needed as usize, Default::default);
            count = needed;
        }
    }
}

pub(super) fn inspect(profile: &Path) -> Vec<u32> {
    let mut files = Vec::new();
    let mut states = Vec::new();
    for dir in ["", "EBWebView"] {
        for name in ["lockfile", "SingletonLock", "SingletonCookie", "SingletonSocket"] {
            let rel = Path::new(dir).join(name);
            let path = profile.join(&rel);
            let state = match fs::symlink_metadata(&path) {
                Ok(meta) if meta.is_file() => {
                    files.push(path.clone());
                    match fs::OpenOptions::new().read(true).share_mode(0).open(path) {
                        Ok(_) => "available".into(),
                        Err(e) => format!("win32-{}", e.raw_os_error().unwrap_or(0)),
                    }
                }
                Ok(_) => "non-file".into(),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => "absent".into(),
                Err(e) => format!("win32-{}", e.raw_os_error().unwrap_or(0)),
            };
            states.push(format!("{}={state}", rel.display()));
        }
    }
    crate::yui::write_detail("~webview-locks", &states.join(" "));
    match lockers(&files) {
        Ok(ids) => {
            crate::yui::write_detail("~webview-lock-pids", &format!("{ids:?}"));
            ids
        }
        Err(status) => {
            crate::yui::write_detail("~webview-lock-pids", &format!("unavailable win32-{status}"));
            Vec::new()
        }
    }
}
