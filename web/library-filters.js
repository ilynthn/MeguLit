// SPDX-License-Identifier: GPL-3.0-or-later
/* 游戏库筛选：类型、题材、品牌、时长、年代、游玩状态、适配、引擎、有没有中文版。
   作品资料（game.work）由 services/game-metadata.cjs 给出，类型、题材、时长的三语名称在 model.workLabels；
   这里只按它筛选、计数和显示。视觉和交互沿用书架分类（novel-categories.js）：可多选，每项后面是点下去以后剩几部。
   选中的条件存在 localStorage（megulit-library-filters），重启后还在；筛选按钮上的数字说明有几个条件在生效。
   2026-12-12 (user: 这个筛选栏首先放回去没有过渡动画 其次设计非常丑 很难用 必须好好优化): 面板改成胶囊下方的一块毛玻璃，
   左边列维度、右边放选项；已选条件汇总在顶部、能单独移除；选项多的维度能在里面搜；展开收起有过渡，能中途打断。 */
import { embedStatus, embedStatusName } from './embed-status.js';

const messages = {
  zh: {
    filter: '筛选', clear: '清空', total: count => `${count} 部`, pending: '作品资料更新中', hint: '选几个条件来筛选游戏库', find: facet => `在「${facet}」里找`, remove: name => `移除「${name}」`,
    kind: { gal: 'Galgame', otome: '乙女游戏', novel: '小说', comic: '漫画' },
    facets: { kind: '分类', genres: '类型', themes: '题材', brand: '品牌', length: '时长', year: '年代', play: '游玩', adapt: '适配', engine: '引擎', chinese: '中文', installed: '安装', source: '来源', time: '阅读时长' },
    year: { 2020: '2020 年以后', 2015: '2015–2019', 2010: '2010–2014', 2005: '2005–2009', 2000: '2000–2004', 1990: '2000 年以前' },
    play: { recent: '最近在玩', earlier: '之前玩过', never: '没开过' },
    chinese: { yes: '有中文版', no: '没有中文版' },
    installed: { yes: '已安装', no: '未安装' },
    source: { steam: 'Steam', folder: '游戏文件夹', scan: '自动发现', manual: '手动添加' },
    time: { 0: '还没读过', 1: '1 小时内', 2: '1–5 小时', 3: '5–20 小时', 4: '20 小时以上' }
  },
  en: {
    filter: 'Filter', clear: 'Clear all', total: count => count === 1 ? '1 game' : `${count} games`, pending: 'Updating work details', hint: 'Pick a few conditions to filter the library', find: facet => `Find in ${facet}`, remove: name => `Remove ${name}`,
    kind: { gal: 'Galgame', otome: 'Otome', novel: 'Novels', comic: 'Comics' },
    facets: { kind: 'Type', genres: 'Genre', themes: 'Theme', brand: 'Brand', length: 'Length', year: 'Year', play: 'Played', adapt: 'Support', engine: 'Engine', chinese: 'Chinese', installed: 'Installed', source: 'Source', time: 'Reading time' },
    year: { 2020: '2020 and later', 2015: '2015–2019', 2010: '2010–2014', 2005: '2005–2009', 2000: '2000–2004', 1990: 'Before 2000' },
    play: { recent: 'Playing lately', earlier: 'Played before', never: 'Never opened' },
    chinese: { yes: 'Has a Chinese release', no: 'No Chinese release' },
    installed: { yes: 'Installed', no: 'Not installed' },
    source: { steam: 'Steam', folder: 'Game folder', scan: 'Found by scan', manual: 'Added by hand' },
    time: { 0: 'Not read yet', 1: 'Under 1 hour', 2: '1–5 hours', 3: '5–20 hours', 4: 'Over 20 hours' }
  },
  ja: {
    filter: '絞り込み', clear: 'すべて解除', total: count => `${count} 本`, pending: '作品情報を更新中', hint: '条件を選んでライブラリを絞り込みます', find: facet => `「${facet}」内を検索`, remove: name => `「${name}」を外す`,
    kind: { gal: 'ギャルゲー', otome: '乙女ゲーム', novel: '小説', comic: '漫画' },
    facets: { kind: '種類', genres: 'ジャンル', themes: '題材', brand: 'ブランド', length: '長さ', year: '年代', play: 'プレイ', adapt: '対応', engine: 'エンジン', chinese: '中国語', installed: 'インストール', source: '入手元', time: '読書時間' },
    year: { 2020: '2020年以降', 2015: '2015–2019', 2010: '2010–2014', 2005: '2005–2009', 2000: '2000–2004', 1990: '2000年より前' },
    play: { recent: '最近プレイ中', earlier: '以前プレイ', never: '未プレイ' },
    chinese: { yes: '中国語版あり', no: '中国語版なし' },
    installed: { yes: 'インストール済み', no: '未インストール' },
    source: { steam: 'Steam', folder: 'ゲームフォルダー', scan: '自動検出', manual: '手動で追加' },
    time: { 0: 'まだ読んでいない', 1: '1 時間未満', 2: '1–5 時間', 3: '5–20 時間', 4: '20 時間以上' }
  }
};
export const filterMessages = locale => messages[locale] || messages.zh;

