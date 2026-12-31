// SPDX-License-Identifier: GPL-3.0-or-later
/* 库主题（学 Playnite 的主题）：一个主题换的是库的整套布局和外观，不只是颜色。
   主题存在 megulit-library-edition（原来新版 / 旧版两档的键，旧值 new / old 认作「标准」/「原创」，不改写），
   在库的「更多」菜单和 设置 → 游戏库 里挑，挑完发 megulit:library-view，app.js 当场重画，不用重启。

   一个主题是一个模块（library-theme-<id>.js，样式放它自己的 CSS），默认导出：
     id、aliases（以前存过的旧值）、names / blurbs（中英日）、thumbnail（缩略图 SVG，颜色用下面 CSS 的 .lt-* 类）、
     merged（游戏和书合成一个库时为 true，顶栏的书架入口跟着收起）、view(get)（这个主题用的布局键，get 读本机设置）、
     style（可选，主题自己的样式表）、render(host, library)（可选，自己画库的主题实现它）、
     kindViews（可选，{ novel, comic, video }：库里只筛出这一类时右栏的画法，各有 html(items, { esc, locale, stacks }) 和 mount(root, { api, esc, items, watch }) 返回清理函数；always 的一部都没有时也用）。
   render 拿到的 library 是 app.js 交给所有主题的同一份东西：作品和书的数据、搜索与筛选后的结果、收藏夹、多选、
   打开详情和启动游戏等操作（与「标准」主题 createManageView 用的是同一个对象），主题自己不再解析数据。返回一个清理函数。
   「标准」「原创」两个主题的画面早于这套接口，由 app.js 按它们的布局键直接画。
   加主题：写一个模块，在下面 import 并按想出现的顺序放进 BUILT_IN。 */
import standard from './library-theme-standard.js';
import original from './library-theme-original.js';

export const LIBRARY_THEME_KEY = 'megulit-library-edition';
export const DEFAULT_LIBRARY_THEME = 'standard';
const themes = [];

export function registerLibraryTheme(theme) {
  if (!theme?.id || typeof theme.view !== 'function' || themes.some(one => one.id === theme.id)) return false;
  themes.push(theme);
  return true;
}
for (const theme of [standard, original]) registerLibraryTheme(theme);

export const libraryThemes = () => themes.slice();
export const findLibraryTheme = id => (id && themes.find(theme => theme.id === id || theme.aliases?.includes(id))) || null;
/* 存的值是主题 id 或它的旧名；没存过、存了已经没有的主题时回到「标准」 */
export const libraryTheme = get => findLibraryTheme(get(LIBRARY_THEME_KEY)) || findLibraryTheme(DEFAULT_LIBRARY_THEME);
export const resolveLibraryView = get => libraryTheme(get).view(get);
export const themeText = (theme, field, locale) => theme?.[field]?.[locale] || theme?.[field]?.zh || '';

export function saveLibraryTheme(id) {
  const theme = findLibraryTheme(id);
  if (!theme) return false;
  try { localStorage.setItem(LIBRARY_THEME_KEY, theme.id); } catch { return false; }
  dispatchEvent(new Event('megulit:library-view'));
  return true;
}

