// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 用户自己手头的汉化：读各种常见格式，认出章节，交给对照阅读去按话配、逐句对齐。
   2026-12-08 店主：「要能够识别各种汉化过的格式啊，可以让用户自己导入，然后我们来做完美匹配」。
   认的格式：TXT（UTF-8 / UTF-16 / GBK / GB18030，自动判断）、Markdown、HTML / XHTML（网页另存）、MHTML、DOCX、EPUB，
   以及装着这些文件的 ZIP、文件夹（一个文件一话，或者一个文件一整本，都行）。
   读出来的东西只在本机用，这里不联网。
   返回 { title, chapters: [{ title, volume, blocks: [{ t: 'p', text }], file }], files: [{ name, format, chapters }], skipped: [{ name, reason }] }
   skipped 的 reason：format 不认识的格式 / empty 没有正文 / missing 找不到 / damaged 损坏 / locked 有密码 / large 太大 */
const fs = require('node:fs');
const path = require('node:path');
const zip = require('../../core/zip-extract.cjs');
const { decode, normalize, looksLikeHeading, frontMatter } = require('./parse-txt.cjs');
const { readEpub, htmlToParagraphs, decodeEntities } = require('./parse-epub.cjs');

const FORMAT = { txt: 'txt', text: 'txt', md: 'md', markdown: 'md', html: 'html', htm: 'html', xhtml: 'html', mhtml: 'mhtml', mht: 'mhtml', docx: 'docx', epub: 'epub', zip: 'zip' };
const MAX_FILE = 64 * 1024 * 1024;
const MAX_FILES = 3000;
const formatOf = name => FORMAT[path.extname(String(name)).slice(1).toLowerCase()] || '';
const stem = name => path.basename(String(name)).replace(/\.[^.]+$/, '');
/* 文件名里的数字按数值排：第2话 排在 第10话 前面 */
const natural = new Intl.Collator('zh', { numeric: true, sensitivity: 'base' });
/* 先比不带扩展名的名字：12.html 排在 12_2.html 前面（站点分页存下来的文件） */
const bare = name => name.replace(/\.[^./\\]+$/, '');
const byName = (a, b) => natural.compare(bare(a), bare(b)) || natural.compare(a, b);

/* 汉化里常见的章节标题（parse-txt 的规则之外）：第 X 话 / 回 / 节 / 集，卷 X，以及只有汉化里才有的叫法 */
const ZH_HEADINGS = [
  /^第[〇零一二三四五六七八九十百千两兩\d０-９]{1,12}[章卷回節节話话幕部篇集]/,
  /^卷[〇零一二三四五六七八九十百千两兩\d０-９]{1,6}(?:[\s　:：]|$)/,
  /^(?:序章|序幕|序言|楔子|引子|终章|終章|尾声|尾聲|终幕|終幕|后记|後記|番外|外传|外傳|幕间|幕間|间章|間章|闲话|閑話|插话|插話|特典|短篇|SS)(?:[\s　:：·・、\d一二三四五六七八九十]|$)/,
];
const TAIL = /[。．！？!?，,；;：:]$/;
const heading = (line, previousBlank, index) => {
  const text = line.trim();
  if (!text || text.length > 48 || TAIL.test(text)) return false;
  return ZH_HEADINGS.some(pattern => pattern.test(text)) || looksLikeHeading(line, previousBlank, index);
};

/* 转载方、录入组留在文件里的话：网址、出处声明、「请在 24 小时内删除」之类，不是正文。只看短行：正文里长长的一段碰巧带上这些词的不动。
   本机签名组件还可以补充它那些来源特有的出处声明（site-code.cjs noise()） */
