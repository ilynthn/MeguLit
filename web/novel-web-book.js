// SPDX-License-Identifier: GPL-3.0-or-later
/* 网文日中对照阅读页的「书」：真实书本 / 瀑布流 / 普通文档三种读法，翻页方向、竖排横排在三种读法里都能用。
   分页按真实版面来：每一页是一个和屏幕上同样大小、同样字体的盒子，正文的块（句对、插图、空行）一块一块往里放，
   放不下就换页；一块大到一页放不下时按字（分好词的按词）切开，后半截带着同一个 data-key 去下一页，点读、选句不受影响。
   换字号、换窗口、换字体都重新分页，用「这一页第一块的序号」找回原来的位置。
   控件按桌面阅读软件的习惯放：右上角常驻一组低调的图标（目录、阅读设置、点读与翻译设置、全屏），
   鼠标移到顶边 / 底边才浮出完整的顶栏 / 底栏，正文上的点击只留给点读和选句。 */
import { BUNDLED, loadUsedFonts, systemFonts, stackOf, typeStyle } from './novel-reader-type.js';
import { bindTextLookup, lookupHost } from './lookup-host.js';
import { bindPageCurlEdges, openPageCurl } from './novel-page-curl.js';
import { placeSeg, placeSegs, pressSeg, segHtml } from './novel-seg.js';
import { MAX_THEMES, THEMES, THEME_KEYS, PAPER_TO_THEME, cleanTheme, contrast, exportTheme, importTheme, themeName } from './novel-web-themes.js';

export const VIEWS = ['book', 'flow', 'doc'];
export const LAYOUT_DEFAULTS = Object.freeze({
  book: Object.freeze({ size: 18, track: 0.04, lh: 1.8, para: 0.3, margin: 44, cols: 0, scale: 0 }),
  flow: Object.freeze({ size: 19, track: 0.02, lh: 1.9, para: 0.9, margin: 48, scale: 0 }),
  doc: Object.freeze({ size: 18, track: 0.02, lh: 1.85, para: 0.6, margin: 56, cols: 0, step: 'screen', scale: 0, ratio: 'fit' }),
});
/* 整体大小（scale，0 = 适应窗口），和版式一起按模式存：书本是百分比（100% = 页高 720px，宽高等比，页边和书脊跟着缩，字号不变），
   普通文档是每页的宽度、瀑布流是正文那一栏的宽度（竖排是栏高），单位 px。[最小, 最大, 步长, 快捷键一下走多少] */
export const SIZE_RANGE = Object.freeze({ book: Object.freeze([50, 200, 5, 10]), doc: Object.freeze([280, 1600, 20, 40]), flow: Object.freeze([360, 1800, 20, 40]) });
const BOOK_BASE_H = 720;
/* 普通文档的页面比例（高 / 宽）：fit = 高度适应窗口；A4 和文库本（A6）同是 1:√2；3:4 像平板竖放；16:9 横向。比例定了页高 = 页宽 × 比例，高过窗口就等比收窄 */
export const PAGE_RATIOS = Object.freeze({ fit: 0, iso: Math.SQRT2, '3:4': 4 / 3, '16:9': 9 / 16 });
export function cleanScale(view, value) {
  const n = Number(value);
  if (!n || !Number.isFinite(n) || !SIZE_RANGE[view]) return 0;
  const [min, max, step] = SIZE_RANGE[view];
  return Math.min(max, Math.max(min, Math.round(n / step) * step));
}
/* 每屏页数（0 = 自动），和版式一起按模式存：书本最多摊开两页，普通文档最多并排四页 */
export const PAGE_COLUMNS = Object.freeze({ book: Object.freeze([0, 1, 2]), doc: Object.freeze([0, 1, 2, 3, 4]) });
const DOC_GAP = 28, DOC_MAX_W = 900, DOC_MIN_W = 280;
/* 「自动」时每页正文至少要有这么宽才再多放一页：横排一行至少 28 个字，竖排一页至少 12 行 */
const COMFORT = { h: 28, v: 12 };
export const LAYOUT_RANGE = Object.freeze({ size: [13, 34, 1], track: [-0.05, 0.3, 0.01], lh: [1.2, 3, 0.05], para: [0, 2, 0.05], margin: [12, 120, 2] });
const HINT_KEY = 'megulit-novel-web-hint';
const FONT_DB = 'megulit-novel-fonts';
const AUTO_FONT = { ja: '"Yu Mincho", "YuMincho", "MeguLit Serif", "Noto Serif JP", serif', zh: '"Noto Serif SC", "Songti SC", "SimSun", serif' };
/* 注音、译文相对正文的大小：[最小, 最大, 一步, 默认]。注音和 Alt+T 的「注音大小」一样按正文字号的比例算；默认是原来写死在 CSS 里的 .5em、.84em */
export const TEXT_RANGE = Object.freeze({ ruby: Object.freeze([0.3, 0.8, 0.05, 0.5]), tr: Object.freeze([0.6, 1, 0.04, 0.84]) });
const textScale = (key, value) => {
  const [min, max, step, fallback] = TEXT_RANGE[key], n = Number(value);
  return value != null && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n / step) * step)) : fallback;
};

/* 旧设置（page: chapter / scroll）迁过来：滚动读的人进瀑布流，其余进书本 */
export function cleanBookPrefs(prefs, saved = {}) {
  if (!VIEWS.includes(prefs.view)) prefs.view = saved.page === 'scroll' ? 'flow' : 'book';
  if (!['h', 'v'].includes(prefs.writing)) prefs.writing = 'h';
  if (!['ltr', 'rtl'].includes(prefs.turn)) prefs.turn = prefs.writing === 'v' ? 'rtl' : 'ltr';
  /* 阅读主题：内置 10 套 + 自己的；旧的「纸色」迁到最接近的主题 */
  prefs.themes = (Array.isArray(prefs.themes) ? prefs.themes : []).map(cleanTheme).filter(Boolean).slice(0, MAX_THEMES);
  const known = id => THEMES.some(theme => theme.id === id) || prefs.themes.some(theme => theme.id === id);
  if (!known(prefs.theme)) prefs.theme = PAPER_TO_THEME[prefs.paper] || 'cloud-dancer';
  delete prefs.paper;
  const layout = prefs.layout && typeof prefs.layout === 'object' ? prefs.layout : {};
  /* 普通文档的「自动」每屏页数只给新用户：已经有阅读设置、但还没存过每屏页数的老用户迁成单页，版面和以前一样 */
  const existing = Object.keys(saved || {}).length > 0;
  prefs.layout = {};
  for (const view of VIEWS) {
    const from = layout[view] && typeof layout[view] === 'object' ? layout[view] : {};
    prefs.layout[view] = {};
    for (const [key, [min, max]] of Object.entries(LAYOUT_RANGE)) {
      const n = Number(from[key]);
      prefs.layout[view][key] = from[key] != null && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : LAYOUT_DEFAULTS[view][key];
    }
    if (PAGE_COLUMNS[view]) prefs.layout[view].cols = from.cols == null ? (view === 'doc' && existing ? 1 : 0) : PAGE_COLUMNS[view].includes(Number(from.cols)) ? Number(from.cols) : 0;
    if (view === 'doc') prefs.layout[view].step = from.step === 'page' ? 'page' : 'screen';
    prefs.layout[view].scale = cleanScale(view, from.scale);
    if (view === 'doc') prefs.layout[view].ratio = Object.hasOwn(PAGE_RATIOS, from.ratio) ? from.ratio : 'fit';
  }
  const fonts = prefs.fonts && typeof prefs.fonts === 'object' ? prefs.fonts : {};
  const font = value => typeof value === 'string' && value && value.length < 120 ? value : 'auto';
  prefs.fonts = { ja: font(fonts.ja), zh: font(fonts.zh), ruby: font(fonts.ruby) };
  /* 注音显不显示、多大，译文多大；旧设置里没有这几项：显示注音，大小和原来一样 */
  const ruby = prefs.ruby && typeof prefs.ruby === 'object' ? prefs.ruby : {};
  prefs.ruby = { show: ruby.show !== false, scale: textScale('ruby', ruby.scale) };
  prefs.trScale = textScale('tr', prefs.trScale);
  return prefs;
}

const text = {
  zh: {
    toc: '目录', settings: '阅读设置', megulit: '点读与翻译设置', megulitHelp: '翻译、学习、语音、外观',
    mgTabs: { translate: ['翻译', '翻译引擎、API Key、结合前文'], bilingual: ['译文', '这本书用哪种译文，日文中文怎么排'], learn: ['学习', '释义语言、分词注音、Anki 制卡'], voice: ['语音', '朗读的声音、音量语速、自动朗读'], misc: ['外观', '点读框和面板的样子、快捷胶囊'] }, mgBack: '返回点读与翻译设置',
    fullscreen: '全屏', exitFullscreen: '退出全屏', prevChapter: '上一话', nextChapter: '下一话', prevPage: '上一页', nextPage: '下一页',
    chapterOf: (a, b) => `第 ${a} 话 · 共 ${b} 话`, pageOf: (a, b) => `${a} / ${b}`, percent: n => `${n}%`, scrub: '在这一话里跳页',
    view: '阅读模式', views: { book: '真实书本', flow: '瀑布流', doc: '普通文档' },
    viewNotes: { book: '双页摊开，纸张和书脊，卷页翻动', flow: '整话连成一卷，滚动着读', doc: '平面分页，像翻文档' },
    writing: '文字方向', writings: { h: '横排', v: '竖排' }, turn: '翻页方向', turns: { rtl: '从右往左', ltr: '从左往右' },
    layoutOf: name => `「${name}」的版式`, layoutNote: '每种模式各存一套，切换模式时用它自己的。',
    fields: { size: '字号', track: '字间距', lh: '行距', para: '段间距', margin: '页边距' }, marginBook: '版心留白',
    cols: '每屏页数', colsLabels: ['自动', '单页', '双页', '三页', '四页'], colsNow: n => `现在 ${n} 页`,
    colsNote: '自动：窗口放得下几页就并排几页，每页一行的字数保持在读着舒服的范围。', colsNoteBook: '自动：窗口够宽就双页摊开，窄了单页。',
    step: '翻页', steps: { screen: '一次翻一屏', page: '一次翻一页' },
    sizeTitle: { book: '书本大小', doc: '页面宽度', flow: '栏宽', flowV: '栏高' }, sizeModes: { fit: '适应窗口', custom: '自定义' }, sizeLabel: '大小',
    sizeNote: { book: '整本书等比缩放，书脊和页边跟着变，字号不变。', doc: '每页多宽、多高；每屏页数选「自动」时按这个宽度算能并排几页。', flow: '正文这一栏多宽。', flowV: '正文这一栏多高。' },
    ratio: '页面高度', ratios: { fit: '适应窗口', iso: 'A4 / 文库本', '3:4': '3:4', '16:9': '16:9 横向' },
    sizeKeys: 'Ctrl + 滚轮或 Ctrl + = / Ctrl + − 调整，Ctrl + 0 回到适应窗口。', sizeNow: v => `现在 ${v}`, sizeShrunk: v => `窗口放不下，已缩到 ${v}`,
    reset: '恢复默认', resetAll: '这个模式全部恢复默认',
    auto: '自动', bundled: 'MeguLit 自带', imported: '导入的字体', system: '本机字体',
    findFont: '找字体', importFont: '导入字体文件', importFailed: '这个文件不是能用的字体', importedOne: name => `已导入「${name}」`, noFont: '没有找到',
    theme: '阅读主题', themeNote: '配色取自 Pantone 年度色、Dulux Colour Awards 获奖色板、Material 暗色规范和日本传统色，小字是出处。',
    themeGroups: { light: '亮色', dark: '暗色', mine: '我的主题' }, themeNew: '以当前主题新建', themeImport: '导入主题',
    themeImportHint: '把导出的主题文本粘贴到这里', themeImportGo: '导入', themeImportBad: '这段文字不是 MeguLit 阅读主题',
    themeEdit: '编辑', themeDelete: '删除', themeExport: '导出', themeExported: '主题文本已复制，也可以从下面框里复制', themeDone: '完成',
    themeName: '名字', themeColors: { paper: '纸张底色', ink: '正文', tr: '译文', ruby: '注音', accent: '强调色' }, texture: '纸纹', shade: '页边阴影',
    themeFull: n => `自己的主题最多 ${n} 套，先删掉几套再新建或导入。`,
    contrastOf: (label, n, ok) => `${label}对比度 ${n}:1${ok ? '' : '（偏低，长时间读会累）'}`, mine: '自定义', copyOf: name => `${name} 副本`,
    bilingual: '对照', keys: '快捷键',
    keyList: [['← →', '翻页（跟着翻页方向）'], ['PageUp / PageDown / 空格', '上一页 / 下一页'], ['滚轮', '翻页（瀑布流里是滚动）'], ['T', '目录'], ['S', '阅读设置'], ['M', '点读与翻译设置'], ['F', '全屏'], ['Ctrl + 滚轮 / Ctrl + = / Ctrl + −', '调整当前模式的整体大小'], ['Ctrl + 0', '整体大小适应窗口'], ['Esc', '关掉抽屉'], ['1 / 2', '本书译文：配对译文 / API 翻译']],
    tabs: { chapters: '章节', pictures: '插图', pair: '汉化对应' }, findChapter: '搜章节名', noPictures: '这一话没有插图',
    pairNote: '本话对应中文版的哪一章，点一下改。', noZh: '不对应汉化', close: '关闭',
    hint: '目录和阅读设置在右上角。鼠标移到顶边或底边会浮出章节和进度，← → 翻页；点正文是点读。', gotIt: '知道了',
    sourceOf: list => `本话译文：${list[0]}`,
    setBack: '返回阅读设置', smaller: '字小一点', larger: '字大一点', sizeOf: name => `「${name}」的字号，每种模式各存一套`,
    layoutPage: '排版', layoutHelp: '页面大小、每屏页数、字间距、行距、段间距、页边距、缩进',
    textTitle: '文字', text: { main: '正文', ruby: '注音', tr: '译文' }, rubyShow: '显示注音', rubyAuto: '跟正文', langNames: { ja: '日文', zh: '中文' },
    textFont: name => `${name}字体`, textSize: name => `${name}大小`, trHidden: '只显示一种语言，没有译文',
    themeAll: '全部主题', themeAllHelp: n => `亮色 5 套、暗色 5 套${n ? `、我的 ${n} 套` : ''}，可以新建和导入`,
    bilingualMoved: '译文与对照在 ✦ → 译文', indentNote: '日文段首统一空一格，不管原文怎么空',
    bookSource: '本书译文', sourceNames: { linovelib: '配对译文', megulit: 'API 翻译' }, chapterNow: name => `这一话：${name}`, jaOnly: '只显示日文',
    sourceRule: '一本书只用一种译文，一话里从不把机翻和汉化混排。', noZhYet: '这本书还没有配上中文版，只能用 API 翻译。',
    fallback: '汉化对不齐的话，这一话整话改用 API 翻译', fallbackNote: '关掉就是「仅汉化」：对不齐的那一话只显示日文，不调任何翻译接口。',
    engineOf: name => `引擎：${name}`, engineUser: '你在「翻译」里配置的 API', noApi: '还没有配置翻译 API', engineSettings: '换翻译引擎',
    show: '显示', langNotes: { ja: '只看日文', zh: '只看中文，用正文的字号和颜色', jazh: '日文为主，中文小一号跟在后面', zhja: '中文为主，日文小一号跟在后面' },
    weight: '主次', weightNotes: { priority: '排在前面的语言为主，另一种小一号、颜色淡一点', parallel: '两种语言一样大、一样深' }, weightOne: '只显示一种语言时用不到',
    loading: '正在读取本话…', layingOut: '正在排版…', zoom: '查看大图', openSource: '在网页上打开',
  },
  en: {
    toc: 'Contents', settings: 'Reading settings', megulit: 'Lookup & translation', megulitHelp: 'Translation, learning, voice, appearance',
    mgTabs: { translate: ['Translation', 'Engine, API key, earlier lines as context'], bilingual: ['Translation text', 'Which translation this book uses, how Japanese and Chinese are arranged'], learn: ['Learning', 'Gloss language, tokenizer and furigana, Anki cards'], voice: ['Voice', 'Read-aloud voice, volume and speed, auto read'], misc: ['Appearance', 'Lookup card and panel look, quick capsule'] }, mgBack: 'Back to lookup & translation',
    fullscreen: 'Full screen', exitFullscreen: 'Exit full screen', prevChapter: 'Previous', nextChapter: 'Next', prevPage: 'Previous page', nextPage: 'Next page',
    chapterOf: (a, b) => `Episode ${a} of ${b}`, pageOf: (a, b) => `${a} / ${b}`, percent: n => `${n}%`, scrub: 'Jump within this episode',
    view: 'Reading mode', views: { book: 'Book', flow: 'Scroll', doc: 'Pages' },
    viewNotes: { book: 'Open spread, paper and spine, page curl', flow: 'One continuous scroll per episode', doc: 'Flat pages, like a document' },
    writing: 'Text direction', writings: { h: 'Horizontal', v: 'Vertical' }, turn: 'Page order', turns: { rtl: 'Right to left', ltr: 'Left to right' },
    layoutOf: name => `Layout for ${name}`, layoutNote: 'Each mode keeps its own layout.',
    fields: { size: 'Font size', track: 'Letter spacing', lh: 'Line height', para: 'Paragraph gap', margin: 'Margins' }, marginBook: 'Page margins',
    cols: 'Pages per screen', colsLabels: ['Auto', 'One', 'Two', 'Three', 'Four'], colsNow: n => `showing ${n}`,
    colsNote: 'Auto: as many pages side by side as the window holds, keeping each line a comfortable length.', colsNoteBook: 'Auto: an open spread when the window is wide enough, one page when it is narrow.',
    step: 'Turn by', steps: { screen: 'Whole screen', page: 'One page' },
    sizeTitle: { book: 'Book size', doc: 'Page width', flow: 'Column width', flowV: 'Column height' }, sizeModes: { fit: 'Fit window', custom: 'Custom' }, sizeLabel: 'Size',
    sizeNote: { book: 'Scales the whole book evenly; spine and margins follow, font size stays.', doc: 'How wide and tall each page is. With Auto pages per screen, the width decides how many pages fit side by side.', flow: 'How wide the text column is.', flowV: 'How tall the text column is.' },
    ratio: 'Page height', ratios: { fit: 'Fit window', iso: 'A4 / bunko', '3:4': '3:4', '16:9': '16:9 landscape' },
    sizeKeys: 'Ctrl + wheel or Ctrl + = / Ctrl + − to adjust, Ctrl + 0 to fit the window.', sizeNow: v => `now ${v}`, sizeShrunk: v => `Too big for the window; shrunk to ${v}`,
    reset: 'Reset', resetAll: 'Reset this mode',
    auto: 'Auto', bundled: 'Bundled with MeguLit', imported: 'Imported', system: 'Installed fonts',
    findFont: 'Find a font', importFont: 'Import a font file', importFailed: 'That file is not a usable font', importedOne: name => `Imported ${name}`, noFont: 'No match',
    theme: 'Reading theme', themeNote: 'Colours come from Pantone Colors of the Year, Dulux Colour Awards winning palettes, Material dark-theme guidance and traditional Japanese colours; the small print names the source.',
    themeGroups: { light: 'Light', dark: 'Dark', mine: 'My themes' }, themeNew: 'New from current theme', themeImport: 'Import a theme',
    themeImportHint: 'Paste an exported theme here', themeImportGo: 'Import', themeImportBad: 'That text is not a MeguLit reading theme',
    themeEdit: 'Edit', themeDelete: 'Delete', themeExport: 'Export', themeExported: 'Theme copied; you can also copy it from the box below', themeDone: 'Done',
    themeName: 'Name', themeColors: { paper: 'Paper', ink: 'Text', tr: 'Translation', ruby: 'Furigana', accent: 'Accent' }, texture: 'Paper grain', shade: 'Edge shadow',
    themeFull: n => `You can keep up to ${n} custom themes. Delete some before creating or importing more.`,
    contrastOf: (label, n, ok) => `${label} contrast ${n}:1${ok ? '' : ' (low; tiring over long reads)'}`, mine: 'Custom', copyOf: name => `${name} copy`,
    bilingual: 'Bilingual', keys: 'Shortcuts',
    keyList: [['← →', 'Turn the page (follows page order)'], ['PageUp / PageDown / Space', 'Previous / next page'], ['Wheel', 'Turn the page (scrolls in Scroll mode)'], ['T', 'Contents'], ['S', 'Reading settings'], ['M', 'Lookup & translation'], ['F', 'Full screen'], ['Ctrl + wheel / Ctrl + = / Ctrl + −', 'Resize the book, page or column'], ['Ctrl + 0', 'Fit the size to the window'], ['Esc', 'Close the drawer'], ['1 / 2', 'This book: the paired translation / API translation']],
    tabs: { chapters: 'Episodes', pictures: 'Pictures', pair: 'Chinese match' }, findChapter: 'Search episodes', noPictures: 'No pictures in this episode',
    pairNote: 'Select the Chinese chapter that matches this episode.', noZh: 'No Chinese chapter', close: 'Close',
    hint: 'Contents and settings are at the top right. Move the mouse to the top or bottom edge for episodes and progress; ← → turn pages; clicking the text looks words up.', gotIt: 'Got it',
    sourceOf: list => `Translation in this episode: ${list[0]}`,
    setBack: 'Back to reading settings', smaller: 'Smaller text', larger: 'Larger text', sizeOf: name => `Font size for ${name}; each mode keeps its own`,
    layoutPage: 'Layout', layoutHelp: 'Page size, pages per screen, spacing, line height, paragraph gap, margins, indentation',
    textTitle: 'Text', text: { main: 'Body', ruby: 'Furigana', tr: 'Translation' }, rubyShow: 'Show furigana', rubyAuto: 'Same as text', langNames: { ja: 'Japanese', zh: 'Chinese' },
    textFont: name => `${name} font`, textSize: name => `${name} size`, trHidden: 'Only one language is shown, so there is no translation',
    themeAll: 'All themes', themeAllHelp: n => `5 light, 5 dark${n ? `, ${n} of yours` : ''}; create or import your own`,
    bilingualMoved: 'Translation display is under ✦ → Translation text', indentNote: 'Indent every Japanese paragraph by one space, whatever the source does',
    bookSource: 'Translation for this book', sourceNames: { linovelib: 'Paired translation', megulit: 'API translation' }, chapterNow: name => `This episode: ${name}`, jaOnly: 'Japanese only',
    sourceRule: 'A book uses one translation source; an episode never mixes machine and human translation.', noZhYet: 'No Chinese edition is paired with this book yet, so only API translation is available.',
    fallback: 'When the paired translation does not line up, translate that whole episode with the API', fallbackNote: 'Off means the paired translation only: an episode that does not line up shows Japanese only and no translation service is called.',
    engineOf: name => `Engine: ${name}`, engineUser: 'the API set up under Translation', noApi: 'No translation API set up yet', engineSettings: 'Change translation engine',
    show: 'Display', langNotes: { ja: 'Japanese only', zh: 'Chinese only, at body size and colour', jazh: 'Japanese leads, Chinese follows a size smaller', zhja: 'Chinese leads, Japanese follows a size smaller' },
    weight: 'Emphasis', weightNotes: { priority: 'The language shown first leads; the other is a size smaller and lighter', parallel: 'Both languages at the same size and colour' }, weightOne: 'Only matters when both languages are shown',
    loading: 'Loading this episode…', layingOut: 'Laying out pages…', zoom: 'View full size', openSource: 'Open on the web',
  },
  ja: {
    toc: '目次', settings: '表示設定', megulit: '辞書と翻訳の設定', megulitHelp: '翻訳・学習・音声・外観',
    mgTabs: { translate: ['翻訳', '翻訳エンジン・API キー・前文の参照'], bilingual: ['訳文', 'この作品の訳文の種類、日本語と中国語の並べ方'], learn: ['学習', '解説の言語・形態素解析とふりがな・Anki'], voice: ['音声', '読み上げの声・音量と速さ・自動読み上げ'], misc: ['外観', '辞書カードとパネルの見た目・カプセル'] }, mgBack: '辞書と翻訳の設定に戻る',
    fullscreen: '全画面', exitFullscreen: '全画面を終了', prevChapter: '前の話', nextChapter: '次の話', prevPage: '前のページ', nextPage: '次のページ',
    chapterOf: (a, b) => `第 ${a} 話 · 全 ${b} 話`, pageOf: (a, b) => `${a} / ${b}`, percent: n => `${n}%`, scrub: 'この話の中でページを移動',
    view: '表示モード', views: { book: '本', flow: 'スクロール', doc: 'ページ' },
    viewNotes: { book: '見開き、紙と背、ページめくり', flow: '一話を一続きの巻物で', doc: '平らなページ送り' },
    writing: '文字の向き', writings: { h: '横書き', v: '縦書き' }, turn: 'めくる向き', turns: { rtl: '右から左', ltr: '左から右' },
    layoutOf: name => `「${name}」の組版`, layoutNote: 'モードごとに別々に保存されます。',
    fields: { size: '文字サイズ', track: '字間', lh: '行間', para: '段落の間', margin: '余白' }, marginBook: '版面の余白',
    cols: '1 画面のページ数', colsLabels: ['自動', '1 ページ', '2 ページ', '3 ページ', '4 ページ'], colsNow: n => `いまは ${n} ページ`,
    colsNote: '自動：ウィンドウの幅に収まるだけ並べ、1 行の長さは読みやすい範囲に保ちます。', colsNoteBook: '自動：幅が足りれば見開き、狭ければ 1 ページ。',
    step: 'めくる単位', steps: { screen: '1 画面ずつ', page: '1 ページずつ' },
    sizeTitle: { book: '本の大きさ', doc: 'ページの幅', flow: '段の幅', flowV: '段の高さ' }, sizeModes: { fit: 'ウィンドウに合わせる', custom: 'カスタム' }, sizeLabel: '大きさ',
    sizeNote: { book: '本全体を縦横比のまま拡大縮小します。背と余白も一緒に変わり、文字サイズはそのままです。', doc: '1 ページの幅と高さです。1 画面のページ数が「自動」のときは、この幅で並ぶ数になります。', flow: '本文の段の幅です。', flowV: '本文の段の高さです。' },
    ratio: 'ページの高さ', ratios: { fit: 'ウィンドウ', iso: 'A4・文庫本', '3:4': '3:4', '16:9': '16:9 横長' },
    sizeKeys: 'Ctrl + ホイール、Ctrl + = / Ctrl + − で調整、Ctrl + 0 でウィンドウに合わせます。', sizeNow: v => `いまは ${v}`, sizeShrunk: v => `ウィンドウに収まらないため ${v} に縮めました`,
    reset: '初期値に戻す', resetAll: 'このモードをすべて初期値に',
    auto: '自動', bundled: 'MeguLit 同梱', imported: '読み込んだフォント', system: 'インストール済み',
    findFont: 'フォントを探す', importFont: 'フォントファイルを読み込む', importFailed: 'このファイルは使えるフォントではありません', importedOne: name => `「${name}」を読み込みました`, noFont: '見つかりません',
    theme: '読書テーマ', themeNote: '配色は Pantone のカラー・オブ・ザ・イヤー、Dulux Colour Awards の受賞配色、Material のダークテーマ指針、日本の伝統色から。小さい字が出典です。',
    themeGroups: { light: 'ライト', dark: 'ダーク', mine: 'マイテーマ' }, themeNew: '今のテーマから作る', themeImport: 'テーマを読み込む',
    themeImportHint: '書き出したテーマのテキストを貼り付けてください', themeImportGo: '読み込む', themeImportBad: 'MeguLit の読書テーマではありません',
    themeEdit: '編集', themeDelete: '削除', themeExport: '書き出す', themeExported: 'テーマをコピーしました。下の欄からもコピーできます', themeDone: '完了',
    themeName: '名前', themeColors: { paper: '紙の色', ink: '本文', tr: '訳文', ruby: 'ふりがな', accent: 'アクセント' }, texture: '紙の質感', shade: 'ページ端の影',
    themeFull: n => `マイテーマは ${n} 個までです。いくつか削除してから作成・読み込みしてください。`,
    contrastOf: (label, n, ok) => `${label}のコントラスト ${n}:1${ok ? '' : '（低め。長時間だと疲れます）'}`, mine: 'カスタム', copyOf: name => `${name} のコピー`,
    bilingual: '対訳', keys: 'ショートカット',
    keyList: [['← →', 'ページをめくる（めくる向きに従う）'], ['PageUp / PageDown / Space', '前 / 次のページ'], ['ホイール', 'ページをめくる（スクロールでは移動）'], ['T', '目次'], ['S', '表示設定'], ['M', '辞書と翻訳の設定'], ['F', '全画面'], ['Ctrl + ホイール / Ctrl + = / Ctrl + −', '本・ページ・段の大きさを調整'], ['Ctrl + 0', '大きさをウィンドウに合わせる'], ['Esc', '引き出しを閉じる'], ['1 / 2', 'この作品の訳文：対訳 / API 翻訳']],
    tabs: { chapters: '話一覧', pictures: '挿絵', pair: '中国語版の対応' }, findChapter: '話を検索', noPictures: 'この話に挿絵はありません',
    pairNote: 'この話に対応する中国語版の章です。クリックで変更。', noZh: '中国語版なし', close: '閉じる',
    hint: '目次と表示設定は右上にあります。マウスを上端・下端に寄せると話数と進み具合が出ます。← → でめくり、本文をクリックすると辞書。', gotIt: 'わかった',
    sourceOf: list => `この話の訳文：${list[0]}`,
    setBack: '表示設定に戻る', smaller: '文字を小さく', larger: '文字を大きく', sizeOf: name => `「${name}」の文字サイズ（モードごとに保存）`,
    layoutPage: '組版', layoutHelp: 'ページの大きさ・1 画面のページ数・字間・行間・段落の間・余白・字下げ',
    textTitle: '文字', text: { main: '本文', ruby: 'ふりがな', tr: '訳文' }, rubyShow: 'ふりがなを表示', rubyAuto: '本文と同じ', langNames: { ja: '日本語', zh: '中国語' },
    textFont: name => `${name}のフォント`, textSize: name => `${name}の大きさ`, trHidden: '表示している言語が一つなので訳文はありません',
    themeAll: 'すべてのテーマ', themeAllHelp: n => `ライト 5・ダーク 5${n ? `・マイテーマ ${n}` : ''}。作成と読み込みも`,
    bilingualMoved: '訳文と対訳の表示は ✦ → 訳文', indentNote: '原文の字下げにかかわらず、日本語の段落の頭を一字下げる',
    bookSource: 'この作品の訳文', sourceNames: { linovelib: '対訳', megulit: 'API 翻訳' }, chapterNow: name => `この話：${name}`, jaOnly: '日本語のみ',
    sourceRule: '一つの作品には一種類の訳文だけを使い、一話の中で機械翻訳と対訳を混ぜません。', noZhYet: 'この作品はまだ中国語版と対応付けられていないため、API 翻訳のみ使えます。',
    fallback: '対訳がそろわない話は、その話全体を API で翻訳する', fallbackNote: 'オフにすると「対訳のみ」：そろわない話は日本語だけを表示し、翻訳サービスは呼びません。',
    engineOf: name => `エンジン：${name}`, engineUser: '「翻訳」で設定した API', noApi: '翻訳 API がまだ設定されていません', engineSettings: '翻訳エンジンを変える',
    show: '表示', langNotes: { ja: '日本語だけ', zh: '中国語だけ（本文の大きさと色で）', jazh: '日本語が主、中国語は一回り小さく後に', zhja: '中国語が主、日本語は一回り小さく後に' },
    weight: '主従', weightNotes: { priority: '先に出る言語が主、もう一方は一回り小さく淡く', parallel: '両方とも同じ大きさ・同じ濃さ' }, weightOne: '片方の言語だけのときは使いません',
    loading: 'この話を読み込んでいます…', layingOut: '組版しています…', zoom: '拡大して見る', openSource: 'Web で開く',
  },
};
export const bookText = locale => text[locale] || text.zh;

