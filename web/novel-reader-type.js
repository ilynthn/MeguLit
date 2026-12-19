// SPDX-License-Identifier: GPL-3.0-or-later
import { syncReaderRange } from './novel-reader-controls.js';

/* 阅读器的字体与排版：日文、中文各设一套字体 / 字号 / 字重 / 行距 / 字距，旁边一段日中对照样文实时预览。
   字体列表里每个字体名都用它自己的字形画出来；MeguLit 自带的字体和本机已装的系统字体都在里面。
   「自动」= 沿用阅读器原来的样子，不设就和以前完全一样。 */

export const TYPE_KEYS = ['ja', 'zh'];
export const AUTO = 'auto';
const blank = () => ({ font: AUTO, size: AUTO, weight: AUTO, lh: AUTO, track: AUTO });
export const typeDefaults = () => ({ ja: blank(), zh: blank() });

export function cleanType(value) {
  const out = typeDefaults();
  if (!value || typeof value !== 'object') return out;
  for (const key of TYPE_KEYS) {
    const from = value[key];
    if (!from || typeof from !== 'object') continue;
    const number = (field, min, max) => {
      const n = Number(from[field]);
      return from[field] !== AUTO && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : AUTO;
    };
    out[key] = {
      font: typeof from.font === 'string' && from.font.length < 120 ? from.font : AUTO,
      size: number('size', 12, 40), weight: number('weight', 100, 900), lh: number('lh', 1.2, 3), track: number('track', -0.05, 0.4)
    };
  }
  return out;
}

/* 随书附带的字体（web/fonts），名字用它们自己的字形显示 */
export const BUNDLED = [
  { id: 'meg-serif', label: 'Noto Serif JP', note: 'MeguLit', stack: '"MeguLit Serif", "Noto Serif JP", serif', file: 'fonts/NotoSerifJP.woff2' },
  { id: 'meg-sans', label: 'Noto Sans JP', note: 'MeguLit', stack: '"MeguLit Sans", "Noto Sans JP", sans-serif', file: 'fonts/NotoSansJP.woff2' }
];
/* 常见的日文 / 中文系统字体；本机装了哪些再用下面的测量判断 */
const COMMON = ['Yu Mincho', 'Yu Gothic', 'Meiryo', 'MS Mincho', 'MS Gothic', 'BIZ UDMincho', 'BIZ UDGothic', 'HGMinchoE', 'Microsoft YaHei', 'SimSun',
  'SimHei', 'KaiTi', 'FangSong', 'DengXian', 'NSimSun', 'Microsoft JhengHei', 'MingLiU', 'PMingLiU', 'Noto Serif SC', 'Noto Sans SC', 'Source Han Serif SC',
  'Source Han Sans SC', 'LXGW WenKai', 'Georgia', 'Cambria', 'Segoe UI', 'Times New Roman'];

const PROBE = '日本語の永字八法 あアぁ漢字 Hamburgefonstiv';
let measuring;
export function hasFont(family) {
  try {
    measuring ??= document.createElement('canvas').getContext('2d');
    const width = font => { measuring.font = `32px ${font}`; return measuring.measureText(PROBE).width; };
    const quoted = `"${family.replace(/"/g, '')}"`;
    return ['monospace', 'serif', 'sans-serif'].some(base => width(`${quoted}, ${base}`) !== width(base));
  } catch { return false; }
}

/* 一串 font-family 里真正会用上的网页字体（MeguLit 自带、导入的）：排在它前面的字体本机都没装时才轮到它。
   分页前先把它载完：不然先按回退字体排好，字体到了字形一换，各段高度就变了、版面跳一下
   （CI 机器没有 Yu Mincho：先按 Yu Gothic 排，再换成 MeguLit Serif，第一段高了几像素）。
   前面的系统字体装着时不载（Chrome 的 document.fonts.load 会把列出来的网页字体都载上，6 MB 白载） */
