// SPDX-License-Identifier: GPL-3.0-or-later
/* 网文阅读与个人连接：来源设置、网文搜索与配对页、日中对照阅读器。
   服务端在 services/novel/webnovel/。阅读设置参考 Novelia（auto-novel，GPL-3.0）的 ReaderSetting / BuildParagraphs：
   语言 日 / 中 / 日中 / 中日，译文 优先 / 并列，折叠插图，缩进修正，数字键切译文。
   阅读页本身（真实书本 / 瀑布流 / 普通文档、翻页方向、竖横排、版式和字体、目录和设置抽屉）在 novel-web-book.js。 */

import { paragraphHTML } from './daily-view.js';
import { lookupHost } from './lookup-host.js';
import { cleanBookPrefs, createBookReader } from './novel-web-book.js';
import { isChallenge, solveChallenge, pairedSource } from './novel-captcha.js';
import { createImporter, importMessages, isImported } from './novel-web-import.js';
import { TRANSLATION_SETTINGS_SAVED, apiRefusal, chooseSource, humanAligned, sourceText } from './novel-translation-source.js';
import { openBookArchive } from './book-archive.js';
import { openPageView, shelfPages } from './novel-page-view.js';

const PREFS_KEY = 'megulit-novel-web';
const RECENT_KEY = 'megulit-novel-web-recent';
/* 每部作品读到哪：{ 作品号: { chapter, ord } }，ord 是那一页第一块的序号 */
const PLACE_KEY = 'megulit-novel-web-place';
const DEFAULTS = { lang: 'jazh', mode: 'priority', source: 'auto', apiFallback: true, page: 'chapter', foldImages: false, indent: true, mtLight: false };
/* 一本书的译文只有两种：配对来源的译文（PAIRED，配对来源由本机签名组件提供）和 API 翻译 */
export const PAIRED = 'paired';
export const SOURCES = [PAIRED, 'megulit'];
const SOURCE_ID = /^[a-z0-9-]{1,64}$/;
/* 存下来的选择：'megulit' 是 API 翻译；其他 id 都是配对译文（早先存的是配对来源自己的 id，原样留着，读的时候认成 PAIRED） */
export const sourceKind = value => value === 'megulit' ? 'megulit' : typeof value === 'string' && SOURCE_ID.test(value) ? PAIRED : '';

/* 译文来源（2026-12-08 店主：一本书只用一种译文，不把机翻补进汉化里混排）：
   - 按书选：prefs.bookSource[作品号] 是在 ✦ → 译文（或数字键 1 / 2）里给这本书选的配对译文 / API 翻译；没选过的用 prefs.source
     （auto：有配对译文用配对译文，没有用 API 翻译；megulit：都用 API 翻译）
   - 选了配对译文时按话看：这一话汉化完美对齐就用汉化；对不齐时 apiFallback 开着（默认）整话改用 API 翻译，关着整话只显示日文、
     不调任何翻译接口（「仅汉化」）。同一话里从不两种混排
   旧版存的是多选的 translators、「汉化缺失时用 MeguLit 翻译补」fill、「标出没对上汉化的段落」showSource，读到时按新规则迁过来：
   含机翻的（translators 有 megulit 且 fill 没关）→ 只勾了 MeguLit 翻译、或「优先」排第一的是它 → megulit，其余 → auto；
   不含机翻的（只勾配对译文、一个都没勾、fill 关了）→ auto + apiFallback 关（仅汉化），用户本来就不要机翻。
   原来两种都开着混排的记 sourceMoved，阅读页第一次打开时说一次改成了什么。 */
export function cleanSource(prefs, saved = {}) {
  if (Array.isArray(saved.translators) || 'fill' in saved) {
    const old = Array.isArray(saved.translators) ? saved.translators.map(sourceKind).filter(Boolean) : SOURCES.slice();
    const machine = old.includes('megulit') && saved.fill !== false;
    prefs.source = machine && (!old.includes(PAIRED) || (saved.mode !== 'parallel' && old[0] === 'megulit')) ? 'megulit' : 'auto';
    prefs.apiFallback = machine;
    if (machine && old.includes(PAIRED)) prefs.sourceMoved = true;
  }
  if (!['auto', 'megulit'].includes(prefs.source)) prefs.source = 'auto';
  prefs.apiFallback = prefs.apiFallback !== false;
  if (prefs.sourceMoved !== true) delete prefs.sourceMoved;
  const books = prefs.bookSource && typeof prefs.bookSource === 'object' && !Array.isArray(prefs.bookSource) ? prefs.bookSource : {};
  prefs.bookSource = Object.fromEntries(Object.entries(books).filter(([id, value]) => id && sourceKind(value)).slice(-300));
  delete prefs.translators;
  delete prefs.fill;
  delete prefs.showSource;
  return prefs;
}
/* 这本书选的是哪种（选了配对译文但这本书没有配上中文版时退回 API 翻译） */
export function bookSourceOf(prefs, work) {
  const chosen = sourceKind(prefs.bookSource?.[work?.ja?.id]);
  if (chosen === 'megulit' || (chosen === PAIRED && work?.zh)) return chosen;
  return prefs.source !== 'megulit' && work?.zh ? PAIRED : 'megulit';
}

