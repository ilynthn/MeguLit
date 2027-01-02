// SPDX-License-Identifier: GPL-3.0-or-later
/* 背词页：勾几副一起背，一个按钮开始。从上到下：在背什么和今天的张数，开始按钮和每天的量，今天有卡的作品，牌组按大类排成几行（点开选）。
   什么都不勾时就背最上面写着的那一副，和 Anki 里点开它一样。牌组怎么分行、怎么勾在 anki-desk-model.js。 */
import { languageName } from './learning-language.js';
import { deskOf, everyItem, isOwn, isPicked, own, PACES, paceNumber, rowState, spread, toggle, toggleRow } from './anki-desk-model.js';
const WORDS = {
  zh: { start: '开始背词', due: '待复习', fresh: '新词', clear: '清空', today: '今天已背 {n}', none: '今天没有了', done: '今天的都背完了', later: '{n} 张 {m} 分钟后再来', empty: 'Anki 里还没有卡片，从这副开始', failed: '张数没读出来，再点一下',
    some: '{t} 等 {n} 部', mixed: '{t} 等 {n} 副', works: '共 {n} 部', decks: '共 {n} 副', on: '勾了 {n}', all: '整类一起勾', open: '展开', fold: '收起', search: '搜索牌组', missing: '没有这个牌组', mine: 'MeguLit 制卡用的牌组',
    row: { decks: '我的 Anki 卡组', game: '游戏', manga: '漫画', novel: '小说', video: '影视', news: '新闻', other: '其他', loose: '没分作品的卡' },
    day: '今天', next: '明天', pace: { none: '只复习', review: '复习为主', even: '均衡', more: '多学新词', own: '自定义' }, newStep: '每天新词', revStep: '每天最多复习', less: '减少', plus: '增加', saving: '正在存到 Anki', saved: '已保存到 Anki', shared: '「{t}」也会一起变', sharedMany: '「{t}」等 {n} 副也会一起变',
    curve: '记忆曲线', curveOn: '默认曲线', curveOwn: '按你自己的记录', curveOff: '按默认间隔来排', curveAsk: '点「好」后开启', curveWait: '重启 Anki 后生效', curveFailed: '没能打开，Anki 里没有变', curveDisabled: '在 Anki 的插件里停用了', curveNote: '记忆曲线也会用在你自己的卡组上。到期日不变。随时能关。', curveOk: '好',
    tidy: '整理旧卡', tidyGo: '搬过去', tidyWill: '搬 {n} 张，只换牌组，排期不变', tidyStay: '{n} 张认不出作品，留在原处', tidyNone: '没有要搬的卡', tidyDone: '搬好了，共 {n} 张', tidyBack: '放回去', tidyReturned: '{n} 张放回原处了', tidyKept: '{n} 张你后来挪过，没动', tidyLast: '上次搬了 {n} 张', tidyChanged: '刚才有变化，再看一眼', cards: '{n} 张',
    errors: { ANKI_REVIEWING: '正在背词，结束这一轮再整理', ANKI_TIDY_PROFILE: 'Anki 现在开着的是另一个用户，换回来再放回去', ANKI_TIDY_UNDONE: '这次已经放回去了', ANKI_TIDY_RECORD: '上次搬动的记录读不出来，这次先不动' } },
  en: { start: 'Start studying', due: 'due', fresh: 'new words', clear: 'Clear', today: '{n} done today', none: 'Nothing left today', done: 'All done for today', later: '{n} back in {m} min', empty: 'No cards in Anki yet. Start with this one', failed: 'The counts could not be read; try once more',
    some: '{t} and others, {n} in all', mixed: '{t} and others, {n} in all', works: '{n} in all', decks: '{n} in all', on: '{n} ticked', all: 'Tick the whole group', open: 'Expand', fold: 'Collapse', search: 'Search decks', missing: 'No deck by that name', mine: 'The deck MeguLit adds its cards to',
    row: { decks: 'My Anki decks', game: 'Games', manga: 'Comics', novel: 'Novels', video: 'Shows & films', news: 'News', other: 'Other', loose: 'Cards without a title' },
    day: 'Today', next: 'Tomorrow', pace: { none: 'Reviews only', review: 'Mostly reviews', even: 'Balanced', more: 'More new words', own: 'Custom' }, newStep: 'New words a day', revStep: 'Reviews a day, at most', less: 'Fewer', plus: 'More', saving: 'Saving to Anki', saved: 'Saved to Anki', shared: '“{t}” changes too', sharedMany: '“{t}” and others change too, {n} in all',
    curve: 'Memory curve', curveOn: 'Default curve', curveOwn: 'From your own reviews', curveOff: 'Default intervals', curveAsk: 'On once you press OK', curveWait: 'On after Anki restarts', curveFailed: 'Could not turn it on; Anki is unchanged', curveDisabled: 'Disabled among Anki’s add-ons', curveNote: 'The memory curve also applies to your own decks. Due dates stay as they are. You can turn it off any time.', curveOk: 'OK',
    tidy: 'Sort older cards', tidyGo: 'Move them', tidyWill: 'Moves {n} cards to another deck; their schedule stays', tidyStay: '{n} stay: their title is not known', tidyNone: 'No cards to move', tidyDone: 'Done, {n} cards moved', tidyBack: 'Put them back', tidyReturned: '{n} cards are back where they were', tidyKept: '{n} you moved since then were left alone', tidyLast: 'Last time {n} cards were moved', tidyChanged: 'Something changed just now; please look again', cards: '{n} cards',
    errors: { ANKI_REVIEWING: 'You are in a review; finish it first', ANKI_TIDY_PROFILE: 'Anki is open with another profile; switch back first', ANKI_TIDY_UNDONE: 'These cards are already back', ANKI_TIDY_RECORD: 'The record of the last move cannot be read, so nothing was changed' } },
  ja: { start: '暗記を始める', due: '復習', fresh: '新しい単語', clear: 'すべて外す', today: '今日 {n} 枚', none: '今日の分は終わり', done: '今日の分はすべて終わりました', later: '{n} 枚は {m} 分後', empty: 'Anki にまだカードがありません。まずはこのデッキから', failed: '枚数を読めませんでした。もう一度押してください',
    some: '{t} など {n} 作', mixed: '{t} など {n} 件', works: '全 {n} 作', decks: '全 {n} 件', on: '{n} 件選択', all: 'まとめて選ぶ', open: '開く', fold: '閉じる', search: 'デッキを検索', missing: 'そのデッキはありません', mine: 'MeguLit がカードを追加するデッキ',
    row: { decks: '自分の Anki デッキ', game: 'ゲーム', manga: '漫画', novel: '小説', video: 'アニメ・ドラマ', news: 'ニュース', other: 'その他', loose: '作品に分けていないカード' },
    day: '今日', next: '明日', pace: { none: '復習だけ', review: '復習中心', even: 'バランス', more: '新しい単語多め', own: 'カスタム' }, newStep: '1日の新しい単語', revStep: '1日の最大復習', less: '減らす', plus: '増やす', saving: 'Anki に保存しています', saved: 'Anki に保存しました', shared: '「{t}」も一緒に変わります', sharedMany: '「{t}」など {n} 件も一緒に変わります',
    curve: '記憶曲線', curveOn: '標準の曲線', curveOwn: '自分の記録から計算', curveOff: '標準の間隔で出題', curveAsk: '「OK」を押すとオン', curveWait: 'Anki の再起動後に有効', curveFailed: 'オンにできませんでした。Anki はそのままです', curveDisabled: 'Anki のアドオンで無効になっています', curveNote: '記憶曲線は自分のデッキにも一緒に効きます。期限は変わりません。いつでもオフにできます。', curveOk: 'OK',
    tidy: '前のカードを整理', tidyGo: '移動する', tidyWill: '{n} 枚を移動。変わるのはデッキだけで、予定はそのまま', tidyStay: '{n} 枚は作品が分からないのでそのまま', tidyNone: '移動するカードはありません', tidyDone: '{n} 枚を移動しました', tidyBack: '元に戻す', tidyReturned: '{n} 枚を元に戻しました', tidyKept: '{n} 枚はあとで移動されていたので、そのままです', tidyLast: '前回は {n} 枚を移動', tidyChanged: '内容が変わりました。もう一度ご確認ください', cards: '{n} 枚',
    errors: { ANKI_REVIEWING: '暗記の途中です。終えてから整理してください', ANKI_TIDY_PROFILE: 'Anki で別のユーザーが開いています。戻してからもう一度', ANKI_TIDY_UNDONE: 'もう元に戻してあります', ANKI_TIDY_RECORD: '前回の記録を読めないため、何も変更していません' } }
};
const LOGO = new URL('./assets/megulit-logo.svg', import.meta.url).href;
const LAST = 'megulit-anki-last-deck', OPEN = 'megulit-anki-open', PACE = 'megulit-anki-pace', SEARCH_FROM = 8, STRIP = 60, THIN = 28, COVER = 80, NAMED = 252;
const read = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
export const rememberDeck = name => keep(LAST, name);
const fill = (text, values) => text.replace(/\{(\w)\}/g, (_, key) => values[key]);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' };
/* 封面读一次就留着，来回切页不再等 */
const covers = new Map(), asked = new Set();

