// SPDX-License-Identifier: GPL-3.0-or-later
/* 语言分区：一排直接点的文字切换（日语　英语），首页搜索框左边用它，别的页面也可以用。
   用法：
     const tabs = languageTabs({ locale, key: 'megulit.homeLanguage', onChange: code => … });
     row.append(tabs.bar);
     const code = tabs.start(await learningLanguage(api));     // 停在哪种：上次在这里选的，没选过就是正在学的
     tabs.show(['ja', 'en']);                                   // 只列有内容的；只剩一种时整排收起来
     tabs.current                                               // 现在停在哪种
   选了哪种只记在自己的 key 里；用户在学习页选的学习语言只读不写。
   样子用的是 .hd-switch / .hd-sw（home-discover.css），页面要自己的样子就传 classes。 */
import { languageName } from './learning-language.js';

const LABEL = { zh: '作品的语言', en: 'Language', ja: '作品の言語' }, LEARNING = 'megulit-learning-language';
const read = key => { try { return localStorage.getItem(key) || ''; } catch { return ''; } };
/* 正在学的语言：学习页选着的那种；没选过就是学得最多的那种；什么都还没学就是日语 */
export async function learningLanguage(api) {
  let list = []; try { list = await api('learning_languages'); } catch { /* 读不到就按日语 */ }
  const codes = (Array.isArray(list) ? list : []).map(one => one?.language).filter(Boolean), kept = read(LEARNING);
  return codes.includes(kept) ? kept : codes[0] || 'ja';
}
export function languageTabs({ locale = 'zh', key, onChange, classes = { bar: 'hd-switch hd-langs', tab: 'hd-sw' } }) {
  const bar = document.createElement('div'); bar.className = classes.bar; bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', LABEL[locale] || LABEL.zh); bar.hidden = true;
  let current = '', codes = [];
  function draw() {
    bar.hidden = codes.length < 2;
    bar.replaceChildren(...codes.map(code => {
      const tab = document.createElement('button'); tab.type = 'button'; tab.className = classes.tab; tab.dataset.language = code; tab.lang = ''; tab.setAttribute('role', 'tab');
      tab.textContent = languageName(code, locale); tab.setAttribute('aria-selected', String(code === current)); return tab;
    }));
  }
  function pick(code) {
    if (!code || code === current) return;
    current = code; try { localStorage.setItem(key, code); } catch { /* 存不进就只在这次有效 */ }
    for (const tab of bar.children) tab.setAttribute('aria-selected', String(tab.dataset.language === code));
    onChange?.(code);
  }
  bar.addEventListener('click', event => { const tab = event.target.closest('[data-language]'); if (tab) { event.stopPropagation(); pick(tab.dataset.language); } });
  return { bar, get current() { return current; },
    start(fallback = 'ja') { current = read(key) || fallback; return current; },
    /* 停着的那种一直在列里：内容少是少，不把人赶到别的语言去 */
    show(list) { const next = [...new Set([...list, ...(list.includes(current) ? [] : [current])].filter(Boolean))]; if (next.join() === codes.join()) return; codes = next; const focused = bar.contains(document.activeElement); draw(); if (focused) bar.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true }); } };
}
