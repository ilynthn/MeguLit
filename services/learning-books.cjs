// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const bookIdOf = alias => `CASE WHEN json_valid(${alias}original) THEN json_extract(${alias}original,'$.bookId') END`;
const bookTitleOf = alias => `CASE WHEN json_valid(${alias}original) THEN json_extract(${alias}original,'$.bookTitle') END`;

function source(db, id) {
  if (typeof id !== 'string' || !id) return {};
  /* 看视频时存的词和句子：和小说一样按作品记出处（services/video/store.cjs 的编号） */
  if (/^video-[a-f0-9]{16}$/.test(id)) { const video = require('./video/store.cjs'); return video.exists(db, id) ? { bookId: id, bookTitle: video.row(db, id).title } : {}; }
  const book = db.prepare("SELECT id,title,languages,status FROM novels WHERE id=?").get(id);
  return book ? { bookId: book.id, bookTitle: book.title } : {};
}

/* 做卡时的出处，决定进哪个卡组（core/anki-deck.cjs）：小说还是漫画照书架的分类 */
function cardSource(db, root, id) {
  const book = typeof id === 'string' && id && db.prepare('SELECT * FROM novels WHERE id=?').get(id);
  if (!book) return null;
  const { kind } = require('./novel/classification.cjs').forBooks(db, root, [book]).get(book.id);
  /* the volumes of a series are one work: a deck for the series, not one for each volume */
  const { volume, name, key } = require('./novel/editions.cjs').label(book.title);
  return { kind: kind === 'comic' ? 'manga' : 'novel', ...(volume != null && key ? { workId: 'series:' + key, title: name } : { workId: book.id, title: book.title }) };
}

const japaneseBooks = `(lower(replace(COALESCE(n.languages,''),'_','-')) IN ('ja','jpn','japanese','日本語','日文','日语','日語')
  OR lower(replace(n.languages,'_','-')) GLOB 'ja-*' OR lower(replace(n.languages,'_','-')) GLOB 'jpn-*'
  OR ((s.format='pdf' OR trim(COALESCE(n.languages,''))='') AND (s.bilingual=1 OR d.text GLOB '*[ぁ-ゖァ-ヺ]*')))`;
const passages = `SELECT -d.id id,s.novel_id book_id,s.title,d.text,d.translation,d.read_at
  FROM novel_reading_dialogue d JOIN novel_reading_sessions s ON s.id=d.session_id
  LEFT JOIN novels n ON n.id=s.novel_id WHERE ${japaneseBooks}`;

module.exports = { source, cardSource, passages, bookIdOf, bookTitleOf };