const ICONS = {
  toc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19 9.5 5h1L16 19M6.2 14h7.6"/><path d="M17 10.5c.5-.9 1.4-1.4 2.4-1.4 1.6 0 2.6 1 2.6 2.7V19m0-4.2c-.6-.5-1.5-.8-2.5-.8-1.7 0-2.9.9-2.9 2.4s1.1 2.5 2.6 2.5c1.2 0 2.2-.6 2.8-1.6"/></svg>',
  megulit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c.4 3.9 2.1 6.6 6 7-3.9.4-5.6 3.1-6 9-.4-5.9-2.1-8.6-6-9 3.9-.4 5.6-3.1 6-7Z"/></svg>',
  /* 点读与翻译设置的四页：和面板自己的页签同一套图标 */
  mg_translate: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h9M8.5 3v2M6 5c.6 3 2.6 5.6 5.5 7M11 5c-.7 3.5-3.2 6.5-6.5 8"/><path d="m12 21 4.5-10 4.5 10M13.6 17.5h5.8"/></svg>',
  mg_learn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8 7h8M8 11h5"/></svg>',
  mg_voice: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>',
  mg_misc: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
  /* 阅读设置：三种读法、排版、主题、快捷键；✦ → 译文 */
  view_book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5c3-1.2 6-1 9 1 3-2 6-2.2 9-1V19c-3-1.2-6-1-9 1-3-2-6-2.2-9-1Z"/><path d="M12 6.5V20"/></svg>',
  view_flow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v18M17 3v18"/><path d="M10 7h4M10 11h4M10 15h2.5"/></svg>',
  view_doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/></svg>',
  layout: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11M4 12h8M4 18h11"/><path d="M19 5v14M17 7l2-2 2 2M17 17l2 2 2-2"/></svg>',
  palette: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.1-.9-1.6-.9-2.6 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3Z"/><path d="M7.5 11h.01M10 7h.01M15 7.5h.01"/></svg>',
  keys: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7.5 14h9"/></svg>',
  mg_bilingual: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h10M4 9h7M4 13h5"/><path d="m11 21 4.5-9 4.5 9M12.6 17.8h5.8"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/></svg>',
};

function ensureStyle() {
  typeStyle();
  if (document.querySelector('link[data-novel-web-book]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.dataset.novelWebBook = '';
  link.href = new URL('./novel-web-book.css', import.meta.url).href;
  document.head.append(link);
}

/* ---------------- 导入的字体：存在 IndexedDB，打开阅读页时注册 ---------------- */
function fontStore(mode) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(FONT_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('fonts');
    open.onsuccess = () => resolve(open.result.transaction('fonts', mode).objectStore('fonts'));
    open.onerror = () => reject(open.error);
  });
}
const request = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
let imported = null;
async function importedFonts() {
  if (imported) return imported;
  imported = [];
  try {
    const store = await fontStore('readonly');
    const [names, files] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
    for (let i = 0; i < names.length; i++) {
      try { const face = new FontFace(names[i], files[i]); await face.load(); document.fonts.add(face); imported.push(names[i]); } catch { /* 坏文件跳过 */ }
    }
  } catch { /* 没有 IndexedDB 就只有内置和系统字体 */ }
  return imported;
}
async function importFont(file) {
  const family = 'MeguLit · ' + String(file.name || 'font').replace(/\.[^.]+$/, '').replace(/["\\]/g, '').slice(0, 60);
  const data = await file.arrayBuffer();
  const face = new FontFace(family, data);
  await face.load();
  document.fonts.add(face);
  const store = await fontStore('readwrite');
  await request(store.put(data, family));
  (imported ||= []).includes(family) || imported.push(family);
  return family;
}
/* lang：ja、zh，或 ruby（注音；「自动」= 跟它上面那段正文同一个字体） */
function fontStack(id, lang, system) {
  const fallback = AUTO_FONT[lang === 'ruby' ? 'ja' : lang];
  if (!id || id === 'auto') return lang === 'ruby' ? 'inherit' : fallback;
  if (id.startsWith('imp:')) return `"${id.slice(4)}", ${fallback}`;
  return stackOf(id, system) || fallback;
}

/* ---------------- 分页 ---------------- */
const NO_START = '、。，．,.！？!?」』）)】〕〉》ー…‥ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ々';
const NO_END = '「『（(【〔〈《';
const SPLITTABLE = new Set(['P', 'DIV', 'H2', 'H3', 'SECTION', 'BLOCKQUOTE']);

export function paginate({ blocks, body, vertical, plates, spread, turn, breakAt = null, group = 1 }) {
  const pages = [];
  const overflows = () => {
    const last = body.lastChild;
    if (!last) return false;
    const box = body.getBoundingClientRect();
    let rect;
    if (last.nodeType === 3) { const range = document.createRange(); range.selectNodeContents(last); rect = range.getBoundingClientRect(); }
    else rect = last.getBoundingClientRect();
    if (vertical) return rect.left < box.left - 0.5;
    return rect.bottom > box.bottom + 0.5;
  };
  const deepOverflows = () => {
    if (overflows()) return true;
    /* 拆开的段落：最深处那一行才是最远的 */
    let node = body.lastElementChild;
    while (node && node.lastElementChild && SPLITTABLE.has(node.lastElementChild.tagName)) node = node.lastElementChild;
    if (!node || node === body.lastElementChild) return false;
    const box = body.getBoundingClientRect(), rect = node.getBoundingClientRect();
    return vertical ? rect.left < box.left - 0.5 : rect.bottom > box.bottom + 0.5;
  };
  const cut = (text, at) => {
    let n = at;
    if (n > 0 && n < text.length && /[\uD800-\uDBFF]/.test(text[n - 1])) n--;
    while (n > 1 && NO_START.includes(text[n])) n--;
    while (n > 1 && NO_END.includes(text[n - 1])) n--;
    return n;
  };
  /* 往 target 里倒节点，倒不下的（第一个可能是切开的半截）原样返回 */
  const pour = (target, nodes) => {
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      target.append(node);
      if (!deepOverflows()) continue;
      node.remove();
      if (node.nodeType === 3) {
        const value = node.data;
        const probe = document.createTextNode('');
        target.append(probe);
        let lo = 0, hi = value.length;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          probe.data = value.slice(0, mid);
          if (deepOverflows()) hi = mid - 1; else lo = mid;
        }
        lo = lo >= value.length ? lo : cut(value, lo);
        if (lo > 0) {
          probe.data = value.slice(0, lo);
          target.dataset.cut = 'head';
          return [document.createTextNode(value.slice(lo)), ...nodes.slice(i + 1)];
        }
        probe.remove();
        return nodes.slice(i);
      }
      if (node.nodeType === 1 && SPLITTABLE.has(node.tagName)) {
        const shell = node.cloneNode(false);
        target.append(shell);
        const rest = pour(shell, [...node.childNodes]);
        /* 一点都放不下：子节点还给原来的块，整块去下一页 */
        if (!shell.childNodes.length) { shell.remove(); node.replaceChildren(...rest); return nodes.slice(i); }
        if (!rest.length) continue;
        shell.dataset.cut = 'head';
        const tail = node.cloneNode(false);
        tail.removeAttribute('id');
        /* 「接着上一页」和「接到下一页」分开记：中间那一片两样都是，缩进看前者，末行对齐看后者 */
        delete tail.dataset.cut;
        tail.dataset.cont = '';
        tail.append(...rest);
        return [tail, ...nodes.slice(i + 1)];
      }
      return nodes.slice(i);
    }
    return [];
  };
  let start = null;
  /* 每块已经排出去多少字：长段落跨了好几页时，用「这一页从这块的第几个字开始」区分是哪一片。
     数原文和已经回来的译文，不数注音、等译文的占位和重试按钮（data-lookup-skip）：原文在译文前面，页首在原文里时
     这个数和译文回没回来无关；页首在译文里时是「原文字数 + 译文里第几个字」，译文没回来时就落在这一段后面 */
  const placed = new Map();
  const counted = node => !node.parentElement?.closest('rt,rp,[data-lookup-skip]');
  const textIn = el => {
    let n = 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (counted(node)) n += node.data.length;
    return n;
  };
  const flush = () => {
    if (!body.childNodes.length) return;
    const offset = placed.get(start) || 0;
    for (const child of body.children) {
      if (child.dataset.ord == null) continue;
      const ord = Number(child.dataset.ord);
      placed.set(ord, (placed.get(ord) || 0) + textIn(child));
    }
    const frag = document.createDocumentFragment();
    frag.append(...body.childNodes);
    pages.push({ frag, start, offset });
    start = null;
  };
  const ordOf = node => Number(node.dataset?.ord ?? -1);
  const lay = (block, kept = false) => {
    /* 页首的空行不要（断页正好断在空行上时留着：那一页从记住的那一块开始） */
    if (!kept && !body.childNodes.length && block.classList?.contains('nw-br')) return;
    let rest = [block];
    start ??= ordOf(block);
    while (rest.length) {
      rest = pour(body, rest);
      if (!rest.length) break;
      if (!body.childNodes.length) body.append(rest.shift());
      flush();
      if (rest.length) start = ordOf(rest[0]);
    }
  };
  /* 2026-12-22 A2（库→返回，书页 7–8 → 9–10 → 11–12 一路跳）：返回时前面几段的译文还没回来，版面比离开时短，
     原来每次重排都从书首排、再找记住的那句落在第几页，译文一补那句就往后挪一页。现在在记住的那一处断页：
     这一屏从那句开始，前面的译文再怎么补只改前面的页。一屏几页时前面补空白页，让它落在一屏的第一页 */
  const breakHere = () => {
    /* 记住的位置在章首第一句（存位置时把章首那一页记成第一句）：话名和第一句照旧在同一页 */
    if (body.childNodes.length && [...body.children].every(child => child.classList.contains('nwb-chapter-head'))) { pages.anchorPage = pages.length; return; }
    flush();
    while (group > 1 && pages.length % group) pages.push({ blank: true, start: breakAt.ord, offset: breakAt.offset || 0 });
    pages.anchorPage = pages.length;
  };
  /* 把块在第 offset 个字（按 placed 的数法）处切成两片；注音整个跟着前一片，不把读音和字拆开 */
  const splitAt = (block, offset) => {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let n = 0, hit = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!counted(node)) continue;
      if (offset < n + node.data.length) { hit = { node, index: offset - n }; break; }
      n += node.data.length;
    }
    if (!hit) return [block, null];
    const range = document.createRange();
    const ruby = hit.node.parentElement?.closest('ruby');
    if (ruby && block.contains(ruby)) { if (hit.index === 0) range.setStartBefore(ruby); else range.setStartAfter(ruby); }
    else if (hit.index === 0) {
      let el = hit.node;
      while (el.parentNode !== block && el.parentNode.firstChild === el) el = el.parentNode;
      range.setStartBefore(el);
    } else range.setStart(hit.node, hit.index);
    range.setEnd(block, block.childNodes.length);
    const inside = range.startContainer !== block;
    for (let el = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement; el && el !== block; el = el.parentElement) el.dataset.cut = 'head';
    const tail = block.cloneNode(false);
    tail.removeAttribute('id');
    delete tail.dataset.cut;
    tail.dataset.cont = '';
    tail.append(range.extractContents());
    if (inside) for (let el = tail.firstElementChild; el && SPLITTABLE.has(el.tagName); el = el.firstElementChild) { delete el.dataset.cut; el.dataset.cont = ''; }
    if (!textIn(tail) && !tail.querySelector('img')) return [block, null];
    if (!textIn(block) && !block.querySelector('img')) return [null, tail];
    block.dataset.cut = 'head';
    return [block, tail];
  };
  for (const block of blocks) {
    const plate = plates?.get(block);
    const breaking = breakAt && pages.anchorPage == null && ordOf(block) === breakAt.ord;
    if (breaking && (plate || !(breakAt.offset > 0))) { breakHere(); if (!plate) { lay(block, true); continue; } }
    if (plate) {
      flush();
      const wide = spread && plate.w > plate.h * 1.15;
      if (wide) {
        if (pages.length % 2) pages.push({ blank: true, start: ordOf(block) });
        const halves = turn === 'rtl' ? ['b', 'a'] : ['a', 'b'];
        for (const half of halves) pages.push({ plate, half, start: ordOf(block) });
      } else pages.push({ plate, start: ordOf(block) });
      continue;
    }
    if (breaking && breakAt.offset > 0) {
      const [head, tail] = splitAt(block, breakAt.offset);
      if (head) lay(head);
      breakHere();
      if (tail) lay(tail);
      continue;
    }
    lay(block);
  }
  flush();
  return pages;
}

