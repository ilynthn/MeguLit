// SPDX-License-Identifier: GPL-3.0-or-later
/* 12-06 feedback (extracted release, 0x800700AA on cache/webview-profile-admin and on its fallback): an elevated host does
   not share its token with WebView2. The browser runs with the desktop shell's standard token (an elevated host on a
   separate test desktop got explorer.exe as its browser's parent), so that account must be able to write the user data
   folder. services/elevation.cjs locks cache for Users, and an elevated host creates every new profile and fallback
   there. The host decides which folder WebView2 opens, so it also makes sure the browser's account can write it. */
use std::{ffi::c_void, os::windows::ffi::OsStrExt, path::Path, ptr::null_mut};
use windows_sys::Win32::{
    Foundation::{CloseHandle, LocalFree, HANDLE},
    Security::{Authorization::*, *},
    System::{RemoteDesktop::ProcessIdToSessionId, Threading::*},
    UI::WindowsAndMessaging::{GetShellWindow, GetWindowThreadProcessId},
};

struct Token(HANDLE);
impl Drop for Token { fn drop(&mut self) { unsafe { CloseHandle(self.0); } } }

/* Read, write, execute and delete: icacls (M) */
const MODIFY: u32 = 0x1301BF;
const FILES: GENERIC_MAPPING = GENERIC_MAPPING { GenericRead: 0x120089, GenericWrite: 0x120116, GenericExecute: 0x1200A0, GenericAll: 0x1F01FF };
/* What the browser needs in EBWebView: create files and folders */
const CREATE_ENTRIES: u32 = 0x2 | 0x4;

pub struct BrowserUser { token: Token, user: Vec<u64>, pub sid: String, pub source: &'static str }

fn wide(path: &Path) -> Vec<u16> { path.as_os_str().encode_wide().chain(Some(0)).collect() }

fn sid_text(sid: PSID) -> String {
    let mut text = null_mut();
    if unsafe { ConvertSidToStringSidW(sid, &mut text) } == 0 { return "unknown".into(); }
    let mut len = 0;
    while unsafe { *text.add(len) } != 0 { len += 1; }
    let out = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(text, len) });
    unsafe { LocalFree(text.cast()); }
    out
}

fn open_token(process: HANDLE) -> Option<Token> {
    let mut token = null_mut();
    (unsafe { OpenProcessToken(process, TOKEN_QUERY | TOKEN_DUPLICATE, &mut token) } != 0).then_some(Token(token))
}

fn session(pid: u32) -> Option<u32> {
    let mut id = 0;
    (unsafe { ProcessIdToSessionId(pid, &mut id) } != 0).then_some(id)
}

/* The shell window of this desktop; a separate desktop has none, and WebView2 then still reaches this session's explorer */
fn shell_pid() -> Option<u32> {
    let window = unsafe { GetShellWindow() };
    let mut pid = 0;
    if !window.is_null() && unsafe { GetWindowThreadProcessId(window, &mut pid) } != 0 && pid != 0 { return Some(pid); }
    let own = session(std::process::id())?;
    crate::single_instance::processes().into_iter()
        .find(|(pid, name)| name.eq_ignore_ascii_case("explorer.exe") && session(*pid) == Some(own)).map(|(pid, _)| pid)
}

fn shell_token() -> Option<Token> {
    let pid = shell_pid()?;
    let process = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
    if process.is_null() { return None; }
    let token = open_token(process);
    unsafe { CloseHandle(process); }
    token
}

/* The account WebView2 runs as: the desktop shell's user under an elevated host, otherwise the host's own */
pub fn browser_user(elevated: bool) -> Option<BrowserUser> {
    let (token, source) = match elevated.then(shell_token).flatten() {
        Some(token) => (token, "shell"),
        None => (open_token(unsafe { GetCurrentProcess() })?, "host"),
    };
    let mut size = 0;
    unsafe { GetTokenInformation(token.0, TokenUser, null_mut(), 0, &mut size); }
    let mut user = vec![0u64; (size as usize).div_ceil(8).max(1)];
    if unsafe { GetTokenInformation(token.0, TokenUser, user.as_mut_ptr().cast(), size, &mut size) } == 0 { return None; }
    let mut found = BrowserUser { token, user, sid: String::new(), source };
    found.sid = sid_text(found.psid());
    Some(found)
}

impl BrowserUser {
    fn psid(&self) -> PSID { unsafe { (*self.user.as_ptr().cast::<TOKEN_USER>()).User.Sid } }

    fn can_create(&self, dir: &Path) -> Result<bool, u32> {
        let info = OWNER_SECURITY_INFORMATION | GROUP_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION;
        let mut descriptor = null_mut();
        let status = unsafe { GetNamedSecurityInfoW(wide(dir).as_ptr(), SE_FILE_OBJECT, info, null_mut(), null_mut(), null_mut(), null_mut(), &mut descriptor) };
        if status != 0 { return Err(status); }
        let mut identity = null_mut();
        let result = if unsafe { DuplicateToken(self.token.0, SecurityIdentification, &mut identity) } == 0 {
            Err(std::io::Error::last_os_error().raw_os_error().unwrap_or(0) as u32)
        } else {
            let identity = Token(identity);
            let (mut privileges, mut length) = ([0u64; 32], 256u32);
            let (mut granted, mut allowed) = (0u32, 0);
            if unsafe { AccessCheck(descriptor, identity.0, CREATE_ENTRIES, &FILES, privileges.as_mut_ptr().cast(), &mut length, &mut granted, &mut allowed) } == 0 {
                Err(std::io::Error::last_os_error().raw_os_error().unwrap_or(0) as u32)
            } else { Ok(allowed != 0) }
        };
        unsafe { LocalFree(descriptor); }
        result
    }

