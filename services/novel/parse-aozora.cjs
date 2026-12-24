// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 青空文庫形式の TXT（https://www.aozora.gr.jp/aozora-manual/index-input.html）：
   - 头部「题名 / 作者」之后两条横线夹着的「【テキスト中に現れる記号について】」说明、末尾「底本：」起的书志都不是正文，去掉
   - くの字点／＼写成〳〵
   - ｜基《よみ》、漢字《よみ》转成和 EPUB 一样的注音：正文写成「基（よみ）」，ruby 记 [起, 止, 读音, 连括号止]，阅读器按它画注音并藏起括号
   - ［＃「X」は大見出し］这类见出し分章；其余［＃…］入力者注（字下げ、傍点、改ページ…）去掉；
     外字※［＃…、第3水準1-84-77］按 JIS X 0213 的面区点还原，写了 U+XXXX 的按码位；两样都没有的写成〓
   只认得出青空格式时才走这里（detect），别的 TXT 照旧由 parse-txt 处理。 */

const RULE = /^-{20,}$/;
const NOTE = /［＃[^］]*］/g;
const KANJI = '\\p{Script=Han}々〆〇ヶヵ仝〓\\u{f0000}-\\u{10ffff}';
/* 没写｜的，注音属于《前面同一种字连成的一串：answer《アンサー》、Ｋ《ケー》、ロンドン《倫敦》。几种字和青空文庫自己的转换器
   aozora2html 分得一样；都不是的只取一个字（？《クエスチョンマーク》） */
const RUNS = [`[${KANJI}]+`, `[A-Za-z0-9#\\-&',]+[.;"?!)]?`, '[Ａ-Ｚａ-ｚ０-９Α-Ωα-ωА-Яа-я−＆’，．]+', '[ァ-ヴーヽヾ]+', '[ぁ-んゝゞ]+', '[^\\s《》｜［］]'];
const RUBY = new RegExp(`｜([^｜《》]+)《([^《》]+)》|(${RUNS.join('|')})《([^《》]+)》`, 'gu');

function detect(text) {
  const head = String(text || '').slice(0, 6000);
  if (/【テキスト中に現れる記号について】/.test(head)) return true;
  return /《[^》]{1,30}》/.test(head) && /\n底本[：:]/.test(String(text || '').slice(-8000));
}

/* JIS X 0213 的面-区-点 → 字。jisx0213.json 是 JIS X 0208 里没有的格子（第3、第4水準和增补符号），一行一个「面-区」，按点排；
   两个码位拼成的字单独一条。其余的格子就是 JIS X 0208，TextDecoder 认得 */
const extended = require('./jisx0213.json');
const jisx0208 = new TextDecoder('euc-jp');
function character(plane, row, cell) {
  const added = extended[`${plane}-${row}-${cell}`] || [...(extended[`${plane}-${row}`] || '')][cell - 1]?.trim();
  if (added || plane !== 1) return added || '';
  const known = jisx0208.decode(Uint8Array.of(0xa0 + row, 0xa0 + cell));
  return [...known].length === 1 && known !== '\ufffd' ? known : '';
}
/* 还原出来不是汉字的（ℵ、Ⅰ、‼，还有作品里真写着的《》｜［］＃）先挪到私用区，拆完注音和注记再挪回来：
   《》＃ 不会被当成记号，后面的《注音》也认得它——青空文庫的转换器把外字一律当汉字，ℵ《アレフ》的注音属于 ℵ */
const hold = text => text.replace(/[^\p{Script=Han}\u{20000}-\u{10ffff}]/gu, char => String.fromCodePoint(0xf0000 + char.codePointAt(0)));
const release = text => text.replace(/[\u{f0000}-\u{10ffff}]/gu, char => String.fromCodePoint(char.codePointAt(0) - 0xf0000));

