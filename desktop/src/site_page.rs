// SPDX-License-Identifier: GPL-3.0-or-later
//! 游戏库「外部网站 / NAS / 网盘」→ 聚合搜索（2026-12-14 店主批准）：点一条不能直接下载的结果，在 MeguLit 自己的网页窗口里
//! 打开那个站的详情页。只是一个普通浏览窗口：独立 profile，不注入脚本、不读页面、不带 MeguLit 的接口；
//! 再点别的结果就在同一个窗口里换页。站内「新窗口打开」的链接也留在这个窗口里。
use tauri::Manager;

const LABEL: &str = "site-page";

fn page(url: &str) -> Result<tauri::Url, String> {
    let url: tauri::Url = url.parse().map_err(|_| "INVALID_SITE_URL".to_string())?;
    if !matches!(url.scheme(), "https" | "http") || url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() {
        return Err("INVALID_SITE_URL".into());
    }
    Ok(url)
}

#[tauri::command]
pub async fn site_page_open(window: tauri::WebviewWindow, url: String) -> Result<(), String> {
    if window.label() != "main" { return Err("INVALID_HOME_WINDOW".into()); }
    let url = page(&url)?;
    let app = window.app_handle().clone();
    if let Some(existing) = app.get_webview_window(LABEL) {
        existing.navigate(url).map_err(|e| e.to_string())?;
        if existing.is_minimized().unwrap_or(false) { existing.unminimize().map_err(|e| e.to_string())?; }
        existing.show().map_err(|e| e.to_string())?;
        return existing.set_focus().map_err(|e| e.to_string());
    }
    let root = app.state::<crate::DesktopState>().root.join("cache");
    let follow = app.clone();
    tauri::WebviewWindowBuilder::new(&app, LABEL, tauri::WebviewUrl::External(url))
        .title("MeguLit · 外部网站")
        .inner_size(1180.0, 820.0).min_inner_size(640.0, 480.0).center()
        .data_directory(crate::browser_profile(&root, "site-page-profile", crate::single_instance::elevated()))
        .on_navigation(|url| matches!(url.scheme(), "https" | "http" | "about"))
        .on_new_window(move |url, _| {
            if matches!(url.scheme(), "https" | "http") {
                let app = follow.clone();
                tauri::async_runtime::spawn(async move {
                    if let Some(window) = app.get_webview_window(LABEL) { let _ = window.navigate(url); }
                });
            }
            tauri::webview::NewWindowResponse::Deny
        })
        .build().map_err(|e| e.to_string())?;
    Ok(())
}

#[test]
fn only_web_pages_open() {
    assert!(page("https://www.kungal.com/galgame/123").is_ok());
    assert!(page("http://example.org/a").is_ok());
    for bad in ["file:///C:/Windows/win.ini", "javascript:alert(1)", "tauri://localhost/index.html", "https://user:pw@example.org/", "not a url"] {
        assert!(page(bad).is_err(), "{bad}");
    }
}
