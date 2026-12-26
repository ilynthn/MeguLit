// SPDX-License-Identifier: GPL-3.0-or-later
// The reader page as a process (services/page-watch.cjs): is its main thread answering, and a new process for it when it is not.
// Only the reader window's own renderer is ever ended: it is found by the page's main frame, and one that serves any other page
// (another MeguLit window) is left alone.
use serde_json::json;
use std::{cell::Cell, rc::Rc};
use tauri::{AppHandle, Manager};
use webview2_com::{
    CallDevToolsProtocolMethodCompletedHandler, CoTaskMemPWSTR, GetProcessExtendedInfosCompletedHandler, ProcessFailedEventHandler,
    Microsoft::Web::WebView2::Win32::{
        ICoreWebView2, ICoreWebView2Environment13, ICoreWebView2FrameInfo, ICoreWebView2FrameInfo2, ICoreWebView2ProcessExtendedInfoCollection,
        ICoreWebView2_20, COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED, COREWEBVIEW2_PROCESS_KIND_RENDERER,
    },
};
use windows_core::Interface;

fn tell(app: &AppHandle, body: serde_json::Value) {
    let root = app.state::<crate::DesktopState>().root.clone();
    // called on the window thread, which never waits for the service
    std::thread::spawn(move || {
        let _ = crate::run_service(root, body);
    });
}

fn failed(app: &AppHandle, error: String) {
    crate::reader_log(&app.state::<crate::DesktopState>().root, "page-replace-failed", &error);
    tell(app, json!({"action":"reader_alive","n":0,"stage":"failed","error":error}));
}

/// Runtime.evaluate is answered by the page's main thread alone, also when the page is hidden or paused in a debugger.
pub fn ask(app: &AppHandle, n: u64) {
    let Some(window) = app.get_webview_window("reader") else { return };
    let app = app.clone();
    let _ = window.with_webview(move |webview| unsafe {
        let Ok(view) = webview.controller().CoreWebView2() else { return };
        let method = CoTaskMemPWSTR::from("Runtime.evaluate");
        let params = CoTaskMemPWSTR::from("{\"expression\":\"1\"}");
        let answered = app.clone();
        let done = CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |status, _| {
            if status.is_ok() {
                tell(&answered, json!({"action":"reader_alive","n":n,"stage":"answered"}));
            }
            Ok(())
        }));
        if view.CallDevToolsProtocolMethod(*method.as_ref().as_pcwstr(), *params.as_ref().as_pcwstr(), &done).is_ok() {
            tell(&app, json!({"action":"reader_alive","n":n,"stage":"asked"}));
        }
    });
}

/// Ends the reader page's process and loads the page in a new one.
pub fn replace(app: &AppHandle) {
    let Some(window) = app.get_webview_window("reader") else { return };
    let app = app.clone();
    let _ = window.with_webview(move |webview| unsafe {
        let found = app.clone();
        let result = (|| -> windows_core::Result<()> {
            let view = webview.controller().CoreWebView2()?;
            let mut page = 0;
            view.cast::<ICoreWebView2_20>()?.FrameId(&mut page)?;
            let environment = webview.environment().cast::<ICoreWebView2Environment13>()?;
            environment.GetProcessExtendedInfos(&GetProcessExtendedInfosCompletedHandler::create(Box::new(move |status, infos| {
                let result = status.and_then(|_| infos.map(|infos| owner(&infos, page)).unwrap_or(Ok(Owner::None)));
                match result {
                    Ok(Owner::Alone(pid)) => {
                        if let Err(error) = end(&found, &view, pid) { failed(&found, error); }
                    }
                    // the process is gone already: the page only has to be loaded again
                    Ok(Owner::None) => { if let Err(error) = view.Reload() { failed(&found, error.to_string()); } }
                    Ok(Owner::Shared) => failed(&found, "the page shares its process with another page".into()),
                    Err(error) => failed(&found, error.to_string()),
                }
                Ok(())
            })))
        })();
        // a WebView2 runtime that cannot say which process is the page's
        if let Err(error) = result { failed(&app, error.to_string()); }
    });
}

enum Owner { None, Alone(u32), Shared }

unsafe fn owner(infos: &ICoreWebView2ProcessExtendedInfoCollection, page: u32) -> windows_core::Result<Owner> {
    let mut count = 0;
    infos.Count(&mut count)?;
    for index in 0..count {
        let info = infos.GetValueAtIndex(index)?;
        let process = info.ProcessInfo()?;
        let mut kind = Default::default();
        process.Kind(&mut kind)?;
        if kind != COREWEBVIEW2_PROCESS_KIND_RENDERER { continue; }
        // the iterator does not keep its collection: let go of early, the next call ends the whole program
        let collection = info.AssociatedFrameInfos()?;
        let frames = collection.GetIterator()?;
        let (mut own, mut other) = (false, false);
        loop {
            let mut more = windows_core::BOOL(0);
            frames.HasCurrent(&mut more)?;
            if !more.as_bool() { break; }
            if page_of(frames.GetCurrent()?)? == page { own = true } else { other = true }
            frames.MoveNext(&mut more)?;
        }
        if own {
            let mut pid = 0;
            process.ProcessId(&mut pid)?;
            return Ok(if other || pid <= 0 { Owner::Shared } else { Owner::Alone(pid as u32) });
        }
    }
    Ok(Owner::None)
}

/// The main frame a frame belongs to.
unsafe fn page_of(mut frame: ICoreWebView2FrameInfo) -> windows_core::Result<u32> {
    loop {
        let this = frame.cast::<ICoreWebView2FrameInfo2>()?;
        match this.ParentFrameInfo() {
            Ok(parent) => frame = parent,
            Err(_) => {
                let mut id = 0;
                this.FrameId(&mut id)?;
                return Ok(id);
            }
        }
    }
}

unsafe fn end(app: &AppHandle, view: &ICoreWebView2, pid: u32) -> Result<(), String> {
    use windows_sys::Win32::{Foundation::CloseHandle, System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE}};
    // loaded again once WebView2 has seen the process go
    let token = Rc::new(Cell::new(0));
    let mine = token.clone();
    let told = app.clone();
    let mut value = 0;
    view.add_ProcessFailed(&ProcessFailedEventHandler::create(Box::new(move |view, args| {
        let (Some(view), Some(args)) = (view, args) else { return Ok(()) };
        let mut kind = Default::default();
        args.ProcessFailedKind(&mut kind)?;
        if kind != COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED { return Ok(()); }
        view.remove_ProcessFailed(mine.get())?;
        if let Err(error) = view.Reload() { failed(&told, error.to_string()); }
        Ok(())
    })), &mut value).map_err(|e| e.to_string())?;
    token.set(value);
    let process = OpenProcess(PROCESS_TERMINATE, 0, pid);
    let ended = !process.is_null() && TerminateProcess(process, 1) != 0;
    let error = std::io::Error::last_os_error();
    if !process.is_null() { CloseHandle(process); }
    if !ended {
        let _ = view.remove_ProcessFailed(value);
        return Err(format!("TerminateProcess: {error}"));
    }
    crate::reader_log(&app.state::<crate::DesktopState>().root, "page-process-ended", "");
    Ok(())
}