/* 外字注记：查不到是哪个字的写成〓，读者看得出这里缺一个字 */
function gaiji(line) {
  /* くの字点：／＼ と ／″＼ 是两行高的踊り字，横排写成 〳〵 〴〵 */
  return line.replace(/／″＼/g, '〴〵').replace(/／＼/g, '〳〵').replace(/※［＃([^］]*)］/g, (_, inside) => {
    const code = /U\+([0-9A-Fa-f]{4,6})/.exec(inside);
    if (code) return hold(String.fromCodePoint(parseInt(code[1], 16)));
    const place = /(?<!\d)([12])-(\d{1,2})-(\d{1,2})(?!\d)/.exec(inside);
    return place && hold(character(...place.slice(1).map(Number))) || '〓';
  });
}

function rubyLine(line) {
  /* 没配上注音的｜在算位置之前就去掉，后面的注音才不会错位 */
  const plain = part => release(part.replace(/｜/g, ''));
  let text = '';
  const spans = [];
  let length = 0;
  let cursor = 0;
  for (const match of line.matchAll(RUBY)) {
    const before = plain(line.slice(cursor, match.index));
    text += before;
    length += [...before].length;
    const base = release(match[1] ?? match[3]);
    const reading = plain(match[2] ?? match[4]);
    const inline = base + '（' + reading + '）';
    const end = length + [...base].length;
    const through = length + [...inline].length;
    spans.push([length, end, reading, through]);
    text += inline;
    length = through;
    cursor = match.index + match[0].length;
  }
  text += plain(line.slice(cursor));
  return { text, spans };
}

function parse(raw, fallbackTitle = '') {
  const lines = String(raw || '').replace(/\r\n?/g, '\n').replace(/^﻿/, '').split('\n');
  /* 头：第一条横线之前是题名、作者；两条横线之间是记号说明 */
  let start = 0;
  const first = lines.findIndex((line, index) => index < 40 && RULE.test(line.trim()));
  const meta = (first >= 0 ? lines.slice(0, first) : []).map(line => release(gaiji(line).replace(NOTE, '')).trim()).filter(Boolean);
  if (first >= 0) {
    const second = lines.findIndex((line, index) => index > first && index < first + 80 && RULE.test(line.trim()));
    start = (second >= 0 ? second : first) + 1;
  }
  /* 尾：底本起全是书志 */
  let end = lines.length;
  for (let index = lines.length - 1; index >= start; index--) {
    if (/^底本[：:]/.test(lines[index].trim())) { end = index; break; }
  }
  const title = meta[0] || fallbackTitle;
  const people = meta.slice(1).filter(line => !/訳$|翻訳|校訂|編$/.test(line));
  const author = people[people.length - 1] || '';

  const chapters = [];
  let current = { title: '', paragraphs: [], ruby: [] };
  let part = '';
  const push = () => {
    if (current.paragraphs.length) chapters.push(current);
  };
  for (let raw of lines.slice(start, end)) {
    raw = gaiji(raw);
    const heading = /［＃「([^］]+)」は(?:大|中)見出し］/.exec(raw) || /［＃(?:大|中)見出し］(.+?)［＃(?:大|中)見出し終わり］/.exec(raw);
    const line = raw.replace(NOTE, '').replace(/[ \t]+$/, '').trim();
    /* 这几种写法不分章，但是到这里前一部已经完了（『遠野物語』） */
    if (/(?:同行|窓|ここから)大見出し］/.test(raw)) part = '';
    if (!line) continue;
    if (heading) {
      push();
      const name = rubyLine(line).text.replace(/（[^）]*）/g, '');
      /* 大見出し 是部名，底下的 中見出し 才是章：『こころ』的「上　先生と私」下面是 一、二、三……，每部都从 一 数起，章名前带上部名。
         有的书把书名也写成大見出し，那个不带 */
      if (heading[0].includes('大見出し')) part = name === title ? '' : name;
      const inside = part && part !== name;
      current = { title: inside ? part + '　' + name : name, paragraphs: [], ruby: [] };
      continue;
    }
    const { text, spans } = rubyLine(line);
    current.paragraphs.push(text);
    current.ruby.push(spans);
  }
  push();
  if (!chapters.length) chapters.push({ title, paragraphs: [], ruby: [] });
  for (const chapter of chapters) if (!chapter.title) chapter.title = title;
  return { title, author, chapters };
}

module.exports = { detect, parse };