    /* Modify for this account, inherited by everything the browser creates below */
    fn grant(&self, dir: &Path) -> u32 {
        let name = wide(dir);
        let (mut dacl, mut descriptor) = (null_mut(), null_mut());
        let status = unsafe { GetNamedSecurityInfoW(name.as_ptr(), SE_FILE_OBJECT, DACL_SECURITY_INFORMATION, null_mut(), null_mut(), &mut dacl, null_mut(), &mut descriptor) };
        if status != 0 { return status; }
        let entry = EXPLICIT_ACCESS_W {
            grfAccessPermissions: MODIFY, grfAccessMode: GRANT_ACCESS, grfInheritance: OBJECT_INHERIT_ACE | CONTAINER_INHERIT_ACE,
            Trustee: TRUSTEE_W { pMultipleTrustee: null_mut(), MultipleTrusteeOperation: NO_MULTIPLE_TRUSTEE, TrusteeForm: TRUSTEE_IS_SID,
                TrusteeType: TRUSTEE_IS_UNKNOWN, ptstrName: self.psid().cast() },
        };
        let mut updated = null_mut();
        let mut status = unsafe { SetEntriesInAclW(1, &entry, dacl, &mut updated) };
        if status == 0 {
            status = unsafe { SetNamedSecurityInfoW(name.as_ptr(), SE_FILE_OBJECT, DACL_SECURITY_INFORMATION, null_mut(), null_mut(), updated, null_mut()) };
            unsafe { LocalFree(updated.cast()); }
        }
        unsafe { LocalFree(descriptor); }
        status
    }

    /* Before WebView2 opens `profile`: let this account create its files there. The journal gets the account's SID and the
       folder's owner and access entries, never names or absolute paths. Executables elsewhere in the installation keep
       their access. */
    pub fn open_profile(&self, root: &Path, profile: &Path) {
        let folder = profile.join("EBWebView");
        let access = match self.can_create(&folder) {
            Ok(true) => "ok".to_string(),
            Ok(false) => match self.grant(profile) {
                0 if self.can_create(&folder) == Ok(true) => "granted".into(),
                0 => "granted-still-denied".into(),
                code => format!("grant-failed-win32-{code}"),
            },
            Err(code) => format!("check-failed-win32-{code}"),
        };
        crate::yui::write_detail("~webview-acl", &format!("dir={} sids={}({}) access={access} {}",
            crate::webview_recovery::label(root, profile), self.sid, self.source, summary(profile)));
    }
}

fn rights(mask: u32) -> String {
    match mask {
        0x1F01FF | 0x10000000 => "F".into(),
        0x1301BF => "M".into(),
        0x1200A9 | 0xA0000000 => "RX".into(),
        0x120089 => "R".into(),
        _ => format!("0x{mask:X}"),
    }
}

/* owner=<SID> acl=<SID>:<A|D>:<rights>[(I)][(IO)],... */
fn summary(dir: &Path) -> String {
    let (mut owner, mut dacl, mut descriptor) = (null_mut(), null_mut::<ACL>(), null_mut());
    let status = unsafe { GetNamedSecurityInfoW(wide(dir).as_ptr(), SE_FILE_OBJECT, OWNER_SECURITY_INFORMATION | DACL_SECURITY_INFORMATION,
        &mut owner, null_mut(), &mut dacl, null_mut(), &mut descriptor) };
    if status != 0 { return format!("acl=unreadable-win32-{status}"); }
    let mut size = ACL_SIZE_INFORMATION { AceCount: 0, AclBytesInUse: 0, AclBytesFree: 0 };
    let mut entries = Vec::new();
    if !dacl.is_null() && unsafe { GetAclInformation(dacl, (&mut size as *mut ACL_SIZE_INFORMATION).cast(), std::mem::size_of::<ACL_SIZE_INFORMATION>() as u32, AclSizeInformation) } != 0 {
        for index in 0..size.AceCount {
            let mut ace: *mut c_void = null_mut();
            if unsafe { GetAce(dacl, index, &mut ace) } == 0 { continue; }
            let ace = unsafe { &*ace.cast::<ACCESS_ALLOWED_ACE>() };
            // Allowed (0) and denied (1) entries share this layout; object and callback entries are only counted
            let kind = match ace.Header.AceType { 0 => "A", 1 => "D", other => { entries.push(format!("type-{other}")); continue; } };
            let flags = u32::from(ace.Header.AceFlags);
            entries.push(format!("{}:{kind}:{}{}{}", sid_text((&ace.SidStart as *const u32).cast_mut().cast()), rights(ace.Mask),
                if flags & INHERITED_ACE != 0 { "(I)" } else { "" }, if flags & INHERIT_ONLY_ACE != 0 { "(IO)" } else { "" }));
        }
    }
    let line = format!("owner={} acl={}", sid_text(owner), if dacl.is_null() { "null".into() } else { entries.join(",") });
    unsafe { LocalFree(descriptor); }
    line
}
