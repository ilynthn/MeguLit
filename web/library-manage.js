// SPDX-License-Identifier: GPL-3.0-or-later
/* 游戏库「管理」视图（默认视图，统一库的骨架）：左栏列表 + 右栏（首页概览 / 选中条目的详情）。
   2026-12-14 (owner: 我们现在的这个gal管理界面实在是太丑了 根本不好用 我觉得是时候默认用steam的形式来管理游戏了 /
   一定要好好设计 全面参考steam但是不要全抄 steam的筛选和展示功能做的确实是非常好): 取它「左栏列表 + 右栏货架和网格 + 多栏筛选浮层 +
   动态合集」的管理结构，外观仍是 MeguLit 的暗色毛玻璃、金红点缀、圆角胶囊。
   网格：12 栏、栏间距 24、外边距 32、基本单位 4px；左栏占 2–5 栏（拖动只能落在栏线上，默认 3），右栏占其余；封面网格左右边落在栏线上。
   搜索沿用顶部的搜索胶囊（#game-search，冻结设计；「一个框搜所有」也改在它上面），胶囊里的筛选按钮在这个视图里打开下面的多栏浮层。
   筛选条件的解释在 library-filters.js（唯一归属），这里只排版；分组、排序、合并、栏线吸附在 library-manage-model.js。
   右栏详情：由共享详情组件渲染（书架 / 详情会话），这里只给宿主容器，接口见 registerLibraryDetail；还没有注册时点条目照旧打开作品页。 */
