// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 界面与常规: the live window at the top of 外观 (2026-12-07, owner: 「我需要预览啊」「好多东西都是盲操」).
   2026-12-19 (owner: the box was still a hand-drawn home — 游戏库 in its top bar, 晚上好 and 开始阅读 on a made-up panel — 「要真实数据预览」):
   it is now the real home page, the same iframe 设置 → 主页背景 shows (web/home-preview.js): this window's own top bar, background
   and glass, and home-discover.js drawing the user's own games. The form's live preview (setAppearance in app.js) writes 明暗模式,
   强调色, 界面字体, 点缀色 and the colours onto <html>, and the frame copies <html> at every change, so they show at once;
   界面尺寸 (a window zoom, not a variable) is the frame's viewport: at a larger size the page is laid out narrower and drawn larger,
   as the window would be. Nothing is saved here. */
import {mountHomePreview} from './home-preview.js';
const WORDS={
 zh:{lead:'管整个 MeguLit 窗口的配色、尺寸、字体和页面玻璃，改了立刻在预览小窗和整个界面生效；游戏里的文字在「游戏中」设置',label:'外观预览'},
 en:{lead:'The look of the whole MeguLit window: colours, size, font and page glass. Changes show at once in the preview and everywhere; in-game text is set under In game',label:'Appearance preview'},
 ja:{lead:'MeguLit の画面全体の色・サイズ・フォント・ページのガラス。変更はプレビューと画面全体にすぐ反映されます。ゲーム内の文字は「ゲーム中」で設定します',label:'外観のプレビュー'}};
/* context: app.js homeContext; veil: the home page's glass with the form's values; zoom: the chosen 界面尺寸 over the one the window has now */
export function mountAppearancePreview(form,locale,{context,veil,zoom}={}){
 const panel=form.querySelector('.appearance-panel'),title=panel?.querySelector('.panel-title');if(!title||!context||panel.querySelector('[data-ap-preview]'))return null;
 const w=WORDS[locale]||WORDS.zh;
 title.insertAdjacentHTML('afterend',`<p class="settings-help sc-lead">${w.lead}</p><figure class="ap-preview" data-ap-preview aria-label="${w.label}"></figure>`);
 const box=panel.querySelector('[data-ap-preview]'),preview=mountHomePreview(box,{context,veil,zoom});
 const paint=()=>{preview.fit();preview.sync();};
 form.addEventListener('input',paint);form.addEventListener('change',paint);
 return box;
}
