// SPDX-License-Identifier: GPL-3.0-or-later
// 404.html in the visitor's language: ?lang=, the saved choice, then the browser (pickLang, as on every other page).
// Chinese is the page's own text; ja and en come from i18n.js (nf.*).
import { I18N } from './i18n.js';
import { pickLang } from './core.mjs';

let saved = null;
try { saved = localStorage.getItem('megulit-lang'); } catch { /* private mode */ }
const lang = pickLang(new URLSearchParams(location.search).get('lang') || saved, navigator.languages || [navigator.language]);
if (lang !== 'zh') {
  const dict = I18N[lang];
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i]')) if (dict[el.dataset.i]) el.textContent = dict[el.dataset.i];
  document.title = `${dict['nf.doc']} · MeguLit`;
}
