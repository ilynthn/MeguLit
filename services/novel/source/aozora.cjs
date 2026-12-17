// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// 青空文庫「公開中 作家別作品一覧」拡充版。只使用明确标为著作権なし的原站文本。
const zip = require('../../../core/zip-extract.cjs');
const config = { id: 'aozora', name: '青空文庫', kind: 'novel', ttl: 86400000, encoding: 'base64',
  url: 'https://www.aozora.gr.jp/index_pages/list_person_all_extended_utf8.zip' };

function fields(line) {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(m => m[1]?.replace(/""/g, '"') ?? m[2]);
}
async function parse(raw) {
  const bytes = Buffer.from(raw, 'base64');
  const entries = await zip.entries(bytes, { maxEntries: 4, maxIndex: 4096 });
  const csv = entries.find(item => item.name === 'list_person_all_extended_utf8.csv');
  if (!csv) throw Error('NOVEL_PARSE_FAILED');
  const [first, ...rows] = (await zip.readMember(bytes, csv, 32 * 1024 ** 2)).toString('utf8').trim().split(/\r?\n/);
  const header = fields(first);
  const columns = ['作品ID', '作品名', '副題', '作品著作権フラグ', '図書カードURL', '姓', '名', '役割フラグ', 'テキストファイルURL', 'テキストファイル符号化方式']
    .map(name => header.indexOf(name));
  if (columns.includes(-1)) throw Error('NOVEL_PARSE_FAILED');
  // 表记（新字新仮名 / 旧字旧仮名）可缺；同名的几份靠它在按语言下载里分开
  const orthography = header.indexOf('文字遣い種別');
  const books = new Map();
  for (const line of rows) {
    const data = fields(line);
    if (data.length !== header.length) continue;
    const [id, title, subtitle, rights, url, last, first, role, file, encoding] = columns.map(i => data[i]);
    if (!/^\d{1,8}$/.test(id) || !title || rights !== 'なし' || role !== '著者' || encoding !== 'ShiftJIS') continue;
    const card = /^https:\/\/www\.aozora\.gr\.jp\/cards\/(\d+)\/card(\d+)\.html$/.exec(url);
    const text = /^https:\/\/www\.aozora\.gr\.jp\/cards\/(\d+)\/files\/(\d+)[a-z0-9_]*\.zip$/.exec(file);
    if (!card || !text || card[1] !== text[1] || Number(card[2]) !== Number(id) || Number(text[2]) !== Number(id)) continue;
    books.set(id, { id, title, author: last + first, url, file, detail: subtitle, format: 'txt', task: { kind: 'aozora', id },
      ...(orthography >= 0 && data[orthography] ? { orthography: data[orthography] } : {}) });
  }
  return [...books.values()];
}
async function decode(raw) {
  const bytes = Buffer.from(raw, 'base64');
  const entries = await zip.entries(bytes, { maxEntries: 128, maxIndex: 65536 });
  const files = entries.filter(entry => /\.txt$/i.test(entry.name));
  if (files.length !== 1) throw Error('NOVEL_PARSE_FAILED');
  const text = await zip.readMember(bytes, files[0], 12 * 1024 ** 2);
  return new TextDecoder('shift_jis').decode(text);
}
module.exports = { config, parse, decode, fields };
