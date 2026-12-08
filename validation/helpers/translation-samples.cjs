// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 「导入汉化」的测试样本：一篇自己写的三话小故事（日文原文和它的中文译文，都是为测试编的，不是任何作品的正文），
   按各种常见的汉化文件格式现做出来。不往仓库里放二进制样本。 */
const { zip } = require('./engine-fixtures.cjs');

/* 中文译文：三话，每话几段 */
const CHAPTERS = [
  { title: '第一话 雨天的旧书店', lines: [
    '那天从早上开始就一直在下雨。',
    '美咲在车站前那家旧书店的屋檐下躲雨。',
    '「欢迎光临。要不要进来看看？」',
    '店主是一位戴着圆眼镜的老爷爷，名叫源藏。',
    '书架上摆着三百多本旧书，最贵的一本要两千日元。',
    '美咲用五百日元买下了一本蓝色封面的诗集。',
  ] },
  { title: '第二话 借来的伞', lines: [
    '雨到了傍晚也没有停。',
    '「这把伞你拿去用吧。明天再还就行。」',
    '源藏递过来的是一把黑色的大伞。',
    '美咲道了谢，朝着河边的公寓走去。',
    '回到家已经是晚上七点了。猫正趴在窗边等她。',
    '她把诗集放在桌上，决定明天一定要去还伞。',
  ] },
  { title: '第三话 放晴的早晨', lines: [
    '第二天早上，天空蓝得像是另一个世界。',
    '美咲带着伞和刚烤好的十二块饼干出了门。',
    '旧书店的卷帘门却关着，上面贴着一张纸。',
    '「本店休息三天。源藏」',
    '「真没办法啊。」美咲笑了笑，把伞挂在了门把手上。',
    '饼干她分给了路过的两个小学生。',
  ] },
];
/* 日文原文：和上面一句对一句 */
const ORIGINAL = [
  { title: '第一話　雨の日の古本屋', lines: [
    'その日は朝からずっと雨が降っていた。',
    '美咲は駅前の古本屋の軒下で雨宿りをしていた。',
    '「いらっしゃい。中を見ていくかい？」',
    '店主は丸い眼鏡をかけたお爺さんで、名前を源蔵といった。',
    '本棚には三百冊あまりの古本が並んでいて、いちばん高い本は二千円もした。',
    '美咲は五百円で青い表紙の詩集を買った。',
  ] },
  { title: '第二話　借りた傘', lines: [
    '雨は夕方になっても止まなかった。',
    '「この傘を使いなさい。返すのは明日でいい」',
    '源蔵が差し出したのは黒い大きな傘だった。',
    '美咲は礼を言って、川沿いのアパートへ歩いていった。',
    '家に着いたのは夜の七時だった。猫が窓辺で彼女を待っていた。',
    '彼女は詩集を机に置き、明日は必ず傘を返しに行こうと決めた。',
  ] },
  { title: '第三話　晴れた朝', lines: [
    '次の日の朝、空は別の世界のように青かった。',
    '美咲は傘と焼きたてのクッキー十二枚を持って家を出た。',
    'ところが古本屋のシャッターは閉まっていて、紙が一枚貼ってあった。',
    '「三日間休みます。源蔵」',
    '「しょうがないなあ」美咲は笑って、傘をドアノブに掛けた。',
    'クッキーは通りがかった小学生二人に分けてあげた。',
  ] },
];
const BOOK = '雨天的旧书店';

/* GBK 编码（Node 只会解不会编）：把双字节区解一遍，反过来查 */
let table;
function gbk(text) {
  if (!table) {
    table = new Map();
    const decoder = new TextDecoder('gbk');
    for (let lead = 0x81; lead <= 0xfe; lead++) {
      for (let trail = 0x40; trail <= 0xfe; trail++) {
        if (trail === 0x7f) continue;
        const char = decoder.decode(Uint8Array.of(lead, trail));
        if (char.length === 1 && char !== '�' && !table.has(char)) table.set(char, [lead, trail]);
      }
    }
  }
  return Buffer.from([...text].flatMap(char => {
    if (char.charCodeAt(0) < 0x80) return [char.charCodeAt(0)];
    if (!table.has(char)) throw Error('GBK 里没有这个字：' + char);
    return table.get(char);
  }));
}
const utf16le = (text, bom = true) => Buffer.concat([bom ? Buffer.from([0xff, 0xfe]) : Buffer.alloc(0), Buffer.from(text, 'utf16le')]);
function utf16be(text, bom = true) {
  const body = Buffer.from(text, 'utf16le');
  body.swap16();
  return Buffer.concat([bom ? Buffer.from([0xfe, 0xff]) : Buffer.alloc(0), body]);
}

/* 整本一个 TXT：下载站常见的样子，开头结尾带出处声明 */
const wholeText = (chapters = CHAPTERS) => [
  '《' + BOOK + '》', '作者：测试', '本书来自某下载站，仅供学习交流，请在24小时内删除', '更多精彩请访问 www.example.com', '',
  ...chapters.flatMap(chapter => [chapter.title, '', ...chapter.lines.map(line => '　　' + line), '']),
  '录入：某某',
].join('\r\n');
const chapterText = chapter => chapter.lines.map(line => '　　' + line).join('\r\n\r\n') + '\r\n';
const markdown = (chapters = CHAPTERS) => ['# ' + BOOK, '', ...chapters.flatMap(chapter => ['## ' + chapter.title, '',
  ...chapter.lines.flatMap((line, index) => [index === 1 ? '**' + line + '**' : index === 2 ? '> ' + line : line, '']), '---', ''])].join('\n');
