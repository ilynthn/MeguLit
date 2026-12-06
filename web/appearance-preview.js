// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 常规与外观: a small live window at the top of 外观 (2026-12-07, owner: 「我需要预览啊」「好多东西都是盲操」「能配和确实需要
   真实可互动可视化即时反馈更好的地方就都加上」). It is drawn from the same CSS variables the whole app uses, and the form's
   live preview (setAppearance in app.js) updates them on every input, so 明暗模式, 强调色, 界面字体, 页面玻璃, 顶部栏颜色, 玻璃面板颜色
   and 点缀色 show here at once; 界面尺寸 (a window zoom, not a variable) scales the window's contents. Nothing is saved here. */
const WORDS={
 zh:{lead:'管整个 MeguLit 窗口的配色、尺寸、字体和页面玻璃，改了立刻在预览小窗和整个界面生效；游戏里的文字在「游戏中」设置',label:'外观预览',nav:['首页','游戏库','设置'],kicker:'点缀色',title:'晚上好',body:'玻璃面板、按钮和开关会跟着变',button:'开始阅读'},
 en:{lead:'The look of the whole MeguLit window: colours, size, font and page glass. Changes show at once in the preview and everywhere; in-game text is set under In game',label:'Appearance preview',nav:['Home','Library','Settings'],kicker:'Detail colour',title:'Good evening',body:'Glass panels, buttons and switches follow',button:'Start reading'},
 ja:{lead:'MeguLit の画面全体の色・サイズ・フォント・ページのガラス。変更はプレビューと画面全体にすぐ反映されます。ゲーム内の文字は「ゲーム中」で設定します',label:'外観のプレビュー',nav:['ホーム','ライブラリ','設定'],kicker:'装飾色',title:'こんばんは',body:'ガラスのパネル・ボタン・スイッチが追従します',button:'読みはじめる'}};
export function mountAppearancePreview(form,locale){
 const panel=form.querySelector('.appearance-panel'),title=panel?.querySelector('.panel-title');if(!title||panel.querySelector('[data-ap-preview]'))return null;
 const w=WORDS[locale]||WORDS.zh;
 title.insertAdjacentHTML('afterend',`<p class="settings-help sc-lead">${w.lead}</p><figure class="ap-preview" data-ap-preview aria-label="${w.label}">
  <span class="ap-img"></span><span class="ap-glass"></span>
  <span class="ap-zoom"><span class="ap-bar"><b class="ap-logo">MeguLit</b>${w.nav.map((n,i)=>`<span class="ap-nav${i===0?' on':''}">${n}</span>`).join('')}</span>
   <span class="ap-panel"><small class="ap-kicker">${w.kicker}</small><strong class="ap-title">${w.title}</strong><span class="ap-body">${w.body}</span>
    <span class="ap-row"><span class="ap-button">✦ ${w.button}</span><span class="ap-switch"><i></i></span><span class="ap-slider"><i></i></span></span></span></span></figure>`);
 const preview=panel.querySelector('[data-ap-preview]');
 const paint=()=>{const src=getComputedStyle(document.querySelector('.app-backdrop')||document.documentElement).getPropertyValue('--home-image').trim();
  preview.style.setProperty('--ap-image',src&&src!=='none'?src:'none');preview.style.setProperty('--ap-zoom',Number(form.elements.homeFontScale?.value)||1);
  preview.style.setProperty('--ap-bar',/^#[0-9a-f]{6}$/i.test(form.elements.barColor?.value||'')?form.elements.barColor.value:'#1a1110');};
 form.addEventListener('input',paint);form.addEventListener('change',paint);paint();
 return preview;
}