export function useThemeStyle(theme) {
  if (!theme?.style || typeof document === 'undefined' || document.querySelector(`link[data-library-theme="${theme.id}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = theme.style; link.dataset.libraryTheme = theme.id;
  document.head.append(link);
}

if (typeof document !== 'undefined' && !document.querySelector('link[data-library-themes]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'library-themes.css'; link.dataset.libraryThemes = '';
  document.head.append(link);
}

const W = {
  zh: { button: '库主题', title: '选择库主题', apply: '使用这个主题', close: '关闭并保留原样', failed: '无法保存，请重试',
    help: '换整套库的布局和外观。每个主题的设置各自保留，随时可以换回来' },
  en: { button: 'Library theme', title: 'Choose a library theme', apply: 'Use this theme', close: 'Close and keep the current theme', failed: 'Could not save. Try again.',
    help: 'Changes the whole layout and look of the library. Each theme keeps its own settings, so you can switch back any time.' },
  ja: { button: 'ライブラリのテーマ', title: 'ライブラリのテーマを選ぶ', apply: 'このテーマを使う', close: '変更せずに閉じる', failed: '保存できませんでした',
    help: 'ライブラリ全体の配置と見た目を切り替えます。テーマごとの設定は残るので、いつでも戻せます' }
};
export const themeWords = locale => W[locale] || W.zh;
const ICON = (d, size) => `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const LAYOUT = 'M4.5 5.5h15v13h-15zM9.5 5.5v13', CLOSE = 'M7 7l10 10M17 7L7 17';

/* 库胶囊里的那颗按钮（新版里收进「更多」菜单，id 不变） */
export function themeButton(locale) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'library-edition';
  button.className = 'icon-button';
  button.title = themeWords(locale).button;
  button.setAttribute('aria-label', button.title);
  button.innerHTML = ICON(LAYOUT, 18);
  return button;
}

const INTRO = 'megulit-library-view-intro';
let introShown = false;

/* 主题选择窗：每个主题一张缩略图卡片，点一张就在后面的库里实时预览（preview 给了时），「使用这个主题」才保存。
   initial 是当前主题 id：手动打开；不给 initial 是第一次进库的提示，只出现一次。anchor 给了时贴着它弹出（设置页） */
export function showThemeChooser(frame, { locale, esc, preview = null, initial, anchor = null, onApplied = null }) {
  if (!frame?.isConnected) return null;
  const existing = document.querySelector('.lib-theme-chooser');
  if (existing) {
    if (initial) existing.querySelector('[aria-pressed="true"]')?.focus();
    return existing;
  }
  if (!initial) {
    if (introShown) return null;
    try { if (localStorage.getItem(INTRO) === '1') return null; } catch {}
  }
  const words = themeWords(locale), original = findLibraryTheme(initial)?.id || DEFAULT_LIBRARY_THEME;
  const blurb = id => themeText(findLibraryTheme(id), 'blurbs', locale);
  const chooser = document.createElement('aside');
  chooser.className = 'lib-theme-chooser';
  chooser.setAttribute('aria-label', words.title);
  chooser.innerHTML = `<strong>${esc(words.title)}</strong><button type="button" class="lib-theme-close" data-theme-close aria-label="${esc(words.close)}" title="${esc(words.close)}">${ICON(CLOSE, 16)}</button>
    <div class="lib-theme-list" role="group" aria-label="${esc(words.title)}">${themes.map(theme => `<button type="button" class="lib-theme-card" data-preview-theme="${esc(theme.id)}" aria-pressed="${theme.id === original}">${theme.thumbnail}<span>${esc(themeText(theme, 'names', locale))}</span></button>`).join('')}</div>
    <p aria-live="polite">${esc(blurb(original))}</p><button type="button" class="mg-btn-primary" data-theme-apply>${esc(words.apply)}</button>`;
  let choice = original;
  const cards = chooser.querySelectorAll('[data-preview-theme]'), description = chooser.querySelector('p');
  for (const card of cards) card.onclick = () => {
    if (choice === card.dataset.previewTheme) return;
    choice = card.dataset.previewTheme;
    for (const one of cards) one.setAttribute('aria-pressed', String(one === card));
    description.textContent = blurb(choice);
    preview?.(choice === original ? null : choice);
  };
  const outside = event => { if (!chooser.contains(event.target) && !anchor?.contains(event.target)) finish(false); };
  const finish = confirmed => {
    chooser.remove();
    document.removeEventListener('pointerdown', outside, true);
    if (choice !== original) preview?.(null, confirmed);
    if (initial) (anchor || frame.querySelector('.lm-statusbar [data-more]') || frame.querySelector('#library-edition'))?.focus({ preventScroll: true });
  };
  chooser.querySelector('[data-theme-close]').onclick = () => finish(false);
  chooser.querySelector('[data-theme-apply]').onclick = () => {
    if (!saveLibraryTheme(choice)) { description.textContent = words.failed; return; }
    finish(true);
    onApplied?.(choice);
  };
  if (initial) chooser.dataset.manual = '';
  frame.append(chooser);
  if (anchor) {
    chooser.classList.add('is-anchored');
    const at = anchor.getBoundingClientRect(), box = chooser.getBoundingClientRect();
    const below = at.bottom + 8, top = below + box.height > innerHeight - 8 ? Math.max(8, at.top - box.height - 8) : below;
    chooser.style.left = Math.max(8, Math.min(at.right - box.width, innerWidth - box.width - 16)) + 'px';
    chooser.style.top = top + 'px';
    document.addEventListener('pointerdown', outside, true);
  }
  if (initial) chooser.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  introShown = true;
  try { localStorage.setItem(INTRO, '1'); } catch {}
  return chooser;
}

/* 设置 → 游戏库：「库里显示什么」那组开关的空格里放一格（页面不因此变长，settings-pages-apply.test.cjs 限 340px），
   和设置里的下拉框同一个样子，显示当前主题的缩略图和名字，点开同一个主题选择窗。没有 name：设置表单不存它，选了直接写 megulit-library-edition */
export function mountLibraryThemeSetting(content, { locale, esc }) {
  const words = themeWords(locale);
  const tile = document.createElement('div');
  tile.className = 'settings-row sc-cell lm-view-tile';
  tile.dataset.block = 'library-view';
  tile.dataset.searchKey = 'libraryEdition';
  tile.title = words.help;
  const paint = () => {
    const theme = libraryTheme(key => localStorage.getItem(key));
    tile.innerHTML = `<span class="setting-description"><span class="settings-label">${esc(words.button)}</span></span><button type="button" class="select-trigger lib-theme-current" data-library-theme="${esc(theme.id)}" aria-haspopup="dialog" aria-label="${esc(words.button + '：' + themeText(theme, 'names', locale))}">${theme.thumbnail}<span>${esc(themeText(theme, 'names', locale))}</span></button>`;
    tile.querySelector('[data-library-theme]').onclick = event => showThemeChooser(document.body, { locale, esc, initial: theme.id, anchor: event.currentTarget, onApplied: paint });
  };
  paint();
  const tiles = content.querySelector('form [name="libraryOnly"]')?.closest('.sc-tiles');
  if (tiles) tiles.append(tile); else content.append(tile);
  return tile;
}