/* 每个分面：all 表示多选时要同时具备（类型、题材）；其余多选是「其中之一」。ordered 的按固定顺序排，别的按数量排。 */
const FACETS = [
  /* 2026-12-14 统一库的第一维：条目类型。游戏按作品资料（services/game-classification.cjs 的 otome 类型）分 Galgame / 乙女，书进库后加小说、漫画 */
  { key: 'kind', ordered: ['gal', 'otome', 'novel', 'comic'] },
  { key: 'genres', all: true }, { key: 'themes', all: true }, { key: 'brand' },
  { key: 'length', ordered: ['1', '2', '3', '4', '5'] },
  { key: 'year', ordered: ['2020', '2015', '2010', '2005', '2000', '1990'] },
  { key: 'play', ordered: ['recent', 'earlier', 'never'] },
  { key: 'adapt', ordered: ['verified', 'supported', 'pending', 'readonly', 'unsupported', 'unknown'] },
  { key: 'engine' }, { key: 'chinese', ordered: ['yes', 'no'] },
  /* 2026-12-14 管理视图一起加：装没装（游戏文件还在不在）、来源（Steam / 扫描文件夹 / 手动添加…）、累计阅读时长区间 */
  { key: 'installed', ordered: ['yes', 'no'] },
  { key: 'source', ordered: ['steam', 'folder', 'scan', 'manual'] },
  { key: 'time', ordered: ['0', '1', '2', '3', '4'] }
];
/* 阅读时长区间：没读过、1 小时内、1–5 小时、5–20 小时、20 小时以上 */
const timeBucket = seconds => !seconds ? '0' : seconds < 3600 ? '1' : seconds < 5 * 3600 ? '2' : seconds < 20 * 3600 ? '3' : '4';
const RECENT_SECONDS = 30 * 86400;
const yearBucket = year => year >= 2020 ? '2020' : year >= 2015 ? '2015' : year >= 2010 ? '2010' : year >= 2005 ? '2005' : year >= 2000 ? '2000' : '1990';

/* 一部游戏在每个分面上的值。没有作品资料的游戏在类型、题材、品牌、时长、年代、中文上没有值。 */
export function gameFacets(game, now = Date.now() / 1000) {
  const work = game.work;
  const played = game.lastPlayedAt || 0;
  const play = [played || game.readingSeconds ? (now - played <= RECENT_SECONDS ? 'recent' : 'earlier') : 'never'];
  /* 统一库里的书（library-items.js 的 bookItem）：只有类型（小说 / 漫画，书架服务分好的）和打开过没有；
     游戏才有的分面（引擎、适配、安装…）书上没有值，勾了这些条件书就不在结果里 */
  if (game.isBook) return { ...Object.fromEntries(FACETS.map(facet => [facet.key, []])), kind: [game.kind], play };
  return {
    kind: [work?.genres?.includes('otome') ? 'otome' : 'gal'],
    genres: work?.genres || [], themes: work?.themes || [],
    brand: (work?.developers || []).map(item => item.id),
    length: work?.length ? [String(work.length)] : [],
    year: work?.year ? [yearBucket(work.year)] : [],
    play,
    adapt: [embedStatus(game, 'en').kind],
    engine: game.engine ? [game.engine] : [],
    chinese: work ? [work.chinese ? 'yes' : 'no'] : [],
    installed: [game.available ? 'yes' : 'no'],
    source: [game.source || 'manual'],
    time: [timeBucket(game.readingSeconds)]
  };
}