import { LIBRARY_EDITION_KEY, SCOPES, SORTS, GROUPINGS, COVER_SIZES, clampCoverSize, groupByPlay, groupByKind, playGroupName, gridEntries, groupEntries, scopePasses, snapSpan, SIDE_SPANS } from './library-manage-model.js';
import { appliedFilters, removeFilter, clearFilters, toggleFilter, libraryFilterOptions, filterSnapshot, passesFilters, filterMessages } from './library-filters.js';
import { embedStatus } from './embed-status.js';
import { plainCover } from './novel-shelf.js';
import { BOOK_PREFIX, KINDS, itemKey, STATUS_KEYS, libraryStatusName } from './library-items.js';
import { openLibraryMenu, closeLibraryMenu } from './library-menu.js';
import { projectLibraryEntries } from './library-entry-groups.js';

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
    editions: { new: '新版作品库', old: '旧版游戏库' },
    showOptions: count => `显示全部 ${count} 项`,
    markStatus: '标记状态…', marked: (count, status) => `已将 ${count} 项标记为「${status}」`,
    openDirectory: '打开所在目录', directoryFailed: '无法打开所在目录，请检查文件是否还在原处',
    viewTitle: '视图', viewSetting: '游戏库样式', viewHelp: '新版作品库：游戏和书在一起，左边列表、右边封面。旧版游戏库：原来的多轨道、无限墙和简单网格，之前选的显示方式还在。两边的设置各自保留，随时可以换回来',
    home: '首页', scopes: { all: '全部', games: '游戏', books: '书', installed: '已安装', verified: '内嵌已验证', playing: '最近在玩', collections: '在合集里' },
    groups: { recent: '最近', never: '还没开始', year: year => `${year} 年`, loose: '没有归入合集', noEngine: '引擎未知', all: '' },
    sorts: { name: '名称', recent: '最近游玩', time: '阅读时长', added: '最近添加', year: '发行年份', chars: '已读字数', words: '生词数' },
    groupings: { none: '不分组', play: '按最近游玩', kind: '按类型', engine: '按引擎', series: '按合集' },
    sortBy: '排序', groupBy: '分组', layout: '展示方式', grid: '网格', rows: '列表', size: '封面大小',
    shelf: '最近在读', shelfPrev: '往前', shelfNext: '往后', all: '全部', results: '搜索结果', clear: '清空条件',
    add: '添加', addGame: '添加游戏', addBook: '导入书', findBook: '找书', downloads: '下载', collapse: name => `收起「${name}」`, expand: name => `展开「${name}」`,
    hideSide: '收起左栏', showSide: '展开左栏', resize: '拖动调整左栏宽度（按栏对齐）',
    read: '阅读', chars: '已读字数', words: '生词', last: '上次打开', adapt: '状态', title: '名称', author: '作者',
    series: count => `系列 · ${count} 部作品`, versions: count => `同一作品 · ${count} 个版本`, missing: '未安装', empty: '没有符合条件的作品', progress: percent => `读到 ${percent}%`, unopened: '还没打开',
    filters: '筛选', match: count => `${count} 部符合`, saveDynamic: '存为动态收藏夹', dynamicName: '收藏夹名称', save: '保存', cancel: '取消',
    dynamicDefault: '我的筛选', removeDynamic: name => `删除动态收藏夹「${name}」`, dynamic: '动态收藏夹',
    volumes: count => `${count} 卷`, newFolder: '新建收藏夹', folderName: '收藏夹名称', folderDefault: '新收藏夹', openFolder: name => `在右边看「${name}」`, folderMenu: name => `「${name}」的操作`,
    rename: '重命名', deleteFolder: '删除收藏夹', deleteAsk: name => `删除「${name}」？里面的游戏和书不会删`, dropHint: '把游戏或书拖到这里',
    added: name => `已加入「${name}」`, already: name => `已经在「${name}」里了`, removed: name => `已移出「${name}」`, deleted: name => `已删除收藏夹「${name}」`, failed: '没能保存，再试一次', picked: count => `已选 ${count} 项`, selection: '选中的作品', addToFolder: '加入收藏夹…', removeFrom: name => `从「${name}」移出`, hide: '隐藏', clearPicked: '取消选择', pickFolder: '加入哪个收藏夹', newFolderWith: '新建收藏夹放进去', details: '查看详情', open: '打开', addedMany: (count, name) => `已把 ${count} 项加入「${name}」`, removedMany: (count, name) => `已把 ${count} 项移出「${name}」`, find: name => `输入${name}…`, none: '没有可选的',
    groupNames: { kind: '分类', play: '游玩状态', time: '阅读时长', installed: '安装', source: '来源', adapt: 'MeguLit 支持', chinese: '语言与汉化', length: '作品长度', year: '年代', tags: '类型与题材', brand: '品牌 / 社团', engine: '引擎' }
  },
  en: {
    editions: { new: 'New library', old: 'Classic library' },
    showOptions: count => `Show all ${count} options`,
    markStatus: 'Set status…', marked: (count, status) => `Marked ${count === 1 ? '1 item' : count + ' items'} as “${status}”`,
    openDirectory: 'Open containing folder', directoryFailed: 'Could not open the folder. Check that the file is still there',
    viewTitle: 'View', viewSetting: 'Library style', viewHelp: 'New library: games and books together, a list on the left and covers on the right. Classic library: the tracks, infinite wall and grid you had before, with the layout you picked. Each keeps its own settings, so you can switch back any time',
    home: 'Home', scopes: { all: 'Everything', games: 'Games', books: 'Books', installed: 'Installed', verified: 'In-game verified', playing: 'Playing lately', collections: 'In a collection' },
    groups: { recent: 'Recent', never: 'Not started yet', year: year => String(year), loose: 'Not in a collection', noEngine: 'Engine unknown', all: '' },
    sorts: { name: 'Name', recent: 'Last played', time: 'Reading time', added: 'Recently added', year: 'Release year', chars: 'Characters read', words: 'Words learned' },
    groupings: { none: 'No groups', play: 'By last played', kind: 'By type', engine: 'By engine', series: 'By collection' },
    sortBy: 'Sort', groupBy: 'Group', layout: 'Layout', grid: 'Grid', rows: 'List', size: 'Cover size',
    shelf: 'Reading lately', shelfPrev: 'Back', shelfNext: 'Forward', all: 'Everything', results: 'Search results', clear: 'Clear filters',
    add: 'Add', addGame: 'Add a game', addBook: 'Import books', findBook: 'Find books', downloads: 'Downloads', collapse: name => `Collapse ${name}`, expand: name => `Expand ${name}`,
    hideSide: 'Hide the list', showSide: 'Show the list', resize: 'Drag to resize the list (snaps to columns)',
    read: 'Reading', chars: 'Characters', words: 'Words', last: 'Last opened', adapt: 'Status', title: 'Name', author: 'Author',
    series: count => `Series · ${count} works`, versions: count => `One work · ${count} versions`, missing: 'Not installed', empty: 'Nothing matches', progress: percent => `${percent}% read`, unopened: 'Not opened yet',
    filters: 'Filters', match: count => count === 1 ? '1 item matches' : `${count} items match`, saveDynamic: 'Save as smart folder', dynamicName: 'Folder name', save: 'Save', cancel: 'Cancel',
    dynamicDefault: 'My filter', removeDynamic: name => `Delete smart folder ${name}`, dynamic: 'Smart folder',
    volumes: count => count === 1 ? '1 volume' : `${count} volumes`, newFolder: 'New folder', folderName: 'Folder name', folderDefault: 'New folder', openFolder: name => `Show ${name}`, folderMenu: name => `Options for ${name}`,
    rename: 'Rename', deleteFolder: 'Delete folder', deleteAsk: name => `Delete ${name}? The games and books in it stay in your library`, dropHint: 'Drag games or books here',
    added: name => `Added to ${name}`, already: name => `Already in ${name}`, removed: name => `Removed from ${name}`, deleted: name => `Deleted the folder ${name}`, failed: 'Could not save. Try again', picked: count => `${count} selected`, selection: 'Selected items', addToFolder: 'Add to folder…', removeFrom: name => `Remove from ${name}`, hide: 'Hide', clearPicked: 'Clear selection', pickFolder: 'Add to which folder', newFolderWith: 'New folder with these', details: 'Details', open: 'Open', addedMany: (count, name) => `Added ${count} items to ${name}`, removedMany: (count, name) => `Removed ${count} items from ${name}`, find: name => `Type a ${name.toLowerCase()}…`, none: 'Nothing to pick',
    groupNames: { kind: 'Type', play: 'Play state', time: 'Reading time', installed: 'Installed', source: 'Source', adapt: 'MeguLit support', chinese: 'Language', length: 'Length', year: 'Release', tags: 'Genres and themes', brand: 'Brand', engine: 'Engine' }
  },
  ja: {
    editions: { new: '新しいライブラリ', old: '従来のライブラリ' },
    showOptions: count => `全 ${count} 件を表示`,
    markStatus: 'ステータスを変更…', marked: (count, status) => `${count} 件を「${status}」に変更しました`,
    openDirectory: '保存先のフォルダーを開く', directoryFailed: 'フォルダーを開けません。ファイルの保存先を確認してください',
    viewTitle: '表示', viewSetting: 'ライブラリの種類', viewHelp: '新しいライブラリ：ゲームと本をまとめて、左にリスト、右に表紙。従来のライブラリ：これまでのマルチトラック・無限ウォール・一覧で、選んでいた表示もそのまま。どちらの設定も残るので、いつでも戻せます',
    home: 'ホーム', scopes: { all: 'すべて', games: 'ゲーム', books: '本', installed: 'インストール済み', verified: 'ゲーム内表示 検証済み', playing: '最近プレイ中', collections: 'コレクション内' },
    groups: { recent: '最近', never: 'まだ始めていない', year: year => `${year} 年`, loose: 'コレクション外', noEngine: 'エンジン不明', all: '' },
    sorts: { name: '名前', recent: '最後にプレイ', time: '読書時間', added: '追加が新しい順', year: '発売年', chars: '読んだ文字数', words: '単語数' },
    groupings: { none: 'グループなし', play: '最後にプレイ', kind: '種類別', engine: 'エンジン別', series: 'コレクション別' },
    sortBy: '並べ替え', groupBy: 'グループ', layout: '表示', grid: 'グリッド', rows: 'リスト', size: '表紙サイズ',
    shelf: '最近読んだ作品', shelfPrev: '前へ', shelfNext: '次へ', all: 'すべて', results: '検索結果', clear: '条件を解除',
    add: '追加', addGame: 'ゲームを追加', addBook: '本を取り込む', findBook: '本を探す', downloads: 'ダウンロード', collapse: name => `「${name}」を閉じる`, expand: name => `「${name}」を開く`,
    hideSide: 'リストを隠す', showSide: 'リストを表示', resize: 'ドラッグでリストの幅を変更（列に揃います）',
    read: '読書', chars: '文字数', words: '単語', last: '前回開いた日', adapt: '状態', title: '名前', author: '著者',
    series: count => `シリーズ · ${count} 作品`, versions: count => `同じ作品 · ${count} バージョン`, missing: '未インストール', empty: '条件に合う作品はありません', progress: percent => `${percent}% 読了`, unopened: 'まだ開いていません',
    filters: '絞り込み', match: count => `${count} 作品が該当`, saveDynamic: 'スマートフォルダとして保存', dynamicName: 'フォルダ名', save: '保存', cancel: 'キャンセル',
    dynamicDefault: 'マイフィルター', removeDynamic: name => `スマートフォルダ「${name}」を削除`, dynamic: 'スマートフォルダ',
    volumes: count => `${count} 巻`, newFolder: '新しいフォルダ', folderName: 'フォルダ名', folderDefault: '新しいフォルダ', openFolder: name => `「${name}」を右に表示`, folderMenu: name => `「${name}」の操作`,
    rename: '名前を変更', deleteFolder: 'フォルダを削除', deleteAsk: name => `「${name}」を削除しますか？中のゲームや本は消えません`, dropHint: 'ゲームや本をここにドラッグ',
    added: name => `「${name}」に追加しました`, already: name => `もう「${name}」に入っています`, removed: name => `「${name}」から外しました`, deleted: name => `フォルダ「${name}」を削除しました`, failed: '保存できませんでした。もう一度お試しください', picked: count => `${count} 件を選択中`, selection: '選択した作品', addToFolder: 'フォルダに追加…', removeFrom: name => `「${name}」から外す`, hide: '非表示', clearPicked: '選択を解除', pickFolder: 'どのフォルダに追加しますか', newFolderWith: '新しいフォルダに入れる', details: '詳細を見る', open: '開く', addedMany: (count, name) => `${count} 件を「${name}」に追加しました`, removedMany: (count, name) => `${count} 件を「${name}」から外しました`, find: name => `${name}を入力…`, none: '選べる項目がありません',
    groupNames: { kind: '種類', play: 'プレイ状況', time: '読書時間', installed: 'インストール', source: '入手元', adapt: 'MeguLit 対応', chinese: '言語と中国語版', length: '作品の長さ', year: '年代', tags: 'ジャンルと題材', brand: 'ブランド', engine: 'エンジン' }
  }
};
export const manageWords = locale => W[locale] || W.zh;

/* 复用原来的四栏、勾选项和查找框。按当前作品类型及资料跳过没有取值的维度。 */
const OVERLAY = [
  ['sub', 'libraryStatus', 'play', 'time'],
  ['installed', 'availability', 'source', 'format', 'publication', 'adapt'],
  ['releaseYear', 'language', 'chinese', 'length', 'year'],
  ['tags', 'brand', 'author', 'engine']
].map(column => column.map(id => ({ id, facets: id === 'tags' ? ['genres', 'themes'] : [id],
  input: ['releaseYear', 'tags', 'brand', 'author', 'engine'].includes(id) })));

