// SPDX-License-Identifier: GPL-3.0-or-later
use tauri::{Manager,WindowEvent};
use serde_json::{Value,json};
use std::sync::atomic::{AtomicBool,AtomicU8,Ordering};
use crate::{DesktopState,TrayItems};
use tauri::menu::{Menu, MenuItem};

pub struct NativeItems {
    show: MenuItem<tauri::Wry>,
    exit: MenuItem<tauri::Wry>,
    #[cfg(target_os = "macos")]
    reader: MenuItem<tauri::Wry>,
    #[cfg(target_os = "macos")]
    permissions: MenuItem<tauri::Wry>,
    #[cfg(target_os = "macos")]
    game: MenuItem<tauri::Wry>,
}

impl NativeItems {
    pub fn language(&self, language: &str) -> tauri::Result<()> {
        let (show, exit) = match language {
            "en" => ("Open home", "Exit MeguLit"),
            "ja" => ("ホームを開く", "MeguLit を終了"),
            _ => ("打开主页", "退出 MeguLit"),
        };
        self.show.set_text(show)?;
        #[cfg(target_os = "macos")]
        self.permissions.set_text(match language {"en"=>"Reader shortcuts and permissions…", "ja"=>"読書のショートカットと権限…", _=>"阅读快捷键与权限…"})?;
        #[cfg(target_os = "macos")]
        self.game.set_text(match language {"en"=>"Read dialogue from a Wine game…", "ja"=>"Wine ゲームの台詞を読む…", _=>"读取 Wine 游戏台词…"})?;
        #[cfg(target_os = "macos")]
        self.reader.set_text(match language {"en"=>"Select Wine game window", "ja"=>"Wine ゲームのウィンドウを選択", _=>"选择 Wine 游戏窗口"})?;
        self.exit.set_text(exit)
    }
}

// The administrator instance must remain stoppable even when no renderer was created.
fn native(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let show = MenuItem::with_id(app, "tray-home", "打开主页", true, None::<&str>)?;
    let exit = MenuItem::with_id(app, "tray-exit", "退出 MeguLit", true, None::<&str>)?;
    #[cfg(target_os = "macos")]
    let reader = MenuItem::with_id(app, "wine-reader", "选择 Wine 游戏窗口", true, None::<&str>)?;
    #[cfg(target_os = "macos")]
    let game = MenuItem::with_id(app, "wine-game", "读取 Wine 游戏台词…", true, None::<&str>)?;
    #[cfg(target_os = "macos")]
    let permissions = MenuItem::with_id(app, "reader-permissions", "阅读快捷键与权限…", true, None::<&str>)?;
    #[cfg(target_os = "macos")]
    let menu = Menu::with_items(app, &[&show, &game, &reader, &permissions, &exit])?;
    #[cfg(not(target_os = "macos"))]
    let menu = Menu::with_items(app, &[&show, &exit])?;
    app.manage(NativeItems { show, exit, #[cfg(target_os = "macos")] reader,
        #[cfg(target_os = "macos")] game, #[cfg(target_os = "macos")] permissions });
    Ok(menu)
}

fn on_native_action(app: &tauri::AppHandle, event: tauri::menu::MenuEvent) {
    match event.id().as_ref() {
        "tray-home" => crate::reveal(app),
        #[cfg(target_os = "macos")]
        "reader-permissions" => crate::macos_reader::permissions(app),
        #[cfg(target_os = "macos")]
        "wine-game" => {
            use tauri_plugin_dialog::DialogExt;
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if crate::macos_reader::pair_game(&app).await.is_err() {
                    let lang = app.state::<TrayItems>().language.lock().map(|l|l.clone()).unwrap_or_default();
                    let message = match lang.as_str() {
                        "en" => "Could not pair this window. Check the running game, Wine executable and Screen Recording permission.",
                        "ja" => "接続できません。起動中のゲーム、Wine 実行ファイル、画面収録の権限を確認してください。",
                        _ => "未能配对窗口，请检查正在运行的游戏、Wine 程序和屏幕录制权限",
                    };
                    app.dialog().message(message).show(|_| {});
                }
            });
        }
        #[cfg(target_os = "macos")]
        "wine-reader" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(error) = crate::reader_open(app.clone(), Some(false)).await {
                    crate::reader_log(&app.state::<DesktopState>().root,"reader-bind-failed",&error);
                }
            });
        }
        "tray-exit" => exit_app(app),
        _ => {}
    }
}

