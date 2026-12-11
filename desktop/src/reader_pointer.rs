// SPDX-License-Identifier: GPL-3.0-or-later
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};
use webview2_com::{CallDevToolsProtocolMethodCompletedHandler, CoTaskMemPWSTR};

pub fn dispatch(app: &AppHandle, event: &Value) {
    let Some(window) = app.get_webview_window("reader") else { return };
    /* 2026-12-11 a key the bridge typed into the page while the game keeps the keyboard (native/BridgeHotkeys.cs TypeIntoReader):
       the bridge gives the complete Input.dispatchKeyEvent parameters */
    if event["kind"].as_str() == Some("key") {
        if event["key"].is_object() { dispatch_key(app, &window, event["key"].to_string()); }
        return;
    }
    let Some(kind @ ("mousePressed" | "mouseReleased" | "mouseMoved" | "mouseWheel" | "wheelHitTest" |
        "lookupDragStart" | "lookupDragMove" | "lookupDragEnd" | "lookupDragCancel")) = event["kind"].as_str() else { return };
    let wheel_id = event["id"].as_i64().filter(|_| kind == "wheelHitTest");
    if kind == "wheelHitTest" && wheel_id.is_none() { return; }
    let lookup_drag_phase = match kind {
        "lookupDragStart" => Some("start"),
        "lookupDragMove" => Some("move"),
        "lookupDragEnd" => Some("end"),
        "lookupDragCancel" => Some("cancel"),
        _ => None,
    };
    let Some(x) = event["x"].as_i64() else { return };
    let Some(y) = event["y"].as_i64() else { return };
    let button = match event["button"].as_i64() {
        Some(0) => "left",
        Some(1) => "right",
        Some(2) => "middle",
        _ => "none",
    };
    let buttons = event["buttons"].as_u64().unwrap_or_default() & 7;
    let modifiers = event["modifiers"].as_u64().unwrap_or_default() & 15;
    let scale = window.scale_factor().unwrap_or(1.0);
    let mut packet = json!({
        "type": kind, "button": button, "buttons": buttons, "modifiers": modifiers,
        "clickCount": if matches!(kind, "mousePressed" | "mouseReleased") { 1 } else { 0 }
    });
    if kind == "mouseWheel" {
        packet["deltaX"] = json!(event["deltaX"].as_i64().unwrap_or_default());
        packet["deltaY"] = json!(event["deltaY"].as_i64().unwrap_or_default());
    }
    // The service turns the press into the page's CSS px with the page's own devicePixelRatio (services/reader-pointer-relay.cjs),
    // the ratio the page's hit regions are built with. The window scale factor times the zoom is only the fallback before the page
    // has said its ratio: it differs from the page's when Windows and WebView2 disagree on the layer's monitor (mixed DPI).
    let css = event["cssX"].as_f64().zip(event["cssY"].as_f64()).filter(|(a, b)| a.is_finite() && b.is_finite());
    let root = app.state::<crate::DesktopState>().root.clone();
    let _ = window.with_webview(move |webview| unsafe {
        let controller = webview.controller();
        let result = (|| {
            let view = controller.CoreWebView2()?;
            let (x, y) = match css {
                Some(point) => point,
                None => {
                    let mut zoom = 1.0;
                    controller.ZoomFactor(&mut zoom)?;
                    (x as f64 / (scale * zoom), y as f64 / (scale * zoom))
                }
            };
            let method = if let Some(id) = wheel_id {
                packet = json!({"expression": format!("window.__megulitResolveWheel?.({id},{x},{y})")});
                "Runtime.evaluate"
            } else if let Some(phase) = lookup_drag_phase {
                packet = json!({"expression": format!("window.__megulitLookupDrag?.('{phase}',{x},{y})")});
                "Runtime.evaluate"
            } else {
                packet["x"] = json!(x);
                packet["y"] = json!(y);
                "Input.dispatchMouseEvent"
            };
            let method = CoTaskMemPWSTR::from(method);
            let params = packet.to_string();
            let params = CoTaskMemPWSTR::from(params.as_str());
            let callback_root = root.clone();
            let done = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |status, _| {
                if let Err(error) = status {
                    crate::reader_log(&callback_root, "pointer-dispatch-failed", &error.to_string());
                }
                Ok(())
            }));
            view.CallDevToolsProtocolMethod(*method.as_ref().as_pcwstr(), *params.as_ref().as_pcwstr(), &done)
        })();
        if let Err(error) = result {
            crate::reader_log(&root, "pointer-dispatch-failed", &error.to_string());
        }
    });
}

fn dispatch_key(app: &AppHandle, window: &tauri::WebviewWindow, params: String) {
    let root = app.state::<crate::DesktopState>().root.clone();
    let _ = window.with_webview(move |webview| unsafe {
        let result = (|| {
            let view = webview.controller().CoreWebView2()?;
            let method = CoTaskMemPWSTR::from("Input.dispatchKeyEvent");
            let params = CoTaskMemPWSTR::from(params.as_str());
            let callback_root = root.clone();
            let done = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |status, _| {
                if let Err(error) = status {
                    crate::reader_log(&callback_root, "key-dispatch-failed", &error.to_string());
                }
                Ok(())
            }));
            view.CallDevToolsProtocolMethod(*method.as_ref().as_pcwstr(), *params.as_ref().as_pcwstr(), &done)
        })();
        if let Err(error) = result {
            crate::reader_log(&root, "key-dispatch-failed", &error.to_string());
        }
    });
}
