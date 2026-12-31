// SPDX-License-Identifier: GPL-3.0-or-later
import { placeWorkPanel } from './detail-head.js';
import { bindSynopsis, synopsisContentHTML, synopsisHTML } from './synopsis-view.js';
import { bindReception, receptionHTML } from './game-reception.js';
import { bindPairing, pairingMenu } from './novel-pairing.js';
import { openPageView, shelfPages } from './novel-page-view.js';

const labels = {
  zh: {
    registered: '{n} 人登记', bookmarks: '{n} 个书签', publishedReviews: '{n} 条感想',
    chapters: '目录', info: '作品资料', publication: '出版资料', pending: '正在自动匹配作品资料…', offline: '部分来源暂时无法访问，稍后打开时会自动重试。',
    coverEdition: '封面底本', empty: '暂未找到可信的作品资料。', authors: '作者', illustrator: '插画', publisher: '出版社',
    date: '出版日期', volume: '卷次', related: '系列资料', alt: '关联书名', sources: '来源',
    syosetu: '成为小说家吧', ndl: '国立国会图书馆', moegirl: '萌娘百科', shlibrary: '上海图书馆', weread: '微信读书', local: '本地文件', workScore: '作品级',
    douban: '豆瓣读书', manga: '哔哩哔哩漫画', otherEdition: '其他版本', publicReviews: '公开点评 {n} 条', noScore: '暂无评分', noAggregate: '暂无总评', shortReviews: '{n} 条短评', options: '评论设置',
    linkManga: '关联哔哩哔哩漫画', mangaUrl: '漫画详情页链接', link: '关联', linkFailed: '关联失败，请检查漫画详情页链接后重试。',
    retryBangumi: '重试 Bangumi（可用中转）', bangumiUnavailable: '暂时无法访问 Bangumi。', bangumiMissing: 'Bangumi 未找到匹配的版本。',
    synopsis: '作品简介', moreFacts: '更多资料', moreActions: '更多操作', mangaManual: '手动关联哔哩哔哩漫画（显示漫画版评分）',
    atEpisode: n => `第 ${n} 话`, atChapter: n => `第 ${n} 章`, atPage: n => `第 ${n} 页`
  },
  ja: {
    registered: '登録 {n} 件', bookmarks: 'ブックマーク {n} 件', publishedReviews: '感想 {n} 件',
    coverEdition: '書影の底本',
    chapters: '目次', info: '作品情報', publication: '書誌情報', pending: '作品情報を自動で検索しています…', offline: '一部の出典に接続できません。後で開くと再試行します。',
    empty: '一致する作品情報がまだ見つかりません。', authors: '著者', illustrator: 'イラスト', publisher: '出版社',
    date: '刊行日', volume: '巻次', related: 'シリーズ情報', alt: '関連する書名', sources: '出典',
    syosetu: '小説家になろう', ndl: '国立国会図書館', moegirl: '萌娘百科', shlibrary: '上海図書館', weread: '微信読書', local: 'ローカルファイル', workScore: '作品全体',
    douban: '豆瓣読書', manga: 'ビリビリ漫画', otherEdition: '別の版', publicReviews: '公開レビュー {n} 件', noScore: '評価なし', noAggregate: '総合評価なし', shortReviews: '短評 {n} 件', options: 'レビュー設定',
    linkManga: 'ビリビリ漫画を関連付ける', mangaUrl: '漫画の詳細ページ URL', link: '関連付ける', linkFailed: '関連付けできません。漫画の詳細ページ URL を確認してください。',
    retryBangumi: 'Bangumi を再試行（中継可）', bangumiUnavailable: '現在 Bangumi に接続できません。', bangumiMissing: 'Bangumi に一致する版が見つかりません。',
    synopsis: 'あらすじ', moreFacts: 'その他の情報', moreActions: 'その他の操作', mangaManual: 'ビリビリ漫画を手動で関連付ける（漫画版の評価を表示）',
    atEpisode: n => `第${n}話`, atChapter: n => `第${n}章`, atPage: n => `${n}ページ`
  },
  en: {
    registered: '{n} registrations', bookmarks: '{n} bookmarks', publishedReviews: '{n} reader comments',
    coverEdition: 'Cover edition',
    chapters: 'Contents', info: 'Book information', publication: 'Publication', pending: 'Matching online book information…', offline: 'Some sources could not be reached. They will retry on a later visit.',
    empty: 'No reliable book information found yet.', authors: 'Author', illustrator: 'Illustrator', publisher: 'Publisher',
    date: 'Published', volume: 'Volume', related: 'Series information', alt: 'Matched title', sources: 'Sources',
    syosetu: 'Syosetu', ndl: 'National Diet Library', moegirl: 'Moegirlpedia', shlibrary: 'Shanghai Library', weread: 'WeRead', local: 'Local file', workScore: 'Work rating',
    douban: 'Douban Books', manga: 'Bilibili Comics', otherEdition: 'Other edition', publicReviews: '{n} public reviews', noScore: 'No ratings yet', noAggregate: 'No overall rating', shortReviews: '{n} short reviews', options: 'Review settings',
    linkManga: 'Link a Bilibili comic', mangaUrl: 'Comic detail page URL', link: 'Link', linkFailed: 'Could not link this comic. Check the detail page URL and try again.',
    retryBangumi: 'Retry Bangumi (relay available)', bangumiUnavailable: 'Bangumi is temporarily unavailable.', bangumiMissing: 'No matching edition was found on Bangumi.',
    synopsis: 'Synopsis', moreFacts: 'More details', moreActions: 'More actions', mangaManual: 'Link a Bilibili Comics title by hand (shows the manga rating)',
    atEpisode: n => `Episode ${n}`, atChapter: n => `Chapter ${n}`, atPage: n => `Page ${n}`
  }
};