fn exit_app(app: &tauri::AppHandle) {
    app.state::<DesktopState>().exiting.store(true, std::sync::atomic::Ordering::SeqCst);
    app.exit(0);
}

pub fn install(app: &tauri::AppHandle, native_menu: bool) -> tauri::Result<()> {
    let native_menu = native_menu || cfg!(target_os = "macos");
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let icon = include_bytes!("../icons/tray.rgba").to_vec();
    let mut tray = TrayIconBuilder::new()
        .icon(tauri::image::Image::new_owned(icon, 32, 32))
        .tooltip("MeguLit").show_menu_on_left_click(cfg!(target_os = "macos"));
    if native_menu {
        tray = tray.menu(&native(app)?).on_menu_event(on_native_action);
    } else {
        create(app)?;
    }
    tray.on_tray_icon_event(move |tray, event| {
        if !native_menu && matches!(event, TrayIconEvent::Enter { .. } | TrayIconEvent::Move { .. }) {
            if let Err(error) = hover(tray.app_handle()) {
                crate::reader_log(&tray.app_handle().state::<DesktopState>().root, "tray-menu-failed", &error);
            }
            return;
        }
        if let TrayIconEvent::Click { button, button_state: MouseButtonState::Up, position, .. } = event {
            let app = tray.app_handle();
            match button {
                MouseButton::Left if !cfg!(target_os = "macos") => crate::reveal(app),
                MouseButton::Right if !native_menu => {
                    if let Err(error) = show(app, position) {
                        crate::reader_log(&app.state::<DesktopState>().root, "tray-menu-failed", &error);
                    }
                }
                _ => {}
            }
        }
    }).build(app)?;
    Ok(())
}
const WIDTH:f64=150.0;
const HEIGHT:f64=82.0;
/* 2026-12-25 (fast-forward in a normal, not elevated MeguLit: a hidden process grew by 10 MB a minute, more the longer the log): the browser hands
   every localStorage write of the reader to every page of MeguLit that is loaded, and a page that is never shown keeps them all. The menu's
   page is therefore only there while the menu is: an empty page before and after. It is loaded as soon as the pointer is on the icon, so that
   the first right click does not wait for it (310 ms without), and goes again three seconds later when none came. */
