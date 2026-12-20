// SPDX-License-Identifier: GPL-3.0-or-later
//! 哔哩轻小说的验证码后备（2026-12-06 店主：万一遇到需要验证码的情况）。
//! 书源服务（services/novel/webnovel）向哔哩轻小说取数据时站点回了验证页，主界面就调这里：
//! 在一个隐藏的、独立 profile 的 WebView 里打开那一页，只把验证码图片取出来交给主界面的毛玻璃小窗；
//! 用户本人看图填写，这里替他填进表单提交，不做任何识别。通过后把这个站点的 cookie 交回，
//! 服务后台抓取时带上（同一个 User-Agent），接着配对和下载。整页网页不弹出来，也不离开 已配置的书源域名。
use serde_json::{json, Value};
use std::{sync::{mpsc, Mutex}, time::{Duration, Instant}};
use tauri::{Manager, WebviewWindow};

const LABEL: &str = "linovelib-verify";
/// 和 services/novel/webnovel/fetch.cjs 的 USER_AGENT 一字不差（validation/novel-linovelib-verify.test.cjs 核对）：
/// 站点把验证结果记在会话 cookie 上，后台抓取要用同一个 UA 才认。
pub const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 MeguLit";

/// 页面现在是什么：还在加载 / 验证码（带图片）/ Cloudflare 一类的浏览器检查 / 已经过了。
/// 只认 https 的 已配置的书源域名 页面：隐藏窗口刚建好时还是 about:blank（readyState 也是 complete），
/// 换地址前的上一页、提交前的验证页都带 __megulitStale，这些都算还在加载，不能当成「通过」
const INSPECT: &str = r#"(() => {
  try {
    if (location.protocol !== 'https:') return { state: 'loading' };
    if (window.__megulitStale || document.readyState !== 'complete') return { state: 'loading' };
    const image = document.querySelector('#search-captcha, img[src*="checkcode"]');
    const input = document.querySelector('#search_code, input[name$="code"]');
    if (image && input) {
      if (!image.complete || !image.naturalWidth) return { state: 'loading' };
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d').drawImage(image, 0, 0);
      const note = document.querySelector('.error');
      return { state: 'captcha', image: canvas.toDataURL('image/png'), message: note ? note.textContent.trim().slice(0, 120) : '' };
    }
    if (/Just a moment|Attention Required/i.test(document.title) || document.querySelector('#challenge-form, .cf-turnstile, #cf-wrapper')) return { state: 'challenge' };
    return { state: 'passed' };
  } catch (error) { return { state: 'error', message: String(error).slice(0, 120) }; }
})()"#;

/// 取一页章节的正文（2026-12-06 店主：「后台用内置的内嵌浏览器 然后抓取」）：站点对非浏览器请求只给前几段，
/// 插图块也不给；在这个隐藏窗口里像浏览器一样打开，等正文铺满再把正文块和页码栏交回书源服务解析（同一个解析器）。
/// 正文还在「加载失败」占位、或者还在变长，就算还在加载。
/// 只交回页面上实际显示的段落（2026-12-08 店主：「原文匹配有问题啊」）：站点在正文里混了不显示的重复段落
/// （每页二十来段，位置随机，藏它们的样式规则由脚本插进样式表，HTML 上分不出来），读者在网页上看不到；早先把整块
/// HTML 原样交回去，对照阅读里就多出重复、错位的汉化。这里按浏览器算出来的样式（不显示、透明、缩成零）和排版后的大小
/// 去掉没显示的文字段落，并给交回去的页面打上 data-shown 记号（书源服务只收带记号的页面）。
/// 隐藏窗口里要是一段都量不出大小（没排版），就只按样式判断
const READ_PAGE: &str = r#"(() => {
  try {
    if (location.protocol !== 'https:' || window.__megulitStale || document.readyState !== 'complete') return { state: 'loading' };
    const box = document.querySelector('#TextContent');
    if (!box) return { state: 'loading' };
    const text = box.innerText || '';
    if (/內容加載失敗|内容加载失败/.test(text)) return { state: 'loading', length: text.length };
    const written = element => !element.querySelector('img') && element.textContent.trim() !== '';
    const paragraphs = [...box.querySelectorAll('p')];
    const sized = element => { const rect = element.getBoundingClientRect(); return rect.width > 0 && rect.height > 0; };
    const laidOut = paragraphs.some(element => written(element) && sized(element));
    const shown = element => {
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      if (/^matrix\(0, 0, 0, 0,/.test(style.transform) || parseFloat(style.fontSize) === 0) return false;
      return !laidOut || sized(element);
    };
    const visible = paragraphs.map(element => !written(element) || shown(element));
    const copy = box.cloneNode(true);
    [...copy.querySelectorAll('p')].forEach((element, index) => { if (!visible[index]) element.remove(); });
    const title = (document.querySelector('#mlfy_main_text h1') || {}).textContent || '';
    const pager = document.querySelector('.mlfy_page');
    const escape = value => value.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
    return { state: 'page', length: text.length, url: location.href,
      html: '<div id="mlfy_main_text" data-shown="1"><h1>' + escape(title) + '</h1>' + copy.outerHTML + '</div>' + (pager ? pager.outerHTML : '') };
  } catch (error) { return { state: 'error', message: String(error).slice(0, 120) }; }
})()"#;