/* 竖排：一到三位的半角数字、「!?」纵中横 */
function uprightDigits(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: node => node.parentElement?.closest('rt,rp,.nw-from,.nw-mt') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const found = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (/(?<![0-9A-Za-z])(?:[0-9]{1,3}|[!?！？]{2})(?![0-9A-Za-z])/.test(node.data)) found.push(node);
  for (const node of found) {
    const parts = node.data.split(/((?<![0-9A-Za-z])(?:[0-9]{1,3}|[!?！？]{2})(?![0-9A-Za-z]))/);
    const frag = document.createDocumentFragment();
    parts.forEach((part, i) => {
      if (!part) return;
      if (i % 2) { const span = document.createElement('span'); span.className = 'nwb-tcy'; span.textContent = part; frag.append(span); }
      else frag.append(part);
    });
    node.replaceWith(frag);
  }
}

const imageSize = new Map();
function loadImage(src) {
  if (imageSize.has(src)) return imageSize.get(src);
  const done = new Promise(resolve => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    const timer = setTimeout(() => resolve({ w: 3, h: 4, src }), 6000);
    img.onload = () => { clearTimeout(timer); resolve({ w: img.naturalWidth || 3, h: img.naturalHeight || 4, src }); };
    img.onerror = () => { clearTimeout(timer); resolve({ w: 3, h: 4, src, failed: true }); };
    img.src = src;
  });
  imageSize.set(src, done);
  return done;
}

/* ---------------- 阅读页 ---------------- */
/* ctx: { locale, esc, prefs, save, w, work, chapterIndex(), zhIndex(), shelved(), onBack, onChapter(index, at), onEdge(delta),
   onPair(value), onBilingual(), onShelf(button), onOpen(which), onPosition(ord), stats() } */