export const emptyFilters = () => Object.fromEntries(FACETS.map(facet => [facet.key, []]));
export const filtersActive = state => FACETS.some(facet => state[facet.key].length > 0);
export function matchesFilters(values, state) {
  return FACETS.every(({ key, all }) => !state[key].length ||
    (all ? state[key].every(item => values[key].includes(item)) : state[key].some(item => values[key].includes(item))));
}

/* games：当前搜索词下的全部游戏（和结果用的是同一组）。
   -> {total: 符合条件的部数, facets: [{key, selected: 选了几项, options: [{key, count, selected}]}]}。
   count 是点下去以后剩几部：要同时具备的分面是「再加上这一项」，其余分面是「这个分面只看这一项」。点了会变空的选项不列。 */
export function filterOptions(games, state, now = Date.now() / 1000) {
  const rows = games.map(game => gameFacets(game, now));
  const count = next => rows.filter(values => matchesFilters(values, next)).length;
  const facets = FACETS.map(({ key, all, ordered }) => {
    const values = [...new Set(rows.flatMap(row => row[key]))];
    /* 页签列不列只看这一组游戏本身：所有游戏在这个分面上都一样（比如全都有中文版）才不列；
       选了别的条件以后页签不会跟着消失。 */
    const useful = values.some(item => rows.some(row => !row[key].includes(item)));
    if (!useful && !state[key].length) return null;
    const options = [...new Set([...values, ...state[key]])].map(item => ({ key: item, selected: state[key].includes(item),
      count: count({ ...state, [key]: all ? [...new Set([...state[key], item])] : [item] }) }))
      .filter(item => item.count || item.selected);
    options.sort(ordered ? (x, y) => ordered.indexOf(x.key) - ordered.indexOf(y.key) : (x, y) => y.count - x.count || x.key.localeCompare(y.key));
    return { key, selected: state[key].length, options };
  }).filter(Boolean);
  return { total: count(state), facets };
}

const STORE = 'megulit-library-filters';
const state = emptyFilters();
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
  for (const { key } of FACETS) if (Array.isArray(saved[key])) state[key] = saved[key].filter(item => typeof item === 'string').slice(0, 200);
} catch {}
const remember = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch {} };
let open = false;
let tab = 'genres';
const finds = {};
const MANY = 12;
/* 游戏库列表（series-library.js 的 libraryEntries）按它取结果。 */
export const libraryFilter = {
  active: () => filtersActive(state),
  passes: game => matchesFilters(gameFacets(game), state)
};

