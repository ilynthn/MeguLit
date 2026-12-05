// SPDX-License-Identifier: GPL-3.0-or-later
/* 内置网文书源（syosetu 日文原文 + linovelib 中文汉化）：书源设置的一组行、网文搜索与配对页、日中对照阅读器。
   服务端在 services/novel/webnovel/。阅读设置参考 Novelia（auto-novel，GPL-3.0）的 ReaderSetting / BuildParagraphs：
   语言 日 / 中 / 日中 / 中日，译文 优先 / 并列，翻页 章节 / 滚动，折叠插图，缩进修正，方向键切章、数字键切译文。 */

import { paragraphHTML } from './daily-view.js';
import { bindTextLookup, lookupHost } from './lookup-host.js';

const PREFS_KEY = 'megulit-novel-web';
const RECENT_KEY = 'megulit-novel-web-recent';
const DEFAULTS = { lang: 'jazh', mode: 'priority', translators: ['linovelib', 'megulit'], page: 'chapter', foldImages: false,
  indent: true, showSource: true, fill: true };

const messages = {
  zh: {
    sources: '内置书源', sourcesHelp: '打开就能用。日文原文来自成为小说家吧，中文汉化来自哔哩轻小说，同一部作品会自动配成日中对照。',
    syosetu: '成为小说家吧（syosetu.com）', syosetuHelp: '日文网络小说原文。国内网络和部分海外地区连不上，需要在下方填 HTTP 代理，或开全局代理。',
    linovelib: '哔哩轻小说（linovelib.com）', linovelibHelp: '中文汉化，多为书籍版译文，国内可直连。站点只给脚本每页前几段，缺的段落会标出来，可以用 MeguLit 翻译补上。',
    enabled: '启用', test: '测试连接', testing: '正在测试…', ok: (route, ms) => `可以连接 · ${route} · ${ms} 毫秒`,
    proxyHelp: '连不上成为小说家吧时再填：填你本机代理软件的 HTTP 端口，例如 http://127.0.0.1:7890（Clash 默认端口）。国内直连的哔哩轻小说不受影响。保存后点上面的「测试连接」确认。',
    siteHelp: '可选：电子书下载站的网址（用于「发现」里的 PDF / EPUB 下载），不用于网文。',
    route: { proxy: 'HTTP 代理', direct: '直连', relay: 'MeguLit 中转', mirror: '第三方反代' },
    reason: { unset: '未填写', 'not-deployed': '未开通', 'none-approved': '没有可用的', timeout: '超时', network: '连不上', blocked: '被拒绝',
      challenge: '要求人机验证', rate: '请求太频繁', server: '站点出错', missing: '不存在', http: '异常响应', redirect: '被重定向' },
    errors: {
      WEBNOVEL_CHAPTER_UNAVAILABLE: '书源没有提供本话正文。站点提示内容可能未通过审核，或需要阅读权限。',
      WEBNOVEL_UNREACHABLE: '连不上书源。', WEBNOVEL_RATE_LIMIT: '书源说请求太频繁，等一会儿再试。', WEBNOVEL_CHALLENGE: '书源要求在浏览器里完成人机验证，MeguLit 不会替你过验证。',
      WEBNOVEL_NOT_FOUND: '书源上没有这部作品或这一话。', WEBNOVEL_BAD_ID: '没认出这个作品号或链接。', WEBNOVEL_SOURCE_DISABLED: '这个书源在书源设置里关掉了。',
      WEBNOVEL_RESPONSE: '书源返回的页面看不懂，站点可能改版了。', WEBNOVEL_INTERNAL: '出了点问题，请把日志发给我们。' },
    unreachableHint: '所有线路都不通：可在 设置 → 书源设置 填 HTTP 代理，或开启系统全局代理后重试。',
    title: '网文对照', go: '搜索', back: '返回', searching: '正在搜索…', empty: '没有找到作品',
    hub: { label: '来源', catalog: ['图书目录', '搜书名、作者或 ISBN'], syosetu: ['成为小说家吧', '搜日文原作，自动配中文版'] },
    ask: { syosetu: '日文书名、作者或作品号（n0000aa）' },
    start: '输入日文书名，在成为小说家吧找原作。打开作品后，MeguLit 会自动到哔哩轻小说找中文版，配成日中对照。',
    addShelf: '加入书架', onShelf: '已在书架', adding: '正在加入…', added: '已加入书架', goRead: '去阅读', startRead: '从第一话读', cancel: '取消', retry: '重试',
    steps: ['读取目录', '找中文版'], findingZh: '正在哔哩轻小说找中文版…', failedNext: '可以重试；一直连不上时，到 设置 → 书源设置 点「测试连接」看是哪条线路不通。',
    zhNoneFound: '没在哔哩轻小说找到这部作品的中文版，可以手动配对，或只读日文。', similarity: n => `相似度 ${n}%`, manual: '手动配对', manualHelp: '在哔哩轻小说找到这本书的书页后，把链接或书号贴进来。',
    recent: '最近读过', episodes: n => `${n} 话`, finished: '完结', ongoing: '连载中', short: '短篇',
    loadingWork: '正在读取目录…', zhFound: '中文版', zhNone: '还没有配上中文版', zhOff: '哔哩轻小说已关闭，只读日文',
    change: '更换', pick: '选这个', candidates: '可能是这些，点一个配对：', paste: '粘贴哔哩轻小说的书页链接或书号', confirm: '配对', browser: '在浏览器里搜',
    jaOnly: '只读日文', unpair: '解除配对', auto: '自动匹配', chapters: '目录', zhChapter: '中文章节', noZhChapter: '没有对应章节', unsure: '不确定',
    edition: '提示：中文多为书籍版译文，和网络连载版的章节、段落不一定一一对应，对不上的地方会标出来。',
    loadingChapter: '正在读取这一话…', prev: '上一话', next: '下一话', settings: '阅读设置', openJa: '打开原网页', openZh: '打开汉化网页',
    stats: s => `已对齐 ${s.ok} 段 · 可能 ${s.weak} · 无汉化 ${s.missing} · 原文无对应 ${s.extra}`,
    mark: { weak: '可能不对应', missing: '无对应汉化', truncated: '哔哩未提供这一段', extra: '原文无对应', merged: '与上一段合并' },
    from: { linovelib: '哔哩汉化', megulit: 'MeguLit 翻译' }, translating: '正在翻译…', partial: '哔哩轻小说只给了这一话的前几段，后面的段落标成「无对应汉化」。',
    zhError: '中文版没读到：', foldImage: '插图（点击展开）',
    prefs: { lang: '语言', ja: '日文', zh: '中文', jazh: '日中', zhja: '中日', mode: '译文', priority: '优先', parallel: '并列',
      translators: '译文来源', linovelib: '哔哩汉化', megulit: 'MeguLit 翻译', page: '翻页', chapter: '章节', scroll: '滚动',
      foldImages: '折叠插图', indent: '缩进修正', showSource: '显示译文来源', fill: '汉化缺失时用 MeguLit 翻译补',
      keys: '← → 切换上一话 / 下一话，1 / 2 切换译文来源' },
  },
  ja: {
    sources: '内蔵ソース', sourcesHelp: 'すぐ使えます。原文は小説家になろう、中国語訳は哔哩軽小説から取得し、同じ作品を日中対訳にします。',
    syosetu: '小説家になろう（syosetu.com）', syosetuHelp: '日本語の Web 小説原文。中国本土や一部の地域からは接続できないため、下の HTTP プロキシかシステム全体のプロキシが必要です。',
    linovelib: '哔哩軽小説（linovelib.com）', linovelibHelp: '中国語訳（主に書籍版）。中国本土から直接接続できます。スクリプトには各ページの冒頭しか返さないため、欠けた段落は表示で区別し、MeguLit の翻訳で補えます。',
    enabled: '有効', test: '接続テスト', testing: 'テスト中…', ok: (route, ms) => `接続できます · ${route} · ${ms} ms`,
    proxyHelp: '小説家になろうに接続できないときだけ入力します。プロキシソフトの HTTP ポート（例: http://127.0.0.1:7890）を入れ、保存後に「接続テスト」で確認してください。',
    siteHelp: '任意：電子書籍ダウンロードサイトのアドレス（「発見」の PDF / EPUB 用）。Web 小説には使いません。',
    route: { proxy: 'HTTP プロキシ', direct: '直接接続', relay: 'MeguLit 中継', mirror: '外部ミラー' },
    reason: { unset: '未設定', 'not-deployed': '未開通', 'none-approved': 'なし', timeout: 'タイムアウト', network: '接続不可', blocked: '拒否',
      challenge: '認証が必要', rate: 'リクエスト過多', server: 'サイトのエラー', missing: '見つからない', http: '異常な応答', redirect: 'リダイレクト' },
    errors: {
      WEBNOVEL_CHAPTER_UNAVAILABLE: '配信元から本文が提供されていません。サイトによると、審査が通っていないか、閲覧権限が必要な可能性があります。',
      WEBNOVEL_UNREACHABLE: 'ソースに接続できません。', WEBNOVEL_RATE_LIMIT: 'リクエストが多すぎます。しばらくしてからお試しください。', WEBNOVEL_CHALLENGE: 'ブラウザーでの認証が求められています。MeguLit は認証を代行しません。',
      WEBNOVEL_NOT_FOUND: '作品または話が見つかりません。', WEBNOVEL_BAD_ID: '作品番号またはリンクを認識できません。', WEBNOVEL_SOURCE_DISABLED: 'このソースは設定でオフになっています。',
      WEBNOVEL_RESPONSE: 'ページを読み取れません。サイトが変更された可能性があります。', WEBNOVEL_INTERNAL: '問題が発生しました。ログを送ってください。' },
    unreachableHint: 'どの経路もつながりません。設定 → 書籍ソース設定で HTTP プロキシを入れるか、システムのプロキシを有効にしてください。',
    title: '日中対訳', go: '検索', back: '戻る', searching: '検索中…', empty: '作品が見つかりません',
    hub: { label: 'ソース', catalog: ['書籍カタログ', '書名・著者・ISBN で検索'], syosetu: ['小説家になろう', '原作を検索、中国語版を自動で対応付け'] },
    ask: { syosetu: '日本語の書名・作者・N コード（n0000aa）' },
    start: '日本語の書名を入力して、小説家になろうで原作を探します。作品を開くと、MeguLit が哔哩軽小説で中国語版を探して日中対訳にします。',
    addShelf: '本棚に追加', onShelf: '本棚にあります', adding: '追加中…', added: '本棚に追加しました', goRead: '読む', startRead: '第1話から読む', cancel: 'キャンセル', retry: '再試行',
    steps: ['目次を読み込む', '中国語版を探す'], findingZh: '哔哩軽小説で中国語版を探しています…', failedNext: '再試行できます。つながらないときは 設定 → 書籍ソース設定 の「接続テスト」でどの経路が使えないか確認してください。',
    zhNoneFound: '哔哩軽小説でこの作品の中国語版が見つかりませんでした。手動で対応付けるか、日本語だけで読めます。', similarity: n => `類似度 ${n}%`, manual: '手動で対応付け', manualHelp: '哔哩軽小説でこの本のページを見つけたら、リンクか番号を貼り付けてください。',
    recent: '最近読んだ作品', episodes: n => `${n} 話`, finished: '完結', ongoing: '連載中', short: '短編',
    loadingWork: '目次を読み込んでいます…', zhFound: '中国語版', zhNone: '中国語版はまだ対応付けられていません', zhOff: '哔哩軽小説はオフです（日本語のみ）',
    change: '変更', pick: 'これにする', candidates: '候補をクリックして対応付け：', paste: '哔哩軽小説の作品ページのリンクか番号を貼り付け', confirm: '対応付け', browser: 'ブラウザーで検索',
    jaOnly: '日本語だけ読む', unpair: '対応を解除', auto: '自動で探す', chapters: '目次', zhChapter: '中国語の章', noZhChapter: '対応する章なし', unsure: '不確か',
    edition: '注意：中国語訳の多くは書籍版で、Web 版と章や段落が一致しないことがあります。一致しない箇所は表示で区別します。',
    loadingChapter: 'この話を読み込んでいます…', prev: '前の話', next: '次の話', settings: '表示設定', openJa: '原文ページ', openZh: '訳文ページ',
    stats: s => `対応 ${s.ok} · 不確か ${s.weak} · 訳なし ${s.missing} · 原文なし ${s.extra}`,
    mark: { weak: '対応が不確か', missing: '対応する訳なし', truncated: '哔哩が返さなかった段落', extra: '対応する原文なし', merged: '前の段落とまとめて訳出' },
    from: { linovelib: '哔哩訳', megulit: 'MeguLit 翻訳' }, translating: '翻訳中…', partial: '哔哩軽小説はこの話の冒頭しか返さないため、以降の段落は「対応する訳なし」になります。',
    zhError: '中国語版を読み込めません：', foldImage: '挿絵（クリックで表示）',
    prefs: { lang: '言語', ja: '日本語', zh: '中国語', jazh: '日中', zhja: '中日', mode: '訳文', priority: '優先', parallel: '並列',
      translators: '訳文ソース', linovelib: '哔哩訳', megulit: 'MeguLit 翻訳', page: 'ページ送り', chapter: '話ごと', scroll: 'スクロール',
      foldImages: '挿絵をたたむ', indent: '字下げをそろえる', showSource: '訳文の出典を表示', fill: '訳がない段落を MeguLit で翻訳',
      keys: '← → で前後の話、1 / 2 で訳文ソースを切り替え' },
  },
  en: {
    sources: 'Built-in sources', sourcesHelp: 'Ready to use. Japanese originals come from Syosetu, Chinese translations from Linovelib, and the same work is paired for side-by-side reading.',
    syosetu: 'Syosetu (syosetu.com)', syosetuHelp: 'Japanese web novel originals. Not reachable from mainland China and some regions; set an HTTP proxy below or use a system-wide proxy.',
    linovelib: 'Linovelib (linovelib.com)', linovelibHelp: 'Chinese translations, mostly of the published edition; reachable from China. The site only gives scripts the first paragraphs of each page, so missing paragraphs are marked and can be filled by MeguLit translation.',
    enabled: 'Enabled', test: 'Test connection', testing: 'Testing…', ok: (route, ms) => `Reachable · ${route} · ${ms} ms`,
    proxyHelp: 'Only needed when Syosetu cannot be reached: enter your proxy app\'s HTTP port, e.g. http://127.0.0.1:7890, save, then use Test connection above.',
    siteHelp: 'Optional: an e-book download site (for PDF / EPUB in Discover). Not used for web novels.',
    route: { proxy: 'HTTP proxy', direct: 'Direct', relay: 'MeguLit relay', mirror: 'Third-party mirror' },
    reason: { unset: 'not set', 'not-deployed': 'not available yet', 'none-approved': 'none', timeout: 'timed out', network: 'unreachable', blocked: 'refused',
      challenge: 'needs a human check', rate: 'too many requests', server: 'site error', missing: 'not found', http: 'bad response', redirect: 'redirected' },
    errors: {
      WEBNOVEL_CHAPTER_UNAVAILABLE: 'The source did not provide this chapter. The site says it may lack approval or require reading permission.',
      WEBNOVEL_UNREACHABLE: 'The source cannot be reached.', WEBNOVEL_RATE_LIMIT: 'The source says too many requests. Try again later.', WEBNOVEL_CHALLENGE: 'The source wants a human check in a browser. MeguLit will not solve it for you.',
      WEBNOVEL_NOT_FOUND: 'The work or episode does not exist on the source.', WEBNOVEL_BAD_ID: 'That work ID or link was not recognised.', WEBNOVEL_SOURCE_DISABLED: 'This source is turned off in source settings.',
      WEBNOVEL_RESPONSE: 'The page could not be read. The site may have changed.', WEBNOVEL_INTERNAL: 'Something went wrong. Please send us the log.' },
    unreachableHint: 'No route worked. Set an HTTP proxy in Settings → Book sources, or turn on a system-wide proxy, then try again.',
    title: 'Bilingual reading', go: 'Search', back: 'Back', searching: 'Searching…', empty: 'No works found',
    hub: { label: 'Sources', catalog: ['Book catalog', 'Search title, author or ISBN'], syosetu: ['Syosetu', 'Japanese originals, Chinese paired for you'] },
    ask: { syosetu: 'Japanese title, author or N-code (n0000aa)' },
    start: 'Enter a Japanese title to find the original on Syosetu. Open a work and MeguLit looks up its Chinese edition on Linovelib and pairs them for side-by-side reading.',
    addShelf: 'Add to shelf', onShelf: 'On your shelf', adding: 'Adding…', added: 'Added to your shelf', goRead: 'Read', startRead: 'Read from episode 1', cancel: 'Cancel', retry: 'Retry',
    steps: ['Read contents', 'Find Chinese edition'], findingZh: 'Looking for the Chinese edition on Linovelib…', failedNext: 'You can retry. If it keeps failing, use Test connection in Settings → Book sources to see which route is down.',
    zhNoneFound: 'No Chinese edition of this work was found on Linovelib. Pair one by hand, or read in Japanese only.', similarity: n => `${n}% match`, manual: 'Pair by hand', manualHelp: 'Find this book on Linovelib, then paste its page link or number here.',
    recent: 'Recently read', episodes: n => `${n} episodes`, finished: 'Finished', ongoing: 'Ongoing', short: 'Short story',
    loadingWork: 'Reading the contents…', zhFound: 'Chinese edition', zhNone: 'No Chinese edition paired yet', zhOff: 'Linovelib is off; Japanese only',
    change: 'Change', pick: 'Use this', candidates: 'It may be one of these. Click to pair:', paste: 'Paste a Linovelib book link or number', confirm: 'Pair', browser: 'Search in browser',
    jaOnly: 'Japanese only', unpair: 'Unpair', auto: 'Find automatically', chapters: 'Contents', zhChapter: 'Chinese chapter', noZhChapter: 'No matching chapter', unsure: 'unsure',
    edition: 'Note: the Chinese text is usually the published edition, so chapters and paragraphs may not line up with the web version. Places that do not line up are marked.',
    loadingChapter: 'Loading this episode…', prev: 'Previous', next: 'Next', settings: 'Reading settings', openJa: 'Original page', openZh: 'Translation page',
    stats: s => `${s.ok} aligned · ${s.weak} unsure · ${s.missing} untranslated · ${s.extra} without original`,
    mark: { weak: 'May not match', missing: 'No matching translation', truncated: 'Linovelib did not send this paragraph', extra: 'No matching original', merged: 'Translated together with the previous paragraph' },
    from: { linovelib: 'Linovelib', megulit: 'MeguLit translation' }, translating: 'Translating…', partial: 'Linovelib only sent the first paragraphs of this episode; the rest are marked as untranslated.',
    zhError: 'Chinese edition not loaded: ', foldImage: 'Illustration (click to show)',
    prefs: { lang: 'Language', ja: 'Japanese', zh: 'Chinese', jazh: 'JA + ZH', zhja: 'ZH + JA', mode: 'Translations', priority: 'Preferred', parallel: 'Side by side',
      translators: 'Translation sources', linovelib: 'Linovelib', megulit: 'MeguLit translation', page: 'Paging', chapter: 'By episode', scroll: 'Scroll',
      foldImages: 'Fold illustrations', indent: 'Even indentation', showSource: 'Show translation source', fill: 'Fill missing paragraphs with MeguLit translation',
      keys: '← → previous / next episode, 1 / 2 switch translation source' },
  },
};
export const webMessages = locale => messages[locale] || messages.zh;

