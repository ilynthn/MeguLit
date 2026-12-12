// SPDX-License-Identifier: GPL-3.0-or-later
/* 「发现」的「排行」页：打开发现就有东西可逛，不再是一片空白或写作教程书。
   - 成为小说家吧积分榜（日 / 周 / 月），novel_search_all({ source: 'syosetu', ranking })，点了进作品页（和发现页的网文同一个）
   - 青空文庫：公有领域的日本文学，按作家找，点了确认后下载进书架（novel_search_all({ source: 'aozora', query })）
   - 少年ジャンプ＋：近期开放的官方免费章节（ranking: 'latest'），点了说明后用浏览器在原站打开
   失败按原因码写说明和下一步（novel-failure.js）；导入前的确认和统一搜索同一套（novel-acquire.js）。 */
import { plainCover } from './novel-shelf.js';
import { workCover } from './novel-web.js';
import { downloadLabels, taskActive, taskFraction } from './novel-downloads.js';
import { failureHtml, failureTitle, bindFailureActions } from './novel-failure.js';
import { confirmDirect, confirmExternal, displayOf, showFailure } from './novel-acquire.js';
import { unifiedSearchLabels } from './novel-search.js';

const PERIOD_KEY = 'megulit-novel-ranking-period';
const PERIODS = ['day', 'week', 'month'];
/* 青空文庫里作品多、读者熟悉的作家；名字是日文原名，不翻译 */
const AUTHORS = ['夏目漱石', '芥川竜之介', '宮沢賢治', '太宰治', '森鴎外', '樋口一葉', '中島敦', '梶井基次郎'];

const labels = {
  zh: {
    tab: ['排行', '小说家吧榜单、青空文庫、少年ジャンプ＋'],
    rankTitle: '成为小说家吧 · 积分榜', rankHint: '日本读者正在追的网文，点开就能读，自动配中文版',
    periods: { day: '日榜', week: '周榜', month: '月榜' }, loading: '正在读取…', empty: '这会儿没有读到榜单',
    aozoraKicker: '公有领域 · 可直接读', aozoraHint: '著作权已经过期的日本文学，原站的文本直接下载进书架。按作家找：',
    jumpKicker: '官方免费章节 · 在原站阅读', jumpHint: '集英社官方开放的近期免费章节，用浏览器在原站打开，需要你的网络能打开原站。',
    pickAuthor: '选一位作家', add: '加入书架', read: '阅读', open: '在原站打开', freeUntil: date => `免费到 ${date}`, noAuthor: '这位作家暂时没有可下载的作品',
    episodes: n => `${n} 话`, short: '短篇', finished: '完结', ongoing: '连载中', rank: n => `第 ${n} 名`,
  },
  en: {
    tab: ['Rankings', 'Syosetu charts, Aozora Bunko, Shōnen Jump+'],
    rankTitle: 'Shōsetsuka ni Narō · points ranking', rankHint: 'Web novels Japanese readers follow right now. Open one to read; Chinese is paired for you',
    periods: { day: 'Daily', week: 'Weekly', month: 'Monthly' }, loading: 'Loading…', empty: 'No ranking could be read right now',
    aozoraKicker: 'Public domain · read here', aozoraHint: 'Japanese literature out of copyright; the site’s texts download straight to your shelf. Browse by author:',
    jumpKicker: 'Official free chapters · read on the site', jumpHint: 'Recent free chapters published by Shueisha. They open in your browser on the site, so your network needs to reach it.',
    pickAuthor: 'Pick an author', add: 'Add to shelf', read: 'Read', open: 'Open on the site', freeUntil: date => `Free until ${date}`, noAuthor: 'Nothing to download from this author right now',
    episodes: n => `${n} episodes`, short: 'Short story', finished: 'Completed', ongoing: 'Ongoing', rank: n => `No. ${n}`,
  },
  ja: {
    tab: ['ランキング', 'なろうのランキング、青空文庫、少年ジャンプ＋'],
    rankTitle: '小説家になろう · ポイントランキング', rankHint: 'いま読まれている Web 小説。開けばすぐ読めて、中国語版も自動で対応付けます',
    periods: { day: '日間', week: '週間', month: '月間' }, loading: '読み込み中…', empty: 'いまはランキングを読み込めませんでした',
    aozoraKicker: 'パブリックドメイン · すぐ読める', aozoraHint: '著作権の切れた日本文学。サイトのテキストをそのまま本棚にダウンロードします。作家から探す：',
    jumpKicker: '公式の無料話 · サイトで読む', jumpHint: '集英社が公開している最近の無料話。ブラウザーでサイトを開くので、サイトに接続できるネットワークが必要です。',
    pickAuthor: '作家を選ぶ', add: '本棚に追加', read: '読む', open: 'サイトで開く', freeUntil: date => `${date} まで無料`, noAuthor: 'この作家のダウンロードできる作品はいまありません',
    episodes: n => `全${n}話`, short: '短編', finished: '完結', ongoing: '連載中', rank: n => `${n} 位`,
  },
};
export const rankingLabels = locale => labels[locale] || labels.zh;