const messages = {
  zh: {
    sources: '网文来源', sourcesHelp: '在成为小说家吧阅读日文原作。设置个人连接后，可以为作品配对中文版。',
    syosetu: '成为小说家吧（syosetu.com）', syosetuHelp: '日文网络小说原文。国内网络和部分海外地区连不上，需要在下方填 HTTP 代理，或开全局代理。',
    paired: '中文来源', pairedHelp: '使用你配置的中文来源。可以在阅读设置中选择译文不完整时是否改用 API 翻译整话。',
    enabled: '启用', test: '测试连接', testing: '正在测试…', ok: (route, ms) => `可以连接 · ${route} · ${ms} 毫秒`,
    proxyHelp: '连不上成为小说家吧时再填：填你本机代理软件的 HTTP 端口，例如 http://127.0.0.1:7890（Clash 默认端口）。保存后点上面的「测试连接」确认。',
    siteHelp: '填写成为小说家吧、Bangumi、Open Library 或兼容 /eapi/book/search 的 HTTPS 站点首页。Calibre 的 OPDS 地址请添加到「我的书库」。',
    route: { proxy: 'HTTP 代理', direct: '直连', relay: 'MeguLit 中转', mirror: '第三方反代' },
    reason: { unset: '未填写', 'not-deployed': '未开通', 'none-approved': '没有可用的', timeout: '超时', network: '连不上', blocked: '被拒绝',
      challenge: '要求人机验证', rate: '请求太频繁', server: '站点出错', missing: '不存在', http: '异常响应', redirect: '被重定向' },
    errors: {
      WEBNOVEL_CHAPTER_UNAVAILABLE: '来源没有提供本话正文。站点提示内容可能未通过审核，或需要阅读权限。',
      WEBNOVEL_UNREACHABLE: '连不上来源。', WEBNOVEL_RATE_LIMIT: '来源说请求太频繁，等一会儿再试。', WEBNOVEL_CHALLENGE: '来源要求先完成人机验证，MeguLit 不会替你过验证。',
      WEBNOVEL_NOT_FOUND: '来源上没有这部作品或这一话。', WEBNOVEL_BAD_ID: '没认出这个作品号或链接。', WEBNOVEL_SOURCE_DISABLED: '这个来源在来源设置里关掉了。',
      WEBNOVEL_RESPONSE: '来源返回的页面看不懂，站点可能改版了。', WEBNOVEL_ALIGN_TIMEOUT: '这一话太长，逐句对照没算完，再打开一次试试。', WEBNOVEL_INTERNAL: '出了点问题，请把日志发给我们。' },
    unreachableHint: '所有线路都不通：可在 设置 → 来源设置 填 HTTP 代理，或开启系统全局代理后重试。',
    title: '网文对照', go: '搜索', back: '返回', searching: '正在搜索…', empty: '没有找到作品',
    hub: { label: '来源', catalog: ['图书目录', '搜书名、作者或 ISBN'], syosetu: ['成为小说家吧', '搜日文原作，自动配中文版'] },
    ask: { syosetu: '日文书名、作者或作品号（n0000aa）' },
    start: '输入日文书名，在成为小说家吧找原作。已连接中文来源时，可以配对中文版进行日中对照阅读。',
    addShelf: '加入库', onShelf: '已在库', adding: '正在加入…', added: '已加入库', goRead: '去阅读', startRead: '从第一话读', cancel: '取消', retry: '重试',
    steps: ['读取目录', '找中文版'], findingZh: '正在中文来源找中文版…', failedNext: '可以重试；一直连不上时，到 设置 → 来源设置 点「测试连接」看是哪条线路不通。',
    zhNoneFound: '没在中文来源找到这部作品的中文版，可以手动配对，或只读日文。', similarity: n => `相似度 ${n}%`, manual: '手动配对', manualHelp: '在中文来源找到这本书的书页后，把链接或书号贴进来。',
    recent: '最近读过', episodes: n => `${n} 话`, finished: '完结', ongoing: '连载中', short: '短篇',
    loadingWork: '正在读取目录…', zhFound: '中文版', zhNone: '还没有配上中文版', zhOff: '中文来源已关闭，只读日文',
    change: '更换', pick: '选这个', candidates: '可能是这些，点一个配对：', paste: '粘贴中文来源的书页链接或书号', confirm: '配对', browser: '在中文来源搜', zhSearching: '正在中文来源搜索…', zhSearchNone: '中文来源没有搜到这个书名。', zhSearchResults: '中文来源的搜索结果，点一个配对：',
    jaOnly: '只读日文', unpair: '解除配对', auto: '自动匹配', chapters: '目录', zhChapter: '中文章节', noZhChapter: '没有对应章节', unsure: '不确定',
    edition: '提示：中文多为书籍版译文，和网络连载版的章节、段落不一定一一对应，对不上的地方会标出来。',
    captcha: { kicker: '中文版 · 验证', title: '输入图片里的验证码', hint: '中文版的来源要先验证一下才给内容。验证码由你自己看图填写，MeguLit 只替你提交。',
      image: '验证码图片', input: '验证码', refresh: '换一张', confirm: '确定', cancel: '取消', close: '关闭', loading: '正在打开验证…', checking: '正在提交…', saving: '验证通过，接着找中文版…',
      wrong: '验证码不对，再看一次', invalid: '验证码只有字母和数字', blocked: '站点这次要的不是图片验证码，没法在这里填。可以稍后再试。', failed: '验证没有完成：' },
    loadingChapter: '正在读取这一话…', prev: '上一话', next: '下一话', settings: '阅读设置', openJa: '打开原网页', openZh: '打开汉化网页',
    stats: s => `对上 ${s.ok} 句 · 只有原文有的 ${s.missing} 句 · 只有汉化有的 ${s.extra} 句`, machine: '机器翻译',
    from: { paired: '配对译文', megulit: 'API 翻译' }, noZhSource: '这本书还没有配上中文版，只能用 API 翻译',
    sourceMoved: name => `译文改成一本书一种来源，不再把机翻补进汉化里：这本书用${name}。在 ✦ 点读与翻译设置 → 译文里可以换。`, translating: '正在翻译…', partial: '中文来源只给了这一话的前几段。',
    zhError: '中文版没读到：', foldImage: '插图（点击展开）',
    prefs: { lang: '语言', ja: '日文', zh: '中文', jazh: '日中', zhja: '中日', mode: '译文', priority: '优先', parallel: '并列',
      paired: '配对译文', megulit: 'API 翻译（你配置的）', page: '翻页', chapter: '章节', scroll: '滚动',
      foldImages: '折叠插图', indent: '缩进修正', mtLight: '机器翻译的句子末尾亮一个小点',
      keys: '← → 切换上一话 / 下一话，1 / 2 切换本书译文（配对译文 / API 翻译）' },
  },
  ja: {
    sources: 'ウェブ小説のソース', sourcesHelp: '小説家になろうで日本語の原作を読めます。自分の接続を設定すると、中国語版を対応付けられます。',
    syosetu: '小説家になろう（syosetu.com）', syosetuHelp: '日本語の Web 小説原文。中国本土や一部の地域からは接続できないため、下の HTTP プロキシかシステム全体のプロキシが必要です。',
    paired: '中国語のソース', pairedHelp: '設定した中国語のソースを使います。訳がそろわない話を API で翻訳するかどうかは読書設定で選べます。',
    enabled: '有効', test: '接続テスト', testing: 'テスト中…', ok: (route, ms) => `接続できます · ${route} · ${ms} ms`,
    proxyHelp: '小説家になろうに接続できないときだけ入力します。プロキシソフトの HTTP ポート（例: http://127.0.0.1:7890）を入れ、保存後に「接続テスト」で確認してください。',
    siteHelp: '小説家になろう、Bangumi、Open Library、または /eapi/book/search に対応するサイトの HTTPS トップページを入力してください。Calibre の OPDS URL は「マイライブラリ」に追加してください。',
    route: { proxy: 'HTTP プロキシ', direct: '直接接続', relay: 'MeguLit 中継', mirror: '外部ミラー' },
    reason: { unset: '未設定', 'not-deployed': '未開通', 'none-approved': 'なし', timeout: 'タイムアウト', network: '接続不可', blocked: '拒否',
      challenge: '認証が必要', rate: 'リクエスト過多', server: 'サイトのエラー', missing: '見つからない', http: '異常な応答', redirect: 'リダイレクト' },
    errors: {
      WEBNOVEL_CHAPTER_UNAVAILABLE: '配信元から本文が提供されていません。サイトによると、審査が通っていないか、閲覧権限が必要な可能性があります。',
      WEBNOVEL_UNREACHABLE: 'ソースに接続できません。', WEBNOVEL_RATE_LIMIT: 'リクエストが多すぎます。しばらくしてからお試しください。', WEBNOVEL_CHALLENGE: 'サイトで認証が求められています。MeguLit は認証を代行しません。',
      WEBNOVEL_NOT_FOUND: '作品または話が見つかりません。', WEBNOVEL_BAD_ID: '作品番号またはリンクを認識できません。', WEBNOVEL_SOURCE_DISABLED: 'このソースは設定でオフになっています。',
      WEBNOVEL_RESPONSE: 'ページを読み取れません。サイトが変更された可能性があります。', WEBNOVEL_ALIGN_TIMEOUT: 'この話は長すぎて、文ごとの対照が終わりませんでした。もう一度開いてみてください。', WEBNOVEL_INTERNAL: '問題が発生しました。ログを送ってください。' },
    unreachableHint: 'どの経路もつながりません。設定 → 取得元の設定で HTTP プロキシを入れるか、システムのプロキシを有効にしてください。',
    title: '日中対訳', go: '検索', back: '戻る', searching: '検索中…', empty: '作品が見つかりません',
    hub: { label: 'ソース', catalog: ['書籍カタログ', '書名・著者・ISBN で検索'], syosetu: ['小説家になろう', '原作を検索、中国語版を自動で対応付け'] },
    ask: { syosetu: '日本語の書名・作者・N コード（n0000aa）' },
    start: '日本語の書名で小説家になろうの原作を検索します。中国語のソースを設定していれば、中国語版と対照して読めます。',
    addShelf: 'ライブラリに追加', onShelf: 'ライブラリにあります', adding: '追加中…', added: 'ライブラリに追加しました', goRead: '読む', startRead: '第1話から読む', cancel: 'キャンセル', retry: '再試行',
    steps: ['目次を読み込む', '中国語版を探す'], findingZh: '中国語のソースで中国語版を探しています…', failedNext: '再試行できます。つながらないときは 設定 → 取得元の設定 の「接続テスト」でどの経路が使えないか確認してください。',
    zhNoneFound: '中国語のソースでこの作品の中国語版が見つかりませんでした。手動で対応付けるか、日本語だけで読めます。', similarity: n => `類似度 ${n}%`, manual: '手動で対応付け', manualHelp: '中国語のソースでこの本のページを見つけたら、リンクか番号を貼り付けてください。',
    recent: '最近読んだ作品', episodes: n => `${n} 話`, finished: '完結', ongoing: '連載中', short: '短編',
    loadingWork: '目次を読み込んでいます…', zhFound: '中国語版', zhNone: '中国語版はまだ対応付けられていません', zhOff: '中国語のソースはオフです（日本語のみ）',
    change: '変更', pick: 'これにする', candidates: '候補をクリックして対応付け：', paste: '中国語のソースの作品ページのリンクか番号を貼り付け', confirm: '対応付け', browser: '中国語のソースで検索', zhSearching: '中国語のソースで検索しています…', zhSearchNone: '中国語のソースでこの書名は見つかりませんでした。', zhSearchResults: '中国語のソースの検索結果です。クリックして対応付け：',
    jaOnly: '日本語だけ読む', unpair: '対応を解除', auto: '自動で探す', chapters: '目次', zhChapter: '中国語の章', noZhChapter: '対応する章なし', unsure: '不確か',
    edition: '注意：中国語訳の多くは書籍版で、Web 版と章や段落が一致しないことがあります。一致しない箇所は表示で区別します。',
    captcha: { kicker: '中国語版 · 認証', title: '画像の認証コードを入力', hint: '中国語版の取得元が表示する前に認証を求めています。コードはご自身で入力してください。MeguLit は送信だけを行います。',
      image: '認証コード画像', input: '認証コード', refresh: '別の画像', confirm: '送信', cancel: 'キャンセル', close: '閉じる', loading: '認証ページを開いています…', checking: '送信しています…', saving: '認証できました。中国語版の検索を続けます…',
      wrong: 'コードが違います。もう一度確認してください', invalid: 'コードは英数字だけです', blocked: '今回は画像認証ではないため、ここでは入力できません。しばらくしてからお試しください。', failed: '認証が完了しませんでした：' },
    loadingChapter: 'この話を読み込んでいます…', prev: '前の話', next: '次の話', settings: '表示設定', openJa: '原文ページ', openZh: '訳文ページ',
    stats: s => `対応 ${s.ok} 文 · 原文だけ ${s.missing} 文 · 訳だけ ${s.extra} 文`, machine: '機械翻訳',
    from: { paired: '対訳', megulit: 'API 翻訳' }, noZhSource: 'この作品はまだ中国語版と対応付けられていないため、API 翻訳のみ使えます',
    sourceMoved: name => `訳文は一作品につき一種類になり、機械翻訳で対訳を補うことはなくなりました。この作品は${name}です。✦ 辞書と翻訳の設定 → 訳文 で変更できます。`, translating: '翻訳中…', partial: '中国語のソースはこの話の冒頭しか返しませんでした。',
    zhError: '中国語版を読み込めません：', foldImage: '挿絵（クリックで表示）',
    prefs: { lang: '言語', ja: '日本語', zh: '中国語', jazh: '日中', zhja: '中日', mode: '訳文', priority: '優先', parallel: '並列',
      paired: '対訳', megulit: 'API 翻訳（設定したもの）', page: 'ページ送り', chapter: '話ごと', scroll: 'スクロール',
      foldImages: '挿絵をたたむ', indent: '字下げをそろえる', mtLight: '機械翻訳の文末に小さな点を付ける',
      keys: '← → で前後の話、1 / 2 でこの作品の訳文（対訳 / API 翻訳）を切り替え' },
  },
  en: {
    sources: 'Web novel sources', sourcesHelp: 'Read Japanese originals on Syosetu. Set up a personal connection to pair a Chinese edition with a book.',
    syosetu: 'Syosetu (syosetu.com)', syosetuHelp: 'Japanese web novel originals. Not reachable from mainland China and some regions; set an HTTP proxy below or use a system-wide proxy.',
    paired: 'Chinese source', pairedHelp: 'Use your configured Chinese source. In reading settings, choose whether to translate the whole episode via API if the paired text is incomplete.',
    enabled: 'Enabled', test: 'Test connection', testing: 'Testing…', ok: (route, ms) => `Reachable · ${route} · ${ms} ms`,
    proxyHelp: 'Only needed when Syosetu cannot be reached: enter your proxy app\'s HTTP port, e.g. http://127.0.0.1:7890, save, then use Test connection above.',
    siteHelp: 'Enter the HTTPS homepage of Syosetu, Bangumi, Open Library, or a site that supports /eapi/book/search. Add Calibre OPDS feeds under My libraries.',
    route: { proxy: 'HTTP proxy', direct: 'Direct', relay: 'MeguLit relay', mirror: 'Third-party mirror' },
    reason: { unset: 'not set', 'not-deployed': 'not available yet', 'none-approved': 'none', timeout: 'timed out', network: 'unreachable', blocked: 'refused',
      challenge: 'needs a human check', rate: 'too many requests', server: 'site error', missing: 'not found', http: 'bad response', redirect: 'redirected' },
    errors: {
      WEBNOVEL_CHAPTER_UNAVAILABLE: 'The source did not provide this chapter. The site says it may lack approval or require reading permission.',
      WEBNOVEL_UNREACHABLE: 'The source cannot be reached.', WEBNOVEL_RATE_LIMIT: 'The source says too many requests. Try again later.', WEBNOVEL_CHALLENGE: 'The source wants a human check first. MeguLit will not solve it for you.',
      WEBNOVEL_NOT_FOUND: 'The work or episode does not exist on the source.', WEBNOVEL_BAD_ID: 'That work ID or link was not recognised.', WEBNOVEL_SOURCE_DISABLED: 'This source is turned off in source settings.',
      WEBNOVEL_RESPONSE: 'The page could not be read. The site may have changed.', WEBNOVEL_ALIGN_TIMEOUT: 'This episode is too long; lining it up sentence by sentence did not finish. Try opening it again.', WEBNOVEL_INTERNAL: 'Something went wrong. Please send us the log.' },
    unreachableHint: 'No route worked. Set an HTTP proxy in Settings → Sources, or turn on a system-wide proxy, then try again.',
    title: 'Bilingual reading', go: 'Search', back: 'Back', searching: 'Searching…', empty: 'No works found',
    hub: { label: 'Sources', catalog: ['Book catalog', 'Search title, author or ISBN'], syosetu: ['Syosetu', 'Japanese originals, Chinese paired for you'] },
    ask: { syosetu: 'Japanese title, author or N-code (n0000aa)' },
    start: 'Search Syosetu by Japanese title. If you have configured a Chinese source, you can pair an edition for side-by-side reading.',
    addShelf: 'Add to library', onShelf: 'In your library', adding: 'Adding…', added: 'Added to your library', goRead: 'Read', startRead: 'Read from episode 1', cancel: 'Cancel', retry: 'Retry',
    steps: ['Read contents', 'Find Chinese edition'], findingZh: 'Looking for the Chinese edition in your Chinese source…', failedNext: 'You can retry. If it keeps failing, use Test connection in Settings → Sources to see which route is down.',
    zhNoneFound: 'No Chinese edition of this work was found in your Chinese source. Pair one by hand, or read in Japanese only.', similarity: n => `${n}% match`, manual: 'Pair by hand', manualHelp: 'Find this book in your Chinese source, then paste its page link or number here.',
    recent: 'Recently read', episodes: n => `${n} episodes`, finished: 'Finished', ongoing: 'Ongoing', short: 'Short story',
    loadingWork: 'Reading the contents…', zhFound: 'Chinese edition', zhNone: 'No Chinese edition paired yet', zhOff: 'Chinese source disabled. Showing Japanese only.',
    change: 'Change', pick: 'Use this', candidates: 'It may be one of these. Click to pair:', paste: 'Paste the book URL or ID from your Chinese source', confirm: 'Pair', browser: 'Search your Chinese source', zhSearching: 'Searching your Chinese source…', zhSearchNone: 'No matching title found.', zhSearchResults: 'Chinese source results. Click one to pair:',
    jaOnly: 'Japanese only', unpair: 'Unpair', auto: 'Find automatically', chapters: 'Contents', zhChapter: 'Chinese chapter', noZhChapter: 'No matching chapter', unsure: 'unsure',
    edition: 'Note: the Chinese text is usually the published edition, so chapters and paragraphs may not line up with the web version. Places that do not line up are marked.',
    captcha: { kicker: 'Chinese edition · Verification', title: 'Enter the code in the picture', hint: 'The source of the Chinese edition asks for a check before it shows it. You type the code yourself; MeguLit only submits it.',
      image: 'Verification code image', input: 'Code', refresh: 'New picture', confirm: 'Submit', cancel: 'Cancel', close: 'Close', loading: 'Opening the check…', checking: 'Submitting…', saving: 'Verified. Continuing to look for the Chinese edition…',
      wrong: 'That code was wrong. Look again', invalid: 'The code has only letters and digits', blocked: 'The site wants a different kind of check this time, which cannot be done here. Try again later.', failed: 'The check did not finish: ' },
    loadingChapter: 'Loading this episode…', prev: 'Previous', next: 'Next', settings: 'Reading settings', openJa: 'Original page', openZh: 'Translation page',
    stats: s => `${s.ok} sentences matched · ${s.missing} only in the original · ${s.extra} only in the translation`, machine: 'Machine translation',
    from: { paired: 'Paired translation', megulit: 'API translation' }, noZhSource: 'This book has no paired Chinese edition yet, so only API translation is available',
    sourceMoved: name => `Each book now uses one translation source; machine translation no longer fills gaps in the paired edition. This book uses ${name}. Change it under ✦ Lookup & translation → Translation text.`, translating: 'Translating…', partial: 'Only the first few paragraphs of this episode were available.',
    zhError: 'Chinese edition not loaded: ', foldImage: 'Illustration (click to show)',
    prefs: { lang: 'Language', ja: 'Japanese', zh: 'Chinese', jazh: 'JA + ZH', zhja: 'ZH + JA', mode: 'Translations', priority: 'Preferred', parallel: 'Side by side',
      paired: 'Paired translation', megulit: 'API translation (yours)', page: 'Paging', chapter: 'By episode', scroll: 'Scroll',
      foldImages: 'Fold illustrations', indent: 'Even indentation', mtLight: 'Small dot after machine-translated sentences',
      keys: '← → previous / next episode, 1 / 2 switch this book between the paired translation and API translation' },
  },
};
export const webMessages = locale => messages[locale] || messages.zh;

