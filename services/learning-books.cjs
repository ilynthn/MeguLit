// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const bookIdOf = alias => `CASE WHEN json_valid(${alias}original) THEN json_extract(${alias}original,'$.bookId') END`;
const bookTitleOf = alias => `CASE WHEN json_valid(${alias}original) THEN json_extract(${alias}original,'$.bookTitle') END`;

function source(db, id) {
  if (typeof id !== 'string' || !id) return {};
  const book = db.prepare("SELECT id,title,languages,status FROM novels WHERE id=?").get(id);
  return book ? { bookId: book.id, bookTitle: book.title } : {};
}

const japaneseBooks = `(lower(replace(COALESCE(n.languages,''),'_','-')) IN ('ja','jpn','japanese','日本語','日文','日语','日語')
  OR lower(replace(n.languages,'_','-')) GLOB 'ja-*' OR lower(replace(n.languages,'_','-')) GLOB 'jpn-*'
  OR ((s.format='pdf' OR trim(COALESCE(n.languages,''))='') AND (s.bilingual=1 OR d.text GLOB '*[ぁ-ゖァ-ヺ]*')))`;
const passages = `SELECT -d.id id,s.novel_id book_id,s.title,d.text,d.translation,d.read_at
  FROM novel_reading_dialogue d JOIN novel_reading_sessions s ON s.id=d.session_id
  LEFT JOIN novels n ON n.id=s.novel_id WHERE ${japaneseBooks}`;

module.exports = { source, passages, bookIdOf, bookTitleOf };