/* 一个条件的显示名：类型、题材、时长取 model.workLabels，品牌取作品资料里的名字，其余取上面的三语文案 */
export function filterValueName(facet, key, list, labels, locale) {
  const text = filterMessages(locale);
  if (facet === 'genres' || facet === 'themes' || facet === 'length') return labels?.[facet]?.[key]?.[locale] || labels?.[facet]?.[key]?.zh || key;
  if (facet === 'brand') return list.find(game => game.work?.developers.some(item => item.id === key))?.work.developers.find(item => item.id === key).name || key;
  if (facet === 'adapt') return embedStatusName(key, locale);
  if (facet === 'engine') return key;
  return text[facet]?.[key] || key;
}
/* 管理视图在网格上方把已选条件排成胶囊（library-manage.js）：列出、单个移除、全部清空。面板和胶囊用的是同一份 state。 */
export function appliedFilters(list, labels, locale) {
  const text = filterMessages(locale);
  return FACETS.flatMap(({ key }) => state[key].map(item => ({ facet: key, key: item, facetName: text.facets[key], name: filterValueName(key, item, list, labels, locale) })));
}
export function removeFilter(facet, key) {
  if (!state[facet]) return;
  state[facet] = state[facet].filter(item => item !== key);
  remember();
}
export function clearFilters() {
  Object.assign(state, emptyFilters());
  remember();
}
/* 管理视图的筛选浮层（library-manage.js）：勾一项、整体快照（存成动态合集）、整体换上（套用动态合集） */
export function toggleFilter(facet, key) {
  if (!state[facet]) return;
  state[facet] = state[facet].includes(key) ? state[facet].filter(item => item !== key) : [...state[facet], key];
  remember();
}
export const filterSnapshot = () => Object.fromEntries(FACETS.map(({ key }) => [key, [...state[key]]]));
export function applyFilters(next) {
  for (const { key } of FACETS) state[key] = Array.isArray(next?.[key]) ? next[key].filter(item => typeof item === 'string').slice(0, 200) : [];
  remember();
}
/* 一组条件（动态合集存的那种）下这部游戏在不在 */
export function passesFilters(game, filters, now = Date.now() / 1000) {
  const full = { ...emptyFilters() };
  for (const { key } of FACETS) if (Array.isArray(filters?.[key])) full[key] = filters[key];
  return matchesFilters(gameFacets(game, now), full);
}

const funnel = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16l-6.2 7.4V18l-3.6 2v-7.6Z"/></svg>';

/* 筛选按钮放进搜索胶囊右侧，面板展开在胶囊下方。games() 给出当前搜索词下的全部游戏，labels() 给出 model.workLabels，
   pending() 表示作品资料还没取全；onChange 在条件变了以后重画结果。 */
