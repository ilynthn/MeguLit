// SPDX-License-Identifier: GPL-3.0-or-later
use std::{ffi::{c_char, c_void}, sync::mpsc};
use tauri::Manager;

extern "C" {
    fn megulit_panel_pick(web: *mut c_void, language: *const c_char) -> bool;
    fn megulit_panel_close();
    fn megulit_panel_regions(regions: *const c_char);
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
        let selected = unsafe { megulit_panel_pick(view.inner().cast(), language.as_ptr().cast()) };
        let _ = send.send(selected);
    }).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || recv.recv()).await
        .map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
    Ok(())
}