/* 网文作品的封面：来源本身不给封面，借 Bangumi 上同一部作品的（services/novel/online.cjs workCoverUrl）。
   按作品记住结果，搜索结果、发现页的图书目录和作品页共用，重画时不再请求；没配上就是 ''，留书名卡。 */
const workCovers = new Map();
const shownCovers = new Map();
export function workCover(api, item) {
  const key = item.source + ':' + item.id;
  if (!workCovers.has(key)) {
    workCovers.set(key, api('novel_source_cover', { source: item.source, title: item.title, author: item.author || '' }).then(result => {
      const data = /^data:image\/(?:jpeg|png|webp|gif);base64,/.test(result?.data || '') ? result.data : '';
      shownCovers.set(key, data);
      return data;
    }, () => { workCovers.delete(key); return ''; }));
  }
  return workCovers.get(key);
}
/* 已经拿到的封面直接画成图，作品页重画时不闪回书名卡 */
const coverHtml = (item, plainCover, esc, classes) => shownCovers.get(item.source + ':' + item.id)
  ? `<img src="${esc(shownCovers.get(item.source + ':' + item.id))}" alt="">` : plainCover(item, esc, classes);

/* 封面位：先是书名卡，进了视口再要封面，拿到后换成图 */
function showWorkCovers(host, api, items) {
  const slots = host.querySelectorAll('[data-nw-cover]');
  if (!slots.length) return;
  const watch = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const slot = entry.target;
      watch.unobserve(slot);
      workCover(api, items[Number(slot.dataset.nwCover)]).then(data => {
        if (!data || !slot.isConnected) return;
        const image = new Image();
        image.alt = '';
        image.src = data;
        return image.decode().then(() => { if (slot.isConnected) slot.replaceChildren(image); });
      }).catch(() => {});
    }
  });
  slots.forEach(slot => watch.observe(slot));
}

export function pairedEdition(work, w, locale) {
  if (isImported(work)) return [importMessages(locale).imported, work.zh.title].join(' · ');
  if (work?.zh) return [w.paired, work.zh.title].join(' · ');
  if (work?.zhDisabled) return w.zhOff;
  if (work?.zhError || work?.error) return w.zhError + explain(w, work.zhError || work);
  return work?.pairing ? w.findingZh : w.zhNone;
}

const STYLE = `
.nw-source{align-items:flex-start}.nw-source-text{flex:1;min-width:0}.nw-source-text .ns-help{margin:4px 0 0;color:var(--muted)}
.nw-source-actions{display:flex;align-items:center;gap:12px;flex-shrink:0}.nw-source-actions label{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12px}
.nw-status{margin:6px 0 0;font-size:12px;line-height:1.7;color:var(--muted);white-space:pre-line}
.nw-field{display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:4px;min-width:0;flex:1}.nw-field .ns-help{color:var(--muted)}.nw-status[data-state=ok]{color:#8fd1b4}.nw-status[data-state=fail]{color:var(--accent-light)}
.nw-hint{margin:-6px 0 14px;font-size:12px;line-height:1.7;color:var(--muted)}
.nw-page{max-width:980px;margin:0 auto;padding:4px 4px 48px}
.nw-back{display:inline-flex;align-items:center;gap:6px;color:var(--muted);padding:6px 10px;border-radius:10px;background:var(--surface);flex-shrink:0}.nw-back:hover{color:var(--text)}
.nw-list{display:grid;gap:8px;margin:0 0 20px;padding:0;list-style:none}.nw-item{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px 12px;background:var(--surface);border-radius:14px;padding:0 16px 0 0;color:var(--text)}
.nw-item:hover{background:var(--surface-hover)}.nw-item-open{flex:1 1 280px;min-width:0;text-align:left;padding:14px 16px;border-radius:14px;color:inherit;display:flex;gap:14px;align-items:flex-start}.nw-item-text{flex:1;min-width:0}
.nw-item b{display:block;font-weight:600;font-family:var(--t-serif,serif);font-size:15px;overflow-wrap:anywhere}.nw-item small{display:block;color:var(--muted);margin-top:4px;line-height:1.6;overflow-wrap:anywhere}
.nw-shelf{flex-shrink:0;white-space:nowrap}.nw-item .nw-shelf{margin:10px 0}.nw-shelf[data-on]{border-color:#c9a24a66;color:#d8bd78}
.nw-muted{color:var(--muted);font-size:12px;line-height:1.8}.nw-error{color:var(--accent-light);font-size:13px;line-height:1.8;white-space:pre-line}
.nw-api-notice{margin:0 0 1.2em;padding:.7em 1em;border-radius:14px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);font-size:.82em;line-height:1.7;text-indent:0}
.nw-api-notice .nw-link{font-size:inherit}
.nw-retry{margin:0;text-indent:0}.nw-retry button{display:inline-flex;align-items:center;gap:.45em;padding:.1em .7em;border:0;border-radius:99px;background:color-mix(in srgb,currentColor 6%,transparent);color:inherit;opacity:.62;font:inherit;font-size:.72em;cursor:pointer}
.nw-retry button::before{content:'';inline-size:.5em;block-size:.5em;border-radius:50%;background:#d08a3a}.nw-retry button:hover{opacity:.9}
`;
function ensureStyle() {
  if (document.querySelector('style[data-novel-web]')) return;
  const style = document.createElement('style');
  style.dataset.novelWeb = '';
  style.textContent = STYLE;
  document.head.append(style);
}

function loadPrefs() {
  try {
    const read = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    const saved = read && typeof read === 'object' ? read : {};
    const prefs = { ...DEFAULTS, ...saved };
    if (!['ja', 'zh', 'jazh', 'zhja'].includes(prefs.lang)) prefs.lang = DEFAULTS.lang;
    if (!['priority', 'parallel'].includes(prefs.mode)) prefs.mode = DEFAULTS.mode;
    cleanBookPrefs(cleanSource(prefs, saved), saved);
    /* 旧版的混排设置迁过来就存一次，旧键不再留着 */
    if ('translators' in saved || 'fill' in saved || 'showSource' in saved) savePrefs(prefs);
    return prefs;
  } catch { return cleanBookPrefs(cleanSource({ ...DEFAULTS })); }
}
const savePrefs = prefs => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 隐私模式 */ } };
function readRecent() { try { const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(list) ? list.slice(0, 8) : []; } catch { return []; } }
function remember(item) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([item, ...readRecent().filter(entry => entry.id !== item.id)].slice(0, 8))); } catch { /* 隐私模式 */ }
}

/* 出错说明：错误码 + 每条线路的结果 */
export function explain(w, result) {
  const base = w.errors[result?.error] || w.errors.WEBNOVEL_UNREACHABLE;
  const attempts = (result?.attempts || []).map(entry => `${w.route[entry.route] || entry.route}：${w.reason[entry.reason] || entry.reason}`);
  const unreachable = result?.error === 'WEBNOVEL_UNREACHABLE' && attempts.length;
  return [base, attempts.join(' · '), unreachable ? w.unreachableHint : ''].filter(Boolean).join('\n');
}

/* ---------------- 来源设置 ---------------- */

export async function mountWebSourceSettings(host, { api, locale, esc, toast }) {
  ensureStyle();
  const w = webMessages(locale);
  host.innerHTML = `<form class="ns-card" data-web-sources>
      <h3 class="ns-card-title">${esc(w.sources)}</h3>
      <p class="nw-hint">${esc(w.sourcesHelp)}</p>
      ${['syosetu', PAIRED].map(id => `<div class="ns-row nw-source" data-source="${id}"${id === PAIRED ? ' hidden' : ''}>
        <span class="nw-badge" aria-hidden="true">${esc([...w[id]][0])}</span>
        <div class="nw-source-text"><span class="ns-label">${esc(w[id])}</span>
          <p class="ns-help">${esc(w[id + 'Help'])}</p><div class="nw-chips" data-chips></div><p class="nw-status" data-status role="status"></p></div>
        <div class="nw-source-actions"><label>${esc(w.enabled)}<input type="checkbox" class="switch" name="${id}" checked></label>
          <button type="button" class="secondary" data-test="${id}">${esc(w.test)}</button></div>
      </div>`).join('')}
    </form>`;
  const form = host.querySelector('[data-web-sources]');
  const statusOf = id => form.querySelector(`[data-source="${id}"] [data-status]`);
  /* 中文那一行是配对来源（服务端给的 id 由本机组件定），没有配对来源时不显示 */
  const row = source => source.id === 'syosetu' ? 'syosetu' : PAIRED;
  let paired = '';
  const realId = id => id === PAIRED ? paired : id;
  const show = state => {
    for (const source of state.sources || []) {
      if (row(source) === PAIRED) { paired = source.id; form.querySelector(`[data-source="${PAIRED}"]`).hidden = false; }
      form.elements[row(source)].checked = source.enabled;
      const chips = form.querySelector(`[data-source="${row(source)}"] [data-chips]`);
      chips.replaceChildren(...source.routes.map(route => {
        const chip = document.createElement('span');
        chip.className = 'nw-chip';
        chip.dataset.ok = route.state === 'ready' ? '1' : '0';
        chip.textContent = route.state === 'ready' ? w.route[route.name] : `${w.route[route.name]} · ${w.reason[route.state] || route.state}`;
        return chip;
      }));
    }
  };
  form.onchange = async event => {
    if (event.target.type !== 'checkbox') return;
    try { show(await api('novel_web_config', { operation: 'save', enabled: { [realId(event.target.name)]: event.target.checked } })); }
    catch { toast(w.errors.WEBNOVEL_INTERNAL); }
  };
  form.onclick = async event => {
    const button = event.target.closest('[data-test]');
    if (!button) return;
    const id = button.dataset.test;
    const status = statusOf(id);
    button.disabled = true;
    status.dataset.state = 'busy';
    status.textContent = w.testing;
    try {
      const result = await api('novel_web_test', { source: realId(id) });
      status.dataset.state = result.ok ? 'ok' : 'fail';
      status.textContent = result.ok ? w.ok(w.route[result.route] || result.route, result.ms) : explain(w, result);
    } catch {
      status.dataset.state = 'fail';
      status.textContent = w.errors.WEBNOVEL_INTERNAL;
    } finally { button.disabled = false; }
  };
  try { show(await api('novel_web_config', { operation: 'get' })); } catch { /* 旧服务端：不显示状态 */ }
}

/* ---------------- 网文页 ---------------- */

/* 挂在书架「发现」里：来源和搜索框由发现页给（web/novel-page.js），这里画成为小说家吧的搜索结果、作品页和对照阅读。
   中文版不单独搜：打开作品时自动到配对来源找（services/novel/webnovel 的 counterpart），找不到再手动配对。 */
