// SPDX-License-Identifier: GPL-3.0-or-later
//! 看视频用的网页窗口：用户自己填的网页，原样显示在播放页左边那一块（web/video-web.js 说摆在哪里），右边是读到的字幕。
//! 对哪个网页都一样，没有针对任何网站的代码。这里是一个普通的浏览器窗口：登录由用户自己在网页里做，登录状态留在它自己的
//! profile 里，MeguLit 不读 cookie，也不下载东西。网页脚本（video_web_captions.js）只读页面上的字幕和播放进度。
//! 网页碰不到 MeguLit 的命令：Tauri 不给外部网页权限，这里再拦住它跳到 MeguLit 自己的页面，service 也不认这个窗口。
use serde_json::{json, Value};
use std::{collections::hash_map::RandomState, hash::{BuildHasher, Hasher}, net::{IpAddr, Ipv4Addr}, sync::{mpsc, Mutex}, time::Duration};
use tauri::{Manager, WebviewWindow};

pub const LABEL: &str = "video-web";
const CAPTIONS: &str = include_str!("video_web_captions.js");
/// 一次最多收这么多字：字幕是网页给的，不可信
const MOST: usize = 4 * 1024 * 1024;

/// 100.64.0.0/10 是运营商和虚拟局域网自己用的地址，也算里面
fn inside_v4(ip: Ipv4Addr) -> bool {
    let [a, b, ..] = ip.octets();
    ip.is_loopback() || ip.is_private() || ip.is_link_local() || ip.is_unspecified() || (a == 100 && b & 0xc0 == 64)
}

fn inside(url: &tauri::Url) -> bool {
    let host = url.host_str().unwrap_or_default().trim_matches(['[', ']']).to_ascii_lowercase();
    if host == "localhost" || host.ends_with(".localhost") { return true; }
    match host.parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => inside_v4(ip),
        Ok(IpAddr::V6(ip)) => ip.is_loopback() || ip.is_unspecified() || (ip.segments()[0] & 0xfe00) == 0xfc00 || (ip.segments()[0] & 0xffc0) == 0xfe80
            || ip.to_ipv4_mapped().is_some_and(inside_v4),
        Err(_) => false,
    }
}

/// MeguLit 自己的页面：谁也不许在这个窗口里打开
fn ours(url: &tauri::Url) -> bool {
    url.host_str().is_some_and(|host| { let host = host.to_ascii_lowercase(); host == "tauri.localhost" || host.ends_with(".tauri.localhost") || host == "ipc.localhost" })
}

fn address(text: &str) -> Result<tauri::Url, String> {
    let url: tauri::Url = text.trim().parse().map_err(|_| "VIDEO_LINK_ADDRESS".to_string())?;
    if !["http", "https"].contains(&url.scheme()) || url.host_str().is_none() || ours(&url) { return Err("VIDEO_LINK_ADDRESS".into()); }
    Ok(url)
}

/// 网页自己要去的地方：外网的网页不能把窗口带进本机和局域网
fn allowed(url: &tauri::Url, from_inside: bool) -> bool {
    match url.scheme() {
        "http" | "https" => !ours(url) && (from_inside || !inside(url)),
        "about" | "blob" => true,
        _ => false,
    }
}

fn place(window: &WebviewWindow, view: &WebviewWindow, rect: [f64; 4]) -> Result<(), String> {
    let zoom = f64::from_bits(window.state::<crate::DesktopState>().main_ui_zoom_bits.load(std::sync::atomic::Ordering::Relaxed));
    let origin = window.inner_position().map_err(|error| error.to_string())?;
    let (position, size) = crate::kanji_embed_bounds(origin, rect, window.scale_factor().map_err(|error| error.to_string())?, zoom);
    view.set_size(size).and_then(|_| view.set_position(position)).and_then(|_| view.show()).map_err(|error| error.to_string())
}

/// 每个网页窗口一个口令，框架里的脚本凭它把字幕交给最外层；RandomState 的种子来自系统随机数
fn captions() -> String {
    let key: String = (0..4).map(|_| format!("{:016x}", RandomState::new().build_hasher().finish())).collect();
    CAPTIONS.replace("__MEGULIT_KEY__", &key)
}

fn build(window: &WebviewWindow, url: tauri::Url) -> Result<WebviewWindow, String> {
    let app = window.app_handle();
    let root = app.state::<crate::DesktopState>().root.clone();
    let from_inside = inside(&url);
    tauri::WebviewWindowBuilder::new(app, LABEL, tauri::WebviewUrl::External(url))
        .title("MeguLit")
        .decorations(false).resizable(false).skip_taskbar(true).shadow(false).visible(false).focused(false)
        .parent(window).map_err(|error| error.to_string())?
        .data_directory(crate::browser_profile(&root.join("cache"), "video-web-profile", crate::single_instance::elevated()))
        .initialization_script_for_all_frames(captions())
        .on_navigation(move |url| allowed(url, from_inside))
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .build().map_err(|error| error.to_string())
}

