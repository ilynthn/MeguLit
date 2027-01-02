// SPDX-License-Identifier: GPL-3.0-or-later
/* 新版作品库：左栏一直在，顶上一排切换分区（library-sections.js），搜索和细分筛选控制列表与右栏，时钟只切换左栏的时间分组。
   搜索沿用 app.js 的 #game-search，同一个输入同时驱动本地与在线结果。详情由 registerLibraryDetail 注册。
   筛选条件和动态收藏夹共用 library-filters.js，排序、分组与合并由 library-manage-model.js 负责。 */
import { SCOPES, SORTS, GROUPINGS, COVER_SIZES, clampCoverSize, compareBy, groupByPlay, groupByKind, playGroupName, gridEntries, groupEntries, scopePasses, SIDE_SPANS, SIDE_WIDTH, clampSideWidth, savedSideWidth, nearestSpan } from './library-manage-model.js';
import { originalCoverSource } from './cover-smooth.js';
import { bindPaneResize } from './pane-resize.js';
import { appliedFilters, removeFilter, clearFilters, toggleFilter, libraryFilterOptions, filterSnapshot, applyFilters, passesFilters, filterMessages, gameFacets, parseMonth, setReleaseRange } from './library-filters.js';
import { embedStatus } from './embed-status.js';
import { plainCover } from './novel-shelf.js';
import { BOOK_PREFIX, KINDS, itemKey, STATUS_KEYS, libraryStatusName, statusTypeOf } from './library-items.js';
import { openLibraryMenu, closeLibraryMenu } from './library-menu.js';
import { projectLibraryEntries, versionNames } from './library-entry-groups.js';
import { progressLine, progressShort, progressTitle } from './detail-progress.js';
import { SECTIONS, SECTION_KINDS, inSection, sectionFromKinds, sectionWords, switchHTML, stepSection, bookHeroHTML } from './library-sections.js';
import { mountPages } from './library-book-view.js';
import { createVideoSection, passesVideo, formOf } from './video-library.js';

/* 样式随模块进来（不改 index.html）：app.js 启动时就 import 这个模块，进游戏库之前样式已经在了 */
if (typeof document !== 'undefined' && !document.querySelector('link[data-library-manage]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'library-manage.css'; link.dataset.libraryManage = '';
  document.head.append(link);
}
/* 没有封面的书用书架的布面封面（novel-shelf.js 的 plainCover，样式在 novel-plain-cover.css），不另画一套 */
if (typeof document !== 'undefined' && !document.querySelector('link[href$="novel-plain-cover.css"]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = 'novel-plain-cover.css';
  document.head.append(link);
}

const W = {
  zh: {
    home: "主页",
    anyOf: { language: '任意语言' }, any: '不限', pickCount: count => `已选 ${count} 项`, pickClear: '清除',
    range: { from: '从', to: '到', placeholder: '年-月', fromLabel: '最早发行年月', toLabel: '最晚发行年月', hint: '按 2015-04 这样写年月，只写年份也行', presets: '常用年份' },
    markStatus: '标记状态…', marked: (count, status) => `已将 ${count} 项标记为「${status}」`,
    openDirectory: '打开所在目录', directoryFailed: '无法打开所在目录，请检查文件是否还在原处',
    viewTitle: '视图',
    allWorks: '全部作品', sideRecent: '按最近打开时间分组', sideInstalled: '只看已安装的', statusGroup: '状态', folders: '收藏夹', scopes: { all: '全部', games: '游戏', books: '小说和漫画', installed: '已安装', verified: '内嵌已验证', playing: '最近在玩', collections: '在合集里' },
    groups: { recent: '最近', never: '还没开始', year: year => `${year} 年`, loose: '没有归入合集', noEngine: '引擎未知', all: '' },
    sorts: { name: '名称', recent: '最近游玩', time: '阅读时长', added: '最近添加', year: '发行年份', chars: '已读字数', words: '生词数' },
    groupings: { none: '不分组', status: '按状态', play: '按最近游玩', kind: '按类型', engine: '按引擎', series: '按合集' },
    sortBy: '排序', groupBy: '分组', layout: '展示方式', grid: '网格', rows: '列表', size: '封面大小',
    shelf: '最近', progressLabel: '进度', shelfPrev: '往前', shelfNext: '往后', buckets: { today: '今天', yesterday: '昨天', week: '这周', month: '这个月', earlier: '更早' }, more: '更多',
    inLibrary: '库里已有', notInLibrary: q => `库里没有「${q}」`, manageDownloads: '管理下载', otome: '乙女', closeFilters: '关闭筛选', emptyLibrary: '库里还空着', emptyHint: '添加一部游戏，或者导入小说和漫画，它们会排在这里', addGameShort: '添加游戏', addBookShort: '导入小说和漫画', all: '全部', results: '搜索结果', clear: '清空条件',
    add: '添加', addGame: '添加游戏', addBook: '导入小说和漫画', addVideoFile: '视频文件', addVideoLink: '视频链接', continueWatching: '接着看', findBook: '找小说和漫画', downloads: '下载', collapse: name => `收起「${name}」`, expand: name => `展开「${name}」`,
    hideSide: '收起左栏', showSide: '展开左栏', resize: '拖动调整左栏宽度，方向键微调',
    read: '阅读', chars: '已读字数', words: '生词', last: '上次打开', continueGame: '继续游玩', continueReading: '继续阅读', heroDetails: '详情', adapt: '状态', title: '名称', author: '作者',
    series: count => `系列 · ${count} 部作品`, versions: count => `同一作品 · ${count} 个版本`, versionsOpen: (name, count) => `展开「${name}」的 ${count} 个版本`, versionsClose: (name, count) => `收起「${name}」的 ${count} 个版本`, lastVersion: '上次玩的', versionBadge: count => `${count} 个版本`, missing: '未安装', empty: '没有符合条件的作品', progress: percent => `读到 ${percent}%`, watched: percent => `看到 ${percent}%`, unopened: '还没打开',
    filters: '筛选', match: count => `${count} 部符合`, saveDynamic: '存为动态收藏夹', dynamicName: '收藏夹名称', save: '保存', cancel: '取消',
    dynamicDefault: '我的筛选', removeDynamic: name => `删除动态收藏夹「${name}」`, dynamic: '动态收藏夹',
    volumes: count => `${count} 卷`, newFolder: '新建收藏夹', folderName: '收藏夹名称', folderDefault: '新收藏夹', openFolder: name => `在右边看「${name}」`, folderMenu: name => `「${name}」的操作`,
    rename: '重命名', deleteFolder: '删除收藏夹', deleteAsk: name => `删除「${name}」？里面的游戏、小说和漫画不会删`, dropHint: '把游戏、小说或漫画拖到这里',
    added: name => `已加入「${name}」`, already: name => `已经在「${name}」里了`, removed: name => `已移出「${name}」`, deleted: name => `已删除收藏夹「${name}」`, failed: '没能保存，再试一次', picked: count => `已选 ${count} 项`, selection: '选中的作品', addToFolder: '加入收藏夹…', removeFrom: name => `从「${name}」移出`, hide: '隐藏', clearPicked: '取消选择', pickFolder: '加入哪个收藏夹', newFolderWith: '新建收藏夹放进去', details: '查看详情', open: '打开', addedMany: (count, name) => `已把 ${count} 项加入「${name}」`, removedMany: (count, name) => `已把 ${count} 项移出「${name}」`, find: name => `输入${name}…`, none: '没有可选的',
    groupNames: { kind: '类型', libraryStatus: '标记状态', tags: '类型与题材', sub: '细分与连载', play: '打开与阅读', installed: '安装与来源', chinese: '语言与中文', year: '发行年月', length: '作品长度', brand: '品牌 / 社团', author: '作者', adapt: '适配情况', engine: '引擎', availability: '文件' },
    appliedFilters: '已选条件', findShort: '搜索', listJoin: '、',
  },
  en: {
    home: "Home",
    anyOf: { language: 'Any language' }, any: 'Any', pickCount: count => `${count} selected`, pickClear: 'Clear',
    range: { from: 'From', to: 'To', placeholder: 'YYYY-MM', fromLabel: 'Earliest release month', toLabel: 'Latest release month', hint: 'Type a month like 2015-04, or just a year', presets: 'Common ranges' },
    markStatus: 'Set status…', marked: (count, status) => `Marked ${count === 1 ? '1 item' : count + ' items'} as “${status}”`,
    openDirectory: 'Open containing folder', directoryFailed: 'Could not open the folder. Check that the file is still there',
    viewTitle: 'View',
    allWorks: 'All titles', sideRecent: 'Group by last opened', sideInstalled: 'Installed only', statusGroup: 'Status', folders: 'Folders', scopes: { all: 'Everything', games: 'Games', books: 'Novels & manga', installed: 'Installed', verified: 'In-game verified', playing: 'Playing lately', collections: 'In a collection' },
    groups: { recent: 'Recent', never: 'Not started yet', year: year => String(year), loose: 'Not in a collection', noEngine: 'Engine unknown', all: '' },
    sorts: { name: 'Name', recent: 'Last played', time: 'Reading time', added: 'Recently added', year: 'Release year', chars: 'Characters read', words: 'Words learned' },
    groupings: { none: 'No groups', status: 'By status', play: 'By last played', kind: 'By type', engine: 'By engine', series: 'By collection' },
    sortBy: 'Sort', groupBy: 'Group', layout: 'Layout', grid: 'Grid', rows: 'List', size: 'Cover size',
    shelf: 'Recent', progressLabel: 'Progress', shelfPrev: 'Back', shelfNext: 'Forward', buckets: { today: 'Today', yesterday: 'Yesterday', week: 'This week', month: 'This month', earlier: 'Earlier' }, more: 'More',
    inLibrary: 'In your library', notInLibrary: q => `Nothing called “${q}” in your library`, manageDownloads: 'Manage downloads', otome: 'Otome', closeFilters: 'Close filters', emptyLibrary: 'Your library is empty', emptyHint: 'Add a game or import novels and manga, and they show up here', addGameShort: 'Add a game', addBookShort: 'Import novels and manga', all: 'Everything', results: 'Search results', clear: 'Clear filters',
    add: 'Add', addGame: 'Add a game', addBook: 'Import novels and manga', addVideoFile: 'Video file', addVideoLink: 'Video link', continueWatching: 'Keep watching', findBook: 'Find novels and manga', downloads: 'Downloads', collapse: name => `Collapse ${name}`, expand: name => `Expand ${name}`,
    hideSide: 'Hide the list', showSide: 'Show the list', resize: 'Drag to resize the list; arrow keys fine-tune it',
    read: 'Reading', chars: 'Characters', words: 'Words', last: 'Last opened', continueGame: 'Continue', continueReading: 'Keep reading', heroDetails: 'Details', adapt: 'Status', title: 'Name', author: 'Author',
    series: count => `Series · ${count} works`, versions: count => `One work · ${count} versions`, versionsOpen: (name, count) => `Show the ${count} versions of ${name}`, versionsClose: (name, count) => `Hide the ${count} versions of ${name}`, lastVersion: 'Last played', versionBadge: count => `${count} versions`, missing: 'Not installed', empty: 'Nothing matches', progress: percent => `${percent}% read`, watched: percent => `${percent}% watched`, unopened: 'Not opened yet',
    filters: 'Filters', match: count => count === 1 ? '1 item matches' : `${count} items match`, saveDynamic: 'Save as smart folder', dynamicName: 'Folder name', save: 'Save', cancel: 'Cancel',
    dynamicDefault: 'My filter', removeDynamic: name => `Delete smart folder ${name}`, dynamic: 'Smart folder',
    volumes: count => count === 1 ? '1 volume' : `${count} volumes`, newFolder: 'New folder', folderName: 'Folder name', folderDefault: 'New folder', openFolder: name => `Show ${name}`, folderMenu: name => `Options for ${name}`,
    rename: 'Rename', deleteFolder: 'Delete folder', deleteAsk: name => `Delete ${name}? The games, novels and manga in it stay in your library`, dropHint: 'Drag games, novels or manga here',
    added: name => `Added to ${name}`, already: name => `Already in ${name}`, removed: name => `Removed from ${name}`, deleted: name => `Deleted the folder ${name}`, failed: 'Could not save. Try again', picked: count => `${count} selected`, selection: 'Selected items', addToFolder: 'Add to folder…', removeFrom: name => `Remove from ${name}`, hide: 'Hide', clearPicked: 'Clear selection', pickFolder: 'Add to which folder', newFolderWith: 'New folder with these', details: 'Details', open: 'Open', addedMany: (count, name) => `Added ${count} items to ${name}`, removedMany: (count, name) => `Removed ${count} items from ${name}`, find: name => `Type a ${name.toLowerCase()}…`, none: 'Nothing to pick',
    groupNames: { kind: 'Type', libraryStatus: 'Status', tags: 'Genres', sub: 'Category', play: 'Activity', installed: 'Install', chinese: 'Language', year: 'Release date', length: 'Length', brand: 'Brand', author: 'Author', adapt: 'Support', engine: 'Engine', availability: 'Files' },
    appliedFilters: 'Active filters', findShort: 'Search', listJoin: ', ',
  },
  ja: {
    home: "ホーム",
    anyOf: { language: 'すべての言語' }, any: '指定なし', pickCount: count => `${count} 件選択中`, pickClear: 'クリア',
    range: { from: '開始', to: '終了', placeholder: '年-月', fromLabel: '発売年月（開始）', toLabel: '発売年月（終了）', hint: '2015-04 のように入力（年だけでも可）', presets: 'よく使う期間' },
    markStatus: 'ステータスを変更…', marked: (count, status) => `${count} 件を「${status}」に変更しました`,
    openDirectory: '保存先のフォルダーを開く', directoryFailed: 'フォルダーを開けません。ファイルの保存先を確認してください',
    viewTitle: '表示',
    allWorks: 'すべての作品', sideRecent: '最近開いた順にグループ化', sideInstalled: 'インストール済みだけ', statusGroup: 'ステータス', folders: 'フォルダ', scopes: { all: 'すべて', games: 'ゲーム', books: '小説と漫画', installed: 'インストール済み', verified: 'ゲーム内表示 検証済み', playing: '最近プレイ中', collections: 'コレクション内' },
    groups: { recent: '最近', never: 'まだ始めていない', year: year => `${year} 年`, loose: 'コレクション外', noEngine: 'エンジン不明', all: '' },
    sorts: { name: '名前', recent: '最後にプレイ', time: '読書時間', added: '追加が新しい順', year: '発売年', chars: '読んだ文字数', words: '単語数' },
    groupings: { none: 'グループなし', status: 'ステータス別', play: '最後にプレイ', kind: '種類別', engine: 'エンジン別', series: 'コレクション別' },
    sortBy: '並べ替え', groupBy: 'グループ', layout: '表示', grid: 'グリッド', rows: 'リスト', size: '表紙サイズ',
    shelf: '最近', progressLabel: '進み具合', shelfPrev: '前へ', shelfNext: '次へ', buckets: { today: '今日', yesterday: '昨日', week: '今週', month: '今月', earlier: 'それ以前' }, more: 'その他',
    inLibrary: 'ライブラリにある作品', notInLibrary: q => `ライブラリに「${q}」はありません`, manageDownloads: 'ダウンロード管理', otome: '乙女ゲーム', closeFilters: '絞り込みを閉じる', emptyLibrary: 'ライブラリはまだ空です', emptyHint: 'ゲームを追加するか、小説や漫画を取り込むと、ここに並びます', addGameShort: 'ゲームを追加', addBookShort: '小説・漫画を取り込む', all: 'すべて', results: '検索結果', clear: '条件を解除',
    add: '追加', addGame: 'ゲームを追加', addBook: '小説・漫画を取り込む', addVideoFile: '動画ファイル', addVideoLink: '動画のリンク', continueWatching: '続きを見る', findBook: '小説・漫画を探す', downloads: 'ダウンロード', collapse: name => `「${name}」を閉じる`, expand: name => `「${name}」を開く`,
    hideSide: 'リストを隠す', showSide: 'リストを表示', resize: 'ドラッグでリストの幅を変更（矢印キーで微調整）',
    read: '読書', chars: '文字数', words: '単語', last: '前回開いた日', continueGame: '続きから', continueReading: '続きを読む', heroDetails: '詳細', adapt: '状態', title: '名前', author: '著者',
    series: count => `シリーズ · ${count} 作品`, versions: count => `同じ作品 · ${count} バージョン`, versionsOpen: (name, count) => `「${name}」の ${count} バージョンを表示`, versionsClose: (name, count) => `「${name}」の ${count} バージョンを閉じる`, lastVersion: '前回プレイ', versionBadge: count => `${count} バージョン`, missing: '未インストール', empty: '条件に合う作品はありません', progress: percent => `${percent}% 読了`, watched: percent => `${percent}% まで見た`, unopened: 'まだ開いていません',
    filters: '絞り込み', match: count => `${count} 作品が該当`, saveDynamic: 'スマートフォルダとして保存', dynamicName: 'フォルダ名', save: '保存', cancel: 'キャンセル',
    dynamicDefault: 'マイフィルター', removeDynamic: name => `スマートフォルダ「${name}」を削除`, dynamic: 'スマートフォルダ',
    volumes: count => `${count} 巻`, newFolder: '新しいフォルダ', folderName: 'フォルダ名', folderDefault: '新しいフォルダ', openFolder: name => `「${name}」を右に表示`, folderMenu: name => `「${name}」の操作`,
    rename: '名前を変更', deleteFolder: 'フォルダを削除', deleteAsk: name => `「${name}」を削除しますか？中のゲーム・小説・漫画は消えません`, dropHint: 'ゲーム・小説・漫画をここにドラッグ',
    added: name => `「${name}」に追加しました`, already: name => `もう「${name}」に入っています`, removed: name => `「${name}」から外しました`, deleted: name => `フォルダ「${name}」を削除しました`, failed: '保存できませんでした。もう一度お試しください', picked: count => `${count} 件を選択中`, selection: '選択した作品', addToFolder: 'フォルダに追加…', removeFrom: name => `「${name}」から外す`, hide: '非表示', clearPicked: '選択を解除', pickFolder: 'どのフォルダに追加しますか', newFolderWith: '新しいフォルダに入れる', details: '詳細を見る', open: '開く', addedMany: (count, name) => `${count} 件を「${name}」に追加しました`, removedMany: (count, name) => `${count} 件を「${name}」から外しました`, find: name => `${name}を入力…`, none: '選べる項目がありません',
    groupNames: { kind: '種類', libraryStatus: 'ステータス', tags: 'ジャンル', sub: '分類', play: '履歴', installed: 'インストール', chinese: '言語', year: '発売年月', length: '長さ', brand: 'ブランド', author: '著者', adapt: '対応状況', engine: 'エンジン', availability: 'ファイル' },
    appliedFilters: '選択中の条件', findShort: '検索', listJoin: '、',
  }
};
export const manageWords = locale => W[locale] || W.zh;

/* 面板只列有可选值的细分条件。大类由左栏的分区切换，这里的「类型」只在「全部」和「游戏」里分 Galgame 和乙女（「全部」里其他几类也能挑）。 */
/* 2026-12-15 (user: 这筛选太大了 而且很多条目次级的太多了 这样根本放不下啊)：浮层改成搜索框下方的一张小卡。
   2026-12-15 (user: 我的意思是把尺寸变小点 steam的筛选非常好用)：不收起任何分组，每组一行小标题 + 一串可点的紧凑标签，所有条件一眼都能看到。
   2026-12-15 (user: 筛选思路是对的但现在看起来太丑太乱了啊 / 你看 都学学)：照 Steam 库的 Library Filters 做：几列紧凑复选框，
   不带计数和描边；值多的（题材、语言、年份、品牌、作者、引擎）收进一个下拉框，展开后可搜索。
   说同一件事的分面合成一组（打开记录和阅读时长、语言和有没有中文版、年代和具体年份、安装和来源），分组按常用程度排；
   每个分面的存储键和取值不变，旧的动态收藏夹照样能打开。 */
const OVERLAY = [
  ['kind', ['kind']],
  ['libraryStatus', ['libraryStatus']], ['tags', ['genres', 'themes']], ['sub', ['sub', 'publication']], ['play', ['play', 'time']],
  ['installed', ['installed', 'source']], ['chinese', ['chinese', 'language']], ['year', ['year', 'releaseYear']], ['length', ['length']],
  ['brand', ['brand']], ['author', ['author']], ['adapt', ['adapt']], ['engine', ['engine']], ['availability', ['availability', 'format']]
].map(([id, facets]) => ({ id, facets }));
/* 这些分面的值多，不铺开，收进一个带搜索的下拉框；其余分面直接列复选框 */
const PICK = new Set(['genres', 'themes', 'language', 'brand', 'author', 'engine']);
/* 2026-12-15 (user: 作品年份筛选不要删 优化成能自己输入几几年几月到几几年几月)：年份组是起止两个年月输入框，下面几个常用范围一点就填好；
   旧的年代、具体年份条件（旧动态收藏夹里的）选着时照样列出，能取消。 */
const RANGE_PRESETS = [['2020-01', ''], ['2010-01', '2019-12'], ['2000-01', '2009-12'], ['', '1999-12']];
const kindLabel = (locale, key) => key === 'otome' ? manageWords(locale).otome : filterMessages(locale).kind[key];
const SCOPE_KINDS = { games: ['gal', 'otome'], books: ['novel', 'comic'] };
/* 旧下拉里的类别和旧入口：整类的换到那个分区，Galgame、乙女和「小说加漫画」是分区里的条件，其他旧范围保留成可移除的标签。 */
function setScope(scope) {
  if (!SCOPES.includes(scope)) return;
  settleSection();
  if (SECTIONS.includes(scope)) { prefs.scope = 'all'; enterSection(scope); }
  else if (scope === 'books') { prefs.scope = 'all'; enterSection('all'); applyFilters({ ...filterSnapshot(), kind: SCOPE_KINDS.books }); }
  else if (KINDS.includes(scope)) { prefs.scope = 'all'; enterSection('games'); applyFilters({ ...filterSnapshot(), kind: [scope] }); }
  else prefs.scope = scope;
  remember();
}

/* 视图状态：范围、排序、分组、网格/列表、封面大小、收起的分组、左栏宽度和收起、动态合集。存一处，重启后还在（ui-state.json 同步 megulit-* 键）。 */
const STORE = 'megulit-library-manage';
const prefs = { scope: 'all', sort: 'name', grouping: 'none', layout: 'grid', size: 1, collapsed: [], openWorks: [], span: 3, sideWidth: null, sideHidden: false, sideRecent: false, sideInstalled: false, dynamic: [],
  /* section：在哪个分区（空的是 2027-01-02 以前存的，第一次用时从类型条件换算）；sideWidths / sectionFilters：各分区单独拖过的左栏宽度、留着的筛选条件；video：影视分区选着的种类和语言 */
  section: '', sideWidths: {}, sectionFilters: {}, video: { form: 'all', language: '' } };
/* start() 先从 ui-state.json 补齐缺失的键，再读一次，避免把空的动态收藏夹列表标为已导入。 */
function restorePreferences() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return; }
  if (!saved || typeof saved !== 'object') return;
  if (SCOPES.includes(saved.scope)) prefs.scope = saved.scope;
  if (SORTS.includes(saved.sort)) prefs.sort = saved.sort;
  if (GROUPINGS.includes(saved.grouping)) prefs.grouping = saved.grouping;
  if (saved.layout === 'grid' || saved.layout === 'rows') prefs.layout = saved.layout;
  if (saved.size != null) prefs.size = clampCoverSize(saved.size);
  if (Array.isArray(saved.collapsed)) prefs.collapsed = saved.collapsed.filter(key => typeof key === 'string').slice(0, 60);
  /* 左栏里展开着版本抽屉的作品（workId）；没存过的都收着 */
  if (Array.isArray(saved.openWorks)) prefs.openWorks = saved.openWorks.filter(key => typeof key === 'string').slice(0, 200);
  if (SIDE_SPANS.includes(saved.span)) prefs.span = saved.span;
  /* 左栏像素宽度；旧版只存了档位（span）的，按当前窗口宽度换成像素，读不出来就留空用默认宽度 */
  prefs.sideWidth = savedSideWidth(saved, globalThis.innerWidth);
  prefs.sideHidden = saved.sideHidden === true;
  prefs.sideRecent = saved.sideRecent === true;
  prefs.sideInstalled = saved.sideInstalled === true;
  if (SECTIONS.includes(saved.section)) prefs.section = saved.section;
  for (const key of SECTIONS) {
    if (Number.isFinite(saved.sideWidths?.[key])) prefs.sideWidths[key] = clampSideWidth(saved.sideWidths[key]);
    const kept = saved.sectionFilters?.[key];
    if (kept && typeof kept === 'object' && !Array.isArray(kept)) prefs.sectionFilters[key] = kept;
  }
  if (typeof saved.video?.form === 'string' && typeof saved.video.language === 'string') prefs.video = { form: saved.video.form, language: saved.video.language };
  if (Array.isArray(saved.dynamic)) prefs.dynamic = saved.dynamic.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string' && item.filters && typeof item.filters === 'object').slice(0, 50);
}
/* 正在拖的左栏宽度：拖动中后台数据回来重画时照这个画，不跳回旧宽度 */
let liveSideWidth = null;
/* 左栏像素宽度写进 --lm-side-px（library-manage.css 的 --lm-side-w 用它，没有时按 --lm-span 的默认宽度） */
const setSideWidth = (node, px) => px ? node.style.setProperty('--lm-side-px', px + 'px') : node.style.removeProperty('--lm-side-px');
/* 左栏现在的实际宽度（还没拖过、用默认宽度时从页面量） */
const sideWidthNow = host => clampSideWidth(host.querySelector('.lm-side')?.getBoundingClientRect().width || SIDE_WIDTH.min);
/* 只改样式：左栏和外层 .main（搜索框对齐用）一起换宽度，同步读屏的数值 */
function showSideWidth(host, px) {
  for (const node of new Set([host, host.closest('.main') || host])) setSideWidth(node, px);
  host.querySelector('.lm-resize')?.setAttribute('aria-valuenow', String(px));
}
/* 记住像素宽度；同时把最近的档位写回 span，旧版本读到的宽度大致不变 */
/* 拖动中两栏和搜索框不过渡，跟手；松手后程序改宽度（收起展开、恢复、夹住）再平滑过渡 */
function resizing(host, on) {
  for (const node of new Set([host, host.closest('.main') || host])) node.classList.toggle('lm-resizing', on);
}
function saveSideWidth(host, px) {
  liveSideWidth = null;
  /* 「全部」里拖的是大家共用的宽度；别的分区拖过以后各记各的 */
  if (prefs.section === 'all' || !prefs.section) prefs.sideWidth = px; else prefs.sideWidths[prefs.section] = px;
  prefs.span = nearestSpan(px, (host.closest('.main') || host).getBoundingClientRect().width);
  showSideWidth(host, px);
  remember();
}
const remember = () => { try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch {} };
const sideWidth = () => prefs.sideWidths[prefs.section] || prefs.sideWidth;
/* 离开（去作品页）再回来，滚动位置都还在；每个分区各记各的，搜索词也是（只在这次打开期间） */
const fresh = () => ({ side: 0, main: 0, shelf: 0, local: 0 });
let scrolls = fresh(), entered = false;
const left = new Map();
function settleSection() {
  if (prefs.section) return;
  const old = sectionFromKinds(filterSnapshot().kind);
  prefs.section = old.section;
  /* 没有旧条件要换的不存：只是打开库，不该改写存着的偏好 */
  if (old.section === 'all') return;
  applyFilters({ ...filterSnapshot(), kind: old.kind });
  remember();
}
/* 在一个分区里存动态收藏夹：分区也是条件，换到「全部」打开还是这几类 */
function sectionFilters() {
  const now = filterSnapshot();
  return prefs.section === 'all' || now.kind.length ? now : { ...now, kind: [...SECTION_KINDS[prefs.section]] };
}
/* 换到另一个分区，返回那边留着的搜索词。entered：下一次画之前页面上还是旧分区，别把它的滚动位置记到新分区头上 */
function enterSection(next, search = '') {
  const from = prefs.section;
  if (from === next) return search;
  left.set(from, { scrolls, search });
  prefs.sectionFilters[from] = filterSnapshot();
  prefs.section = next; entered = true;
  scrolls = left.get(next)?.scrolls || fresh();
  applyFilters(prefs.sectionFilters[next] || {});
  return left.get(next)?.search || '';
}
function keepScrolls(host) {
  const main = host.querySelector('.lm-main'), side = host.querySelector('.lm-list'), shelf = host.querySelector('.lm-shelf-row'), local = main?.querySelector('.lm-local-list');
  if (main && !host.querySelector('.lm-detail')) scrolls.main = main.scrollTop;
  if (local) scrolls.local = local.scrollTop;
  if (side) scrolls.side = side.scrollTop;
  if (shelf) scrolls.shelf = shelf.scrollLeft;
}

