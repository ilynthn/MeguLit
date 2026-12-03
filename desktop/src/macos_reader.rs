// SPDX-License-Identifier: GPL-3.0-or-later
use std::{ffi::{c_char, c_void}, sync::mpsc};
use tauri::{Emitter, Manager};
use std::sync::atomic::{AtomicU64, Ordering};
static SOURCE_WATCH: AtomicU64 = AtomicU64::new(0);

extern "C" {
    fn megulit_panel_pick(web: *mut c_void, language: *const c_char) -> bool;
    fn megulit_panel_close();
    fn megulit_panel_regions(regions: *const c_char);
    fn megulit_panel_target() -> u64;
    fn megulit_panel_keys(state: *const c_char);
    fn megulit_permissions(language: *const c_char);
}

pub fn keys(window: &tauri::WebviewWindow, result: &serde_json::Value) {
    if let Ok(state) = std::ffi::CString::new(result.to_string()) {
        let _ = window.run_on_main_thread(move || unsafe { megulit_panel_keys(state.as_ptr()); });
    }
}

pub fn permissions(app: &tauri::AppHandle) {
    let language = app.state::<crate::TrayItems>().language.lock().map(|l| l.clone()).unwrap_or_default();
    if let Ok(language) = std::ffi::CString::new(language) {
        let _ = app.run_on_main_thread(move || unsafe { megulit_permissions(language.as_ptr()); });
    }
}

async fn target(window: &tauri::WebviewWindow) -> Result<u64, String> {
    let (send, recv) = mpsc::channel();
    window.run_on_main_thread(move || { let _ = send.send(unsafe { megulit_panel_target() }); })
        .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || recv.recv()).await
        .map_err(|e| e.to_string())?.map_err(|e| e.to_string())
}

// A producer supplies one known window tuple for this invocation of the app.
// Start only after the WebView subscribed, and never infer a Wine PID from it.
pub fn watch_source(reader: &tauri::WebviewWindow, root: std::path::PathBuf) {
    if std::env::var_os("MEGULIT_READER_SOURCE").is_none() { return; }
    let epoch = SOURCE_WATCH.fetch_add(1, Ordering::SeqCst) + 1;
    let app = reader.app_handle().clone();
    std::thread::spawn(move || {
        let mut last = None;
        while SOURCE_WATCH.load(Ordering::SeqCst) == epoch {
            let reader = app.get_webview_window("reader");
            let bound = reader.as_ref().and_then(|w| tauri::async_runtime::block_on(target(w)).ok()).unwrap_or(0);
            if last != Some(bound) {
                let request = serde_json::json!({"action":"reader_attach",
                    "macTarget":{"owner":bound >> 32,"windowID":bound as u32}});
                if crate::run_service(root.clone(), request).is_err() { break; }
                last = Some(bound);
            }
            if reader.is_none() { break; }
            std::thread::sleep(std::time::Duration::from_millis(350));
        }
    });
}

pub fn deliver_source(app: &tauri::AppHandle, data: &serde_json::Value) {
    let (Some(owner), Some(window_id)) = (data["target"]["owner"].as_u64(), data["target"]["windowID"].as_u64()) else { return; };
    let Some(reader) = app.get_webview_window("reader") else { return; };
    let payload = data["payload"].clone();
    let _ = app.run_on_main_thread(move || {
        let bound = unsafe { megulit_panel_target() };
        if bound != 0 && bound >> 32 == owner && bound as u32 as u64 == window_id {
            let _ = reader.emit_to("reader", "reader-event", payload);
        }
    });
}

pub async fn capture_request(window: &tauri::WebviewWindow, mut request: serde_json::Value)
    -> Result<(serde_json::Value, Option<u64>), String> {
    // Only the native picker supplies capture identity. Discard values sent by a WebView.
    if let Some(message) = request.get_mut("message").and_then(|m| m.as_object_mut()) {
        message.remove("macWindow");
    }
    if window.label() != "reader" || request["action"] != "reader_message" || request["message"]["type"] != "v4" ||
        !matches!(request["message"]["action"].as_str(), Some("gameFrame" | "ankiScreenshot" | "anki")) {
        return Ok((request, None));
    }
    let bound = target(window).await?;
    if bound != 0 {
        request["message"]["macWindow"] = serde_json::json!({"owner": bound >> 32, "id": bound as u32});
    }
    // A card write can already be committed locally; do not decline its acknowledgement after a switch.
    let is_capture = request["message"]["action"] != "anki";
    Ok((request, is_capture.then_some(bound)))
}

pub async fn verify_capture(window: &tauri::WebviewWindow, bound: Option<u64>) -> Result<(), String> {
    if let Some(previous) = bound {
        if target(window).await? != previous { return Err("WINDOW_CHANGED".into()); }
    }
    Ok(())
}

pub fn regions(window: &tauri::WebviewWindow, request: &serde_json::Value) {
    if window.label() != "reader" || request["action"] != "reader_message" ||
        request["message"]["type"] != "galHitRegions" { return; }
    let Some(list) = request["message"]["regions"].as_array() else { return; };
    let regions = if list.len() <= 512 { serde_json::to_string(list).unwrap_or_default() } else { "[]".into() };
    if let Ok(encoded) = std::ffi::CString::new(regions) {
        let _ = window.run_on_main_thread(move || unsafe { megulit_panel_regions(encoded.as_ptr()) });
    }
}

pub async fn open(app: &tauri::AppHandle, choose_window: bool) -> Result<(), String> {
    let reader = match app.get_webview_window("reader") {
        Some(reader) => reader,
        None => {
            let reader = tauri::WebviewWindowBuilder::new(app, "reader", tauri::WebviewUrl::App("reader/index.html".into()))
                .title("MeguLit").visible(false).focused(false).focusable(false)
                .decorations(false).build().map_err(|e| e.to_string())?;
            reader.on_window_event(|event| {
                if matches!(event, tauri::WindowEvent::Destroyed) {
                    unsafe { megulit_panel_close(); }
                }
            });
            reader
        }
    };
    if !choose_window { return Ok(()); }
    let language = app.try_state::<crate::TrayItems>()
        .and_then(|items| items.language.lock().ok().map(|lang| lang.clone()));
    let language: &'static [u8] = match language.as_deref() {
        Some("en") => b"en\0", Some("ja") => b"ja\0", _ => b"zh\0"
    };
    let (send, recv) = mpsc::channel();
    reader.with_webview(move |view| {
        // Tauri dispatches this closure onto the AppKit main thread.
        let before = unsafe { megulit_panel_target() };
        let selected = unsafe { megulit_panel_pick(view.inner().cast(), language.as_ptr().cast()) };
        let changed = selected && before != unsafe { megulit_panel_target() };
        let _ = send.send(changed);
    }).map_err(|e| e.to_string())?;
    let changed = tauri::async_runtime::spawn_blocking(move || recv.recv()).await
        .map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
    if changed {
        let _ = reader.emit_to("reader", "reader-event", serde_json::json!({"hookSource":null,"hookActive":false,"receivedText":false}));
    }
    Ok(())
}