/* 视图状态：范围、排序、分组、网格/列表、封面大小、收起的分组、左栏宽度和收起、动态合集。存一处，重启后还在（ui-state.json 同步 megulit-* 键）。 */
const STORE = 'megulit-library-manage';
const prefs = { scope: 'all', sort: 'name', grouping: 'none', layout: 'grid', size: 2, collapsed: [], span: 3, sideHidden: false, dynamic: [] };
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
  if (SIDE_SPANS.includes(saved.span)) prefs.span = saved.span;
  prefs.sideHidden = saved.sideHidden === true;
  if (Array.isArray(saved.dynamic)) prefs.dynamic = saved.dynamic.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string' && item.filters && typeof item.filters === 'object').slice(0, 50);
}
const remember = () => { try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch {} };
/* 离开（去作品页）再回来，滚动位置都还在 */
const scrolls = { side: 0, main: 0, shelf: 0 };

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
const svg = (d, size = 16) => `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  chevron: 'M8 10l4 4 4-4', left: 'M14.5 6l-6 6 6 6', right: 'M9.5 6l6 6-6 6', plus: 'M12 5v14M5 12h14', down: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z', rows: 'M4.5 6.5h15M4.5 12h15M4.5 17.5h15', close: 'M7 7l10 10M17 7L7 17',
  home: 'M4 11.5L12 5l8 6.5M6.5 10v9h11v-9', search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l4.5 4.5', side: 'M4.5 5.5h15v13h-15zM9.5 5.5v13', check: 'M6 12.5l4 4 8-9', spark: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z',
  folder: 'M4.5 7.5v10.5h15V9.5h-7.6l-2-2z', eyeOff: 'M4 4l16 16M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7a13 13 0 0 1-2.6 3.6M6.4 6.4A13 13 0 0 0 2.5 12c1 2.5 4.5 7 9.5 7 1.6 0 3.1-.4 4.4-1.1', more: 'M5.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M16.5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0'
};

/* 封面是 data: 地址，不进 HTML：等它滚进视口附近再设 src（懒加载），上百部时首屏只解码看得见的那些。 */
function lazyCovers(root, scroller, coverOf) {
  const load = img => { const src = coverOf(img.dataset.cover); img.removeAttribute('data-cover'); if (src) img.src = src; else img.closest('.lm-thumb,.lm-cover')?.classList.add('lm-blank'); };
  if (typeof IntersectionObserver !== 'function') { root.querySelectorAll('img[data-cover]').forEach(load); return () => {}; }
  const io = new IntersectionObserver(items => { for (const item of items) if (item.isIntersecting) { io.unobserve(item.target); load(item.target); } }, { root: scroller, rootMargin: '480px 0px' });
  root.querySelectorAll('img[data-cover]').forEach(img => io.observe(img));
  return () => io.disconnect();
}

/* env: model, locale, esc, icon, duration, number, relativeTime, search, filter（libraryFilter）, filtered（搜索 + 筛选下的游戏）,
   searched（只按搜索词，筛选浮层的计数用它）, labels, enhance, selected（最近打开的作品 id）, onOpenGame, onOpenSeries, onAdd, onDownloads, onRender（画完，交出在线结果的位置）,
   stacks（书架叠成一摞的书，book-stacks.js）, libraryCollections（收藏夹表的快照，没取到是 null）, collectionCall(action, payload)（改收藏夹，完成后快照已刷新）, toast,
   onChange（条件变了，重画；顺带刷新胶囊上的筛选数字）, noResults */
export function createManageView(env) {
  /* opened：主区只看一个收藏夹或一摞书（{ kind: 'folder' | 'stack', id }）；editing：左栏正在新建 / 改名 / 确认删除的收藏夹 */
  let stop = [], controller = null, current = null, unmountDetail = null, overlay = false, naming = false, opened = null, editing = null, picked = new Set(), pickFrom = null;
  const finds = {};
  const expanded = new Set();
  let savingDynamic = false;
  /* 左栏按钮上开着的菜单（「添加」、收藏夹的 ⋯）：{ selector, open(anchor), menu }。书架、收藏夹表或启动扫描回来时左栏整块重画，
     菜单跟着新按钮重新打开、菜单项按新数据重算，不在用户眼前消失 */
  let menuAgain = null;
  const anchoredMenu = (selector, open, anchor) => { menuAgain = { selector, open, menu: open(anchor) }; };
  let itemsByKey = new Map(), savingStatus = false;
  const cleanup = () => {
    closeLibraryMenu();
    stop.forEach(fn => fn()); stop = []; controller?.abort(); controller = null;
    if (unmountDetail) { try { unmountDetail(); } catch {} unmountDetail = null; }
  };
  const isDetail = () => !!(current && detailProvider?.canShow(current));

  function render(host) {
    const main = host.querySelector('.lm-main'), side = host.querySelector('.lm-list'), shelf = host.querySelector('.lm-shelf-row');
    if (main && !host.querySelector('.lm-detail')) scrolls.main = main.scrollTop;
    if (side) scrolls.side = side.scrollTop;
    if (shelf) scrolls.shelf = shelf.scrollLeft;
    const active = document.activeElement;
    const filterScroll = host.querySelector('.lm-fcols')?.scrollTop || 0;
    const focus = host.contains(active) ? { ...active.dataset } : null;
    /* 书架、收藏夹和启动扫描分别回来时会重画。只复用同一表单的草稿，不把改名带进别的收藏夹。 */
    const drafts = [...host.querySelectorAll('.lm-name-input')].map(input => ({
      input, mode: input.form.dataset.folderForm, id: input.closest('[data-folder]')?.dataset.folder,
      selection: input === active ? [input.selectionStart, input.selectionEnd, input.selectionDirection] : null
    }));
    const again = menuAgain?.menu.isConnected ? menuAgain : null, againItem = again?.menu.contains(active) ? active.dataset.menu : '';
    menuAgain = null;
    cleanup();
    const locale = env.locale(), w = manageWords(locale), esc = env.esc, raw = env.model();
    const { model, canonicalId } = projectLibraryEntries(raw);
    const visible = raw.games.filter(game => !game.hidden && !game.removed);
    const now = Date.now() / 1000;
    const collections = model.collections || { series: [], memberships: [] };
    const collected = new Set((collections.memberships || []).map(m => m.gameId));
    /* 统一库：游戏（model.games）和书（env.books()，library-items.js 的 bookItem）一起排；书的 id 带 book: 前缀 */
    const books = env.books ? env.books() : [];
    const everything = [...model.games, ...books];
    const originals = [...visible, ...books];
    const covers = new Map(originals.map(item => [item.id, item.cover || '']));
    const kindName = key => filterMessages(locale).kind?.[key] || key;
    const scopeName = key => w.scopes[key] || kindName(key);
    const searching = !!env.search().trim(), narrowed = searching || env.filter.active() || prefs.scope !== 'all' || !!opened;
    const inScope = game => scopePasses(game, prefs.scope, collected, now);
    const filtered = env.filtered(model), scoped = filtered.filter(inScope);
    const searched = env.searched(model), searchedIds = new Set(searched.map(game => game.id));
    const selected = canonicalId(current ? (current.type === 'book' ? BOOK_PREFIX + current.id : current.id) : env.selected());
    /* 打开一项：游戏交 data-open-game（游戏 id），书交 data-open-book（书架的书 id，不带前缀） */
    const opener = game => game.isBook ? `data-open-book="${esc(game.bookId)}"` : `data-open-game="${esc(game.id)}"`;
    const picture = game => game.isBook && !game.cover ? plainCover(game, esc, 'lm-spine') : `<img data-cover="${esc(game.id)}" alt="" decoding="async">`;
    const bookState = book => book.opened ? w.progress(Math.round(book.progress * 100)) : w.unopened;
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
    const games = openKeys ? (manualModel ? env.filtered(manualModel) : filtered).filter(one => openKeys.has(itemKey(one))) : scoped;
    const filterItems = () => (manualModel ? env.searched(manualModel) : searched).filter(one => openKeys ? openKeys.has(itemKey(one)) : inScope(one));

    /* ── 左栏：首页、范围、动态合集、按最近游玩分组的紧凑列表、添加和下载。勾选筛选时列表跟着变。 ── */
    const item = game => `<li><button type="button" class="lm-item${canonicalId(game.id) === selected ? ' is-current' : ''}${game.available ? '' : ' is-missing'}" ${opener(game)} draggable="true" data-drag="${esc(itemKey(game))}" title="${esc(game.title)}"${canonicalId(game.id) === selected ? ' aria-current="true"' : ''}><span class="lm-thumb">${picture(game)}</span><span class="lm-name">${esc(game.title)}</span></button></li>`;
    const group = (key, name, list, extra = '', folder = null) => {
      const closed = prefs.collapsed.includes(key);
      const hint = folder && !folder.dynamic && !list.length ? `<li class="lm-drop-hint">${esc(w.dropHint)}</li>` : '';
      return `<section class="lm-group" data-group="${esc(key)}"${folder ? ` data-folder="${esc(folder.id)}"${folder.dynamic ? '' : ' data-droppable'}` : ''}${closed ? ' data-closed' : ''}><div class="lm-group-bar"><button type="button" class="lm-group-head" data-toggle-group="${esc(key)}" aria-expanded="${!closed}" aria-label="${esc(closed ? w.expand(name) : w.collapse(name))}">${svg(ICON.chevron, 14)}<span>${esc(name)}</span><small>${list.length}</small></button>${extra}</div>`
        + `<ul class="lm-items" role="list"${closed ? ' hidden' : ''}>${list.map(item).join('')}${hint}</ul></section>`;
    };
    /* 左栏的收藏夹：每个一组，组头有「在右边看」和「操作」（改名、删除）；手动的能把游戏或书拖进来 */
    const nameForm = (value, mode) => `<form class="lm-name-form lm-folder-form" data-folder-form="${mode}"><input class="lm-name-input" name="name" required maxlength="60" autocomplete="off" placeholder="${esc(w.folderName)}" aria-label="${esc(w.folderName)}" value="${esc(value)}"><button type="submit" class="mg-btn lm-save">${esc(w.save)}</button><button type="button" class="mg-btn" data-edit-cancel>${esc(w.cancel)}</button></form>`;
    const editRow = folder => `<section class="lm-group lm-folder-edit" data-folder="${esc(folder.id)}">${editing.mode === 'delete'
      ? `<div class="lm-confirm" role="group" aria-label="${esc(w.deleteFolder)}"><p>${esc(w.deleteAsk(folder.name))}</p><span><button type="button" class="mg-btn lm-danger" data-folder-delete="${esc(folder.id)}">${esc(w.deleteFolder)}</button><button type="button" class="mg-btn" data-edit-cancel>${esc(w.cancel)}</button></span></div>`
      : nameForm(folder.name, 'rename')}</section>`;
    const folderGroups = (editing?.mode === 'new' ? `<section class="lm-group lm-folder-edit">${nameForm(w.folderDefault, 'new')}</section>` : '') + folders.map(folder => {
      if (editing && editing.id === folder.id) return editRow(folder);
      const list = members.get(folder).filter(one => !searching || searchedIds.has(canonicalId(one.id)));
      const tools = folder.local
        ? `<button type="button" class="lm-group-remove" data-remove-dynamic="${esc(folder.id)}" aria-label="${esc(w.removeDynamic(folder.name))}" title="${esc(w.removeDynamic(folder.name))}">${svg(ICON.close, 12)}</button>`
        : `<button type="button" class="lm-group-tool" data-open-folder="${esc(folder.id)}" aria-label="${esc(w.openFolder(folder.name))}" title="${esc(w.openFolder(folder.name))}"${opened?.id === folder.id ? ' aria-pressed="true"' : ''}>${svg(ICON.grid, 14)}</button><button type="button" class="lm-group-tool" data-folder-menu="${esc(folder.id)}" aria-haspopup="menu" aria-label="${esc(w.folderMenu(folder.name))}" title="${esc(w.folderMenu(folder.name))}">${svg(ICON.more, 14)}</button>`;
      return group((folder.local ? 'dyn:' : 'col:') + folder.id, folder.name, list, tools, folder);
    }).join('');
    const sideGames = scoped.slice();
    /* 主区选了「按类型」时左栏也按类型分（Galgame / 乙女 / 小说 / 漫画），其余时候按最近游玩 */
    const playGroups = (prefs.grouping === 'kind'
      ? groupByKind(sideGames, now, locale).map(entry => group(entry.key, kindName(entry.kind), entry.games))
      : groupByPlay(sideGames, now, locale).map(entry => group(entry.key, playGroupName(entry.key, locale, w.groups), entry.games))).join('');
    const scopeLabels = Object.fromEntries(SCOPES.map(key => [key, scopeName(key)]));
    const options = (list, labels, chosen) => list.map(key => `<option value="${key}"${key === chosen ? ' selected' : ''}>${esc(labels[key])}</option>`).join('');

    /* ── 右栏首页：最近在读货架 + 全部游戏 ── */
    const recent = narrowed ? [] : everything.filter(game => game.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 8);
    const stat = (label, value) => `<span class="lm-stat"><span>${esc(label)}</span><b>${value}</b></span>`;
    const shelfHTML = recent.length ? `<section class="lm-shelf" aria-label="${esc(w.shelf)}"><header class="lm-row-head"><h2>${esc(w.shelf)}</h2><span class="lm-shelf-nav"><button type="button" class="lm-icon mg-btn-icon" data-shelf="-1" aria-label="${esc(w.shelfPrev)}" title="${esc(w.shelfPrev)}">${svg(ICON.left)}</button><button type="button" class="lm-icon mg-btn-icon" data-shelf="1" aria-label="${esc(w.shelfNext)}" title="${esc(w.shelfNext)}">${svg(ICON.right)}</button></span></header>`
      + `<div class="lm-shelf-row">${recent.map(game => `<button type="button" class="lm-recent${game.isBook ? ' is-book' : ''}" ${opener(game)}><span class="lm-cover" data-initial="${esc(initial(game.title))}">${picture(game)}</span><span class="lm-recent-body"><strong>${esc(game.title)}</strong><small class="lm-when">${esc(env.relativeTime(game.lastPlayedAt))}</small><span class="lm-stats">${game.isBook
        ? stat(kindName(game.kind), esc(bookState(game))) + (game.author ? stat(w.author, esc(game.author)) : '')
        : stat(w.read, esc(env.duration(game.readingSeconds))) + stat(w.chars, esc(env.number(game.characters || 0))) + stat(w.words, esc(env.number(game.learnedWords || 0)))}</span></span></button>`).join('')}</div></section>` : '';
    const entries = gridEntries(games, openStack ? null : shown, prefs.sort, locale, !openStack);
    const groups = groupEntries(entries, prefs.grouping, { now, locale, collections: shown, games });
    const count = games.length;
    const chips = appliedFilters(searched, env.labels(), locale);
    const openChip = opened ? `<button type="button" class="lm-chip is-opened" data-opened-clear>${svg(opened.kind === 'stack' ? ICON.grid : ICON.folder, 12)}${esc(openName)}<i aria-hidden="true">${svg(ICON.close, 12)}</i></button>` : '';
    const chipHTML = (opened || prefs.scope !== 'all' || chips.length) ? `<div class="lm-chips" role="group" aria-label="${esc(w.clear)}">${openChip}${!opened && prefs.scope !== 'all' ? `<button type="button" class="lm-chip" data-scope-clear>${esc(scopeName(prefs.scope))}<i aria-hidden="true">${svg(ICON.close, 12)}</i></button>` : ''}${chips.map(chip => `<button type="button" class="lm-chip" data-chip-facet="${esc(chip.facet)}" data-chip-key="${esc(chip.key)}"><span>${esc(chip.facetName)}</span>${esc(chip.name)}<i aria-hidden="true">${svg(ICON.close, 12)}</i></button>`).join('')}<button type="button" class="lm-chip-clear" data-chips-clear>${esc(w.clear)}</button></div>` : '';
    const adaptOf = game => embedStatus(game, locale);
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
        return `<div class="lm-card is-series" data-series-id="${esc(entry.series.id)}"><button type="button" class="lm-card-hit" data-open-series="${esc(entry.series.id)}" aria-label="${esc(entry.title + ' · ' + size)}"><span class="lm-cover lm-stack" data-initial="${esc(initial(entry.title))}"><i aria-hidden="true"></i><i aria-hidden="true"></i><img data-cover="${esc(lead.id)}" alt="" decoding="async"><span class="lm-badge">${env.icon('layers')}${entry.versions ? entry.games.length : entry.works || entry.games.length}</span></span><span class="lm-title">${esc(entry.title)}</span><span class="lm-meta">${esc(size)}</span></button></div>`;
      }
      if (entry.type === 'book') {
        const book = entry.game;
        return `<div class="lm-card is-book" data-book-id="${esc(book.bookId)}"><button type="button" class="lm-card-hit" ${opener(book)} draggable="true" data-drag="${esc(itemKey(book))}" aria-label="${esc(book.title)}"><span class="lm-cover" data-initial="${esc(initial(book.title))}">${picture(book)}</span><span class="lm-title">${esc(book.title)}</span><span class="lm-meta"><i class="lm-dot is-book" aria-hidden="true"></i>${esc(kindName(book.kind))}<span class="lm-time">${esc(bookState(book))}</span></span></button></div>`;
      }
      const game = entry.game, adapt = adaptOf(game);
      return `<div class="lm-card${game.available ? '' : ' is-missing'}" data-member-id="${esc(game.id)}"><button type="button" class="lm-card-hit" data-open-game="${esc(game.id)}" draggable="true" data-drag="${esc(itemKey(game))}" aria-label="${esc(game.title)}"><span class="lm-cover" data-initial="${esc(initial(game.title))}"><img data-cover="${esc(game.id)}" alt="" decoding="async"></span><span class="lm-title">${esc(game.title)}</span><span class="lm-meta"><i class="lm-dot is-${tone(adapt.kind)}" title="${esc(adapt.tooltip || adapt.label)}"></i>${esc(game.available ? adapt.label : w.missing)}${game.readingSeconds ? `<span class="lm-time">${esc(env.duration(game.readingSeconds))}</span>` : ''}</span></button></div>`;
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
      const isSeries = entry.type === 'series', game = isSeries ? (entry.games.find(one => one.cover) || entry.games[0]) : entry.game, adapt = isSeries ? null : adaptOf(game);
      const open = isSeries ? `data-open-series="${esc(entry.series.id)}"` : `data-open-game="${esc(game.id)}"`;
      return `<button type="button" class="lm-row${!isSeries && !game.available ? ' is-missing' : ''}" ${open}${isSeries ? '' : ` draggable="true" data-drag="${esc(itemKey(game))}"`}><span class="lm-thumb"><img data-cover="${esc(game.id)}" alt="" decoding="async"></span><span class="lm-row-title"><b>${esc(entry.title)}</b><small>${esc(isSeries ? (entry.versions ? w.versions(entry.games.length) : w.series(entry.works || entry.games.length)) : (game.engine || ''))}</small></span>`
        + `<span class="lm-col lm-col-adapt">${adapt ? `<i class="lm-dot is-${tone(adapt.kind)}"></i>${esc(game.available ? adapt.label : w.missing)}` : ''}</span><span class="lm-col lm-num">${entry.lastPlayedAt ? esc(env.relativeTime(entry.lastPlayedAt)) : '—'}</span><span class="lm-col lm-num">${esc(env.duration(entry.readingSeconds))}</span><span class="lm-col lm-num">${esc(env.number(entry.characters || 0))}</span><span class="lm-col lm-num">${esc(env.number(entry.learnedWords || 0))}</span></button>`;
    };
    const head = `<div class="lm-row lm-row-labels" aria-hidden="true"><span></span><span class="lm-row-title">${esc(w.title)}</span><span class="lm-col lm-col-adapt">${esc(w.adapt)}</span><span class="lm-col lm-num">${esc(w.last)}</span><span class="lm-col lm-num">${esc(w.read)}</span><span class="lm-col lm-num">${esc(w.chars)}</span><span class="lm-col lm-num">${esc(w.words)}</span></div>`;
    const groupLabel = entry => entry.kind ? kindName(entry.kind) : entry.label != null ? (entry.label || w.groups.noEngine) : entry.key === 'all' ? '' : entry.key === 'loose' ? w.groups.loose : playGroupName(entry.key, locale, w.groups);
    const body = groups.map(entry => {
      const label = groupLabel(entry), items = entry.entries;
      return `<section class="lm-section" data-section="${esc(entry.key)}">${label ? `<h3 class="lm-section-head"><span>${esc(label)}</span><small>${items.length}</small></h3>` : ''}${prefs.layout === 'rows' ? `<div class="lm-rows">${items.map(row).join('')}</div>` : `<div class="lm-grid">${items.map(card).join('')}</div>`}</section>`;
    }).join('');
    const showSide = prefs.sideHidden ? `<button type="button" class="lm-icon mg-btn-icon lm-show-side" data-side-toggle aria-label="${esc(w.showSide)}" title="${esc(w.showSide)}">${svg(ICON.side)}</button>` : '';
    const home = `${shelfHTML}<header class="lm-row-head lm-toolbar">${showSide}<h2>${esc(opened ? openName : searching ? w.results : prefs.scope === 'all' ? w.all : scopeName(prefs.scope))}<small>${count}</small></h2>`
      + `<span class="lm-tools"><label class="lm-tool"><span>${esc(w.sortBy)}</span><select data-pref="sort" aria-label="${esc(w.sortBy)}">${options(SORTS, w.sorts, prefs.sort)}</select></label>`
      + `<label class="lm-tool"><span>${esc(w.groupBy)}</span><select data-pref="grouping" aria-label="${esc(w.groupBy)}">${options(GROUPINGS, w.groupings, prefs.grouping)}</select></label>`
      + `<span class="lm-seg mg-seg" role="radiogroup" aria-label="${esc(w.layout)}"><button type="button" role="radio" data-layout="grid" aria-checked="${prefs.layout === 'grid'}" aria-label="${esc(w.grid)}" title="${esc(w.grid)}">${svg(ICON.grid)}</button><button type="button" role="radio" data-layout="rows" aria-checked="${prefs.layout === 'rows'}" aria-label="${esc(w.rows)}" title="${esc(w.rows)}">${svg(ICON.rows)}</button></span>`
      + `<label class="lm-size"${prefs.layout === 'rows' ? ' hidden' : ''}><span class="lm-sr">${esc(w.size)}</span><input type="range" min="0" max="${COVER_SIZES.length - 1}" step="1" value="${prefs.size}" aria-label="${esc(w.size)}" title="${esc(w.size)}"></label></span></header>`
      + chipHTML + '<div class="lm-online"></div>' + (prefs.layout === 'rows' && entries.length ? head : '')
      + (entries.length ? body : `<p class="lm-empty lm-empty-main">${esc(narrowed ? env.noResults() : w.empty)}</p>`);

    host.style.setProperty('--lm-span', String(span));
    host.classList.toggle('lm-side-hidden', prefs.sideHidden);
    host.innerHTML = (prefs.sideHidden ? '' : `<aside class="lm-side" aria-label="${esc(w.all)}" style="grid-column:1 / span ${span}">`
      + `<div class="lm-side-top"><button type="button" class="lm-home${isDetail() ? '' : ' is-current'}" data-home${isDetail() ? '' : ' aria-current="page"'}>${svg(ICON.home)}<span>${esc(w.home)}</span></button><button type="button" class="lm-icon mg-btn-icon" data-side-toggle aria-label="${esc(w.hideSide)}" title="${esc(w.hideSide)}">${svg(ICON.side)}</button></div>`
      + `<div class="lm-side-scope"><select class="lm-scope" aria-label="${esc(w.all)}">${options(SCOPES, scopeLabels, prefs.scope)}</select><small class="lm-side-count">${sideGames.length}</small></div>`
      + `<div class="lm-list" role="navigation">${folderGroups}${playGroups || (folderGroups ? '' : `<p class="lm-empty">${esc(w.empty)}</p>`)}</div>`
      + `<div class="lm-side-foot"><button type="button" class="lm-foot mg-btn" data-add aria-haspopup="menu">${svg(ICON.plus)}<span>${esc(w.add)}</span></button><button type="button" class="lm-foot mg-btn" data-downloads>${svg(ICON.down)}<span>${esc(w.downloads)}</span></button></div>`
      + `<div class="lm-resize" role="separator" tabindex="0" aria-orientation="vertical" aria-valuemin="${SIDE_SPANS[0]}" aria-valuemax="${SIDE_SPANS.at(-1)}" aria-valuenow="${span}" aria-label="${esc(w.resize)}" title="${esc(w.resize)}"></div></aside>`)
      + `<div class="lm-main" data-layout="${prefs.layout}" style="grid-column:${span + 1} / -1;--lm-cover:${COVER_SIZES[prefs.size]}px">${isDetail() ? '<div class="lm-detail"></div>' : home}</div>`
      + (overlay ? overlayHTML(w, esc, locale, span, filterItems()) : '');

    env.enhance(host);
    const mainEl = host.querySelector('.lm-main'), sideEl = host.querySelector('.lm-list'), shelfEl = host.querySelector('.lm-shelf-row');
    if (sideEl) stop.push(lazyCovers(host.querySelector('.lm-side'), sideEl, id => covers.get(id)));
    stop.push(lazyCovers(mainEl, mainEl, id => covers.get(id)));
    markPicked(host);
    if (isDetail()) {
      const box = mainEl.querySelector('.lm-detail');
      box.dataset.type = current.type; box.dataset.id = current.id;
      const result = detailProvider.mount(box, { ...current }, { locale, back: () => select(host, null) });
      unmountDetail = typeof result === 'function' ? result : null;
    } else mainEl.scrollTop = scrolls.main;
    if (sideEl) sideEl.scrollTop = scrolls.side;
    if (shelfEl) shelfEl.scrollLeft = scrolls.shelf;
    if (overlay) host.querySelector('.lm-fcols').scrollTop = filterScroll;
    /* 从作品页回来：选中的那一项不在视野里就把它挪进来 */
    const chosen = sideEl?.querySelector('.lm-item.is-current');
    if (chosen) { const a = chosen.getBoundingClientRect(), b = sideEl.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) chosen.scrollIntoView({ block: 'center' }); }
    if (focus) restoreFocus(host, focus);
    for (const { input, mode, id, selection } of drafts) {
      const next = host.querySelector(mode ? '.lm-folder-form input' : '.lm-ffoot .lm-name-input');
      if (!next || next.form.dataset.folderForm !== mode || next.closest('[data-folder]')?.dataset.folder !== id) continue;
      next.value = input.value;
      if (selection) { next.focus({ preventScroll: true }); next.setSelectionRange(...selection); }
    }
    /* 主框的在线搜索（library-online.js / search-all.js）放进 .lm-online（没在搜时它是空的）；看详情时没有这一格 */
    env.onRender?.(host.querySelector('.lm-online'));
    bind(host);
    const anchor = again && host.querySelector(again.selector);
    if (anchor) {
      anchoredMenu(again.selector, again.open, anchor);
      if (againItem) menuAgain.menu.querySelector(`.lm-menu-item[data-menu="${CSS.escape(againItem)}"]:not([disabled])`)?.focus({ preventScroll: true });
    }
  }

  /* ── 筛选浮层：四栏等宽，组标题一级、勾选项一级；底部是符合数、清空、存为动态合集 ── */
  function overlayHTML(w, esc, locale, span, list) {
    const text = filterMessages(locale);
    const { total, facets } = libraryFilterOptions(list, filterSnapshot(), { locale, labels: env.labels() });
    /* 作品类型由搜索框上方的多选提供。只在浮层隐藏同名标签，保留原分类、计数和旧收藏夹的筛选条件。 */
    const byKey = new Map();
    for (const facet of facets) {
      const { key, options } = facet;
      const visible = key === 'genres' || key === 'themes' ? options.filter(option => !KINDS.includes(option.key)) : options;
      if (visible.length) byKey.set(key, { ...facet, options: visible });
    }
    const title = id => ['play', 'chinese'].includes(id) ? text.facets[id] : w.groupNames[id] || text.facets[id];
    const checks = group => {
      const facet = byKey.get(group.facets[0]);
      const items = facet?.options || [];
      return items.length ? items.map(option => `<button type="button" role="checkbox" class="lm-check" aria-checked="${option.selected}" data-filter-facet="${esc(facet.key)}" data-filter-key="${esc(option.key)}"><i aria-hidden="true">${svg(ICON.check, 12)}</i><span>${esc(option.name)}</span><small>${option.count}</small></button>`).join('')
        : `<p class="lm-none">${esc(w.none)}</p>`;
    };
    const finder = group => {
      const all = group.facets.flatMap(key => (byKey.get(key)?.options || []).map(option => ({ ...option, facet: key })));
      const chosen = all.filter(option => option.selected);
      const term = (finds[group.id] || '').trim().toLocaleLowerCase();
      const results = all.filter(option => !option.selected && (!term || option.name.toLocaleLowerCase().includes(term)));
      const hits = expanded.has(group.id) ? results : results.slice(0, term ? 6 : 4);
      return `<input class="lm-find" type="search" data-find="${group.id}" value="${esc(finds[group.id] || '')}" placeholder="${esc(w.find(title(group.id)))}" aria-label="${esc(title(group.id))}">`
        + (chosen.length ? `<span class="lm-picked">${chosen.map(option => `<button type="button" class="lm-chip" data-filter-facet="${esc(option.facet)}" data-filter-key="${esc(option.key)}">${esc(option.name)}<i aria-hidden="true">${svg(ICON.close, 12)}</i></button>`).join('')}</span>` : '')
        + `<span class="lm-hits">${hits.map(option => `<button type="button" class="lm-hit" data-filter-facet="${esc(option.facet)}" data-filter-key="${esc(option.key)}"><span>${esc(option.name)}</span><small>${option.count}</small></button>`).join('') || (term ? `<p class="lm-none">${esc(w.none)}</p>` : '')}</span>`
        + (hits.length < results.length ? `<button type="button" class="lm-hit" data-more-options="${group.id}">${esc(w.showOptions(results.length))}</button>` : '');
    };
    const columns = OVERLAY.map(column => `<div class="lm-fcol">${column.filter(group => group.facets.some(key => byKey.has(key))).map(group => `<section class="lm-fgroup" data-fgroup="${group.id}"><h4>${esc(title(group.id))}</h4>${group.input ? finder(group) : checks(group)}</section>`).join('')}</div>`).join('');
    const active = env.filter.active();
    const foot = naming
      ? `<form class="lm-name-form"><input class="lm-name-input" name="name" required maxlength="60" autocomplete="off" placeholder="${esc(w.dynamicName)}" aria-label="${esc(w.dynamicName)}" value="${esc(w.dynamicDefault)}"><button type="submit" class="mg-btn-primary lm-save">${svg(ICON.spark)}<span>${esc(w.save)}</span></button><button type="button" class="mg-btn" data-name-cancel>${esc(w.cancel)}</button></form>`
      : `<span class="lm-total" role="status">${esc(w.match(total))}</span>${active ? `<button type="button" class="lm-chip-clear" data-chips-clear>${esc(w.clear)}</button>` : ''}<button type="button" class="mg-btn lm-save-dynamic" data-save-dynamic${active ? '' : ' disabled'}>${svg(ICON.spark)}<span>${esc(w.saveDynamic)}</span></button>`;
    return `<div class="lm-filters" role="dialog" aria-label="${esc(text.filter)}" style="grid-column:${span + 1} / -1"><div class="lm-fcols">${columns}</div><footer class="lm-ffoot">${foot}</footer></div>`;
  }

  function restoreFocus(host, data) {
    const pick = data.filterFacet ? `[data-filter-facet="${CSS.escape(data.filterFacet)}"][data-filter-key="${CSS.escape(data.filterKey || '')}"]`
      : data.find ? `[data-find="${CSS.escape(data.find)}"]` : data.openGame ? `.lm-list [data-open-game="${CSS.escape(data.openGame)}"]` : data.openBook ? `.lm-list [data-open-book="${CSS.escape(data.openBook)}"]`
      : data.toggleGroup ? `[data-toggle-group="${CSS.escape(data.toggleGroup)}"]` : data.layout ? `[data-layout="${CSS.escape(data.layout)}"]` : null;
    const node = pick && host.querySelector(pick);
    if (!node) return;
    node.focus({ preventScroll: true });
    if (data.find && node.setSelectionRange) node.setSelectionRange(node.value.length, node.value.length);
  }

  /* 选中一项：右栏有详情组件且它认这一项时原地显示，并记进 ‹ › 历史（env.onSelect）；from 是 'history' 时是 ‹ › 带回来的，不再记 */
  function select(host, item, from = 'user') {
    if (item && !detailProvider?.canShow(item)) return false;
    const same = (item?.type || '') === (current?.type || '') && (item?.id || '') === (current?.id || '');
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

  function bind(host) {
    controller = new AbortController();
    const signal = controller.signal;
    const rerender = () => { remember(); render(host); };
    host.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || !host.contains(target)) return;
      const data = target.dataset;
      if (data.drag && (event.ctrlKey || event.metaKey || event.shiftKey)) { event.preventDefault(); pick(host, target, event.shiftKey); return; }
      if (data.drag && picked.size) { picked.clear(); markPicked(host); }
      if ('pickedAdd' in data) { chooseFolder(host, [...picked], { anchor: target }); return; }
      if ('pickedStatus' in data) { chooseStatus(host, [...picked], { anchor: target }); return; }
      if ('pickedRemove' in data) { removeFromFolder(host, opened.id, [...picked]); return; }
      if ('pickedHide' in data) { hideGames([...picked]); return; }
      if ('pickedClear' in data) { picked.clear(); markPicked(host); return; }
      if (data.openGame) { openGame(host, data.openGame); return; }
      if (data.openBook) { openBook(host, data.openBook); return; }
      if (data.openSeries) { remember(); env.onOpenSeries(data.openSeries); return; }
      if (data.openStack) { openIn(host, { kind: 'stack', id: data.openStack }); return; }
      if (data.openFolder) { openIn(host, opened?.id === data.openFolder ? null : { kind: 'folder', id: data.openFolder }); return; }
      if ('openedClear' in data) { openIn(host, null); return; }
      if (data.folderMenu) { const id = data.folderMenu; anchoredMenu(`[data-folder-menu="${CSS.escape(id)}"]`, anchor => folderMenu(host, anchor, id), target); return; }
      if ('editCancel' in data) { const id = editing?.id; editing = null; render(host); host.querySelector(id ? `[data-folder-menu="${CSS.escape(id)}"]` : '[data-add]')?.focus(); return; }
      if (data.folderDelete) { deleteFolder(host, data.folderDelete); return; }
      if ('home' in data) { opened = null; select(host, null); return; }
      if ('sideToggle' in data) { prefs.sideHidden = !prefs.sideHidden; rerender(); host.querySelector('[data-side-toggle]')?.focus(); return; }
      if (data.toggleGroup) {
        const key = data.toggleGroup, closed = prefs.collapsed.includes(key), words = manageWords(env.locale());
        prefs.collapsed = closed ? prefs.collapsed.filter(one => one !== key) : [...prefs.collapsed, key];
        remember();
        const section = target.closest('.lm-group'), list = section.querySelector('.lm-items'), name = target.querySelector('span')?.textContent || key;
        section.toggleAttribute('data-closed', !closed);
        list.hidden = !closed;
        target.setAttribute('aria-expanded', String(closed));
        target.setAttribute('aria-label', closed ? words.collapse(name) : words.expand(name));
        markPicked(host);
        return;
      }
      if (data.removeDynamic) { prefs.dynamic = prefs.dynamic.filter(one => one.id !== data.removeDynamic); rerender(); return; }
      if (data.layout) { prefs.layout = data.layout; rerender(); return; }
      if ('add' in data) { anchoredMenu('[data-add]', anchor => addMenu(host, anchor), target); return; }
      if ('downloads' in data) { env.onDownloads(); return; }
      if (data.shelf) { const shelf = host.querySelector('.lm-shelf-row'); shelf?.scrollBy({ left: Number(data.shelf) * shelf.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
      if ('scopeClear' in data) { prefs.scope = 'all'; rerender(); return; }
      if (data.chipFacet) { removeFilter(data.chipFacet, data.chipKey); remember(); env.onChange(); return; }
      if (data.moreOptions) { expanded.add(data.moreOptions); render(host); return; }
      if (data.filterFacet) { toggleFilter(data.filterFacet, data.filterKey); if (target.classList.contains('lm-hit')) finds[target.closest('[data-fgroup]')?.dataset.fgroup] = ''; remember(); env.onChange(); return; }
      if ('chipsClear' in data) { prefs.scope = 'all'; opened = null; expanded.clear(); for (const key of Object.keys(finds)) delete finds[key]; clearFilters(); remember(); env.onChange(); return; }
      if ('saveDynamic' in data) { naming = true; render(host); host.querySelector('.lm-ffoot .lm-name-input')?.select(); return; }
      if ('nameCancel' in data) { naming = false; render(host); host.querySelector('[data-save-dynamic]')?.focus(); }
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
      const rules = { filters: filterSnapshot(), scope: prefs.scope };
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
      if (target.matches('.lm-scope')) { prefs.scope = target.value; rerender(); return; }
      if (target.dataset.pref) { prefs[target.dataset.pref] = target.value; rerender(); }
    }, { signal });
    host.addEventListener('input', event => {
      const target = event.target;
      if (target.dataset.find) { finds[target.dataset.find] = target.value; render(host); return; }
      if (target.matches('.lm-size input')) {
        prefs.size = clampCoverSize(target.value);
        host.querySelector('.lm-main').style.setProperty('--lm-cover', COVER_SIZES[prefs.size] + 'px');
        remember();
      }
    }, { signal });
    host.addEventListener('keydown', event => {
      if (event.key === 'Escape' && editing) { event.stopPropagation(); editing = null; render(host); return; }
      const typing = event.target.matches?.('input, select, textarea');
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
      if (event.key === 'Escape' && overlay) {
        if (event.target.dataset?.find && event.target.value) return;
        event.stopPropagation(); overlay = false; naming = false; render(host); return;
      }
      /* 左栏：上下键在看得见的条目之间走，Home / End 到头尾；有右栏详情时走到哪显示哪 */
      const at = event.target.closest?.('.lm-item');
      if (at && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        const items = [...host.querySelectorAll('.lm-items:not([hidden]) .lm-item')], index = items.indexOf(at);
        const next = event.key === 'Home' ? items[0] : event.key === 'End' ? items.at(-1) : items[Math.max(0, Math.min(items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))];
        if (!next || next === at) return;
        next.focus();
        next.scrollIntoView({ block: 'nearest' });
        const item = next.dataset.openBook ? { type: 'book', id: next.dataset.openBook } : { type: 'game', id: next.dataset.openGame };
        if (select(host, item)) host.querySelector(item.type === 'book' ? `.lm-list [data-open-book="${CSS.escape(item.id)}"]` : `.lm-list [data-open-game="${CSS.escape(item.id)}"]`)?.focus();
        return;
      }
      const handle = event.target.closest?.('.lm-resize');
      if (handle && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        const next = Math.max(SIDE_SPANS[0], Math.min(SIDE_SPANS.at(-1), prefs.span + (event.key === 'ArrowRight' ? 1 : -1)));
        if (next !== prefs.span) { prefs.span = next; rerender(); host.querySelector('.lm-resize')?.focus(); }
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
      itemMenu(host, picked.size > 1 ? [...picked] : [key], at ? { at } : { anchor: from });
    }, { signal });
    /* 拖左栏右边：只落在栏线上（2–5 栏），松手存下 */
    const handle = host.querySelector('.lm-resize');
    handle?.addEventListener('pointerdown', event => {
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      const box = host.getBoundingClientRect(), style = getComputedStyle(host);
      const left = box.left + parseFloat(style.paddingLeft), inner = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const gutter = parseFloat(style.columnGap) || 24, column = (inner - gutter * 11) / 12;
      const side = host.querySelector('.lm-side'), main = host.querySelector('.lm-main'), filters = host.querySelector('.lm-filters');
      let span = prefs.span;
      const move = e => {
        const next = snapSpan(e.clientX - left, column, gutter);
        if (next === span) return;
        span = next;
        side.style.gridColumn = `1 / span ${span}`; main.style.gridColumn = `${span + 1} / -1`; if (filters) filters.style.gridColumn = `${span + 1} / -1`;
        handle.setAttribute('aria-valuenow', String(span));
      };
      const up = () => { handle.removeEventListener('pointermove', move); handle.classList.remove('is-dragging'); if (span !== prefs.span) { prefs.span = span; rerender(); } };
      handle.classList.add('is-dragging');
      handle.addEventListener('pointermove', move, { signal });
      handle.addEventListener('pointerup', up, { once: true, signal });
      handle.addEventListener('pointercancel', up, { once: true, signal });
    }, { signal });
    /* 点浮层外面收起（胶囊里的筛选按钮自己切换） */
    if (overlay) document.addEventListener('pointerdown', event => {
      const box = host.querySelector('.lm-filters');
      if (!box || box.contains(event.target) || event.target.closest?.('.lf-toggle, .select-popup')) return;
      overlay = false; naming = false; render(host);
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
  /* 同一部作品可能既在主区又在多个收藏夹里，连选按点到的那一行算，跳过折叠组。 */
  const selectable = area => [...area.querySelectorAll('.lm-items:not([hidden]) [data-drag], .lm-main [data-drag]')];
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
    openLibraryMenu({ ...place, drop: !!place.anchor, label: words.pickFolder, esc: env.esc, icon: key => key ? svg(ICON[key]) : '',
      items: [...manual.map(one => ({ id: one.id, label: one.name, icon: 'folder' })), ...(manual.length ? ['sep'] : []), { id: '', label: words.newFolderWith, icon: 'plus' }],
      onPick: id => {
        if (id) { addToFolder(host, id, keys); return; }
        editing = { mode: 'new', items: keys }; render(host); host.querySelector('.lm-folder-form input')?.select();
      } });
  }
  function chooseStatus(host, keys, place) {
    const locale = env.locale(), words = manageWords(locale);
    const type = keys.every(key => key.startsWith('game:')) ? 'game' : keys.every(key => key.startsWith('book:')) ? 'book' : 'mixed';
    const name = status => libraryStatusName(status, locale, type);
    const common = new Set(keys.map(key => itemsByKey.get(key)?.libraryStatus));
    openLibraryMenu({ ...place, label: words.markStatus, esc: env.esc, icon: key => svg(ICON[key] || ''),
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
      ...(env.setStatus ? [entry('status', words.markStatus, 'check', () => chooseStatus(host, keys, place))] : []),
      ...(env.collectionCall ? [entry('folder', words.addToFolder, 'folder', () => chooseFolder(host, keys, place))] : []),
      ...(games && env.addToSeries ? [entry('series', env.seriesLabel(), 'layers', () => env.addToSeries(keys.map(key => key.slice(5))))] : []),
      ...(folder ? [entry('remove', words.removeFrom(folder.name), 'close', () => removeFromFolder(host, folder.id, keys))] : [])
    ];
    const tail = [
      ...(games && env.hideGames ? [entry('hide', words.hide, 'eyeOff', () => hideGames(keys))] : []),
      ...(actions.remove ? [entry('delete', actions.remove.label, 'trash', actions.remove.run, true)] : []),
      ...(one ? [] : [entry('clear', words.clearPicked, 'close', () => { picked.clear(); markPicked(host); })])
    ];
    const items = [head, sort, tail].filter(list => list.length).flatMap((list, index) => index ? ['sep', ...list] : list);
    openLibraryMenu({ ...place, label: one ? '' : words.picked(keys.length), esc: env.esc, icon: key => ICON[key] ? svg(ICON[key]) : key ? env.icon(key) : '', items, onPick: key => runs.get(key)?.() });
  }
  function deleteFolder(host, id) {
    const words = manageWords(env.locale()), name = folderName(id);
    env.collectionCall('library_collection_delete', { id }).then(() => {
      editing = null; if (opened?.id === id) opened = null;
      env.toast?.(words.deleted(name)); render(host); host.querySelector('[data-add]')?.focus();
    }, () => env.toast?.(words.failed));
  }
  /* 添加：游戏、导入书、去书源找书（后两个是书架页面的导入和发现）；收藏夹表取到时多一项新建收藏夹 */
  function addMenu(host, anchor) {
    const words = manageWords(env.locale()), folders = !!(env.collectionCall && env.libraryCollections?.());
    return openLibraryMenu({ anchor, returnTo: anchor, label: words.add, esc: env.esc, icon: name => name ? svg(ICON[name]) : '',
      onPick: kind => { if (kind !== 'folder') { env.onAdd(kind); return; } editing = { mode: 'new' }; render(host); host.querySelector('.lm-folder-form input')?.select(); },
      items: [{ id: 'game', label: words.addGame, icon: 'plus' }, { id: 'book', label: words.addBook, icon: 'down' }, { id: 'find', label: words.findBook, icon: 'search' }, ...(folders ? ['sep', { id: 'folder', label: words.newFolder, icon: 'folder' }] : [])] });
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

  /* 胶囊里的筛选按钮：在管理视图里开关多栏浮层 */
  function toggleFilters(host, open = !overlay) {
    overlay = open; naming = false;
    render(host);
    if (overlay) host.querySelector('.lm-filters [data-filter-facet], .lm-filters .lm-find')?.focus({ preventScroll: true });
    return overlay;
  }

  /* preset：从旧入口（作品页、书的详情）跳进来时，先定好选中项，下一次 render 就显示它（还没有详情组件时不生效） */
  return { render, restorePreferences, dispose: cleanup, toggleFilters, isFiltersOpen: () => overlay, select: (host, item, from) => select(host, item, from), current: () => current,
    preset: item => { current = item && detailProvider?.canShow(item) ? item : null; return !!current; },
    /* 旧「书架」入口跳进来时左栏下拉定在「书」 */
    setScope: scope => { if (SCOPES.includes(scope)) { prefs.scope = scope; remember(); } },
    /* 阶段 1 存在本机的动态收藏夹，app.js 拿去一次搬进收藏夹表（services/library-collections.cjs 的 library_collection_import）；本机这份不删 */
    localDynamic: () => prefs.dynamic.map(one => ({ name: one.name, rules: { filters: one.filters, scope: one.scope || 'all' } })) };
}

/* 设置 → 游戏库：新版作品库 / 旧版游戏库（megulit-library-edition）。旧版里的三种显示方式还是由胶囊里的 LED 开关换，写 megulit-library-view，这里不碰它 */
export function mountLibraryViewSetting(content, { locale, esc, enhance, current }) {
  const w = manageWords(locale);
  /* 一格开关大小的选择，放进「库里显示什么」那组开关的空位（5 个开关 3 栏，第 6 格本来空着），页面不因此变长（settings-pages-apply.test.cjs 限 340px）。
     没有 name：设置表单不存它，选了直接写 megulit-library-edition。data-search-key 让设置搜索找得到它。找不到那组时接在页面最后 */
  const tile = document.createElement('label');
  tile.className = 'settings-row sc-tile lm-view-tile';
  tile.dataset.block = 'library-view';
  tile.dataset.searchKey = 'libraryEdition';
  tile.title = w.viewHelp;
  tile.innerHTML = `<span class="setting-description"><span class="settings-label">${esc(w.viewSetting)}</span></span><select data-library-view aria-label="${esc(w.viewSetting)}">${['new', 'old'].map(edition => `<option value="${edition}"${edition === current ? ' selected' : ''}>${esc(w.editions[edition])}</option>`).join('')}</select>`;
  const tiles = content.querySelector('form [name="libraryOnly"]')?.closest('.sc-tiles');
  if (tiles) tiles.append(tile); else content.append(tile);
  enhance(tile);
  tile.querySelector('[data-library-view]').addEventListener('change', event => {
    try { localStorage.setItem(LIBRARY_EDITION_KEY, event.target.value); } catch {}
    /* 顶栏跟着变：新版作品库里「游戏库」「书架」合成一个入口（app.js syncTopTabs） */
    dispatchEvent(new Event('megulit:library-view'));
  });
  return tile;
}
