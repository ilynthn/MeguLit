// SPDX-License-Identifier: GPL-3.0-or-later
// 2026-12-23 悬浮框: a game in exclusive full screen draws over every window, MeguLit's reading layer with it, so the notice there
// (web/reader/modules/cover-frame.js, the same words: web/reader/bootstrap.js hands them over) may not be seen. The service says so (event cover-exclusive); the main window tells it once
// the player is back at it, once per start of a game. A notice only: the game's mode and the way the text is shown stay the user's.
// 2026-12-26 原位显示 (INPLACE): the game's own text is back while it lasts (services/reader.cjs gameCovers).
export const NOTICE={
 zh:'这个游戏全屏时可能盖住悬浮框。看不到时按 Alt+Enter，或在游戏设置里换成窗口模式',
 en:"This game's full screen can cover the floating box. If you cannot see it, press Alt+Enter or choose windowed mode in the game settings",
 ja:'このゲームのフルスクリーンでは、フローティング枠が隠れることがあります。見えないときは Alt+Enter を押すか、ゲームの設定でウィンドウ表示にしてください'};
export const INPLACE={
 zh:'这个游戏现在是独占全屏，换成窗口或无边框就能原位显示',
 en:'This game is in exclusive full screen. Switch it to windowed or borderless mode to show the text in place',
 ja:'このゲームは今、排他フルスクリーンです。ウィンドウかボーダーレスに切り替えると、元の位置に表示できます'};
export function listenCoverExclusive({invoke,toast,locale}){
 const told=new Set();
 const heard=event=>{const {run='',frame=true}=event?.payload||{};if(told.has(run))return;
  const say=()=>{if(told.has(run))return;told.add(run);const words=frame?NOTICE:INPLACE;toast(words[locale()]||words.zh);};
  if(document.hasFocus())say();else addEventListener('focus',say,{once:true});};
 const handler=window.__TAURI_INTERNALS__?.transformCallback(heard);
 if(handler!==undefined)invoke('plugin:event|listen',{event:'cover-exclusive',target:{kind:'Any'},handler}).catch(()=>{});
}
