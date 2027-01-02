// SPDX-License-Identifier: GPL-3.0-or-later
/* 新版顶栏（作品库合并后，样式见 titlebar-rows.css）左上角的「图标 + MeguLit」和它的菜单，参照 Steam 客户端左上角的「图标 + Steam」：
   它是第一行的第一项，后面是一排文字入口，点它弹出应用自己的菜单；第二行是前进后退和一排连续的主导航。
   「设置」「关于」在第一行和这个菜单里都有，菜单项点的就是第一行那个按钮。
   「历史」从主导航挪到第一行文字入口的最前面：挪的是原来那个按钮本身，点击、当前页标记和星芒都跟着它走。
   换回旧版作品库（书架标签重新出现）时把它放回主导航原位，旧版顶栏一点不变。
   菜单的分组参考 Steam 的「Steam」菜单（外观沿用 MeguLit 自己的下拉）：账号（个人主页、账号与登录）｜检查更新、数据与备份｜设置、关于｜最小化、退出。
   每一项都只调用已有的功能：能转给顶栏上已有按钮的就去点那个按钮（关窗前的询问等原有行为照旧），
   账号、数据与备份打开设置里原有的那一页，检查更新打开关于页并点它原有的「检查更新」。 */
import { openLibraryMenu } from './library-menu.js';

const WORDS = {
  zh: { menu: 'MeguLit 菜单', profile: '个人主页', account: '账号与登录…', update: '检查更新…', backup: '数据与备份…', settings: '设置', about: '关于 MeguLit', minimize: '最小化', close: '退出 MeguLit' },
  en: { menu: 'MeguLit menu', profile: 'Profile', account: 'Account and sign-in…', update: 'Check for updates…', backup: 'Data and backup…', settings: 'Settings', about: 'About MeguLit', minimize: 'Minimize', close: 'Exit MeguLit' },
  ja: { menu: 'MeguLit メニュー', profile: 'プロフィール', account: 'アカウントとログイン…', update: 'アップデートを確認…', backup: 'データ・バックアップ…', settings: '設定', about: 'MeguLit について', minimize: '最小化', close: 'MeguLit を終了' }
};
const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

/* 关于页是异步画出来的：等它的「检查更新」按钮出现再点（最多等两秒） */
const whenShown = (selector, ms = 2000) => new Promise(resolve => {
  const start = performance.now();
  const look = () => { const found = document.querySelector(selector); if (found || performance.now() - start > ms) resolve(found); else requestAnimationFrame(look); };
  look();
});

export function mountTitlebarMenu({ locale = 'zh', openSettings, openProfile } = {}) {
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
  button.innerHTML = '<i aria-hidden="true"></i><span>MeguLit</span>';
  /* 放在第一行的最前面，和后面的文字入口同一排排版 */
  const end = bar.querySelector('.titlebar-end');
  if (end) end.prepend(button);
  else (bar.querySelector('.brand-logo') || bar.firstElementChild)?.before(button);

  const click = selector => bar.querySelector(selector)?.click();
  const run = {
    profile: () => openProfile ? openProfile() : click('[data-top-me]'),
    account: () => openSettings?.('account'),
    update: () => { click('.top-tabs-util [data-route="about"]'); whenShown('main [data-update]').then(button => button?.click()); },
    backup: () => openSettings?.('data'),
    settings: () => click('.top-tabs-util [data-route="settings"]'),
    about: () => click('.top-tabs-util [data-route="about"]'),
    minimize: () => click('[data-window="minimize"]'),
    close: () => click('[data-window="close"]')
  };
  button.addEventListener('click', () => {
    const menu = openLibraryMenu({
      anchor: button, drop: 'start', label: w.menu, esc,
      items: [
        { id: 'profile', label: w.profile }, ...(openSettings ? [{ id: 'account', label: w.account }] : []), 'sep',
        { id: 'update', label: w.update }, ...(openSettings ? [{ id: 'backup', label: w.backup }] : []), 'sep',
        { id: 'settings', label: w.settings }, { id: 'about', label: w.about }, 'sep',
        { id: 'minimize', label: w.minimize }, { id: 'close', label: w.close }
      ],
      onPick: id => run[id]?.()
    });
    /* 外观就是作品库里那套圆角毛玻璃下拉，不另做；只加一个类名，方便测试找到它 */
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
