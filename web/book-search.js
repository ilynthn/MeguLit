// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架的搜索规则（唯一归属）：书名、作者、别名、各版本书名里，每个词都出现才算命中；全角半角、大小写不分。
   书架（novel-page.js）和统一库（游戏库管理视图里的书）都用这一份，不各写一遍。 */
export const normalizeSearch = value => String(value ?? '').normalize('NFKC').toLowerCase();

export function searchTerms(query) {
  return normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
}

export function matchesBookSearch(book, terms) {
  if (!terms.length) return true;
  const text = normalizeSearch([book.title, book.author, ...(book.aliases || []), ...(book.editions || []).map(edition => edition.title)].join(' '));
  return terms.every(term => text.includes(term));
}