async fn evaluate(view: &WebviewWindow, script: String) -> Result<Value, String> {
    let (sender, receiver) = mpsc::channel::<String>();
    let sender = Mutex::new(Some(sender));
    view.eval_with_callback(script, move |result| {
        if let Some(sender) = sender.lock().ok().and_then(|mut slot| slot.take()) { let _ = sender.send(result); }
    }).map_err(|error| error.to_string())?;
    let text = tauri::async_runtime::spawn_blocking(move || receiver.recv_timeout(Duration::from_secs(4)))
        .await.map_err(|error| error.to_string())?.map_err(|_| "VIDEO_SOURCE_SLOW".to_string())?;
    if text.len() > MOST { return Err("VIDEO_PAGE_SIZE".into()); }
    Ok(serde_json::from_str(&text).unwrap_or(Value::Null))
}

/// operation：open（url 和 rect）/ place（rect）/ hide / read（value 是上次读到的字幕版本）/ tell（name 和 value：play、pause、seek、track）/ close
#[tauri::command]
pub async fn video_web(window: WebviewWindow, operation: String, url: Option<String>, rect: Option<[f64; 4]>, name: Option<String>, value: Option<Value>) -> Result<Value, String> {
    if window.label() != "main" { return Err("INVALID_HOME_WINDOW".into()); }
    let current = window.app_handle().get_webview_window(LABEL);
    match operation.as_str() {
        "open" => {
            let url = address(url.as_deref().unwrap_or_default())?;
            if let Some(old) = current {
                let _ = old.close();
                for _ in 0..40 {
                    if window.app_handle().get_webview_window(LABEL).is_none() { break; }
                    let _ = tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_millis(50))).await;
                }
            }
            let view = build(&window, url)?;
            if let Some(rect) = rect { place(&window, &view, rect)?; }
            Ok(Value::Null)
        }
        "close" => { if let Some(view) = current { view.close().map_err(|error| error.to_string())?; } Ok(Value::Null) }
        "place" => { if let (Some(view), Some(rect)) = (current, rect) { place(&window, &view, rect)?; } Ok(Value::Null) }
        "hide" => { if let Some(view) = current { view.hide().map_err(|error| error.to_string())?; } Ok(Value::Null) }
        "read" => {
            let Some(view) = current else { return Ok(json!({ "state": "closed" })) };
            // 主窗口最小化时网页的窗口也看不见了，不在后台接着出声
            if window.is_minimized().unwrap_or(false) { let _ = view.eval("window.__megulitCaptions?.tell('pause', null)"); }
            let version = value.and_then(|value| value.as_i64()).unwrap_or(-1);
            evaluate(&view, format!("window.__megulitCaptions?.read({version}) ?? null")).await
        }
        "tell" => {
            let name = name.unwrap_or_default();
            if !["play", "pause", "seek", "track"].contains(&name.as_str()) { return Err("UNKNOWN_ACTION".into()); }
            let value = value.unwrap_or(Value::Null);
            if let Some(view) = current { evaluate(&view, format!("window.__megulitCaptions?.tell({}, {}) ?? null", json!(name), value)).await?; }
            Ok(Value::Null)
        }
        _ => Err("UNKNOWN_ACTION".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_web_pages_open_and_never_our_own() {
        for (url, ok) in [("https://video.invalid/watch?v=1", true), ("http://192.168.1.5:8096/", true), ("file:///c:/x.html", false),
            ("javascript:alert(1)", false), ("http://tauri.localhost/index.html", false), ("http://asset.tauri.localhost/", false), ("not a link", false)] {
            assert_eq!(address(url).is_ok(), ok, "{url}");
        }
    }

    #[test]
    fn every_window_gets_its_own_key() {
        let (one, two) = (captions(), captions());
        assert!(!one.contains("__MEGULIT_KEY__") && one != two);
    }

    #[test]
    fn an_outside_page_cannot_lead_into_the_local_network() {
        for (url, from_outside, from_inside) in [("https://other.invalid/login", true, true), ("http://127.0.0.1:8765/", false, true), ("http://10.0.0.2/", false, true),
            ("http://[::1]/", false, true), ("http://[::ffff:192.168.0.1]/", false, true), ("http://localhost/", false, true), ("http://100.64.0.1/", false, true), ("http://100.127.9.9/", false, true), ("http://[::ffff:100.100.0.1]/", false, true), ("http://100.128.0.1/", true, true), ("http://tauri.localhost/", false, false),
            ("file:///c:/x", false, false), ("ms-settings:display", false, false), ("about:blank", true, true)] {
            let url = url.parse().unwrap();
            assert_eq!((allowed(&url, false), allowed(&url, true)), (from_outside, from_inside), "{url}");
        }
    }
}