/* plainCover：书架的无封面书脊（web/novel-shelf.js），由书架页传进来；这里不直接引那个模块，服务端测试也要能加载本文件 */
/* invoke：桌面端命令，配对来源要验证码、取整章时用（source_verify） */
export function mountWebNovel(host, { api, invoke, locale = 'zh', esc, toast, onView, onShelfChange, onOpenBook, lookup, plainCover, openSettings }) {
  ensureStyle();
  const w = webMessages(locale);
  const prefs = loadPrefs();
  let alive = true;
  let view = 'home';
  let work = null;
  let reading = null;
  let request = 0;
  /* 作品这一层的请求（读目录、找中文版）：只在换作品、回到搜索、换来源时作废；读章节、翻话不影响它 */
  let workRequest = 0;
  /* 搜索结果留着：从作品页返回还在。{ note } | { error } | { items } */
  let results = null;
  /* 配对面板里在配对来源搜的结果：{ busy } / { items } / { error }，换作品时清空 */
  let zhSearch = null;
  /* 从书架上的书直接进来时，作品页的「返回」回到那本书 */
  let leaveWork = null;
  /* 已在书架的作品：来源作品号 → 书架书号 */
  const shelved = new Map();
  const translations = new WeakMap();
  const checkedOffline = new WeakSet();
  const translating = new WeakSet();
  /* 这个阅读页的号：服务按它把「又要了一话」时前一话没算完的对齐停掉，阅读页关掉时也停掉（novel_web_cancel） */
  const reader = 'nw-' + Math.random().toString(36).slice(2, 12);
  const stopReading = () => api('novel_web_cancel', { reader }).catch(() => {});
  const sourceWords = sourceText[locale] || sourceText.zh;
  /* 服务端说没配翻译 API 之前先按配了算（novel_translate 回 NOVEL_TRANSLATION_API_NOT_CONFIGURED 再改） */
  let apiConfigured = true;
  /* 翻译 API 拒绝了请求（密钥无效 / 余额不足，apiRefusal）：'key' | 'balance'。和没配一样不再送 API，提示写清原因 */
  let apiRefused = '';
  const apiUsable = () => apiConfigured && !apiRefused;
  const bookOf = () => ({ source: 'syosetu', work: String(work.ja.id).toLowerCase() });
  const heroWork = item => ({ source: 'syosetu', id: item.id, title: item.title, author: item.author });
  const back = label => `<button type="button" class="nw-back" data-nw-back>‹ ${esc(label || w.back)}</button>`;
  /* 阅读页挂在 body 上（和文库阅读器一样按视口铺满），离开阅读就拆掉 */
  let book = null;
  const show = next => {
    if (next !== 'read' && book) { endObserver?.disconnect(); book.destroy(); book = null; stopReading(); }
    view = next;
    onView?.(next);
  };
  /* 搜索结果里的按钮保持原样（结果页会被书架顶部的统一搜索取代）；作品页头部的是毛玻璃版 */
  const shelfButton = id => `<button type="button" class="nv-ghost nw-shelf" data-nw-shelf="${esc(id)}" ${shelved.has(id) ? 'data-on' : ''}>${esc(shelved.has(id) ? w.onShelf : w.addShelf)}</button>`;
  const heroShelfButton = id => shelved.has(id)
    ? `<button type="button" class="nv-glass-cta nv-glass-quiet nw-shelf" data-nw-shelf="${esc(id)}" data-on>${esc(w.onShelf)} · ${esc(w.goRead)}</button>`
    : `<button type="button" class="nv-glass-cta nv-glass-quiet nw-shelf" data-nw-shelf="${esc(id)}">${esc(w.addShelf)}</button>`;

  function home() {
    show('home');
    lookupHost.capsule(false);
    const recent = !results ? readRecent() : [];
    host.innerHTML = `<div class="nw-page">
      <div data-nw-results>${resultsHtml()}</div>
      ${recent.length ? `<p class="nw-muted">${esc(w.recent)}</p><ul class="nw-list">${recent.map(item => `<li class="nw-item"><button type="button" class="nw-item-open" data-nw-work="${esc(item.id)}"><span class="nw-item-text"><b>${esc(item.title)}</b><small>${esc(item.author || '')}</small></span></button></li>`).join('')}</ul>` : ''}
      <p class="nw-muted">${esc(w.edition)}</p>
    </div>`;
    if (results?.items) showWorkCovers(host, api, results.items);
  }
  const resultsHtml = () => !results ? `<p class="nw-muted">${esc(w.start)}</p>`
    : results.note ? `<p class="nw-muted">${esc(results.note)}</p>` : results.error ? `<p class="nw-error">${esc(results.error)}</p>` : resultList(results.items);
  const resultList = items => items.length ? `<ul class="nw-list">${items.map((item, i) => `<li class="nw-item"><button type="button" class="nw-item-open" data-nw-work="${esc(item.id)}">
      <span class="nw-item-cover" data-nw-cover="${i}">${coverHtml(item, plainCover, esc)}</span><span class="nw-item-text"><b>${esc(item.title)}</b><small>${esc([item.author, item.short ? w.short : w.episodes(item.episodes), item.finished === true ? w.finished : item.finished === false ? w.ongoing : ''].filter(Boolean).join(' · '))}</small>
      ${item.intro ? `<small>${esc(item.intro.slice(0, 120))}</small>` : ''}</span></button>${shelfButton(item.id)}</li>`).join('')}</ul>` : `<p class="nw-muted">${esc(w.empty)}</p>`;

  /* 配对面板里在配对来源搜：书架自己搜、自己列结果（点一个就配对），不开网页；对方要验证码就弹验证码小窗，填完再搜一次 */
  async function searchZh() {
    const id = work.ja.id;
    const keyword = new URL(work.searchUrl).searchParams.get('searchkey') || work.ja.title;
    const source = await pairedSource(api);
    const ask = () => api('novel_web_search', { source, keyword, native: true }).catch(() => ({ items: [], error: 'WEBNOVEL_INTERNAL' }));
    /* 只换配对卡，作品页不重画（不跳回页首） */
    const repaint = () => { const panel = host.querySelector('section.nw-pair'); if (view === 'work' && panel) panel.outerHTML = pairPanel(); };
    zhSearch = { busy: true };
    repaint();
    let result = await ask();
    if (result.error && await verified(result)) result = await ask();
    if (!alive || work?.ja.id !== id) return;
    zhSearch = result.error ? { error: explain(w, result) } : { items: result.items };
    repaint();
  }
  /* 导入汉化（novel-web-import.js）：配对卡上的入口、每话对不对得上的标记、检查全部 */
  const importer = createImporter({ api, invoke, locale, esc, toast, alive: () => alive, work: () => work, host: () => host,
    note: index => tocNote(index), onChanged: () => refreshWork() });
  /* 配对变了（导入 / 移除汉化）：重新取作品，人留在原来的页面上 */
  async function refreshWork() {
    const id = work.ja.id;
    const full = await api('novel_web_work', { id }).catch(() => null);
    if (!alive || !full || full.error || work?.ja.id !== id) return;
    work = full;
    /* 汉化换了，请求一样、内容不一样：取过的都不算数。正在读的话原地重补中文（停在原处、淡入），不重新打开 */
    fetched.clear();
    if (view === 'read' && reading && book) { for (const part of reading.parts) { part.zh = part.want = null; fillZh(part); } book.chrome(); }
    else if (view === 'work') paintWork();
  }
  /* 配对来源回了验证页：弹验证码小窗，用户填完返回 true，调用方重试一次 */
  const verified = failure => Boolean(invoke && isChallenge(failure)) && solveChallenge({ api, invoke, esc, w, failure });

  async function searchFor(keyword) {
    const ticket = ++request;
    ++workRequest;
    leaveWork = null;
    results = { note: w.searching };
    home();
    const result = await api('novel_web_search', { keyword, source: 'syosetu' }).catch(() => ({ error: 'WEBNOVEL_INTERNAL', items: [] }));
    if (!alive || ticket !== request) return;
    for (const item of result.items) if (item.shelfId) shelved.set(item.id, item.shelfId);
    results = result.error ? { error: explain(w, result) } : { items: result.items };
    if (view === 'home') home();
  }

  /* 加进书架：按钮原地变成「已在书架」，作品页头部的按钮亮一下，不另弹提示 */
  async function addToShelf(id, button) {
    button.disabled = true;
    button.textContent = w.adding;
    try {
      const { bookId } = await api('novel_web_shelf', { id });
      if (!alive) return;
      shelved.set(id, bookId);
      onShelfChange?.();
      if (view === 'read' && work?.ja.id === id) saveProgress(reading.index);
    } catch (error) {
      if (alive) toast(w.errors[error.message] || w.errors.WEBNOVEL_INTERNAL);
    }
    if (!alive) return;
    /* 阅读页加完就收起按钮，别处换成「已在书架」（点了去书架上的这本书） */
    book?.chrome();
    for (const shown of host.querySelectorAll('[data-nw-shelf]')) {
      if (view === 'read' && shelved.has(id)) shown.remove();
      else shown.outerHTML = shown.closest('.nw-hero') ? heroShelfButton(shown.dataset.nwShelf) : shelfButton(shown.dataset.nwShelf);
    }
    host.querySelector('.nw-hero [data-nw-shelf]')?.setAttribute('data-just', '');
  }

  /* 书架上的进度按话记：读到第几话 / 共几话 */
  function saveProgress(index) {
    const bookId = shelved.get(work.ja.id);
    if (!bookId) return;
    api('novel_progress_save', { id: bookId, chapterIdx: index, percent: (index + 1) / work.ja.chapters.length })
      .then(() => onShelfChange?.(), () => {});
  }

  /* 等待页：书名先显示，两步的进度（读目录 → 找中文版）是真的两次请求；读完目录就画作品页，中文版在配对卡里接着找 */
  function loadingHtml(known, step, error) {
    const steps = w.steps.map((label, i) => `<li data-state="${error && i === step ? 'failed' : i < step ? 'done' : i === step ? 'active' : 'wait'}">${esc(label)}</li>`).join('');
    return `<div class="nw-page nw-work">
      <div class="nw-hero">
        <div class="nw-hero-cover" data-nw-cover="0">${known?.title ? coverHtml(heroWork(known), plainCover, esc, 'nw-card-cover') : '<span class="nw-skeleton nw-skeleton-cover"></span>'}</div>
        <div class="nw-hero-text">${back()}
          ${known?.title ? `<h1>${esc(known.title)}</h1>` : '<span class="nw-skeleton nw-skeleton-title"></span>'}
          ${known?.author ? `<p class="nw-muted">${esc(known.author)}</p>` : '<span class="nw-skeleton nw-skeleton-line"></span>'}
          <ol class="nw-steps" aria-label="${esc(w.loadingWork)}">${steps}</ol>
          ${error ? `<p class="nw-error">${esc(error)}</p><p class="nw-muted">${esc(w.failedNext)}</p>
            <div class="nw-row-actions"><button type="button" class="nv-glass-cta" data-nw-retry>${esc(w.retry)}</button></div>`
            : `<p class="nw-busy" role="status"><span class="nw-spinner" aria-hidden="true"></span>${esc(w.loadingWork)}</p>
            <div class="nw-row-actions"><button type="button" class="nv-glass-cta nv-glass-quiet" data-nw-back>${esc(w.cancel)}</button></div>`}
        </div>
      </div>
      ${error ? '' : `<ul class="nw-toc nw-toc-skeleton" aria-hidden="true">${'<li><span class="nw-skeleton nw-skeleton-line"></span></li>'.repeat(8)}</ul>`}
    </div>`;
  }

  async function openWork(id, { chapter, leave = null, known } = {}) {
    ++request;
    if (work?.ja.id !== id) zhSearch = null;
    const ticket = ++workRequest;
    const current = () => alive && ticket === workRequest;
    leaveWork = leave;
    show('work');
    lookupHost.capsule(false);
    known ||= (results?.items || []).find(item => item.id === id) || readRecent().find(item => item.id === id);
    host.innerHTML = loadingHtml(known, 0);
    if (known?.title) showWorkCovers(host, api, [heroWork(known)]);
    const failed = (result, step) => {
      host.innerHTML = loadingHtml(known, step, explain(w, result));
      host.querySelector('[data-nw-retry]').onclick = () => openWork(id, { chapter, leave, known });
    };
    /* 先拿马上能给的：读过的书是上一次的目录和配对（服务端 cache/novel-web-work），没读过的是目录第一页。
       拿到就画（书架上接着读的直接进那一话），完整的目录和中文版在后台取，回来只在有变化时重画 */
    const first = await api('novel_web_work', { id, pair: false }).catch(() => ({ error: 'WEBNOVEL_INTERNAL' }));
    if (!current()) return;
    if (first.error) { failed(first, 0); return; }
    work = first;
    if (first.shelfId) shelved.set(first.ja.id, first.shelfId);
    remember({ id: first.ja.id, title: first.ja.title, author: first.ja.author, episodes: first.ja.chapters.length });
    let waiting = Number.isInteger(chapter);
    if (waiting && work.ja.chapters[chapter]) { waiting = false; openChapter(chapter); }
    else paintWork();
    if (!first.pairing && !first.refresh) return;
    let full = await api('novel_web_work', { id }).catch(() => ({ error: 'WEBNOVEL_INTERNAL' }));
    if (!current()) return;
    if (await verified(full.zhError)) {
      if (!current()) return;
      full = await api('novel_web_work', { id }).catch(() => ({ error: 'WEBNOVEL_INTERNAL' }));
      if (!current()) return;
    }
    /* 刷新失败（离线）时上一次的结果照样能读；第一次就失败的，配对卡显示原因 */
    if (full.error && first.refresh) return;
    const before = workShape(work);
    work = full.error ? { ...first, pairing: false, zhError: full } : full;
    if (full.shelfId) shelved.set(work.ja.id, full.shelfId);
    /* 等中文版时用户可能已经点进某一话读了：正在读的话在后台补上中文，不重新读、不挡住正文 */
    if (view === 'read' && reading) { for (const part of reading.parts) fillZh(part); book?.chrome(); }
    else if (view === 'work' && waiting && work.ja.chapters[chapter]) openChapter(chapter);
    else if (view === 'work' && workShape(work) !== before) paintWork();
  }
  /* 作品页画出来的样子取决于这些：一样就不重画（不跳回页首） */
  const workShape = value => JSON.stringify([value.ja.chapters.length, value.ja.title, value.zh?.id, value.zh?.chapters.length,
    value.chapters?.map(entry => [entry.zh, entry.sure]), value.candidates?.map(item => item.id), Boolean(value.pairing), value.zhError?.error, value.zhDisabled]);

  /* 配对卡：配上了写中文版书名和「更换」；没配上时候选做成可点的小卡（书名、作者、相似度，最像的在前，书名和作者都对不上的不列）；
     手动贴链接收进「手动配对」；「只读日文」是次要选项 */
  function pairPanel() {
    if (work.pairing) return `<section class="nw-pair" aria-busy="true"><p class="nw-busy" role="status"><span class="nw-spinner" aria-hidden="true"></span>${esc(w.findingZh)}</p></section>`;
    if (isImported(work)) return importer.panel();
    if (work.zhDisabled) return `<section class="nw-pair"><p class="nw-muted">${esc(w.zhOff)}</p>${importer.entry()}</section>`;
    if (work.zh) {
      return `<section class="nw-pair" data-paired><span class="nw-chip" data-tone="gold">${esc(w.zhFound)}</span>
        <div class="nw-pair-title"><b>${esc(work.zh.title)}</b><small>${esc([work.zh.author, w.episodes(work.zh.chapters.filter(entry => !entry.extra).length)].filter(Boolean).join(' · '))}</small></div>
        <button type="button" class="nv-glass-cta nv-glass-quiet" data-nw-change>${esc(w.change)}</button>${importer.entry()}</section>`;
    }
    const candidates = (work.candidates || []).filter(item => item.match.score > 0.25 && item.match.title >= 0.3)
      .sort((a, b) => b.match.score - a.match.score);
    return `<section class="nw-pair" data-unpaired>
      <p class="nw-pair-head">${esc(work.zhError ? w.zhError + explain(w, work.zhError) : candidates.length ? w.zhNone : w.zhNoneFound)}</p>
      ${candidates.length ? `<p class="nw-muted">${esc(w.candidates)}</p><div class="nw-candidates">${candidates.map(item =>
        `<button type="button" class="nw-candidate" data-nw-pick="${esc(item.id)}">${plainCover({ title: item.title }, esc, 'nw-candidate-cover')}
          <span><b>${esc(item.title)}</b><small>${esc(item.author || work.ja.author || '')}</small>
          <span class="nw-chip" ${item.match.sure ? 'data-tone="gold"' : ''}>${esc(w.similarity(Math.round(item.match.score * 100)))}</span></span></button>`).join('')}</div>` : ''}
      <details class="nw-manual" ${zhSearch ? "open" : ""}><summary>${esc(w.manual)}</summary>
        <p class="nw-muted">${esc(w.manualHelp)}</p>
        <form class="nw-pair-row" data-nw-paste><input name="zh" autocomplete="off" spellcheck="false" placeholder="${esc(w.paste)}" aria-label="${esc(w.paste)}">
          <button class="nv-glass-cta nv-glass-quiet">${esc(w.confirm)}</button>
          ${work.searchUrl ? `<button type="button" class="nw-link" data-nw-browser ${zhSearch?.busy ? 'disabled' : ''}>${esc(w.browser)}</button>` : ''}</form>
        ${zhSearchHtml()}
      </details>
      ${importer.entry()}
      <div class="nw-pair-foot">${work.manual ? `<button type="button" class="nw-link" data-nw-auto>${esc(w.auto)}</button>` : `<button type="button" class="nw-link" data-nw-jaonly>${esc(w.jaOnly)}</button>`}</div>
    </section>`;
  }

  function zhSearchHtml() {
    if (!zhSearch) return '';
    if (zhSearch.busy) return `<p class="nw-busy" role="status"><span class="nw-spinner" aria-hidden="true"></span>${esc(w.zhSearching)}</p>`;
    if (zhSearch.error) return `<p class="nw-error">${esc(zhSearch.error)}</p>`;
    if (!zhSearch.items.length) return `<p class="nw-muted">${esc(w.zhSearchNone)}</p>`;
    return `<p class="nw-muted">${esc(w.zhSearchResults)}</p><div class="nw-candidates">${zhSearch.items.map(item =>
      `<button type="button" class="nw-candidate" data-nw-pick="${esc(item.id)}">${plainCover({ title: item.title }, esc, 'nw-candidate-cover')}
        <span><b>${esc(item.title)}</b><small>${esc(item.intro || '')}</small></span></button>`).join('')}</div>`;
  }

  /* 目录里一话右边那一格：配上的汉化话名、「不确定」，以及这一话逐句对上了没有（读过或检查过才有） */
  function tocNote(index) {
    const match = work.chapters?.[index];
    const zh = match && match.zh !== null && work.zh ? work.zh.chapters[match.zh] : null;
    if (!work.zh) return '';
    /* 话名没把握、但正文逐句对上了的，就不再写「不确定」 */
    const sure = match?.sure || work.judged?.[work.ja.chapters[index].id] === true;
    return (zh ? `<span>${esc(zh.title)}</span>${sure ? '' : `<span class="nw-chip">${esc(w.unsure)}</span>`}` : `<span class="nw-none">—</span>`) + importer.mark(index);
  }

  function paintWork() {
    show('work');
    lookupHost.capsule(false);
    let volume = null;
    const rows = work.ja.chapters.map((chapter, index) => {
      const head = chapter.volume && chapter.volume !== volume ? `<li class="nw-vol">${esc(chapter.volume)}</li>` : '';
      volume = chapter.volume;
      return `${head}<li><button type="button" data-nw-read="${index}"><span class="nw-toc-ja">${esc(chapter.title)}</span><span class="nw-toc-zh">${tocNote(index)}</span></button></li>`;
    }).join('');
    const episodes = work.ja.chapters.length;
    host.innerHTML = `<div class="nw-page nw-work">
      <div class="nw-hero">
        <div class="nw-hero-cover" data-nw-cover="0">${coverHtml(heroWork(work.ja), plainCover, esc, 'nw-card-cover')}</div>
        <div class="nw-hero-text">${back()}
          <h1>${esc(work.ja.title)}</h1>
          <p class="nw-muted">${esc(work.ja.author)}</p>
          <span class="nw-chips"><span class="nw-chip">${esc(w.episodes(episodes))}</span><span class="nw-chip">${esc(w.hub.syosetu[0])}</span></span>
          <div class="nw-row-actions"><button type="button" class="nv-glass-cta" data-nw-read="0">${esc(w.startRead)}</button>${heroShelfButton(work.ja.id)}</div>
        </div>
      </div>
      ${pairPanel()}
      <h3 class="nw-section">${esc(w.chapters)} · ${esc(w.episodes(episodes))}</h3>
      <ul class="nw-toc" data-paired="${work.zh ? 'yes' : 'no'}">${rows}</ul>
    </div>`;
    showWorkCovers(host, api, [heroWork(work.ja)]);
  }

  async function savePair(payload) {
    try {
      await api('novel_web_pair', { id: work.ja.id, ...payload });
      await openWork(work.ja.id, { known: work.ja });
    } catch (error) { toast(w.errors[error.message] || w.errors.WEBNOVEL_BAD_ID); }
  }

  /* ---------------- 对照阅读 ---------------- */

  /* 一话分三步到：原文（plain：作者注音，还没分词）→ 分好词的原文（ja：注音、点读）→ 带中文版的完整一话（full）。
     手上先有哪一步就先画哪一步，后面的回来再原地换上（一话四五百段分词要 3～4 秒，配对来源同站常是几秒一页） */
  const stageOf = result => result.only ? (result.plain ? 1 : 2) : 3;
  function chapterParams(index, stage) {
    const chapter = work.ja.chapters[index];
    if (!chapter) return null;
    const base = { id: work.ja.id, chapter: chapter.id };
    if (stage === 'plain') return { ...base, only: 'ja', tokens: false };
    if (stage === 'ja') return { ...base, only: 'ja' };
    const match = work.chapters?.[index];
    const zhChapter = work.zh && match && match.zh !== null ? work.zh.chapters[match.zh] : null;
    if (!work.zh || !(zhChapter || match?.candidates?.length || wholeBook(index))) return null;
    return { ...base, zh: work.zh.id, candidates: match?.candidates,
      zhChapter: zhChapter?.id || undefined, zhIndex: zhChapter && !zhChapter.id ? match.zh : undefined };
  }
  /* 导入的汉化整本在本机：话名没配上的话也问，服务按正文在整本里找（用户说过「这一话没有汉化」的除外） */
  const wholeBook = index => isImported(work) && !(work.chapters?.[index]?.manual && work.chapters[index].zh === null);
  /* 取过、正在取的话（包括预取的前后话）：同样的请求只发一次。取失败的不留。
     reader（这个阅读页的号）：只给正在读的这一话的中文版请求——服务按它停掉前一话没算完的对齐（#2073）；
     原文、分词、预取的请求不带，免得互相停掉。它不算在「同样的请求」里 */
  const fetched = new Map();
  function fetchChapter(params, { fresh = false, current = false } = {}) {
    const key = JSON.stringify(params);
    if (fresh || !fetched.has(key)) {
      const promise = api('novel_web_chapter', current ? { reader, ...params } : params).catch(() => ({ error: 'WEBNOVEL_INTERNAL' }));
      fetched.set(key, promise);
      promise.then(result => { if (result.error && fetched.get(key) === promise) fetched.delete(key); });
      for (const old of [...fetched.keys()].slice(0, Math.max(0, fetched.size - 12))) fetched.delete(old);
    }
    return fetched.get(key);
  }
  /* 已经回来了的才算（还在路上的不等） */
  async function readyChapter(params) {
    const key = params && JSON.stringify(params);
    if (!key || !fetched.has(key)) return null;
    const result = await Promise.race([fetched.get(key), Promise.resolve(null)]);
    return result && !result.error ? result : null;
  }
  /* 读当前话时把下一话（分好词的原文、中文版、插图）、上一话（原文）先取好：翻页时不用等 */
  function prefetch(index) {
    if (work.ja.chapters[index + 1]) fetchChapter(chapterParams(index + 1, 'ja'));
    if (work.ja.chapters[index - 1]) fetchChapter(chapterParams(index - 1, 'plain'));
    const full = chapterParams(index + 1, 'full');
    if (full) fetchChapter(full).then(result => { if (alive && !result.error) localPictures(result); });
  }

  async function openChapter(index, { append = false, at } = {}) {
    const chapter = work.ja.chapters[index];
    if (!chapter) return;
    const ticket = ++request;
    const current = () => alive && ticket === request && view === 'read' && book;
    if (!append) {
      show('read');
      /* 下一话还在路上时连续翻页不再发第二次请求（onEdge 看 loading） */
      reading = { index, parts: [], loading: true };
      lookupHost.capsule(false);
      /* 不挂胶囊了，阅读页一打开就让服务备好语音引擎（原来跟着胶囊显示才做） */
      lookupHost.warm();
      ensureBook();
      book.loading(true);
      book.chrome();
    } else reading.loading = true;
    const full = chapterParams(index, 'full');
    const result = await readyChapter(full) || await readyChapter(chapterParams(index, 'ja')) || await fetchChapter(chapterParams(index, 'plain'));
    if (!current()) return;
    /* 插图取回来再排（书本模式要按图的宽高决定整页还是跨页） */
    await localPictures(result);
    if (!current()) return;
    reading.loading = false;
    /* 原文排出来提示就撤掉；注音、中文版、补译、插图后补都不再用这个提示 */
    book.loading(false);
    if (result.error) {
      if (!append) book.setContent(`<p class="nw-error">${esc(explain(w, result))}</p>`);
      return;
    }
    /* zh：已经换上的中文版请求（'' 是这一话没有中文版，null 是还没有）。
       预取的完整结果里还要验证码、还要隐藏窗口取整章的，交给 fillZh 接着做 */
    const part = { index, result, zh: stageOf(result) === 3 && !result.browser?.length && !result.zhError ? JSON.stringify(full) : full ? null : '' };
    if (part.zh) applyZh(index, result);
    reading.parts.push(part);
    reading.index = index;
    const html = chapterHtml(index, result, settled(part));
    shown = null;
    const saved = at ?? savedPlace(index, html);
    /* 注音、中文版补上前没翻过页：补上后回到记下的那一处（原文版面里那一处的字偏移可能落在译文里，按原记录） */
    if (saved?.place) part.place = saved.place;
    if (append) await book.appendContent(html);
    else {
      const target = saved?.place ? { ord: saved.ord, offset: saved.offset } : saved;
      restoring = { at: target };
      await book.setContent(html, target);
      if (restoring && book) restoring.cursor = book.state().cursor;
    }
    if (part.place && book) part.openedMoves = book.state().moves;
    if (!book) return;
    book.chrome();
    saveProgress(index);
    if (prefs.sourceMoved) {
      delete prefs.sourceMoved;
      savePrefs(prefs);
      toast(w.sourceMoved(w.from[bookSourceOf(prefs, work)]));
    }
    watchEnd();
    fillTokens(part);
    fillZh(part);
    prefetch(index);
  }

  /* 带中文版的一话回来了：候选章里挑中的、导入汉化里找到的那一话记到目录上；逐句对上了没有记到作品上（回到目录能看见） */
  function applyZh(index, result) {
    const match = work.chapters?.[index];
    if (match?.candidates && !result.zhError) match.zh = result.zhIndex ?? null;
    else if (wholeBook(index) && match && !match.manual && Number.isInteger(result.zhIndex)) match.zh = result.zhIndex;
    if (work.zh && !result.zhError) importer.judge(index, { perfect: result.zh ? result.align.perfect : null, reason: result.zh ? result.align.reason : 'none', coverage: result.align.coverage });
  }

  /* 这一话不会再换了（分好词、中文版已换上或没有）：这时才按设置补译 */
  const settled = part => stageOf(part.result) >= 2 && part.zh !== null;
  /* 后台在补的话数（测试等它补完再量） */
  let filling = 0;
  const track = async job => { filling++; try { await job; } finally { filling--; } };
  const stillOn = part => alive && book && reading?.parts.includes(part);

  /* 后补的结果原地换上，停在同一段原文上。停在哪由阅读器定（novel-web-book.js 的 moves / remaps：换正文期间翻了页，
     排完停在翻到的那页）；这里只告诉它旧正文的块怎么对到新正文——按原文和它是第几次出现 */
  async function replace(part, result) {
    const before = shownTexts();
    part.result = result;
    shown = null;
    const html = currentHtml();
    const after = shownTexts();
    const remap = (ord, offset) => {
      /* 打开后还没翻过页：回到记下的那一处 */
      const place = part.place && book?.state().moves === part.openedMoves ? part.place : placeIn(before, ord, offset);
      const found = place ? ordIn(after, place) : -1;
      return found < 0 ? null : { ord: found, offset: place.offset || 0 };
    };
    /* 后补的插图会改变块序号。setContent 在等插图尺寸前就已换算锚点，
       这时页码仍旧，补译重排也要沿用新锚点，不能再按打开时的旧块号定位。 */
    if (typeof restoring?.at === 'object') restoring = null;
    await book.setContent(html, 'keep', remap);
    /* 翻过页了，记下的那一处不再用 */
    if (part.place && book && book.state().moves !== part.openedMoves) part.place = null;
    book?.chrome();
  }

  /* 注音后补：分好词的原文回来，换掉只带作者注音的原文（中文版先回来了就不用了，它也分好了词） */
  function fillTokens(part) {
    if (stageOf(part.result) >= 2) return;
    track((async () => {
      const result = await fetchChapter(chapterParams(part.index, 'ja'));
      if (!stillOn(part) || result.error || stageOf(part.result) >= 2) return;
      await localPictures(result);
      if (!stillOn(part) || stageOf(part.result) >= 2) return;
      await replace(part, result);
      fillMissing();
    })());
  }

  /* 中文版后补：带中文版的完整一话回来后原地换上 */
  function fillZh(part) {
    const params = chapterParams(part.index, 'full');
    /* 这一话没有中文版可配：只读原文，按设置用 MeguLit 补译 */
    if (!params) { part.zh = ''; part.want = ''; fillMissing(); return; }
    const key = JSON.stringify(params);
    if (part.zh === key || part.want === key) { fillMissing(); return; }
    part.want = key;
    track(fillZhNow(part, params, key));
  }
  async function fillZhNow(part, params, key) {
    const still = () => stillOn(part) && part.want === key;
    let result = await fetchChapter(params, { current: true });
    if (!still()) return;
    if (await verified(result.zhError)) {
      if (!still()) return;
      result = await fetchChapter(params, { fresh: true, current: true });
      if (!still()) return;
    }
    /* 有的配对来源对 HTTP 只给前几段、不给插图块：用隐藏 WebView 取整章存进缓存，再取一次就是完整的 */
    if (result.browser?.length && await wholeChapters(result.browser)) {
      if (!still()) return;
      result = await fetchChapter(params, { fresh: true, current: true });
      if (!still()) return;
    }
    await localPictures(result);
    if (!still()) return;
    // 配对请求失败也要结束等待。保留已经到达的日文和注音，按本书设置决定是否整话翻译
    if (result.error) {
      part.zh = '';
      // 仅解除本次临时失败的占位，下次目录刷新或手动重选同一章时再配对
      if (['WEBNOVEL_ALIGN_TIMEOUT', 'WEBNOVEL_ALIGN_CANCELLED', 'WEBNOVEL_UNREACHABLE', 'WEBNOVEL_RATE_LIMIT', 'WEBNOVEL_INTERNAL'].includes(result.error)) part.want = null;
      await rerender();
      fillMissing();
      return;
    }
    applyZh(part.index, result);
    part.zh = key;
    await replace(part, result);
    fillMissing();
  }

  /* 每一块是哪段原文（块序号会随注音、中文版、插图的加入而变，按原文找回同一段） */
  const sectionBlocks = html => {
    const holder = document.createElement('div');
    holder.innerHTML = html;
    return [...holder.children].flatMap(section => section.tagName === 'SECTION' ? [...section.children] : [section]);
  };
  const rowOfKey = value => {
    const [index, i] = String(value || '').split(':').map(Number);
    return reading?.parts.find(entry => entry.index === index)?.result.align.rows[i];
  };
  const partOf = key => Number(String(key).split(':')[0]);
  const currentHtml = () => reading?.parts.map(entry => chapterHtml(entry.index, entry.result, settled(entry))).join('') ?? '';
  /* html 里按块序号排的 [{ part, text } | null] */
  const textsOf = html => sectionBlocks(html).map(block => {
    const key = block.dataset.key;
    const text = key ? rowOfKey(key)?.ja?.text : '';
    return text ? { part: partOf(key), text } : null;
  });
  /* 正在显示的内容的那一份，内容一换就重算 */
  let shown = null;
  const shownTexts = () => (shown ||= textsOf(currentHtml()));
  /* 第 ord 块（不是原文就往后找）是哪段原文；同一话里同样的一句可能出现好几次（「はい」），记下这是第几次出现（nth） */
  function placeIn(texts, ord, offset = 0) {
    for (let k = ord; k < texts.length; k++) {
      if (!texts[k]) continue;
      const { part, text } = texts[k];
      let nth = 0;
      for (let j = 0; j < k; j++) if (texts[j]?.part === part && texts[j].text === text) nth++;
      return { part, text, nth, offset: k === ord ? offset : 0 };
    }
    return null;
  }
  /* 先找一模一样的第 nth 句；找不到（中文版对齐后两句并成一段）再找以它开头、或它以之开头的那一段 */
  function ordIn(texts, place) {
    let seen = 0;
    const same = entry => entry?.part === place.part;
    const exact = texts.findIndex(entry => same(entry) && entry.text === place.text && seen++ === (place.nth || 0));
    if (exact >= 0) return exact;
    return texts.findIndex(entry => same(entry) && (entry.text.startsWith(place.text) || place.text.startsWith(entry.text)));
  }

  /* 隐藏 WebView 取整章（desktop/src/source_verify.rs 的 page，和验证码共用一个窗口、profile、UA、代理）：
     一页一页取，页与页之间停一下；要验证码时走验证小窗；取到的各页交给服务解析并按章缓存。返回是否存进了新内容 */
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function wholeChapters(jobs) {
    if (!invoke) return false;
    let saved = false;
    const proxy = jobs.some(job => job.viaProxy) ? (await api('novel_source_config', { operation: 'get' }).catch(() => ({}))).proxy || '' : '';
    const page = url => invoke('source_verify', { operation: 'page', url, proxy }).catch(() => null);
    try {
      for (const job of jobs) {
        const pages = [];
        let url = job.url;
        for (let n = 0; n < 12 && url; n++) {
          if (n) await pause(1500);
          let got = await page(url);
          if (got?.state === 'captcha') {
            const failure = { error: 'WEBNOVEL_CHALLENGE', url, attempts: job.viaProxy ? [{ route: 'proxy', reason: 'challenge' }] : [] };
            if (!(await solveChallenge({ api, invoke, esc, w, failure }))) return saved;
            got = await page(url);
          }
          if (got?.state !== 'page' || !got.html) break;
          pages.push(got.html);
          /* 同一章的下一页（服务端按配对来源给的规则 job.next）；下一章不取 */
          const next = job.next ? new RegExp(job.next).exec(got.html) : null;
          url = next ? new URL(next[1],url).href : '';
        }
        if (pages.length) {
          const result = await api('novel_web_zh_pages', { zh: job.zh, chapter: job.chapter, pages }).catch(() => null);
          saved ||= Boolean(result?.saved);
        }
      }
    } finally { invoke('source_verify', { operation: 'close' }).catch(() => {}); }
    return saved;
  }

  /* 插图：一张图在这次打开里只取一次，换成 blob 地址 */
  const pictures = new Map();
  function picture(url) {
    if (!pictures.has(url)) {
      /* 取不到（网络一时不通、回的不是图）不记住，下次打开这一话再取 */
      const forget = () => { pictures.delete(url); return ''; };
      pictures.set(url, api('novel_web_image', { url }).then(result => {
        if (!result?.data || !/^image\//.test(result.mime || '')) return forget();
        const bytes = Uint8Array.from(atob(result.data), char => char.charCodeAt(0));
        return URL.createObjectURL(new Blob([bytes], { type: result.mime }));
      }).catch(forget));
    }
    return pictures.get(url);
  }
  async function localPictures(result) {
    const rows = result.align?.rows.filter(row => row.t === 'img' && /^https:\/\//.test(row.src || '')) || [];
    await Promise.all(rows.map(async row => { row.local = await picture(row.src); }));
    /* 同一份结果可能取两次图（预取时一次、打开时一次）：来源地址留在 volumeSources，每次都从它换 */
    result.volumeSources ||= result.volumePictures || [];
    result.volumePictures = (await Promise.all(result.volumeSources.map(picture))).filter(Boolean);
  }

  /* 读到哪：块序号 + 那一块的原文（text）。先出的只有原文、中文版补上以后块序号会变，按原文找回同一段；旧记录没有 text 时按序号 */
  function savedPlace(index, html) {
    try {
      const place = JSON.parse(localStorage.getItem(PLACE_KEY) || '{}')[work.ja.id];
      if (!place || place.chapter !== index || !Number.isInteger(place.ord)) return 'start';
      const offset = Number.isInteger(place.offset) ? place.offset : 0;
      if (!place.text) return { ord: place.ord, offset };
      const at = { part: index, text: place.text, nth: place.nth, offset };
      const ord = ordIn(textsOf(html), at);
      return { ord: ord >= 0 ? ord : place.ord, offset, place: at };
    } catch { return 'start'; }
  }
  function savePlace(ord, offset = 0) {
    /* 瀑布流接着往下读了好几话时序号跨话，不记 */
    if (!work || !reading || reading.parts.length !== 1) return;
    try {
      const all = JSON.parse(localStorage.getItem(PLACE_KEY) || '{}');
      delete all[work.ja.id];
      const at = placeIn(shownTexts(), ord);
      all[work.ja.id] = { chapter: reading.index, ord, offset, ...(at ? { text: at.text, nth: at.nth } : {}) };
      const ids = Object.keys(all);
      for (const id of ids.slice(0, Math.max(0, ids.length - 80))) delete all[id];
      localStorage.setItem(PLACE_KEY, JSON.stringify(all));
    } catch { /* 隐私模式 */ }
  }

  function ensureBook() {
    if (book) return;
    book = createBookReader({
      locale, esc, prefs, w, toast,
      save: () => savePrefs(prefs),
      work: () => work,
      chapterIndex: () => reading.index,
      zhIndex: () => work.chapters?.[reading.index]?.zh ?? null,
      zhTitle: () => zhTitleOf(reading.index),
      pairedEdition: () => pairedEdition(work, w, locale),
      /* 目录抽屉里的「导入汉化」 */
      importer: { file: importer.m.readerFile, folder: importer.m.readerFolder, pick: kind => importer.pick(kind) },
      bookMemory: () => sourceWords.bookMemory,
      volumePictures: () => reading?.parts.flatMap(part => part.result.volumePictures) || [],
      shelved: () => shelved.has(work.ja.id),
      /* 本话译文来自哪：正文里不标（出戏），放在目录和 ✦ → 译文里 */
      sources: () => {
        const part = reading.parts.find(entry => entry.index === reading.index);
        if (!part || prefs.lang === 'ja') return [];
        const id = chapterSource(part.result);
        return SOURCES.includes(id) ? [id === PAIRED && isImported(work) ? importer.m.imported : w.from[id]] : [];
      },
      /* ✦ → 译文：这本书选的、这一话实际用的、汉化对不齐时要不要整话改用 API、API 配了没有 */
      source: () => {
        const part = reading?.parts.find(entry => entry.index === reading.index);
        return { id: bookSourceOf(prefs, work), zh: Boolean(work?.zh), chapter: part ? chapterSource(part.result) : '', fallback: prefs.apiFallback, configured: apiConfigured, engine,
          name: work?.zh && isImported(work) ? importer.m.imported : '' };
      },
      setSource: id => setSource(id),
      setFallback: on => { prefs.apiFallback = Boolean(on); savePrefs(prefs); rerender(); fillMissing(); book?.refreshPanel(); },
      stats: () => {
        const part = reading.parts.find(entry => entry.index === reading.index)?.result;
        return part?.zh ? w.stats(part.align.stats) + (part.zh.complete ? '' : ' · ' + w.partial) : '';
      },
      onBack: () => { ++request; paintWork(); },
      onChapter: next => { if (next >= 0 && next < work.ja.chapters.length) openChapter(next); },
      onEdge: delta => {
        if (reading.loading) return;
        const next = delta < 0 ? reading.parts[0].index - 1 : reading.index + 1;
        if (next >= 0 && next < work.ja.chapters.length) openChapter(next, { at: delta < 0 ? 'end' : 'start' });
      },
      onPair: value => pairZh(value),
      onBilingual: () => { rerender(); fillMissing(); },
      onShelf: button => addToShelf(work.ja.id, button),
      onOpen: which => {
        const part = reading?.parts.at(-1)?.result;
        const url = which === 'ja' ? part?.ja?.url : part?.zh?.url || work.zh?.url;
        /* 原网页在书架里读成正文（novel-page-view.js），不开网页 */
        if (url) openPageView({ esc, locale, url, pages: shelfPages(api, { route: false }), toast });
      },
      onPosition: (ord, offset) => { savePlace(ord, offset); scheduleFill(); },
      onLaidOut: () => watchEnd(),
      contextOf: block => {
        const [part, index] = String(block.closest('[data-key]')?.dataset.key || '').split(':').map(Number);
        const found = partAt(part)?.result;
        const row = found?.align.rows[index];
        const translation = row ? zhLines(row, chapterSource(found)).find(line => !line.pending && line.text)?.text || '' : '';
        return { link: reading?.parts.at(-1)?.result.ja?.url || '', title: work?.ja.title || '', translation,
          source: { kind: 'novel', workId: work ? 'syosetu:' + work.ja.id : '', title: work?.ja.title || '' } };
      },
    });
  }

  const zhTitleOf = index => {
    const match = work.chapters?.[index];
    return work.zh && match && match.zh !== null ? work.zh.chapters[match.zh]?.title || '' : '';
  };
  /* 汉化那一话所在的卷（去掉卷名前面重复的书名）。配对译文多是书籍版，每卷从第一话重新数：网络版「第十二話」就是书籍版第 2 卷的
     「第一话」。章首只写「第一话」看着像配错了（2026-12-14 無職転生），和日文一侧一样把卷名写在上面 */
  const zhVolumeOf = index => {
    const match = work.chapters?.[index];
    const volume = work.zh && match && match.zh !== null ? String(work.zh.chapters[match.zh]?.volume || '').trim() : '';
    const book = String(work.zh?.title || '').trim();
    return book && volume.startsWith(book) ? volume.slice(book.length).trim() : volume;
  };

  /* 这一话用哪种译文（一话只用一种，不混排；web/novel-translation-source.js）：
     这本书选了 API 翻译 → 整话 API；选了配对译文 → 这一话汉化完美对齐就用汉化，对不齐时 apiFallback 开着整话改用 API
     （只翻正在看的和往后预取的段，见 fillMissing），关着（仅汉化）整话只显示日文、不调翻译接口。
     要用 API 但没配：有对不齐的汉化就先显示汉化（缺的段落空着）、没有就不显示，并提示去配置（#2008）。
     返回 PAIRED | 'megulit' | 'none' */
  function chapterSource(result) {
    if (prefs.lang === 'ja' || !result?.align) return 'none';
    if (bookSourceOf(prefs, work) === 'megulit') return 'megulit';
    const hasZh = Boolean(result.zh);
    if (hasZh && aligned(result)) return PAIRED;
    if (!prefs.apiFallback) return 'none';
    // 后续批次被拒不能抹掉已译的正文，也不能把半话 API 和半话汉化混在一起
    if (!apiUsable() && result.align.rows.some(row => translations.has(row))) return 'megulit';
    const { source } = chooseSource({ human: false, humanAvailable: hasZh && usable(result), api: apiUsable() });
    return source === 'edition' ? PAIRED : source === 'api' ? 'megulit' : 'none';
  }
  /* 这一话本该走 API：书选了 API，或配对译文对不齐且没关「整话改用 API」 */
  const wantsApiChapter = result => prefs.lang !== 'ja' && Boolean(result?.align)
    && (bookSourceOf(prefs, work) === 'megulit' || (prefs.apiFallback && !(result.zh && aligned(result))));
  /* 对齐（services/novel/webnovel/align.cjs，#2034）给出这一话的判定：perfect 为真才算能用这份汉化；reason 是 none（没有可比的）/
     truncated（汉化没取全）/ unfiltered（没筛过的页面）时这份汉化连「对不齐也先凑合显示」都不算，edition（版本不同）才算 */
  const aligned = result => humanAligned({ available: Boolean(result?.zh), complete: result?.zh?.complete, stats: result?.align?.stats, perfect: result?.align?.perfect });
  const usable = result => !['none', 'truncated', 'unfiltered'].includes(result?.align?.reason);
  const sourceNotice = result => !apiUsable() && wantsApiChapter(result);
  const noticeText = result => apiRefused ? sourceWords[apiRefused === 'balance' ? 'refusedBalance' : 'refusedKey']
    : result.align.rows.some(row => translations.has(row)) ? sourceWords.savedOnly
    : result.zh ? sourceWords.partialEdition : sourceWords.noChapterTranslation;
  const needsTranslation = row => /[\p{L}\p{N}]/u.test(row.ja?.text || '');
  /* 这一行要不要送 API：这一话的来源是 API */
  const wantsApi = (row, source) => needsTranslation(row) && apiUsable() && source === 'megulit';
  /* API 这次没给这一段：不存空串，留一个「点一下重试」的小提示；位置变了（再次看到它）时自动重试 */
  let failedAt = new WeakMap();
  const apiLine = row => {
    const text = translations.get(row);
    if (text) return [{ id: 'megulit', text }];
    return failedAt.has(row) ? [{ id: 'megulit', text: '', failed: true }] : [{ id: 'megulit', text: '', pending: true }];
  };

  function zhLines(row, source) {
    if (source === PAIRED) { const text = (row.zh || []).join(''); return text ? [{ id: PAIRED, text }] : []; }
    if (source === 'megulit') return translations.has(row) || wantsApi(row, source) ? apiLine(row) : [];
    return [];
  }
  /* 换这本书的译文来源（✦ → 译文，或数字键 1 / 2） */
  function setSource(id) {
    if (!work || !SOURCES.includes(id)) return;
    if (id === PAIRED && !work.zh) { toast(w.noZhSource); return; }
    if (bookSourceOf(prefs, work) === id) return;
    prefs.bookSource[work.ja.id] = id;
    savePrefs(prefs);
    rerender();
    fillMissing();
    book?.refreshPanel();
  }
  const partAt = index => reading?.parts.find(entry => entry.index === index);

  const lead = /^[\s　]+/;
  /* 有分词结果（服务端走日报的 paragraphTokens）时用日报的 paragraphHTML：注音 + 可点的 .rd-t 词 */
  const jaHtml = (block, reserve = false) => {
    if (block.tokens?.length) {
      let tokens = block.tokens;
      if (prefs.indent) {
        const first = tokens.findIndex(token => token.s.replace(lead, ''));
        tokens = first < 0 ? [] : [{ ...tokens[first], s: tokens[first].s.replace(lead, '') }, ...tokens.slice(first + 1)];
      }
      return paragraphHTML({ text: block.text, tokens }, esc);
    }
    return plainJaHtml(block, reserve);
  };
  /* reserve：分好词的原文（带注音）随后就到。汉字先套一层看不见的注音（一个假名，不比汉字宽），行高按带注音时的留好，
     注音补上时各行不变高、不重新分页跳走 */
  const kanji = /[\p{Script=Han}々〆ヶ]+/gu;
  const plainJaHtml = (block, reserve = false) => {
    const bare = text => reserve ? esc(text).replace(kanji, run => `<ruby>${run}<rt data-hold aria-hidden="true">あ</rt></ruby>`) : esc(text);
    const plain = prefs.indent ? block.text.replace(lead, '') : block.text;
    if (!block.ruby) return bare(plain);
    let trimmed = !prefs.indent;
    return block.ruby.map(seg => {
      let text = seg.text;
      if (!trimmed) { text = text.replace(lead, ''); trimmed = Boolean(text); }
      return seg.rt ? `<ruby>${esc(text)}<rt>${esc(seg.rt)}</rt></ruby>` : bare(text);
    }).join('');
  };

  /* 每一块（data-ord 的顺序）对应哪一行：按阅读位置找要翻的段用。settled 为 false：这一话的注音或中文版还会换，先不画补译的占位 */
  const blockKeys = new Map();
  function chapterHtml(index, result, settled = true) {
    const parts = [], keys = [];
    const push = (html, key = null) => { parts.push(html); keys.push(key); };
    const chapter = work.ja.chapters[index];
    const zhTitle = zhTitleOf(index), zhVolume = zhTitle ? zhVolumeOf(index) : '';
    /* 章首：卷名、日文话名、汉化的卷名和话名；对照统计在目录抽屉的「汉化对应」里 */
    push(`<header class="nwb-chapter-head">${chapter.volume ? `<small>${esc(chapter.volume)}</small>` : ''}<h2 lang="ja">${esc(chapter.title)}</h2>${zhTitle ? `<p lang="zh-CN">${zhVolume ? `<span data-zh-volume>${esc(zhVolume)} · </span>` : ''}${esc(zhTitle)}</p>` : ''}</header>`);
    if (!result.zh && result.zhError) push(`<p class="nw-error">${esc(w.zhError + explain(w, result.zhError))}</p>`);
    const source = chapterSource(result);
    /* 没有能用的译文来源：说清楚、给「去配置」，不拿机翻补 */
    if (sourceNotice(result)) push(`<p class="nw-api-notice" data-lookup-skip>${esc(noticeText(result))}${openSettings ? ` <button type="button" class="nw-link" data-nw-configure>${esc(sourceWords.configure)}</button>` : ''}</p>`);
    result.align.rows.forEach((row, i) => {
      if (row.t === 'br') { push('<div class="nw-br"></div>'); return; }
      if (row.t === 'img') {
        /* 来源的图经服务端取来（带 Referer、有缓存），换成本地地址；取不到的图不显示 */
        if (!row.local) return;
        const img = `<img src="${esc(row.local)}" alt="" data-from="${row.side === 'zh' ? 'zh' : 'ja'}"${row.plate ? ' data-plate' : ''}>`;
        push(`<div class="nw-img">${prefs.foldImages ? `<details><summary>${esc(w.foldImage)}</summary>${img}</details>` : img}</div>`);
        return;
      }
      const key = `${index}:${i}`;
      /* 正文里不写「对没对上」的字（店主 12-08：界面上不存在模糊态）。机器翻译的句子：开了开关才在句末亮一个极小的点，悬停显示「机器翻译」 */
      const light = line => prefs.mtLight && line.id === 'megulit' ? `<span class="nw-mt" title="${esc(w.machine)}" aria-label="${esc(w.machine)}" data-lookup-skip></span>` : '';
      const ja = row.ja && prefs.lang !== 'zh' ? `<p class="nw-ja" lang="ja">${jaHtml(row.ja, Boolean(result.plain))}</p>` : '';
      const zh = prefs.lang === 'ja' || !settled ? '' : zhLines(row, source).map(line => line.pending
        /* 译文还没回来：只留一条极淡的占位，不写字、不放原文；API 没给这一段：「点一下重试」 */
        ? `<p class="nw-zh nwb-pending" lang="zh-CN" data-from="${line.id}" aria-busy="true" data-lookup-skip></p>`
        : line.failed ? `<p class="nw-zh nw-retry" data-from="${line.id}" data-lookup-skip><button type="button" data-nw-retry="${key}">${esc(sourceWords.retry)}</button></p>`
        : `<p class="nw-zh" lang="zh-CN" data-from="${line.id}">${esc(line.text)}${light(line)}</p>`).join('');
      if (!ja && !zh) return;
      const ordered = prefs.lang === 'zhja' || prefs.lang === 'zh' ? zh + ja : ja + zh;
      push(`<div class="nw-row" data-state="${row.state}" data-key="${key}">${ordered}</div>`, key);
    });
    blockKeys.set(index, keys);
    return `<section data-part="${index}">${parts.join('')}</section>`;
  }

  /* API 翻译：只翻从当前阅读位置往后的 AHEAD 段（这一屏和接下来要看的），每次最多 BATCH 段合成一次请求（服务端把它们交给模型一次
     翻完，services/novel/book-translate.cjs），带书的信息和前文；服务端按书按话缓存。翻页 / 滚动后再接着翻 */
  const AHEAD = 24, BATCH = 12;
  function translationRequest(part, batch) {
    const items = batch.map(({ row, i }) => ({ i, text: row.ja.text }));
    const chapter = String(work.ja.chapters[part.index]?.id ?? part.index);
    if (!apiConfigured) return { book: bookOf(), chapter, source: 'ja', lang: 'zh', items, offlineCache: true, cacheOnly: true };
    const rows = part.result.align.rows;
    const first = batch[0].i, before = [];
    for (let i = first - 1; i >= 0 && before.length < 12; i--) if (rows[i].ja?.text?.trim()) before.unshift({ i, text: rows[i].ja.text });
    return { book: bookOf(), title: work.ja.title || '', author: work.ja.author || '', intro: work.ja.intro || '', source: 'ja',
      chapter, order: part.index, lang: 'zh', offlineCache: true, items, before,
      samples: rows.filter(row => row.ja?.text).slice(0, 120).map(row => row.ja.text) };
  }
  // 仅中文模式下，没显示的译文没有块序号。直接按已打开章节的原文找缓存，不能把整章送给翻译服务。
  function offlineRows() {
    const wanted = new Map();
    for (const part of reading.parts) {
      if (!settled(part) || !wantsApiChapter(part.result)) continue;
      const rows = [];
      part.result.align.rows.forEach((row, i) => {
        if (needsTranslation(row) && !checkedOffline.has(row) && !translations.has(row)) rows.push({ row, i });
      });
      if (rows.length) wanted.set(part, rows);
    }
    return wanted;
  }
  /* 从当前位置（书本 / 文档：这一页第一块；瀑布流：第一块可见的）往后要翻的段，按话分组 */
  function wantedRows() {
    const keys = reading.parts.flatMap(part => blockKeys.get(part.index) || []);
    const state = book?.state();
    const anchor = Math.max(0, Math.min(keys.length - 1, Number(state?.anchor) || 0));
    /* 从这一屏的第一块要起：前面的段还没译文时版面更密，记住的那一段可能在这一屏中间，它前面的段也在屏上（A2） */
    const shown = state && state.view !== 'flow' ? Number(book.pageStarts()[state.cursor]) : NaN;
    const from = Number.isFinite(shown) ? Math.max(0, Math.min(anchor, shown)) : anchor;
    const wanted = new Map();
    let count = 0;
    for (let k = from; k < keys.length && count < AHEAD; k++) {
      if (!keys[k]) continue;
      const [index, i] = keys[k].split(':').map(Number);
      const part = partAt(index), row = part?.result.align.rows[i];
      if (!row || !settled(part)) continue;
      if (apiConfigured ? !wantsApi(row, chapterSource(part.result)) : !needsTranslation(row) || !wantsApiChapter(part.result)) continue;
      count++;
      /* 失败过、而且位置还没变的段这次不重试（不然会一直撞同一个错误）；看到别处再回来就重试 */
      if ((!apiConfigured && checkedOffline.has(row)) || translations.get(row) || translating.has(row) || failedAt.get(row) === anchor) continue;
      if (!wanted.has(part)) wanted.set(part, []);
      wanted.get(part).push({ row, i });
    }
    return { wanted, anchor };
  }
  let apiFilling = false, fillAgain = false, fillTimer = 0;
  /* 这次回答的翻译 API（{ provider, model }），✦ → 译文里写出来 */
  let engine = null;
  function scheduleFill() { clearTimeout(fillTimer); fillTimer = setTimeout(fillMissing, 120); }
  async function fillMissing() {
    if (prefs.lang === 'ja' || apiRefused || !reading?.parts.length || !book) return;
    if (apiFilling) { fillAgain = true; return; }
    apiFilling = true;
    const ticket = request;
    try {
      const scan = !apiConfigured && prefs.lang === 'zh';
      const { wanted, anchor } = scan ? { wanted: offlineRows() } : wantedRows();
      const size = scan ? 40 : BATCH; // 本地缓存接口的单次上限
      for (const [part, rows] of wanted) {
        for (let start = 0; start < rows.length; start += size) {
          if (scan && (apiConfigured || prefs.lang !== 'zh' || !wantsApiChapter(part.result))) return;
          const batch = rows.slice(start, start + size);
          batch.forEach(({ row }) => translating.add(row));
          let texts = null;
          try {
            const payload = translationRequest(part, batch);
            const answer = await api('novel_translate', payload);
            if (payload.cacheOnly && apiConfigured) return;
            if (answer?.offline) {
              if (apiConfigured && prefs.lang === 'zh') fillAgain = true;
              apiConfigured = false;
              batch.forEach(({ row }) => checkedOffline.add(row));
            }
            texts = answer?.texts || [];
            if (answer?.engine?.provider) engine = answer.engine;
          } catch (error) {
            if (String(error?.message || error).includes('NOVEL_TRANSLATION_API_NOT_CONFIGURED')) { apiConfigured = false; batch.forEach(({ row }) => checkedOffline.add(row)); }
            apiRefused ||= apiRefusal(error);
          } finally { batch.forEach(({ row }) => translating.delete(row)); }
          if (!alive || !reading?.parts.includes(part)) return;
          /* 没取到的段不存空串：记下失败时的位置，界面给「点一下重试」，换了位置再看到时自动重试 */
          batch.forEach(({ row }, n) => {
            const text = String(texts?.[n] || '');
            if (text) { translations.set(row, text); failedAt.delete(row); } else if (apiUsable()) failedAt.set(row, anchor);
          });
          if (!scan || start + size >= rows.length || !texts || ticket !== request) rerender();
          if (!texts || ticket !== request) return;
        }
      }
    } finally {
      apiFilling = false;
      if (fillAgain && alive) { fillAgain = false; scheduleFill(); }
    }
  }

  /* 同样的块换了内容（译文回来、换了显示的译文）：块序号不变，停在原处。打开一话后用户还没翻页时，按打开时落到的位置排，
     不随 API 译文一批批回来往前漂 */
  let restoring = null;
  function rerender() {
    if (!book || !reading?.parts.length) return Promise.resolve();
    shown = null;
    const stay = restoring && restoring.cursor === book.state().cursor && restoring.at && restoring.at !== 'start' ? restoring.at : 'keep';
    if (stay === 'keep') restoring = null;
    const done = book.setContent(currentHtml(), stay);
    if (stay !== 'keep') Promise.resolve(done).then(() => { if (restoring && book) restoring.cursor = book.state().cursor; });
    return done;
  }

  /* 瀑布流读到底自动接下一话 */
  let endObserver;
  function watchEnd() {
    endObserver?.disconnect();
    if (!book || prefs.view !== 'flow' || !reading || reading.loading || !('IntersectionObserver' in window)) return;
    if (reading.index >= work.ja.chapters.length - 1) return;
    /* 排版完（onLaidOut）和读完一话各会调一次：先清掉上一次留下的哨兵，免得同一个底部触发两次追加 */
    for (const old of book.flow.querySelectorAll('.nwb-sentinel')) old.remove();
    const sentinel = document.createElement('div');
    sentinel.className = 'nwb-sentinel';
    book.flow.firstElementChild.append(sentinel);
    endObserver = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting) || prefs.view !== 'flow' || reading.loading) return;
      endObserver.disconnect();
      sentinel.remove();
      openChapter(reading.index + 1, { append: true });
    }, { root: book.flow, rootMargin: '600px' });
    endObserver.observe(sentinel);
  }

  async function pairZh(value) {
    const chapter = work.ja.chapters[reading.index];
    const zhChapter = value === '' ? null : work.zh.chapters[Number(value)];
    try {
      await api('novel_web_pair', { id: work.ja.id, chapter: chapter.id, zhChapter: zhChapter ? (zhChapter.id || '#' + value) : null });
      work.chapters[reading.index] = { zh: zhChapter ? Number(value) : null, score: 1, sure: true, manual: true };
      const part = reading.parts.find(entry => entry.index === reading.index);
      if (part) fillZh(part);
    } catch { toast(w.errors.WEBNOVEL_INTERNAL); }
  }

  function onKey(event) {
    if (!alive || view !== 'read' || !book || event.isComposing) return;
    /* Ctrl + = / − / 0：阅读页的整体大小（不让整个页面跟着缩放） */
    if (event.ctrlKey && book.sizeKey(event)) { event.preventDefault(); return; }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (book.key(event)) { event.preventDefault(); return; }
    if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && !['radio', 'checkbox', 'range'].includes(document.activeElement.type)) return;
    if (/^[12]$/.test(event.key)) setSource(SOURCES[Number(event.key) - 1]);
  }
  addEventListener('keydown', onKey);
  /* 翻译设置改过（比如被拒后换了密钥）：重新按配了算，失败记号清掉，当前这一话重新请求 */
  const onTranslationSettings = () => {
    apiConfigured = true; apiRefused = ''; failedAt = new WeakMap();
    if (!book || !reading?.parts.length) return;
    rerender(); fillMissing(); book.refreshPanel();
  };
  addEventListener(TRANSLATION_SETTINGS_SAVED, onTranslationSettings);
  /* 阅读页挂在 body 上：「去配置翻译 API」和「书本档案」按钮在这里接 */
  function onReaderClick(event) {
    if (!alive || view !== 'read') return;
    if (event.target.closest?.('[data-nw-configure]')) { openSettings?.('translation'); return; }
    const retry = event.target.closest?.('[data-nw-retry]');
    if (retry) {
      const [index, i] = retry.dataset.nwRetry.split(':').map(Number);
      const row = partAt(index)?.result.align.rows[i];
      if (row) { failedAt.delete(row); rerender(); fillMissing(); }
      return;
    }
    if (event.target.closest?.('[data-nw-book-memory]') && work) {
      const part = reading?.parts.at(-1)?.result;
      openBookArchive({ api, book: bookOf(), locale, esc, toast, openSettings: openSettings && (() => openSettings('translation')),
        info: { title: work.ja.title || '', author: work.ja.author || '', intro: work.ja.intro || '' },
        samples: () => (part?.align.rows || []).filter(row => row.ja?.text).slice(0, 200).map(row => row.ja.text) });
    }
  }
  document.addEventListener('click', onReaderClick);

  host.onclick = event => {
    const target = event.target.closest('button, [data-nw-work]');
    if (!target) return;
    if (target.matches('[data-nw-back]')) {
      ++request;
      if (view === 'read') { endObserver?.disconnect(); paintWork(); return; }
      ++workRequest;
      if (leaveWork) leaveWork();
      else home();
    } else if (target.dataset.nwWork) openWork(target.dataset.nwWork);
    else if (target.dataset.nwShelf) {
      if (shelved.has(target.dataset.nwShelf)) onOpenBook?.(shelved.get(target.dataset.nwShelf));
      else addToShelf(target.dataset.nwShelf, target);
    }
    else if (target.dataset.nwRead) openChapter(Number(target.dataset.nwRead));
    else if (target.dataset.nwPick) savePair({ zh: target.dataset.nwPick });
    else if (importer.click(target)) return;
    else if (target.matches('[data-nw-change]')) { work = { ...work, zh: null, manual: true }; paintWork(); }
    else if (target.matches('[data-nw-jaonly]')) savePair({ zh: null });
    else if (target.matches('[data-nw-auto]')) savePair({ zh: '' });
    else if (target.matches('[data-nw-browser]')) void searchZh();
  };
  host.onsubmit = event => {
    event.preventDefault();
    const form = event.target;
    if (form.matches('[data-nw-paste]')) { const zh = form.elements.zh.value.trim(); if (zh) savePair({ zh }); }
  };
  home();
  return {
    search: searchFor,
    openWork,
    /* 来源只剩成为小说家吧：参数不用了，名字留着（发现页和以后的统一搜索都按这个调） */
    setSource() { results = null; leaveWork = null; ++request; ++workRequest; home(); },
    destroy() {
      if (book) stopReading();
      alive = false; ++request; ++workRequest; importer.stop(); endObserver?.disconnect(); book?.destroy(); book = null; removeEventListener('keydown', onKey); removeEventListener(TRANSLATION_SETTINGS_SAVED, onTranslationSettings); document.removeEventListener('click', onReaderClick); lookupHost.capsule(false);
      for (const local of pictures.values()) local.then(url => url && URL.revokeObjectURL(url));
      pictures.clear();
    },
    /* filling：还在后台补中文版的话数（测试等它补完再量） */
    _state: () => ({ view, work, reading, prefs, book: book?.state(), filling }),
    _book: () => book,
  };
}