const BOILERPLATE = /https?:\/\/|www\.[a-z0-9-]+\.[a-z]{2,}|本文来自|本书来自|更多精彩|TXT\s*(?:手机)?电子书|电子书下载|仅供.{0,10}(?:学习|试阅|交流)|僅供.{0,10}(?:學習|試閱|交流)|24\s*小时内删除|24\s*小時內刪除|禁[作止]商业|不负担任何责任|^(?:录入|錄入|图源|圖源|扫图|掃圖|修图|修圖|翻译|翻譯|校对|校對|润色|潤色|发布|發布|转自|轉自)\s*[:：]/i;
/* 网页另存带下来的翻页条：整行只有「上一章 目录 下一章」这类词 */
const NAVIGATION = /^(?:(?:上一?[章页頁话話节節篇]|下一?[章页頁话話节節篇]|返回(?:目录|目錄|书页|書頁|首页|首頁|顶部|頂部)?|目录|目錄|首页|首頁|[+＋]?书签|[+＋]?書籤|加入书[签架]|加入書[籤架]|推荐本书|推薦本書|点赞|點贊|投票|举报|舉報)[\s　|｜·>＞<＜←→«»-]*)+$/;
/* 零宽字符、BOM 之类看不见的格式符（Unicode Cf）去掉 */
const noiseCache = new Map();
function packNoise() {
  const list = require('../site-code.cjs').noise();
  const key = list.join('\n');
  if (!noiseCache.has(key)) noiseCache.set(key, list.length ? new RegExp(list.map(source => '(?:' + source + ')').join('|'), 'i') : null);
  return noiseCache.get(key);
}
const clean = lines => {
  const extra = packNoise();
  return lines.map(line => String(line).replace(/\p{Cf}/gu, '').trim())
    .filter(line => line && !(line.length <= 80 && (BOILERPLATE.test(line) || extra?.test(line))) && !NAVIGATION.test(line));
};
const SENTENCE = /[。！？!?…」』]/;
const sizeOf = chapter => chapter.blocks.reduce((sum, block) => sum + block.text.length, 0);

/* 一串行（带不带「这一行是标题」的记号）→ 章节 */
function chaptersOf(lines) {
  const chapters = [];
  let current = null;
  let previousBlank = true;
  lines.forEach((entry, index) => {
    const line = typeof entry === 'string' ? entry : entry.text;
    const marked = typeof entry === 'object' && entry.heading;
    if (marked || heading(line, previousBlank, index)) {
      current = { title: line.trim(), lines: [] };
      chapters.push(current);
      previousBlank = true;
      return;
    }
    previousBlank = !line.trim();
    if (!line.trim()) return;
    if (!current) { current = { title: '', lines: [] }; chapters.push(current); }
    current.lines.push(line);
  });
  /* 只有标题没有正文的一段是卷名（「第一卷 ××」后面紧跟「第一话」）：记在后面各话的 volume 上 */
  let volume = '';
  const out = [];
  for (const chapter of chapters) {
    const blocks = clean(chapter.lines).map(text => ({ t: 'p', text }));
    if (!blocks.length) { if (chapter.title) volume = chapter.title; continue; }
    out.push({ title: chapter.title, volume, blocks });
  }
  return tidy(out);
}
/* 不是正文的零碎：第一个章名之前的书名、作者、站点导航（和 parse-txt 一样，四百字以内的丢掉）；
   以及网页里站名、书名那种标题底下只挂着一两个词的 */
function tidy(chapters) {
  const out = chapters.slice();
  while (out.length > 1 && !out[0].title && sizeOf(out[0]) <= 400) out.shift();
  const real = out.filter(chapter => sizeOf(chapter) >= 40 || chapter.blocks.some(block => SENTENCE.test(block.text)));
  return real.length ? real : out;
}

/* TXT：parse-txt 认 UTF-8 / 带 BOM 的 UTF-16 / GB18030 / Shift_JIS；这里补上不带 BOM 的 UTF-16。
   两个字节一组读成字，几乎全是常见的字（ASCII、中日文标点、汉字、假名、全角）而反过来读不是，就是这个字节序；
   GBK 和 UTF-8 的正文两种读法都是一堆生僻区的字，不会被认错 */
const common = unit => unit === 0x0a || unit === 0x0d || unit === 0x09 || (unit >= 0x20 && unit < 0x7f) || (unit >= 0x2000 && unit < 0x2070) ||
  (unit >= 0x3000 && unit < 0x3100) || (unit >= 0x4e00 && unit < 0xa000) || (unit >= 0xff00 && unit < 0xfff0);
