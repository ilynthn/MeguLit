// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架的搜索规则（唯一归属）：书名、作者、别名、各版本书名里，每个词都出现才算命中；全角半角、大小写不分。
   书架（novel-page.js）和统一库（游戏库管理视图里的书）都用这一份，不各写一遍。 */
export const normalizeSearch = value => String(value ?? '').normalize('NFKC').toLowerCase();

export function searchTerms(query) {
  return normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
}

/* 数字简称也可以写作日文、英文或中文，原搜索词仍然参与匹配 */
export function zeroTitleForms(value) {
  const prefix = normalizeSearch(value).trim().match(/^([a-z]{2,})[\s:._-]*0$/)?.[1];
  if (!prefix) return [];
  return ['ゼロ', 'Zero', '零', '从零', '從零'].map(word => prefix[0].toUpperCase() + prefix.slice(1) + ':' + word);
}

export function matchesBookSearch(book, terms) {
  if (!terms.length) return true;
  const titles = [book.title, ...(book.aliases || []), ...(book.editions || []).map(edition => edition.title)];
  const text = normalizeSearch([...titles, book.author].join(' '));
  const fold = value => normalizeSearch(value).replace(/[\s:._-]+/g, '');
  return terms.every(term => text.includes(term) || zeroTitleForms(term).some(form => titles.some(title => fold(title).includes(fold(form)))));
}
