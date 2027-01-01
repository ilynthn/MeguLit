// SPDX-License-Identifier: GPL-3.0-or-later
/* 大卡右栏：标题、译名、类型和年份、几行资料（评分、难度、长度、类型、制作或作者）、简介，底下是进度和按钮。
   游戏、影视、漫画、小说同一套排法、同样的间距（2027-01-01 店主）。没有数据的行不出现；简介只放整句、最多四行，放不下就少放一句，不渐隐。
   「已适配」写在类型和年份那一行里；没适配的什么都不写。进度在按钮上面，一条细线隔开，和资料行同一列：一个主数字加一句说明，四种类型一个样子，还没开始的不出现。
   高度富余时分给各块之间和行距，标题、资料和简介从上往下排，进度和按钮钉在底部。 */
import { kindName } from './work-kind.js';
import { genreNames, lengthOf, progressOf, sentences } from './home-works.js';

const WORDS = {
  zh: { score: '评分', level: '难度', length: '长度', genre: '类型', author: '作者', studio: '制作', director: '导演', progress: '进度', votes: (from, n) => `${from}${n ? ` ${n >= 1e4 ? `${Math.round(n / 1e3) / 10} 万` : n.toLocaleString('en') + ' '}人评分` : ''}`, ok: '已适配', okTip: 'MeguLit 已经适配这部' },
  en: { score: 'Rating', level: 'Level', length: 'Length', genre: 'Genre', author: 'Author', studio: 'Studio', director: 'Director', progress: 'Progress', votes: (from, n) => `${from}${n ? `, ${n.toLocaleString('en')} ratings` : ''}`, ok: 'Supported', okTip: 'MeguLit supports this game' },
  ja: { score: '評価', level: '難しさ', length: '長さ', genre: 'ジャンル', author: '作者', studio: '制作', director: '監督', progress: '進み具合', votes: (from, n) => `${from}${n ? ` ${n >= 1e4 ? `${Math.round(n / 1e3) / 10}万` : n.toLocaleString('en')}人` : ''}`, ok: '対応済み', okTip: 'MeguLit が対応しています' }
};
export const supported = (work, esc, locale) => work.kind === 'game' && work.seed ? `<span class="hd-ok" title="${esc((WORDS[locale] || WORDS.zh).okTip)}">${esc((WORDS[locale] || WORDS.zh).ok)}</span>` : '';

/* level：{ name, band }，难度数据有了才有（band 0–5 亮几段） */
export function cardInfo(work, { esc, locale, labels, sub, acts, level = null }) {
  const w = WORDS[locale] || WORDS.zh, rows = [], row = (name, key, html) => rows.push(`<div data-fact="${name}"><dt>${esc(w[key || name])}</dt><dd>${html}</dd></div>`);
  /* 评分的人太少时分数不作数 */
  if (work.score > 0 && (work.votes >= 50 || work.kind !== 'game')) row('score', '', `<strong>${work.score.toFixed(1)}</strong>${esc(w.votes(work.from, work.votes))}`);
  if (level) row('level', '', `${esc(level.name)}<span class="hc-level" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map(i => `<i${i <= level.band ? ' class="on"' : ''}></i>`).join('')}</span>`);
  const length = lengthOf(work, locale), genres = genreNames(work, labels, locale);
  if (length) row('length', '', esc(length));
  if (genres.length) row('genre', '', genres.map(name => `<span>${esc(name)}</span>`).join(''));
  if (work.maker) row('maker', work.makerKind, esc(work.maker));
  const now = progressOf(work, locale), by = [`<span class="hc-kind">${esc(kindName(work.form, locale))}</span>`, work.year ? `<span>${work.year}</span>` : '', supported(work, esc, locale)].filter(Boolean).join('');
  return `<div class="hc-head${[...work.title].length > 26 ? ' is-long' : ''}"><h3 class="hc-title" lang="${esc(work.lang || 'ja')}">${esc(work.title)}</h3>${sub ? `<p class="hc-sub">${esc(sub)}</p>` : ''}<p class="hc-by">${by}</p></div>
   ${rows.length ? `<dl class="hc-facts">${rows.join('')}</dl>` : ''}<p class="hc-syn"></p>
   <div class="hc-foot">${now ? `<dl class="hc-now"><div><dt>${esc(w.progress)}</dt><dd><strong>${esc(now.main)}</strong>${esc(now.rest)}</dd></div></dl>` : ''}<p class="hd-state" data-state-for="${esc(work.vndb || '')}" hidden></p><div class="hc-acts">${acts}</div></div>`;
}

const px = value => parseFloat(value) || 0;
/* 放得下几句放几句；还是高出来就去掉最后面的资料行（制作、类型）。多出来的高度分给各块之间，最多分到 GAP_MAX，再多的留在按钮上面。
   waiting：简介还在路上，先按四行留出位置，来了上面的不动 */
const MAX_LINES = 4, GAP_MAX = 40;
export function fitCard(text, synopsis, { waiting = false } = {}) {
  const syn = text.querySelector('.hc-syn'); if (!syn || !text.clientHeight) return;
  const facts = [...text.querySelectorAll('.hc-facts>div')], css = getComputedStyle(text), room = text.clientHeight - px(css.paddingTop) - px(css.paddingBottom);
  for (const row of facts) row.hidden = false;
  text.style.setProperty('--hc-gap', ''); text.style.setProperty('--hc-row', '');
  const gap = px(css.getPropertyValue('--hc-gap-min')) || 16, line = px(getComputedStyle(syn).lineHeight);
  const blocks = () => [...text.children].filter(one => one !== syn && one.offsetHeight), tall = () => blocks().reduce((sum, one) => sum + one.offsetHeight, 0) + gap * (blocks().length - 1);
  const list = typeof synopsis === 'string' ? sentences(synopsis) : synopsis || [];
  syn.textContent = ''; let used = tall();
  for (let i = facts.length - 1; i > 1 && used + (list.length || waiting ? gap + line : 0) > room; i--) { facts[i].hidden = true; used = tall(); }
  const lines = Math.min(MAX_LINES, Math.floor((room - used - gap + 1) / line)); let said = '';
  const latin = /^[\x00-\u024f\u2000-\u206f]*$/.test(list[0] || '');
  for (const one of list) { const next = said + (said && latin ? ' ' : '') + one; syn.textContent = next; if (lines < 1 || syn.offsetHeight > lines * line + 2) { syn.textContent = said; break; } said = next; }
  syn.hidden = !said;
  const body = waiting ? Math.max(0, lines) * line + gap : said ? syn.offsetHeight + gap : 0, spare = Math.max(0, room - used - body), gaps = blocks().length - 1 + (body ? 1 : 0);
  const row = facts.filter(one => !one.hidden).length > 1 ? Math.min(6, Math.floor(spare / 3 / (facts.length - 1) / 2) * 2) : 0, left = spare - row * Math.max(0, facts.filter(one => !one.hidden).length - 1);
  text.style.setProperty('--hc-row', row + 'px'); text.style.setProperty('--hc-gap', Math.min(GAP_MAX, gap + Math.floor(left / Math.max(1, gaps))) + 'px');
}