const GENERIC = /^(?:serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-serif|ui-sans-serif|emoji|math)$/i;
const installed = new Map();
export async function loadUsedFonts(families) {
  const faces = [...(document.fonts || [])];
  const jobs = [];
  for (const list of families) {
    for (const raw of String(list || '').match(/"[^"]*"|'[^']*'|[^,]+/g) || []) {
      const family = raw.trim().replace(/^["']|["']$/g, '');
      if (!family) continue;
      const own = faces.filter(face => face.family.replace(/^["']|["']$/g, '') === family);
      if (own.length) { jobs.push(...own.filter(face => face.status !== 'loaded').map(face => face.load().catch(() => null))); break; }
      if (GENERIC.test(family)) break;
      if (!installed.has(family)) installed.set(family, hasFont(family));
      if (installed.get(family)) break;
    }
  }
  await Promise.all(jobs);
}

let systemList;
export async function systemFonts() {
  if (systemList) return systemList;
  let names = [];
  try {
    if (typeof window.queryLocalFonts === 'function') names = [...new Set((await window.queryLocalFonts()).map(font => font.family))];
  } catch { /* 没给权限就用常见字体清单 */ }
  if (!names.length) names = COMMON.filter(hasFont);
  systemList = names.sort((a, b) => a.localeCompare(b, 'ja')).map(name => ({ id: 'sys:' + name, label: name, note: '', stack: `"${name.replace(/"/g, '')}"` }));
  return systemList;
}

export const STACKS = {
  serif: 'var(--read-serif, "Noto Serif SC", "Songti SC", SimSun, serif)',
  sans: '"Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
};
export function stackOf(id, system = []) {
  if (id === 'serif' || id === 'sans') return STACKS[id];
  const hit = BUNDLED.find(font => font.id === id) || system.find(font => font.id === id);
  if (hit) return hit.stack + ', ' + STACKS.serif;
  return id.startsWith('sys:') ? `"${id.slice(4).replace(/"/g, '')}", ${STACKS.serif}` : '';
}

const FACE = BUNDLED.map(font => `@font-face{font-family:"MeguLit ${font.id === 'meg-serif' ? 'Serif' : 'Sans'}";src:url("${font.file}") format("woff2");font-weight:200 900;font-display:swap}`).join('');

/* 哪个语言是正文、哪个是译文：中文书的正文用中文那套，其余按日文书算 */
export const roles = bookLang => {
  const main = /^(?:zh|chi|zho|cmn)/i.test(bookLang || '') ? 'zh' : 'ja';
  return { main, translation: main === 'ja' ? 'zh' : 'ja' };
};

/* 行高落在 4px 网格上：字号 × 行距取最近的 4 的倍数，再换回比例（行距仍是相对字号的数，嵌套的小字照样按比例） */
export const gridLineHeight = (size, lh) => String(Math.round(Math.max(4, Math.round(size * lh / 4) * 4) / size * 10000) / 10000);

/* 把设置写成阅读器根节点上的 CSS 变量；自动的项不写，保持原来的样式 */
export function applyType(root, prefs, bookLang, system = []) {
  const { main, translation } = roles(bookLang);
  const type = prefs.type;
  const set = (name, value) => { if (value === '' || value == null) root.style.removeProperty(name); else root.style.setProperty(name, value); };
  const mine = type[main], theirs = type[translation];
  const stack = id => id === AUTO ? '' : stackOf(id, system);
  set('--nr-font', stack(mine.font) || stackOf(prefs.font) || STACKS.serif);
  set('--nr-weight', mine.weight === AUTO ? (prefs.paper === 'bold' ? '700' : '400') : String(mine.weight));
  set('--nr-lh', gridLineHeight(prefs.size, mine.lh === AUTO ? prefs.lineHeight : mine.lh));
  set('--nr-track', mine.track === AUTO ? '' : mine.track + 'em');
  set('--nr-tr-font', stack(theirs.font));
  set('--nr-tr-size', theirs.size === AUTO ? '' : theirs.size + 'px');
  set('--nr-tr-weight', theirs.weight === AUTO ? '' : String(theirs.weight));
  set('--nr-tr-lh', theirs.lh === AUTO ? '' : String(theirs.lh));
  set('--nr-tr-track', theirs.track === AUTO ? '' : theirs.track + 'em');
}

const text = {
  zh: { title: '字体与排版', back: '主题与设置', ja: '日文', zh: '中文', main: '正文', translation: '译文', font: '字体', size: '字号', weight: '字重', lh: '行距', track: '字距',
    auto: '自动', reset: '恢复默认', search: '找字体', bundled: 'MeguLit 自带', system: '系统字体', preview: '实时预览',
    ja1: '放課後の図書館は、昼間とはまるで別の場所のようだった。', zh1: '放学后的图书馆，仿佛与白天截然不同的另一个地方。',
    ja2: '「また来たんだ。今日は貸出カードを持ってきた？」', zh2: '“你又来了啊。今天带借阅卡了吗？”', none: '没有找到' },
  en: { title: 'Fonts and typesetting', back: 'Theme and settings', ja: 'Japanese', zh: 'Chinese', main: 'Text', translation: 'Translation', font: 'Font', size: 'Size', weight: 'Weight', lh: 'Line height', track: 'Spacing',
    auto: 'Auto', reset: 'Reset', search: 'Find a font', bundled: 'Bundled with MeguLit', system: 'System fonts', preview: 'Live preview',
    ja1: '放課後の図書館は、昼間とはまるで別の場所のようだった。', zh1: '放学后的图书馆，仿佛与白天截然不同的另一个地方。',
    ja2: '「また来たんだ。今日は貸出カードを持ってきた？」', zh2: '“你又来了啊。今天带借阅卡了吗？”', none: 'No match' },
  ja: { title: 'フォントと組版', back: 'テーマと設定', ja: '日本語', zh: '中国語', main: '本文', translation: '訳文', font: 'フォント', size: '文字サイズ', weight: '太さ', lh: '行間', track: '字間',
    auto: '自動', reset: '初期値に戻す', search: 'フォントを探す', bundled: 'MeguLit 同梱', system: 'システムフォント', preview: 'ライブプレビュー',
    ja1: '放課後の図書館は、昼間とはまるで別の場所のようだった。', zh1: '放学后的图书馆，仿佛与白天截然不同的另一个地方。',
    ja2: '「また来たんだ。今日は貸出カードを持ってきた？」', zh2: '“你又来了啊。今天带借阅卡了吗？”', none: '見つかりません' }
};
export const typeText = locale => text[locale] || text.zh;

const FIELDS = [
  { key: 'size', min: 15, max: 30, step: 1, unit: 'px' },
  { key: 'weight', min: 100, max: 900, step: 100, unit: '' },
  { key: 'lh', min: 1.2, max: 3, step: 0.05, unit: '' },
  { key: 'track', min: -0.05, max: 0.4, step: 0.01, unit: 'em' }
];

export function typeStyle() {
  if (document.querySelector('style[data-novel-type]')) return;
  const style = document.createElement('style');
  style.dataset.novelType = '';
  style.textContent = FACE + `
.nr-type{gap:12px}.nr-type>*{flex:none}
.nr-type-preview{display:grid;gap:6px;padding:14px 16px;border-radius:14px;background:var(--nr-paper);color:var(--nr-ink);box-shadow:inset 0 0 0 1px var(--nr-rule)}
.nr-type-preview p{margin:0;overflow-wrap:anywhere}
.nr-type-preview small{font:500 10px/1 var(--t-mono,monospace);letter-spacing:.14em;opacity:.55;text-transform:uppercase}
.nr-type-tabs{display:grid;grid-template-columns:1fr 1fr;gap:3px;padding:3px;border-radius:12px;background:var(--nr-chip)}
.nr-type-tabs button{min-height:34px;border-radius:9px;font-size:13px}.nr-type-tabs button small{display:block;font-size:10px;opacity:.6}
.nr-type-tabs button[aria-pressed="true"]{background:var(--nr-pressed)}
.nr-type-find{width:100%;box-sizing:border-box;padding:8px 12px;border-radius:10px;border:1px solid var(--nr-rule);background:var(--nr-chip);color:inherit;font-size:13px}
.nr-type-fonts{display:grid;gap:2px;min-height:150px;max-height:220px;overflow:auto;padding:3px;border-radius:12px;background:var(--nr-chip);scrollbar-width:thin}
.nr-type-fonts h4{margin:8px 8px 2px;font:600 10px/1 var(--t-mono,monospace);letter-spacing:.16em;opacity:.55;text-transform:uppercase}
.nr-type-font{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:7px 10px;border-radius:9px;text-align:left;width:100%}
.nr-type-font span:first-child{font-size:17px;line-height:1.35;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nr-type-font span:last-child{font-size:15px;opacity:.7;white-space:nowrap}
.nr-type-font:hover{background:var(--nr-pressed)}.nr-type-font[aria-pressed="true"]{background:var(--nr-pressed);box-shadow:inset 3px 0 0 var(--nr-accent-ui)}
.nr-type-field{display:grid;grid-template-columns:48px minmax(0,1fr) 92px;gap:10px;align-items:center;font-size:12.5px}
.nr-type-field input[type=range]{width:100%}.nr-type-field output{text-align:right;font:500 11.5px var(--t-mono,monospace);opacity:.8}
.nr-type-field button{font-size:11px;opacity:.7}
.nr-type-reset{align-self:flex-start;padding:7px 14px;border-radius:10px;font-size:12px;background:var(--nr-chip)}
.novel-reader .nr-body{letter-spacing:var(--nr-track,.02em)}
.novel-reader[data-bilingual="true"] .nr-paragraph-translation:not([hidden]){font-family:var(--nr-tr-font,inherit);font-size:var(--nr-tr-size,max(13px,calc(var(--nr-size) * .86)));font-weight:var(--nr-tr-weight,400);line-height:var(--nr-tr-lh,1.65);letter-spacing:var(--nr-tr-track,inherit)}
`;
  document.head.append(style);
}

export function typePanel(prefs, bookLang, locale, esc) {
  const t = typeText(locale);
  const { main } = roles(bookLang);
  return `<div class="nr-panel-head"><b>${esc(t.title)}</b></div>
    <div class="nr-settings nr-panel-body nr-type" data-type-panel>
      <div class="nr-type-preview" data-type-preview aria-label="${esc(t.preview)}"><small>${esc(t.preview)}</small>
        <p data-tp="ja1" lang="ja">${esc(t.ja2)}</p><p data-tp="zh1" lang="zh">${esc(t.zh2)}</p></div>
      <div class="nr-type-tabs" role="group">${TYPE_KEYS.map(key => `<button type="button" data-type-tab="${key}" aria-pressed="${key === main}">${esc(t[key])}<small>${esc(key === main ? t.main : t.translation)}</small></button>`).join('')}</div>
      <input class="nr-type-find" type="search" data-type-find placeholder="${esc(t.search)}" aria-label="${esc(t.search)}" spellcheck="false">
      <div class="nr-type-fonts" data-type-fonts></div>
      ${FIELDS.map(field => `<div class="nr-type-field" data-type-field="${field.key}"><span>${esc(t[field.key])}</span>
        <input type="range" min="${field.min}" max="${field.max}" step="${field.step}" aria-label="${esc(t[field.key])}"><output></output></div>`).join('')}
      <button type="button" class="nr-type-reset" data-type-reset>${esc(t.reset)}</button>
      <button class="nr-custom nr-custom-back" type="button">${esc(t.back)}</button>
    </div>`;
}

const fmt = (key, value) => key === 'weight' ? String(Math.round(value)) : key === 'lh' ? Number(value).toFixed(2) : key === 'track' ? Number(value).toFixed(2) + 'em' : Math.round(value) + 'px';

/* ctx: { prefs, bookLang, locale, esc, panelEl, save, apply, relayout, back } */
export function bindType(ctx) {
  const { prefs, bookLang, locale, esc, panelEl, save, setSize, apply, relayout, back } = ctx;
  const t = typeText(locale);
  const { main } = roles(bookLang);
  let tab = main, system = [], filter = '';
  const fontsEl = panelEl.querySelector('[data-type-fonts]');
  const auto = { size: prefs.size, weight: prefs.paper === 'bold' ? 700 : 400, lh: prefs.lineHeight, track: 0.02 };
  const autoOf = key => key !== 'size' ? auto[key] : tab === main ? prefs.size : Math.max(13, Math.round(prefs.size * 0.86));
  const valueOf = key => { const v = prefs.type[tab][key]; return v === AUTO ? autoOf(key) : v; };

  const paintPreview = () => {
    const preview = panelEl.querySelector('[data-type-preview]');
    const { translation } = roles(bookLang);
    for (const p of preview.querySelectorAll('[data-tp]')) {
      const key = p.lang === 'ja' ? 'ja' : 'zh';
      const set = prefs.type[key], isMain = key === main;
      p.style.fontFamily = (set.font === AUTO ? '' : stackOf(set.font, system)) || (isMain ? '' : 'inherit');
      p.style.fontSize = (set.size === AUTO ? (isMain ? prefs.size : Math.max(13, Math.round(prefs.size * 0.86))) : isMain ? prefs.size : set.size) + 'px';
      p.style.fontWeight = set.weight === AUTO ? '400' : String(set.weight);
      p.style.lineHeight = String(set.lh === AUTO ? (isMain ? prefs.lineHeight : 1.65) : set.lh);
      p.style.letterSpacing = set.track === AUTO ? '.02em' : set.track + 'em';
      p.style.opacity = key === translation ? '.8' : '1';
    }
  };
  const paintFields = () => {
    for (const field of FIELDS) {
      const row = panelEl.querySelector(`[data-type-field="${field.key}"]`);
      const input = row.querySelector('input'), out = row.querySelector('output');
      const mainSize = field.key === 'size' && tab === main;
      const value = mainSize ? prefs.size : valueOf(field.key);
      syncReaderRange(input, value);
      out.value = fmt(field.key, value) + (prefs.type[tab][field.key] === AUTO && !mainSize ? ' · ' + t.auto : '');
    }
  };
  const paintFonts = () => {
    const needle = filter.trim().toLowerCase();
    const current = prefs.type[tab].font;
    const item = font => `<button type="button" class="nr-type-font" data-type-font="${esc(font.id)}" aria-pressed="${current === font.id}" style="font-family:${esc(font.stack)}"><span>${esc(font.label)}</span><span lang="ja">あア永 Aa</span></button>`;
    const pick = list => list.filter(font => !needle || font.label.toLowerCase().includes(needle));
    const bundled = pick(BUNDLED), sys = pick(system);
    const autoRow = !needle ? `<button type="button" class="nr-type-font" data-type-font="${AUTO}" aria-pressed="${current === AUTO}"><span>${esc(t.auto)}</span><span></span></button>` : '';
    fontsEl.innerHTML = autoRow + (bundled.length ? `<h4>${esc(t.bundled)}</h4>${bundled.map(item).join('')}` : '') +
      (sys.length ? `<h4>${esc(t.system)}</h4>${sys.map(item).join('')}` : '') + (!bundled.length && !sys.length ? `<h4>${esc(t.none)}</h4>` : '');
  };
  const repaint = () => { paintFonts(); paintFields(); paintPreview(); };

  const commit = (relayoutNeeded = false) => { save(); apply(system); paintPreview(); if (relayoutNeeded) relayout(); };
  panelEl.querySelectorAll('[data-type-tab]').forEach(button => {
    button.onclick = () => {
      tab = button.dataset.typeTab;
      for (const other of panelEl.querySelectorAll('[data-type-tab]')) other.setAttribute('aria-pressed', String(other === button));
      repaint();
    };
  });
  panelEl.querySelector('[data-type-find]').oninput = event => { filter = event.target.value; paintFonts(); };
  fontsEl.onclick = event => {
    const button = event.target.closest('[data-type-font]');
    if (!button) return;
    prefs.type[tab].font = button.dataset.typeFont;
    paintFonts(); commit(true);
  };
  for (const field of FIELDS) {
    const row = panelEl.querySelector(`[data-type-field="${field.key}"]`);
    row.querySelector('input').oninput = event => {
      const value = event.target.valueAsNumber;
      const mainSize = field.key === 'size' && tab === main;
      if (mainSize) {
        setSize(value);
        paintFields();
        paintPreview();
        return;
      }
      prefs.type[tab][field.key] = value;
      paintFields(); commit(true);
    };
  }
  panelEl.querySelector('[data-type-reset]').onclick = () => {
    prefs.type[tab] = blank();
    if (tab === main) setSize(19);
    repaint(); commit(true);
  };
  panelEl.querySelector('.nr-custom-back').onclick = back;
  repaint();
  systemFonts().then(list => { system = list; if (fontsEl.isConnected) { repaint(); apply(system); } });
}
