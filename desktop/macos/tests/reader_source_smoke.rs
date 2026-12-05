// SPDX-License-Identifier: GPL-3.0-or-later
use std::{ffi::c_void, sync::mpsc, time::{Duration, Instant}};
use tauri::Manager;

extern "C" {
    fn megulit_panel_bind(view: *mut c_void, owner: i32, window: u32) -> bool;
    fn megulit_panel_target() -> u64;
}

fn check(app: &tauri::AppHandle) -> Result<(), String> {
    let identity = std::env::var("MEGULIT_TEST_WINDOW").map_err(|e| e.to_string())?;
    let (owner, id) = identity.split_once(':').ok_or("missing test window")?;
    let owner: i32 = owner.parse().map_err(|_| "invalid test owner")?;
    let id: u32 = id.parse().map_err(|_| "invalid test window")?;
    tauri::async_runtime::block_on(crate::macos_reader::open(app, false))?;
    let reader = app.get_webview_window("reader").ok_or("missing reader")?;
    let (send, recv) = mpsc::channel();
    reader.with_webview(move |view| {
        let _ = send.send(unsafe { megulit_panel_bind(view.inner().cast(), owner, id) });
    }).map_err(|e| e.to_string())?;
    if !recv.recv_timeout(Duration::from_secs(10)).map_err(|e| e.to_string())? {
        return Err("fixture window not bound".into());
    }
    let js = r#"(() => {
      const lines = document.querySelectorAll('.megulit-hook-reader .sentence-text');
      const line = lines[0];
      return {ready:window.__MEGULIT_READER_READY__ === true, line:line?.textContent ?? null,
        count:lines.length, width:line?.getBoundingClientRect().width ?? 0, visibility:document.visibilityState,
        host:!!document.querySelector('.megulit-hook-reader'), error:document.querySelector('#reader-status')?.textContent || ''};
    })()"#;
    for (index, expected) in [None, Some("今日は図書館へ行きます。"), Some("明日は海に出かけます。"), None].into_iter().enumerate() {
        let start = Instant::now();
        loop {
            let (send, recv) = mpsc::channel();
            reader.eval_with_callback(js, move |value| { let _ = send.send(value); }).map_err(|e| e.to_string())?;
            // Until WKWebView commits the document, wry queues the script and drops the callback,
            // which closes this channel. That reply reads as "document not there yet".
            let state: serde_json::Value = match recv.recv_timeout(Duration::from_secs(5)) {
                Ok(json) => serde_json::from_str(&json).unwrap_or_default(),
                Err(mpsc::RecvTimeoutError::Disconnected) => serde_json::Value::Null,
                Err(error) => return Err(format!("WKWebView stage {index} gave no reply: {error}")),
            };
            if state["ready"] == true && state["line"].as_str() == expected &&
                state["count"].as_u64() == Some(if expected.is_some() { 1 } else { 0 }) &&
                (expected.is_none() || state["width"].as_f64().unwrap_or(0.0) > 0.0) { break; }
            if start.elapsed() > Duration::from_secs(45) {
                // Name the stage that stopped: the bound game window, the page and the line it holds.
                let bound = unsafe { megulit_panel_target() };
                return Err(format!("WKWebView stage {index} timed out; ready={}, line={}, width={}, host={}, visibility={}, bound={}:{}, status={}",
                    state["ready"], state["line"], state["width"], state["host"], state["visibility"],
                    bound >> 32, bound as u32, state["error"]));
            }
            std::thread::sleep(Duration::from_millis(150));
        }
        println!("WK_RESULT {index}");
    }
    Ok(())
}

pub fn start(app: tauri::AppHandle) {
    std::thread::spawn(move || match check(&app) {
        Ok(()) => app.exit(0),
        Err(error) => { eprintln!("Reader source test: {error}"); app.exit(1); }
    });
}