/// 换一张：给验证码图片换个地址，等新图加载完再取
const REFRESH: &str = r#"(() => {
  const image = document.querySelector('#search-captcha, img[src*="checkcode"]');
  if (!image) return false;
  image.src = image.src.split('#')[0].replace(/([?&])r=\d+/, '$1').replace(/[?&]$/, '') + (image.src.includes('?') ? '&' : '?') + 'r=' + Date.now();
  return true;
})()"#;

fn submit_script(code: &str) -> String {
    format!(r#"(() => {{
  const input = document.querySelector('#search_code, input[name$="code"]');
  if (!input || !input.form) return false;
  input.value = {};
  window.__megulitStale = 1;
  input.form.submit();
  return true;
}})()"#, json!(code))
}

/// 换地址前给当前页做个记号，新页面加载好之前 INSPECT 都当它在加载
const MARK_STALE: &str = r#"(() => { window.__megulitStale = 1; return true; })()"#;

/// 书源设置里的 HTTP 代理（只有后台在代理线路上碰到验证页时才传进来）：隐藏窗口走同一个代理。
/// WebView2 的代理按 profile 生效，走代理和直连各用一个 profile
fn proxy_for(proxy: Option<&str>) -> Result<Option<tauri::Url>, String> {
    let Some(text) = proxy.map(str::trim).filter(|text| !text.is_empty()) else { return Ok(None) };
    let url: tauri::Url = text.parse().map_err(|_| "WEBNOVEL_BAD_PROXY".to_string())?;
    if url.scheme() != "http" || url.host_str().is_none() { return Err("WEBNOVEL_BAD_PROXY".into()); }
    Ok(Some(url))
}

fn profile_name(proxy: Option<&tauri::Url>) -> &'static str {
    if proxy.is_some() { "linovelib-proxy-profile" } else { "linovelib-profile" }
}

/// 现在这个隐藏窗口用的代理；换了代理就要换窗口（profile 不同）
static VIEW_PROXY: Mutex<Option<String>> = Mutex::new(None);

fn configured_origin() -> Option<&'static tauri::Url> {
    static ORIGIN: std::sync::OnceLock<Option<tauri::Url>> = std::sync::OnceLock::new();
    ORIGIN.get_or_init(|| {
        let file = crate::root_directory().join("data/config/reader-sources.json");
        let config: Value = serde_json::from_slice(&std::fs::read(file).ok()?).ok()?;
        if config["version"] != 1 { return None; }
        let source = config["books"].as_array()?.iter().find(|row| row["id"] == "linovelib")?;
        let url = source["api"].as_str()?.parse::<tauri::Url>().ok()?;
        if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some()
            || url.port().is_some() || url.query().is_some() || url.fragment().is_some() || url.domain().is_none() {
            return None;
        }
        Some(url.join("/").ok()?)
    }).as_ref()
}

fn same_source(url: &tauri::Url, origin: &tauri::Url) -> bool {
    url.scheme() == "https" && url.username().is_empty() && url.password().is_none() && url.origin() == origin.origin()
}

fn allowed(url: &tauri::Url) -> bool {
    configured_origin().is_some_and(|origin| same_source(url, origin))
}

/// 验证码只收字母数字（站点是 4 位）；别的字符不往页面里填
fn valid_code(code: &str) -> bool {
    (1..=8).contains(&code.len()) && code.chars().all(|ch| ch.is_ascii_alphanumeric())
}

/// cookie 拼成一个 Cookie 头；名字或值里有换行、分号的丢掉
fn cookie_header<'a>(pairs: impl IntoIterator<Item = (&'a str, &'a str)>) -> String {
    pairs.into_iter()
        .filter(|(name, value)| !name.is_empty() && ![*name, *value].iter().any(|part| part.contains([';', '\r', '\n'])))
        .map(|(name, value)| format!("{name}={value}"))
        .collect::<Vec<_>>().join("; ")
}

async fn pause(ms: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(Duration::from_millis(ms))).await;
}

