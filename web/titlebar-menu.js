// SPDX-License-Identifier: GPL-3.0-or-later
/* 新版顶栏（作品库合并后，样式见 titlebar-rows.css）左上角的小图标和它的菜单，参照 Steam 客户端左上角：
   第一行是小图标加一排文字入口，点图标弹出应用自己的菜单；第二行是前进后退和一排连续的主导航。
   「历史」从主导航挪到第一行文字入口的最前面：挪的是原来那个按钮本身，点击、当前页标记和星芒都跟着它走。
   换回旧版作品库（书架标签重新出现）时把它放回主导航原位，旧版顶栏一点不变。
   菜单里的每一项都转给顶栏上已有的那个按钮去点，关窗前的询问、设置页跳转等原有行为照旧。 */
import { openLibraryMenu } from './library-menu.js';

const WORDS = {
  zh: { menu: 'MeguLit 菜单', about: '关于 MeguLit', settings: '设置', profile: '个人主页', minimize: '最小化', close: '关闭 MeguLit' },
  en: { menu: 'MeguLit menu', about: 'About MeguLit', settings: 'Settings', profile: 'Profile', minimize: 'Minimize', close: 'Close MeguLit' },
  ja: { menu: 'MeguLit メニュー', about: 'MeguLit について', settings: '設定', profile: 'プロフィール', minimize: '最小化', close: 'MeguLit を閉じる' }
};
const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

export function mountTitlebarMenu({ locale = 'zh' } = {}) {
  const bar = document.querySelector('.titlebar');
  if (!bar || bar.querySelector('.brand-menu')) return;
  const w = WORDS[locale] || WORDS.zh;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'brand-menu';
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-label', w.menu);
  button.title = w.menu;
  button.innerHTML = '<i aria-hidden="true"></i>';
  (bar.querySelector('.brand-logo') || bar.firstElementChild)?.before(button);

  const target = {
    about: () => bar.querySelector('.top-tabs-util [data-route="about"]'),
    settings: () => bar.querySelector('.top-tabs-util [data-route="settings"]'),
    profile: () => bar.querySelector('[data-top-me]'),
    minimize: () => bar.querySelector('[data-window="minimize"]'),
    close: () => bar.querySelector('[data-window="close"]')
  };
  button.addEventListener('click', () => {
    const menu = openLibraryMenu({
      anchor: button, drop: 'start', label: w.menu, esc,
      items: [
        { id: 'about', label: w.about }, { id: 'settings', label: w.settings }, 'sep',
        { id: 'profile', label: w.profile }, 'sep',
        { id: 'minimize', label: w.minimize }, { id: 'close', label: w.close }
      ],
      onPick: id => target[id]?.()?.click()
    });
    /* 菜单挂在 body 上，不在顶栏里；给它同一套无衬线 */
    menu?.classList.add('brand-menu-list');
  });
  button.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (button.getAttribute('aria-expanded') !== 'true') button.click();
  });

  /* 历史的位置跟着新旧版走：书架标签被 syncTopTabs 藏起来就是新版 */
  const main = bar.querySelector('.top-tabs-main'), util = bar.querySelector('.top-tabs-util');
  const history = main?.querySelector('[data-route="history"]') || util?.querySelector('[data-route="history"]');
  const novel = main?.querySelector('[data-route="novel"]');
  if (!history || !util || !main) return;
  const place = () => {
    const merged = !!novel?.hidden;
    if (merged && history.parentElement !== util) util.prepend(history);
    else if (!merged && history.parentElement !== main) (novel ? novel.after(history) : main.prepend(history));
  };
  place();
  if (novel) new MutationObserver(place).observe(novel, { attributes: true, attributeFilter: ['hidden'] });
}