const STYLE = `
.nw-source{align-items:flex-start}.nw-source-text{flex:1;min-width:0}.nw-source-text .ns-help{margin:4px 0 0;color:var(--muted)}
.nw-source-actions{display:flex;align-items:center;gap:12px;flex-shrink:0}.nw-source-actions label{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12px}
.nw-status{margin:6px 0 0;font-size:12px;line-height:1.7;color:var(--muted);white-space:pre-line}
.nw-field{display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:4px;min-width:0;flex:1}.nw-field .ns-help{color:var(--muted)}.nw-status[data-state=ok]{color:#8fd1b4}.nw-status[data-state=fail]{color:var(--accent-light)}
.nw-hint{margin:-6px 0 14px;font-size:12px;line-height:1.7;color:var(--muted)}
.nw-page{max-width:980px;margin:0 auto;padding:4px 4px 48px}
.nw-back{display:inline-flex;align-items:center;gap:6px;color:var(--muted);padding:6px 10px;border-radius:10px;background:var(--surface);flex-shrink:0}.nw-back:hover{color:var(--text)}
.nw-list{display:grid;gap:8px;margin:0 0 20px;padding:0;list-style:none}.nw-item{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px 12px;background:var(--surface);border-radius:14px;padding:0 16px 0 0;color:var(--text)}
.nw-item:hover{background:var(--surface-hover)}.nw-item-open{flex:1 1 280px;min-width:0;text-align:left;padding:14px 16px;border-radius:14px;color:inherit}
.nw-item b{display:block;font-weight:600;font-family:var(--t-serif,serif);font-size:15px;overflow-wrap:anywhere}.nw-item small{display:block;color:var(--muted);margin-top:4px;line-height:1.6;overflow-wrap:anywhere}
.nw-shelf{flex-shrink:0;white-space:nowrap}.nw-item .nw-shelf{margin:10px 0}.nw-shelf[data-on]{border-color:#c9a24a66;color:#d8bd78}
.nw-muted{color:var(--muted);font-size:12px;line-height:1.8}.nw-error{color:var(--accent-light);font-size:13px;line-height:1.8;white-space:pre-line}
.nw-reader{--nw-size:18px;position:relative;--dl-gold:var(--g-gold,#edb56e);--dl-rule:var(--g-rule-strong,rgba(237,181,110,.24));--dl-hair:var(--g-rule,rgba(237,181,110,.11));--dl-ease:var(--g-ease,cubic-bezier(.2,.7,.2,1))}.nw-bar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 0 10px;background:var(--bg)}
.nw-bar h1{flex:1;font-size:16px;margin:0;font-weight:600;min-width:160px}.nw-bar select{max-width:260px}
.nw-prefs{flex-basis:100%;background:var(--surface);border-radius:16px;padding:14px 18px;margin:4px 0 0;box-shadow:0 10px 30px #0006;display:grid;gap:10px;font-size:13px}.nw-prefs[hidden]{display:none}
.nw-prefs fieldset{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}.nw-prefs legend{float:left;width:96px;color:var(--muted)}
.nw-prefs label{display:inline-flex;gap:6px;align-items:center;cursor:pointer}
.nw-text{font-family:var(--t-serif,"Noto Serif JP","Noto Serif SC",serif);font-size:var(--nw-size);line-height:1.9;padding:6px 0 0}
.nw-row{margin:0 0 .9em}.nw-row p{margin:0}.nw-row .nw-ja{color:var(--text)}.nw-row .nw-zh{color:var(--muted);font-size:.9em;margin-top:.15em}
.nw-reader[data-indent=on] .nw-row p{text-indent:1em}.nw-br{height:.9em}
.nw-row[data-state=weak] .nw-zh{text-decoration:underline dotted #c9a24a88;text-underline-offset:.3em}
.nw-mark{font-family:var(--ui-font,inherit);font-size:11px;color:#d8bd78;margin-left:.6em;text-indent:0;white-space:nowrap}
.nw-row[data-state=missing] .nw-mark,.nw-row[data-state=extra] .nw-mark{color:var(--accent-light)}
.nw-from{font-family:var(--ui-font,inherit);font-size:10px;color:var(--muted);margin-right:.5em;opacity:.8}
.nw-img img{max-width:100%;border-radius:10px;display:block;margin:8px auto}.nw-img summary{cursor:pointer;color:var(--muted);font-size:13px}
.nw-foot{display:flex;justify-content:space-between;gap:8px;margin:28px 0 0}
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
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    const prefs = { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
    if (!['ja', 'zh', 'jazh', 'zhja'].includes(prefs.lang)) prefs.lang = DEFAULTS.lang;
    if (!Array.isArray(prefs.translators)) prefs.translators = DEFAULTS.translators.slice();
    prefs.translators = prefs.translators.filter(id => DEFAULTS.translators.includes(id));
    return prefs;
  } catch { return { ...DEFAULTS, translators: DEFAULTS.translators.slice() }; }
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

/* ---------------- 书源设置 ---------------- */

export async function mountWebSourceSettings(host, { api, locale, esc, toast }) {
  ensureStyle();
  const w = webMessages(locale);
  host.innerHTML = `<form class="ns-card" data-web-sources>
      <h3 class="ns-card-title">${esc(w.sources)}</h3>
      <p class="nw-hint">${esc(w.sourcesHelp)}</p>
      ${['syosetu', 'linovelib'].map(id => `<div class="ns-row nw-source" data-source="${id}">
        <span class="nw-badge" aria-hidden="true">${esc([...w[id]][0])}</span>
        <div class="nw-source-text"><span class="ns-label">${esc(w[id])}</span>
          <p class="ns-help">${esc(w[id + 'Help'])}</p><div class="nw-chips" data-chips></div><p class="nw-status" data-status role="status"></p></div>
        <div class="nw-source-actions"><label>${esc(w.enabled)}<input type="checkbox" class="switch" name="${id}" checked></label>
          <button type="button" class="secondary" data-test="${id}">${esc(w.test)}</button></div>
      </div>`).join('')}
    </form>`;
  const form = host.querySelector('[data-web-sources]');
  const statusOf = id => form.querySelector(`[data-source="${id}"] [data-status]`);
  const show = state => {
    for (const source of state.sources || []) {
      form.elements[source.id].checked = source.enabled;
      const chips = form.querySelector(`[data-source="${source.id}"] [data-chips]`);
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
    try { show(await api('novel_web_config', { operation: 'save', enabled: { [event.target.name]: event.target.checked } })); }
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
      const result = await api('novel_web_test', { source: id });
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
   中文版不单独搜：打开作品时自动到哔哩轻小说找（services/novel/webnovel 的 counterpart），找不到再手动配对。 */
/* plainCover：书架的无封面书脊（web/novel-shelf.js），由书架页传进来；这里不直接引那个模块，服务端测试也要能加载本文件 */
export function mountWebNovel(host, { api, locale = 'zh', esc, toast, onView, onShelfChange, onOpenBook, lookup, plainCover }) {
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
  /* 从书架上的书直接进来时，作品页的「返回」回到那本书 */
  let leaveWork = null;
  /* 已在书架的作品：书源作品号 → 书架书号 */
  const shelved = new Map();
  const translations = new Map();
  const back = label => `<button type="button" class="nw-back" data-nw-back>‹ ${esc(label || w.back)}</button>`;
  const show = next => { view = next; onView?.(next); };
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
      ${recent.length ? `<p class="nw-muted">${esc(w.recent)}</p><ul class="nw-list">${recent.map(item => `<li class="nw-item"><button type="button" class="nw-item-open" data-nw-work="${esc(item.id)}"><b>${esc(item.title)}</b><small>${esc(item.author || '')}</small></button></li>`).join('')}</ul>` : ''}
      <p class="nw-muted">${esc(w.edition)}</p>
    </div>`;
  }
  const resultsHtml = () => !results ? `<p class="nw-muted">${esc(w.start)}</p>`
    : results.note ? `<p class="nw-muted">${esc(results.note)}</p>` : results.error ? `<p class="nw-error">${esc(results.error)}</p>` : resultList(results.items);
  const resultList = items => items.length ? `<ul class="nw-list">${items.map(item => `<li class="nw-item"><button type="button" class="nw-item-open" data-nw-work="${esc(item.id)}">
      <b>${esc(item.title)}</b><small>${esc([item.author, item.short ? w.short : w.episodes(item.episodes), item.finished === true ? w.finished : item.finished === false ? w.ongoing : ''].filter(Boolean).join(' · '))}</small>
      ${item.intro ? `<small>${esc(item.intro.slice(0, 120))}</small>` : ''}</button>${shelfButton(item.id)}</li>`).join('')}</ul>` : `<p class="nw-muted">${esc(w.empty)}</p>`;

  const browse = url => api('novel_web_open', { url }).catch(() => toast(w.errors.WEBNOVEL_INTERNAL));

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
        <div class="nw-hero-cover">${known?.title ? plainCover(known, esc, 'nw-card-cover') : '<span class="nw-skeleton nw-skeleton-cover"></span>'}</div>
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
    const ticket = ++workRequest;
    const current = () => alive && ticket === workRequest;
    leaveWork = leave;
    show('work');
    lookupHost.capsule(false);
    known ||= (results?.items || []).find(item => item.id === id) || readRecent().find(item => item.id === id);
    host.innerHTML = loadingHtml(known, 0);
    const failed = (result, step) => {
      host.innerHTML = loadingHtml(known, step, explain(w, result));
      host.querySelector('[data-nw-retry]').onclick = () => openWork(id, { chapter, leave, known });
    };
    const first = await api('novel_web_work', { id, pair: false }).catch(() => ({ error: 'WEBNOVEL_INTERNAL' }));
    if (!current()) return;
    if (first.error) { failed(first, 0); return; }
    work = first;
    if (first.shelfId) shelved.set(first.ja.id, first.shelfId);
    remember({ id: first.ja.id, title: first.ja.title, author: first.ja.author, episodes: first.ja.chapters.length });
    if (Number.isInteger(chapter) && work.ja.chapters[chapter] && !first.pairing) { openChapter(chapter); return; }
    if (!first.pairing) { paintWork(); return; }
    if (!Number.isInteger(chapter)) paintWork();
    const full = await api('novel_web_work', { id }).catch(() => ({ error: 'WEBNOVEL_INTERNAL' }));
    if (!current()) return;
    work = full.error ? { ...first, pairing: false, zhError: full } : full;
    /* 等中文版时用户可能已经点进某一话读了：那一话重新读一次带上中文，之后的话也都带上 */
    if (view === 'read' && reading) openChapter(reading.index, { keepScroll: true });
    else if (view === 'work' && Number.isInteger(chapter) && work.ja.chapters[chapter]) openChapter(chapter);
    else if (view === 'work') paintWork();
  }

  /* 配对卡：配上了写中文版书名和「更换」；没配上时候选做成可点的小卡（书名、作者、相似度，最像的在前，书名和作者都对不上的不列）；
     手动贴链接收进「手动配对」；「只读日文」是次要选项 */
  function pairPanel() {
    if (work.pairing) return `<section class="nw-pair" aria-busy="true"><p class="nw-busy" role="status"><span class="nw-spinner" aria-hidden="true"></span>${esc(w.findingZh)}</p></section>`;
    if (work.zhDisabled) return `<section class="nw-pair"><p class="nw-muted">${esc(w.zhOff)}</p></section>`;
    if (work.zh) {
      return `<section class="nw-pair" data-paired><span class="nw-chip" data-tone="gold">${esc(w.zhFound)}</span>
        <div class="nw-pair-title"><b>${esc(work.zh.title)}</b><small>${esc([work.zh.author, w.episodes(work.zh.chapters.filter(entry => !entry.extra).length)].filter(Boolean).join(' · '))}</small></div>
        <button type="button" class="nv-glass-cta nv-glass-quiet" data-nw-change>${esc(w.change)}</button></section>`;
    }
    const candidates = (work.candidates || []).filter(item => item.match.score > 0.25 && item.match.title >= 0.3)
      .sort((a, b) => b.match.score - a.match.score);
    return `<section class="nw-pair" data-unpaired>
      <p class="nw-pair-head">${esc(work.zhError ? w.zhError + explain(w, work.zhError) : candidates.length ? w.zhNone : w.zhNoneFound)}</p>
      ${candidates.length ? `<p class="nw-muted">${esc(w.candidates)}</p><div class="nw-candidates">${candidates.map(item =>
        `<button type="button" class="nw-candidate" data-nw-pick="${esc(item.id)}">${plainCover({ title: item.title }, esc, 'nw-candidate-cover')}
          <span><b>${esc(item.title)}</b><small>${esc(item.author || work.ja.author || '')}</small>
          <span class="nw-chip" ${item.match.sure ? 'data-tone="gold"' : ''}>${esc(w.similarity(Math.round(item.match.score * 100)))}</span></span></button>`).join('')}</div>` : ''}
      <details class="nw-manual"><summary>${esc(w.manual)}</summary>
        <p class="nw-muted">${esc(w.manualHelp)}</p>
        <form class="nw-pair-row" data-nw-paste><input name="zh" autocomplete="off" spellcheck="false" placeholder="${esc(w.paste)}" aria-label="${esc(w.paste)}">
          <button class="nv-glass-cta nv-glass-quiet">${esc(w.confirm)}</button>
          ${work.searchUrl ? `<button type="button" class="nw-link" data-nw-browser>${esc(w.browser)} ↗</button>` : ''}</form>
      </details>
      <div class="nw-pair-foot">${work.manual ? `<button type="button" class="nw-link" data-nw-auto>${esc(w.auto)}</button>` : `<button type="button" class="nw-link" data-nw-jaonly>${esc(w.jaOnly)}</button>`}</div>
    </section>`;
  }

  function paintWork() {
    show('work');
    lookupHost.capsule(false);
    let volume = null;
    const rows = work.ja.chapters.map((chapter, index) => {
      const head = chapter.volume && chapter.volume !== volume ? `<li class="nw-vol">${esc(chapter.volume)}</li>` : '';
      volume = chapter.volume;
      const match = work.chapters?.[index];
      const zh = match && match.zh !== null && work.zh ? work.zh.chapters[match.zh] : null;
      const note = !work.zh ? '' : zh ? `<span>${esc(zh.title)}</span>${match.sure ? '' : `<span class="nw-chip">${esc(w.unsure)}</span>`}` : `<span class="nw-none">—</span>`;
      return `${head}<li><button type="button" data-nw-read="${index}"><span class="nw-toc-ja">${esc(chapter.title)}</span><span class="nw-toc-zh">${note}</span></button></li>`;
    }).join('');
    const episodes = work.ja.chapters.length;
    host.innerHTML = `<div class="nw-page nw-work">
      <div class="nw-hero">
        <div class="nw-hero-cover">${plainCover(work.ja, esc, 'nw-card-cover')}</div>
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
  }

  async function savePair(payload) {
    try {
      await api('novel_web_pair', { id: work.ja.id, ...payload });
      await openWork(work.ja.id, { known: work.ja });
    } catch (error) { toast(w.errors[error.message] || w.errors.WEBNOVEL_BAD_ID); }
  }

  /* ---------------- 对照阅读 ---------------- */

  async function openChapter(index, { keepScroll = false, append = false } = {}) {
    const chapter = work.ja.chapters[index];
    if (!chapter) return;
    const ticket = ++request;
    const match = work.chapters?.[index];
    const zhChapter = work.zh && match && match.zh !== null ? work.zh.chapters[match.zh] : null;
    if (!append) {
      show('read');
      reading = { index, parts: [] };
      host.innerHTML = readerShell(chapter);
      bindPrefs();
      lookupHost.capsule(true);
    }
    const body = host.querySelector('[data-nw-text]');
    const loading = document.createElement('p');
    loading.className = 'nw-muted';
    loading.textContent = w.loadingChapter;
    body.append(loading);
    const result = await api('novel_web_chapter', {
      id: work.ja.id, chapter: chapter.id, zh: zhChapter ? work.zh.id : undefined,
      zhChapter: zhChapter?.id || undefined, zhIndex: zhChapter && !zhChapter.id ? match.zh : undefined,
    }).catch(() => ({ error: 'WEBNOVEL_INTERNAL' }));
    if (!alive || ticket !== request || view !== 'read') return;
    loading.remove();
    if (result.error) {
      const error = document.createElement('p');
      error.className = 'nw-error';
      error.textContent = explain(w, result);
      body.append(error);
      return;
    }
    reading.parts.push({ index, result });
    reading.index = index;
    body.insertAdjacentHTML('beforeend', chapterHtml(index, result));
    if (!keepScroll && !append) host.scrollIntoView?.({ block: 'start' });
    syncBar();
    saveProgress(index);
    fillMissing();
  }

  function readerShell(chapter) {
    const option = (name, value) => `<label><input type="radio" name="${name}" value="${value}" ${prefs[name] === value ? 'checked' : ''}>${esc(w.prefs[value])}</label>`;
    const check = name => `<label><input type="checkbox" name="${name}" ${prefs[name] ? 'checked' : ''}>${esc(w.prefs[name])}</label>`;
    return `<div class="nw-page nw-reader" data-lang="${prefs.lang}" data-indent="${prefs.indent ? 'on' : 'off'}">
      <div class="nw-bar">${back(w.chapters)}<h1 data-nw-title>${esc(chapter.title)}</h1>
        ${work.zh ? `<select data-nw-zhpick aria-label="${esc(w.zhChapter)}"></select>` : ''}
        ${shelved.has(work.ja.id) ? '' : shelfButton(work.ja.id)}
        <button type="button" class="secondary" data-nw-prefs aria-expanded="false">${esc(w.settings)}</button>
      <form class="nw-prefs" data-nw-prefform hidden>
        <fieldset><legend>${esc(w.prefs.lang)}</legend>${['ja', 'zh', 'jazh', 'zhja'].map(value => option('lang', value)).join('')}</fieldset>
        <fieldset><legend>${esc(w.prefs.mode)}</legend>${['priority', 'parallel'].map(value => option('mode', value)).join('')}</fieldset>
        <fieldset><legend>${esc(w.prefs.translators)}</legend>${DEFAULTS.translators.map((id, i) => `<label><input type="checkbox" name="tr-${id}" ${prefs.translators.includes(id) ? 'checked' : ''}>${i + 1} · ${esc(w.prefs[id])}</label>`).join('')}</fieldset>
        <fieldset><legend>${esc(w.prefs.page)}</legend>${['chapter', 'scroll'].map(value => option('page', value)).join('')}</fieldset>
        <fieldset><legend></legend>${['foldImages', 'indent', 'showSource', 'fill'].map(check).join('')}</fieldset>
        <p class="nw-muted">${esc(w.prefs.keys)}</p>
      </form></div>
      <div class="nw-text" data-nw-text></div>
      <div class="nw-foot" data-nw-foot><button type="button" class="secondary" data-nw-prev>‹ ${esc(w.prev)}</button>
        <span><button type="button" class="text-button" data-nw-open="ja">${esc(w.openJa)}</button>${work.zh ? ` <button type="button" class="text-button" data-nw-open="zh">${esc(w.openZh)}</button>` : ''}</span>
        <button type="button" class="secondary" data-nw-next>${esc(w.next)} ›</button></div>
    </div>`;
  }

  /* 点读、拖选：和游戏阅读层同一张点读框（web/lookup-host.js）。整个页面只绑一次，阅读页重画不用重绑 */
  const lookups = new AbortController();
  bindTextLookup({
    root: host, signal: lookups.signal,
    blockOf: node => view === 'read' ? node?.closest?.('.nw-ja') || null : null,
    contextOf: block => {
      const [part, index] = String(block.closest('[data-key]')?.dataset.key || '').split(':').map(Number);
      const row = reading?.parts.find(entry => entry.index === part)?.result.align.rows[index];
      const translation = row ? zhLines(row, `${part}:${index}`).find(line => !line.pending && line.text)?.text || '' : '';
      return { link: reading?.parts.at(-1)?.result.ja?.url || '', title: work?.ja.title || '', translation };
    },
  });

  function syncBar() {
    const chapter = work.ja.chapters[reading.index];
    const title = host.querySelector('[data-nw-title]');
    if (title) title.textContent = chapter.title;
    host.querySelector('[data-nw-prev]').disabled = reading.parts[0].index <= 0;
    host.querySelector('[data-nw-next]').disabled = reading.index >= work.ja.chapters.length - 1;
    host.querySelector('[data-nw-foot]').hidden = prefs.page === 'scroll' && reading.index < work.ja.chapters.length - 1;
    const select = host.querySelector('[data-nw-zhpick]');
    if (select) {
      const current = work.chapters?.[reading.index]?.zh;
      select.innerHTML = `<option value="">${esc(w.noZhChapter)}</option>` + work.zh.chapters.map((entry, i) => entry.extra ? '' :
        `<option value="${i}" ${i === current ? 'selected' : ''}>${esc((entry.volume ? entry.volume.slice(-14) + ' · ' : '') + entry.title)}</option>`).join('');
    }
    if (prefs.page === 'scroll') watchEnd();
  }

  /* 一行译文：按偏好挑来源（优先：第一个有的；并列：都列） */
  function zhLines(row, key) {
    const out = [];
    for (const id of prefs.translators) {
      const text = id === 'linovelib' ? (row.zh || []).join('') : translations.get(key);
      if (id === 'megulit' && !prefs.fill) continue;
      if (id === 'megulit' && text === undefined && row.ja && (!row.zh?.length || row.state === 'weak')) out.push({ id, text: '', pending: true });
      else if (text) out.push({ id, text });
      if (prefs.mode === 'priority' && out.length && !out.at(-1).pending) break;
    }
    return prefs.mode === 'priority' ? out.slice(0, 1) : out;
  }

  const lead = /^[\s　]+/;
  /* 有分词结果（服务端走日报的 paragraphTokens）时用日报的 paragraphHTML：注音 + 可点的 .rd-t 词 */
  const jaHtml = block => {
    if (block.tokens?.length) {
      let tokens = block.tokens;
      if (prefs.indent) {
        const first = tokens.findIndex(token => token.s.replace(lead, ''));
        tokens = first < 0 ? [] : [{ ...tokens[first], s: tokens[first].s.replace(lead, '') }, ...tokens.slice(first + 1)];
      }
      return paragraphHTML({ text: block.text, tokens }, esc);
    }
    return plainJaHtml(block);
  };
  const plainJaHtml = block => {
    const plain = prefs.indent ? block.text.replace(lead, '') : block.text;
    if (!block.ruby) return esc(plain);
    let trimmed = !prefs.indent;
    return block.ruby.map(seg => {
      let text = seg.text;
      if (!trimmed) { text = text.replace(lead, ''); trimmed = Boolean(text); }
      return seg.rt ? `<ruby>${esc(text)}<rt>${esc(seg.rt)}</rt></ruby>` : esc(text);
    }).join('');
  };

  function chapterHtml(index, result) {
    const parts = [];
    if (reading.parts.length > 1) parts.push(`<h2 class="nw-muted">${esc(work.ja.chapters[index].title)}</h2>`);
    const s = result.align?.stats;
    if (result.zh) parts.push(`<p class="nw-muted">${esc(w.stats(s))}${result.zh.complete ? '' : ' · ' + esc(w.partial)}</p>`);
    else if (result.zhError) parts.push(`<p class="nw-error">${esc(w.zhError + explain(w, result.zhError))}</p>`);
    result.align.rows.forEach((row, i) => {
      if (row.t === 'br') { parts.push('<div class="nw-br"></div>'); return; }
      if (row.t === 'img') {
        const img = `<img src="${esc(row.src)}" loading="lazy" referrerpolicy="no-referrer" alt="">`;
        parts.push(`<div class="nw-img">${prefs.foldImages ? `<details><summary>${esc(w.foldImage)}</summary>${img}</details>` : img}</div>`);
        return;
      }
      const key = `${index}:${i}`;
      const mark = state => prefs.showSource && result.zh && state !== 'ok' ? `<span class="nw-mark" data-lookup-skip>${esc(row.reason === 'truncated' ? w.mark.truncated : w.mark[state] || '')}</span>` : '';
      const ja = row.ja && prefs.lang !== 'zh' ? `<p class="nw-ja" lang="ja">${jaHtml(row.ja)}${prefs.lang === 'ja' ? '' : mark(row.state)}</p>` : '';
      const zh = prefs.lang === 'ja' ? '' : zhLines(row, key).map(line => `<p class="nw-zh" lang="zh-CN" data-from="${line.id}">${prefs.showSource ? `<span class="nw-from">${esc(w.from[line.id])}</span>` : ''}${esc(line.pending ? w.translating : line.text)}${!row.ja ? mark(row.state) : ''}</p>`).join('');
      if (!ja && !zh) return;
      const ordered = prefs.lang === 'zhja' || prefs.lang === 'zh' ? zh + ja : ja + zh;
      parts.push(`<div class="nw-row" data-state="${row.state}" data-key="${key}">${ordered}</div>`);
    });
    return `<section data-part="${index}">${parts.join('')}</section>`;
  }

  /* MeguLit 翻译补缺：只翻还没有汉化（或汉化可能不对应）的日文段落，按批走现有 daily_translate 通道 */
  async function fillMissing() {
    if (!prefs.fill || !prefs.translators.includes('megulit') || prefs.lang === 'ja') return;
    const ticket = request;
    for (const part of reading.parts) {
      const todo = part.result.align.rows.map((row, i) => ({ row, key: `${part.index}:${i}` }))
        .filter(({ row, key }) => row.ja && (!row.zh?.length || row.state === 'weak') && !translations.has(key));
      for (let start = 0; start < todo.length; start += 18) {
        const batch = todo.slice(start, start + 18);
        let texts = [];
        try {
          const result = await api('daily_translate', { texts: batch.map(entry => entry.row.ja.text), target: 'zh' });
          texts = Array.isArray(result) ? result : result?.texts || [];
        } catch { texts = []; }
        if (!alive || ticket !== request) return;
        batch.forEach((entry, i) => translations.set(entry.key, String(texts[i] || '')));
        rerender();
      }
    }
  }

  function rerender() {
    const body = host.querySelector('[data-nw-text]');
    if (!body || !reading) return;
    const root = host.querySelector('.nw-reader');
    root.dataset.lang = prefs.lang;
    root.dataset.indent = prefs.indent ? 'on' : 'off';
    const scroll = document.scrollingElement?.scrollTop;
    body.innerHTML = reading.parts.map(part => chapterHtml(part.index, part.result)).join('');
    if (scroll != null) document.scrollingElement.scrollTop = scroll;
  }

  function bindPrefs() {
    const form = host.querySelector('[data-nw-prefform]');
    host.querySelector('[data-nw-prefs]').onclick = event => {
      form.hidden = !form.hidden;
      event.currentTarget.setAttribute('aria-expanded', String(!form.hidden));
    };
    form.onchange = event => {
      const input = event.target;
      if (input.name.startsWith('tr-')) {
        const id = input.name.slice(3);
        prefs.translators = DEFAULTS.translators.filter(entry => entry === id ? input.checked : prefs.translators.includes(entry));
      } else if (input.type === 'radio') prefs[input.name] = input.value;
      else prefs[input.name] = input.checked;
      savePrefs(prefs);
      rerender();
      syncBar();
      fillMissing();
    };
  }

  let endObserver;
  function watchEnd() {
    endObserver?.disconnect();
    if (!('IntersectionObserver' in window)) return;
    const foot = host.querySelector('[data-nw-text]');
    const sentinel = document.createElement('div');
    foot.append(sentinel);
    endObserver = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting) || prefs.page !== 'scroll' || reading.loading) return;
      endObserver.disconnect();
      sentinel.remove();
      if (reading.index < work.ja.chapters.length - 1) openChapter(reading.index + 1, { append: true });
    }, { rootMargin: '600px' });
    endObserver.observe(sentinel);
  }

  function step(delta) {
    if (view !== 'read') return;
    const next = (delta < 0 ? reading.parts[0].index : reading.index) + delta;
    if (next >= 0 && next < work.ja.chapters.length) openChapter(next);
  }

  function onKey(event) {
    if (!alive || view !== 'read' || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    if (/^(?:INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'radio' && document.activeElement.type !== 'checkbox') return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
    else if (/^[12]$/.test(event.key)) {
      const id = DEFAULTS.translators[Number(event.key) - 1];
      if (prefs.mode === 'priority') prefs.translators = [id, ...DEFAULTS.translators.filter(entry => entry !== id)];
      else prefs.translators = prefs.translators.includes(id) ? prefs.translators.filter(entry => entry !== id) : DEFAULTS.translators.filter(entry => entry === id || prefs.translators.includes(entry));
      savePrefs(prefs);
      const form = host.querySelector('[data-nw-prefform]');
      for (const entry of DEFAULTS.translators) if (form) form.elements['tr-' + entry].checked = prefs.translators.includes(entry);
      rerender();
      fillMissing();
    }
  }
  addEventListener('keydown', onKey);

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
    else if (target.matches('[data-nw-change]')) { work = { ...work, zh: null, manual: true }; paintWork(); }
    else if (target.matches('[data-nw-jaonly]')) savePair({ zh: null });
    else if (target.matches('[data-nw-auto]')) savePair({ zh: '' });
    else if (target.matches('[data-nw-browser]')) browse(work.searchUrl);
    else if (target.dataset.nwOpen) {
      const part = reading?.parts.at(-1)?.result;
      const url = target.dataset.nwOpen === 'ja' ? part?.ja?.url : part?.zh?.url || work.zh?.url;
      if (url) browse(url);
    }
    else if (target.matches('[data-nw-prev]')) step(-1);
    else if (target.matches('[data-nw-next]')) step(1);
  };
  host.onsubmit = event => {
    event.preventDefault();
    const form = event.target;
    if (form.matches('[data-nw-paste]')) { const zh = form.elements.zh.value.trim(); if (zh) savePair({ zh }); }
  };
  host.onchange = async event => {
    if (!event.target.matches('[data-nw-zhpick]')) return;
    const value = event.target.value;
    const chapter = work.ja.chapters[reading.index];
    const zhChapter = value === '' ? null : work.zh.chapters[Number(value)];
    try {
      await api('novel_web_pair', { id: work.ja.id, chapter: chapter.id, zhChapter: zhChapter ? (zhChapter.id || '#' + value) : null });
      work.chapters[reading.index] = { zh: zhChapter ? Number(value) : null, score: 1, sure: true, manual: true };
      openChapter(reading.index);
    } catch { toast(w.errors.WEBNOVEL_INTERNAL); }
  };

  home();
  return {
    search: searchFor,
    openWork,
    /* 来源只剩成为小说家吧：参数不用了，名字留着（发现页和以后的统一搜索都按这个调） */
    setSource() { results = null; leaveWork = null; ++request; ++workRequest; home(); },
    destroy() { alive = false; ++request; ++workRequest; endObserver?.disconnect(); removeEventListener('keydown', onKey); lookups.abort(); lookupHost.capsule(false); },
    _state: () => ({ view, work, reading, prefs }),
  };
}
