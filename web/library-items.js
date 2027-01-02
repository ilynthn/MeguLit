// SPDX-License-Identifier: GPL-3.0-or-later
/* 统一库的条目（2026-12-14, owner: 下个版本把「游戏库」和「书架」合成一个 Library，像 Steam 一样）：
   游戏来自游戏库服务（api('home').games），书来自书架服务（api('novel_shelf').books）。这里只做字段对应，不重新解析任何东西：
   - 类型：游戏的 Galgame / 乙女由 library-filters.js 的 gameFacets 按作品资料判断；书的 小说 / 漫画用书架服务给的分类（classification.kind）。
   - 搜索：书用书架自己的规则（book-search.js），游戏用游戏库的规则（series-library.js）。
   书条目的 id 加前缀 book:，和游戏 id 不会撞；打开时按前缀交回书架的入口。 */

/* 条目类型的固定顺序：侧栏「按类型」分组、筛选浮层「分类」一组、类型下拉都按它排 */
export const KINDS = ['gal', 'otome', 'novel', 'comic', 'video'];
export const BOOK_PREFIX = 'book:';
export const isBookId = id => typeof id === 'string' && id.startsWith(BOOK_PREFIX);
/* 收藏夹（services/library-collections.cjs）里记的成员 id：书已经带 book: 前缀，游戏加 game: */
export const itemKey = item => item.isBook ? item.id : 'game:' + item.id;

/* 存储值与具体作品类型无关，混选时用游戏和书都适用的措辞。 */
/* 学 Bangumi 的五个状态：想玩 / 在玩 / 玩过 / 搁置 / 抛弃（书：想读 / 在读 / 读过；游戏和书混着：想看 / 在看 / 看过）。
   前三个的存储值沿用原来的 unplayed / playing / finished，服务端的表见 services/library-status-migration.cjs */
export const STATUS_KEYS = ['unplayed', 'playing', 'finished', 'onhold', 'dropped'];
const statusWords = {
  zh: { game: ['想玩', '在玩', '玩过', '搁置', '抛弃'], book: ['想读', '在读', '读过', '搁置', '抛弃'], mixed: ['想看', '在看', '看过', '搁置', '抛弃'], unmarked: '没设状态' },
  en: { game: ['Want to play', 'Playing', 'Played', 'On hold', 'Dropped'], book: ['Want to read', 'Reading', 'Read', 'On hold', 'Dropped'], mixed: ['Planned', 'In progress', 'Done', 'On hold', 'Dropped'], unmarked: 'No status' },
  ja: { game: ['プレイしたい', 'プレイ中', 'プレイ済み', '保留', '中断'], book: ['読みたい', '読書中', '読了', '保留', '中断'], mixed: ['予定', '進行中', '完了', '保留', '中断'], unmarked: 'ステータスなし' }
};
/* 一组条目用哪套状态文案：全是游戏、全是小说漫画，其余（混着，或者有视频）用「想看 / 在看 / 看过」 */
export const statusTypeOf = items => items.every(one => !one.isBook) ? 'game' : items.every(one => one.isBook && !one.isVideo) ? 'book' : 'mixed';
export function libraryStatusName(status, locale, type = 'mixed') {
  const words = statusWords[locale] || statusWords.zh;
  return words[type][STATUS_KEYS.indexOf(status)] || words.unmarked;
}

/* 书在库里的样子：管理视图按游戏的字段排版（标题、封面、上次打开、加入先后），书没有的字段（阅读时长、生词）留 0。
   lastOpenedAt / addedAt 是书架服务给的秒数，直接用；读到哪是书架算好的 progress.percent。 */
export function bookItem(book) {
  const kind = book.classification?.kind === 'comic' ? 'comic' : 'novel';
  /* 整张卡仍用主版书号，仅打开目录时交给有本地文件的版本。 */
  const localId = book.canOpenDirectory ? book.id : book.editions?.find(edition => edition.id && edition.canOpenDirectory)?.id;
  /* 一张卡对应多个版本时，每个版本的语言、年份和分类必须一起匹配。 */
  const filterEditions = (book.editions?.length ? book.editions : [book]).map((edition, index) => ({
    classification: book.classifications?.[index] || book.classification,
    author: edition.author || book.author || '', language: edition.language || edition.languages || '',
    year: edition.publicationYear, source: edition.source || book.source || '', format: edition.format || '',
    local: !!edition.canOpenDirectory
  }));
  return {
    id: BOOK_PREFIX + book.id, bookId: book.id, isBook: true, kind,
    /* 网文的作品号：读到哪一段记在阅读页那边（novel-web-place.js） */
    webId: book.source === 'syosetu' ? book.remoteId || '' : '',
    filterEditions,
    libraryStatus: book.libraryStatus ?? null, canOpenDirectory: !!localId, directoryKey: localId ? BOOK_PREFIX + localId : '',
    title: book.title || '', author: book.author || '', aliases: book.aliases || [], editions: book.editions || [],
    cover: book.cover || '', available: true, format: book.format || '', source: 'book',
    lastPlayedAt: book.lastOpenedAt || null, addedAt: book.addedAt || 0,
    readingSeconds: 0, characters: 0, learnedWords: 0, addedOrder: 0,
    progress: Math.max(0, Math.min(1, book.progress?.percent || 0)), opened: !!book.progress,
    /* 库里只看小说 / 漫画时（library-book-view.js）：读到哪一页（旧数据没有就是 null）、第几卷、几话 */
    page: Number.isInteger(book.progress?.page) ? book.progress.page : null, chapterIdx: book.progress?.chapterIdx ?? null,
    charOffset: book.progress?.charOffset ?? null, progressAt: book.progress?.updatedAt ?? null,
    chapterCount: book.chapterCount || 0, volume: book.volume || null
  };
}

/* 视频（services/video/store.cjs 的书架）：和小说、漫画走同一套书条目，编号多一层 video:，打开时交给视频的详情页（video-detail.js） */
export const VIDEO_PREFIX = 'video:';
export const videoItem = work => ({
  ...bookItem({ id: VIDEO_PREFIX + work.id, title: work.title, cover: work.cover, libraryStatus: work.libraryStatus, lastOpenedAt: work.openedAt, addedAt: work.addedAt,
    classification: { kind: 'video', sub: work.form || '' }, publicationYear: work.year, progress: work.started ? { percent: work.progress } : null }),
  isVideo: true, kind: 'video', video: work
});

/* 选中项写进页内历史（‹ › 按选中历史走）：{ library: 'game:<id>' | 'book:<id>' }，null 是首页。
   书正开着阅读器时多一个 reading: true（12-19 店主：看到一半点进库再按返回，要回到那本书读到的那一页，不是详情页） */
export const itemState = item => item ? { library: `${item.type}:${item.id}`, ...(item.tab ? { tab: item.tab } : {}), ...(item.reading ? { reading: true } : {}) } : null;
export function stateItem(state) {
  const match = /^(game|book):(.+)$/.exec(state?.library || '');
  if (!match) return null;
  if (match[1] === 'game' && state.tab) return { type: 'game', id: match[2], tab: state.tab };
  return match[1] === 'book' && state.reading ? { type: 'book', id: match[2], reading: true } : { type: match[1], id: match[2] };
}