async fn evaluate(view: &WebviewWindow, script: &str) -> Result<Value, String> {
    let (sender, receiver) = mpsc::channel::<String>();
    let sender = Mutex::new(Some(sender));
    view.eval_with_callback(script, move |result| {
        if let Some(sender) = sender.lock().ok().and_then(|mut slot| slot.take()) { let _ = sender.send(result); }
    }).map_err(|error| error.to_string())?;
    let text = tauri::async_runtime::spawn_blocking(move || receiver.recv_timeout(Duration::from_secs(8)))
        .await.map_err(|error| error.to_string())?.map_err(|_| "WEBNOVEL_VERIFY_TIMEOUT".to_string())?;
    Ok(serde_json::from_str(&text).unwrap_or(Value::Null))
}

/// 等页面停在一个能判断的状态；浏览器检查（challenge）会自己跳走，也一起等
async fn settle(view: &WebviewWindow) -> Result<Value, String> {
    let deadline = Instant::now() + Duration::from_secs(25);
    let mut last = json!({ "state": "loading" });
    while Instant::now() < deadline {
        last = evaluate(view, INSPECT).await?;
        if !matches!(last["state"].as_str(), Some("loading" | "challenge") | None) { return Ok(last); }
        pause(400).await;
    }
    Ok(json!({ "state": if last["state"] == "challenge" { "blocked" } else { "timeout" } }))
}

/// 过了：取 cookie 交回，关掉隐藏窗口
async fn finish(view: WebviewWindow, state: Value) -> Result<Value, String> {
    if state["state"] != "passed" { return Ok(state); }
    let origin = configured_origin().ok_or_else(|| "WEBNOVEL_BAD_ID".to_string())?.clone();
    let cookies = view.cookies_for_url(origin).map_err(|error| error.to_string())?;
    let cookie = cookie_header(cookies.iter().map(|cookie| (cookie.name(), cookie.value())));
    let _ = view.close();
    Ok(json!({ "state": "passed", "cookie": cookie }))
}

fn hidden_view(app: &tauri::AppHandle, url: tauri::Url, proxy: Option<tauri::Url>) -> Result<WebviewWindow, String> {
    let root = app.state::<crate::DesktopState>().root.clone();
    let mut builder = tauri::WebviewWindowBuilder::new(app, LABEL, tauri::WebviewUrl::External(url))
        .title("哔哩轻小说 · 验证")
        .inner_size(480.0, 640.0).visible(false).focused(false).skip_taskbar(true)
        .user_agent(USER_AGENT)
        .data_directory(crate::browser_profile(&root.join("cache"), profile_name(proxy.as_ref()), crate::single_instance::elevated()))
        .on_navigation(allowed)
        .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny);
    if let Some(proxy) = proxy.clone() { builder = builder.proxy_url(proxy); }
    let view = builder.build().map_err(|error| error.to_string())?;
    if let Ok(mut current) = VIEW_PROXY.lock() { *current = proxy.map(|url| url.to_string()); }
    Ok(view)
}

/// 关掉旧的隐藏窗口，等它真的没了（同一个标签才能重建）
async fn close_view(app: &tauri::AppHandle) {
    if let Some(view) = app.get_webview_window(LABEL) { let _ = view.close(); }
    for _ in 0..40 {
        if app.get_webview_window(LABEL).is_none() { return; }
        pause(50).await;
    }
}

/// 等正文铺满：先等页面能判断（验证码、浏览器检查照常交回去），再等正文块不再是占位、长度两次一样
async fn read_page(view: &WebviewWindow) -> Result<Value, String> {
    let state = settle(view).await?;
    if state["state"] != "passed" { return Ok(state); }
    let deadline = Instant::now() + Duration::from_secs(15);
    let mut last = json!({ "state": "loading" });
    let mut length = -1_i64;
    while Instant::now() < deadline {
        last = evaluate(view, READ_PAGE).await?;
        if last["state"] == "page" {
            let now = last["length"].as_i64().unwrap_or(0);
            if now == length { return Ok(last); }
            length = now;
        } else if last["state"] == "error" { return Ok(last); }
        pause(500).await;
    }
    Ok(if last["state"] == "page" { last } else { json!({ "state": "timeout" }) })
}

/// 打开（或在同一个隐藏窗口里换到）一页；代理变了就换窗口（profile 不同）
async fn show(app: &tauri::AppHandle, url: Option<String>, proxy: Option<String>) -> Result<WebviewWindow, String> {
    let url: tauri::Url = url.as_deref().unwrap_or_default().parse().map_err(|_| "WEBNOVEL_BAD_ID".to_string())?;
    if !allowed(&url) { return Err("WEBNOVEL_BAD_ID".into()); }
    let proxy = proxy_for(proxy.as_deref())?;
    let same_proxy = VIEW_PROXY.lock().map(|current| *current == proxy.as_ref().map(|url| url.to_string())).unwrap_or(false);
    Ok(match app.get_webview_window(LABEL) {
        Some(view) if same_proxy => {
            evaluate(&view, MARK_STALE).await?;
            view.navigate(url).map_err(|error| error.to_string())?;
            view
        }
        _ => { close_view(app).await; hidden_view(app, url, proxy)? }
    })
}