export function mountLibraryFilters({ pod, side, locale, esc, games, labels, pending = () => false, onChange, intercept = () => false }) {
  const text = filterMessages(locale);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-button lf-toggle';
  button.setAttribute('aria-label', text.filter);
  button.title = text.filter;
  button.setAttribute('aria-controls', 'library-filters');
  const panel = document.createElement('div');
  panel.className = 'lf-panel';
  panel.id = 'library-filters';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', text.filter);
  side.prepend(button);
  pod.append(panel);

  const name = (facet, key, list) => filterValueName(facet, key, list, labels(), locale);

  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let closing = 0;
  /* open: shown at once, then the state flips on the next frame so opacity and position transition in. close: the state flips
     back, the panel hides when its transition ends. Either can start while the other is running. */
  function show(next) {
    const main = pod.closest('.main');
    open = next;
    button.setAttribute('aria-expanded', String(open));
    pod.classList.toggle('lf-open', open);
    main?.classList.toggle('lf-open', open);
    main?.style.setProperty('--lf-height', (open ? panel.offsetHeight + 14 : 0) + 'px');
    const ticket = ++closing;
    if (open) {
      panel.hidden = false; draw();
      main?.style.setProperty('--lf-height', panel.offsetHeight + 14 + 'px');
      if (reduced()) { panel.dataset.lfState = 'open'; return; }
      panel.dataset.lfState = 'enter';
      requestAnimationFrame(() => requestAnimationFrame(() => { if (ticket === closing && open) panel.dataset.lfState = 'open'; }));
      return;
    }
    if (reduced() || panel.hidden) { panel.dataset.lfState = 'closed'; panel.hidden = true; return; }
    panel.dataset.lfState = 'closing';
    const done = () => { if (ticket === closing && !open) { panel.hidden = true; panel.dataset.lfState = 'closed'; } };
    panel.addEventListener('transitionend', event => { if (event.target === panel) done(); }, { once:true });
    setTimeout(done, 340);
  }

  /* the panel never runs past the window: it takes the room under the search pod, and its body scrolls inside */
  const fit = () => {
    if (panel.hidden) return;
    const box = pod.getBoundingClientRect(), width = panel.offsetWidth, centre = box.left + box.width / 2;
    panel.style.maxHeight = Math.max(180, innerHeight - box.bottom - 26) + 'px';
    /* centred on the pod, but kept 16 px inside the window on both sides */
    const left = Math.min(Math.max(centre - width / 2, 16), innerWidth - 16 - width);
    panel.style.setProperty('--lf-shift', (left - (centre - width / 2)) + 'px');
  };
  addEventListener('resize', fit);
  function draw() {
    const list = games();
    const { total, facets } = filterOptions(list, state);
    const active = filtersActive(state);
    const selected = FACETS.reduce((sum, facet) => sum + state[facet.key].length, 0);
    button.setAttribute('aria-expanded', String(open));
    button.classList.toggle('lf-on', active);
    button.innerHTML = funnel + (selected ? `<small>${selected}</small>` : '');
    if (panel.hidden) return;
    if (!facets.some(facet => facet.key === tab)) tab = facets[0]?.key || 'genres';
    const focused = panel.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
    const scroll = panel.querySelector('.lf-options')?.scrollTop || 0;
    const current = facets.find(facet => facet.key === tab);
    const find = (finds[tab] || '').trim().toLowerCase();
    const applied = FACETS.flatMap(({ key }) => state[key].map(item => ({ facet:key, key:item, name:name(key, item, list) })));
    const chips = current ? current.options.filter(item => !find || name(tab, item.key, list).toLowerCase().includes(find) || item.selected) : [];
    panel.innerHTML = `<div class="lf-head">
      <div class="lf-applied">${applied.length ? applied.map(item => `<button type="button" class="lf-tag" data-lf-applied-facet="${item.facet}" data-lf-applied-key="${esc(item.key)}" aria-label="${esc(text.remove(item.name))}" title="${esc(text.remove(item.name))}"><span>${esc(text.facets[item.facet])}</span>${esc(item.name)}<i aria-hidden="true">×</i></button>`).join('')
        : `<span class="lf-hint">${esc(text.hint)}</span>`}</div>
      <span class="lf-total" role="status">${esc(text.total(total))}${pending() ? ` · ${esc(text.pending)}` : ''}</span>
      ${active ? `<button type="button" class="lf-clear" data-lf-clear>${esc(text.clear)}</button>` : ''}
    </div>
    <div class="lf-body"><div class="lf-tabs" role="tablist" aria-orientation="vertical" aria-label="${esc(text.filter)}">${facets.map(facet =>
        `<button type="button" role="tab" class="lf-tab" data-lf-tab="${facet.key}" aria-selected="${facet.key === tab}" tabindex="${facet.key === tab ? 0 : -1}"${facet.selected ? ' data-lf-selected' : ''}>${
          esc(text.facets[facet.key])}${facet.selected ? `<small>${facet.selected}</small>` : ''}</button>`).join('')}</div>
      <div class="lf-pane">${current && current.options.length > MANY ? `<input class="lf-find" type="search" data-lf-find="${tab}" value="${esc(finds[tab] || '')}" placeholder="${esc(text.find(text.facets[tab]))}" aria-label="${esc(text.find(text.facets[tab]))}">` : ''}
      ${current ? `<div class="lf-options" role="group" aria-label="${esc(text.facets[tab])}">${chips.map(item =>
      `<button type="button" class="lf-chip" data-lf-facet="${tab}" data-lf-key="${esc(item.key)}" aria-pressed="${item.selected}">${
        esc(name(tab, item.key, list))}<small>${item.count}</small></button>`).join('')}</div>` : ''}</div></div>`;
    const options = panel.querySelector('.lf-options');
    if (options) options.scrollTop = scroll;
    if (focused) (focused.lfTab ? panel.querySelector(`[data-lf-tab="${focused.lfTab}"]`)
      : focused.lfFind ? panel.querySelector('[data-lf-find]')
      : focused.lfFacet ? panel.querySelector(`[data-lf-facet="${focused.lfFacet}"][data-lf-key="${CSS.escape(focused.lfKey || '')}"]`) : null
    )?.focus({ preventScroll: true });
    fit();
    const findBox = panel.querySelector('[data-lf-find]');
    if (findBox && focused?.lfFind) findBox.setSelectionRange(findBox.value.length, findBox.value.length);
  }

  /* 列表视图按面板的高度把封面往下让（library-filters.css）；窗口缩放后选项换行，高度跟着变。 */
  new ResizeObserver(() => pod.closest('.main')?.style.setProperty('--lf-height', (open ? panel.offsetHeight + 14 : 0) + 'px')).observe(panel);
  /* intercept：游戏库「管理」视图用自己的多栏浮层（library-manage.js），这个按钮交给它开关 */
  button.addEventListener('click', () => { if (intercept()) { if (open) show(false); return; } show(!open); });
  panel.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.lfTab) { tab = target.dataset.lfTab; draw(); return; }
    if ('lfClear' in target.dataset) Object.assign(state, emptyFilters());
    else if (target.dataset.lfAppliedFacet) {
      const { lfAppliedFacet: facet, lfAppliedKey: key } = target.dataset;
      state[facet] = state[facet].filter(item => item !== key);
    } else if (target.dataset.lfFacet) {
      const { lfFacet: facet, lfKey: key } = target.dataset;
      state[facet] = state[facet].includes(key) ? state[facet].filter(item => item !== key) : [...state[facet], key];
    } else return;
    remember();
    draw();
    onChange();
  });
  panel.addEventListener('input', event => { if (event.target.dataset.lfFind) { finds[event.target.dataset.lfFind] = event.target.value; draw(); } });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (event.target.dataset?.lfFind && event.target.value) return;
      event.stopPropagation(); show(false); button.focus(); return;
    }
    const at = event.target.dataset?.lfTab;
    const step = { ArrowDown:1, ArrowRight:1, ArrowUp:-1, ArrowLeft:-1 }[event.key];
    if (!at || (!step && !['Home','End'].includes(event.key))) return;
    event.preventDefault();
    const tabs = [...panel.querySelectorAll('[data-lf-tab]')], index = tabs.findIndex(b => b.dataset.lfTab === at);
    const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(index + step + tabs.length) % tabs.length];
    tab = next.dataset.lfTab; draw(); panel.querySelector(`[data-lf-tab="${tab}"]`)?.focus();
  });
  /* 点面板外面收起；按下和松开都在外面、没有拖动、没有选中文字、上面没有弹窗时才算，拖动封面墙不会把它关掉。 */
  let down = null;
  const outside = node => !panel.contains(node) && !button.contains(node);
  const onDown = event => { down = open && outside(event.target) ? { x:event.clientX, y:event.clientY } : null; };
  const onClick = event => {
    if (!panel.isConnected) { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('click', onClick, true); return; }
    const start = down; down = null;
    if (!open || !start || !outside(event.target) || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    if (document.querySelector('dialog:modal') || String(getSelection?.() || '')) return;
    show(false);
  };
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('click', onClick, true);
  /* 面板盖在封面墙上面：滚轮只滚选项，不去缩放或平移后面的墙。 */
  panel.addEventListener('wheel', event => event.stopPropagation());
  for (const type of ['pointerdown', 'mousedown', 'dblclick']) panel.addEventListener(type, event => event.stopPropagation());
  panel.hidden = !open; panel.dataset.lfState = open ? 'open' : 'closed';
  if (open) { pod.classList.add('lf-open'); pod.closest('.main')?.classList.add('lf-open'); }
  draw();
  return { update: draw };
}

/* 卡片和详情页上显示的类型、题材名称。limit 给了就只取最前面的几个（最贴切的排在前面）。 */
export function workTags(work, labels, locale, limit = Infinity) {
  const named = group => (work?.[group] || []).map(key => ({ group, key, name: labels?.[group]?.[key]?.[locale] || labels?.[group]?.[key]?.zh || key }));
  return [...named('genres'), ...named('themes')].slice(0, limit);
}