function ensureStyles() {
  for (const name of ['novel-search.css', 'novel-ranking.css']) {
    if (document.querySelector(`link[data-nv-style="${name}"]`)) continue;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./' + name, import.meta.url).href;
    link.dataset.nvStyle = name;
    document.head.append(link);
  }
}

const readPeriod = () => { try { const saved = localStorage.getItem(PERIOD_KEY); return PERIODS.includes(saved) ? saved : 'day'; } catch { return 'day'; } };

export function mountRanking(host, { api, esc, locale, downloads, toast, openSettings, onOpenWork, onOpenBook }) {
  ensureStyles();
  const w = rankingLabels(locale);
  const s = unifiedSearchLabels(locale);
  const d = downloadLabels(locale);
  const controller = new AbortController();
  const { signal } = controller;
  let period = readPeriod();
  let author = '';
  let rankItems = [];
  let aozoraItems = [];
  let jumpItems = [];
  const date = value => new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' }).format(value);

  host.innerHTML = `<div class="nv-rank-page">
    <section class="nv-rank" aria-labelledby="nv-rank-title">
      <header class="nv-rank-head">
        <div><h3 id="nv-rank-title">${esc(w.rankTitle)}</h3><p>${esc(w.rankHint)}</p></div>
        <div class="nv-rank-periods" role="radiogroup" aria-label="${esc(w.rankTitle)}">${PERIODS.map(key =>
          `<button type="button" role="radio" data-nv-rank-period="${key}" aria-checked="${key === period}">${esc(w.periods[key])}</button>`).join('')}</div>
      </header>
      <div class="nv-rank-body" data-nv-rank-body aria-live="polite"></div>
    </section>
    <div class="nv-rank-features">
      <article class="nv-feature" data-nv-feature="aozora">
        <span class="nv-feature-kicker">${esc(w.aozoraKicker)}</span>
        <h3 lang="ja">青空文庫</h3>
        <p>${esc(w.aozoraHint)}</p>
        <div class="nv-feature-chips" role="radiogroup" aria-label="${esc(w.pickAuthor)}">${AUTHORS.map(name =>
          `<button type="button" role="radio" lang="ja" data-nv-aozora-author="${esc(name)}" aria-checked="false">${esc(name)}</button>`).join('')}</div>
        <ol class="nv-feature-list" data-nv-aozora-list></ol>
      </article>
      <article class="nv-feature" data-nv-feature="jump-plus">
        <span class="nv-feature-kicker">${esc(w.jumpKicker)}</span>
        <h3 lang="ja">少年ジャンプ＋</h3>
        <p>${esc(w.jumpHint)}</p>
        <ol class="nv-feature-list" data-nv-jump-list></ol>
      </article>
    </div>
  </div>`;
  const rankBody = host.querySelector('[data-nv-rank-body]');
  const aozoraList = host.querySelector('[data-nv-aozora-list]');
  const jumpList = host.querySelector('[data-nv-jump-list]');
  const failureContext = handlers => ({ api, locale, esc, toast, openSettings, handlers });
  const busy = `<p class="nv-rank-status" role="status"><i class="nv-us-spin" aria-hidden="true"></i>${esc(w.loading)}</p>`;
  const failed = result => failureHtml({ reason: result.reason, locale, esc, skip: ['switch'] });

  /* ---- 积分榜 ---- */
  function paintRanking(result) {
    if (result.error) { rankBody.innerHTML = failed(result); return; }
    rankItems = result.items || [];
    if (!rankItems.length) { rankBody.innerHTML = `<p class="nv-rank-status">${esc(w.empty)}</p>`; return; }
    rankBody.innerHTML = `<ol class="nv-rank-grid">${rankItems.map((item, index) => `<li class="nv-rank-card">
      <button type="button" data-nv-rank-open="${index}" aria-label="${esc([w.rank(index + 1), item.title, item.author].filter(Boolean).join(' · '))}">
        <span class="nv-rank-cover nv-cover" data-nv-rank-cover="${index}">${plainCover({ title: item.title, author: item.author }, esc)}</span>
        <span class="nv-rank-place" aria-hidden="true">${index + 1}</span>
        <strong lang="ja">${esc(item.title)}</strong>
        <small lang="ja">${esc(item.author || '')}</small>
        <span class="nv-rank-meta"><span class="nv-us-access" data-access="direct">${esc(s.access.direct)}</span>${esc([item.short ? w.short : item.episodes ? w.episodes(item.episodes) : '',
          item.finished === true ? w.finished : item.finished === false ? w.ongoing : ''].filter(Boolean).join(' · '))}</span>
      </button></li>`).join('')}</ol>`;
    const covers = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        covers.unobserve(entry.target);
        const item = rankItems[Number(entry.target.dataset.nvRankCover)];
        workCover(api, item).then(data => {
          if (!data || signal.aborted || !entry.target.isConnected) return;
          const image = new Image();
          image.alt = '';
          image.src = data;
          return image.decode().then(() => { if (entry.target.isConnected) entry.target.replaceChildren(image); });
        }).catch(() => {});
      }
    }, { rootMargin: '200px' });
    signal.addEventListener('abort', () => covers.disconnect(), { once: true });
    for (const slot of rankBody.querySelectorAll('[data-nv-rank-cover]')) covers.observe(slot);
  }
  async function loadRanking() {
    const asked = period;
    rankBody.innerHTML = busy;
    const result = await api('novel_search_all', { source: 'syosetu', ranking: asked }).catch(() => ({ items: [], error: 'NOVEL_SEARCH_FAILED', reason: 'unknown' }));
    if (!signal.aborted && asked === period) paintRanking(result);
  }

  /* ---- 青空文庫、少年ジャンプ＋：一行一部，右边是能做的事 ---- */
  function rowState(item) {
    const task = item.task ? downloads.task(item.task) : null;
    if (!task) return { phase: 'idle', label: w.add };
    if (task.phase === 'done') return { phase: 'ready', label: w.read, task };
    if (task.phase === 'failed') return { phase: 'failed', label: failureTitle(task.reason, locale), task };
    if (taskActive(task)) { const fraction = taskFraction(task); return { phase: task.phase, label: d[task.phase] + (fraction ? ` ${Math.round(fraction * 100)}%` : ''), task }; }
    return { phase: task.phase, label: d.retry, task };
  }
  function paintAozora(result) {
    if (!result) { aozoraList.replaceChildren(); return; }
    if (result.error) { aozoraList.innerHTML = `<li>${failed(result)}</li>`; return; }
    aozoraItems = result.items || [];
    aozoraList.innerHTML = aozoraItems.length ? aozoraItems.slice(0, 12).map((item, index) => {
      const state = rowState(item);
      return `<li class="nv-feature-row" data-phase="${state.phase}"><span class="nv-feature-copy"><strong lang="ja">${esc(item.title)}</strong>
        <small lang="ja">${esc([item.author, item.detail].filter(Boolean).join(' · '))}</small></span>
        <button type="button" class="nv-feature-action" data-nv-aozora-pick="${index}" ${taskActive(state.task) ? 'disabled' : ''}>${esc(state.label)}</button></li>`;
    }).join('') : `<li class="nv-rank-status">${esc(w.noAuthor)}</li>`;
  }
  async function loadAozora(name) {
    author = name;
    for (const chip of host.querySelectorAll('[data-nv-aozora-author]')) chip.setAttribute('aria-checked', String(chip.dataset.nvAozoraAuthor === name));
    aozoraList.innerHTML = `<li>${busy}</li>`;
    const result = await api('novel_search_all', { source: 'aozora', query: name }).catch(() => ({ items: [], error: 'NOVEL_SEARCH_FAILED', reason: 'unknown' }));
    if (!signal.aborted && author === name) paintAozora(result);
  }
  function paintJump(result) {
    if (result.error) { jumpList.innerHTML = `<li>${failed(result)}</li>`; return; }
    jumpItems = result.items || [];
    jumpList.innerHTML = jumpItems.length ? jumpItems.slice(0, 8).map((item, index) => `<li class="nv-feature-row">
      <span class="nv-feature-copy"><strong lang="ja">${esc(item.title)}</strong>
        <small>${esc([item.author, item.end ? w.freeUntil(date(item.end)) : ''].filter(Boolean).join(' · '))}</small></span>
      <button type="button" class="nv-feature-action" data-nv-jump-open="${index}">${esc(w.open)} ↗</button></li>`).join('')
      : `<li class="nv-rank-status">${esc(w.empty)}</li>`;
  }
  async function loadJump() {
    jumpList.innerHTML = `<li>${busy}</li>`;
    const result = await api('novel_search_all', { source: 'jump-plus', ranking: 'latest' }).catch(() => ({ items: [], error: 'NOVEL_SEARCH_FAILED', reason: 'unknown' }));
    if (!signal.aborted) paintJump(result);
  }

  async function pickAozora(item) {
    const state = rowState(item);
    if (state.phase === 'ready') { onOpenBook(state.task.bookId); return; }
    if (state.phase === 'failed') {
      await showFailure({ esc, locale, item, reason: state.task.reason, failureContext: failureContext({ retry: () => downloads.control('retry', state.task.id) }) });
      return;
    }
    if (state.task && !taskActive(state.task)) { await downloads.control('retry', state.task.id); return; }
    const sourceLine = `${s.sources.aozora} · TXT`;
    await confirmDirect({ esc, locale, item: { ...item, workTitle: item.title }, volume: s.whole, sourceLine,
      start: task => downloads.start(task, displayOf(item, { sourceName: s.sources.aozora, edition: sourceLine })) });
  }

  host.addEventListener('click', event => {
    const periodButton = event.target.closest('[data-nv-rank-period]');
    if (periodButton && periodButton.dataset.nvRankPeriod !== period) {
      period = periodButton.dataset.nvRankPeriod;
      try { localStorage.setItem(PERIOD_KEY, period); } catch { /* 下次回到日榜 */ }
      for (const button of host.querySelectorAll('[data-nv-rank-period]')) button.setAttribute('aria-checked', String(button === periodButton));
      void loadRanking();
      return;
    }
    const open = event.target.closest('[data-nv-rank-open]');
    if (open) { onOpenWork(rankItems[Number(open.dataset.nvRankOpen)]); return; }
    const chip = event.target.closest('[data-nv-aozora-author]');
    if (chip) { void loadAozora(chip.dataset.nvAozoraAuthor); return; }
    const aozora = event.target.closest('[data-nv-aozora-pick]');
    if (aozora) { void pickAozora(aozoraItems[Number(aozora.dataset.nvAozoraPick)]).catch(() => {}); return; }
    const jump = event.target.closest('[data-nv-jump-open]');
    if (jump) void confirmExternal({ api, esc, locale, item: jumpItems[Number(jump.dataset.nvJumpOpen)], siteName: s.sources['jump-plus'] }).catch(() => {});
  }, { signal });
  /* 失败块的「重试」：哪一块失败就重读哪一块 */
  bindFailureActions(rankBody, failureContext({ retry: () => loadRanking() }));
  bindFailureActions(aozoraList, failureContext({ retry: () => author && loadAozora(author) }));
  bindFailureActions(jumpList, failureContext({ retry: () => loadJump() }));
  /* 下载进度变了才重画青空文庫那几行（轮询每半秒一次，没变就不动，按钮不闪） */
  let painted = '';
  const stop = downloads.subscribe(() => {
    const now = aozoraItems.map(item => rowState(item).label).join('\n');
    if (!aozoraItems.length || signal.aborted || now === painted) return;
    painted = now;
    paintAozora({ items: aozoraItems });
  });

  void loadRanking();
  void loadJump();
  void loadAozora(AUTHORS[0]);
  return { destroy() { controller.abort(); stop(); host.replaceChildren(); } };
}