/// operation：open（带 url）/ refresh / submit（带 code）/ page（带 url，取一页正文）/ close。
/// 返回 { state, image?, message?, cookie?, html? }
#[tauri::command]
pub async fn linovelib_verify(window: WebviewWindow, operation: String, url: Option<String>, code: Option<String>, proxy: Option<String>) -> Result<Value, String> {
    if window.label() != "main" { return Err("INVALID_HOME_WINDOW".into()); }
    let app = window.app_handle().clone();
    let existing = || app.get_webview_window(LABEL).ok_or_else(|| "WEBNOVEL_VERIFY_CLOSED".to_string());
    match operation.as_str() {
        "open" => {
            let view = show(&app, url, proxy).await?;
            let state = settle(&view).await?;
            finish(view, state).await
        }
        /* 取一页正文：窗口留着给下一页用，读完由主界面 close。要验证码时交回 captcha，主界面走验证小窗 */
        "page" => {
            let view = show(&app, url, proxy).await?;
            read_page(&view).await
        }
        "refresh" => {
            let view = existing()?;
            evaluate(&view, REFRESH).await?;
            pause(150).await;
            let state = settle(&view).await?;
            finish(view, state).await
        }
        "submit" => {
            let code = code.unwrap_or_default();
            if !valid_code(&code) { return Ok(json!({ "state": "captcha-invalid" })); }
            let view = existing()?;
            evaluate(&view, &submit_script(&code)).await?;
            pause(300).await;
            let state = settle(&view).await?;
            finish(view, state).await
        }
        "close" => {
            if let Some(view) = app.get_webview_window(LABEL) { let _ = view.close(); }
            Ok(json!({ "state": "closed" }))
        }
        _ => Err("UNKNOWN_ACTION".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_linovelib_pages_open_in_the_hidden_view() {
        let origin = "https://reader.invalid/".parse().unwrap();
        for (url, ok) in [("https://reader.invalid/S6/", true), ("https://www.reader.invalid/novel/2013.html", false),
            ("http://reader.invalid/", false), ("https://evil-reader.invalid/", false), ("https://reader.invalid:8443/", false)] {
            assert_eq!(same_source(&url.parse().unwrap(), &origin), ok, "{url}");
        }
    }

    #[test]
    fn only_letters_and_digits_are_typed_into_the_page() {
        assert!(valid_code("a9Z3"));
        for code in ["", "abc'd", "12 34", "123456789", "验证"] { assert!(!valid_code(code), "{code}"); }
        assert_eq!(submit_script("ab12").matches("\"ab12\"").count(), 1);
    }

    #[test]
    fn the_hidden_view_uses_the_book_source_http_proxy_in_its_own_profile() {
        assert_eq!(proxy_for(None), Ok(None));
        assert_eq!(proxy_for(Some("  ")), Ok(None));
        let proxy = proxy_for(Some("http://127.0.0.1:7890")).unwrap().unwrap();
        assert_eq!((proxy.host_str(), proxy.port()), (Some("127.0.0.1"), Some(7890)));
        assert_eq!(profile_name(Some(&proxy)), "linovelib-proxy-profile");
        assert_eq!(profile_name(None), "linovelib-profile");
        for bad in ["ftp://127.0.0.1:21", "127.0.0.1:7890", "http://"] { assert!(proxy_for(Some(bad)).is_err(), "{bad}"); }
    }

    #[test]
    fn the_page_check_only_trusts_a_loaded_linovelib_page() {
        assert!(INSPECT.contains("location.protocol !== 'https:'"));
        assert!(INSPECT.contains("window.__megulitStale"));
        assert!(submit_script("ab12").contains("window.__megulitStale = 1"));
    }

    #[test]
    fn reading_a_chapter_page_waits_for_the_full_text_on_a_linovelib_page() {
        assert!(READ_PAGE.contains("location.protocol !== 'https:'"));
        assert!(READ_PAGE.contains("window.__megulitStale"));
        assert!(READ_PAGE.contains("內容加載失敗|内容加载失败"));
        assert!(READ_PAGE.contains("#TextContent") && READ_PAGE.contains(".mlfy_page"));
        // 只交回显示出来的段落，并打上书源服务认的记号
        assert!(READ_PAGE.contains("getBoundingClientRect") && READ_PAGE.contains(r#"data-shown="1""#));
    }

    #[test]
    fn cookies_become_one_header_without_line_breaks() {
        assert_eq!(cookie_header([("PHPSESSID", "abc"), ("bad", "x;y"), ("cf_clearance", "zz"), ("", "v"), ("x", "a\r\nb")]), "PHPSESSID=abc; cf_clearance=zz");
    }
}