/* status：anki_status。view：勾了什么、张数，换页回来还在。play：自动播放的两项。start({deck} 或 {decks}) 开始；changed() 重读整页 */
export function drawDeckList(host, { api, esc, locale, status, view, play, press, start, changed }) {
  /* 重画之前，上一份里改了还没存的先存 */
  view.flush?.(); view.flush = null;
  const w = WORDS[locale] || WORDS.zh, esa = text => esc(String(text ?? ''));
  const desk = deskOf(status, view.places || {}, read(LAST, '')), items = everyItem(desk), byPick = new Map(items.map(item => [item.pick, item]));
  const several = desk.tongues.length > 1;
  for (const row of desk.rows) if (row.pick) byPick.set(row.pick, { ...row, type: 'kind' });
  /* 换页时这一块会先离开文档再放回来，回答正好在那时到也算数；只有重画过的旧的一份才作废 */
  const drawn = view.drawn = {}, old = () => view.drawn !== drawn;
  if (!view.picks || status.mix && !status.mix.reason) view.picks = new Set(status.mix?.decks || []);
  view.total = status.mix;
  if (desk.empty) { host.innerHTML = `<div class="ad-first"><h2>${esc(w.empty)}</h2><div data-first></div></div>`; host.onclick = event => event.target.closest('[data-first] button[data-do]') && press(event); return; }

  const tongue = language => several && language ? `<small>${esc(languageName(language, locale))}</small>` : '';
  const nums = ({ due, new: fresh }) => desk.known ? `<span class="ad-nums">${due ? `<b class="is-due">${due}</b>` : ''}${fresh ? `<b class="is-new">${fresh}</b>` : ''}</span>` : '';
  const spoken = ({ due, new: fresh }) => [due && due + ' ' + w.due, fresh && fresh + ' ' + w.fresh].filter(Boolean).join(' ');
  const tick = '<i class="ad-tick" aria-hidden="true"></i>';
  const nameOf = item => item.type === 'rest' ? w.row.loose : item.type === 'kind' ? w.row[item.kind] : item.title;
  const art = item => `<span class="ad-art" data-art="${esa(item.work)}">${covers.get(item.work) ? `<img src="${esa(covers.get(item.work))}" alt="" draggable="false">` : `<span class="ad-cloth" lang="ja">${esc(nameOf(item))}</span>`}</span>`;

  /* ---- 牌组的几行 ---- */
  const tile = item => `<button type="button" class="ad-work${desk.known && !item.left ? ' is-rest' : ''}" data-pick="${esa(item.pick)}" aria-pressed="false" title="${esa(nameOf(item))}">${art(item)}${tick}<span class="ad-name-line" lang="ja">${esc(nameOf(item))}</span>${nums(item)}</button>`;
  const line = (item, full) => { const kids = item.children || [], open = view.open.has(item.pick);
    return `<li data-path="${esa(item.pick)}"${open && !full ? ' class="is-open"' : ''}><div class="ad-line"><button type="button" class="ad-deck-line${desk.known && !item.left ? ' is-rest' : ''}" data-pick="${esa(item.pick)}" aria-pressed="false" title="${esa(item.pick)}">${tick}${item.pick === status.mining ? `<img class="ad-mark" src="${LOGO}" alt="${esa(w.mine)}" width="33" height="14">` : ''}<span class="ad-name-line">${full && item.pick.includes('::') ? `<small>${esc(item.pick.split('::').slice(0, -1).join(' › '))} › </small>` : ''}${esc(item.title)}</span>${tongue(item.language)}${nums(item)}</button>` +
      (kids.length && !full ? `<button type="button" class="ad-twist" data-do="twist" data-value="${esa(item.pick)}" aria-expanded="${open}" aria-label="${esa(open ? w.fold : w.open)}"></button>` : '') + `</div>${kids.length && open && !full ? `<ul>${kids.map(kid => line(kid)).join('')}</ul>` : ''}</li>`; };
  const decksHTML = row => { const q = view.query.trim().toLowerCase(), all = row.items.flatMap(function walk(item) { return [item, ...(item.children || []).flatMap(walk)]; });
    if (!q) return `<ul class="ad-deck-list">${row.items.map(item => line(item)).join('')}</ul>`;
    const found = all.filter(item => item.pick.toLowerCase().includes(q)).slice(0, 90);
    return found.length ? `<ul class="ad-deck-list">${found.map(item => line(item, true)).join('')}</ul>` : `<p class="ad-note">${esc(w.missing)}</p>`; };
  const panelHTML = row => {
    if (row.id === 'loose') return '<div data-tidy></div>';
    if (row.id !== 'decks') return `<div class="ad-wall">${row.items.map(tile).join('')}</div>`;
    const many = everyItem({ rows: [row] }).length > SEARCH_FROM;
    return (many ? `<input type="search" class="ad-search" placeholder="${esa(w.search)}" aria-label="${esa(w.search)}" spellcheck="false" value="${esa(view.query)}">` : '') + `<div data-found>${decksHTML(row)}</div>`;
  };
  const opens = row => row.id === 'loose' || row.id === 'decks' || row.items.some(item => item.type === 'work');
  const rowHTML = row => { const name = row.tidyOnly ? w.tidy : w.row[row.kind || row.id], count = row.items.filter(item => item.type !== 'rest').length;
    return `<section class="ad-kind${opens(row) ? '' : ' is-flat'}" data-row="${esa(row.id)}"><div class="ad-head"><button type="button" class="ad-all" data-do="all" data-value="${esa(row.id)}" role="checkbox" aria-checked="false" aria-label="${esa(name + ' ' + w.all)}">${tick}</button>` +
      `<button type="button" class="ad-open" data-do="${opens(row) ? 'open' : 'all'}" data-value="${esa(row.id)}"${opens(row) ? ' aria-expanded="false"' : ''}><strong>${esc(name)}</strong>${row.language ? tongue(row.language) : ''}${nums(row)}${row.id !== 'loose' && count ? `<span class="ad-sum">${esc(fill(row.id === 'decks' ? w.decks : w.works, { n: count }))}</span>` : ''}<span class="ad-on"></span>${row.id === 'loose' && !row.tidyOnly ? `<span class="ad-sum">${esc(w.tidy)}</span>` : ''}${opens(row) ? '<i class="ad-chev" aria-hidden="true"></i>' : ''}</button></div>` +
      (opens(row) ? '<div class="ad-panel" hidden></div>' : '') + '</section>'; };
  /* 散在大类里的旧卡，或者上次搬的还能放回去：没有「没分作品的卡」那一行时也要有个入口 */
  const rows = desk.rows.some(row => row.id === 'loose') || !(desk.untidy || status.tidied) ? desk.rows : [...desk.rows, { id: 'loose', items: [], due: 0, new: 0, left: 0, tidyOnly: true }];

  /* ---- 今天有卡的作品，勾了的排前面 ---- */
  const live = rows.flatMap(row => row.items).filter(item => item.type === 'work' && (item.left || isPicked(view.picks, item.pick))).sort((a, b) => b.due - a.due || b.new - a.new).slice(0, STRIP);
  const dueOf = pick => desk.numbers(pick);
  host.innerHTML = `<header class="ad-title"><h1></h1><span class="ad-big is-due"><b data-due></b><small>${esc(w.due)}</small></span><span class="ad-big is-new"><b data-new-count></b><small>${esc(w.fresh)}</small></span><span class="ad-later" data-later></span><button type="button" class="ad-link" data-do="clear">${esc(w.clear)}</button>${Number.isFinite(status.reviewedToday) ? `<span class="ad-today" data-reviewed-today>${esc(fill(w.today, { n: status.reviewedToday }))}</span>` : ''}</header>` +
    `<div class="ad-bar"><button type="button" class="ad-start" data-start data-do="start">${esc(w.start)}</button><div class="ad-curve" data-curve hidden><button type="button" role="switch" data-do="curve" aria-checked="false">${esc(w.curve)}<i aria-hidden="true"></i></button><p role="status"></p></div><div class="ad-days" data-days hidden></div>` +
    `<div class="ad-pace" data-pace-box hidden><div class="mg-subnav-track is-minor is-fill" role="radiogroup" aria-label="${esa(w.newStep)}">${[...PACES.map(([key]) => key), 'own'].map(key => `<button type="button" role="radio" data-do="pace" data-value="${key}" aria-checked="false">${esc(w.pace[key])}<b></b></button>`).join('')}</div>` +
    `<div class="ad-steps">${[['new', w.newStep, 9999], ['rev', w.revStep, 99999]].map(([key, label, max]) => `<div class="ad-limit"><span>${esc(label)}</span><div class="ad-step"><button type="button" data-step="${key}" data-d="-1" aria-label="${esa(label + ' ' + w.less)}">−</button><input type="number" min="0" max="${max}" step="1" inputmode="numeric" data-${key} aria-label="${esa(label)}"><button type="button" data-step="${key}" data-d="1" aria-label="${esa(label + ' ' + w.plus)}">+</button></div></div>`).join('')}</div><p class="ad-saved" role="status" aria-live="polite"></p></div><div data-play-slot></div></div><div class="ad-curve-note" data-curve-note hidden><p>${esc(w.curveNote)}</p><button type="button" class="ad-button is-quiet" data-do="curve-ok">${esc(w.curveOk)}</button></div>` +
    `<div class="ad-strip"${live.length ? '' : ' hidden'}>${live.map(item => `<button type="button" class="ad-it" data-pick="${esa(item.pick)}" aria-pressed="false" title="${esa(item.title)}" aria-label="${esa(item.title + ' ' + spoken(item))}">${art(item)}<span class="ad-it-text"><span lang="ja">${esc(item.title)}</span>${nums(item)}</span></button>`).join('')}</div>` +
    `<div class="ad-kinds">${rows.map(rowHTML).join('')}</div>`;
  const $ = query => host.querySelector(query), at = (box, name, value) => [...box.querySelectorAll(`[data-${name}]`)].filter(one => one.dataset[name] === value);
  if (play) $('[data-play-slot]').append(play);
  const title = $('h1'), strip = $('.ad-strip'), begin = $('[data-start]'), box = $('[data-pace-box]');

  /* ---- 张数 ---- */
  const shown = {};
  const count = (query, to) => {
    const el = $(query), from = shown[query] ?? to;
    shown[query] = to;
    if (from === to || still()) { el.textContent = to; return; }
    const began = performance.now(), step = now => { const p = Math.min(1, (now - began) / 300); if (shown[query] !== to) return; el.textContent = Math.round(from + (to - from) * (1 - (1 - p) ** 3)); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const scope = () => view.picks.size ? [...view.picks] : desk.first ? [desk.first] : [];
  const total = () => view.picks.size ? view.total : dueOf(desk.first);
  function headline() {
    if (!view.picks.size) { if (desk.known && !desk.any) return w.done; const at = desk.label(desk.first); return at ? at.title || w.row[at.kind] : desk.first.split('::').pop(); }
    const order = new Map([...live, ...items].map((item, i) => [item.pick, i]).reverse()), chosen = [...view.picks].sort((a, b) => (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6));
    const names = [...new Set(chosen.map(pick => { const item = byPick.get(pick); return item ? nameOf(item) : isOwn(pick) ? w.row.loose : pick.split('::').pop(); }))];
    return names.length <= 3 ? names : fill(chosen.every(pick => byPick.get(pick)?.type === 'work') ? w.some : w.mixed, { t: names[0], n: names.length });
  }
  function paintNumbers() {
    const now = total(), name = headline();
    title.innerHTML = [].concat(name).map(one => `<span>${esc(one)}</span>`).join('');
    title.title = [].concat(name).join('　');
    const finished = desk.known && !view.picks.size && !desk.any, unknown = !desk.known || !now || now.reason;
    for (const one of host.querySelectorAll('.ad-big')) one.hidden = finished || unknown;
    if (!unknown) { count('[data-due]', now.due || 0); count('[data-new-count]', now.new || 0); }
    $('[data-later]').textContent = now?.later ? fill(w.later, { n: now.later.count, m: Math.max(1, Math.round((now.later.at - Date.now()) / 60000)) }) : now?.reason ? w.failed : '';
    $('[data-do=clear]').hidden = !view.picks.size;
    const left = unknown || now.due + now.new > 0;
    begin.disabled = finished || !left && !view.asking; begin.textContent = left && !finished ? w.start : w.none;
    begin.dataset.value = view.picks.size ? '' : desk.first;
    const first = $('.ad-days .is-today b');
    if (first) first.textContent = now?.due || 0;
  }
  function paintPicks() {
    const any = view.picks.size > 0;
    host.classList.toggle('has-picks', any);
    for (const one of host.querySelectorAll('[data-pick]')) one.setAttribute('aria-pressed', String(isPicked(view.picks, one.dataset.pick)));
    for (const row of rows) {
      const el = at(host, 'row', row.id)[0], state = rowState(view.picks, row), circle = el.querySelector('.ad-all');
      circle.hidden = !!row.tidyOnly;
      circle.setAttribute('aria-checked', state === 'all' ? 'true' : state ? 'mixed' : 'false');
      const on = row.items.filter(item => item.type !== 'rest' && isPicked(view.picks, item.pick)).length;
      el.querySelector('.ad-on').textContent = on ? fill(w.on, { n: on }) : '';
    }
    layStrip();
  }
  /* 横条：什么都没勾时每张完整封面；勾了的完整封面加名字排前面，其余收成窄条。位置只用 transform，窄条只用 clip-path */
  function layStrip() {
    if (!live.length) return;
    const wide = strip.clientWidth || 1200, on = live.filter(item => isPicked(view.picks, item.pick)), off = live.filter(item => !on.includes(item)), any = on.length > 0;
    const thin = any ? Math.min(THIN, Math.max(6, (wide * .6) / Math.max(1, off.length) - 4)) : THIN, few = !any && live.length <= 4;
    const full = any ? Math.min(NAMED, (wide - off.length * (thin + 4)) / on.length - 12) : Math.min(COVER, (wide - (live.length - 1) * 8) / live.length), named = few || any && full >= 150;
    let x = 0;
    for (const item of [...on, ...off]) {
      const el = at(strip, 'pick', item.pick)[0], me = on.includes(item), face = el.querySelector('.ad-art'), text = el.querySelector('.ad-it-text'), width = any ? me ? Math.min(COVER, named ? COVER : full) : thin : few ? COVER : full, cut = (COVER - width) / 2;
      el.style.transform = `translateX(${Math.round(x - cut)}px)`;
      face.style.clipPath = `inset(0 ${cut}px round ${width < 60 ? 4 : 8}px)`;
      el.classList.toggle('is-off', any && !me); el.classList.toggle('is-thin', width < 60);
      text.classList.toggle('is-shown', named && (me || few)); text.style.width = (few ? 160 : Math.max(0, full - 92)) + 'px';
      el.style.setProperty('--hit', `inset(0 ${cut}px)`);
      x += (me && named ? full : few ? NAMED : width) + (any ? me ? 12 : 4 : 8);
    }
  }

  /* ---- 封面：先要看得见的 ---- */
  async function loadCovers(list) {
    const keys = [...new Set(list.map(item => item.work).filter(key => key && !covers.has(key) && !asked.has(key)))];
    for (let i = 0; i < keys.length; i += 8) {
      const some = keys.slice(i, i + 8);
      some.forEach(key => asked.add(key));
      let found = {};
      try { found = await api('anki_work_covers', { works: some }) || {}; } catch {} finally { some.forEach(key => asked.delete(key)); }
      for (const key of some) { if (Object.hasOwn(found, key)) covers.set(key, found[key]); if (found[key]) for (const face of at(host, 'art', key)) face.innerHTML = `<img src="${esa(found[key])}" alt="" draggable="false">`; }
      if (old()) return;
    }
  }

  /* ---- 接下来几天、每天的量 ---- */
  const paces = (() => { try { return JSON.parse(read(PACE, '{}')) || {}; } catch { return {}; } })();
  /* stale：换了勾选，新的那几副还没问到，旧的数字先不能改 */
  let look = null, stale = false, asking = 0, saving = 0, pending = null, waiting = 0, said = '';
  const keyOf = limits => limits.map(one => one.deck).join('\n'), paceOf = () => paces[keyOf(look.limits)] ||= { mode: 'own' };
  const newNow = () => Math.max(0, ...look.limits.map(one => one.newPerDay)), revNow = () => Math.max(0, ...look.limits.map(one => one.revPerDay));
  const wanted = mode => paceNumber(PACES.find(([key]) => key === mode)[1], look.today);
  /* 没勾、但用同一份选项的牌组：改了数字也会跟着变，所以一直写在旁边。隐藏了的作品算在内，不写名字 */
  const affected = () => [...new Set((look?.limits || []).flatMap(one => one.others || []))].filter(deck => desk.listed.includes(deck) || view.places?.[deck]?.hidden);
  const named = () => affected().filter(deck => desk.listed.includes(deck));
  const sharedText = names => names.length ? fill(names.length > 1 ? w.sharedMany : w.shared, { t: names[0].split('::').pop(), n: names.length }) : '';
  function note(text = said) { said = text; box.querySelector('.ad-saved').innerHTML = [said, sharedText(named())].filter(Boolean).map(one => `<span>${esc(one)}</span>`).join(''); }
  function paintLook() {
    box.hidden = !look?.limits?.length; box.inert = stale;
    const days = $('[data-days]'), list = look?.days || [], due = total()?.due || 0, top = Math.max(due, ...list, 1);
    days.hidden = !list.some(Boolean) && !due;
    if (!days.hidden) days.innerHTML = [due, ...list].map((n, i) => { const date = new Date(); date.setDate(date.getDate() + i); return `<span${i ? '' : ' class="is-today"'}><b>${n}</b><i style="height:${Math.max(4, Math.round(n / top * 44))}px"></i>${esc(i ? i === 1 ? w.next : date.toLocaleDateString(locale, { weekday: 'short' }) : w.day)}</span>`; }).join('');
    if (box.hidden) return;
    const pace = paceOf();
    for (const button of box.querySelectorAll('[data-do=pace]')) { const mode = button.dataset.value; button.setAttribute('aria-checked', String(mode === pace.mode)); button.querySelector('b').textContent = mode === 'own' ? pace.mode === 'own' ? newNow() : pace.own ?? '' : wanted(mode); }
    for (const [query, value] of [['[data-new]', newNow()], ['[data-rev]', revNow()]]) if (box.querySelector(query) !== document.activeElement) box.querySelector(query).value = value;
    note(); box.querySelector('.ad-saved').title = named().join('　');
  }
  /* 改了的数停手半秒再存，存的是改的时候那几副（limits），之后再勾别的也不会写错地方。
     换勾选、开始背词、重画之前先存完（flush）；一次一份地写（view.writing） */
  const later = () => { pending = { limits: look.limits, pace: paceOf() }; clearTimeout(waiting); waiting = setTimeout(flush, 500); };
  function flush() {
    clearTimeout(waiting);
    if (pending) { const task = pending; pending = null; view.writing = Promise.resolve(view.writing).then(() => save(task)); }
    return view.writing;
  }
  /* 只写真的变了的那几份，存在 Anki 那副牌组用的选项里 */
  async function save({ limits, pace }) {
    const here = () => !old() && !stale && look?.limits === limits;
    if (here()) note(w.saving);
    try {
      for (const one of limits) {
        const to = { newPerDay: one.newPerDay, revPerDay: one.revPerDay };
        if (to.newPerDay === one.stored.newPerDay && to.revPerDay === one.stored.revPerDay) continue;
        const next = await api('anki_deck_limits', { deck: one.deck, presetId: one.presetId, ...to });
        for (const key of ['newPerDay', 'revPerDay']) { one.stored[key] = next?.[key] ?? to[key]; if (one[key] === to[key]) one[key] = one.stored[key]; }
      }
      pace.wrote = Math.max(0, ...limits.map(one => one.stored.newPerDay)); keep(PACE, JSON.stringify(paces));
      if (here()) note(w.saved);
      if (!old() && !pending) recount();
    } catch (error) {
      /* 没存进去的退回 Anki 里的数，不显示没生效的 */
      if (!pending) { for (const one of limits) Object.assign(one, one.stored); pace.mode = 'own'; }
      if (here()) note('');
      view.failed(error);
    }
    if (here()) paintLook();
  }
  async function recount() {
    const ticket = ++saving, before = asking, next = await api('anki_status').catch(() => null);
    if (ticket !== saving || old() || !next?.connected) return;
    Object.assign(status, next);
    /* 这期间又勾了别的：那边的张数由 ask 来写 */
    if (before === asking) view.total = next.mix;
    const fresh = deskOf(status, view.places || {}, read(LAST, ''));
    Object.assign(desk, { numbers: fresh.numbers, any: fresh.any });
    for (const row of rows) { const now = fresh.rows.find(one => one.id === row.id); if (now) { const old = at(host, 'row', row.id)[0]?.querySelector('.ad-open .ad-nums'); if (old) old.outerHTML = nums(now); } }
    for (const item of everyItem(fresh)) for (const el of at(host, 'pick', item.pick)) { const old = el.querySelector('.ad-nums'); if (old) old.outerHTML = nums(item); }
    paintNumbers(); paintLook();
  }
  /* 原来的数不一样的几副不抹平：都从用户自己定的那些数算起 */
  function put(key, n) {
    const { limits } = look, { each = {} } = paceOf(), before = limits.map(one => key === 'newPerDay' ? each[one.deck] ?? one.stored.newPerDay : one.was);
    spread(before, n).forEach((value, i) => { limits[i][key] = value; });
  }
  function choose(mode) {
    const pace = paceOf();
    if (pace.mode === 'own') pace.own = newNow();
    pace.mode = mode;
    put('newPerDay', mode === 'own' ? pace.own ?? newNow() : wanted(mode));
    paintLook(); later();
  }
  function edit(key, value) {
    const input = box.querySelector(`[data-${key}]`), n = Math.max(0, Math.min(Number(input.max), Math.round(Number(value)) || 0));
    input.value = n;
    put(key === 'new' ? 'newPerDay' : 'revPerDay', n);
    if (key === 'new') { const pace = paceOf(); pace.mode = 'own'; pace.own = n; }
    paintLook(); later();
  }
  /* 张数和几天的量都按勾了的那几副重新问 Anki；问到之前先留着旧的 */
  async function ask({ counts = true } = {}) {
    const ticket = ++asking, decks = scope(), single = !view.picks.size;
    if (!decks.length) return;
    view.asking = counts;
    await flush();
    if (ticket !== asking || old()) return;
    const fetched = counts ? api('anki_mix', { decks: [...view.picks] }).catch(error => ({ decks, reason: String(error?.message || error) })) : null;
    const ahead = api('anki_outlook', { decks, single }).catch(() => null);
    if (fetched) { const next = await fetched; if (ticket !== asking || old()) return; view.asking = false; view.total = next; paintNumbers(); }
    const next = await ahead;
    if (ticket !== asking || old()) return;
    look = next?.limits ? next : null; stale = false; said = '';
    for (const one of look?.limits || []) { one.stored = { newPerDay: one.newPerDay, revPerDay: one.revPerDay }; one.was = one.revPerDay; }
    paintLook();
    if (!look?.limits.length) return;
    /* 选了比例的，到了新的一天按当天的量更新。会带着没勾的牌组一起变的，等用户自己点；用户在 Anki 里自己改过数，就听用户的 */
    const pace = paceOf(), keepOwn = () => { pace.each = Object.fromEntries(look.limits.map(one => [one.deck, one.newPerDay])); };
    if (pace.mode === 'own') keepOwn();
    else if (newNow() !== wanted(pace.mode)) { if (pace.wrote === newNow() && !affected().length) choose(pace.mode); else { pace.mode = 'own'; pace.own = newNow(); keepOwn(); keep(PACE, JSON.stringify(paces)); paintLook(); } }
  }

  /* ---- 记忆曲线：开关管整个 Anki，头一次说明过、点了「好」才真的动；没点就照旧背 ---- */
  /* 晚回来的旧回答不盖掉新的（view.curveAsked） */
  function paintCurve() {
    const now = view.curve, place = $('[data-curve]');
    place.hidden = !now?.available; $('[data-curve-note]').hidden = !now?.available || !now.ask;
    if (place.hidden) return;
    const button = place.querySelector('button');
    button.setAttribute('aria-checked', String(!!now.on)); button.disabled = !!view.turning || !!now.disabled; $('[data-do=curve-ok]').disabled = !!view.turning;
    place.classList.toggle('is-waiting', !!now.on && !now.live);
    place.querySelector('p').textContent = now.disabled ? w.curveDisabled : now.failed ? w.curveFailed : now.ask ? w.curveAsk : now.waiting ? w.curveWait : now.live ? now.personal ? w.curveOwn : w.curveOn : w.curveOff;
  }
  async function turn(on) {
    if (view.turning) return;
    view.turning = true; view.curveAsked = {}; paintCurve();
    try { view.curve = await api('anki_curve_set', { on }); } catch (error) { if (!old()) view.failed(error); }
    view.turning = false;
    if (!old()) paintCurve();
  }
  async function loadCurve() {
    const mine = view.curveAsked = {}, now = await api('anki_curve').catch(() => null);
    if (view.curveAsked !== mine) return;
    view.curve = now;
    if (old()) return;
    paintCurve();
    /* Anki 在另一个线程里算，还停在这一页就过几秒再问 */
    if (view.curve?.working) setTimeout(() => old() || view.turning || loadCurve(), 3000);
  }

  /* ---- 展开收起：版面一次换好，下面的内容滑过去 ---- */
  const tidy = { data: null, text: [] };
  function slide(change) {
    const page = host.closest('.anki-desk') || host, below = [...$('.ad-kinds').children, ...page.querySelectorAll(':scope>:is(.ad-anki,.ad-recommended)')], before = below.map(one => one.getBoundingClientRect().top);
    change();
    if (still() || !host.animate) return;
    below.forEach((one, i) => { const by = before[i] - one.getBoundingClientRect().top; if (by) one.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], EASE); });
    $('.ad-panel:not([hidden])')?.animate([{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'none' }], EASE);
  }
  function showRow(id) {
    for (const row of rows) {
      const el = at(host, 'row', row.id)[0], panel = el.querySelector('.ad-panel'), on = row.id === id && !!panel;
      if (!panel) continue;
      if (on && !panel.childElementCount) { panel.innerHTML = panelHTML(row); mountPanel(panel, row); }
      panel.hidden = !on; el.classList.toggle('is-open', on); el.querySelector('.ad-open').setAttribute('aria-expanded', String(on));
    }
  }
  function mountPanel(panel, row) {
    if (row.id === 'loose') { if (tidy.data) drawTidy(); else loadTidy('anki_tidy'); return; }
    loadCovers(row.items);
    const field = panel.querySelector('.ad-search'), found = panel.querySelector('[data-found]');
    if (field) field.oninput = () => { view.query = field.value; found.innerHTML = decksHTML(row); paintPicks(); };
    paintPicks();
  }

  /* ---- 整理旧卡：先列出来，点了才搬，能放回去 ---- */
  function drawTidy(busy) {
    const place = $('[data-tidy]'), data = tidy.data;
    if (!place) return;
    if (!data) { place.innerHTML = `<p class="ad-wait"><span class="spinner"></span></p>`; return; }
    const said = [...tidy.text, ...(data.cards ? [fill(w.tidyWill, { n: data.cards })] : tidy.text.length ? [] : [w.tidyNone]), ...(data.unknown ? [fill(w.tidyStay, { n: data.unknown })] : []), ...(data.undo && !tidy.text.length ? [fill(w.tidyLast, { n: data.undo.cards })] : [])];
    place.innerHTML = `<div class="ad-tidy"><p role="status">${said.map(one => `<span>${esc(one)}</span>`).join('')}</p>${data.cards ? `<button type="button" class="ad-button" data-do="tidy"${busy ? ' disabled' : ''}>${esc(w.tidyGo)}</button>` : ''}${data.undo ? `<button type="button" class="ad-button is-quiet" data-do="tidy-back"${busy ? ' disabled' : ''}>${esc(w.tidyBack)}</button>` : ''}</div>` +
      (data.works.length ? `<ul class="ad-tidy-list">${data.works.map(work => `<li><small>${esc(w.row[work.kind] || '')}</small><span lang="ja">${esc(work.title)}</span><b>${esc(fill(w.cards, { n: work.cards }))}</b></li>`).join('')}</ul>` : '');
  }
  async function loadTidy(action, request) {
    drawTidy(true);
    try {
      const data = await api(action, request);
      tidy.data = { works: [], cards: 0, unknown: 0, undo: null, ...data };
      tidy.text = data.changed ? [w.tidyChanged] : action === 'anki_tidy_apply' ? [fill(w.tidyDone, { n: data.moved || 0 })] : action === 'anki_tidy_undo' ? [fill(w.tidyReturned, { n: data.back || 0 }), ...(data.kept ? [fill(w.tidyKept, { n: data.kept })] : [])] : [];
      if (action !== 'anki_tidy' && !data.changed) { view.tidy = tidy; await changed(); return; }
    } catch (error) { const code = String(error?.message || error).replace(/^Error:\s*/, ''); tidy.data ||= { works: [], cards: 0, unknown: 0, undo: null }; tidy.text = w.errors[code] ? [w.errors[code]] : []; if (!w.errors[code]) view.failed(error); }
    drawTidy();
  }

  /* ---- 点 ---- */
  const run = {
    curve: () => turn(!view.curve.on),
    'curve-ok': () => turn(true),
    start: async () => { begin.disabled = true; await flush(); return view.picks.size ? start({ decks: [...view.picks] }, begin) : start({ deck: desk.first }, begin); },
    clear: () => picked(new Set()),
    all: id => { const row = rows.find(one => one.id === id); if (row.items.length || row.pick) picked(toggleRow(view.picks, row)); },
    open: id => { view.row = view.row === id ? '' : id; keep(OPEN, view.row); slide(() => showRow(view.row)); },
    twist: path => { if (!view.open.delete(path)) view.open.add(path); const row = rows.find(one => one.id === 'decks'); $('[data-found]').innerHTML = decksHTML(row); paintPicks(); at(host, 'value', path).find(one => one.dataset.do === 'twist')?.focus({ preventScroll: true }); },
    pace: mode => look && !stale && choose(mode),
    tidy: () => loadTidy('anki_tidy_apply', { token: tidy.data.token }),
    'tidy-back': () => loadTidy('anki_tidy_undo', { id: tidy.data.undo.id })
  };
  function picked(next) { view.picks = next; begin.disabled = false; flush(); stale = true; paintPicks(); paintNumbers(); paintLook(); ask(); }
  host.onclick = event => {
    const button = event.target.closest?.('button');
    if (!button || button.disabled) return;
    if (button.dataset.step) { const input = box.querySelector(`[data-${button.dataset.step}]`); if (look && !stale) edit(button.dataset.step, (Number(input.value) || 0) + Number(button.dataset.d) * (button.dataset.step === 'new' ? 5 : 50)); }
    else if (button.dataset.pick) picked(toggle(desk, view.picks, button.dataset.pick));
    else if (button !== begin) run[button.dataset.do]?.(button.dataset.value);
  };
  /* 键盘和点击都直接开始 */
  begin.onclick = event => { event.stopPropagation?.(); return run.start(); };
  for (const key of ['new', 'rev']) { const input = box.querySelector(`[data-${key}]`); input.onchange = () => look && !stale && edit(key, input.value); }
  if (globalThis.ResizeObserver) { view.watch?.disconnect(); view.watch = new ResizeObserver(layStrip); view.watch.observe(strip); }

  view.flush = flush;
  view.row ??= read(OPEN, '');
  if (view.tidy) { Object.assign(tidy, view.tidy); view.tidy = null; }
  host.classList.add('is-set');
  showRow(rows.some(row => row.id === view.row) ? view.row : '');
  paintNumbers(); paintPicks(); paintLook(); paintCurve();
  requestAnimationFrame(() => host.classList.remove('is-set'));
  loadCovers(live);
  ask({ counts: false });
  loadCurve();
}