/* 网页另存：站点的导航、脚本、样式都在，正文一段一个 <p> 或者用 <br> 隔开 */
const html = (chapters = CHAPTERS, charset = 'utf-8') => `<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=${charset}">
<title>${BOOK} - 某轻小说站</title><style>p{margin:0}.ad{color:red}</style><script>var chapter = "<p>不是正文</p>";</script></head><body>
<div class="nav"><a href="https://example.com/">首页</a> &gt; <a href="https://example.com/book">${BOOK}</a></div>
${chapters.map((chapter, index) => `<h2>${chapter.title}</h2>\n<div id="content">` + (index % 2
    ? chapter.lines.map(line => '&nbsp;&nbsp;&nbsp;&nbsp;' + line.replace(/「/g, '&#12300;')).join('<br />\n<br />\n')
    : chapter.lines.map(line => `<p>${line}</p>`).join('\n')) + '</div>').join('\n')}
<div class="footer">本文来自 某轻小说站 https://example.com/</div></body></html>`;
/* 浏览器「另存为单个文件」：MIME 多段，各段是 quoted-printable 的 UTF-8。page 是网页那一段（默认是上面的整本网页），
   css 是样式表各段（浏览器把页面当时生效的规则存成 text/css 段，脚本加的规则也在里面） */
function quotedPrintable(text) {
  const quoted = [...Buffer.from(text)].map(byte => byte === 0x0a ? '\r\n' : byte === 0x3d || byte > 0x7e || (byte < 0x20 && byte !== 0x09)
    ? '=' + byte.toString(16).toUpperCase().padStart(2, '0') : String.fromCharCode(byte)).join('');
  /* 一行不超过 76 个字符，用「=」软换行；不能把 =XX 拆开 */
  return quoted.split('\r\n').flatMap(line => {
    const out = [];
    while (line.length > 72) {
      let cut = 72;
      while (line[cut - 1] === '=' || line[cut - 2] === '=') cut--;
      out.push(line.slice(0, cut) + '=');
      line = line.slice(cut);
    }
    return [...out, line];
  });
}
function mhtml(chapters = CHAPTERS, { page = html(chapters), css = ['p{margin:0}'] } = {}) {
  const mark = '------MultipartBoundary--sample----';
  return Buffer.from(['From: <Saved by Blink>', 'Snapshot-Content-Location: https://example.com/book/1.html', 'Subject: =?utf-8?Q?test?=', 'MIME-Version: 1.0',
    'Content-Type: multipart/related;', '\ttype="text/html";', '\tboundary="----MultipartBoundary--sample----"', '', '',
    mark, 'Content-Type: text/html', 'Content-ID: <frame-1@mhtml.blink>', 'Content-Transfer-Encoding: quoted-printable',
    'Content-Location: https://example.com/book/1.html', '', ...quotedPrintable(page), '',
    ...css.flatMap((sheet, index) => [mark, 'Content-Type: text/css', 'Content-Transfer-Encoding: quoted-printable', `Content-Location: cid:css-${index}@mhtml.blink`, '',
      ...quotedPrintable('@charset "utf-8";\n\n' + sheet), '']),
    mark + '--', ''].join('\r\n'), 'latin1');
}
/* DOCX：styled 为真时章名用「标题 1」样式，否则章名只是普通的一段 */
function docx(chapters = CHAPTERS, styled = true) {
  const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const para = (text, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:rPr><w:rFonts w:hint="eastAsia"/></w:rPr><w:t xml:space="preserve">${escape(text.slice(0, 3))}</w:t></w:r><w:r><w:t>${escape(text.slice(3))}</w:t></w:r></w:p>`;
  const body = chapters.flatMap(chapter => [para(chapter.title, styled ? 'Heading1' : ''), ...chapter.lines.map(line => para(line))]).join('');
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${para(BOOK, 'Title')}${body}<w:sectPr/></w:body></w:document>`,
  });
}
function epub(chapters = CHAPTERS) {
  const files = {
    'mimetype': 'application/epub+zip',
    'META-INF/container.xml': '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>',
    'OEBPS/book.opf': `<package><metadata><dc:title>${BOOK}</dc:title><dc:language>zh</dc:language></metadata><manifest>
      <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      ${chapters.map((_, index) => `<item id="c${index}" href="c${index}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest>
      <spine>${chapters.map((_, index) => `<itemref idref="c${index}"/>`).join('')}</spine></package>`,
    'OEBPS/nav.xhtml': `<html><body><nav epub:type="toc"><ol>${chapters.map((chapter, index) => `<li><a href="c${index}.xhtml">${chapter.title}</a></li>`).join('')}</ol></nav></body></html>`,
  };
  chapters.forEach((chapter, index) => {
    files[`OEBPS/c${index}.xhtml`] = `<html><body><h2>${chapter.title}</h2>${chapter.lines.map(line => `<p>${line}</p>`).join('')}</body></html>`;
  });
  return zip(files);
}
/* ZIP，文件名是没标 UTF-8 的 GBK（中文 Windows「发送到压缩文件夹」打出来的样子）；内容不压缩 */
function gbkZip(files) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let value = n; for (let k = 0; k < 8; k++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1; return value >>> 0; });
  const crc32 = bytes => { let value = 0xffffffff; for (const byte of bytes) value = (value >>> 8) ^ crcTable[(value ^ byte) & 255]; return (~value) >>> 0; };
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const raw = gbk(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt32LE(crc32(data), 14);
    head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(raw.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt32LE(crc32(data), 16);
    entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(raw.length, 28); entry.writeUInt32LE(offset, 42);
    local.push(head, raw, data);
    central.push(entry, raw);
    offset += 30 + raw.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

module.exports = { CHAPTERS, ORIGINAL, BOOK, gbk, utf16le, utf16be, wholeText, chapterText, markdown, html, mhtml, docx, epub, gbkZip, zip };