const PAGE:&str="tray-menu.html";
fn empty()->tauri::Url{tauri::Url::parse("about:blank").expect("a valid address")}
const EMPTY:u8=0;const LOADING:u8=1;const READY:u8=2;
static STATE:AtomicU8=AtomicU8::new(EMPTY);
static WANTED:AtomicBool=AtomicBool::new(false);
fn close(menu:&tauri::WebviewWindow){WANTED.store(false,Ordering::SeqCst);STATE.store(EMPTY,Ordering::SeqCst);let _=menu.hide();let _=menu.navigate(empty());}
fn load(app:&tauri::AppHandle,menu:&tauri::WebviewWindow)->Result<(),String>{
 if STATE.compare_exchange(EMPTY,LOADING,Ordering::SeqCst,Ordering::SeqCst).is_err(){return Ok(());}
 let page=app.get_webview_window("main").ok_or_else(||"MAIN_MISSING".to_string()).and_then(|home|home.url().map_err(|e|e.to_string()))
  .and_then(|url|url.join(&format!("/{PAGE}")).map_err(|e|e.to_string())).and_then(|url|menu.navigate(url).map_err(|e|e.to_string()));
 if page.is_err(){STATE.store(EMPTY,Ordering::SeqCst);}
 page
}
fn hover(app:&tauri::AppHandle)->Result<(),String>{
 if STATE.load(Ordering::SeqCst)!=EMPTY{return Ok(());}
 load(app,&app.get_webview_window("tray-menu").ok_or("TRAY_MENU_MISSING")?)?;
 // no word from the tray library when a resting pointer goes away (its WM_TIMER), so a page nobody opened goes by itself
 let app=app.clone();
 std::thread::spawn(move||{std::thread::sleep(std::time::Duration::from_secs(3));let ui=app.clone();let _=app.run_on_main_thread(move||{
  if let Some(menu)=ui.get_webview_window("tray-menu"){if STATE.load(Ordering::SeqCst)!=EMPTY&&!WANTED.load(Ordering::SeqCst)&&!menu.is_visible().unwrap_or(false){close(&menu);}}});});
 Ok(())
}
fn loaded(menu:&tauri::WebviewWindow)->Result<(),String>{
 let language=menu.state::<TrayItems>().language.lock().map_err(|e|e.to_string())?.clone();
 let _=menu.eval(format!("window.setTrayLanguage?.({});window.menuEnter?.();",json!(language)));
 menu.show().map_err(|e|e.to_string())?;menu.set_focus().map_err(|e|e.to_string())
}
pub fn create(app:&tauri::AppHandle)->tauri::Result<()>{
 let menu=tauri::WebviewWindowBuilder::new(app,"tray-menu",tauri::WebviewUrl::External(empty()))
  .on_page_load(|menu,page|{if page.event()==tauri::webview::PageLoadEvent::Finished&&page.url().path().ends_with(PAGE)
   &&STATE.compare_exchange(LOADING,READY,Ordering::SeqCst,Ordering::SeqCst).is_ok()&&WANTED.swap(false,Ordering::SeqCst){
   if let Err(error)=loaded(&menu){crate::reader_log(&menu.state::<DesktopState>().root,"tray-menu-failed",&error);}}})
  .title("MeguLit tray menu").inner_size(WIDTH,HEIGHT).decorations(false).resizable(false);
 #[cfg(not(target_os = "macos"))]
 let menu=menu.transparent(true);
 let menu=menu.shadow(false).skip_taskbar(true).always_on_top(true).visible(false).focused(false)
  .build()?;
 menu.on_window_event({let app=app.clone();move|event|{if matches!(event,WindowEvent::Focused(false)){if let Some(menu)=app.get_webview_window("tray-menu"){close(&menu);}}}});
 Ok(())
}
pub fn show(app:&tauri::AppHandle,point:tauri::PhysicalPosition<f64>)->Result<(),String>{
 let menu=app.get_webview_window("tray-menu").ok_or("TRAY_MENU_MISSING")?;
 let monitors=menu.available_monitors().map_err(|e|e.to_string())?;
 let monitor=monitors.iter().find(|m|{let p=m.position();let s=m.size();point.x>=p.x as f64&&point.x<(p.x as f64+s.width as f64)&&point.y>=p.y as f64&&point.y<(p.y as f64+s.height as f64)});
 let (mut x,mut y)=(point.x,point.y);
 if let Some(m)=monitor{let area=m.work_area();let scale=m.scale_factor();let w=WIDTH*scale;let h=HEIGHT*scale;let left=area.position.x as f64;let top=area.position.y as f64;x=(point.x-w/2.0).clamp(left,(left+area.size.width as f64-w).max(left));y=(point.y-h-6.0*scale).clamp(top,(top+area.size.height as f64-h).max(top));menu.set_size(tauri::LogicalSize::new(WIDTH,HEIGHT)).map_err(|e|e.to_string())?;}
 menu.set_position(tauri::PhysicalPosition::new(x.round() as i32,y.round() as i32)).map_err(|e|e.to_string())?;
 if STATE.load(Ordering::SeqCst)==READY{return loaded(&menu);}
 // shown once the page is there (create: on_page_load)
 WANTED.store(true,Ordering::SeqCst);
 load(app,&menu)
}
#[tauri::command]
pub fn tray_menu_action(action:String,window:tauri::WebviewWindow)->Result<Value,String>{
 if window.label()!="tray-menu"{return Err("INVALID_TRAY_WINDOW".into());}
 let app=window.app_handle();
 if action=="language"{return Ok(json!(app.state::<TrayItems>().language.lock().map_err(|e|e.to_string())?.clone()));}
 match action.as_str(){
  "dismiss"=>close(&window),
  "show"=>{close(&window);crate::reveal(app);},
  "exit"=>exit_app(app),
  _=>return Err("INVALID_TRAY_ACTION".into())
 }
 Ok(Value::Null)
}