export const novelOnlineLabels = locale => labels[locale] || labels.zh;

export function bindNovelOnline(detail, { book, api, esc, locale, isCurrent, onCover, toast, pairing, onPair }) {
  const t = novelOnlineLabels(locale);
  const sidebar = detail.querySelector('.nv-detail-side');
  const pairActions = pairingMenu(pairing, locale);
  if (pairActions) bindPairing(sidebar, { id: book.id, api, locale, esc, toast, onChange: onPair });
  const names = { bangumi: 'Bangumi', ndl: t.ndl, openlibrary: 'Open Library', shlibrary: t.shlibrary, moegirl: t.moegirl,
    douban: t.douban, 'bilibili-manga': t.manga, weread: t.weread, local: t.local };
  const reviewId = 'book-' + book.id;
  const world = {};
  /* 站名跟着界面语言写（和来源、发现页同一个叫法）；读書メーター等没有通行译名的照原名 */
  const worldNames = { syosetu: t.syosetu, bookmeter: '読書メーター', myanimelist: 'MyAnimeList', anilist: 'AniList' };
  let currentBook = book;
  const reviewApi = (action, args) => action === 'game_reviews' ?
    api('novel_online_reviews', { id: book.id, page: args.page, size: args.size, ...(args.platform === 'bangumi' ? {} : { provider: args.platform }) }) : api(action, args);
  const matchedUrl = (key, record) => key === 'bangumi' ? 'https://bgm.tv/subject/' + Number(record.subjectId) : record.url;
  const attached = () => detail.isConnected && isCurrent();
  let fingerprint;
  let disconnectSynopsis;
  let expanded = false;
  let moreFacts = false;
  let bangumiRow;

  function render(current) {
    currentBook = current;
    const records = { ...current.onlineSources, ...world, bangumi: current.online };
    const state = current.onlineLookup || {};
    const snapshot = JSON.stringify([records, state]);
    if (snapshot === fingerprint) return;
    fingerprint = snapshot;
    const groups = ['ndl', 'shlibrary', 'bangumi', 'douban', 'weread', 'openlibrary', 'bilibili-manga', 'moegirl'];
    const available = groups.filter(key => records[key]).sort((a,b) => (records[b].matchScore || 0) - (records[a].matchScore || 0));
    const entries = available.map(key => ({ key, ...records[key] }));
    if (records.douban?.localized) entries.push({ key: 'douban', ...records.douban.localized, scope: 'otherEdition' });
    const local = { key: 'local', ...book.localInfo, summary: book.localInfo?.summary || book.intro };
    const metadata = entries.filter(record => !['series', 'work', 'otherEdition'].includes(record.scope));
    const primaryIsbn = local.isbn || metadata.find(record => record.isbn)?.isbn;
    const compatible = [local, ...metadata.filter(record => !primaryIsbn || !record.isbn || record.isbn === primaryIsbn)];
    const fact = field => compatible.find(record => record[field] != null && record[field] !== '')?.[field];
    const containsKana = value => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(value || '');
    const hasChineseText = record => record.summary && /[\p{Script=Han}]/u.test(record.summary) && !containsKana(record.summary);
    const synopsisEntries = [...entries, local].filter(record => record.summary);
    const summary = (locale === 'zh' && synopsisEntries.find(record => hasChineseText(record) && record.scope !== 'series')) ||
      synopsisEntries.find(record => record.scope !== 'series') || synopsisEntries[0];
    const diffEdition = record => record.scope === 'otherEdition' ||
      (primaryIsbn && record.isbn && record.isbn !== primaryIsbn);
    const sourceName = record => record.key === 'moegirl' ? t.moegirl + ' · CC BY-NC-SA 4.0 · ' + t.related :
      names[record.key] + (diffEdition(record) ? ' · ' + t.otherEdition : record.scope === 'work' ? ' · ' + t.related : '');
    const failed = groups.some(key => state.sources?.[key]?.status === 'failed');
    const pending = state.pending && !available.length && !summary;
    const status = pending ? t.pending : failed ? t.offline : t.empty;
    const titleKey = value => String(value || '').normalize('NFKC').replace(/[\s\p{P}]/gu, '');
    const related = entries.filter(record => record.scope !== 'series').flatMap(record => [record.alternate, record.title]);
    const titles = [...new Set([local.alternate, ...related].filter(title => title && titleKey(title) !== titleKey(book.title) &&
      titleKey(title) !== titleKey(local.title)))];
    const alternate = (locale === 'zh' && titles.find(title => !containsKana(title))) || titles[0];
    /* 作者和插画已在标题下方显示时不再重复；卷次、ISBN、封面底本这类次要资料收进「更多资料」 */
    const shownAuthor = book.author || book.catalog?.author;
    const present = rows => rows.filter(([,value]) => value != null && value !== '');
    const facts = present([
      [t.alt, alternate], [t.authors, shownAuthor ? '' : fact('author')], [t.illustrator, book.catalog?.illustrator ? '' : fact('illustrator')],
      [t.publisher, fact('publisher')], [t.date, fact('date')]
    ]);
    const extraFacts = present([
      [t.volume, fact('volume')], ['ISBN', primaryIsbn],
      [t.coverEdition, current.cover && !book.hasLocalCover && !current.online?.coverFile ? state.cover?.edition?.credit : '']
    ]);
    const row = ([key, value]) => '<div class="detail-info-row"><span>' + esc(key) + '</span><span>' + esc(value) + '</span></div>';
    const links = entries.filter(record => matchedUrl(record.key, record)).map(record =>
      '<button type="button" class="text-button" data-nv-source="' + esc(matchedUrl(record.key, record)) + '">' +
      esc(sourceName(record)) + '</button>').join('');
    const retry = !records.bangumi && state.sources?.bangumi?.status === 'failed'
      ? `<div class="nv-online-sources"><button type="button" class="text-button" data-nv-bangumi-retry>${esc(t.retryBangumi)}</button><span role="status"></span></div>` : '';
    /* 按中文、日本、英文分栏；没收录、没取到的来源不占位 */
    const platforms = [['bangumi', 'zh'], ['douban', 'zh'], ['bilibili-manga', 'zh'], ['syosetu', 'ja'], ['bookmeter', 'ja'],
      ['myanimelist', 'en'], ['anilist', 'en'], ['openlibrary', 'en']].map(([key, region]) => {
      const record = records[key];
      const hasReviews = key !== 'openlibrary';
      const providerState = state.sources?.[key]?.status;
      const scope = record?.scope === 'otherEdition' ? t.otherEdition :
        record?.scope === 'work' || (!hasReviews && record?.score != null) ? t.workScore : '';
      return {
        key, name: (worldNames[key] || names[key]) + (scope ? ' · ' + scope : ''),
        language: region === 'zh' ? 'zh-CN' : region,
        details: [[record?.registrations, t.registered], [record?.bookmarks, t.bookmarks], [record?.reviewCount, t.publishedReviews]]
          .filter(([n]) => worldNames[key] && n != null).map(([n, label]) => label.replace('{n}', Number(n).toLocaleString())).join(' · '),
        region, hasReviews,
        available: Boolean(record),
        pending: !record && (providerState === 'pending' || (!providerState && state.pending)),
        error: providerState === 'failed', value: record?.score, scale: record?.scale || 10,
        caption: key === 'bilibili-manga' && record ? t.publicReviews.replace('{n}', record.reviewCount) :
          record && record.score == null ? key === 'douban' ? t.noAggregate : t.noScore : '',
        votes: record?.votes, url: record ? matchedUrl(key, record) : undefined
      };
    }).filter(platform => platform.available || (!worldNames[platform.key] && platform.pending));
    /* 手动关联哔哩哔哩漫画收在「…」里，写清楚是做什么的：有评分卡时在卡片右上角，评分全空时在资料栏底部 */
    const manga = records['bilibili-manga'] ? '' : `<form data-nv-manga-link>
          <label for="nv-manga-url-${esc(book.id)}">${esc(t.mangaManual)}</label>
          <span class="nv-manga-row"><input id="nv-manga-url-${esc(book.id)}" type="url" required maxlength="300" placeholder="${esc(t.mangaUrl)}">
          <button type="submit" class="text-button">${esc(t.link)}</button></span>
          <span role="status"></span>
        </form>`;
    const menu = !manga && !pairActions ? '' : `<details class="nv-reception-more">
        <summary aria-label="${esc(t.moreActions)}" title="${esc(t.moreActions)}">…</summary>
        <div class="nv-reception-menu">${pairActions}${manga}</div>
      </details>`;
    const aside = facts.map(row).join('') +
      (extraFacts.length ? `<details class="nv-more-facts"${moreFacts ? ' open' : ''}><summary>${esc(t.moreFacts)}</summary>${extraFacts.map(row).join('')}</details>` : '') +
      (links ? '<div class="nv-online-sources" aria-label="' + esc(t.sources) + '">' + links + '</div>' : '') +
      (available.length && state.pending ? '<p class="settings-help" role="status">' + esc(t.pending) + '</p>' : '') + retry +
      (platforms.length || !menu ? '' : `<div class="nv-aside-more">${menu}</div>`);
    disconnectSynopsis?.();
    /* 和游戏详情页的「作品资料」页同一套版面：左边简介和评分，右边资料栏 */
    sidebar.innerHTML = `<div class="detail-overview nv-detail-overview${aside ? '' : ' is-single'}"><div class="detail-main" data-nv-overview>${
      synopsisHTML({ locale, esc, title: esc(t.synopsis), actions: false })}</div>${
      aside ? `<aside class="detail-aside"><details class="panel detail-technical" open><summary>${esc(t.publication)}</summary>${aside}</details></aside>` : ''}</div>`;
    if (detail.closest('.lm-detail')) placeWorkPanel(detail, sidebar.firstElementChild, () => api('book_records',{id:book.id}));
    const overview = sidebar.querySelector('[data-nv-overview]');
    showBangumi(overview.parentElement);
    const synopsis = overview.querySelector('.synopsis-panel');
    synopsis.classList.add(expanded ? 'is-expanded' : 'is-collapsed');
    synopsis.querySelector('.synopsis-content').innerHTML =
      synopsisContentHTML({ text: summary?.summary, source: summary ? sourceName(summary) : undefined }, { locale, esc, placeholder: status, expanded });
    disconnectSynopsis = bindSynopsis(synopsis, locale, value => { expanded = value; });
    sidebar.querySelector('.nv-more-facts')?.addEventListener('toggle', event => { moreFacts = event.target.open; });

    if (!platforms.length) return;
    const value = { platforms, book: { options: t.options, shortReviews: t.shortReviews, menu }, at: Math.max(0, ...Object.values(records).map(record => record?.fetchedAt || 0)) };
    overview.insertAdjacentHTML('beforeend', receptionHTML(value, locale, esc, reviewId));
    bindReception(sidebar, { api: reviewApi, id: reviewId, locale, esc, value });
  }

  /* 对着哪个 Bangumi 条目、我的评分（bangumi-detail.js）。资料到齐时版面会重画，重画后再挂一次 */
  function showBangumi(view) {
    let host = view.querySelector('.detail-technical');
    if (!host) {
      host = document.createElement('div');
      host.className = 'detail-technical';
    }
    const turn = bangumiRow = {};
    import('./bangumi-detail.js').then(m => {
      if (!host.isConnected) {
        const aside = document.createElement('aside');
        aside.className = 'detail-aside';
        aside.append(host);
        view.append(aside);
      }
      return m.mountBangumiRow({ host, api, item: 'book:' + book.id, title: currentBook.title, locale, esc, toast, isCurrent: () => turn === bangumiRow && attached() });
    }).then(() => {
      const added = host.parentElement;
      if (host.childElementCount) view.classList.remove('is-single');
      else added?.remove();
    }).catch(() => {});
  }

  sidebar.addEventListener('click', event => {
    const link = event.target.closest('button[data-nv-source]');
    /* 资料来源的页面也在书架里看（novel-page-view.js），不开系统浏览器 */
    if (link) openPageView({ esc, locale, url: link.dataset.nvSource, pages: shelfPages(api) });
    const retry = event.target.closest('button[data-nv-bangumi-retry]');
    if (retry) void retryBangumi(retry);
  });

  sidebar.addEventListener('submit', async event => {
    const form = event.target.closest('[data-nv-manga-link]');
    if (!form) return;
    event.preventDefault();
    const button = form.querySelector('button');
    const status = form.querySelector('[role="status"]');
    button.disabled = true;
    status.textContent = '';
    try {
      await api('novel_online_save', { id: book.id, provider: 'bilibili-manga', url: form.querySelector('input').value.trim() });
      if (attached()) await refresh();
    } catch { status.textContent = t.linkFailed; }
    finally { button.disabled = false; }
  });

  async function retryBangumi(button) {
    const status = button.nextElementSibling;
    button.disabled = true;
    status.textContent = t.pending;
    try {
      const result = await api('novel_online_bangumi_retry', { id: book.id });
      if (!attached()) return;
      if (result.matched) await refresh();
      else status.textContent = t.bangumiMissing;
    } catch { status.textContent = t.bangumiUnavailable; }
    finally { button.disabled = false; }
  }
  const observer = new MutationObserver(() => {
    if (attached()) return;
    observer.disconnect();
    disconnectSynopsis?.();
  });
  const page = detail.closest('.novel-page');
  observer.observe(page.parentNode, { childList: true });
  observer.observe(detail.parentNode, { childList: true });
  render(book);
  if (!['hosted', 'hosted-preview'].includes(book.source)) {
    for (const provider of Object.keys(worldNames)) {
      api('novel_community_score', { id: book.id, provider }).then(record => {
        if (!attached() || !record?.recordId) return;
        world[provider] = record;
        render(currentBook);
      }).catch(() => {});
    }
  }
  async function refresh() {
    if (!attached()) return;
    try {
      const { book: next } = await api('novel_detail', { id: book.id, onlineOnly: true });
      if (!attached()) return;
      render(next);
      if (next.cover && next.cover !== book.cover) {
        book.cover = next.cover;
        onCover?.(next.cover);
      }
      if (next.onlineLookup?.pending) setTimeout(refresh, 1500);
    } catch {}
  }
  if (book.onlineLookup?.pending) setTimeout(refresh, 1500);
}