export function createBookReader(ctx) {
  ensureStyle();
  const { esc, prefs, w } = ctx;
  const t = bookText(ctx.locale);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.createElement('div');
  root.className = 'nwb';
  root.tabIndex = -1;
  root.setAttribute('lang', 'ja');
  const tool = (name, label, key) => `<button type="button" class="nwb-icon" data-nwb-tool="${name}" aria-label="${esc(label)}" title="${esc(label)}${key ? ' (' + key + ')' : ''}">${ICONS[name]}</button>`;
  root.innerHTML = `
    <div class="nwb-stage" data-nwb-stage>
      <div class="nwb-book" data-nwb-book></div>
      <div class="nwb-flow" data-nwb-flow><div class="nwb-flow-inner" data-nwb-flow-inner></div></div>
      <button type="button" class="nwb-edge" data-nwb-edge="left" tabindex="-1"><span>${ICONS.prev}</span></button>
      <button type="button" class="nwb-edge" data-nwb-edge="right" tabindex="-1"><span>${ICONS.next}</span></button>
      <p class="nwb-status" data-nwb-status hidden></p>
    </div>
    <header class="nwb-top" data-nwb-top>
      <div class="nwb-top-main nwb-glass">
        <button type="button" class="nwb-btn nwb-back" data-nwb-back>${ICONS.back}<span>${esc(w.chapters)}</span></button>
        <div class="nwb-titles"><small data-nwb-work></small><b data-nw-title lang="ja"></b><span data-nwb-zhtitle lang="zh-CN"></span></div>
        <span data-nwb-shelf></span>
      </div>
      <div class="nwb-tools nwb-glass" role="toolbar">${tool('toc', t.toc, 'T')}${tool('settings', t.settings, 'S')}${tool('megulit', t.megulit, 'M')}${tool('full', t.fullscreen, 'F')}</div>
    </header>
    <footer class="nwb-bottom nwb-glass" data-nwb-bottom>
      <button type="button" class="nwb-btn" data-nwb-chapter="-1">${ICONS.prev}<span>${esc(t.prevChapter)}</span></button>
      <div class="nwb-progress"><input type="range" min="0" max="0" step="1" value="0" data-nwb-scrub aria-label="${esc(t.scrub)}"><span class="nwb-folio-label" data-nwb-folio></span></div>
      <span class="nwb-chapter-label" data-nwb-count></span>
      <button type="button" class="nwb-btn" data-nwb-chapter="1"><span>${esc(t.nextChapter)}</span>${ICONS.next}</button>
    </footer>
    <aside class="nwb-drawer nwb-glass" data-nwb-drawer hidden aria-modal="false" role="dialog"></aside>
    <div class="nwb-hint nwb-glass" data-nwb-hint hidden><p>${esc(t.hint)}</p><button type="button" class="nwb-btn nwb-primary" data-nwb-hint-ok>${esc(t.gotIt)}</button></div>
    <div class="nwb-zoom" data-nwb-zoom hidden><img alt="" referrerpolicy="no-referrer"><button type="button" class="nwb-icon" data-nwb-zoom-close aria-label="${esc(t.close)}">${ICONS.close}</button></div>
    <div class="nwb-page nwb-measure" aria-hidden="true"><div class="nwb-body" data-nwb-measure></div></div>`;
  const $ = selector => root.querySelector(selector);
  const stage = $('[data-nwb-stage]'), bookEl = $('[data-nwb-book]'), flow = $('[data-nwb-flow]'), flowInner = $('[data-nwb-flow-inner]');
  const measure = $('[data-nwb-measure]'), drawer = $('[data-nwb-drawer]'), status = $('[data-nwb-status]');
  let system = [];
  let pages = [], cursor = 0, cols = 1, spread = false, source = null, anchor = 0, anchorOffset = 0, turning = null, ready = Promise.resolve();
  /* moves：翻页 / 跳页的次数；pagesSource：现在这套 pages 是按哪份正文排的（重排期间翻了页，排完要停在翻到的地方）。
     shownSource：屏幕上（书页或长卷）是按哪份正文画的；anchorSource：anchor 这个块序号是哪份正文里的。
     remaps：同一话换了正文（注音、中文版后补）时，调用方给的「旧正文块序号 → 新正文块序号」，一步一步记着，
     排完时期间翻到的位置（按旧正文）沿着它们换算到新正文；换话（没给换算）时清空，位置按调用方给的 at */
  let moves = 0, pagesSource = null, shownSource = null, anchorSource = null, remaps = [];
  /* swapFade：同一话换了正文（注音、中文版后补），下一次画出来时旧的那一版淡出、新的在下面，不一帧硬换 */
  let swapFade = false;
  const SWAP_MS = 180;
  function crossFade(old) {
    if (!old || reduced.matches) return;
    old.classList.add('nwb-sheet-leaving');
    old.setAttribute('aria-hidden', 'true');
    old.inert = true;
    bookEl.append(old);
    const animation = old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: SWAP_MS, easing: 'ease-out' });
    animation.onfinish = animation.oncancel = () => old.remove();
  }
  function convert(place, from) {
    if (from === source) return place;
    const start = remaps.findIndex(step => step.from === from);
    if (start < 0) return null;
    let at = place;
    for (const step of remaps.slice(start)) if (!(at = step.fn(at.ord, at.offset || 0))) return null;
    return at;
  }
  /* 上一次排版的页面尺寸（clamped = 自定义的大小窗口放不下、收小了）；书本自定义大小的缩放系数 */
  let lastBox = null, bookK = 1;
  /* 卷着的那张纸（悬停掀起的页角、拖着的、正在自动翻完的都是它）和按住它的指针 */
  let curl = null, edgeDrive = null, lastTurnAt = 0;
  let drawerKind = '', layoutTicket = 0, alive = true, editingTheme = '', importing = false, exported = '', themeFull = false, fadeNext = false;
  const currentTheme = () => prefs.themes.find(theme => theme.id === prefs.theme) || THEMES.find(theme => theme.id === prefs.theme) || THEMES[0];
  function paintTheme(theme) {
    root.style.setProperty('--paper', theme.paper);
    root.style.setProperty('--ink', theme.ink);
    root.style.setProperty('--ink-2', theme.tr);
    root.style.setProperty('--ruby', theme.ruby);
    root.style.setProperty('--accent', theme.accent);
    root.style.setProperty('--nwb-texture', String(theme.texture));
    root.style.setProperty('--nwb-shade', String(theme.shade));
  }
  const listeners = new AbortController();
  const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { signal: listeners.signal, ...options });

  document.body.append(root);
  document.documentElement.classList.add('nwb-lock');

  /* ---------- 外观：模式、方向、版式变量 ---------- */
  const layout = () => prefs.layout[prefs.view];
  function applyLook() {
    root.dataset.view = prefs.view;
    root.dataset.writing = prefs.writing;
    root.dataset.turn = prefs.turn;
    const theme = currentTheme();
    root.dataset.dark = theme.dark ? 'on' : 'off';
    root.dataset.texture = theme.texture > 0.05 ? 'on' : 'off';
    paintTheme(theme);
    root.dataset.indent = prefs.indent ? 'on' : 'off';
    /* 语言显示：排在前面的那种是正文（字号、颜色），后面的小一号；并列时一样大 */
    root.dataset.lang = prefs.lang;
    root.dataset.weight = prefs.mode === 'parallel' ? 'even' : 'lead';
    const L = layout();
    const set = (name, value) => root.style.setProperty(name, value);
    set('--nwb-size', L.size + 'px');
    set('--nwb-track', L.track + 'em');
    set('--nwb-lh', String(L.lh));
    set('--nwb-para', L.para + 'em');
    /* 书本自定义大小时页边跟着书一起缩放（bookK = 页高 / 720），适应窗口时照旧 */
    set('--nwb-margin', (prefs.view === 'book' && L.scale ? Math.round(L.margin * bookK * 10) / 10 : L.margin) + 'px');
    if (prefs.view === 'flow' && L.scale) set('--nwb-flow-w', L.scale + 'px');
    else root.style.removeProperty('--nwb-flow-w');
    set('--nwb-font-ja', fontStack(prefs.fonts.ja, 'ja', system));
    set('--nwb-font-zh', fontStack(prefs.fonts.zh, 'zh', system));
    set('--nwb-ruby-font', fontStack(prefs.fonts.ruby, 'ruby', system));
    set('--nwb-ruby-scale', String(prefs.ruby.scale));
    set('--nwb-tr-scale', String(prefs.trScale));
    root.dataset.ruby = prefs.ruby.show ? 'on' : 'off';
  }

  /* 一屏放几页、每页多大。普通文档：选了几页就并排几页（窗口实在放不下才少放）；「自动」从四页往下试，
     取每页正文还够宽（横排一行 ≥ 28 字、竖排一页 ≥ 12 行）的最多页数。书本：自动 = 原来的「够宽就摊开」 */
  function pageBox() {
    const W = stage.clientWidth, H = stage.clientHeight;
    const L = layout(), want = L.cols || 0;
    if (prefs.view === 'doc') {
      const maxH = Math.max(320, H - 84), room = W - 48, ratio = PAGE_RATIOS[L.ratio] || 0;
      const raw = n => (room - (n - 1) * DOC_GAP) / n;
      /* 定了比例：页宽最多到「窗口高 / 比例」，页高跟着页宽 */
      const capW = ratio ? Math.floor(maxH / ratio) : Infinity;
      const heightOf = width => ratio ? Math.min(maxH, Math.round(width * ratio)) : maxH;
      /* 自定义页宽：「自动」= 这个宽度并排得下几页就几页；选了几页而放不下时页宽收到放得下为止 */
      if (L.scale) {
        const goal = Math.min(L.scale, capW);
        const fits = n => n === 1 || raw(n) >= Math.min(goal, DOC_MIN_W);
        let n = want;
        if (!n) { n = 1; for (let k = 4; k > 1; k--) if (raw(k) >= goal) { n = k; break; } }
        while (n > 1 && !fits(n)) n--;
        const width = Math.max(Math.min(DOC_MIN_W, room), Math.min(goal, Math.floor(raw(n))));
        return { cols: n, w: width, h: heightOf(width), clamped: width < L.scale };
      }
      const widthOf = n => Math.max(DOC_MIN_W, Math.min(DOC_MAX_W, capW, Math.floor(raw(n))));
      const fits = n => n === 1 || raw(n) >= DOC_MIN_W;
      const comfortable = n => {
        const inner = widthOf(n) - L.margin * 2;
        return prefs.writing === 'v' ? inner / (L.size * L.lh) >= COMFORT.v : inner / (L.size * (1 + L.track)) >= COMFORT.h;
      };
      let n = want;
      if (!n) { n = 1; for (let k = 4; k > 1; k--) if (fits(k) && comfortable(k)) { n = k; break; } }
      while (n > 1 && !fits(n)) n--;
      return { cols: n, w: widthOf(n), h: heightOf(widthOf(n)) };
    }
    if (L.scale) {
      /* 自定义大小：宽高等比（0.7），比窗口大就等比收小；自动 = 两页摊得开就双页 */
      const wantH = Math.round(BOOK_BASE_H * L.scale / 100);
      let h = Math.min(wantH, Math.max(240, H - 48)), pw = Math.round(h * 0.7);
      const two = want === 1 ? false : want === 2 ? W - 96 >= 2 * 200 : W - 96 >= 2 * pw;
      const room = two ? Math.floor((W - 96) / 2) : W - 120;
      if (pw > room) { pw = Math.max(200, room); h = Math.round(pw / 0.7); }
      return { cols: two ? 2 : 1, w: pw, h, k: h / BOOK_BASE_H, clamped: h < wantH };
    }
    let h = Math.max(320, H - 96);
    let pw = Math.round(h * 0.7);
    let two = W >= 860 && W - 96 >= pw * 1.6;
    if (want === 1) two = false;
    else if (want === 2) two = W - 96 >= 2 * 260;
    if (two) pw = Math.min(pw, Math.floor((W - 96) / 2));
    else pw = Math.min(Math.max(pw, Math.min(560, W - 120)), W - 120);
    pw = Math.max(260, pw);
    return { cols: two ? 2 : 1, w: pw, h };
  }
  /* ---------- 整体大小 ---------- */
  /* 现在实际有多大：书本是百分比，普通文档是页宽，瀑布流是正文那一栏（竖排量高） */
  function sizeNow() {
    if (prefs.view === 'flow') { const rect = flowInner.getBoundingClientRect(); return Math.round(prefs.writing === 'v' ? rect.height : rect.width); }
    if (lastBox?.view !== prefs.view) return prefs.view === 'book' ? 100 : DOC_MAX_W;
    return prefs.view === 'book' ? Math.round(lastBox.h / BOOK_BASE_H * 100) : lastBox.w;
  }
  const sizeText = value => prefs.view === 'book' ? value + '%' : value + ' px';
  const sizeKind = () => prefs.view === 'flow' && prefs.writing === 'v' ? 'flowV' : prefs.view;
  function sizeClamped() {
    const scale = layout().scale;
    if (!scale) return false;
    return prefs.view === 'flow' ? sizeNow() < scale - 1 : Boolean(lastBox?.view === prefs.view && lastBox.clamped);
  }
  /* 设置里那一行就地更新（拖滑块时不重画抽屉） */
  function paintSizeNow() {
    const row = drawer.querySelector('[data-nwb-size-row]');
    if (!row) return;
    const scale = layout().scale, now = sizeNow();
    pressSeg(row.querySelector('[data-nwb-size-mode]'), scale ? 'custom' : 'fit');
    const input = row.querySelector('input');
    if (document.activeElement !== input || !scale) input.value = String(scale || now);
    row.querySelector('output').value = sizeText(scale || now);
    row.querySelector('[data-nwb-size-fit]').disabled = !scale;
    const shown = prefs.view === 'doc' && lastBox?.view === 'doc' ? `${lastBox.w} × ${lastBox.h} px` : sizeText(now);
    row.querySelector('[data-nwb-size-now]').textContent = sizeClamped() ? t.sizeShrunk(shown) : t.sizeNow(shown);
  }
  /* 改大小：以当前首句为锚。分页的模式重新分页（锚点就是原来那一句）；瀑布流只改栏宽，再滚回那一句 */
  let sizeToast = false;
  function setSize(value, { fromKey = false } = {}) {
    const next = cleanScale(prefs.view, value);
    if (fromKey) sizeToast = true;
    if (next === layout().scale) { paintSizeNow(); sizeToast = false; return; }
    layout().scale = next;
    ctx.save();
    if (prefs.view === 'flow') {
      syncFlowPosition();
      applyLook();
      scrollToOrd(anchor);
      paintSizeNow();
      if (sizeToast && sizeClamped()) ctx.toast?.(t.sizeShrunk(sizeText(sizeNow())));
      sizeToast = false;
      return;
    }
    paintSizeNow();
    relayoutSoon();
  }
  /* 快捷键和 Ctrl + 滚轮：从现在的实际大小起，一下走一档；已经被窗口收小了就不再往大加 */
  function stepSize(direction) {
    const inc = SIZE_RANGE[prefs.view][3];
    if (direction > 0 && sizeClamped()) { ctx.toast?.(t.sizeShrunk(sizeText(sizeNow()))); return; }
    setSize((layout().scale || sizeNow()) + direction * inc, { fromKey: true });
  }

  /* 翻一下走几页：书本跨页一次两页；普通文档默认一次一屏，可改成一次一页 */
  const stepOf = () => prefs.view === 'doc' && cols > 1 && layout().step === 'page' ? 1 : cols;
  /* 含第 index 页的那一屏从第几页开始 */
  const screenAt = index => stepOf() === 1 && cols > 1 ? Math.max(0, Math.min(index, pages.length - cols)) : index - (index % cols);

  /* ---------- 内容 ---------- */
  function blocksOf(html) {
    const holder = document.createElement('div');
    holder.innerHTML = html;
    if (prefs.writing === 'v') uprightDigits(holder);
    const blocks = [];
    for (const section of holder.children) {
      if (section.tagName === 'SECTION') blocks.push(...section.children);
      else blocks.push(section);
    }
    blocks.forEach((block, i) => { block.dataset.ord = String(i); });
    return blocks;
  }

  function relayout(at) {
    ready = layoutPages(at);
    return ready;
  }

  async function layoutPages(at) {
    const ticket = ++layoutTicket;
    /* 同一份正文重排（窗口尺寸、字号、字体）要等插图尺寸和字体，期间读者可能已经翻了页：排完按翻到的位置定页。
       换了正文（换话）时旧 pages 上的位置不算数，仍按 at */
    const movesAtStart = moves;
    applyLook();
    if (!source) return;
    if (prefs.view === 'flow') {
      /* 换到瀑布流时还卷着的纸先落定，不然它的 turning 一直挂着 */
      finishTurn();
      pages = [];
      pagesSource = null;
      cols = 1;
      spread = false;
      bookEl.replaceChildren();
      const blocks = blocksOf(source);
      const fadeIn = swapFade && flowInner.childElementCount && !reduced.matches;
      swapFade = false;
      flowInner.replaceChildren(...blocks);
      if (fadeIn) flowInner.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: SWAP_MS, easing: 'ease-out' });
      shownSource = source;
      remaps = [];
      for (const img of flowInner.querySelectorAll('.nw-img img')) img.dataset.zoom = '';
      flowPlacing = true;
      requestAnimationFrame(() => { if (ticket === layoutTicket) { flowPlacing = false; scrollToOrd(at); paintSizeNow(); } });
      paintChrome();
      ctx.onLaidOut?.();
      return;
    }
    flowPlacing = false;
    flowInner.replaceChildren();
    const box = pageBox();
    lastBox = { ...box, view: prefs.view, stageW: stage.clientWidth, stageH: stage.clientHeight };
    if (prefs.view === 'book' && layout().scale && Math.abs((box.k || 1) - bookK) > 0.001) { bookK = box.k || 1; applyLook(); }
    cols = box.cols;
    spread = prefs.view === 'book' && cols === 2;
    root.style.setProperty('--nwb-page-w', box.w + 'px');
    root.style.setProperty('--nwb-page-h', box.h + 'px');
    root.style.setProperty('--nwb-gap', DOC_GAP + 'px');
    root.dataset.spread = spread ? 'two' : 'one';
    root.dataset.cols = String(cols);
    const blocks = blocksOf(source);
    const plates = new Map();
    const images = blocks.filter(block => block.classList.contains('nw-img'));
    if (images.length) {
      const sizes = await Promise.all(images.map(block => loadImage(block.querySelector('img')?.getAttribute('src') || '')));
      if (ticket !== layoutTicket) return;
      images.forEach((block, i) => {
        const size = sizes[i];
        if (prefs.view === 'book' && size.src) plates.set(block, size);
        else {
          const img = block.querySelector('img');
          if (img) { img.setAttribute('width', size.w); img.setAttribute('height', size.h); img.dataset.zoom = ''; }
          const fold = block.querySelector('details');
          if (fold && img) fold.replaceWith(img);
        }
      });
    }
    /* 正文、译文实际要用的网页字体先载完再分页（只在前面的系统字体都没装时才会用到它） */
    try { await loadUsedFonts([getComputedStyle(measure).fontFamily, getComputedStyle(root).getPropertyValue('--nwb-font-zh'), getComputedStyle(root).getPropertyValue('--nwb-ruby-font')]); } catch { /* 载不到就按回退字体排 */ }
    if (ticket !== layoutTicket) return;
    try { await document.fonts.ready; } catch { /* 没有字体接口就直接排 */ }
    if (ticket !== layoutTicket) return;
    measure.replaceChildren();
    /* 排的这段时间里翻过页：按翻到的地方定页（同一份正文原样用；换了正文的沿 remaps 换算；换了话的不算数） */
    if (moves !== movesAtStart) at = convert({ ord: anchor, offset: anchorOffset }, anchorSource) || at;
    const place = typeof at === 'number' ? { ord: at, offset: 0 } : at && typeof at === 'object' ? { ord: at.ord, offset: at.offset || 0 } : null;
    pages = paginate({ blocks, body: measure, vertical: prefs.writing === 'v', plates, spread, turn: prefs.turn, breakAt: place, group: stepOf() === 1 ? 1 : cols });
    pagesSource = shownSource = source;
    remaps = [];
    measure.replaceChildren();
    if (!pages.length) pages = [{ frag: document.createDocumentFragment(), start: 0 }];
    let target = at === 'end' ? pages.length - 1 : 0;
    /* 重排（换字号、换窗口、换每屏页数、补来译文）时锚点是原来那一句：分页在那一处断开，这一屏从那句开始，来回缩放不往前漂 */
    if (place) target = Math.min(pages.length - 1, pages.anchorPage ?? pageOfPlace(place.ord, place.offset));
    cursor = screenAt(target);
    const outgoing = swapFade ? bookEl.querySelector(':scope > .nwb-sheet:not(.nwb-sheet-leaving)') : null;
    swapFade = false;
    paintPages(place);
    crossFade(outgoing);
    paintChrome();
    const now = drawer.querySelector('[data-nwb-cols-now]');
    if (now) now.textContent = t.colsNow(cols);
    paintSizeNow();
    if (sizeToast && sizeClamped()) ctx.toast?.(t.sizeShrunk(sizeText(sizeNow())));
    sizeToast = false;
    ctx.onLaidOut?.();
  }

  function pageNode(index) {
    const page = pages[index];
    const el = document.createElement('div');
    el.className = 'nwb-page';
    if (!page || page.blank) { el.classList.add('nwb-page-blank'); return el; }
    el.dataset.page = String(index);
    if (page.plate) {
      el.classList.add('nwb-plate');
      if (page.half) el.dataset.half = page.half;
      const img = document.createElement('img');
      img.src = page.plate.src;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.dataset.zoom = '';
      el.append(img);
      return el;
    }
    const body = document.createElement('div');
    body.className = 'nwb-body';
    body.append(page.frag.cloneNode(true));
    const folio = document.createElement('div');
    folio.className = 'nwb-folio';
    folio.textContent = String(index + 1);
    const run = document.createElement('div');
    run.className = 'nwb-run';
    run.textContent = index % 2 === (prefs.turn === 'rtl' ? 1 : 0) ? ctx.work().ja.title : (ctx.work().ja.chapters[ctx.chapterIndex()]?.title || '');
    el.append(run, body, folio);
    return el;
  }

  /* 一个跨页里左右两边各是哪一页；普通文档多页并排时从左到右依次是 p0、p1…，从右往左翻时第一页在最右 */
  const sidesOf = first => {
    if (spread) return prefs.turn === 'rtl' ? { right: first, left: first + 1 } : { left: first, right: first + 1 };
    if (cols <= 1) return { center: first };
    const list = Array.from({ length: cols }, (_, i) => first + i);
    if (prefs.turn === 'rtl') list.reverse();
    return Object.fromEntries(list.map((index, i) => ['p' + i, index]));
  };

  /* 书口的厚度：读过的一侧随进度变厚 */
  function paintDepth(el) {
    const total = Math.max(1, pages.length - 1);
    const done = Math.min(1, cursor / total);
    const readSide = prefs.turn === 'rtl' ? 'right' : 'left';
    /* 书口的厚度跟着书本大小缩放 */
    const k = prefs.view === 'book' && layout().scale ? bookK : 1;
    el.style.setProperty('--nwb-depth-' + readSide, ((2 + done * 9) * k).toFixed(1) + 'px');
    el.style.setProperty('--nwb-depth-' + (readSide === 'left' ? 'right' : 'left'), ((2 + (1 - done) * 9) * k).toFixed(1) + 'px');
  }

  function sheet(sides) {
    const el = document.createElement('div');
    el.className = 'nwb-sheet';
    paintDepth(el);
    for (const side of spread ? ['left', 'right'] : Object.keys(sides)) {
      const slot = document.createElement('div');
      slot.className = 'nwb-slot';
      slot.dataset.side = side;
      const page = pageNode(sides[side]);
      page.dataset.side = side;
      slot.append(page);
      el.append(slot);
    }
    return el;
  }

  function paintPages(place) {
    finishTurn();
    bookEl.replaceChildren(sheet(sidesOf(cursor)));
    placeEdges();
    reportPosition(place);
  }

  /* 翻页热区：从窗口边到书页外侧的留白里（留白的七成，碰不到正文），上下和书页一样高 */
  function placeEdges() {
    const sheetEl = bookEl.firstElementChild;
    if (!sheetEl) return;
    const box = sheetEl.getBoundingClientRect(), frame = root.getBoundingClientRect();
    /* 页边距按实际画出来的算（书本缩放时 --nwb-margin 跟着缩），不按设置里没缩放的值，不然缩小时热区会伸进正文 */
    const margin = parseFloat(root.style.getPropertyValue('--nwb-margin')) || layout().margin;
    const inside = Math.round(margin * 0.7);
    const set = (name, value) => root.style.setProperty(name, Math.round(value) + 'px');
    set('--nwb-edge', Math.max(0, box.left - frame.left) + inside);
    set('--nwb-edge-in', inside);
    set('--nwb-edge-top', box.top - frame.top);
    set('--nwb-edge-h', box.height);
  }

  /* ---------- 翻页 ---------- */
  function finishTurn() {
    curl?.session.finish();
    if (!turning) return;
    const done = turning;
    turning = null;
    for (const animation of done.animations) { try { animation.finish(); } catch { /* 已结束 */ } }
    done.cleanup();
  }

  const canCurl = () => prefs.view === 'book' && !reduced.matches && pages.length > 0;
  /* 往前 / 往后翻一下到哪一屏（翻页步进见 stepOf / screenAt）；到了这一话的头尾就是 null */
  const screenAfter = delta => {
    if (delta > 0 ? cursor + cols >= pages.length : cursor <= 0) return null;
    return screenAt(Math.max(0, cursor + delta * stepOf()));
  };

  function turn(delta) {
    if (prefs.view === 'flow' || !pages.length) return false;
    const now = performance.now();
    const fast = now - lastTurnAt < 450;
    lastTurnAt = now;
    finishTurn();
    const target = screenAfter(delta);
    if (target == null) { ctx.onEdge(delta > 0 ? 1 : -1); return true; }
    if (canCurl()) {
      const leaf = openCurl(delta);
      commitCurl(leaf);
      leaf.session.auto({ fast });
      return true;
    }
    cursor = target;
    moves++;
    if (reduced.matches) fade();
    else slide(delta);
    reportPosition();
    paintChrome();
    return true;
  }

  function fade() {
    const next = sheet(sidesOf(cursor));
    bookEl.replaceChildren(next);
    const animation = next.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
    turning = { animations: [animation], cleanup: () => {} };
    animation.onfinish = () => { if (turning?.animations[0] === animation) turning = null; };
  }

  function slide(delta) {
    const next = sheet(sidesOf(cursor));
    bookEl.replaceChildren(next);
    const sign = (prefs.turn === 'rtl' ? -1 : 1) * delta;
    const animation = next.animate([{ opacity: 0, transform: `translateX(${sign * 28}px)` }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' });
    turning = { animations: [animation], cleanup: () => {} };
    animation.onfinish = () => { if (turning?.animations[0] === animation) turning = null; };
  }

  /* 卷页（几何和画法在 novel-page-curl.js）：摊开两页时，翻走的那一页绕书脊卷过去，纸背是新的对页；
     单页时往后翻是这一页卷走、往前翻是前一页从装订边盖回来，纸背是白纸。
     书页上原来的那一页不动、不改样式（选中的字、点读的高亮都还在），新页和纸背是另外摆上去的；
     翻过去了才把它们换进书页，没翻过去就只是把摆上去的东西拿掉。 */
  function openCurl(delta) {
    const target = screenAfter(delta);
    if (target == null) return null;
    const sheetEl = bookEl.firstElementChild;
    const newSides = sidesOf(target);
    const forwardSide = prefs.turn === 'rtl' ? 'left' : 'right';
    const backSide = forwardSide === 'left' ? 'right' : 'left';
    const two = spread;
    const moving = two ? (delta > 0 ? forwardSide : backSide) : 'center';
    const other = moving === 'left' ? 'right' : 'left';
    const slot = sheetEl.querySelector(`.nwb-slot[data-side="${moving}"]`);
    const make = (index, side) => { const page = pageNode(index); page.dataset.side = side; return page; };
    const cover = make(newSides[moving], moving);
    const back = two ? make(newSides[other], other) : make(-1, moving);
    /* 书页在屏幕上的位置开卷时量一次：卷着的时候书不动（一重排就收卷），指针每动一下不必再量 */
    const leaf = { delta, target, slot, box: slot.getBoundingClientRect(), committed: false, peek: false, session: null };
    slot.style.zIndex = '3';
    const lay = !two && delta < 0;
    /* 卷起来的这张纸正面是哪一页（掀起来翻走时是书页上现在这一页，盖回来时是盖回来的那一页）：从纸背透出来一点 */
    const front = make(lay ? newSides.center : sidesOf(cursor)[moving], moving);
    /* 书页上原来那一页一直在：掀起来翻走时新页在折线外面，盖回来时新页在装订边到折线之间 */
    leaf.session = openPageCurl({
      slot, w: leaf.box.width, h: leaf.box.height, hinge: two ? other : backSide, single: !two, lay,
      outPage: lay ? null : cover, inPage: lay ? cover : null, back, through: front,
      onDone(committed) {
        if (curl === leaf) curl = null;
        edgeDrive?.drop(leaf);
        slot.style.zIndex = '';
        delete sheetEl.dataset.turning;
        if (!committed || !slot.isConnected) return;
        slot.replaceChildren(cover);
        if (two) sheetEl.querySelector(`.nwb-slot[data-side="${other}"]`).replaceChildren(back);
        paintDepth(sheetEl);
      },
    });
    curl = leaf;
    return leaf;
  }

  /* 这一页算翻过去了：页码、进度马上跟上，纸接着自己落下去 */
  function commitCurl(leaf) {
    leaf.committed = true;
    leaf.peek = false;
    /* 纸还在落：底下书页上还是旧的那两页，落定之前不接点击（不然点到的是已经翻过去的旧句子） */
    leaf.slot.parentElement.dataset.turning = '';
    cursor = leaf.target;
    /* 翻页计数（layoutPages 靠它判断重排期间翻没翻过页）：卷页翻过去（翻页键、点页边、拖过去）都在这里算，
       不然重排期间翻过去的那一页，排完会被当成没翻过、拉回重排开始时的位置 */
    moves++;
    reportPosition();
    paintChrome();
  }

  function jumpTo(index) {
    if (!pages.length) return;
    const clamped = Math.max(0, Math.min(pages.length - 1, index));
    cursor = screenAt(clamped);
    moves++;
    paintPages();
    paintChrome();
  }

  /* 含「第 ord 块、第 offset 个字」的那一页 */
  function pageOfPlace(ord, offset = 0) {
    let found = 0;
    pages.forEach((page, i) => {
      if (page.start != null && (page.start < ord || (page.start === ord && (page.offset || 0) <= offset))) found = i;
    });
    return found;
  }

  /* ---------- 位置 ---------- */
  /* 瀑布流的位置在滚动后的下一帧才记（scroll 事件本身也要等到下一帧）。reportedAt：上次记位置时的滚动量；
     flowPlacing：重排后还没滚回锚点的那一帧，这时量到的位置不算数 */
  let reportedAt = '', flowPlacing = false;
  const flowAt = () => flow.scrollLeft + ',' + flow.scrollTop;
  /* 重排要用 anchor 之前，滚过还没记的先记下：滚轮和那一帧之间回来的补译、改版式不再把读者拉回滚动前那一块（CI #2302、#2325） */
  function syncFlowPosition() {
    if (!flowPlacing && prefs.view === 'flow' && flowInner.childElementCount && flowAt() !== reportedAt) reportPosition();
  }
  function reportPosition(place) {
    if (prefs.view === 'flow') { anchor = place?.ord ?? firstVisibleOrd(); anchorOffset = 0; reportedAt = flowAt(); }
    else if (place) { anchor = place.ord; anchorOffset = place.offset; }
    else { anchor = pages[cursor]?.start ?? 0; anchorOffset = pages[cursor]?.offset || 0; }
    anchorSource = shownSource;
    ctx.onPosition?.(anchor, anchorOffset);
  }
  function firstVisibleOrd() {
    const box = flow.getBoundingClientRect();
    for (const block of flowInner.children) {
      const rect = block.getBoundingClientRect();
      if (prefs.writing === 'v' ? rect.left < box.right - 4 : rect.bottom > box.top + 4) return Number(block.dataset.ord || 0);
    }
    return 0;
  }
  function scrollToOrd(at) {
    if (at === 'end') { flow.scrollTo({ top: flow.scrollHeight, left: prefs.writing === 'v' ? -flow.scrollWidth : flow.scrollWidth }); return reportPosition(); }
    const ord = typeof at === 'number' ? at : at && typeof at === 'object' ? at.ord : 0;
    const block = flowInner.querySelector(`[data-ord="${ord}"]`);
    if (!block || ord === 0) { flow.scrollTo({ top: 0, left: 0 }); return reportPosition(); }
    const box = flow.getBoundingClientRect(), rect = block.getBoundingClientRect();
    if (prefs.writing === 'v') flow.scrollLeft += rect.right - box.right + 24;
    else flow.scrollTop += rect.top - box.top - 24;
    /* 对齐时留出的 24px 可能露出上一段的末尾。记目标段，等读者真的滚动后再按可见范围取段 */
    reportPosition({ ord });
  }

  /* ---------- 控件 ---------- */
  function paintChrome() {
    const work = ctx.work();
    const index = ctx.chapterIndex();
    const chapter = work.ja.chapters[index];
    $('[data-nwb-work]').textContent = work.ja.title;
    $('[data-nw-title]').textContent = chapter?.title || '';
    const zh = ctx.zhTitle();
    $('[data-nwb-zhtitle]').textContent = zh || '';
    $('[data-nwb-zhtitle]').hidden = !zh;
    $('[data-nwb-count]').textContent = t.chapterOf(index + 1, work.ja.chapters.length);
    $('[data-nwb-chapter="-1"]').disabled = index <= 0;
    $('[data-nwb-chapter="1"]').disabled = index >= work.ja.chapters.length - 1;
    const scrub = $('[data-nwb-scrub]');
    const folio = $('[data-nwb-folio]');
    if (prefs.view === 'flow') {
      scrub.hidden = true;
      folio.textContent = t.percent(flowPercent());
    } else {
      scrub.hidden = pages.length <= 1;
      scrub.max = String(Math.max(0, pages.length - 1));
      scrub.value = String(cursor);
      scrub.style.direction = prefs.turn === 'rtl' ? 'rtl' : 'ltr';
      const last = Math.min(pages.length, cursor + cols);
      folio.textContent = t.pageOf(last > cursor + 1 ? `${cursor + 1}–${last}` : cursor + 1, pages.length);
    }
    /* 页边的圆形箭头只在没有页角可掀的时候出现（文档视图、少动画、这一话的头尾） */
    for (const edge of root.querySelectorAll('[data-nwb-edge]')) edge.toggleAttribute('data-chip', !(canCurl() && screenAfter(sideDelta(edge.dataset.nwbEdge)) != null));
    const shelf = $('[data-nwb-shelf]');
    if (ctx.shelved()) shelf.replaceChildren();
    else if (!shelf.firstChild) shelf.innerHTML = `<button type="button" class="nwb-btn" data-nwb-shelf-add>${esc(w.addShelf)}</button>`;
    const full = $('[data-nwb-tool="full"]');
    const isFull = document.fullscreenElement === root;
    full.setAttribute('aria-label', isFull ? t.exitFullscreen : t.fullscreen);
    full.title = (isFull ? t.exitFullscreen : t.fullscreen) + ' (F)';
  }
  function flowPercent() {
    const span = prefs.writing === 'v' ? flow.scrollWidth - flow.clientWidth : flow.scrollHeight - flow.clientHeight;
    if (span <= 0) return 100;
    const at = prefs.writing === 'v' ? Math.abs(flow.scrollLeft) : flow.scrollTop;
    return Math.round(at / span * 100);
  }

  /* 顶栏、底栏：鼠标靠近顶边 / 底边浮出，离开淡出；抽屉开着或键盘焦点在里面时一直在 */
  let hideTimer = 0;
  const reveal = (which, shown) => {
    const el = which === 'top' ? $('[data-nwb-top]') : $('[data-nwb-bottom]');
    if (shown) { el.dataset.shown = ''; return; }
    if (el.contains(document.activeElement) || drawerKind) return;
    delete el.dataset.shown;
  };
  on(root, 'pointermove', event => {
    if (event.target.closest('[data-nwb-drawer]')) return;
    /* 指针在页边热区上（要掀页角、在拖）：顶栏底栏让开，窄窗口里它们会压到页角 */
    if (event.target.closest('[data-nwb-edge]') || edgeDrive?.dragging) { reveal('top', false); reveal('bottom', false); return; }
    const box = root.getBoundingClientRect();
    const y = event.clientY - box.top;
    reveal('top', y < 64 || Boolean(event.target.closest('[data-nwb-top]')));
    reveal('bottom', y > box.height - 76 || Boolean(event.target.closest('[data-nwb-bottom]')));
  }, { passive: true });
  on(root, 'pointerleave', () => { clearTimeout(hideTimer); hideTimer = setTimeout(() => { reveal('top', false); reveal('bottom', false); }, 400); });
  on(root, 'focusin', event => {
    if (event.target.closest('[data-nwb-top]')) reveal('top', true);
    if (event.target.closest('[data-nwb-bottom]')) reveal('bottom', true);
  });

  /* ---------- 抽屉：目录 / 阅读设置 / 点读与翻译设置 ----------
     动效（店主 2026-12-08「这个菜单的过渡非常不自然」）：
     · 开关：从按下的那颗按钮的方向展开、收回（transform-origin 对准按钮），进 200ms 减速、出 150ms 加速；Esc、点外面、再点按钮走同一段收回；
     · 换一种（Aa → ✦）：不先关再开。旧内容先淡出、新内容随后淡入，两层不会同时看得清；两种宽度不同时，左边沿平滑挪过去（clip-path，不重排）；
     · 点读与翻译设置的二级页：像 iOS 设置那样整页左右推（进从右、回从左），新旧两页一左一右，只在推的过程中同时出现、不叠字；
       二级页是点读层的设置面板，侧栏一打开就在空位里搭好藏着，点进去直接推进来（第二次进也不等）；
     · 动画中途再点：立刻掉头，不排队。只动 transform / opacity。系统开了「减少动态效果」时只淡入淡出。 */
  const EASE_OUT = 'cubic-bezier(.2, .8, .2, 1)', EASE_IN = 'cubic-bezier(.4, 0, 1, 1)', EASE_PUSH = 'cubic-bezier(.32, .72, 0, 1)';
  const calm = () => reduced.matches;
  /* 一组动画都放完是 true；中途被取消是 false */
  const settled = anims => Promise.all(anims.map(anim => anim.finished)).then(() => true, () => false);
  /* 一组动画钉在同一个起点：下一帧。书页和点读层的 iframe 各有自己的时间线，
     各自等下一帧才起步时会差一帧，推的时候那一帧面板和列表叠在一起。已经掉过头的不动 */
  function together(anims) {
    /* 同一帧里每个文档的 requestAnimationFrame 拿到的是同一个出帧时刻（各按自己的时间线），直接用它当起点 */
    for (const anim of anims) {
      const view = anim.effect?.target?.ownerDocument?.defaultView;
      view?.requestAnimationFrame(frame => { if (!turned.has(anim) && anim.playbackRate > 0 && anim.playState === 'running') anim.startTime = frame; });
    }
    return anims;
  }
  /* 中途掉头。动画还没起步（pending）就掉头时，reverse() 只记下待生效的速率、先跳到终点再倒回来（整块弹开再缩回，一闪），
     playbackRate 仍读出 1；together 那一帧再改 startTime，动画就停在起点之外、finished 有时永远不兑现：
     侧栏刚打开就点正文，侧栏收不起来、一直挂在书页上（CI #2302、#2325）。
     还没起步的直接取消（settled 照常收尾，等于没动过）。reverse() 也会重新进入 pending，
     已经掉过头的仍然要从当前位置反转，together 不再碰它 */
  const turned = new WeakSet();
  function turnBack(anims) {
    if (anims.every(anim => anim.pending && !turned.has(anim))) { for (const anim of anims) anim.cancel(); return; }
    for (const anim of anims) { turned.add(anim); anim.reverse(); }
  }
  /* 元素在窗口里的位置，按布局算（不算正在进行的缩放、平移） */
  function boxOf(el) {
    const base = root.getBoundingClientRect();
    let left = base.left + root.clientLeft, top = base.top + root.clientTop;
    for (let node = el; node !== root; node = node.offsetParent) {
      if (!node?.offsetParent) return el.getBoundingClientRect();
      left += node.offsetLeft; top += node.offsetTop;
      if (node.offsetParent !== root) { left += node.offsetParent.clientLeft; top += node.offsetParent.clientTop; }
    }
    return { left, top, width: el.offsetWidth, height: el.offsetHeight, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
  }
  /* 那颗按钮的中心落在某个框的哪里：动画从那一点展开、收回 */
  function originIn(box, kind) {
    const r = root.querySelector(`[data-nwb-tool="${kind}"]`)?.getBoundingClientRect();
    return r?.width ? `${Math.round(r.left + r.width / 2 - box.left)}px ${Math.round(r.top + r.height / 2 - box.top)}px` : '100% 0';
  }
  const pressTools = () => { for (const button of root.querySelectorAll('[data-nwb-tool]')) button.setAttribute('aria-pressed', String(button.dataset.nwbTool === drawerKind)); };

  function openDrawer(kind, toggle = true) {
    if (drawerKind === kind) { if (toggle) closeDrawer(); return; }
    /* 正在显示（或正在收起）的是哪一种 */
    const showing = drawer.hidden ? '' : drawer.dataset.kind || '';
    drawerKind = kind;
    dismissHint();
    drawer.setAttribute('aria-label', kind === 'toc' ? t.toc : kind === 'megulit' ? t.megulit : t.settings);
    pressTools();
    reveal('top', true);
    if (!showing) {
      drawer.hidden = false;
      paintKind(kind);
      swingDrawer(true);
      return;
    }
    if (swing && !swing.show) swingDrawer(true);
    if (showing !== kind) crossfade(kind);
  }
  function closeDrawer() {
    if (!drawerKind) return;
    drawerKind = '';
    pressTools();
    swingDrawer(false);
    root.focus({ preventScroll: true });
  }
  function paintKind(kind) {
    drawer.dataset.kind = kind;
    if (kind === 'toc') paintToc('chapters');
    else if (kind === 'megulit') paintMegulit();
    else { stopSub(); sub.level = 1; sub.page = 'layout'; paintSettings(); }
  }
  function stopSub() {
    const run = sub.slide;
    sub.slide = null;
    for (const anim of run?.anims || []) anim.cancel();
  }
  function clearDrawer() {
    finishBlend();
    leaveMegulit();
    stopSub();
    drawer.replaceChildren();
    delete drawer.dataset.kind;
    delete drawer.dataset.mgLevel;
    delete drawer.dataset.mgMoving;
  }

  /* 开关：整个侧栏（连同嵌在二级页里的设置面板）从按钮那一点缩放、淡入淡出 */
  let swing = null;
  function swingDrawer(show) {
    if (swing) {
      if (swing.show !== show) { swing.show = show; turnBack(swing.anims); }
      return;
    }
    /* 暗玻璃半透明地叠在白书页上会变成一块灰白板（店主 2026-12-08 录屏里「学习」退出时那一块；面板还有八九成大就开始透明也一样）：
       面板始终是实的，只在缩到按钮附近（scale .3，面积约 9%）以后的最后 40ms 里淡入淡出。
       收起：180ms 加速缩到 .3，再 40ms 淡出；展开反过来：40ms 在按钮处淡入，再 200ms 减速展开。
       分段曲线写在关键帧上，整段时间线是线性的，中途掉头（reverse）时各段照样对得上 */
    const kind = drawer.dataset.kind, still = calm();
    const tiny = { transform: 'scale(.3)' }, gone = { opacity: 0, transform: 'scale(.26)' };
    const frames = still ? (show ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }])
      : show ? [{ ...gone, easing: 'linear' }, { ...tiny, opacity: 1, offset: 40 / 240, easing: EASE_OUT }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 1, transform: 'none', easing: EASE_IN }, { ...tiny, opacity: 1, offset: 180 / 220, easing: 'linear' }, gone];
    const timing = still ? { duration: show ? 200 : 150, easing: show ? EASE_OUT : EASE_IN, fill: 'both' } : { duration: show ? 240 : 220, easing: 'linear', fill: 'both' };
    const box = boxOf(drawer);
    const anims = [drawer.animate(frames.map(frame => ({ ...frame, transformOrigin: originIn(box, kind) })), timing)];
    if (mg.shown && mgStage) {
      const slot = boxOf(mgStage), panel = lookupHost.dockAnimate(frames.map(frame => ({ ...frame, transformOrigin: originIn(slot, kind) })), timing);
      if (panel) anims.push(panel);
    }
    together(anims);
    const run = swing = { show, anims };
    settled(anims).then(() => {
      if (swing !== run) return;
      swing = null;
      if (!run.show) { drawer.hidden = true; clearDrawer(); }
      for (const anim of anims) anim.cancel();
      if (run.show) prepareMegulit();
    });
  }

  /* 换一种：旧内容挪进一层幽灵里淡出，新内容随后淡入；宽度不同时侧栏保持较宽的那个宽度，用 clip-path 把左边沿挪过去，结束时再还原 */
  let blend = null;
  function crossfade(kind) {
    let from = 1, before = drawer.offsetWidth;
    if (blend) {
      from = Number(getComputedStyle(blend.incoming[0] || drawer).opacity) || 0;
      const inset = /inset\(\s*[-\d.]+px\s+[-\d.]+px\s+[-\d.]+px\s+([-\d.]+)px/.exec(getComputedStyle(drawer).clipPath || '');
      before = drawer.offsetWidth - (inset ? Number(inset[1]) : 0);
      finishBlend();
    }
    const leaving = drawer.dataset.kind === 'megulit', border = drawer.clientLeft;
    const ghost = document.createElement('div');
    ghost.className = 'nwb-drawer-ghost';
    ghost.inert = true;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.append(...drawer.children);
    const anims = [];
    if (leaving) {
      if (mg.shown) { const panel = lookupHost.dockAnimate([{ opacity: from }, { opacity: 0 }], { duration: 110, easing: 'linear', fill: 'forwards' }); if (panel) anims.push(panel); }
      stopSlide();
      mg.shown = false;
    }
    paintKind(kind);
    const after = drawer.offsetWidth, incoming = [...drawer.children];
    ghost.style.width = before - 2 * border + 'px';
    drawer.append(ghost);
    anims.push(ghost.animate([{ opacity: from }, { opacity: 0 }], { duration: 110, easing: 'linear', fill: 'forwards' }));
    const enter = calm() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }];
    for (const node of incoming) anims.push(node.animate(enter, { duration: 180, delay: 80, easing: EASE_OUT, fill: 'backwards' }));
    if (before !== after && !calm()) {
      const wide = Math.max(before, after);
      Object.assign(drawer.style, { boxSizing: 'border-box', width: wide + 'px', paddingLeft: wide - after + 'px' });
      anims.push(drawer.animate([{ clipPath: `inset(0 0 0 ${wide - before}px round 12px)` }, { clipPath: `inset(0 0 0 ${wide - after}px round 12px)` }], { duration: 220, easing: EASE_OUT }));
    }
    together(anims);
    const run = blend = { ghost, incoming, anims, leaving };
    settled(anims).then(() => { if (blend === run) { finishBlend(); if (!swing) prepareMegulit(); } });
  }
  function finishBlend() {
    const run = blend;
    if (!run) return;
    blend = null;
    run.ghost.remove();
    for (const anim of run.anims) anim.cancel();
    for (const key of ['box-sizing', 'width', 'padding-left']) drawer.style.removeProperty(key);
    if (run.leaving) leaveMegulit();
  }
  /* 提示看过（点了「知道了」或自己打开过抽屉）就不再出 */
  function dismissHint() {
    const hint = $('[data-nwb-hint]');
    if (hint.hidden) return;
    hint.hidden = true;
    try { localStorage.setItem(HINT_KEY, '1'); } catch { /* 隐私模式 */ }
  }
  const drawerHead = title => `<div class="nwb-drawer-head"><b>${esc(title)}</b><button type="button" class="nwb-icon" data-nwb-close aria-label="${esc(t.close)}">${ICONS.close}</button></div>`;

  /* ---------- 抽屉：点读与翻译设置（二级菜单） ----------
     店主 2026-12-06：✦ 不再在书页上弹游戏里那个悬浮面板，「书架就直接做进去成二级菜单」。一级列出四页，点进去是那一页；
     那一页还是点读层的同一个设置面板（lookup-host.js 的 dock 把它摆进二级页的空位），同一份设置、同一个保存。
     一级和二级是并排的两页（.nwb-mg-stage 里），二级页的内容在点读层那张透明 iframe 里，推的时候由 dockAnimate 带着同步动 */
  /* 「译文」页（本书译文、日中怎么排）是阅读器自己的，不在点读层面板里：二级页里另有一页 [data-nwb-mg-native] 画它，推的方式一样 */
  const MG_TABS = ['translate', 'bilingual', 'learn', 'voice', 'misc'];
  const NATIVE_TABS = ['bilingual'];
  /* level：停在哪一级；tab：点读层面板的那一页；native：二级是阅读器自己的哪一页（'' = 点读层面板）；
     shown：点读层面板露着（二级或正在推）；docked：面板嵌着（藏着也算）；slide：正在推的那组动画 */
  const mg = { level: 1, tab: 'translate', native: '', shown: false, docked: false, slide: null, ready: null };
  let mgStage = null;
  const mgResize = new ResizeObserver(() => { if (mg.docked) dockMegulit(); });
  function paintMegulit() {
    stopSlide();
    mg.level = 1;
    mg.shown = false;
    drawer.dataset.mgLevel = '1';
    delete drawer.dataset.mgMoving;
    drawer.innerHTML = `<div class="nwb-drawer-head nwb-mg-head"><div class="nwb-mg-titles"><b class="nwb-mg-title">${esc(t.megulit)}</b>`
      + `<button type="button" class="nwb-btn nwb-mg-back" data-nwb-mg-back aria-label="${esc(t.mgBack)}" title="${esc(t.mgBack)}">${ICONS.back}<b data-nwb-mg-name>${esc(t.mgTabs[mg.tab][0])}</b></button></div>`
      + `<button type="button" class="nwb-icon" data-nwb-close aria-label="${esc(t.close)}">${ICONS.close}</button></div>`
      + `<div class="nwb-mg-stage" data-nwb-mg-stage><div class="nwb-mg-page nwb-drawer-body" data-nwb-mg-page="1"><nav class="nwb-mg-list" aria-label="${esc(t.megulit)}">${MG_TABS.map(key =>
        `<button type="button" class="nwb-mg-entry" data-nwb-mg-tab="${key}">${ICONS['mg_' + key]}<span><b>${esc(t.mgTabs[key][0])}</b><small>${esc(t.mgTabs[key][1])}</small></span>${ICONS.next}</button>`).join('')}</nav></div>`
      + `<div class="nwb-mg-page nwb-mg-slot" data-nwb-mg-page="2" data-nwb-mg-slot></div>`
      + `<div class="nwb-mg-page nwb-drawer-body nwb-bi-page" data-nwb-mg-page="2" data-nwb-mg-native hidden></div></div>`;
    mg.native = '';
    mgStage = drawer.querySelector('[data-nwb-mg-stage]');
    mgResize.observe(mgStage);
  }
  /* 侧栏展开、换过来停稳以后，把设置面板在二级页的空位里搭好藏着（搭面板是一段同步的活，放在动画之后做，不卡展开） */
  function prepareMegulit() {
    if (drawerKind === 'megulit' && drawer.dataset.kind === 'megulit' && !mg.docked) dockMegulit();
  }
  function dockMegulit() {
    if (drawerKind !== 'megulit' || drawer.dataset.kind !== 'megulit' || !mgStage?.isConnected) return mg.ready;
    mg.docked = true;
    const ready = mg.ready = lookupHost.dock(mg.tab, boxOf(mgStage), { parked: !mg.shown });
    ready.catch(error => { if (mg.ready === ready) { console.error('lookup host', error); ctx.toast?.(String(error?.message || error)); } });
    return ready;
  }
  async function enterMegulit(tab) {
    if (NATIVE_TABS.includes(tab)) { enterNative(tab); return; }
    if (mg.native && mg.level === 1) closeNative();
    if (mg.slide) {
      /* 正在往回推时又点了一项：掉头推回去（换成点的那一页） */
      if (mg.level === 1) { setMgTab(tab); dockMegulit(); slideMegulit(2); }
      return;
    }
    if (mg.level === 2) return;
    setMgTab(tab);
    const entry = drawer.querySelector(`[data-nwb-mg-tab="${tab}"]`);
    entry?.setAttribute('aria-busy', 'true');
    dockMegulit();
    /* 等面板搭好、切到这一页（通常侧栏展开时已经搭好，这里不等） */
    for (let ready; ready !== mg.ready;) { ready = mg.ready; try { await ready; } catch { break; } }
    entry?.removeAttribute('aria-busy');
    if (drawerKind !== 'megulit' || mg.tab !== tab || mg.level !== 1 || mg.slide || !entry?.isConnected) return;
    slideMegulit(2);
  }
  function setMgTab(tab) {
    mg.tab = tab;
    const name = drawer.querySelector('[data-nwb-mg-name]');
    if (name) name.textContent = t.mgTabs[tab][0];
  }
  /* 二级是阅读器自己画的页（译文）：画好推进来；instant 时直接停在二级（从 Aa 底部的链接过来） */
  function enterNative(tab, instant = false) {
    const page = drawer.querySelector('[data-nwb-mg-native]');
    if (!page || mg.slide && mg.level === 2) return;
    mg.native = tab;
    page.hidden = false;
    page.innerHTML = bilingualPage();
    placeSegs(page, true);
    const name = drawer.querySelector('[data-nwb-mg-name]');
    if (name) name.textContent = t.mgTabs[tab][0];
    if (instant) { stopSlide(); mg.level = 2; drawer.dataset.mgLevel = '2'; focusFirst(page); return; }
    slideMegulit(2);
  }
  function closeNative() {
    mg.native = '';
    const page = drawer.querySelector('[data-nwb-mg-native]');
    if (page) { page.hidden = true; page.replaceChildren(); }
  }
  const focusFirst = page => page?.querySelector('button:not(:disabled), input, [tabindex="0"]')?.focus({ preventScroll: true });
  /* 推到第 to 级。一级列表往左推出、二级页（点读层里的面板）从右推入，回来时反过来；标题和返回键跟着同一段时间换 */
  function slideMegulit(to) {
    if (mg.slide) {
      if (mg.level !== to) { mg.level = to; drawer.dataset.mgLevel = String(to); turnBack(mg.slide.anims); }
      return;
    }
    if (mg.level === to || !mgStage) return;
    const width = mgStage.clientWidth, list = drawer.querySelector('[data-nwb-mg-page="1"]');
    const title = drawer.querySelector('.nwb-mg-title'), back = drawer.querySelector('[data-nwb-mg-back]');
    mg.level = to;
    const native = mg.native ? drawer.querySelector('[data-nwb-mg-native]') : null;
    mg.shown = !native;
    if (!native) lookupHost.dockShow(true);
    drawer.dataset.mgLevel = String(to);
    drawer.dataset.mgMoving = '';
    const still = calm();
    const timing = { duration: still ? 180 : 360, easing: still ? 'linear' : EASE_PUSH, fill: 'both' };
    /* 关键帧都按「一级 → 二级」写，回一级时倒过来用（不用 direction: reverse：那会把减速曲线也倒成加速，回去时先愣一下） */
    const way = frames => to === 2 ? frames : frames.slice().reverse().map(frame => 'offset' in frame ? { ...frame, offset: 1 - frame.offset } : frame);
    /* 减少动态效果：先淡出这一页、再淡入那一页，两页不同时出现 */
    const out = [{ opacity: 1 }, { opacity: 0, offset: .5 }, { opacity: 0 }], into = [{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }];
    const anims = [
      list.animate(way(still ? out : [{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${-width}px)`, opacity: .5 }]), timing),
      title.animate(way(still ? out : [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-32px)', opacity: 0 }]), timing),
      back.animate(way(still ? into : [{ transform: 'translateX(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }]), timing),
    ];
    /* 面板从空位的右边沿推进来；clip-path 跟着平移反向裁，露出的部分始终在空位里，不会探出侧栏 */
    const panel = native ? native.animate(way(still ? into : [{ transform: `translateX(${width}px)` }, { transform: 'translateX(0)' }]), timing)
      : lookupHost.dockAnimate(way(still ? into : [{ transform: `translateX(${width}px)`, clipPath: `inset(0 ${width}px 0 0)` }, { transform: 'translateX(0)', clipPath: 'inset(0 0 0 0)' }]), timing);
    if (panel) anims.push(panel);
    together(anims);
    const run = mg.slide = { anims };
    settled(anims).then(() => {
      if (mg.slide !== run) return;
      mg.slide = null;
      delete drawer.dataset.mgMoving;
      if (mg.level === 1) { mg.shown = false; lookupHost.dockShow(false); }
      for (const anim of anims) anim.cancel();
      if (mg.level === 1 && drawer.contains(document.activeElement)) drawer.querySelector(`[data-nwb-mg-tab="${mg.native || mg.tab}"]`)?.focus({ preventScroll: true });
      if (mg.level === 2 && native) focusFirst(native);
    });
  }
  function stopSlide() {
    const run = mg.slide;
    if (!run) return;
    mg.slide = null;
    for (const anim of run.anims) anim.cancel();
  }
  function leaveMegulit() {
    stopSlide();
    mg.level = 1;
    mg.shown = false;
    mgStage = null;
    mgResize.disconnect();
    if (!mg.docked) return;
    mg.docked = false;
    lookupHost.undock();
  }
  /* 面板自己收起了（比如保存后被关掉）：二级页没有内容了，推回一级；下次进来重新搭 */
  const offMenuClosed = lookupHost.onMenuClosed(() => {
    if (!mg.docked) return;
    mg.docked = false;
    if (mg.level === 2 && drawer.dataset.kind === 'megulit') slideMegulit(1);
  });
  /* 二级页里按了 Esc：推回一级 */
  const offDockBack = lookupHost.onDockBack(() => { if (drawer.dataset.kind === 'megulit' && mg.level === 2) slideMegulit(1); });
  on(window, 'resize', () => { if (mg.docked) dockMegulit(); });

  let tocTab = 'chapters';
  function paintToc(tab = tocTab) {
    tocTab = tab;
    const work = ctx.work();
    const tabs = ['chapters', 'pictures', ...(work.zh ? ['pair'] : [])];
    /* 换页签只换下面的内容，页签条留着（滑块滑过去） */
    const bar = drawer.querySelector('[data-nwb-tabs]');
    if (bar && drawer.dataset.kind === 'toc' && bar.children.length === tabs.length + 1) pressSeg(bar, tab);
    else {
      drawer.innerHTML = drawerHead(t.toc) + segHtml({ esc, cls: 'nwb-tabs', attrs: 'data-nwb-tabs', value: tab, label: t.toc, items: tabs.map(key => ({ value: key, label: t.tabs[key], attrs: `data-nwb-tab="${key}"` })) }) + '<div class="nwb-drawer-body" data-nwb-drawer-body></div>';
      placeSegs(drawer, true);
    }
    const body = drawer.querySelector('[data-nwb-drawer-body]');
    if (tab === 'chapters' || tab === 'pair') {
      const list = tab === 'chapters' ? work.ja.chapters.map((chapter, i) => ({ i, title: chapter.title, volume: chapter.volume }))
        : [{ i: '', title: t.noZh }, ...work.zh.chapters.map((chapter, i) => ({ i, title: chapter.title, volume: chapter.volume, extra: chapter.extra })).filter(item => !item.extra)];
      const current = tab === 'chapters' ? ctx.chapterIndex() : (ctx.zhIndex() ?? '');
      const sources = ctx.sources?.() || [];
      body.innerHTML = `${tab === 'pair' ? `<p class="nwb-note">${esc(t.pairNote)}${ctx.stats() ? '<br>' + esc(ctx.stats()) : ''}</p>` : ''}
        ${tab === 'chapters' ? sourceNote(sources) : ''}
        <input type="search" class="nwb-find" data-nwb-find placeholder="${esc(t.findChapter)}" aria-label="${esc(t.findChapter)}" spellcheck="false">
        <ol class="nwb-list" data-nwb-list></ol>`;
      const ol = body.querySelector('[data-nwb-list]');
      const paint = needle => {
        let volume = null;
        ol.innerHTML = list.filter(item => !needle || item.title.toLowerCase().includes(needle) || String(item.volume || '').toLowerCase().includes(needle)).map(item => {
          const head = item.volume && item.volume !== volume ? `<li class="nwb-vol">${esc(item.volume)}</li>` : '';
          volume = item.volume;
          return `${head}<li><button type="button" data-nwb-${tab === 'chapters' ? 'go' : 'pair'}="${item.i}" ${String(item.i) === String(current) ? 'aria-current="true"' : ''}>${esc(item.title)}</button></li>`;
        }).join('');
      };
      paint('');
      if (tab === 'chapters') body.insertAdjacentHTML('beforeend', `<div class="nwb-open"><button type="button" class="nwb-btn" data-nwb-open="ja">${esc(w.openJa)}</button>${work.zh && work.zh.source !== 'import' ? `<button type="button" class="nwb-btn" data-nwb-open="zh">${esc(w.openZh)}</button>` : ''}</div>`);
      /* 用自己手头的汉化（novel-web-import.js）：文件或文件夹 */
      if (ctx.importer) body.insertAdjacentHTML('beforeend', `<div class="nwb-open"><button type="button" class="nwb-btn" data-nwb-import="file">${esc(ctx.importer.file)}</button><button type="button" class="nwb-btn" data-nwb-import="folder">${esc(ctx.importer.folder)}</button></div>`);
      body.querySelector('[data-nwb-find]').oninput = event => paint(event.target.value.trim().toLowerCase());
      requestAnimationFrame(() => ol.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }));
    } else {
      const pictures = pictureList();
      body.innerHTML = pictures.length ? `<div class="nwb-thumbs">${pictures.map(item => `<button type="button" data-nwb-picture="${item.ord}"><img src="${esc(item.src)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>`
        : `<p class="nwb-note">${esc(t.noPictures)}</p>`;
    }
  }
  function pictureList() {
    const holder = document.createElement('div');
    holder.innerHTML = source || '';
    const out = [];
    let ord = 0;
    for (const section of holder.children) {
      for (const block of section.tagName === 'SECTION' ? section.children : [section]) {
        const img = block.classList.contains('nw-img') ? block.querySelector('img') : null;
        if (img) out.push({ ord, src: img.getAttribute('src') });
        ord++;
      }
    }
    for (const src of ctx.volumePictures?.() || []) {
      if (!out.some(item => item.src === src)) out.push({ ord: '', src });
    }
    return out;
  }

  const fmt = (key, value) => key === 'size' || key === 'margin' ? Math.round(value) + 'px' : key === 'lh' ? Number(value).toFixed(2) : Number(value).toFixed(2) + 'em';
  const themeVars = theme => THEME_KEYS.map(key => `--t-${key}:${theme[key]}`).join(';');
  function themeCard(theme) {
    const custom = theme.id.startsWith('c:');
    /* 三列小卡：出处只留一行，全文在悬停提示里 */
    const card = `<button type="button" class="nwb-theme" data-nwb-theme="${esc(theme.id)}" aria-pressed="${prefs.theme === theme.id}" title="${esc(themeTitle(theme))}" style="${themeVars(theme)}">
      <span class="nwb-theme-page"><span class="nwb-theme-ja" lang="ja"><ruby>扉<rt>とびら</rt></ruby>を<ruby>開<rt>あ</rt></ruby>ける</span><span class="nwb-theme-zh" lang="zh-CN">推开门</span><i></i></span>
      <b>${esc(themeName(theme, ctx.locale))}</b><small>${esc(custom ? t.mine : theme.source[ctx.locale] || theme.source.zh)}</small></button>`;
    if (!custom) return card;
    return `<div class="nwb-theme-mine">${card}<div class="nwb-theme-actions"><button type="button" class="nwb-btn" data-nwb-theme-edit="${esc(theme.id)}">${esc(t.themeEdit)}</button><button type="button" class="nwb-btn" data-nwb-theme-export="${esc(theme.id)}">${esc(t.themeExport)}</button><button type="button" class="nwb-btn" data-nwb-theme-delete="${esc(theme.id)}">${esc(t.themeDelete)}</button></div></div>`;
  }
  const contrastLine = theme => [['ink', 7], ['tr', 4.5]].map(([key, need]) => {
    const n = contrast(theme.paper, theme[key]);
    return `<span data-ok="${n >= need}">${esc(t.contrastOf(t.themeColors[key], n.toFixed(1), n >= need))}</span>`;
  }).join('');
  function themeEditor(theme) {
    return `<div class="nwb-theme-editor" data-nwb-editor="${esc(theme.id)}">
      <label class="nwb-theme-field nwb-theme-wide"><span>${esc(t.themeName)}</span><input type="text" maxlength="40" value="${esc(theme.name)}" data-nwb-theme-name></label>
      ${THEME_KEYS.map(key => `<label class="nwb-theme-field"><span>${esc(t.themeColors[key])}</span><input type="color" value="${theme[key].toLowerCase()}" data-nwb-color="${key}"><input type="text" class="nwb-hex" value="${theme[key]}" maxlength="7" spellcheck="false" data-nwb-hex="${key}" aria-label="${esc(t.themeColors[key])}"></label>`).join('')}
      ${['texture', 'shade'].map(key => `<label class="nwb-theme-field nwb-theme-wide"><span>${esc(t[key])}</span><input type="range" min="0" max="1" step="0.05" value="${theme[key]}" data-nwb-theme-range="${key}"></label>`).join('')}
      <p class="nwb-contrast" data-nwb-contrast>${contrastLine(theme)}</p>
      <button type="button" class="nwb-btn nwb-primary" data-nwb-theme-done>${esc(t.themeDone)}</button></div>`;
  }
  /* 编辑颜色时不重画抽屉（取色器开着），只更新预览、卡片和对比度 */
  function themeEdited(theme) {
    theme.dark = cleanTheme(theme).dark;
    if (prefs.theme === theme.id) applyLook();
    const card = drawer.querySelector(`[data-nwb-theme="${CSS.escape(theme.id)}"]`);
    if (card) card.setAttribute('style', themeVars(theme));
    const line = drawer.querySelector('[data-nwb-contrast]');
    if (line) line.innerHTML = contrastLine(theme);
    ctx.save();
  }

  function sourceNote(sources) {
    return `<p class="nwb-note" data-nwb-sources ${sources.length ? '' : 'hidden'}>${sources.length ? esc(t.sourceOf(sources)) : ''}</p>`;
  }
  function refreshSources() {
    const note = drawer.querySelector('[data-nwb-sources]');
    if (!drawerKind || !note) return;
    const sources = ctx.sources();
    note.hidden = !sources.length;
    note.textContent = sources.length ? t.sourceOf(sources) : '';
  }
  /* ---------- 抽屉：阅读设置（Aa） ----------
     2026-12-08 店主：「这一个菜单塞的东西太多了」。照 Apple Books / Kindle 的 Aa：一级只留读着常调、改了马上看得见的——
     主题色块、字号 A− / A+、阅读模式、文字和翻页方向；不常动的进二级页：排版与字体（页面大小、每屏页数、版式、缩进、字体）、
     全部主题（亮 / 暗网格、新建导入）、快捷键。对照（本书译文、日中怎么排）不是「书长什么样」，挪到 ✦ 点读与翻译设置的「译文」页。
     一级、二级是并排的两页，推的方式和 ✦ 的二级菜单一样（同一组 data-mg-level 规则、同一条曲线）。
     一级页上的切换（主题、字号、模式、方向）原地改，不重画，分段控件的滑块才滑得起来。 */
  const SET_PAGES = ['layout', 'themes', 'keys'];
  const sub = { level: 1, page: 'layout', slide: null };
  /* 一级页上的入口只写名字，说明放悬停提示：省下的高度给「文字」 */
  const entryChip = (attr, icon, title, help) => `<button type="button" class="nwb-mg-entry nwb-aa-entry" ${attr} title="${esc(help)}">${icon}<span><b>${esc(title)}</b></span>${ICONS.next}</button>`;
  const themeTitle = theme => `${themeName(theme, ctx.locale)} · ${theme.id.startsWith('c:') ? t.mine : theme.source[ctx.locale] || theme.source.zh}`;
  const seg = (name, values, labels, extra = {}) => segHtml({ esc, attrs: `data-nwb-set="${name}"`, value: prefs[name], label: extra.label,
    items: values.map(value => ({ value, label: labels[value], icon: extra.icons?.[value] })) });
  /* 小分段（页面大小、比例、每屏页数、翻页步长）：值都按字符串比 */
  const smallSeg = (attr, values, labels, current, label) => segHtml({ esc, cls: 'nwb-seg-small', attrs: attr, value: String(current), label,
    items: values.map(value => ({ value: String(value), label: labels[value] })) });
  const switchRow = (attr, checked, title, note) => `<label class="nwb-toggle"><span><b>${esc(title)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span><input type="checkbox" class="switch" role="switch" ${attr} ${checked ? 'checked' : ''}></label>`;

  /* ---------- Aa 一级的「文字」：正文 / 注音 / 译文 ----------
     2026-12-14 店主：「假名注音的各种东西都设置不了 正文字体也是设置不了」。字体原来藏在二级「排版与字体」最底下，选单展开在看不见的地方；
     注音、译文的大小根本没有设置。现在一打开 Aa 就是三行，每行「名字 | 字体 | 大小」，改了马上重排，存在阅读设置里。
     正文是排在前面的那种语言（日中、只看日文 = 日文；中日、只看中文 = 中文），译文是另一种；注音的字体「自动」= 跟它下面的日文一样 */
  const textRoles = () => { const main = prefs.lang === 'zh' || prefs.lang === 'zhja' ? 'zh' : 'ja'; return { main, tr: main === 'ja' ? 'zh' : 'ja' }; };
  const oneLanguage = () => prefs.lang === 'ja' || prefs.lang === 'zh';
  const chipFont = lang => lang === 'ruby' && prefs.fonts.ruby === 'auto' ? fontStack(prefs.fonts.ja, 'ja', system) : fontStack(prefs.fonts[lang], lang, system);
  const percent = value => Math.round(value * 100) + '%';
  /* 每一行的大小：正文是当前模式的字号（px，和以前的 A− / A+ 同一个设置），注音、译文是相对正文的比例 */
  const TEXT_STEPS = {
    main: { attr: 'data-nwb-font-step', out: 'data-nwb-font-out', now: () => layout().size, range: () => LAYOUT_RANGE.size, show: value => value + 'px' },
    ruby: { attr: 'data-nwb-ruby-step', out: 'data-nwb-ruby-out', now: () => prefs.ruby.scale, range: () => TEXT_RANGE.ruby, show: percent },
    tr: { attr: 'data-nwb-tr-step', out: 'data-nwb-tr-out', now: () => prefs.trScale, range: () => TEXT_RANGE.tr, show: percent },
  };
  function textSection() {
    const roles = textRoles();
    const row = (key, lang) => {
      const step = TEXT_STEPS[key], [min, max] = step.range(), now = step.now(), name = t.text[key];
      const off = key === 'ruby' ? !prefs.ruby.show : key === 'tr' && oneLanguage();
      const lead = key === 'ruby' ? '' : `<small data-nwb-text-lang>${esc(t.langNames[lang])}</small>`;
      return `<div class="nwb-text-row" data-nwb-text-row="${key}"${off ? ' data-off' : ''}${key === 'tr' && off ? ` title="${esc(t.trHidden)}"` : ''}><span><b>${esc(name)}</b>${lead}</span>
        <button type="button" class="nwb-font-current" data-nwb-font-open="${lang}" aria-expanded="false" aria-label="${esc(t.textFont(name))}" style="font-family:${esc(chipFont(lang))}" ${off ? 'disabled' : ''}>${esc(fontName(prefs.fonts[lang], lang))}</button>
        <div class="nwb-stepper" role="group" aria-label="${esc(t.textSize(name))}"><button type="button" ${step.attr}="-1" aria-label="${esc(name)} · ${esc(t.smaller)}" title="${esc(t.smaller)}" ${off || now <= min ? 'disabled' : ''}><span class="nwb-a-small">A</span></button><output ${step.out}>${step.show(now)}</output><button type="button" ${step.attr}="1" aria-label="${esc(name)} · ${esc(t.larger)}" title="${esc(t.larger)}" ${off || now >= max ? 'disabled' : ''}><span class="nwb-a-large">A</span></button></div></div>`;
    };
    return `<section class="nwb-text" data-nwb-text><div class="nwb-aa-line"><h3 title="${esc(t.sizeOf(t.views[prefs.view]))}">${esc(t.textTitle)}</h3>
        <label class="nwb-aa-switch"><span>${esc(t.rubyShow)}</span><input type="checkbox" class="switch" role="switch" data-nwb-ruby-show ${prefs.ruby.show ? 'checked' : ''}></label></div>
      <div class="nwb-text-rows">${row('main', roles.main)}${row('ruby', 'ruby')}${row('tr', roles.tr)}</div>
      <div class="nwb-font-pick" data-nwb-font-pick hidden></div></section>`;
  }
  /* 原地同步「文字」三行（不重画：字体选单开着、焦点在按钮上都留着） */
  function syncText() {
    const section = drawer.querySelector('[data-nwb-text]');
    if (!section) return;
    const roles = textRoles();
    const show = section.querySelector('[data-nwb-ruby-show]');
    show.checked = prefs.ruby.show;
    for (const key of ['main', 'ruby', 'tr']) {
      const row = section.querySelector(`[data-nwb-text-row="${key}"]`), step = TEXT_STEPS[key], [min, max] = step.range(), now = step.now();
      const lang = key === 'ruby' ? 'ruby' : roles[key], off = key === 'ruby' ? !prefs.ruby.show : key === 'tr' && oneLanguage();
      const chip = row.querySelector('[data-nwb-font-open]');
      chip.dataset.nwbFontOpen = lang;
      chip.textContent = fontName(prefs.fonts[lang], lang);
      chip.style.fontFamily = chipFont(lang);
      chip.disabled = off;
      const tag = row.querySelector('[data-nwb-text-lang]');
      if (tag) tag.textContent = t.langNames[lang];
      row.toggleAttribute('data-off', off);
      if (key === 'tr') { if (off) row.title = t.trHidden; else row.removeAttribute('title'); }
      row.querySelector(`[${step.out}]`).value = step.show(now);
      row.querySelector(`[${step.attr}="-1"]`).disabled = off || now <= min;
      row.querySelector(`[${step.attr}="1"]`).disabled = off || now >= max;
    }
    const pick = section.querySelector('[data-nwb-font-pick]');
    if (!pick.hidden) {
      const lang = pick.dataset.lang, chip = section.querySelector(`[data-nwb-font-open="${lang}"]`);
      if (!chip || chip.disabled) closeFontPick();
      else for (const item of pick.querySelectorAll('[data-nwb-font-id]')) item.setAttribute('aria-pressed', String(item.dataset.nwbFontId === prefs.fonts[lang]));
    }
  }
  function closeFontPick() {
    const pick = drawer.querySelector('[data-nwb-font-pick]');
    if (pick) pick.hidden = true;
    for (const chip of drawer.querySelectorAll('[data-nwb-font-open]')) chip.setAttribute('aria-expanded', 'false');
  }

  function rootPage() {
    const dark = THEMES.findIndex(theme => theme.dark);
    const swatch = (theme, i) => `<button type="button" class="nwb-swatch" data-nwb-theme="${esc(theme.id)}" aria-pressed="${prefs.theme === theme.id}" title="${esc(themeTitle(theme))}" aria-label="${esc(themeName(theme, ctx.locale))}" style="${themeVars(theme)}"${i === dark ? ' data-gap' : ''}><span lang="ja">あ</span></button>`;
    return `<section><div class="nwb-aa-line"><h3>${esc(t.theme)}</h3><span class="nwb-aa-value" data-nwb-theme-now>${esc(themeName(currentTheme(), ctx.locale))}</span></div>
        <div class="nwb-swatches" role="group" aria-label="${esc(t.theme)}">${[...THEMES, ...prefs.themes].map(swatch).join('')}</div></section>
      ${textSection()}
      <section><h3>${esc(t.view)}</h3>${seg('view', VIEWS, t.views, { label: t.view, icons: { book: ICONS.view_book, flow: ICONS.view_flow, doc: ICONS.view_doc } })}
        <p class="nwb-note nwb-seg-note" data-nwb-view-note>${esc(t.viewNotes[prefs.view])}</p>
        <div class="nwb-aa-pair"><div><h3>${esc(t.writing)}</h3>${seg('writing', ['h', 'v'], t.writings, { label: t.writing })}</div><div><h3>${esc(t.turn)}</h3>${seg('turn', ['rtl', 'ltr'], t.turns, { label: t.turn })}</div></div></section>
      <section class="nwb-aa-more">${entryChip('data-nwb-page="layout"', ICONS.layout, t.layoutPage, t.layoutHelp)}${entryChip('data-nwb-page="themes"', ICONS.palette, t.themeAll, t.themeAllHelp(prefs.themes.length))}</section>
      <div class="nwb-aa-foot"><button type="button" class="nwb-link" data-nwb-goto-bilingual>${ICONS.megulit}<span>${esc(t.bilingualMoved)}</span></button><button type="button" class="nwb-link" data-nwb-page="keys">${ICONS.keys}<span>${esc(t.keys)}</span></button></div>`;
  }

  function layoutPage() {
    const L = layout();
    const field = key => {
      const [min, max, step] = LAYOUT_RANGE[key];
      const label = key === 'margin' && prefs.view === 'book' ? t.marginBook : t.fields[key];
      return `<div class="nwb-field" data-nwb-field="${key}"><span>${esc(label)}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${L[key]}" aria-label="${esc(label)}"><output>${fmt(key, L[key])}</output>
        <button type="button" class="nwb-icon nwb-mini" data-nwb-reset="${key}" aria-label="${esc(t.reset)} · ${esc(label)}" title="${esc(t.reset)}" ${L[key] === LAYOUT_DEFAULTS[prefs.view][key] ? 'disabled' : ''}>${ICONS.reset}</button></div>`;
    };
    /* 每屏页数（书本：自动 / 单页 / 双页；普通文档：自动 / 一到四页）和普通文档的翻页步长 */
    const colsRow = () => {
      const list = PAGE_COLUMNS[prefs.view];
      if (!list) return '';
      return `<div class="nwb-cols" data-nwb-cols-row><h4>${esc(t.cols)}</h4>${smallSeg('data-nwb-cols', list, t.colsLabels, L.cols, t.cols)}
        <p class="nwb-note">${esc(prefs.view === 'book' ? t.colsNoteBook : t.colsNote)} <span data-nwb-cols-now>${esc(t.colsNow(cols))}</span></p>
        ${prefs.view === 'doc' ? `<h4>${esc(t.step)}</h4>${smallSeg('data-nwb-step', ['screen', 'page'], t.steps, L.step, t.step)}` : ''}</div>`;
    };
    /* 整体大小：适应窗口 / 自定义 + 滑块，按模式存 */
    const sizeRow = () => {
      const [min, max, step] = SIZE_RANGE[prefs.view], kind = sizeKind(), now = L.scale || sizeNow();
      return `<div class="nwb-size" data-nwb-size-row><h4>${esc(t.sizeTitle[kind])}</h4>
        ${smallSeg('data-nwb-size-mode', ['fit', 'custom'], t.sizeModes, L.scale ? 'custom' : 'fit', t.sizeTitle[kind])}
        <div class="nwb-field" data-nwb-size><span>${esc(t.sizeLabel)}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${now}" aria-label="${esc(t.sizeTitle[kind])}"><output>${esc(sizeText(now))}</output>
          <button type="button" class="nwb-icon nwb-mini" data-nwb-size-fit aria-label="${esc(t.sizeModes.fit)}" title="${esc(t.sizeModes.fit)}" ${L.scale ? '' : 'disabled'}>${ICONS.reset}</button></div>
        ${prefs.view === 'doc' ? `<h4>${esc(t.ratio)}</h4>${smallSeg('data-nwb-ratio', Object.keys(PAGE_RATIOS), t.ratios, L.ratio, t.ratio)}` : ''}
        <p class="nwb-note">${esc(t.sizeNote[kind])} ${esc(t.sizeKeys)} <span data-nwb-size-now></span></p></div>`;
    };
    return `<section><h3>${esc(t.layoutOf(t.views[prefs.view]))}</h3><p class="nwb-note">${esc(t.layoutNote)}</p>${sizeRow()}${colsRow()}${Object.keys(LAYOUT_RANGE).map(field).join('')}
        ${switchRow('data-nwb-bi-check="indent"', prefs.indent, w.prefs.indent, t.indentNote)}
        <button type="button" class="nwb-btn nwb-wide" data-nwb-reset-all>${ICONS.reset}<span>${esc(t.resetAll)}</span></button></section>`;
  }

  function themesPage() {
    const group = (title, list) => list.length ? `<h4>${esc(title)}</h4><div class="nwb-themes">${list.map(themeCard).join('')}</div>` : '';
    const editing = prefs.themes.find(theme => theme.id === editingTheme);
    return `<section data-nwb-theme-section><p class="nwb-note">${esc(t.themeNote)}</p>
      ${group(t.themeGroups.light, THEMES.filter(theme => !theme.dark))}${group(t.themeGroups.dark, THEMES.filter(theme => theme.dark))}${group(t.themeGroups.mine, prefs.themes)}
      ${themeFull ? `<p class="nwb-note nwb-theme-full" data-nwb-theme-full role="status">${esc(t.themeFull(MAX_THEMES))}</p>` : ''}
      ${editing ? themeEditor(editing) : ''}
      ${exported ? `<textarea class="nwb-theme-text" readonly data-nwb-theme-out>${esc(exported)}</textarea>` : ''}
      <div class="nwb-open"><button type="button" class="nwb-btn" data-nwb-theme-new>${esc(t.themeNew)}</button><button type="button" class="nwb-btn" data-nwb-theme-import>${esc(t.themeImport)}</button></div>
      ${importing ? `<div class="nwb-theme-import"><textarea class="nwb-theme-text" placeholder="${esc(t.themeImportHint)}" data-nwb-theme-in></textarea><p class="nwb-note" data-nwb-theme-error hidden>${esc(t.themeImportBad)}</p><button type="button" class="nwb-btn nwb-primary" data-nwb-theme-import-go>${esc(t.themeImportGo)}</button></div>` : ''}</section>`;
  }

  const keysPage = () => `<dl class="nwb-keys">${t.keyList.map(([key, what]) => `<dt><kbd>${esc(key)}</kbd></dt><dd>${esc(what)}</dd>`).join('')}</dl>`;
  const subPage = page => page === 'themes' ? themesPage() : page === 'keys' ? keysPage() : layoutPage();
  const subTitle = page => page === 'themes' ? t.themeAll : page === 'keys' ? t.keys : t.layoutPage;

  function paintSettings() {
    drawer.dataset.mgLevel = String(sub.level);
    delete drawer.dataset.mgMoving;
    drawer.innerHTML = `<div class="nwb-drawer-head nwb-mg-head"><div class="nwb-mg-titles"><b class="nwb-mg-title">${esc(t.settings)}</b>`
      + `<button type="button" class="nwb-btn nwb-mg-back" data-nwb-sub-back aria-label="${esc(t.setBack)}" title="${esc(t.setBack)}">${ICONS.back}<b data-nwb-sub-name>${esc(subTitle(sub.page))}</b></button></div>`
      + `<button type="button" class="nwb-icon" data-nwb-close aria-label="${esc(t.close)}">${ICONS.close}</button></div>`
      + `<div class="nwb-mg-stage" data-nwb-set-stage><div class="nwb-mg-page nwb-drawer-body nwb-aa" data-nwb-mg-page="1" data-nwb-set-root>${rootPage()}</div>`
      + `<div class="nwb-mg-page nwb-drawer-body" data-nwb-mg-page="2" data-nwb-set-sub data-page="${sub.page}">${subPage(sub.page)}</div></div>`;
    placeSegs(drawer, true);
    paintSizeNow();
  }
  /* 二级页的内容结构变了（主题编辑、导入、恢复默认）：只重画那一页，滚动位置留着 */
  function repaintSub() {
    const page = drawer.querySelector('[data-nwb-set-sub]');
    if (!page) return;
    const scroll = page.scrollTop;
    page.innerHTML = subPage(sub.page);
    page.scrollTop = scroll;
    placeSegs(page, true);
    paintSizeNow();
  }
  function openSub(page) {
    if (!SET_PAGES.includes(page) || drawer.dataset.kind !== 'settings') return;
    if (sub.slide && sub.level === 2) return;
    sub.page = page;
    const holder = drawer.querySelector('[data-nwb-set-sub]');
    holder.dataset.page = page;
    holder.innerHTML = subPage(page);
    holder.scrollTop = 0;
    drawer.querySelector('[data-nwb-sub-name]').textContent = subTitle(page);
    placeSegs(holder, true);
    paintSizeNow();
    slideSettings(2);
  }
  /* 推到第 to 级：和 slideMegulit 同一套（一级往左推出、二级从右推入，标题和返回键同一段时间换；减少动态效果时先淡出再淡入） */
  function slideSettings(to) {
    if (sub.slide) {
      if (sub.level !== to) { sub.level = to; drawer.dataset.mgLevel = String(to); turnBack(sub.slide.anims); }
      return;
    }
    const stage = drawer.querySelector('[data-nwb-set-stage]');
    if (sub.level === to || !stage) return;
    const width = stage.clientWidth, list = stage.querySelector('[data-nwb-mg-page="1"]'), page = stage.querySelector('[data-nwb-mg-page="2"]');
    const title = drawer.querySelector('.nwb-mg-title'), back = drawer.querySelector('[data-nwb-sub-back]');
    sub.level = to;
    drawer.dataset.mgLevel = String(to);
    drawer.dataset.mgMoving = '';
    const still = calm();
    const timing = { duration: still ? 180 : 360, easing: still ? 'linear' : EASE_PUSH, fill: 'both' };
    const way = frames => to === 2 ? frames : frames.slice().reverse().map(frame => 'offset' in frame ? { ...frame, offset: 1 - frame.offset } : frame);
    const out = [{ opacity: 1 }, { opacity: 0, offset: .5 }, { opacity: 0 }], into = [{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }];
    const anims = together([
      list.animate(way(still ? out : [{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${-width}px)`, opacity: .5 }]), timing),
      title.animate(way(still ? out : [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-32px)', opacity: 0 }]), timing),
      back.animate(way(still ? into : [{ transform: 'translateX(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }]), timing),
      page.animate(way(still ? into : [{ transform: `translateX(${width}px)` }, { transform: 'translateX(0)' }]), timing),
    ]);
    const run = sub.slide = { anims };
    settled(anims).then(() => {
      if (sub.slide !== run) return;
      sub.slide = null;
      delete drawer.dataset.mgMoving;
      for (const anim of anims) anim.cancel();
      if (!drawer.contains(document.activeElement) && document.activeElement !== document.body) return;
      if (sub.level === 1) drawer.querySelector(`[data-nwb-page="${sub.page}"]`)?.focus({ preventScroll: true });
      else focusFirst(page);
    });
  }

  /* ✦ → 译文：这本书用哪种译文（一本书一种），这一话实际用的，汉化对不齐时怎么办，日中怎么排 */
  const engineName = engine => engine?.provider ? [engine.provider, engine.model].filter(Boolean).join(' · ') : t.engineUser;
  function sourceDetail(source) {
    const chapter = source.chapter === 'linovelib' || source.chapter === 'megulit' ? (source.name && source.chapter === 'linovelib' ? source.name : t.sourceNames[source.chapter])
      : source.chapter === 'none' && prefs.lang !== 'ja' ? t.jaOnly : '';
    const parts = [chapter ? t.chapterNow(chapter) : ''];
    if (source.id === 'megulit' || source.chapter === 'megulit' || (source.fallback && source.chapter !== 'linovelib')) parts.push(source.configured ? t.engineOf(engineName(source.engine)) : t.noApi);
    if (!source.zh) parts.push(t.noZhYet);
    else if (source.id === 'linovelib' && source.chapter === 'linovelib') parts.push(ctx.pairedEdition());
    return parts.filter(Boolean).join(' · ');
  }
  function bilingualPage() {
    const source = ctx.source();
    const bp = w.prefs;
    const one = prefs.lang === 'ja' || prefs.lang === 'zh';
    const bi = (name, values, labels) => segHtml({ esc, attrs: `data-nwb-bi="${name}"`, value: prefs[name], label: name === 'lang' ? bp.lang : t.weight, items: values.map(value => ({ value, label: labels[value], disabled: name === 'mode' && one })) });
    return `<section><h3>${esc(t.bookSource)}</h3>
        ${segHtml({ esc, attrs: 'data-nwb-src', value: source.id, label: t.bookSource, items: ['linovelib', 'megulit'].map(id => ({ value: id, label: (id === 'linovelib' && source.name) || t.sourceNames[id], disabled: id === 'linovelib' && !source.zh, title: id === 'linovelib' && !source.zh ? t.noZhYet : '' })) })}
        <p class="nwb-source-detail" data-nwb-source-detail>${esc(sourceDetail(source))}</p>
        <div data-nwb-fallback-row ${source.id === 'linovelib' ? '' : 'hidden'}>${switchRow('data-nwb-fallback', source.fallback, t.fallback, t.fallbackNote)}</div>
        <p class="nwb-note">${esc(t.sourceRule)}</p>
        <div class="nwb-bi-links"><button type="button" class="nwb-link" data-nwb-mg-tab="translate">${ICONS.mg_translate}<span>${esc(t.engineSettings)}</span></button>
          ${ctx.bookMemory ? `<button type="button" class="nwb-link" data-nw-book-memory>${ICONS.mg_learn}<span>${esc(ctx.bookMemory())}</span></button>` : ''}</div></section>
      <section><h3>${esc(t.show)}</h3>
        <h4>${esc(bp.lang)}</h4>${bi('lang', ['ja', 'zh', 'jazh', 'zhja'], bp)}<p class="nwb-note nwb-seg-note" data-nwb-lang-note>${esc(t.langNotes[prefs.lang])}</p>
        <h4>${esc(t.weight)}</h4>${bi('mode', ['priority', 'parallel'], bp)}<p class="nwb-note nwb-seg-note" data-nwb-mode-note>${esc(one ? t.weightOne : t.weightNotes[prefs.mode])}</p>
        ${switchRow('data-nwb-bi-check="mtLight"', prefs.mtLight, bp.mtLight, '')}</section>`;
  }

  /* 原地更新抽屉里跟设置有关的部分（不重画：焦点、滚动、正在滑的滑块都留着） */
  function syncDrawer() {
    for (const group of drawer.querySelectorAll('[data-nwb-set]')) pressSeg(group, prefs[group.dataset.nwbSet]);
    for (const group of drawer.querySelectorAll('[data-nwb-bi]')) pressSeg(group, prefs[group.dataset.nwbBi]);
    for (const card of drawer.querySelectorAll('[data-nwb-theme]')) card.setAttribute('aria-pressed', String(card.dataset.nwbTheme === prefs.theme));
    const set = (selector, value) => { const node = drawer.querySelector(selector); if (node) node.textContent = value; };
    set('[data-nwb-theme-now]', themeName(currentTheme(), ctx.locale));
    set('[data-nwb-view-note]', t.viewNotes[prefs.view]);
    syncText();
    const head = drawer.querySelector('[data-nwb-text] h3');
    if (head) head.title = t.sizeOf(t.views[prefs.view]);
    const one = prefs.lang === 'ja' || prefs.lang === 'zh';
    set('[data-nwb-lang-note]', t.langNotes[prefs.lang]);
    set('[data-nwb-mode-note]', one ? t.weightOne : t.weightNotes[prefs.mode]);
    for (const button of drawer.querySelectorAll('[data-nwb-bi="mode"] > button')) button.disabled = one;
    const src = drawer.querySelector('[data-nwb-src]');
    if (src) {
      const source = ctx.source();
      pressSeg(src, source.id);
      set('[data-nwb-source-detail]', sourceDetail(source));
      drawer.querySelector('[data-nwb-fallback-row]').hidden = source.id !== 'linovelib';
      const toggle = drawer.querySelector('[data-nwb-fallback]');
      if (toggle) toggle.checked = source.fallback;
    }
  }
  function fontName(id, lang) {
    if (!id || id === 'auto') return lang === 'ruby' ? t.rubyAuto : t.auto;
    if (id.startsWith('imp:')) return id.slice(4).replace(/^MeguLit · /, '');
    if (id.startsWith('sys:')) return id.slice(4);
    return BUNDLED.find(font => font.id === id)?.label || id;
  }
  async function paintFontPick(lang) {
    const pick = drawer.querySelector('[data-nwb-font-pick]');
    if (!pick) return;
    if (pick.dataset.lang === lang && !pick.hidden) { closeFontPick(); return; }
    const chip = drawer.querySelector(`[data-nwb-font-open="${lang}"]`);
    if (!chip || chip.disabled) return;
    chip.closest('.nwb-text-row').after(pick);
    for (const other of drawer.querySelectorAll('[data-nwb-font-open]')) other.setAttribute('aria-expanded', String(other === chip));
    pick.dataset.lang = lang;
    pick.hidden = false;
    const mine = await importedFonts();
    const current = prefs.fonts[lang];
    const item = (id, label, stack) => `<button type="button" data-nwb-font-id="${esc(id)}" aria-pressed="${current === id}" style="font-family:${esc(stack)}"><span>${esc(label)}</span><span lang="ja">あア永 Aa</span></button>`;
    const paint = needle => {
      const keep = entry => !needle || entry.label.toLowerCase().includes(needle);
      const groups = [
        [t.bundled, BUNDLED.map(font => ({ id: font.id, label: font.label, stack: font.stack })).filter(keep)],
        [t.imported, mine.map(name => ({ id: 'imp:' + name, label: name.replace(/^MeguLit · /, ''), stack: `"${name}"` })).filter(keep)],
        [t.system, system.map(font => ({ id: font.id, label: font.label, stack: font.stack })).filter(keep)],
      ].filter(([, list]) => list.length);
      list.innerHTML = (needle ? '' : item('auto', fontName('auto', lang), lang === 'ruby' ? fontStack(prefs.fonts.ja, 'ja', system) : AUTO_FONT[lang])) + groups.map(([title, entries]) => `<h4>${esc(title)}</h4>${entries.map(entry => item(entry.id, entry.label, entry.stack)).join('')}`).join('')
        + (groups.length || !needle ? '' : `<h4>${esc(t.noFont)}</h4>`);
    };
    pick.innerHTML = `<input type="search" class="nwb-find" placeholder="${esc(t.findFont)}" aria-label="${esc(t.findFont)}" spellcheck="false"><div class="nwb-font-list"></div>
      <label class="nwb-link nwb-file"><input type="file" accept=".ttf,.otf,.woff,.woff2,.ttc,font/*" data-nwb-font-file><span>${esc(t.importFont)}</span></label>`;
    const list = pick.querySelector('.nwb-font-list');
    pick.querySelector('input').oninput = event => paint(event.target.value.trim().toLowerCase());
    paint('');
    if (!system.length) {
      system = await systemFonts();
      if (!pick.hidden && pick.dataset.lang === lang) paint(pick.querySelector('input').value.trim().toLowerCase());
    }
  }

  function softIn() {
    if (reduced.matches || !alive) return;
    flowInner.animate?.([{ opacity: 0.35 }, { opacity: 1 }], { duration: 240, easing: EASE_OUT });
  }
  on(window, 'resize', () => { if (drawerKind) placeSegs(drawer, true); });

  /* 改了版式：变量先生效，分页攒一下再排（拖滑条时不每一格都重排） */
  let relayoutTimer = 0;
  function relayoutSoon() {
    clearTimeout(relayoutTimer);
    /* 横竖排互切会把旧轴的滚动量清零。趁换轴前记下的锚点还在，同一次重排里换轴、定位，
       避免在两者之间把新轴的起点存成阅读位置 */
    if (prefs.view === 'flow' && root.dataset.writing !== prefs.writing) {
      relayout({ ord: anchor, offset: anchorOffset });
      return;
    }
    applyLook();
    relayoutTimer = setTimeout(() => { syncFlowPosition(); relayout({ ord: anchor, offset: anchorOffset }); }, 90);
  }
  /* repaint = false：只是选了另一个值（分段、主题、字号），原地更新；true：结构变了（主题编辑、字体列表、重置）才重画那一页 */
  function changed(kind, repaint = true) {
    ctx.save();
    if (kind === 'content') { fadeNext = true; applyLook(); ctx.onBilingual(); }
    else if (kind !== 'panel') relayoutSoon();
    if (!repaint) { syncDrawer(); return; }
    if (drawerKind === 'settings' && drawer.dataset.kind === 'settings') {
      if (sub.level === 2) repaintSub();
      else {
        const page = drawer.querySelector('[data-nwb-set-root]');
        const scroll = page?.scrollTop || 0;
        paintSettings();
        const again = drawer.querySelector('[data-nwb-set-root]');
        if (again) again.scrollTop = scroll;
      }
    }
  }

  on(drawer, 'click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.matches('[data-nwb-close]')) closeDrawer();
    else if (target.dataset.nwbMgTab) {
      /* 译文页里的「换翻译引擎」：先回一级再进翻译 */
      if (mg.level === 2 && mg.native) { slideMegulit(1); closeNative(); mg.level = 1; drawer.dataset.mgLevel = '1'; stopSlide(); }
      enterMegulit(target.dataset.nwbMgTab);
    } else if (target.matches('[data-nwb-mg-back]')) slideMegulit(1);
    else if (target.matches('[data-nwb-sub-back]')) slideSettings(1);
    else if (target.dataset.nwbPage) openSub(target.dataset.nwbPage);
    else if (target.matches('[data-nwb-goto-bilingual]')) {
      openDrawer('megulit', false);
      enterNative('bilingual', true);
    } else if (target.dataset.nwbTab) paintToc(target.dataset.nwbTab);
    else if (target.closest('[data-nwb-src]') && target.dataset.value) ctx.setSource?.(target.dataset.value);
    else if (target.dataset.nwbFontStep) {
      const [min, max] = LAYOUT_RANGE.size;
      const size = Math.min(max, Math.max(min, layout().size + Number(target.dataset.nwbFontStep)));
      if (size === layout().size) return;
      layout().size = size;
      changed('look', false);
    } else if (target.dataset.nwbRubyStep || target.dataset.nwbTrStep) {
      const key = target.dataset.nwbRubyStep ? 'ruby' : 'tr', [min, max, step] = TEXT_RANGE[key], now = TEXT_STEPS[key].now();
      const next = Math.round(Math.min(max, Math.max(min, now + step * Number(target.dataset.nwbRubyStep || target.dataset.nwbTrStep))) * 100) / 100;
      if (next === now) return;
      if (key === 'ruby') prefs.ruby.scale = next;
      else prefs.trScale = next;
      changed('look', false);
    }
    else if (target.dataset.nwbGo != null) { closeDrawer(); ctx.onChapter(Number(target.dataset.nwbGo)); }
    else if (target.dataset.nwbPair != null) { closeDrawer(); ctx.onPair(target.dataset.nwbPair); }
    else if (target.dataset.nwbImport) { closeDrawer(); ctx.importer?.pick(target.dataset.nwbImport); }
    else if (target.dataset.nwbPicture != null) {
      if (target.dataset.nwbPicture === '') zoom(target.querySelector('img').src);
      else { closeDrawer(); goToOrd(Number(target.dataset.nwbPicture)); }
    } else if (target.closest('[data-nwb-set]') && target.dataset.value) {
      const name = target.closest('[data-nwb-set]').dataset.nwbSet;
      if (prefs[name] === target.dataset.value) return;
      syncFlowPosition();
      prefs[name] = target.dataset.value;
      /* 竖排默认从右往左翻，横排默认从左往右翻 */
      if (name === 'writing') prefs.turn = prefs.writing === 'v' ? 'rtl' : 'ltr';
      /* 换模式：二级页（排版）的内容按模式不同，回一级时重画；一级原地改 */
      changed('look', false);
      if (name === 'view' && sub.level === 1) { const holder = drawer.querySelector('[data-nwb-set-sub]'); if (holder) holder.innerHTML = subPage(sub.page); }
    } else if (target.closest('[data-nwb-size-mode]') && target.dataset.value) {
      setSize(target.dataset.value === 'fit' ? 0 : layout().scale || sizeNow());
    } else if (target.matches('[data-nwb-size-fit]')) {
      setSize(0);
    } else if (target.closest('[data-nwb-ratio]') && target.dataset.value) {
      layout().ratio = target.dataset.value;
      pressSeg(target.closest('[data-nwb-ratio]'), target.dataset.value);
      changed('look', false);
    } else if (target.closest('[data-nwb-cols]') && target.dataset.value != null) {
      layout().cols = Number(target.dataset.value);
      pressSeg(target.closest('[data-nwb-cols]'), target.dataset.value);
      changed('look', false);
    } else if (target.closest('[data-nwb-step]') && target.dataset.value) {
      layout().step = target.dataset.value;
      pressSeg(target.closest('[data-nwb-step]'), target.dataset.value);
      changed('look', false);
    } else if (target.closest('[data-nwb-bi]') && target.dataset.value) {
      const name = target.closest('[data-nwb-bi]').dataset.nwbBi;
      if (prefs[name] === target.dataset.value) return;
      prefs[name] = target.dataset.value;
      changed('content', false);
    } else if (target.dataset.nwbReset) {
      layout()[target.dataset.nwbReset] = LAYOUT_DEFAULTS[prefs.view][target.dataset.nwbReset];
      changed('look');
    } else if (target.matches('[data-nwb-reset-all]')) {
      prefs.layout[prefs.view] = { ...LAYOUT_DEFAULTS[prefs.view] };
      changed('look');
    } else if (target.dataset.nwbFontOpen) paintFontPick(target.dataset.nwbFontOpen);
    else if (target.dataset.nwbFontId) {
      const lang = drawer.querySelector('[data-nwb-font-pick]').dataset.lang;
      if (prefs.fonts[lang] === target.dataset.nwbFontId) return;
      prefs.fonts[lang] = target.dataset.nwbFontId;
      changed('look', false);
    } else if (target.dataset.nwbTheme) {
      if (prefs.theme === target.dataset.nwbTheme) return;
      prefs.theme = target.dataset.nwbTheme;
      changed('look', false);
    } else if (target.matches('[data-nwb-theme-new]')) {
      themeFull = prefs.themes.length >= MAX_THEMES;
      if (themeFull) { changed('panel'); return; }
      const base = currentTheme();
      const copy = cleanTheme({ ...base, id: undefined, name: t.copyOf(themeName(base, ctx.locale)) });
      prefs.themes.push(copy);
      prefs.theme = editingTheme = copy.id;
      changed('look');
    } else if (target.dataset.nwbThemeEdit) {
      editingTheme = editingTheme === target.dataset.nwbThemeEdit ? '' : target.dataset.nwbThemeEdit;
      changed('panel');
    } else if (target.dataset.nwbThemeDelete) {
      prefs.themes = prefs.themes.filter(theme => theme.id !== target.dataset.nwbThemeDelete);
      themeFull = false;
      if (prefs.theme === target.dataset.nwbThemeDelete) prefs.theme = THEMES[0].id;
      if (editingTheme === target.dataset.nwbThemeDelete) editingTheme = '';
      changed('look');
    } else if (target.dataset.nwbThemeExport) {
      const theme = prefs.themes.find(entry => entry.id === target.dataset.nwbThemeExport);
      if (!theme) return;
      exported = exportTheme(theme, ctx.locale);
      navigator.clipboard?.writeText(exported).catch(() => {});
      ctx.toast?.(t.themeExported);
      changed('panel');
    } else if (target.matches('[data-nwb-theme-done]')) {
      editingTheme = '';
      changed('panel');
    } else if (target.matches('[data-nwb-theme-import]')) {
      importing = !importing;
      changed('panel');
    } else if (target.matches('[data-nwb-theme-import-go]')) {
      themeFull = prefs.themes.length >= MAX_THEMES;
      if (themeFull) { changed('panel'); return; }
      const theme = importTheme(drawer.querySelector('[data-nwb-theme-in]')?.value);
      if (!theme) { drawer.querySelector('[data-nwb-theme-error]').hidden = false; return; }
      prefs.themes.push(theme);
      prefs.theme = theme.id;
      importing = false;
      changed('look');
    } else if (target.matches('[data-nwb-megulit]')) openDrawer('megulit');
    else if (target.dataset.nwbOpen) ctx.onOpen(target.dataset.nwbOpen);
  });
  on(drawer, 'input', event => {
    const editor = event.target.closest('[data-nwb-editor]');
    if (editor) {
      const theme = prefs.themes.find(entry => entry.id === editor.dataset.nwbEditor);
      if (!theme) return;
      const input = event.target;
      if (input.dataset.nwbColor) {
        theme[input.dataset.nwbColor] = input.value.toUpperCase();
        editor.querySelector(`[data-nwb-hex="${input.dataset.nwbColor}"]`).value = input.value.toUpperCase();
      } else if (input.dataset.nwbHex) {
        const value = input.value.trim().replace(/^(?!#)/, '#');
        if (!/^#[0-9a-f]{6}$/i.test(value)) return;
        theme[input.dataset.nwbHex] = value.toUpperCase();
        editor.querySelector(`[data-nwb-color="${input.dataset.nwbHex}"]`).value = value.toLowerCase();
      } else if (input.dataset.nwbThemeRange) theme[input.dataset.nwbThemeRange] = input.valueAsNumber;
      else if (input.matches('[data-nwb-theme-name]')) {
        theme.name = input.value.trim().slice(0, 40) || theme.name;
        const label = drawer.querySelector(`[data-nwb-theme="${CSS.escape(theme.id)}"] b`);
        if (label) label.textContent = theme.name;
      }
      themeEdited(theme);
      return;
    }
    if (event.target.closest('[data-nwb-size]')) { setSize(event.target.valueAsNumber); return; }
    const row = event.target.closest('[data-nwb-field]');
    if (!row) return;
    const key = row.dataset.nwbField;
    layout()[key] = event.target.valueAsNumber;
    row.querySelector('output').value = fmt(key, layout()[key]);
    row.querySelector('[data-nwb-reset]').disabled = layout()[key] === LAYOUT_DEFAULTS[prefs.view][key];
    ctx.save();
    relayoutSoon();
  });
  on(drawer, 'change', async event => {
    const input = event.target;
    if (input.matches('[data-nwb-fallback]')) ctx.setFallback?.(input.checked);
    else if (input.matches('[data-nwb-ruby-show]')) {
      prefs.ruby.show = input.checked;
      changed('look', false);
    }
    else if (input.dataset.nwbBiCheck) {
      prefs[input.dataset.nwbBiCheck] = input.checked;
      changed('content', false);
    } else if (input.matches('[data-nwb-font-file]') && input.files?.[0]) {
      try {
        const family = await importFont(input.files[0]);
        const lang = drawer.querySelector('[data-nwb-font-pick]')?.dataset.lang || textRoles().main;
        prefs.fonts[lang] = 'imp:' + family;
        ctx.toast?.(t.importedOne(family.replace(/^MeguLit · /, '')));
        changed('look', false);
        closeFontPick();
        paintFontPick(lang);
      } catch { ctx.toast?.(t.importFailed); }
      input.value = '';
    }
  });

  function toggleFull() {
    if (document.fullscreenElement === root) document.exitFullscreen?.().catch(() => {});
    else root.requestFullscreen?.().catch(() => {});
  }
  on(document, 'fullscreenchange', () => { paintChrome(); relayoutSoon(); if (mg.docked) dockMegulit(); });

  /* ---------- 点击、滚轮 ---------- */
  on(root, 'click', event => {
    const target = event.target.closest('button, img[data-zoom], label');
    if (!target) {
      if (!event.target.closest('[data-nwb-drawer]') && drawerKind && !window.getSelection()?.toString()) closeDrawer();
      return;
    }
    if (target.dataset.nwbTool) {
      const tool = target.dataset.nwbTool;
      if (tool === 'toc' || tool === 'settings' || tool === 'megulit') openDrawer(tool);
      else if (tool === 'full') toggleFull();
    } else if (target.matches('[data-nwb-back]')) ctx.onBack();
    else if (target.dataset.nwbChapter) ctx.onChapter(ctx.chapterIndex() + Number(target.dataset.nwbChapter));
    else if (target.dataset.nwbEdge) turn(sideDelta(target.dataset.nwbEdge));
    else if (target.matches('[data-nwb-shelf-add]')) ctx.onShelf(target);
    else if (target.matches('[data-nwb-hint-ok]')) dismissHint();
    else if (target.matches('img[data-zoom]')) zoom(target.currentSrc || target.src);
    else if (target.matches('[data-nwb-zoom-close]')) unzoom();
  });
  const sideDelta = side => (side === 'left') === (prefs.turn === 'rtl') ? 1 : -1;
  on($('[data-nwb-zoom]'), 'click', event => { if (!event.target.closest('img')) unzoom(); });

  /* 页边热区上的指针（悬停掀页角、按住拖、松手、点一下）在 novel-page-curl.js 里统一处理。
     到了这一话的头尾没有下一页可卷，照旧交给 click 换话。 */
  const clickTurn = leaf => {
    const now = performance.now();
    const fast = now - lastTurnAt < 450;
    lastTurnAt = now;
    commitCurl(leaf);
    leaf.session.auto({ fast });
  };
  edgeDrive = bindPageCurlEdges({
    edges: root.querySelectorAll('[data-nwb-edge]'), signal: listeners.signal,
    enabled: canCurl, deltaOf: edge => sideDelta(edge.dataset.nwbEdge),
    current: () => curl, open: openCurl, finish: finishTurn,
    press: () => { reveal('top', false); reveal('bottom', false); },
    click: clickTurn, turned: commitCurl,
  });
  function zoom(src) { const box = $('[data-nwb-zoom]'); box.querySelector('img').src = src; box.hidden = false; }
  function unzoom() { $('[data-nwb-zoom]').hidden = true; }

  on($('[data-nwb-scrub]'), 'input', event => jumpTo(event.target.valueAsNumber));

  let wheelSum = 0, wheelAt = 0;
  /* Ctrl + 滚轮（触控板捏合也是这个）：调整当前模式的整体大小，不让整个页面跟着浏览器缩放。
     桌面版里 WebView2 自己的缩放热键本来就关着（Tauri 2 窗口配置 zoomHotkeysEnabled 默认 false，wry 据此 SetIsZoomControlEnabled /
     SetIsPinchZoomEnabled(false)，desktop 没有打开它）；这里仍然 preventDefault，在浏览器里打开测试页、或以后有人打开缩放热键时也不会整页缩放 */
  let zoomSum = 0, zoomAt = 0;
  on(root, 'wheel', event => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const now = performance.now();
    if (now - zoomAt > 400) zoomSum = 0;
    zoomSum += event.deltaY;
    if (Math.abs(zoomSum) < 40 || now - zoomAt < 90) return;
    zoomAt = now;
    stepSize(zoomSum < 0 ? 1 : -1);
    zoomSum = 0;
  }, { passive: false });
  on(stage, 'wheel', event => {
    if (event.ctrlKey) return;
    if (prefs.view === 'flow') {
      /* 竖排的长卷横着滚：滚轮往下 = 往左读 */
      if (prefs.writing === 'v' && !event.shiftKey && Math.abs(event.deltaY) > Math.abs(event.deltaX)) { event.preventDefault(); flow.scrollLeft -= event.deltaY; }
      return;
    }
    event.preventDefault();
    const now = performance.now();
    if (now - wheelAt > 600) wheelSum = 0;
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    wheelSum += horizontal ? event.deltaX * (prefs.turn === 'rtl' ? -1 : 1) : event.deltaY;
    if (Math.abs(wheelSum) < 40 || now - wheelAt < 320) return;
    wheelAt = now;
    turn(Math.sign(wheelSum));
    wheelSum = 0;
  }, { passive: false });
  let flowTicking = false;
  on(flow, 'scroll', () => {
    if (flowTicking) return;
    flowTicking = true;
    requestAnimationFrame(() => { flowTicking = false; if (prefs.view === 'flow') { syncFlowPosition(); $('[data-nwb-folio]').textContent = t.percent(flowPercent()); } });
  }, { passive: true });

  let resizeTimer = 0;
  /* 2026-12-12（CI #2178、#2162）：observe 时会先报一次现有尺寸，书页刚排好 140 ms 后又按同样的尺寸整页重排一遍，换掉书页上的节点。
     舞台尺寸和上次排版用的一样就不重排 */
  const resized = () => !lastBox || lastBox.view !== prefs.view || lastBox.stageW !== stage.clientWidth || lastBox.stageH !== stage.clientHeight;
  const resize = new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (prefs.view !== 'flow' && resized()) relayout({ ord: anchor, offset: anchorOffset }); }, 140); });
  resize.observe(stage);

  /* 点读、拖选：同一张点读框，只认正文里的日文句子 */
  bindTextLookup({
    root, signal: listeners.signal,
    blockOf: node => node?.closest?.('.page-curl, .nwb-measure, [data-nwb-drawer]') ? null : node?.closest?.('.nw-ja') || null,
    contextOf: block => ctx.contextOf(block),
  });

  /* Ctrl + = / Ctrl + + / Ctrl + −：调整整体大小；Ctrl + 0：适应窗口 */
  function sizeKey(event) {
    if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey && event.key !== '+') return false;
    if (event.key === '=' || event.key === '+' || event.code === 'NumpadAdd') { stepSize(1); return true; }
    if (event.key === '-' || event.code === 'NumpadSubtract') { stepSize(-1); return true; }
    if (event.key === '0' || event.code === 'Numpad0') { sizeToast = false; setSize(0); return true; }
    return false;
  }

  function key(event) {
    if (event.key === 'Escape') {
      if (!$('[data-nwb-zoom]').hidden) { unzoom(); return true; }
      /* 点读与翻译设置停在二级：先退回一级（和面板里按 Esc 一样），再按才收起 */
      if (drawerKind === 'megulit' && drawer.dataset.kind === 'megulit' && mg.level === 2) { slideMegulit(1); return true; }
      if (drawerKind) { closeDrawer(); return true; }
      return false;
    }
    if (event.target?.closest?.('input, textarea, select, [contenteditable]') && !['checkbox', 'radio', 'range'].includes(event.target.type)) return false;
    const lower = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (lower === 't') { openDrawer('toc'); return true; }
    if (lower === 's') { openDrawer('settings'); return true; }
    if (lower === 'm') { openDrawer('megulit'); return true; }
    if (lower === 'f') { toggleFull(); return true; }
    if (event.target?.type === 'range') return false;
    if (prefs.view === 'flow') {
      if (prefs.writing === 'h' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        ctx.onChapter(ctx.chapterIndex() + ((event.key === 'ArrowRight') === (prefs.turn === 'ltr') ? 1 : -1));
        return true;
      }
      return false;
    }
    const forward = prefs.turn === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = prefs.turn === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    if ([forward, 'ArrowDown', 'PageDown', ' '].includes(event.key) && !event.shiftKey) return turn(1);
    if ([backward, 'ArrowUp', 'PageUp'].includes(event.key) || (event.key === ' ' && event.shiftKey)) return turn(-1);
    if (event.key === 'Home') { jumpTo(0); return true; }
    if (event.key === 'End') { jumpTo(pages.length - 1); return true; }
    return false;
  }

  function goToOrd(ord) {
    if (prefs.view === 'flow') return scrollToOrd(ord);
    jumpTo(pageOfPlace(ord, 0));
    reportPosition();
  }

  applyLook();
  paintChrome();
  try { if (!localStorage.getItem(HINT_KEY)) $('[data-nwb-hint]').hidden = false; } catch { /* 隐私模式 */ }
  importedFonts().then(() => { if (alive && [prefs.fonts.ja, prefs.fonts.zh].some(id => id.startsWith('imp:'))) relayoutSoon(); });
  if ([prefs.fonts.ja, prefs.fonts.zh].some(id => id.startsWith('sys:'))) systemFonts().then(list => { system = list; if (alive) relayoutSoon(); });
  root.focus({ preventScroll: true });

  return {
    root,
    flow,
    loading(on) { status.textContent = t.loading; status.hidden = !on; },
    /* at: 'start' | 'end' | 序号（块的 data-ord） | { ord, offset } | 'keep'（同一话换了正文，停在同一处）。
       remap(ord, offset) → { ord, offset } | null：同一话换正文时旧块序号怎么对到新正文；'keep' 不给时块序号不变（补译） */
    setContent(html, at = 'start', remap = null) {
      /* 同一话换正文（补译、换显示）才接着滚到的地方；换话时位置由 at 给 */
      if (at === 'keep' || remap) syncFlowPosition();
      const previous = source;
      source = html;
      refreshSources();
      status.hidden = true;
      if (at === 'keep' || remap) remaps.push({ from: previous, to: html, fn: remap || ((ord, offset) => ({ ord, offset })) });
      else remaps = [];
      swapFade = Boolean(remap);
      if (at === 'keep') at = convert({ ord: anchor, offset: anchorOffset }, anchorSource) || { ord: anchor, offset: anchorOffset };
      /* 先记成当前位置：排版还没完时紧接着又换正文，从这里接着换算 */
      if (typeof at === 'number') { anchor = at; anchorOffset = 0; anchorSource = html; }
      else if (at && typeof at === 'object') { anchor = at.ord; anchorOffset = at.offset || 0; anchorSource = html; }
      else if (at === 'start') { anchor = 0; anchorOffset = 0; anchorSource = html; }
      /* 换了语言显示 / 主次：书页上旧的一版淡出、新的在下面；瀑布流淡入 */
      const relang = fadeNext;
      fadeNext = false;
      if (relang) swapFade = true;
      const done = relayout(at);
      if (relang && prefs.view === 'flow') Promise.resolve(done).then(softIn);
      return done;
    },
    /* 本书译文换了（数字键或别处）、这一话的来源定下来了：开着的抽屉跟着改 */
    refreshPanel() {
      refreshSources();
      if (drawerKind) syncDrawer();
    },
    appendContent(html) {
      /* 接在后面：前面各块的序号不变 */
      remaps.push({ from: source, to: (source || '') + html, fn: (ord, offset) => ({ ord, offset }) });
      source = (source || '') + html;
      refreshSources();
      if (prefs.view !== 'flow') return relayout({ ord: anchor, offset: anchorOffset });
      const blocks = blocksOf(source);
      for (const sentinel of flowInner.querySelectorAll(':scope > .nwb-sentinel')) sentinel.remove();
      const have = flowInner.querySelectorAll(':scope > [data-ord]').length;
      flowInner.append(...blocks.slice(have));
      shownSource = source;
      for (const img of flowInner.querySelectorAll('.nw-img img')) img.dataset.zoom = '';
      paintChrome();
      return Promise.resolve();
    },
    chrome: paintChrome,
    turn,
    key,
    jumpTo,
    goToOrd,
    openDrawer: kind => openDrawer(kind, false),
    closeDrawer,
    relayout: () => { syncFlowPosition(); return relayout({ ord: anchor, offset: anchorOffset }); },
    ready: () => ready,
    sizeKey,
    size: () => ({ scale: layout().scale, now: sizeNow(), clamped: sizeClamped() }),
    state: () => ({ view: prefs.view, cursor, pages: pages.length, cols, spread, anchor, offset: anchorOffset, drawer: drawerKind, turning: Boolean(turning || curl), moves,
      curl: curl ? { delta: curl.delta, committed: curl.committed, peek: curl.peek, ...curl.session.state() } : null }),
    /* 测试用：每一页的文字（插图页是 [img:a] 这样的记号），和每页第一块的序号 */
    pagesText: () => pages.map(page => page.blank ? '' : page.plate ? `[img${page.half ? ':' + page.half : ''}]` : page.frag.textContent),
    pageStarts: () => pages.map(page => page.start),
    pageOffsets: () => pages.map(page => page.offset || 0),
    destroy() {
      alive = false;
      finishTurn();
      clearDrawer();
      offMenuClosed();
      offDockBack();
      listeners.abort();
      resize.disconnect();
      clearTimeout(relayoutTimer);
      clearTimeout(resizeTimer);
      if (document.fullscreenElement === root) document.exitFullscreen?.().catch(() => {});
      root.remove();
      document.documentElement.classList.remove('nwb-lock');
    },
  };
}