function decodeText(bytes) {
  const size = Math.min(bytes.length & ~1, 16384);
  if (size >= 4 && bytes[0] !== 0xff && bytes[0] !== 0xfe && bytes[0] !== 0xef) {
    let little = 0;
    let big = 0;
    for (let i = 0; i < size; i += 2) { if (common(bytes[i] | bytes[i + 1] << 8)) little++; if (common(bytes[i] << 8 | bytes[i + 1])) big++; }
    const units = size / 2;
    if (little > units * 0.95 && big < units * 0.6) return new TextDecoder('utf-16le').decode(bytes);
    if (big > units * 0.95 && little < units * 0.6) { const swapped = Buffer.from(bytes.subarray(0, bytes.length & ~1)); swapped.swap16(); return new TextDecoder('utf-16le').decode(swapped); }
  }
  return decode(bytes).text;
}
/* 书名：开头几行里的「书名：××」或者单独一行的《××》 */
function titleOf(text) {
  const head = normalize(text).split('\n').slice(0, 12).map(line => line.trim());
  return frontMatter(text).title || head.map(line => /^《([^《》]{1,60})》$/.exec(line)?.[1]).find(Boolean) || '';
}
function fromText(bytes) {
  const text = decodeText(bytes);
  return { title: titleOf(text), chapters: chaptersOf(normalize(text).split('\n')) };
}

