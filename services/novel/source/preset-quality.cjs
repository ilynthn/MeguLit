// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// 只检查标明语种的预置小说正文，不干预用户手动导入的书、图片或漫画。
function checkText(chapters, language, source) {
  // 短篇附带的英文发行说明可能比作品本身更长。只在该站标明起止时缩小统计范围，不改原书。
  if (source === 'gutenberg') {
    const lines = chapters.flatMap(c => c.paragraphs);
    const start = lines.findIndex(line => /^\*{3}\s*START OF (THE|THIS) PROJECT GUTENBERG EBOOK\b/i.test(line));
    const end = lines.findIndex(line => /^\*{3}\s*END OF (THE|THIS) PROJECT GUTENBERG EBOOK\b/i.test(line));
    if (start >= 0 && end > start) chapters = [{ paragraphs: lines.slice(start + 1, end) }];
  }
  let letters = 0, han = 0, kana = 0, latin = 0, hangul = 0, size = 0, corrupt = 0, sentences = 0, warnings = 0;
  for (const chapter of chapters) {
    for (const line of chapter.paragraphs) {
      const text = line.replace(/\s/gu, '');
      size += text.length;
      letters += text.match(/\p{L}/gu)?.length || 0;
      han += text.match(/\p{Script=Han}/gu)?.length || 0;
      kana += text.match(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu)?.length || 0;
      latin += text.match(/\p{Script=Latin}/gu)?.length || 0;
      hangul += text.match(/\p{Script=Hangul}/gu)?.length || 0;
      corrupt += text.match(/[\uFFFD\p{Co}\p{Cc}]/gu)?.length || 0;
      sentences += text.match(/[。！？!?]+/gu)?.length || 0;
      if (/The text on this page is estimated to be only [0-6]?\d(?:\.\d+)?% accurate/i.test(line)) warnings++;
    }
  }
  const native = { ja: han + kana, en: latin, ko: hangul + han }[language] ?? han;
  // 短篇、诗歌可能没有句号，长句只在夹杂大量外文时作为额外信号。
  if (!letters || warnings >= 2 || corrupt > size * .02 ||
      (size >= 400 && (native < letters * .6 || (language === 'ja' && kana < letters * .05) ||
        (size > 260 * (sentences + 1) && native < letters * .85)))) throw Error('NOVEL_TEXT_QUALITY');
}

module.exports = { checkText };