/* 右栏详情的宿主接口（统一库：书架 / 详情会话的共享详情组件注册进来）：
   registerLibraryDetail({ canShow(item) -> bool, mount(container, item, { locale, back }) -> 卸载函数 })，item = { type: 'game' | 'book', id }。
   注册以后点左栏条目不再跳页，详情挂在右栏的 .lm-detail 里；回首页或换条目前先调用上一次的卸载函数。返回值用来取消注册。 */
let detailProvider = null;
export function registerLibraryDetail(provider) {
  detailProvider = provider;
  return () => { if (detailProvider === provider) detailProvider = null; };
}
/* 旧入口（作品页、书的详情深链）要不要改成跳进统一库：有详情组件且它认这一项时才跳 */
export const canShowLibraryDetail = item => !!(item && detailProvider?.canShow(item));

/* 没有封面时显示的字：标题里第一个字母或数字（跳过 [GAME] 这类括号） */
const initial = title => (String(title || '').match(/[\p{L}\p{N}]/u) || [''])[0].toLocaleUpperCase();
/* 没有封面的游戏：按标题散成六种底色之一（和书的布面封面同一种 FNV-1a 散法），一排空封面不至于一片同色 */
const toneOf = title => { let hash = 2166136261; for (const ch of String(title || '')) hash = Math.imul(hash ^ ch.codePointAt(0), 16777619) >>> 0; return (hash >>> 7) % 6; };
/* 货架上每张封面上方的时间标签：同一段时间只在第一张上写 */
function bucketOf(seconds, now = new Date()) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
  return seconds >= midnight ? 'today' : seconds >= midnight - 86400 ? 'yesterday' : seconds >= midnight - 6 * 86400 ? 'week' : seconds >= midnight - 29 * 86400 ? 'month' : 'earlier';
}
const svg = (d, size = 16) => `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
/* 底栏三颗图标（店主 12-16：原来的细十字、箭头、三点太单薄）：学 Steam 底栏和 Xbox App 的线性图标，同一 24 网格、同一线宽，
   都有一个「容器」轮廓托住，读起来分量一致：添加 = 圆里一个加号，下载 = 箭头落进托盘，更多 = 三个实心圆点 */
const BAR = {
  add: 'M12 3.75a8.25 8.25 0 1 0 0 16.5 8.25 8.25 0 0 0 0-16.5zM12 8.5v7M8.5 12h7',
  down: 'M12 4.5v9.5M8.25 10.25 12 14l3.75-3.75M4.75 15v2.75c0 .83.67 1.5 1.5 1.5h11.5c.83 0 1.5-.67 1.5-1.5V15',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
};
const ICON = {
  chevron: 'M8 10l4 4 4-4', left: 'M14.5 6l-6 6 6 6', right: 'M9.5 6l6 6-6 6', plus: 'M12 5v14M5 12h14', down: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z', rows: 'M4.5 6.5h15M4.5 12h15M4.5 17.5h15', close: 'M7 7l10 10M17 7L7 17',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l3 2', search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l4.5 4.5', side: 'M4.5 5.5h15v13h-15zM9.5 5.5v13', check: 'M6 12.5l4 4 8-9', spark: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z',
  small: 'M9 9h6v6H9z', large: 'M5 5h14v14H5z',
  folder: 'M4.5 7.5v10.5h15V9.5h-7.6l-2-2z', home: 'M4.5 10.5 12 4.5l7.5 6V19.5h-5v-5h-5v5h-5z', play: 'M8 5.5v13l10.5-6.5z', fold: 'M11.5 7l-5 5 5 5M17.5 7l-5 5 5 5',
  ready: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M10 8.5v7l5.5-3.5z', eyeOff: 'M4 4l16 16M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.6 3.6M6.4 6.4A13 13 0 0 0 2.5 12c1 2.5 4.5 7 9.5 7 1.6 0 3.1-.4 4.4-1.1', more: 'M5.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M16.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0'
};

/* 封面是 data: 地址，不进 HTML：等它滚进视口附近再设 src（懒加载），上百部时首屏只解码看得见的那些。
   裁切规则只有一条：封面格是 5:7，图接近竖版（宽高比 ≤ 0.92）就铺满裁边；横版、方图（Steam 的横幅、截图当封面）整张放进去，
   底下垫一层同一张图的模糊放大，不再只剩中间一条。 */
const WIDE = 0.92;
function fitCover(img) {
  const box = img.closest('.lm-cover');
  if (!box || box.classList.contains('is-wide') || !img.naturalWidth || img.naturalWidth < img.naturalHeight * WIDE) return;
  const fill = img.cloneNode();
  fill.className = 'lm-fill'; fill.removeAttribute('data-cover'); fill.setAttribute('aria-hidden', 'true');
  box.classList.add('is-wide'); box.prepend(fill);
}
function lazyCovers(root, scroller, coverOf, previous) {
  const load = img => {
    const id = img.dataset.cover, src = coverOf(id); img.removeAttribute('data-cover');
    if (!src) { img.closest('.lm-thumb,.lm-cover')?.classList.add('lm-blank'); return; }
    img.dataset.loadedCover = id;
    if (img.closest('.lm-cover')) img.addEventListener('load', () => fitCover(img), { once: true });
    img.src = src;
  };
  if (typeof IntersectionObserver !== 'function') { root.querySelectorAll('img[data-cover]').forEach(load); return () => {}; }
  const io = new IntersectionObserver(items => { for (const item of items) if (item.isIntersecting) { io.unobserve(item.target); load(item.target); } }, { root: scroller, rootMargin: '480px 0px' });
  root.querySelectorAll('img[data-cover]').forEach(img => {
    const id = img.dataset.cover, old = previous.get(id)?.pop();
    if (old && originalCoverSource(old) === coverOf(id)) {
      img.replaceWith(old);
      fitCover(old);
    } else io.observe(img);
  });
  return () => io.disconnect();
}

/* env: model, locale, esc, icon, duration, number, relativeTime, search, filter（libraryFilter）, filtered（搜索 + 筛选下的游戏）,
   searched（只按搜索词，筛选浮层的计数用它）, labels, enhance, selected（最近打开的作品 id）, onOpenGame, onOpenSeries, onAdd, onDownloads, onRender（画完，交出在线结果的位置）,
   stacks（书架叠成一摞的书，book-stacks.js）, libraryCollections（收藏夹表的快照，没取到是 null）, collectionCall(action, payload)（改收藏夹，完成后快照已刷新）, toast,
   onChange（条件变了，重画；顺带刷新胶囊上的筛选数字）, noResults, api（服务调用）, setSearch(词)（换分区时把那边的搜索词放回搜索框）, watch()（影视那一块要的东西，video-page.js） */
export function createManageView(env) {
  /* 最近打开里只有第一项用 CG。重画只复用这一张，换作品或改关联时丢掉上张和它的空结果。 */
  let hero = null, heroSlot = null;
  function showHero() {
    if (!hero?.image || !heroSlot?.isConnected) return;
    heroSlot.replaceChildren(hero.image.cloneNode());
    heroSlot.closest('.lm-hero').dataset.cg = '';
  }
  function loadHero(entry, id) {
    Promise.resolve(env.heroArt?.(id)).then(art => {
      if (entry !== hero || !art?.data || !/^image\/(jpeg|png|webp)$/.test(art.mime)) return;
      const img = new Image();
      img.alt = ''; img.decoding = 'async';
      img.onload = () => {
        img.onload = null;
        if (entry !== hero) return;
        entry.image = img;
        showHero();
      };
      img.src = `data:${art.mime};base64,${art.data}`;
    }).catch(() => {});
  }
  /* opened：主区只看一个收藏夹或一摞书（{ kind: 'folder' | 'stack', id }）；editing：左栏正在新建 / 改名 / 确认删除的收藏夹 */
  let stop = [], controller = null, current = null, unmountDetail = null, overlay = false, naming = false, opened = null, editing = null, picked = new Set(), pickFrom = null, shownSelected = null;
  const finds = {};
  const shows = createVideoSection({ env, prefs, remember: () => remember(), redraw: () => env.onChange() });
  /* pickOpen：筛选浮层里展开着的下拉框（分组 id），一次只开一个 */
  let pickOpen = null;
  /* entering：筛选浮层刚打开时才播放入场动画，勾选重画时不再闪 */
  let entering = false;
  let lastSearch = '';
  let savingDynamic = false;
  /* 左栏按钮上开着的菜单（「添加」、收藏夹的 ⋯）和作品的右键菜单：{ selector, open(anchor), menu }。书架、收藏夹表或启动扫描回来时左栏整块重画，
     菜单跟着新按钮重新打开、菜单项按新数据重算，不在用户眼前消失 */
  let menuAgain = null;
  const anchoredMenu = (selector, open, anchor) => { menuAgain = { selector, open, menu: open(anchor) }; };
  /* 从开着的菜单里再打开下一级（标记状态、加入收藏夹）：记下从哪一项进去的（path）。重画后先在原处重开上一级、再走同一项，
     下一级按新数据在原处重开；不记的话 menuAgain 还指着已经换掉的上一级，重画就把开着的下一级关了 */
  const down = (parent, id, open) => {
    const from = menuAgain?.menu === parent ? menuAgain : null;
    const menu = open();
    if (from && menu) menuAgain = { ...from, path: [...(from.path || []), id], menu };
  };
  let itemsByKey = new Map(), savingStatus = false;
  const cleanup = (scope = null, keepDetail = false) => {
    heroSlot = null;
    closeLibraryMenu(scope);
    stop.forEach(fn => fn()); stop = []; controller?.abort(); controller = null;
    if (!keepDetail && unmountDetail) { try { unmountDetail(); } catch {} unmountDetail = null; }
  };
  const isDetail = () => !!(current && detailProvider?.canShow(current));

  function render(host, { keepGame = false } = {}) {
    settleSection();
    if (KINDS.includes(prefs.scope) || SCOPE_KINDS[prefs.scope]) setScope(prefs.scope);
    const main = host.querySelector('.lm-main'), side = host.querySelector('.lm-list'), swapped = entered && !!main;
    if (!entered) keepScrolls(host);
    entered = false;
    const filterScroll = host.querySelector('.lm-fbody')?.scrollTop || 0;
    /* 展开的下拉框重画后留在原来滚到的位置（#2405 评审：长列表勾下面的选项会跳回顶部） */
    const pickList = host.querySelector('.lm-pickpop .lm-picklist'), pickScroll = pickList ? { id: pickList.parentElement.dataset.pickFor, top: pickList.scrollTop } : null;
    const active = document.activeElement;
    const focus = host.contains(active) ? { ...active.dataset } : null;
    /* 书架、收藏夹和启动扫描分别回来时会重画。只复用同一表单的草稿，不把改名带进别的收藏夹。 */
    const drafts = [...host.querySelectorAll('.lm-name-input')].map(input => ({
      input, mode: input.form.dataset.folderForm, id: input.closest('[data-folder]')?.dataset.folder,
      selection: input === active ? [input.selectionStart, input.selectionEnd, input.selectionDirection] : null
    }));
    const again = menuAgain?.menu?.isConnected ? menuAgain : null, againItem = again?.menu.contains(active) ? active.dataset.menu : '';
    menuAgain = null;
    const locale = env.locale(), w = manageWords(locale), esc = env.esc, raw = env.model();
    const { model, canonicalId } = projectLibraryEntries(raw);
    const visible = raw.games.filter(game => !game.hidden && !game.removed);
    /* 正在看详情或文件夹时输入新词，回到全部搜索结果，避免在线面板找不到停靠位置。 */
    const query = env.search().trim();
    if (query !== lastSearch) {
      lastSearch = query;
      if (!swapped) scrolls.side = scrolls.main = scrolls.local = 0;
      if (current && main) { current = null; env.onSelect?.(null); }
      opened = null;
    }
    // A book owns a live reader. Shelf and folder replies also leave the opened game unchanged.
    const mounted = main?.querySelector('.lm-detail');
    const keepDetail = (current?.type === 'book' || keepGame) && isDetail() && !current.reading
      && mounted?.dataset.type === current.type && mounted.dataset.id === current.id;
    cleanup(host, keepDetail);
    const now = Date.now() / 1000;
    const collections = model.collections || { series: [], memberships: [] };
    const collected = new Set((collections.memberships || []).map(m => m.gameId));
    /* 统一库：游戏（model.games）和书（env.books()，library-items.js 的 bookItem）一起排；书的 id 带 book: 前缀 */
    const books = env.books ? env.books() : [];
    const everything = [...model.games, ...books];
    const originals = [...visible, ...books];
    const covers = new Map(originals.map(item => [item.id, item.cover || '']));
    const kindName = key => kindLabel(locale, key);
    const scopeName = key => w.scopes[key] || kindName(key);
    const searching = !!query, narrowed = searching || env.filter.active() || prefs.scope !== 'all' || prefs.sideInstalled || !!opened;
    /* 左栏的「只看已安装」（Steam 左栏那颗播放键）：游戏要装着，书在书架上就算能读 */
    const installedOnly = game => !prefs.sideInstalled || game.isBook || scopePasses(game, 'installed', collected, now);
    const section = prefs.section, here = game => inSection(game, section) && (section !== 'video' || passesVideo(game, prefs.video));
    const inScope = game => here(game) && scopePasses(game, prefs.scope, collected, now) && installedOnly(game);
    const filtered = env.filtered(model), scoped = filtered.filter(inScope);
    const searched = env.searched(model), searchedIds = new Set(searched.map(game => game.id));
    const exact = current ? (current.type === 'book' ? BOOK_PREFIX + current.id : current.id) : env.selected(), selected = canonicalId(exact);
    /* 打开一项：游戏交 data-open-game（游戏 id），书交 data-open-book（书架的书 id，不带前缀） */
    const opener = game => game.isBook ? `data-open-book="${esc(game.bookId)}"` : `data-open-game="${esc(game.id)}"`;
    /* 没有封面：书用书架的布面封面；游戏画一张「空盒」——按类型分底色（Galgame / 乙女），标题用衬线排在左上，品牌或引擎压在底下 */
    const kindOf = game => gameFacets(game, now).kind[0];
    const blank = game => {
      const sub = game.work?.developers?.[0]?.name || game.engine || '';
      return `<span class="lm-ph" data-kind="${esc(kindOf(game))}" data-tone="${toneOf(game.title)}"><b>${esc(game.title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;
    };
    const picture = game => !game.cover ? (game.isBook && !game.isVideo ? plainCover(game, esc, game.kind === 'comic' ? 'lm-spine is-comic' : 'lm-spine') : blank(game)) : `<img data-cover="${esc(game.id)}" alt="" decoding="async">`;
    const bookState = book => book.opened ? (book.isVideo ? w.watched : w.progress)(Math.round(book.progress * 100)) : w.unopened;
    const span = prefs.sideHidden ? 0 : prefs.span;
    /* 收藏夹（services/library-collections.cjs）：表取到了，手动的都从表来；动态的搬进表以后也从表来，没搬成时照旧用本机存的 prefs.dynamic */
    const table = env.libraryCollections ? env.libraryCollections() : null;
    const tableDynamic = !!table?.imports?.includes('manage-dynamic');
    const folders = [...(table?.collections || []).filter(one => !one.dynamic || tableDynamic),
      ...(tableDynamic ? [] : prefs.dynamic.map(one => ({ id: one.id, name: one.name, dynamic: true, local: true, rules: { filters: one.filters, scope: one.scope || 'all' }, items: [] })))];
    /* 用户只收藏过某个具体入口时，选择范围限在该夹内。写操作始终只交真实 ID。 */
    itemsByKey = new Map(originals.map(one => [itemKey(one), one]));
    const members = new Map(folders.map(folder => [folder, folder.dynamic
      ? everything.filter(one => passesFilters(one, folder.rules?.filters || {}, now) && scopePasses(one, folder.rules?.scope || 'all', collected, now))
      : projectLibraryEntries({ games: folder.items.map(key => itemsByKey.get(key)).filter(Boolean) }).model.games]));
    /* 书的卷册：书架认成一摞的书（book-stacks.js，和书架页面同一份）在网格里叠成一张卡，和游戏的系列合集一样；点开在主区看这一摞 */
    const stacks = env.stacks ? env.stacks() : [];
    const shown = { series: [...(collections.series || []), ...stacks.map(stack => ({ id: 'books:' + stack.id, name: stack.title, kind: 'volumes', books: true }))],
      memberships: [...(collections.memberships || []), ...stacks.flatMap(stack => stack.books.map(id => ({ seriesId: 'books:' + stack.id, gameId: BOOK_PREFIX + id, work: BOOK_PREFIX + id })))] };
    const openFolder = opened?.kind === 'folder' ? folders.find(one => one.id === opened.id) : null;
    const openStack = opened?.kind === 'stack' ? stacks.find(one => 'books:' + one.id === opened.id) : null;
    if (opened && !openFolder && !openStack) opened = null;
    const openName = openFolder?.name || openStack?.title || '';
    const openKeys = openFolder ? new Set(members.get(openFolder).map(itemKey)) : openStack ? new Set(openStack.books.map(id => BOOK_PREFIX + id)) : null;
    const manualModel = openFolder && !openFolder.dynamic ? { ...model, games: members.get(openFolder).filter(one => !one.isBook) } : null;
    /* 打开的收藏夹、书堆不受旧范围限制，但只列这个分区的，「只看已安装的」照样生效 */
    const inFolder = one => openKeys.has(itemKey(one)) && here(one) && installedOnly(one);
    const games = openKeys ? (manualModel ? env.filtered(manualModel) : filtered).filter(inFolder) : scoped;
    const filterItems = () => (manualModel ? env.searched(manualModel) : searched).filter(one => openKeys ? inFolder(one) : inScope(one));

    /* 收藏夹固定在索引上方，时钟不改变收藏夹和主区的顺序。 */
    const sideRow = game => `<button type="button" class="lm-item${canonicalId(game.id) === selected ? ' is-current' : ''}${game.available ? '' : ' is-missing'}" ${opener(game)} draggable="true" data-drag="${esc(itemKey(game))}" title="${esc(game.title)}"${canonicalId(game.id) === selected ? ' aria-current="true"' : ''}><span class="lm-thumb">${picture(game)}</span><span class="lm-name">${esc(game.title)}</span></button>`;
    /* 同一作品有几个版本：一行作品（点它打开最近玩的那个版本）+ 行尾的版本数，点版本数拉开下面的抽屉，每行一个版本、写明是什么版本 */
    const item = game => {
      if (!(game.versions?.length > 1)) return `<li>${sideRow(game)}</li>`;
      const key = game.workKey, open = prefs.openWorks.includes(key), count = game.versions.length, names = versionNames(game.versions, locale);
      const versions = game.versions.map((one, index) => `<li><button type="button" class="lm-item lm-version${one.id === exact ? ' is-current' : ''}${one.available ? '' : ' is-missing'}" data-open-game="${esc(one.id)}" draggable="true" data-drag="${esc(itemKey(one))}" title="${esc(one.title + ' · ' + names[index])}"${one.id === exact ? ' aria-current="true"' : ''}><span class="lm-name">${esc(names[index])}</span>${one.id === game.id && game.lastPlayedAt ? `<small>${esc(w.lastVersion)}</small>` : ''}</button></li>`).join('');
      return `<li class="lm-work" data-work="${esc(key)}"${open ? ' data-open' : ''}><div class="lm-work-bar">${sideRow(game)}<button type="button" class="lm-work-toggle" data-toggle-work="${esc(key)}" aria-expanded="${open}" aria-label="${esc((open ? w.versionsClose : w.versionsOpen)(game.title, count))}" title="${esc(w.versionBadge(count))}"><small>${count}</small>${svg(ICON.chevron, 14)}</button></div>`
        + `<div class="lm-versions"${open ? '' : ' inert'}><ul class="lm-version-list" role="list">${versions}</ul></div></li>`;
    };
    const group = (key, name, list, extra = '', folder = null) => {
      const closed = prefs.collapsed.includes(key);
      const hint = folder && !folder.dynamic && !list.length ? `<li class="lm-drop-hint">${esc(w.dropHint)}</li>` : '';
      return groupHTML(key, name, list.length, list.map(item).join('') + hint, extra, folder);
    };
    /* 一组：标题整行可点，折叠记在 prefs.collapsed（重启后还是折着）；收起展开 180ms，见 .lm-group-body */
    const groupHTML = (key, name, count, body, extra = '', folder = null) => {
      const closed = prefs.collapsed.includes(key);
      return `<section class="lm-group" data-group="${esc(key)}"${folder ? ` data-folder="${esc(folder.id)}"${folder.dynamic ? '' : ' data-droppable'}` : ''}${closed ? ' data-closed' : ''}><div class="lm-group-bar"><button type="button" class="lm-group-head" data-toggle-group="${esc(key)}" aria-expanded="${!closed}" aria-label="${esc(closed ? w.expand(name) : w.collapse(name))}">${svg(ICON.chevron, 14)}<span>${esc(name)}</span><small>${count}</small></button>${extra}</div>`
        + `<div class="lm-group-body"><ul class="lm-items" role="list"${closed ? ' hidden inert' : ''}>${body}</ul></div></section>`;
    };
    /* 左栏的收藏夹：每个一组，组头有「在右边看」和「操作」（改名、删除）；手动的能把游戏或书拖进来 */
    const nameForm = (value, mode) => `<form class="lm-name-form lm-folder-form" data-folder-form="${mode}"><input class="lm-name-input" name="name" required maxlength="60" autocomplete="off" placeholder="${esc(w.folderName)}" aria-label="${esc(w.folderName)}" value="${esc(value)}"><button type="submit" class="mg-btn lm-save">${esc(w.save)}</button><button type="button" class="mg-btn" data-edit-cancel>${esc(w.cancel)}</button></form>`;
    const editRow = folder => `<section class="lm-group lm-folder-edit" data-folder="${esc(folder.id)}">${editing.mode === 'delete'
      ? `<div class="lm-confirm" role="group" aria-label="${esc(w.deleteFolder)}"><p>${esc(w.deleteAsk(folder.name))}</p><span><button type="button" class="mg-btn lm-danger" data-folder-delete="${esc(folder.id)}">${esc(w.deleteFolder)}</button><button type="button" class="mg-btn" data-edit-cancel>${esc(w.cancel)}</button></span></div>`
      : nameForm(folder.name, 'rename')}</section>`;
    const folderGroups = (editing?.mode === 'new' ? `<section class="lm-group lm-folder-edit">${nameForm(w.folderDefault, 'new')}</section>` : '') + folders.map(folder => {
      if (editing && editing.id === folder.id) return editRow(folder);
      /* 分区里只列这一类的成员；夹里只有别的类型时，这个分区就不列它 */
      const all = members.get(folder), mine = all.filter(here);
      if (all.length && !mine.length && section !== 'all') return '';
      const list = mine.filter(one => !searching || searchedIds.has(canonicalId(one.id)));
      const tools = folder.local
        ? `<button type="button" class="lm-group-remove" data-remove-dynamic="${esc(folder.id)}" aria-label="${esc(w.removeDynamic(folder.name))}" title="${esc(w.removeDynamic(folder.name))}">${svg(ICON.close, 12)}</button>`
        : `<button type="button" class="lm-group-tool" data-open-folder="${esc(folder.id)}" aria-label="${esc(w.openFolder(folder.name))}" title="${esc(w.openFolder(folder.name))}"${opened?.id === folder.id ? ' aria-pressed="true"' : ''}>${svg(ICON.grid, 14)}</button><button type="button" class="lm-group-tool" data-folder-menu="${esc(folder.id)}" aria-haspopup="menu" aria-label="${esc(w.folderMenu(folder.name))}" title="${esc(w.folderMenu(folder.name))}">${svg(ICON.more, 14)}</button>`;
      return group((folder.local ? 'dyn:' : 'col:') + folder.id, folder.name, list, tools, folder);
    }).join('');
    /* 「状态」一组学 Bangumi：想玩 / 在玩 / 玩过 / 搁置 / 抛弃五行一直在，后面是部数（0 也写），点一行就按它筛（和筛选浮层的「标记状态」是同一个条件）。
       没标状态的不单列一行（2026-12-18 店主：「没设状态 25」看不懂，没标的本来就在「全部作品」里；#2515 的版本就是这样，#2551 加了那一行）。组头写标过状态的作品数 */
    const statusPicked = filterSnapshot().libraryStatus, statusType = scoped.length || section === 'all' ? statusTypeOf(scoped) : statusTypeOf([{ isBook: section !== 'games', isVideo: section === 'video' }]);
    const statusCount = key => key === 'unmarked' ? scoped.filter(one => !STATUS_KEYS.includes(one.libraryStatus)).length : scoped.filter(one => one.libraryStatus === key).length;
    const statusKeys = STATUS_KEYS;
    const statusRows = statusKeys.map(key => { const n = statusCount(key), on = statusPicked.includes(key);
      return `<li><button type="button" class="lm-side-row${n ? '' : ' is-zero'}" data-filter-facet="libraryStatus" data-filter-key="${key}" aria-pressed="${on}"><i class="lm-status-dot" data-status="${key}" aria-hidden="true"></i><span class="lm-name">${esc(libraryStatusName(key, locale, statusType))}</span><small>${n}</small></button></li>`; }).join('');
    const statusGroup = groupHTML('status', w.statusGroup, STATUS_KEYS.reduce((sum, key) => sum + statusCount(key), 0), statusRows);
    /* 还没有收藏夹：给一行「新建收藏夹」，有了以后每个收藏夹自己一组（像 Steam 的收藏夹） */
    const folderStart = folders.length || editing ? '' : groupHTML('folders', w.folders, 0, `<li><button type="button" class="lm-side-row" data-new-folder>${svg(ICON.folder, 16)}<span class="lm-name">${esc(w.newFolder)}</span>${svg(ICON.plus, 16)}</button></li>`);
    /* 影视分区的列表先放看到一半的 */
    const halfway = section === 'video' && !searching ? scoped.filter(shows.halfway).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt) : [];
    const sideGroups = (halfway.length ? group('video:half', shows.words().halfway, halfway) : '') + (prefs.sideRecent
      ? groupByPlay(scoped, now, locale).map(entry => group(entry.key, playGroupName(entry.key, locale, w.groups), entry.games)).join('')
      : prefs.grouping === 'kind'
        ? groupByKind(scoped, now, locale).map(entry => group(entry.key, kindName(entry.kind), entry.games)).join('')
        : scoped.length ? group('all', searching ? w.results : w.allWorks, [...scoped].sort(compareBy('name', locale))) : '');
    const options = (list, labels, chosen) => list.map(key => `<option value="${key}"${key === chosen ? ' selected' : ''}>${esc(labels[key])}</option>`).join('');

    /* ── 右栏首页：最近货架 + 全部 ──
       货架照 Steam「最近游戏」：第一张是横向大卡（和竖封面同高，宽约 1.9 倍：左边封面、右边标题和读了多少），其余是同高的竖封面；
       每张上方一格时间标签（今天 / 昨天 / 这周…），同一段只写在第一张上。卡上只有图和字，不放启动按钮。 */
    const recent = narrowed ? [] : everything.filter(game => here(game) && game.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 12);
    /* 店主 12-16「数据啊字体啥的要继续优化」：数字做主角（大号等宽数字，单位缩小），标签在下面小字，三栏横排，学 Steam 游戏页那排 游戏时间 / 最后运行 */
    const unit = text => text.replace(/([^\d,.\s]+)/g, '<small>$1</small>');
    const stat = (label, value) => `<span class="lm-stat"><b>${value}</b><span>${esc(label)}</span></span>`;
    let lastBucket = '';
    const shelfItem = (game, index) => {
      const bucket = bucketOf(game.lastPlayedAt), label = bucket === lastBucket ? '' : w.buckets[bucket];
      lastBucket = bucket;
      const when = `<span class="lm-bucket" aria-hidden="true">${esc(label)}</span>`;
      if (index) return `<div class="lm-shelf-item">${when}<button type="button" class="lm-recent${game.isBook ? ' is-book' : ''}" ${opener(game)} aria-label="${esc(game.title)}"><span class="lm-cover" data-initial="${esc(initial(game.title))}">${picture(game)}</span><span class="lm-recent-title">${esc(game.title)}</span></button></div>`;
      if ((section === 'novel' || section === 'comic') && game.opened) return `<div class="lm-shelf-item is-featured">${when}${bookHeroHTML(game, { esc, locale, picture: picture(game), opener: opener(game), play: svg(ICON.play, 16), initial: initial(game.title) })}</div>`;
      const stats = game.isBook
        ? stat(w.progressLabel, esc(bookState(game))) + (game.author ? stat(w.author, esc(game.author)) : '')
        : stat(w.read, unit(esc(env.duration(game.readingSeconds)))) + stat(w.chars, esc(env.number(game.characters || 0))) + stat(w.last, unit(esc(env.relativeTime(game.lastPlayedAt))));
      const meter = game.isBook && game.opened ? `<span class="lm-meter" aria-hidden="true"><i style="width:${Math.round(game.progress * 100)}%"></i></span>` : '';
      /* 大卡（店主 12-17 选的 B「CG 横幅」）：右边铺这部作品的一张 CG（VNDB 上色情、暴力都是 0 的截图，见 services/detail-cg.cjs，和详情页同一份），
         左边压暗放大标题，封面压在 CG 左缘；没有合格的 CG 就是清晰封面加纯色底，不拿封面放大或模糊当底 */
      const by = game.isBook ? '' : (game.work?.developers || []).map(one => one.name).filter(Boolean).join(' / ');
      const primary = game.isBook
        ? `<button type="button" class="mg-btn-primary lm-hero-btn" ${opener(game)}>${svg(ICON.play, 16)}<span>${esc(game.isVideo ? w.continueWatching : w.continueReading)}</span></button>`
        : `<button type="button" class="mg-btn-primary lm-hero-btn" data-continue-game="${esc(game.id)}">${svg(ICON.play, 16)}<span>${esc(env.gameActions?.(game.id)?.start?.label || w.continueGame)}</span></button>`;
      return `<div class="lm-shelf-item is-featured">${when}<div class="lm-hero${game.isBook ? ' is-book' : ''}"><button type="button" class="lm-recent is-featured${game.isBook ? ' is-book' : ''}" ${opener(game)} aria-label="${esc(game.title)}">`
        + `<span class="lm-recent-cg" aria-hidden="true"${game.isBook ? '' : ` data-cg="${esc(game.id)}" data-cg-work="${esc(game.vndbId || '')}"`}></span><span class="lm-cover" data-initial="${esc(initial(game.title))}">${picture(game)}</span>`
        + `<span class="lm-recent-body"><strong>${esc(game.title)}</strong>${by ? `<small class="lm-recent-by">${esc(by)}</small>` : ''}<span class="lm-stats">${stats}</span>${meter}</span></button>`
        + `<span class="lm-hero-acts">${primary}<button type="button" class="mg-btn lm-hero-btn" ${opener(game)}>${esc(w.heroDetails)}</button></span></div></div>`;
    };
    const shelfHTML = section === 'video' ? narrowed ? '' : shows.shelfHTML(recent, { esc, locale, picture, opener, svg, icons: ICON, initial, names: w, when: recent[0] ? w.buckets[bucketOf(recent[0].lastPlayedAt)] : '' }) : recent.length ? `<section class="lm-shelf" aria-label="${esc(w.shelf)}"><header class="lm-row-head lm-shelf-head"><h2>${esc(w.shelf)}</h2><span class="lm-shelf-nav"><button type="button" class="lm-icon mg-btn-icon" data-shelf="-1" aria-label="${esc(w.shelfPrev)}" title="${esc(w.shelfPrev)}">${svg(ICON.left)}</button><button type="button" class="lm-icon mg-btn-icon" data-shelf="1" aria-label="${esc(w.shelfNext)}" title="${esc(w.shelfNext)}">${svg(ICON.right)}</button></span></header>`
      + `<div class="lm-shelf-row">${recent.map(shelfItem).join('')}</div></section>` : '';
    const entries = gridEntries(games, openStack ? null : shown, prefs.sort, locale, !openStack);
    const groups = groupEntries(entries, prefs.grouping, { now, locale, collections: shown, games });
    const count = games.length;
    const chips = appliedFilters(searched, env.labels(), locale);
    const openChip = opened ? `<button type="button" class="lm-chip is-opened" data-opened-clear>${svg(opened.kind === 'stack' ? ICON.grid : ICON.folder, 12)}${esc(openName)}<i aria-hidden="true">${svg(ICON.close, 12)}</i></button>` : '';
    const scopeChip = prefs.scope === 'all' ? '' : `<button type="button" class="lm-chip" data-scope-clear>${esc(scopeName(prefs.scope))}<i aria-hidden="true">${svg(ICON.close, 12)}</i></button>`;
    const conditions = scopeChip + chips.map(chip => `<button type="button" class="lm-chip" data-chip-facet="${esc(chip.facet)}" data-chip-key="${esc(chip.key)}"><span>${esc(chip.facetName)}</span>${esc(chip.name)}<i aria-hidden="true">${svg(ICON.close, 12)}</i></button>`).join('');
    const clear = `<button type="button" class="lm-chip-clear" data-chips-clear>${esc(w.clear)}</button>`;
    const chipRow = (content, side = '') => content ? `<div class="lm-chips${side}" role="group" aria-label="${esc(w.filters)}">${content}</div>` : '';
    const sideChips = !prefs.sideHidden && conditions ? chipRow(conditions + clear, ' lm-side-chips') : '';
    const chipHTML = chipRow(openChip + (prefs.sideHidden && conditions ? conditions + clear : ''));
    const adaptOf = game => embedStatus(game, locale);
    /* 2026-12-17 进度（Steam 成就 > 结局 > CG，services/game-progress.cjs 的 rank）：封面底边一条细线，取排在最前、有总数且有完成的那个来源，悬停说几分之几 */
    const progressMark = game => { const line = progressLine(game.progress); return line ? `<span class="lm-progress" title="${esc(progressTitle(line, locale) + ' ' + progressShort(line))}"><i style="width:${Math.round(line.done / line.total * 100)}%"></i></span>` : ''; };
    const ADAPT_RANK = ['verified', 'supported', 'readonly', 'pending', 'unknown', 'unsupported'];
    const tone = kind => kind === 'verified' || kind === 'supported' ? 'ok' : kind === 'unsupported' ? 'no' : 'wait';
    const stackCard = entry => {
      const lead = entry.games.find(one => one.cover) || entry.games[0], size = w.volumes(entry.games.length);
      return `<div class="lm-card is-series is-book-stack" data-stack-id="${esc(entry.series.id)}"><button type="button" class="lm-card-hit" data-open-stack="${esc(entry.series.id)}" aria-label="${esc(entry.title + ' · ' + size)}"><span class="lm-cover lm-stack" data-initial="${esc(initial(entry.title))}"><i aria-hidden="true"></i><i aria-hidden="true"></i>${picture(lead)}<span class="lm-badge">${env.icon('layers')}${entry.games.length}</span></span><span class="lm-title">${esc(entry.title)}</span><span class="lm-meta"><i class="lm-dot is-book" aria-hidden="true"></i>${esc(kindName(lead.kind))}<span class="lm-time">${esc(size)}</span></span></button></div>`;
    };
    const card = entry => {
      if (entry.type === 'series' && entry.series.books) return stackCard(entry);
      if (entry.type === 'series') {
        const lead = entry.games.find(game => game.available && game.cover) || entry.games.find(game => game.cover) || entry.games[0];
        const size = entry.versions ? w.versions(entry.games.length) : w.series(entry.works || entry.games.length);
        return `<div class="lm-card is-series" data-series-id="${esc(entry.series.id)}"><button type="button" class="lm-card-hit" data-open-series="${esc(entry.series.id)}" aria-label="${esc(entry.title + ' · ' + size)}"><span class="lm-cover lm-stack" data-initial="${esc(initial(entry.title))}"><i aria-hidden="true"></i><i aria-hidden="true"></i>${picture(lead)}<span class="lm-badge">${env.icon('layers')}${entry.versions ? entry.games.length : entry.works || entry.games.length}</span></span><span class="lm-title">${esc(entry.title)}</span><span class="lm-meta">${esc(size)}</span></button></div>`;
      }
      if (entry.type === 'book') {
        const book = entry.game;
        return `<div class="lm-card is-book" data-book-id="${esc(book.bookId)}"><button type="button" class="lm-card-hit" ${opener(book)} draggable="true" data-drag="${esc(itemKey(book))}" aria-label="${esc(book.title)}"><span class="lm-cover" data-initial="${esc(initial(book.title))}">${picture(book)}</span><span class="lm-title">${esc(book.title)}</span><span class="lm-meta"><i class="lm-dot is-book" aria-hidden="true"></i>${esc(section === 'video' && shows.words().forms[formOf(book.video)] || kindName(book.kind))}<span class="lm-time">${esc(bookState(book))}</span></span></button></div>`;
      }
      const game = entry.game, adapt = adaptOf(game), count = game.versions?.length > 1 ? game.versions.length : 0;
      /* 同一作品的几个版本是一张卡：封面后面错开露出卡边（两版一层，三版及以上两层），和合集那叠封面同一种样子，不写字；
         点开是最近玩的那个版本，详情页启动按钮的下拉里换版本 */
      return `<div class="lm-card${game.available ? '' : ' is-missing'}" data-member-id="${esc(game.id)}"${count ? ` data-versions="${count}"` : ''}><button type="button" class="lm-card-hit" data-open-game="${esc(game.id)}" draggable="true" data-drag="${esc(itemKey(game))}" aria-label="${esc(count ? game.title + ' · ' + w.versionBadge(count) : game.title)}"><span class="lm-cover${count ? ' lm-stack' : ''}" data-initial="${esc(initial(game.title))}">${count ? '<i aria-hidden="true"></i>'.repeat(count > 2 ? 2 : 1) : ''}${picture(game)}${progressMark(game)}</span><span class="lm-title">${esc(game.title)}</span><span class="lm-meta"><i class="lm-dot is-${tone(adapt.kind)}"></i><span class="lm-adapt" title="${esc(game.available ? adapt.tooltip || adapt.label : w.missing)}">${esc(game.available ? adapt.label : w.missing)}</span>${game.readingSeconds ? `<span class="lm-time">${esc(env.duration(game.readingSeconds))}</span>` : ''}</span></button></div>`;
    };
    const row = entry => {
      if (entry.type === 'series' && entry.series.books) {
        const lead = entry.games.find(one => one.cover) || entry.games[0];
        return `<button type="button" class="lm-row is-book" data-open-stack="${esc(entry.series.id)}"><span class="lm-thumb">${picture(lead)}</span><span class="lm-row-title"><b>${esc(entry.title)}</b><small>${esc(w.volumes(entry.games.length))}</small></span>`
          + `<span class="lm-col lm-col-adapt"><i class="lm-dot is-book"></i>${esc(kindName(lead.kind))}</span><span class="lm-col lm-num">${entry.lastPlayedAt ? esc(env.relativeTime(entry.lastPlayedAt)) : '—'}</span><span class="lm-col lm-num">—</span><span class="lm-col lm-num">—</span><span class="lm-col lm-num">—</span></button>`;
      }
      if (entry.type === 'book') {
        const book = entry.game;
        return `<button type="button" class="lm-row is-book" ${opener(book)} draggable="true" data-drag="${esc(itemKey(book))}"><span class="lm-thumb">${picture(book)}</span><span class="lm-row-title"><b>${esc(book.title)}</b><small>${esc(book.author)}</small></span>`
          + `<span class="lm-col lm-col-adapt"><i class="lm-dot is-book"></i>${esc(kindName(book.kind))} · ${esc(bookState(book))}</span><span class="lm-col lm-num">${book.lastPlayedAt ? esc(env.relativeTime(book.lastPlayedAt)) : '—'}</span><span class="lm-col lm-num">—</span><span class="lm-col lm-num">—</span><span class="lm-col lm-num">—</span></button>`;
      }
      const isSeries = entry.type === 'series', game = isSeries ? (entry.games.find(one => one.cover) || entry.games[0]) : entry.game;
      /* 合集行的适配列写成员里最好的那个（有一部能内嵌就写它），全都没文件才写「文件不在」；原来合集这一列是空的 */
      const best = isSeries ? (entry.games.filter(one => one.available).length ? entry.games.filter(one => one.available) : entry.games).map(adaptOf).sort((x, y) => ADAPT_RANK.indexOf(x.kind) - ADAPT_RANK.indexOf(y.kind))[0] : null;
      const adapt = isSeries ? best : adaptOf(game), present = isSeries ? entry.games.some(one => one.available) : game.available;
      const open = isSeries ? `data-open-series="${esc(entry.series.id)}"` : `data-open-game="${esc(game.id)}"`;
      return `<button type="button" class="lm-row${!isSeries && !game.available ? ' is-missing' : ''}" ${open}${isSeries ? '' : ` draggable="true" data-drag="${esc(itemKey(game))}"`}><span class="lm-thumb">${picture(game)}</span><span class="lm-row-title"><b>${esc(entry.title)}</b><small>${esc(isSeries ? (entry.versions ? w.versions(entry.games.length) : w.series(entry.works || entry.games.length)) : game.versions?.length > 1 ? w.versionBadge(game.versions.length) : (game.engine || ''))}</small></span>`
        + `<span class="lm-col lm-col-adapt">${adapt ? `<i class="lm-dot is-${tone(adapt.kind)}"></i>${esc(present ? adapt.label : w.missing)}` : ''}</span><span class="lm-col lm-num">${entry.lastPlayedAt ? esc(env.relativeTime(entry.lastPlayedAt)) : '—'}</span><span class="lm-col lm-num">${esc(env.duration(entry.readingSeconds))}</span><span class="lm-col lm-num">${esc(env.number(entry.characters || 0))}</span><span class="lm-col lm-num">${esc(env.number(entry.learnedWords || 0))}</span></button>`;
    };
    const head = `<div class="lm-row lm-row-labels" aria-hidden="true"><span></span><span class="lm-row-title">${esc(w.title)}</span><span class="lm-col lm-col-adapt">${esc(w.adapt)}</span><span class="lm-col lm-num">${esc(w.last)}</span><span class="lm-col lm-num">${esc(w.read)}</span><span class="lm-col lm-num">${esc(w.chars)}</span><span class="lm-col lm-num">${esc(w.words)}</span></div>`;
    const groupLabel = entry => entry.kind ? kindName(entry.kind) : entry.label != null ? (entry.label || w.groups.noEngine) : entry.key === 'all' ? '' : entry.key === 'loose' ? w.groups.loose : playGroupName(entry.key, locale, w.groups);
    const body = groups.map(entry => {
      const label = groupLabel(entry), items = entry.entries;
      return `<section class="lm-section" data-section="${esc(entry.key)}">${label ? `<h3 class="lm-section-head"><span>${esc(label)}</span><small>${items.length}</small></h3>` : ''}${prefs.layout === 'rows' ? `<div class="lm-rows">${items.map(row).join('')}</div>` : `<div class="lm-grid">${items.map(card).join('')}</div>`}</section>`;
    }).join('');
    const showSide = prefs.sideHidden ? `<button type="button" class="lm-icon lm-flat lm-show-side" data-side-toggle aria-label="${esc(w.showSide)}" title="${esc(w.showSide)}">${svg(ICON.side, 18)}</button>` : '';
    const heading = opened ? openName : searching ? w.results : prefs.scope !== 'all' ? scopeName(prefs.scope) : w.allWorks;
    const video = section === 'video' && !searching && !opened;
    /* 一部片子都没有：没有墙可排，接着放推荐 */
    const noShows = video && !everything.some(one => inSection(one, 'video'));
    const home = shelfHTML + (video ? shows.barHTML({ esc, locale, items: everything.filter(one => inSection(one, 'video')) }) : '') + (noShows ? shows.moreHTML({ esc }) : `<header class="lm-row-head lm-toolbar"><h2><span>${esc(heading)}</span>${searching ? '' : `<small>${count}</small>`}</h2>`
      + (searching && !entries.length ? '</header>' : `<span class="lm-tools">`
      + `<label class="lm-tool"><span>${esc(w.sortBy)}</span><select data-pref="sort" aria-label="${esc(w.sortBy)}">${options(SORTS, w.sorts, prefs.sort)}</select></label>`
      + `<label class="lm-tool"><span>${esc(w.groupBy)}</span><select data-pref="grouping" aria-label="${esc(w.groupBy)}">${options(GROUPINGS, w.groupings, prefs.grouping)}</select></label>`
      + `<span class="lm-seg mg-seg" role="radiogroup" aria-label="${esc(w.layout)}"><button type="button" role="radio" data-layout="grid" aria-checked="${prefs.layout === 'grid'}" aria-label="${esc(w.grid)}" title="${esc(w.grid)}">${svg(ICON.grid)}</button><button type="button" role="radio" data-layout="rows" aria-checked="${prefs.layout === 'rows'}" aria-label="${esc(w.rows)}" title="${esc(w.rows)}">${svg(ICON.rows)}</button></span>`
      + `<label class="lm-size"${prefs.layout === 'rows' ? ' hidden' : ''}><span class="lm-sr">${esc(w.size)}</span>${svg(ICON.small, 14)}<input type="range" min="0" max="${COVER_SIZES.length - 1}" step="1" value="${prefs.size}" aria-label="${esc(w.size)}" title="${esc(w.size)}">${svg(ICON.large, 14)}</label></span></header>`))
      /* 搜了但库里一部都没有：一行说清，不画空的「库里已有」格子，也不给排序、分组、视图开关 */
      + chipHTML + (searching && !entries.length ? `<h3 class="lm-section-head lm-local-head lm-local-none"><span>${esc(w.notInLibrary(query))}</span></h3>` : searching ? `<h3 class="lm-section-head lm-local-head"><span>${esc(w.inLibrary)}</span><small>${count}</small></h3><div class="lm-local-list">` : '') + (prefs.layout === 'rows' && entries.length ? head : '')
      + (entries.length ? body : searching || noShows ? '' : `<p class="lm-empty lm-empty-main">${esc(narrowed ? env.noResults() : w.empty)}</p>`)
      + (searching && entries.length ? '</div>' : '')
      + (video ? shows.chartsHTML() : '')
      /* 在线结果（聚合搜索和其他在线来源，library-online.js 并发搜）放在本地结果后面那一格 */
      + '<div class="lm-online"></div>';
    /* 库里一部都没有（不是筛空了）：不画空货架和空工具条，给两个入口 */
    const emptyHTML = `<div class="lm-empty-lib"><h2>${esc(w.emptyLibrary)}</h2><p>${esc(w.emptyHint)}</p><span><button type="button" class="mg-btn-primary" data-add-kind="game">${svg(ICON.spark)}<span>${esc(w.addGameShort)}</span></button><button type="button" class="mg-btn" data-add-kind="book">${svg(ICON.down)}<span>${esc(w.addBookShort)}</span></button></span></div>`;
    /* 这个分区里一部都没有，库里别处有：只说这一类，给这一类的入口。影视自己带入口和推荐 */
    const sw = sectionWords(locale), bare = !narrowed && section !== 'video' && !everything.some(here);
    const sectionEmpty = `<div class="lm-empty-lib"><h2>${esc(sw.none[section] || '')}</h2><span><button type="button" class="mg-btn-primary" data-add-kind="${section === 'games' ? 'game' : 'book'}">${svg(section === 'games' ? ICON.spark : ICON.down)}<span>${esc(sw.add[section] || '')}</span></button></span></div>`;
    const homeHTML = bare ? section === 'all' || !everything.length ? emptyHTML : sectionEmpty : home;

    /* 搜索输入框始终留在原 DOM 里，避免筛选重绘中断输入法；两栏和输入框共用同一栏宽。 */
    const frame = host.closest('.main') || host, showingDetail = isDetail();
    for (const node of new Set([host, frame])) { node.style.setProperty('--lm-span', String(span || prefs.span)); setSideWidth(node, liveSideWidth || sideWidth()); node.classList.toggle('lm-side-off', prefs.sideHidden); }
    host.classList.toggle('lm-side-hidden', prefs.sideHidden);
    host.classList.toggle('lm-is-detail', showingDetail);
    // 元数据、书架和收藏夹异步刷新时，复用已经解码的图。等下一次交叉观察回调才填 src 会空白一帧
    const previous = new Map();
    for (const img of host.querySelectorAll('img[data-loaded-cover]:not(.lm-fill)')) {
      if (!img.naturalWidth) continue;
      const id = img.dataset.loadedCover;
      if (!previous.has(id)) previous.set(id, []);
      previous.get(id).push(img);
    }
    const sidebar = (prefs.sideHidden ? showSide : `<aside class="lm-side" aria-label="${esc(w.all)}">`
      + `<div class="lm-side-top"><button type="button" class="lm-home" data-library-home${!showingDetail && !query && !opened ? ' aria-current="page"' : ''}>${svg(ICON.home, 16)}<span>${esc(w.home)}</span></button>`
      /* 主页旁边三颗：时钟按最近打开分段，播放键只看已安装的（学 Steam 左栏），最右收起左栏 */
      + `<span class="lm-side-end"><button type="button" class="lm-icon lm-flat" data-side-recent aria-pressed="${prefs.sideRecent}" aria-label="${esc(w.sideRecent)}" title="${esc(w.sideRecent)}">${svg(ICON.clock, 18)}</button>`
      + `<button type="button" class="lm-icon lm-flat" data-side-installed aria-pressed="${prefs.sideInstalled}" aria-label="${esc(w.sideInstalled)}" title="${esc(w.sideInstalled)}">${svg(ICON.ready, 18)}</button>`
      + `<button type="button" class="lm-icon lm-flat" data-side-toggle aria-label="${esc(w.hideSide)}" title="${esc(w.hideSide)}">${svg(ICON.fold, 18)}</button></span></div>`
      + `<div class="lm-side-scope">${switchHTML(section, { esc, locale })}</div>`
      + `<div class="lm-side-search" aria-hidden="true"></div>`
      + sideChips
      + `<div class="lm-list" role="navigation">${statusGroup}${folderStart}${folderGroups}${sideGroups || (bare || section === 'video' && !everything.some(one => inSection(one, 'video')) ? '' : `<p class="lm-empty">${esc(w.empty)}</p>`)}</div>`
      + `<div class="lm-resize" role="separator" tabindex="0" aria-orientation="vertical" aria-valuemin="${SIDE_WIDTH.min}" aria-valuemax="${SIDE_WIDTH.max}"${sideWidth() ? ` aria-valuenow="${sideWidth()}"` : ''} aria-label="${esc(w.resize)}" title="${esc(w.resize)}"></div></aside>`);
    const pane = `<div class="lm-main" data-layout="${prefs.layout}" style="--lm-cover:${COVER_SIZES[prefs.size]}px">${showingDetail ? '<div class="lm-detail"></div>' : homeHTML}</div>`;
    const extras = (overlay ? overlayHTML(w, esc, locale, filterItems()) : '')
      /* 底部一条状态栏（Steam 的「添加游戏 / 管理下载」）：添加、管理下载、更多 */
      + `<footer class="lm-statusbar"><button type="button" class="lm-bar-btn" data-add aria-haspopup="menu">${svg(BAR.add, 18)}<span>${esc(w.add)}</span></button><button type="button" class="lm-bar-btn" data-downloads>${svg(BAR.down, 18)}<span>${esc(w.manageDownloads)}</span></button><button type="button" class="lm-bar-btn lm-more" data-more aria-haspopup="menu" aria-label="${esc(w.more)}" title="${esc(w.more)}">${svg(BAR.more, 18)}<span>${esc(w.more)}</span></button></footer>`;

    /* 左栏常驻：同一块一直在，只换里面的列表，切分区时不闪不跳 */
    const oldSide = host.querySelector(':scope > .lm-side'), keepSide = !prefs.sideHidden && keepSidebar(oldSide, sidebar);
    for (const child of [...host.children]) if (!(keepDetail && child === main) && !(keepSide && child === oldSide)) child.remove();
    if (!keepSide) host.insertAdjacentHTML('afterbegin', sidebar);
    if (!keepDetail) host.firstElementChild.insertAdjacentHTML('afterend', pane);
    host.querySelector(':scope > .lm-main').insertAdjacentHTML('afterend', extras);

    const filterButton = frame.querySelector('.field-search .lf-toggle');
    if (filterButton) {
      filterButton.setAttribute('aria-controls', 'lm-filters');
      filterButton.setAttribute('aria-expanded', String(overlay));
    }
    env.enhance(host);
    const mainEl = host.querySelector('.lm-main'), sideEl = host.querySelector('.lm-list'), shelfEl = host.querySelector('.lm-shelf-row');
    stop.push(lazyCovers(mainEl, mainEl, id => covers.get(id), previous));
    /* 换了分区：主区轻轻淡进来（减少动态时样式表里关掉） */
    if (swapped && !showingDetail) mainEl.classList.add('is-entering');
    if (!showingDetail) stop.push(mountPages(mainEl, { api: env.api, esc }));
    if (!showingDetail && video) stop.push(shows.mount(mainEl, { items: everything.filter(one => inSection(one, 'video')) }));
    // A deep link may target a game outside a saved filter or inside a collapsed group.
    // Keep the user's filters intact and pin only the selected entry until detail closes.
    if (showingDetail && sideEl && (current.type === 'game' || section !== 'all') && !sideEl.querySelector('.lm-items:not([hidden]) .lm-item.is-current')) {
      const game = (current.type === 'game' ? visible : books).find(one => canonicalId(one.id) === selected);
      if (game) {
        sideEl.querySelector('.lm-empty')?.remove();
        sideEl.insertAdjacentHTML('afterbegin', '<ul class="lm-items" role="list">' + item(game) + '</ul>');
      }
    }
    if (sideEl) stop.push(lazyCovers(host.querySelector('.lm-side'), sideEl, id => covers.get(id), previous));
    heroSlot = host.querySelector('.lm-recent-cg[data-cg]');
    if (heroSlot) {
      const { cg: id, cgWork } = heroSlot.dataset;
      if (hero?.id === id && hero.cgWork === cgWork) showHero();
      else {
        hero = { id, cgWork };
        loadHero(hero, id);
      }
    }
    markPicked(host);
    if (showingDetail) {
      /* 详情没有在线结果槽，面板会暂时移回主容器。重绘或离开管理视图时一并清除标记。 */
      frame.classList.add('lm-detail-open');
      stop.push(() => frame.classList.remove('lm-detail-open'));
      if (!keepDetail) {
        const box = mainEl.querySelector('.lm-detail');
        box.dataset.type = current.type; box.dataset.id = current.id;
        const result = detailProvider.mount(box, { ...current }, { locale, back: () => select(host, null) });
        /* ‹ › 带回来的「开着阅读器」只用一次：之后重画这一项不再自动开读 */
        if (current.reading) current = { type: current.type, id: current.id };
        unmountDetail = typeof result === 'function' ? result : null;
      }
    } else { mainEl.scrollTop = scrolls.main; }
    const localEl = mainEl.querySelector('.lm-local-list');
    if (localEl) localEl.scrollTop = scrolls.local;
    if (overlay) {
      placeFilters(host); host.querySelector('.lm-fbody').scrollTop = filterScroll;
      const list = pickScroll && host.querySelector(`.lm-pickpop[data-pick-for="${CSS.escape(pickScroll.id)}"] .lm-picklist`);
      if (list) list.scrollTop = pickScroll.top;
    }
    if (sideEl) sideEl.scrollTop = scrolls.side;
    if (shelfEl) shelfEl.scrollLeft = scrolls.shelf;
    /* 从作品页回来、或换了选中的作品：选中的那一项不在视野里就把它挪进来。别的重画（新建收藏夹、改名、勾选）不动左栏，
       12-19 店主：点「新建收藏夹」后左栏滚到了选中的游戏，还得往上翻回去填名字。正在填的收藏夹表单在视野里。 */
    const chosen = sideEl?.querySelector('.lm-items:not([hidden]) .lm-item.is-current');
    if (chosen && (!side || selected !== shownSelected)) { const a = chosen.getBoundingClientRect(), b = sideEl.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) chosen.scrollIntoView({ block: 'center' }); }
    if (sideEl) shownSelected = selected;
    const folderForm = editing && sideEl?.querySelector('.lm-folder-edit');
    if (folderForm) { const a = folderForm.getBoundingClientRect(), b = sideEl.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) folderForm.scrollIntoView({ block: 'nearest' }); }
    if (focus) restoreFocus(host, focus);
    /* 键盘走到的选项在下拉框里看得见 */
    if (document.activeElement?.closest?.('.lm-picklist')) document.activeElement.scrollIntoView({ block: 'nearest' });
    for (const { input, mode, id, selection } of drafts) {
      const next = host.querySelector(mode ? '.lm-folder-form input' : '.lm-ffoot .lm-name-input');
      if (!next || next.form.dataset.folderForm !== mode || next.closest('[data-folder]')?.dataset.folder !== id) continue;
      next.value = input.value;
      if (selection) { next.focus({ preventScroll: true }); next.setSelectionRange(...selection); }
    }
    /* 主框的在线搜索（library-online.js / search-all.js）放进 .lm-online（没在搜时它是空的）；看详情时没有这一格 */
    env.onRender?.(host.querySelector('.lm-online'));
    bind(host, filterItems);
    if (showingDetail || query || opened) document.querySelector('.lib-theme-chooser:not([data-manual])')?.remove();
    const anchor = again && host.querySelector(again.selector);
    if (anchor) {
      anchoredMenu(again.selector, again.open, anchor);
      for (const id of again.path || []) menuAgain.menu?.querySelector(`.lm-menu-item[data-menu="${CSS.escape(id)}"]:not([disabled])`)?.click();
      if (againItem) menuAgain.menu.querySelector(`.lm-menu-item[data-menu="${CSS.escape(againItem)}"]:not([disabled])`)?.focus({ preventScroll: true });
    }
  }

  /* 新画的左栏和旧的逐块对：按钮只换属性，列表和已选条件换内容，节点留着（焦点、滚动、拖着的分隔条都不断） */
  function keepSidebar(old, html) {
    if (!old) return false;
    const box = document.createElement('template');
    box.innerHTML = html;
    const next = box.content.firstElementChild;
    const same = (from, to) => { for (const { name, value } of to.attributes) if (from.getAttribute(name) !== value) from.setAttribute(name, value); for (const name of from.getAttributeNames()) if (!to.hasAttribute(name) && !['data-tooltip', 'style'].includes(name)) from.removeAttribute(name); };
    const pairs = ['.lm-side-top', '.lm-side-scope'].map(pick => [old.querySelector(pick), next.querySelector(pick)]);
    for (const [from, to] of pairs) {
      const a = [...from.querySelectorAll('*')], b = [...to.querySelectorAll('*')];
      if (a.length !== b.length) { from.innerHTML = to.innerHTML; continue; }
      a.forEach((node, at) => { same(node, b[at]); if (!b[at].childElementCount && node.textContent !== b[at].textContent) node.textContent = b[at].textContent; });
    }
    same(old.querySelector('.lm-resize'), next.querySelector('.lm-resize'));
    old.querySelector('.lm-side-chips')?.remove();
    const chips = next.querySelector('.lm-side-chips'), list = old.querySelector('.lm-list');
    if (chips) list.before(chips);
    list.replaceChildren(...next.querySelector('.lm-list').childNodes);
    return true;
  }

  /* 切分区：选中的详情、打开的收藏夹、多选都放下；搜索词换成那边的 */
  function switchSection(host, next) {
    if (!SECTIONS.includes(next) || next === prefs.section) { if (isDetail() || opened) { opened = null; select(host, null); } return; }
    keepScrolls(host);
    const search = enterSection(next, env.search());
    opened = null; pickOpen = null; naming = false; editing = null; picked.clear();
    for (const key of Object.keys(finds)) delete finds[key];
    if (current) { current = null; env.onSelect?.(null); }
    lastSearch = search.trim();
    env.setSearch?.(search);
    remember(); env.onChange();
  }

  /* 筛选浮层：搜索框正下方的一张小卡。顶上是已选条件（点一下去掉），中间一列可收起的分组，收起的组标题后面写已选几项和它们的名字；
     计数为 0 的选项不列（已选的照样列，「显示全部」里也还在），长分面先列前几项，其余用组内搜索或「显示全部」。 */
  function overlayHTML(w, esc, locale, list) {
    const text = filterMessages(locale);
    const { total, facets } = libraryFilterOptions(list, filterSnapshot(), { locale, labels: env.labels() });
    /* 作品类型由左栏的多选提供，题材里不重复列同名标签，保留原分类、计数和旧收藏夹的筛选条件。 */
    const byKey = new Map(facets.map(({ key, options }) => [key, key === 'kind' ? SECTION_KINDS[prefs.section].length > 1 ? options.filter(option => SECTION_KINDS[prefs.section].includes(option.key)) : [] : key === 'genres' || key === 'themes' ? options.filter(option => !KINDS.includes(option.key)) : options]));
    /* 「语言：中文」和「有中文版」说的是同一件事：有中文版这一分面时，语言里不再单列中文（已经选了的照样列出，能取消）。
       书只有语言、没有「有中文版」（#2405 评审）：库里有中文书时两者不等价，中文照样留在语言里。 */
    const chineseOnlyByLanguage = list.some(item => { const values = gameFacets(item); return (values.variants || [values]).some(row => row.language.includes('zh') && !row.chinese.length); });
    if (byKey.get('chinese')?.length && !chineseOnlyByLanguage) byKey.set('language', (byKey.get('language') || []).filter(option => option.key !== 'zh' || option.selected));
    const check = (facet, option) => `<button type="button" role="checkbox" class="lm-check${option.count ? '' : ' is-empty'}" aria-checked="${option.selected}" data-filter-facet="${esc(facet)}" data-filter-key="${esc(option.key)}" data-count="${option.count}" title="${esc(option.name + ' · ' + option.count)}"><i aria-hidden="true">${svg(ICON.check, 12)}</i><span>${esc(option.name)}</span></button>`;
    const groups = OVERLAY.map(group => {
      const checks = group.facets.filter(key => !PICK.has(key)), picks = group.facets.filter(key => PICK.has(key));
      const pickOptions = picks.flatMap(key => (byKey.get(key) || []).map(option => ({ key, option })));
      const range = group.id === 'year';
      return { ...group, name: w.groupNames[group.id] || text.facets[group.id], picks, pickOptions, range,
        rows: checks.flatMap(key => (byKey.get(key) || []).filter(option => option.selected || (!range && option.count)).map(option => check(key, option))),
        live: pickOptions.filter(({ option }) => option.selected || option.count) };
    }).filter(group => group.range || group.rows.length || group.live.length);
    const snap = filterSnapshot(), from = snap.releasedFrom[0] || '', to = snap.releasedTo[0] || '';
    const presetNames = [text.year[2020], '2010–2019', '2000–2009', text.year[1990]];
    /* 年份组：起止两个年月框（只填一端也行），下面是常用范围，点一下填好、再点一下清掉 */
    const rangeHTML = group => {
      const field = (key, value, label, prefix) => `<label class="lm-month"><span aria-hidden="true">${esc(prefix)}</span><input type="text" inputmode="numeric" maxlength="12" autocomplete="off" spellcheck="false" data-range="${key}" value="${esc(value)}" placeholder="${esc(w.range.placeholder)}" aria-label="${esc(label)}" title="${esc(w.range.hint)}"></label>`;
      const presets = RANGE_PRESETS.map(([a, b], index) => `<button type="button" role="radio" class="lm-check is-radio" aria-checked="${(from || to) && from === a && to === b ? 'true' : 'false'}" data-range-preset="${a}|${b}"><i aria-hidden="true"></i><span>${esc(presetNames[index])}</span></button>`).join('');
      return `<div class="lm-range" role="group" aria-labelledby="lm-fg-${group.id}">${field('releasedFrom', from, w.range.fromLabel, w.range.from)}${field('releasedTo', to, w.range.toLabel, w.range.to)}</div>`
        + `<div class="lm-fopts" role="radiogroup" aria-label="${esc(w.range.presets)}">${presets}</div>` + (group.rows.length ? `<div class="lm-fopts" role="group" aria-labelledby="lm-fg-${group.id}">${group.rows.join('')}</div>` : '');
    };
    /* 一组：小号强调色标题，下面是复选框；值多的分面是一个下拉框，按钮上写已选的值 */
    const groupHTML = group => {
      const chosen = group.pickOptions.filter(({ option }) => option.selected).map(({ option }) => option.name);
      const empty = group.picks.length === 1 && w.anyOf[group.picks[0]] || w.any, open = pickOpen === group.id;
      const pick = group.live.length ? `<button type="button" class="lm-pick${chosen.length ? ' is-set' : ''}" data-pick-open="${group.id}" data-pick-facets="${group.picks.join(' ')}" aria-haspopup="listbox" aria-expanded="${open}" title="${esc(chosen.join(w.listJoin) || empty)}"><span>${esc(chosen.join(w.listJoin) || empty)}</span>${svg(ICON.chevron, 16)}</button>` : '';
      const head = `<section class="lm-fgroup${group.range ? ' is-range' : group.rows.length ? '' : ' is-pick'}" data-fgroup="${group.id}" aria-labelledby="lm-fg-${group.id}"><h4 class="lm-fname" id="lm-fg-${group.id}">${esc(group.name)}</h4>`;
      if (group.range) return head + rangeHTML(group) + '</section>';
      return head + (group.rows.length ? `<div class="lm-fopts" role="group" aria-labelledby="lm-fg-${group.id}">${group.rows.join('')}</div>` : '') + pick + '</section>';
    };
    /* 展开的下拉框：挂在浮层里、按钮下方（placeFilters 定位），先列有作品的值，0 部的淡色排在后面，值多时顶上有搜索 */
    const popHTML = group => {
      const term = (finds[group.id] || '').trim().toLocaleLowerCase(), all = [...group.live, ...group.pickOptions.filter(item => !group.live.includes(item))];
      const matching = term ? all.filter(({ option }) => option.selected || option.name.toLocaleLowerCase().includes(term)) : all;
      const find = all.length > 8 ? `<input class="lm-find" type="search" data-find="${group.id}" value="${esc(finds[group.id] || '')}" placeholder="${esc(w.find(group.name))}" aria-label="${esc(w.find(group.name))}">` : '';
      /* 值多时排两列；底下一行写已选几项，带一个只清这一组的按钮 */
      const chosen = group.pickOptions.filter(({ option }) => option.selected).length, two = all.length > 6;
      const foot = chosen ? `<div class="lm-popfoot"><span>${esc(w.pickCount(chosen))}</span><button type="button" class="lm-popclear" data-pick-clear="${group.picks.join(' ')}">${esc(w.pickClear)}</button></div>` : '';
      return `<div class="lm-pickpop${two ? ' is-two' : ''}" data-pick-for="${group.id}" role="listbox" aria-multiselectable="true" aria-label="${esc(group.name)}">${find}<div class="lm-picklist">${matching.map(({ key, option }) => check(key, option)).join('') || `<p class="lm-none">${esc(w.none)}</p>`}</div>${foot}</div>`;
    };
    const openPick = groups.find(group => group.id === pickOpen);
    if (!openPick) pickOpen = null;
    const active = env.filter.active();
    const foot = naming
      ? `<form class="lm-name-form"><input class="lm-name-input" name="name" required maxlength="60" autocomplete="off" placeholder="${esc(w.dynamicName)}" aria-label="${esc(w.dynamicName)}" value="${esc(w.dynamicDefault)}"><button type="submit" class="mg-btn-primary lm-save">${svg(ICON.spark)}<span>${esc(w.save)}</span></button><button type="button" class="mg-btn" data-name-cancel>${esc(w.cancel)}</button></form>`
      : `<button type="button" class="mg-btn lm-chip-clear" data-chips-clear${active ? '' : ' disabled'}>${esc(w.clear)}</button><button type="button" class="mg-btn lm-save-dynamic" data-save-dynamic${active ? '' : ' disabled'}>${svg(ICON.spark)}<span>${esc(w.saveDynamic)}</span></button>`;
    const lead = group => group.rows.length && !group.range;
    const body = [...groups.filter(lead), ...groups.filter(group => !lead(group))].map(groupHTML).join('');
    const enter = entering ? ' is-entering' : '';
    entering = false;
    return `<div class="lm-filters${enter}" id="lm-filters" role="dialog" aria-label="${esc(text.filter)}"><header class="lm-fhead"><h3>${esc(w.filters)}</h3><span class="lm-total" role="status">${esc(w.match(total))}</span><button type="button" class="lm-icon lm-flat" data-filters-close aria-label="${esc(w.closeFilters)}" title="${esc(w.closeFilters)}">${svg(ICON.close)}</button></header>`
      + `<div class="lm-fbody">${body ? `<div class="lm-fcols">${body}</div>` : `<p class="lm-none">${esc(w.none)}</p>`}</div><footer class="lm-ffoot">${foot}</footer>${openPick ? popHTML(openPick) : ''}</div>`;
  }

  /* 浮层贴在搜索框正下方、左边和搜索框对齐，底边停在状态栏上面；窗口缩放时跟着重新量。 */
  function placeFilters(host) {
    const box = host.querySelector('.lm-filters');
    if (!box) return;
    const frame = host.getBoundingClientRect(), pod = document.querySelector('.main > .field-search')?.getBoundingClientRect();
    const bar = host.querySelector('.lm-statusbar')?.getBoundingClientRect();
    const top = (pod?.height ? pod.bottom : frame.top + 96) - frame.top + 8, left = (pod?.width ? pod.left : frame.left + 12) - frame.left;
    const floor = (bar?.height ? bar.top : frame.bottom) - frame.top - 12;
    box.style.top = top + 'px';
    box.style.left = Math.max(12, Math.min(left, frame.width - box.offsetWidth - 12)) + 'px';
    box.style.maxHeight = Math.max(200, floor - top) + 'px';
    /* 下拉框贴在它的按钮下方 */
    const pop = box.querySelector('.lm-pickpop'), trigger = pop && box.querySelector(`[data-pick-open="${CSS.escape(pop.dataset.pickFor)}"]`);
    if (!pop || !trigger) return;
    const at = trigger.getBoundingClientRect(), own = box.getBoundingClientRect();
    pop.style.width = Math.min(Math.max(at.width, pop.classList.contains('is-two') ? 376 : 200), own.width - 16) + 'px';
    pop.style.left = Math.min(at.left - own.left, own.width - pop.offsetWidth - 8) + 'px';
    /* 先往下开、高度收到状态栏上方为止；下方连 200 都不够、上方更宽时才往上开，也不越过浮层顶边 */
    const roomBelow = (bar?.height ? bar.top : innerHeight) - 8 - at.bottom - 4, roomAbove = at.top - own.top - 8 - 4;
    const below = roomBelow >= Math.min(pop.scrollHeight, 200) || roomBelow >= roomAbove;
    pop.style.maxHeight = Math.min(296, Math.max(120, below ? roomBelow : roomAbove)) + 'px';
    pop.style.top = (below ? at.bottom - own.top + 4 : at.top - own.top - pop.offsetHeight - 4) + 'px';
  }

  function restoreFocus(host, data) {
    const pick = 'libraryHome' in data ? '[data-library-home]' : data.filterFacet ? `[data-filter-facet="${CSS.escape(data.filterFacet)}"][data-filter-key="${CSS.escape(data.filterKey || '')}"]`
      : data.find ? `[data-find="${CSS.escape(data.find)}"]` : data.range ? `[data-range="${CSS.escape(data.range)}"]` : data.rangePreset !== undefined ? `[data-range-preset="${CSS.escape(data.rangePreset)}"]` : data.openGame ? `.lm-list [data-open-game="${CSS.escape(data.openGame)}"]` : data.openBook ? `.lm-list [data-open-book="${CSS.escape(data.openBook)}"]`
      : data.toggleWork ? `[data-toggle-work="${CSS.escape(data.toggleWork)}"]` : data.toggleGroup ? `[data-toggle-group="${CSS.escape(data.toggleGroup)}"]` : data.layout ? `[data-layout="${CSS.escape(data.layout)}"]` : null;
    const node = pick && host.querySelector(pick);
    if (!node) return;
    node.focus({ preventScroll: true });
    if (data.find && node.setSelectionRange) node.setSelectionRange(node.value.length, node.value.length);
  }

  /* 选中一项：右栏有详情组件且它认这一项时原地显示，并记进 ‹ › 历史（env.onSelect）；from 是 'history' 时是 ‹ › 带回来的，不再记 */
  function select(host, item, from = 'user') {
    if (item && !detailProvider?.canShow(item)) return false;
    const same = (item?.type || '') === (current?.type || '') && (item?.id || '') === (current?.id || '') && !item?.reading;
    current = item;
    if (!same && from === 'user') env.onSelect?.(item);
    render(host);
    return true;
  }

  function openGame(host, id) {
    remember();
    if (select(host, { type: 'game', id })) return;
    env.onOpenGame(id);
  }

  function openBook(host, id) {
    remember();
    if (select(host, { type: 'book', id })) return;
    env.onOpenBook?.(id);
  }

  function bind(host, filterItems) {
    controller = new AbortController();
    const signal = controller.signal;
    const rerender = () => { remember(); render(host); };
    /* 年月框：回车、离开输入框（change）和按 Esc 关浮层都走这里，认不出的年月标红、条件不变；和已存的一样时不重画 */
    const applyRange = target => {
      const end = target.dataset.range === 'releasedTo', value = target.value.trim();
      let month = parseMonth(value, end);
      if (value && !month) { target.setAttribute('aria-invalid', 'true'); return; }
      const snap = filterSnapshot(), other = (end ? snap.releasedFrom : snap.releasedTo)[0] || '';
      /* 写反了会对调：只写年份时按对调后的那一端取 1 月或 12 月 */
      if (month && other && (end ? month < other : month > other)) month = parseMonth(value, !end);
      if (month === ((end ? snap.releasedTo : snap.releasedFrom)[0] || '')) { target.value = month; return; }
      setReleaseRange(end ? other : month, end ? month : other); remember(); env.onChange();
    };
    host.addEventListener('click', event => {
      /* 点下拉框以外的地方先收起下拉框，这一下照常生效 */
      if (pickOpen && !event.target.closest('.lm-pickpop, [data-pick-open]')) { pickOpen = null; host.querySelector('.lm-pickpop')?.remove(); host.querySelector('[data-pick-open][aria-expanded="true"]')?.setAttribute('aria-expanded', 'false'); }
      const target = event.target.closest('button');
      if (!target || !host.contains(target)) return;
      const data = target.dataset;
      if (data.drag && (event.ctrlKey || event.metaKey || event.shiftKey)) { event.preventDefault(); pick(host, target, event.shiftKey); return; }
      if (data.drag && picked.size) { picked.clear(); markPicked(host); }
      /* 操作栏的两个菜单也接进 menuAgain：重画后跟着新按钮、按还选着的那些重开；一项都没选了就不再开 */
      if ('pickedAdd' in data) { anchoredMenu('[data-picked-add]', anchor => picked.size ? chooseFolder(host, [...picked], { anchor }) : null, target); return; }
      if ('pickedStatus' in data) { anchoredMenu('[data-picked-status]', anchor => picked.size ? chooseStatus(host, [...picked], { anchor }) : null, target); return; }
      if ('pickedRemove' in data) { removeFromFolder(host, opened.id, [...picked]); return; }
      if ('pickedHide' in data) { hideGames([...picked]); return; }
      if ('pickedClear' in data) { picked.clear(); markPicked(host); return; }
      if (data.continueGame) { env.gameActions?.(data.continueGame)?.start?.run(); return; }
      if (data.openGame) { openGame(host, data.openGame); return; }
      if (data.openBook) { openBook(host, data.openBook); return; }
      if (data.openSeries) { remember(); env.onOpenSeries(data.openSeries); return; }
      if (data.openStack) { openIn(host, { kind: 'stack', id: data.openStack }); return; }
      if (data.openFolder) { openIn(host, opened?.id === data.openFolder ? null : { kind: 'folder', id: data.openFolder }); return; }
      if ('libraryHome' in data) {
        opened = null;
        picked.clear();
        scrolls.main = scrolls.local = 0;
        const search = document.getElementById('game-search');
        if (search?.value) {
          search.value = '';
          search.dispatchEvent(new Event('input', { bubbles: true }));
        }
        select(host, null);
        host.querySelector('[data-library-home]')?.focus({ preventScroll: true });
        return;
      }
      if ('openedClear' in data) { openIn(host, null); return; }
      if (data.folderMenu) { const id = data.folderMenu; anchoredMenu(`[data-folder-menu="${CSS.escape(id)}"]`, anchor => folderMenu(host, anchor, id), target); return; }
      if ('editCancel' in data) { const id = editing?.id; editing = null; render(host); host.querySelector(id ? `[data-folder-menu="${CSS.escape(id)}"]` : '[data-add]')?.focus(); return; }
      if (data.folderDelete) { deleteFolder(host, data.folderDelete); return; }
      if (data.section) { switchSection(host, data.section); return; }
      if (data.readBook) { select(host, { type: 'book', id: data.readBook, reading: true }); return; }
      if (shows.press(target, data)) return;
      if ('sideRecent' in data) {
        prefs.sideRecent = !prefs.sideRecent;
        rerender();
        host.querySelector('[data-side-recent]')?.focus({ preventScroll: true });
        return;
      }
      if ('sideInstalled' in data) {
        prefs.sideInstalled = !prefs.sideInstalled;
        rerender();
        host.querySelector('[data-side-installed]')?.focus({ preventScroll: true });
        return;
      }
      if ('newFolder' in data) { editing = { mode: 'new' }; render(host); host.querySelector('.lm-folder-form input')?.select(); return; }
      if ('sideToggle' in data) { prefs.sideHidden = !prefs.sideHidden; rerender(); host.querySelector('[data-side-toggle]')?.focus(); return; }
      if (data.toggleWork) {
        const key = data.toggleWork, work = target.closest('.lm-work'), open = !work.hasAttribute('data-open'), words = manageWords(env.locale());
        prefs.openWorks = open ? [...prefs.openWorks.filter(one => one !== key), key] : prefs.openWorks.filter(one => one !== key);
        remember();
        work.toggleAttribute('data-open', open);
        work.querySelector('.lm-versions').inert = !open;
        target.setAttribute('aria-expanded', String(open));
        const name = work.querySelector('.lm-work-bar .lm-name')?.textContent || '', count = work.querySelectorAll('.lm-version').length;
        target.setAttribute('aria-label', (open ? words.versionsClose : words.versionsOpen)(name, count));
        return;
      }
      if (data.toggleGroup) {
        const key = data.toggleGroup, closed = prefs.collapsed.includes(key), words = manageWords(env.locale());
        prefs.collapsed = closed ? prefs.collapsed.filter(one => one !== key) : [...prefs.collapsed, key];
        remember();
        const section = target.closest('.lm-group'), list = section.querySelector('.lm-items'), name = target.querySelector('span')?.textContent || key;
        section.toggleAttribute('data-closed', !closed);
        list.hidden = !closed;
        list.inert = !closed;
        target.setAttribute('aria-expanded', String(closed));
        target.setAttribute('aria-label', closed ? words.collapse(name) : words.expand(name));
        markPicked(host);
        return;
      }
      if (data.removeDynamic) { prefs.dynamic = prefs.dynamic.filter(one => one.id !== data.removeDynamic); rerender(); return; }
      if (data.layout) { prefs.layout = data.layout; rerender(); return; }
      if ('add' in data) { anchoredMenu('[data-add]', anchor => addMenu(host, anchor), target); return; }
      if ('downloads' in data) { env.onDownloads(); return; }
      if (data.addKind) { env.onAdd(data.addKind); return; }
      if ('more' in data) { anchoredMenu('.lm-statusbar [data-more]', anchor => moreMenu(anchor), target); return; }
      if (data.shelf) { const shelf = host.querySelector('.lm-shelf-row'); shelf?.scrollBy({ left: Number(data.shelf) * shelf.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
      if ('scopeClear' in data) { prefs.scope = 'all'; rerender(); return; }
      if (data.chipFacet) { removeFilter(data.chipFacet, data.chipKey); remember(); env.onChange(); return; }
      if (data.pickOpen) {
        pickOpen = pickOpen === data.pickOpen ? null : data.pickOpen; render(host);
        (host.querySelector(`.lm-pickpop [data-find]`) || host.querySelector(`[data-pick-open="${CSS.escape(data.pickOpen)}"]`))?.focus();
        return;
      }
      if (data.filterFacet) { toggleFilter(data.filterFacet, data.filterKey); remember(); env.onChange(); return; }
      if (data.rangePreset !== undefined) {
        const [a, b] = data.rangePreset.split('|'), snap = filterSnapshot(), on = (snap.releasedFrom[0] || '') === a && (snap.releasedTo[0] || '') === b;
        setReleaseRange(on ? '' : a, on ? '' : b); remember(); env.onChange(); return;
      }
      if (data.pickClear) {
        const snap = filterSnapshot();
        for (const key of data.pickClear.split(' ')) for (const item of snap[key] || []) removeFilter(key, item);
        remember(); env.onChange();
        host.querySelector('.lm-pickpop [data-find]')?.focus() ?? host.querySelector('.lm-pickpop .lm-check')?.focus();
        return;
      }
      if ('chipsClear' in data) {
        prefs.scope = 'all'; opened = null; pickOpen = null;
        for (const key of Object.keys(finds)) delete finds[key];
        clearFilters(); remember(); env.onChange(); return;
      }
      if ('saveDynamic' in data) { naming = true; render(host); host.querySelector('.lm-ffoot .lm-name-input')?.select(); return; }
      if ('nameCancel' in data) { naming = false; render(host); host.querySelector('[data-save-dynamic]')?.focus(); return; }
      if ('filtersClose' in data) { overlay = false; naming = false; render(host); document.querySelector('.main > .field-search .lf-toggle')?.focus(); }
    }, { signal });
    host.addEventListener('submit', async event => {
      if (!event.target.matches('.lm-name-form')) return;
      event.preventDefault();
      const name = event.target.elements.name.value.trim();
      if (!name) return;
      const words = manageWords(env.locale()), form = event.target.dataset.folderForm;
      if (form) {
        const done = form === 'new' ? env.collectionCall('library_collection_create', { name, items: editing?.items || [] }) : env.collectionCall('library_collection_rename', { id: editing.id, name });
        const items = editing?.items || [];
        done.then(() => { editing = null; if (items.length) { picked.clear(); env.toast?.(words.addedMany(items.length, name)); } render(host); }, () => env.toast?.(words.failed));
        return;
      }
      /* 先记下提交时的条件。导入快照发出以后再写本机，新增项会落在快照外，等迁入完成就消失。 */
      if (savingDynamic) return;
      savingDynamic = true;
      const rules = { filters: sectionFilters(), scope: prefs.scope };
      try {
        await env.collectionsReady?.();
        if (env.collectionCall && env.libraryCollections?.()?.imports?.includes('manage-dynamic')) {
          const result = await env.collectionCall('library_collection_create', { name, rules });
          prefs.collapsed = prefs.collapsed.filter(key => key !== 'col:' + result.id);
        } else {
          const id = 'd' + Date.now().toString(36);
          prefs.dynamic = [...prefs.dynamic, { id, name, ...rules }];
          prefs.collapsed = prefs.collapsed.filter(key => key !== 'dyn:' + id);
        }
        naming = false; overlay = false;
        rerender();
      } catch { env.toast?.(words.failed); } finally { savingDynamic = false; }
    }, { signal });
    host.addEventListener('change', event => {
      const target = event.target;
      if (target.dataset.range) { applyRange(target); return; }
      if (target.dataset.pref) { prefs[target.dataset.pref] = target.value; rerender(); }
    }, { signal });
    host.addEventListener('input', event => {
      const target = event.target;
      if (target.dataset.find) { finds[target.dataset.find] = target.value; render(host); return; }
      if (target.dataset.range) { target.removeAttribute('aria-invalid'); return; }
      if (target.matches('.lm-size input')) {
        prefs.size = clampCoverSize(target.value);
        host.querySelector('.lm-main').style.setProperty('--lm-cover', COVER_SIZES[prefs.size] + 'px');
        remember();
      }
    }, { signal });
    host.addEventListener('keydown', event => {
      const step = event.target.dataset?.section && !event.ctrlKey && !event.altKey && !event.metaKey && stepSection(event.target.dataset.section, event.key);
      if (step) { event.preventDefault(); switchSection(host, step); host.querySelector(`[data-section="${step}"]`)?.focus({ preventScroll: true }); return; }
      if (event.key === 'Escape' && editing) { event.stopPropagation(); editing = null; render(host); return; }
      const typing = event.target.matches?.('input, select, textarea');
      if (event.key === 'Enter' && event.target.dataset?.range) { event.preventDefault(); applyRange(event.target); return; }
      if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && event.target.closest?.('.lm-main') && !host.querySelector('.lm-detail')) {
        event.preventDefault(); host.querySelectorAll('.lm-main [data-drag]').forEach(node => picked.add(node.dataset.drag)); markPicked(host); return;
      }
      if (event.key === 'Escape' && picked.size && !overlay) { event.stopPropagation(); picked.clear(); markPicked(host); return; }
      if (!typing && picked.size && (event.key === 'Delete' || event.key === 'Backspace') && openManual() && event.target.closest?.('.lm-main')) { event.preventDefault(); removeFromFolder(host, opened.id, [...picked]); return; }
      const inFolder = event.target.closest?.('.lm-group[data-droppable] .lm-item');
      if (inFolder && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault();
        const id = inFolder.closest('.lm-group').dataset.folder, name = env.libraryCollections?.()?.collections.find(one => one.id === id)?.name || '';
        env.collectionCall('library_collection_remove', { id, items: [inFolder.dataset.drag] })
          .then(() => { env.toast?.(manageWords(env.locale()).removed(name)); render(host); host.querySelector(`.lm-group[data-folder="${CSS.escape(id)}"] .lm-group-head`)?.focus(); }, () => env.toast?.(manageWords(env.locale()).failed));
        return;
      }
      /* 下拉框里上下左右在选项之间走（两列时上下跨一行），在第一行按上回到搜索框 */
      const inPop = event.target.closest?.('.lm-pickpop');
      if (inPop && ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key) && !(typing && event.key !== 'ArrowDown')) {
        const items = [...inPop.querySelectorAll('.lm-picklist .lm-check')], at = items.indexOf(event.target);
        if (!items.length) return;
        event.preventDefault();
        const step = { ArrowDown: inPop.classList.contains('is-two') ? 2 : 1, ArrowUp: inPop.classList.contains('is-two') ? -2 : -1, ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (at >= 0 && at + step < 0 && event.key === 'ArrowUp') { inPop.querySelector('[data-find]')?.focus(); return; }
        items[at < 0 ? 0 : Math.max(0, Math.min(items.length - 1, at + step))].focus();
        return;
      }
      if (event.key === 'Escape' && overlay) {
        if (event.target.dataset?.find && event.target.value) return;
        /* 年月框里按 Esc 和离开输入框一样：写好的年月生效，再关浮层 */
        if (event.target.dataset?.range) applyRange(event.target);
        if (pickOpen) { event.stopPropagation(); const id = pickOpen; pickOpen = null; render(host); host.querySelector(`[data-pick-open="${CSS.escape(id)}"]`)?.focus(); return; }
        event.stopPropagation();
        toggleFilters(host, false);
        document.querySelector('.main > .field-search .lf-toggle')?.focus();
        return;
      }
      if (event.key === 'Escape' && !typing && isDetail()) { event.stopPropagation(); opened = null; select(host, null); return; }
      /* 左栏：上下键在看得见的条目之间走，Home / End 到头尾；有右栏详情时走到哪显示哪 */
      const at = event.target.closest?.('.lm-item');
      if (at && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const items = [...host.querySelectorAll('.lm-items:not([hidden]) .lm-item')].filter(node => !node.closest('[inert]')), index = items.indexOf(at);
        const next = event.key === 'Home' ? items[0] : event.key === 'End' ? items.at(-1) : items[Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))];
        if (!next || next === at) return;
        next.focus();
        next.scrollIntoView({ block: 'nearest' });
        const item = next.dataset.openBook ? { type: 'book', id: next.dataset.openBook } : { type: 'game', id: next.dataset.openGame };
        if (select(host, item)) host.querySelector(item.type === 'book' ? `.lm-list [data-open-book="${CSS.escape(item.id)}"]` : `.lm-list ${next.classList.contains('lm-version') ? '.lm-version' : '.lm-item:not(.lm-version)'}[data-open-game="${CSS.escape(item.id)}"]`)?.focus();
        return;
      }
    }, { signal });
    /* 拖游戏或书（左栏条目、主区卡片）到左栏的手动收藏夹上：加进去 */
    const DRAG = 'application/x-megulit-item';
    const dropTarget = event => event.target.closest?.('.lm-group[data-droppable]');
    const clearDrop = () => host.querySelectorAll('.lm-group.is-drop').forEach(node => node.classList.remove('is-drop'));
    host.addEventListener('dragstart', event => {
      const from = event.target.closest?.('[data-drag]');
      if (!from || !env.collectionCall) return;
      const keys = picked.has(from.dataset.drag) && picked.size > 1 ? [...picked] : [from.dataset.drag];
      event.dataTransfer.setData(DRAG, keys.join('\n')); event.dataTransfer.effectAllowed = 'copy';
      host.classList.add('lm-dragging');
    }, { signal });
    host.addEventListener('dragend', () => { host.classList.remove('lm-dragging'); clearDrop(); }, { signal });
    host.addEventListener('dragover', event => {
      const to = dropTarget(event);
      if (!to || ![...event.dataTransfer.types].includes(DRAG)) return;
      event.preventDefault(); event.dataTransfer.dropEffect = 'copy';
      if (!to.classList.contains('is-drop')) { clearDrop(); to.classList.add('is-drop'); }
    }, { signal });
    host.addEventListener('dragleave', event => { const to = dropTarget(event); if (to && !to.contains(event.relatedTarget)) to.classList.remove('is-drop'); }, { signal });
    host.addEventListener('drop', event => {
      const to = dropTarget(event), key = event.dataTransfer.getData(DRAG);
      if (!to || !key) return;
      event.preventDefault(); clearDrop(); host.classList.remove('lm-dragging');
      addToFolder(host, to.dataset.folder, key.split('\n'));
    }, { signal });
    host.addEventListener('contextmenu', event => {
      const from = event.target.closest?.('[data-drag]');
      if (!from || !host.contains(from)) return;
      event.preventDefault();
      const key = from.dataset.drag, at = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : null;
      if (!picked.has(key) && picked.size) { picked.clear(); markPicked(host); }
      /* 和左栏按钮菜单一样接进 menuAgain：后台数据回来重画时，在原处（右键坐标或新的同一张卡）按新数据重开；这部作品不在了就不再开 */
      const where = ['.lm-main', '.lm-list', '.lm-shelf-row'].find(part => from.closest(part)) || '';
      anchoredMenu(`${where} [data-drag="${CSS.escape(key)}"]`.trim(), anchor => itemMenu(host, picked.size > 1 ? [...picked] : [key], at ? { at, returnTo: anchor } : { anchor }), from);
    }, { signal });
    /* 拖左栏右边：像 Steam 一样跟手、不吸附（240–640px），方向键一次 8px（Shift 32px）；拖动逻辑和详情页分支图共用 pane-resize.js */
    bindPaneResize(host.querySelector('.lm-resize'), { signal, step: SIDE_WIDTH.step, bigStep: SIDE_WIDTH.bigStep,
      width: () => sideWidth() || sideWidthNow(host), clamp: clampSideWidth, show: px => { liveSideWidth = px; showSideWidth(host, px); }, save: px => saveSideWidth(host, px),
      start: () => resizing(host, true), end: () => { liveSideWidth = null; resizing(host, false); } });
    /* 保留按下处的按钮，让用户一次点击即可从筛选切到搜索或类型菜单。 */
    if (overlay) addEventListener('resize', () => placeFilters(host), { signal });
    if (overlay) document.addEventListener('pointerdown', event => {
      const box = host.querySelector('.lm-filters');
      if (!box || box.contains(event.target) || event.target.closest?.('.lf-toggle, .select-popup')) return;
      overlay = false; naming = false; box.remove();
      document.querySelector('.field-search .lf-toggle')?.setAttribute('aria-expanded', 'false');
    }, { signal, capture: true });
  }

  /* 主区只看一个收藏夹或一摞书；null 回到全部 */
  function openIn(host, next) {
    opened = next; current = null; scrolls.main = 0;
    if (unmountDetail) { try { unmountDetail(); } catch {} unmountDetail = null; }
    render(host);
  }
  const folderName = id => env.libraryCollections?.()?.collections.find(one => one.id === id)?.name || '';
  function addToFolder(host, id, keys) {
    const words = manageWords(env.locale()), name = folderName(id);
    return env.collectionCall('library_collection_add', { id, items: keys })
      .then(result => { env.toast?.(!result?.added ? words.already(name) : keys.length > 1 ? words.addedMany(result.added, name) : words.added(name)); picked.clear(); render(host); }, () => env.toast?.(words.failed));
  }
  /* 同一部作品可能既在主区又在多个收藏夹里，连选按点到的那一行算，跳过折叠组和收起的版本抽屉。 */
  const selectable = area => [...area.querySelectorAll('.lm-items:not([hidden]) [data-drag], .lm-main [data-drag]')].filter(node => !node.closest('[inert]'));
  function pick(host, target, range) {
    const key = target.dataset.drag, area = target.closest('.lm-main, .lm-list');
    const nodes = area ? selectable(area) : [target];
    const from = range && pickFrom ? nodes.indexOf(pickFrom) : -1, to = nodes.indexOf(target);
    if (to < 0) return;
    if (from >= 0) nodes.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(node => picked.add(node.dataset.drag));
    else if (picked.has(key)) picked.delete(key);
    else picked.add(key);
    if (from < 0) pickFrom = target;
    markPicked(host);
  }
  /* 选中的作品标出来，主区底下浮一条操作栏（加入收藏夹 / 移出 / 隐藏 / 取消）；看不见的不再算选中 */
  function markPicked(host) {
    const nodes = selectable(host), shown = new Set(nodes.map(node => node.dataset.drag));
    for (const key of picked) if (!shown.has(key)) picked.delete(key);
    if (!picked.size || !nodes.includes(pickFrom)) pickFrom = null;
    host.querySelectorAll('.lm-items[hidden] .is-picked').forEach(node => node.classList.remove('is-picked'));
    nodes.forEach(node => node.classList.toggle('is-picked', picked.has(node.dataset.drag)));
    const main = host.querySelector('.lm-main');
    let bar = host.querySelector('.lm-picked-bar');
    if (!picked.size || !main || host.querySelector('.lm-detail')) { bar?.remove(); return; }
    const w = manageWords(env.locale()), esc = env.esc, folder = openManual();
    if (!bar) { bar = document.createElement('div'); bar.className = 'lm-picked-bar'; bar.setAttribute('role', 'toolbar'); bar.innerHTML = '<span class="lm-picked-count" role="status"></span><span class="lm-picked-tools"></span>'; main.append(bar); }
    bar.setAttribute('aria-label', w.selection);
    bar.querySelector('.lm-picked-count').textContent = w.picked(picked.size);
    const games = [...picked].every(key => key.startsWith('game:'));
    bar.querySelector('.lm-picked-tools').innerHTML = (env.collectionCall ? `<button type="button" class="mg-btn lm-picked-btn" data-picked-add aria-haspopup="menu">${svg(ICON.folder, 16)}<span>${esc(w.addToFolder)}</span></button>` : '')
      + (env.setStatus ? `<button type="button" class="mg-btn lm-picked-btn" data-picked-status aria-haspopup="menu">${svg(ICON.check, 16)}<span>${esc(w.markStatus)}</span></button>` : '')
      + (folder ? `<button type="button" class="mg-btn lm-picked-btn" data-picked-remove>${esc(w.removeFrom(folder.name))}</button>` : '')
      + (games && env.hideGames ? `<button type="button" class="mg-btn lm-picked-btn" data-picked-hide>${esc(w.hide)}</button>` : '')
      + `<button type="button" class="lm-icon mg-btn-icon" data-picked-clear aria-label="${esc(w.clearPicked)}" title="${esc(w.clearPicked)}">${svg(ICON.close)}</button>`;
  }
  /* 右边打开的是手动收藏夹时返回它（能移出） */
  function openManual() {
    if (opened?.kind !== 'folder') return null;
    const folder = env.libraryCollections?.()?.collections.find(one => one.id === opened.id);
    return folder && !folder.dynamic ? folder : null;
  }
  function removeFromFolder(host, id, keys) {
    const words = manageWords(env.locale()), name = folderName(id);
    env.collectionCall('library_collection_remove', { id, items: keys })
      .then(() => { env.toast?.(keys.length > 1 ? words.removedMany(keys.length, name) : words.removed(name)); picked.clear(); render(host); }, () => env.toast?.(words.failed));
  }
  function hideGames(keys) {
    picked.clear();
    env.hideGames(keys.filter(key => key.startsWith('game:')).map(key => key.slice(5)));
  }
  /* 加入哪个收藏夹：列出手动收藏夹，最后是「新建收藏夹放进去」 */
  function chooseFolder(host, keys, place) {
    const words = manageWords(env.locale()), table = env.libraryCollections?.()?.collections || [];
    const manual = table.filter(one => !one.dynamic);
    return openLibraryMenu({ ...place, drop: !!place.anchor, label: words.pickFolder, esc: env.esc, icon: key => key ? svg(ICON[key]) : '',
      items: [...manual.map(one => ({ id: one.id, label: one.name, icon: 'folder' })), ...(manual.length ? ['sep'] : []), { id: '', label: words.newFolderWith, icon: 'plus' }],
      onPick: id => {
        if (id) { addToFolder(host, id, keys); return; }
        editing = { mode: 'new', items: keys }; render(host); host.querySelector('.lm-folder-form input')?.select();
      } });
  }
  function chooseStatus(host, keys, place) {
    const locale = env.locale(), words = manageWords(locale);
    const type = statusTypeOf(keys.map(key => ({ isBook: key.startsWith('book:'), isVideo: key.startsWith('book:video:') })));
    const name = status => libraryStatusName(status, locale, type);
    const common = new Set(keys.map(key => itemsByKey.get(key)?.libraryStatus));
    return openLibraryMenu({ ...place, label: words.markStatus, esc: env.esc, icon: key => svg(ICON[key] || ''),
      items: STATUS_KEYS.map(id => {
        const checked = common.size === 1 && common.has(id);
        return { id, label: name(id), checked, icon: checked ? 'check' : '' };
      }),
      onPick: async status => {
        if (savingStatus) return;
        savingStatus = true;
        try {
          await env.setStatus(keys, status);
          for (const key of keys) {
            const item = itemsByKey.get(key);
            if (item) item.libraryStatus = status;
            picked.delete(key);
          }
          if (host.isConnected) env.onChange();
          env.toast?.(words.marked(keys.length, name(status)));
        } catch { env.toast?.(words.failed); } finally { savingStatus = false; }
      } });
  }
  /* 右键菜单：一项时是这部作品能做的事，多项时是整批能做的事 */
  function itemMenu(host, keys, place) {
    const words = manageWords(env.locale()), one = keys.length === 1 ? keys[0] : null;
    const id = one?.replace(/^(game|book):/, ''), book = one?.startsWith('book:'), game = one?.startsWith('game:');
    const actions = game ? env.gameActions?.(id) || {} : {}, folder = openManual(), item = itemsByKey.get(one);
    const runs = new Map(), entry = (key, label, icon, run, danger = false) => { runs.set(key, run); return { id: key, label, icon, danger }; };
    const head = one ? [
      ...(actions.start ? [entry('start', actions.start.label, 'play', actions.start.run)] : []),
      entry('open', book ? words.open : words.details, book ? 'learning' : 'game', () => book ? openBook(host, id) : openGame(host, id)),
      ...(actions.edit ? [entry('edit', actions.edit.label, 'edit', actions.edit.run)] : []),
      ...(env.openDirectory && item?.canOpenDirectory
        ? [entry('directory', words.openDirectory, 'folder', () => env.openDirectory(item.directoryKey || one).catch(() => env.toast?.(words.directoryFailed)))] : [])
    ] : [];
    const games = keys.every(key => key.startsWith('game:'));
    const sort = [
      ...(env.setStatus ? [entry('status', words.markStatus, 'check', () => down(menu, 'status', () => chooseStatus(host, keys, place)))] : []),
      ...(env.collectionCall ? [entry('folder', words.addToFolder, 'folder', () => down(menu, 'folder', () => chooseFolder(host, keys, place)))] : []),
      ...(games && env.addToSeries ? [entry('series', env.seriesLabel(), 'layers', () => env.addToSeries(keys.map(key => key.slice(5))))] : []),
      ...(folder ? [entry('remove', words.removeFrom(folder.name), 'close', () => removeFromFolder(host, folder.id, keys))] : [])
    ];
    const tail = [
      ...(games && env.hideGames ? [entry('hide', words.hide, 'eyeOff', () => hideGames(keys))] : []),
      ...(actions.remove ? [entry('delete', actions.remove.label, 'trash', actions.remove.run, true)] : []),
      ...(one ? [] : [entry('clear', words.clearPicked, 'close', () => { picked.clear(); markPicked(host); })])
    ];
    const items = [head, sort, tail].filter(list => list.length).flatMap((list, index) => index ? ['sep', ...list] : list);
    const menu = openLibraryMenu({ ...place, label: one ? '' : words.picked(keys.length), esc: env.esc, icon: key => ICON[key] ? svg(ICON[key]) : key ? env.icon(key) : '', items, onPick: key => runs.get(key)?.() });
    return menu;
  }
  function deleteFolder(host, id) {
    const words = manageWords(env.locale()), name = folderName(id);
    env.collectionCall('library_collection_delete', { id }).then(() => {
      editing = null; if (opened?.id === id) opened = null;
      env.toast?.(words.deleted(name)); render(host); host.querySelector('[data-add]')?.focus();
    }, () => env.toast?.(words.failed));
  }
  /* 添加：游戏、导入书、去来源找书（后两个是书架页面的导入和发现）；收藏夹表取到时多一项新建收藏夹 */
  function addMenu(host, anchor) {
    const words = manageWords(env.locale()), folders = !!(env.collectionCall && env.libraryCollections?.()), remote = document.querySelector('.main > .field-search #remote-storage');
    return openLibraryMenu({ anchor, returnTo: anchor, label: words.add, esc: env.esc, icon: name => name === 'remote' ? remote?.querySelector('svg')?.outerHTML || '' : name ? svg(ICON[name]) : '',
      onPick: kind => { if (kind === 'remote') { remote?.click(); return; } if (kind !== 'folder') { env.onAdd(kind); return; } editing = { mode: 'new' }; render(host); host.querySelector('.lm-folder-form input')?.select(); },
      items: [{ id: 'game', label: words.addGame, icon: 'plus' }, { id: 'book', label: words.addBook, icon: 'down' }, { id: 'find', label: words.findBook, icon: 'search' }, { id: 'videoFile', label: words.addVideoFile, icon: 'play' }, { id: 'videoLink', label: words.addVideoLink, icon: 'spark' }, ...(remote ? [{ id: 'remote', label: remote.getAttribute('aria-label') || remote.title, icon: 'remote' }] : []), ...(folders ? ['sep', { id: 'folder', label: words.newFolder, icon: 'folder' }] : [])] });
  }
  function folderMenu(host, anchor, id) {
    const words = manageWords(env.locale()), name = folderName(id);
    return openLibraryMenu({ anchor, returnTo: anchor, drop: true, label: words.folderMenu(name), esc: env.esc, icon: key => key ? svg(ICON[key]) : '',
      items: [{ id: 'open', label: words.openFolder(name), icon: 'grid' }, { id: 'rename', label: words.rename }, 'sep', { id: 'delete', label: words.deleteFolder, danger: true }],
      onPick: pick => {
        if (pick === 'open') { openIn(host, { kind: 'folder', id }); return; }
        editing = { mode: pick, id }; render(host);
        (pick === 'rename' ? host.querySelector('.lm-folder-form input') : host.querySelector('[data-folder-delete]'))?.focus();
        if (pick === 'rename') host.querySelector('.lm-folder-form input')?.select();
      } });
  }

  /* 状态栏的「更多」：胶囊搬进左栏以后，胶囊里除了搜索和筛选的按钮（刷新、游戏库设置、切换新旧版库、统计、传火碑、卡面墙、多选）都在这里，点的还是原来那颗按钮，行为只有一处 */
  const TUCKED = ['#refresh-library', '#library-settings', '#library-edition', '#adaptation-overview', '#torch-entry', '.card-wall-entry', '#select-games'];
  function moreMenu(anchor) {
    const pod = document.querySelector('.main > .field-search'), words = manageWords(env.locale());
    const buttons = TUCKED.map(pick => pod?.querySelector(pick)).filter(Boolean);
    return openLibraryMenu({ anchor, label: words.more, esc: env.esc, icon: index => buttons[index]?.querySelector('svg')?.outerHTML || '',
      items: buttons.map((button, index) => ({ id: String(index), label: button.getAttribute('aria-label') || button.title, icon: index })),
      onPick: id => buttons[Number(id)]?.click() });
  }

  /* 胶囊里的筛选按钮：在管理视图里开关多栏浮层 */
  function toggleFilters(host, open = !overlay) {
    overlay = open; naming = false; entering = open; pickOpen = null;
    render(host);
    if (overlay) host.querySelector('[data-filters-close]')?.focus({ preventScroll: true });
    return overlay;
  }

  /* preset：从旧入口（作品页、书的详情）跳进来时，先定好选中项，下一次 render 就显示它（还没有详情组件时不生效） */
  return { render, restorePreferences, dispose: cleanup, toggleFilters, isFiltersOpen: () => overlay, select: (host, item, from) => select(host, item, from), current: () => current,
    preset: item => { lastSearch = env.search().trim(); current = item && detailProvider?.canShow(item) ? item : null; return !!current; },
    /* 旧「书架」入口同时选中小说与漫画，影视的旧入口到影视分区。 */
    setScope,
    /* 阶段 1 存在本机的动态收藏夹，app.js 拿去一次搬进收藏夹表（services/library-collections.cjs 的 library_collection_import）；本机这份不删 */
    localDynamic: () => prefs.dynamic.map(one => ({ name: one.name, rules: { filters: one.filters, scope: one.scope || 'all' } })) };
}