/* Markdown：# 标题是章节；正文去掉强调、链接、引用这些记号 */
function fromMarkdown(bytes) {
  const lines = [];
  let fenced = false;
  for (const raw of normalize(decodeText(bytes)).split('\n')) {
    if (/^\s*(?:```|~~~)/.test(raw)) { fenced = !fenced; continue; }
    if (fenced || /^\s*(?:[-*_]\s*){3,}$/.test(raw) || /^\s*[=-]{3,}\s*$/.test(raw)) continue;
    const found = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(raw);
    const text = (found ? found[2] : raw)
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}>\s?/, '').replace(/(\*\*|__|~~|`)/g, '').replace(/(^|[^\\*])\*([^*\n]+)\*/g, '$1$2').replace(/\\([\\`*_{}[\]()#+\-.!>])/g, '$1');
    lines.push(found && found[1].length <= 3 ? { text, heading: true } : text);
  }
  return chaptersOf(lines);
}

/* HTML：h1–h3 是章节标题；编码看 <meta charset> 和 BOM，没写的按 TXT 的办法猜 */
const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
function decodeHtml(bytes) {
  /* 读得通 UTF-8 的就是 UTF-8：另存、转存过的网页常常内容已经是 UTF-8，<meta> 里还写着原来的 GBK */
  try { return strictUtf8.decode(bytes); } catch { /* 不是 UTF-8，看网页自己写的编码 */ }
  const head = bytes.subarray(0, 2048).toString('latin1');
  const declared = /charset\s*=\s*["']?\s*([\w-]+)/i.exec(head)?.[1]?.toLowerCase();
  if (declared && !/^utf-?8$/.test(declared)) {
    try { return new TextDecoder(/^(?:gb2312|gbk|gb_2312-80)$/.test(declared) ? 'gb18030' : declared).decode(bytes); } catch { /* 写错了编码名，照 TXT 的办法猜 */ }
  }
  return decodeText(bytes);
}
const MARK = '\u0001';
/* 页面上不显示的字不是正文。有的网页每页混着二十来段藏起来的重复段落（和网文对照取页面时一样），
   藏法是一条样式规则，例如 p[data-k…]{position:absolute;transform:scale(0)}；浏览器「另存为单个文件」会把这条规则一起存下来。
   这里只认写死的规则：不在 @media 之类条件里，选择器最后一节是 标签[属性] / 标签.类 / 标签#id，前面只有标签名和 #id（不看 :hover、祖先的类这些会变的状态） */
const HIDES = /(?:^|[;{\s])(?:display\s*:\s*none|visibility\s*:\s*hidden|transform\s*:\s*scale\(\s*0(?:\s*,\s*0)?\s*\)|font-size\s*:\s*0(?:px|em|rem|%)?|opacity\s*:\s*0(?:\.0+)?)\s*(?:!important\s*)?(?:;|$)/i;
/* 只动这几种装字的元素，先里后外（段落里藏着的一小截先去掉，再看段落本身） */
const TEXT_ELEMENTS = ['span|font|em|i|b|strong|a', 'li', 'p'];
function hiddenBy(css) {
  const hidden = { attrs: new Set(), classes: new Set(), ids: new Set() };
  /* 注释和不带花括号的 @ 语句（@charset、@import）先去掉 */
  let plain = String(css).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[\w-]+[^{};]*;/g, '');
  /* 条件规则（@media、@supports…）整块不看：先去掉最里层的普通规则，再去掉剩下的带花括号的 @ 块 */
  for (let before = ''; before !== plain;) { before = plain; plain = plain.replace(/@[\w-]+[^{};]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ''); }
  for (const [, selectors, body] of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!HIDES.test(body)) continue;
    for (const selector of selectors.split(',')) {
      const steps = selector.trim().split(/\s*[\s>]\s*/);
      const last = steps.pop();
      if (!steps.every(step => /^(?:[a-z][a-z0-9]*|#[\w-]+)$/i.test(step))) continue;
      let found;
      if ((found = /^[a-z0-9]*\[([\w-]+)\]$/i.exec(last))) hidden.attrs.add(found[1].toLowerCase());
      else if ((found = /^[a-z0-9]*\.([\w-]+)$/i.exec(last))) hidden.classes.add(found[1]);
      else if ((found = /^[a-z0-9]*#([\w-]+)$/i.exec(last))) hidden.ids.add(found[1]);
    }
  }
  return hidden;
}
function withoutHidden(html, css) {
  const hidden = hiddenBy(css);
  const shown = (whole, tag, attributes) => {
    const names = [...attributes.matchAll(/([^\s"'=<>/]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*))?/g)].map(found => found[1].toLowerCase());
    const value = name => new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]*))`, 'i').exec(attributes)?.slice(1).find(part => part !== undefined) || '';
    if (names.some(name => hidden.attrs.has(name))) return '';
    if (hidden.classes.size && value('class').split(/\s+/).some(name => hidden.classes.has(name))) return '';
    if (hidden.ids.size && hidden.ids.has(value('id'))) return '';
    return HIDES.test(value('style')) ? '' : whole;
  };
  return TEXT_ELEMENTS.reduce((text, tags) => text.replace(new RegExp(`<(${tags})\\b([^>]*)>[\\s\\S]*?<\\/\\1\\s*>`, 'gi'), shown), html);
}
function fromHtmlText(html, css = '') {
  const styles = [...String(html).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(found => found[1]).join('\n');
  const marked = withoutHidden(String(html), css + '\n' + styles).replace(/<title\b[\s\S]*?<\/title>/gi, '')
    .replace(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) => `<p>${MARK}${inner.replace(/<[^>]+>/g, '')}</p>`);
  return chaptersOf(htmlToParagraphs(marked).map(text => text.startsWith(MARK) ? { text: text.slice(1), heading: true } : text));
}

/* MHTML（浏览器「另存为单个文件」）：MIME 多段。正文是第一段 text/html；text/css 的各段是页面当时生效的样式（脚本加的规则也在），
   用来认出页面上藏起来的字 */
function fromMhtml(bytes) {
  const raw = bytes.toString('latin1');
  const boundary = /boundary\s*=\s*"?([^"\r\n;]+)"?/i.exec(raw.slice(0, 4000))?.[1];
  const parts = (boundary ? raw.split('--' + boundary).slice(1) : [raw]).flatMap(part => {
    const split = part.search(/\r?\n\r?\n/);
    if (split < 0) return [];
    const headers = part.slice(0, split);
    const type = /content-type\s*:\s*(text\/(?:html|css))/i.exec(headers)?.[1]?.toLowerCase();
    if (!type) return [];
    const body = part.slice(split).replace(/^\r?\n\r?\n/, '');
    const encoding = /content-transfer-encoding\s*:\s*([\w-]+)/i.exec(headers)?.[1]?.toLowerCase() || '8bit';
    let data;
    if (encoding === 'base64') data = Buffer.from(body.replace(/\s+/g, ''), 'base64');
    else if (encoding === 'quoted-printable') {
      data = Buffer.from(body.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1');
    } else data = Buffer.from(body, 'latin1');
    const charset = /charset\s*=\s*"?([\w-]+)/i.exec(headers)?.[1];
    let text;
    try { text = charset && !/^utf-?8$/i.test(charset) ? new TextDecoder(/^(?:gb2312|gbk)$/i.test(charset) ? 'gb18030' : charset).decode(data) : decodeHtml(data); } catch { text = decodeHtml(data); }
    return [{ type, text }];
  });
  const page = parts.find(part => part.type === 'text/html');
  return page ? fromHtmlText(page.text, parts.filter(part => part.type === 'text/css').map(part => part.text).join('\n')) : [];
}

/* DOCX：word/document.xml 里一个 <w:p> 一段；段落样式是「标题 1–3」（Heading1–3 / Title）的是章节标题 */
async function fromDocx(source) {
  const list = await zip.entries(source, { maxEntries: 20000 });
  const entry = list.find(item => item.name === 'word/document.xml');
  if (!entry) throw Error('damaged');
  const xml = (await zip.readMember(source, entry, MAX_FILE)).toString('utf8');
  const lines = [];
  for (const found of xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const inner = found[1];
    const style = /<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(inner)?.[1] || '';
    const text = decodeEntities(inner.replace(/<w:tab\b[^>]*\/>/g, ' ').replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n')
      .replace(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<[^>]+>/g, (_, kept) => kept ?? ''));
    const top = /^(?:Heading|heading|标题|標題)\s*([1-3])$|^Title$|^[1-3]$/.test(style);
    for (const line of text.split('\n')) lines.push(top && line.trim() ? { text: line, heading: true } : line);
  }
  return chaptersOf(lines);
}

/* EPUB：一个正文文件一章。制作工具常把一章按大小切成几个文件，只有第一个在目录里有名字：
   多数文件有名字时，没名字的接在前一章后面 */
async function fromEpub(source) {
  const book = await readEpub(source, { textOnly: true });
  const documents = (book.chapters || []).map(chapter => ({ title: chapter.title || '', volume: '',
    blocks: clean(chapter.paragraphs || []).map(text => ({ t: 'p', text })) })).filter(chapter => chapter.blocks.length);
  const split = documents.filter(chapter => chapter.title).length * 2 >= documents.length;
  const chapters = [];
  for (const chapter of documents) {
    if (split && !chapter.title && chapters.length) chapters.at(-1).blocks.push(...chapter.blocks);
    else chapters.push(chapter);
  }
  return { chapters: tidy(chapters) };
}

/* 一个文件（磁盘上的路径，或者 ZIP 里读出来的字节）→ { format, title?, chapters } */
async function readOne(name, { file, bytes }) {
  const format = formatOf(name);
  if (!format) throw Error('format');
  /* EPUB 和 DOCX 本身是 ZIP：按路径或按字节读都行 */
  if (format === 'epub') return { format, ...(await fromEpub(bytes || file)) };
  if (format === 'docx') return { format, chapters: await fromDocx(bytes || file) };
  const data = bytes || fs.readFileSync(file);
  if (format === 'txt') return { format, ...fromText(data) };
  if (format === 'md') return { format, chapters: fromMarkdown(data) };
  if (format === 'html') return { format, chapters: fromHtmlText(decodeHtml(data)) };
  return { format, chapters: fromMhtml(data) };
}

/* 站点把一话分成几页、一页存一个文件的（话名后面带「（2/3）」）：挨着的几页按页码接回一话 */
const PAGED = /^(.*?)[\s　]*[（(]\s*(\d{1,3})\s*[/／]\s*\d{1,3}\s*[）)]$/;
function joinPages(chapters) {
  const out = [];
  let run = null;
  const flush = () => {
    if (!run) return;
    run.pages.sort((a, b) => a.page - b.page);
    out.push({ ...run.pages[0].chapter, title: run.title, blocks: run.pages.flatMap(entry => entry.chapter.blocks) });
    run = null;
  };
  for (const chapter of chapters) {
    const found = PAGED.exec(chapter.title);
    if (!found) { flush(); out.push(chapter); continue; }
    if (run && run.title !== found[1]) flush();
    run ||= { title: found[1], pages: [] };
    run.pages.push({ page: Number(found[2]), chapter });
  }
  flush();
  return out;
}

/* ZIP 里的文件名：没标 UTF-8 的，中文系统打的包是 GBK。core/zip-extract 按日文包的习惯当 Shift_JIS 读，这里从本地文件头
   取原始字节自己认（和 TXT 一样：先 UTF-8，再在 GB18030 / Shift_JIS 里挑像话的） */
function memberName(fd, entry) {
  if (entry.flag & 0x800) return entry.name;
  const head = Buffer.alloc(30);
  if (fs.readSync(fd, head, 0, 30, entry.local) < 30 || head.readUInt32LE(0) !== 0x04034b50) return entry.name;
  const raw = Buffer.alloc(head.readUInt16LE(26));
  fs.readSync(fd, raw, 0, raw.length, entry.local + 30);
  return decode(raw).text || entry.name;
}

/* paths：文件或文件夹。整理成一本：
   一个文件里认出了好几章 → 就是这些章；只有一章而且没有章节标题 → 这个文件是一话，拿文件名当话名 */
const reasonOf = error => /ENCRYPTED/.test(error.message) ? 'locked' : /LIMIT/.test(error.message) ? 'large' : error.message === 'format' ? 'format' : 'damaged';
async function readTranslation(paths) {
  const sources = [];
  const skipped = [];
  const add = (name, source) => { if (sources.length < MAX_FILES) sources.push({ name, ...source }); };
  const walk = (target, depth) => {
    let stat;
    try { stat = fs.statSync(target); } catch { skipped.push({ name: path.basename(target), reason: 'missing' }); return; }
    if (stat.isDirectory()) {
      if (depth > 3) return;
      for (const name of fs.readdirSync(target).sort(byName)) walk(path.join(target, name), depth + 1);
    } else if (!formatOf(target)) { if (!depth) skipped.push({ name: path.basename(target), reason: 'format' }); }
    else if (stat.size > MAX_FILE) skipped.push({ name: path.basename(target), reason: 'large' });
    else add(path.basename(target), { file: target });
  };
  for (const target of Array.isArray(paths) ? paths : [paths]) walk(String(target), 0);
  const files = [];
  const chapters = [];
  let title = '';
  const take = (name, result) => {
    const lone = result.chapters.length === 1 && !result.chapters[0].title;
    for (const chapter of result.chapters) chapters.push({ title: lone ? stem(name) : chapter.title, volume: chapter.volume || '', blocks: chapter.blocks, file: name });
    files.push({ name, format: result.format, chapters: result.chapters.length });
    title ||= result.title || '';
    if (!result.chapters.length) skipped.push({ name, reason: 'empty' });
  };
  for (const source of sources) {
    try {
      if (formatOf(source.name) !== 'zip') { take(source.name, await readOne(source.name, source)); continue; }
      const fd = fs.openSync(source.file, 'r');
      let members;
      try {
        members = (await zip.entries(source.file, { maxEntries: 20000 })).map(entry => ({ entry, name: memberName(fd, entry) }))
          .filter(({ name }) => !name.endsWith('/') && formatOf(name) && formatOf(name) !== 'zip').sort((a, b) => byName(a.name, b.name));
      } finally { fs.closeSync(fd); }
      if (!members.length) skipped.push({ name: source.name, reason: 'empty' });
      for (const member of members.slice(0, MAX_FILES)) {
        const name = member.name.split('/').pop();
        try { take(name, await readOne(name, { bytes: await zip.readMember(source.file, member.entry, MAX_FILE) })); }
        catch (error) { skipped.push({ name, reason: reasonOf(error) }); }
      }
    } catch (error) { skipped.push({ name: source.name, reason: reasonOf(error) }); }
  }
  /* 没写书名的：选的是一个文件、压缩包或文件夹，就叫它的名字（文件夹名里的点不是扩展名） */
  const picked = (Array.isArray(paths) ? paths : [paths]).map(String).filter(Boolean);
  const isFolder = target => { try { return fs.statSync(target).isDirectory(); } catch { return false; } };
  if (!title && picked.length) title = picked.length > 1 ? path.basename(path.dirname(picked[0])) : isFolder(picked[0]) ? path.basename(picked[0]) : stem(picked[0]);
  return { title, chapters: joinPages(chapters), files, skipped };
}

module.exports = { readTranslation, chaptersOf, decodeText, formatOf };
