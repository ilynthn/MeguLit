// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架上哪些书叠成一摞（一张卡）：书架页面（novel-page.js）和作品库（library-manage.js）共用这一份，免得两边各算一遍、算得不一样。
   来源两个：服务按卷册认出来的（novel_shelf 的 collections，自动的），和用户在书架上拖出来的分组（megulit-novel-shelf-layout，手动的）。
   规则（原样搬自 novel-page.js 的 shelfEntries）：手动分组优先；拆出来单放的书（standalone）和已经在手动分组里的书不再进自动分组；
   followsSeries 的手动分组会带上同名自动分组后来新出的卷；一本书只进一摞；不到两本的不成摞。 */

export const SHELF_LAYOUT_KEY = 'megulit-novel-shelf-layout';

export function parseShelfLayout(text) {
  try {
    const saved = JSON.parse(text || '{}');
    return {
      order: new Map(Object.entries(saved.order || {}).filter(([, ids]) => Array.isArray(ids))),
      standalone: new Set(Array.isArray(saved.standalone) ? saved.standalone : []),
      collections: Array.isArray(saved.collections) ? saved.collections.filter(group =>
        group && typeof group.id === 'string' && typeof group.title === 'string' && Array.isArray(group.books)) : []
    };
  } catch {
    return { order: new Map(), collections: [], standalone: new Set() };
  }
}

export function readShelfLayout() {
  try { return parseShelfLayout(localStorage.getItem(SHELF_LAYOUT_KEY)); } catch { return parseShelfLayout(''); }
}

/* shelf：novel_shelf 的结果（books、collections）；layout：parseShelfLayout 的结果。返回 [{ ...分组, books: [书 id] }]，书 id 是书架的 id（不带前缀） */
export function bookStacks(shelf, layout) {
  const list = shelf?.books || [];
  const data = new Map(list.map(book => [book.id, book]));
  const editionIds = new Map(list.flatMap(book => (book.editions || []).map(edition => [edition.id, book.id])));
  const resolve = id => data.has(id) ? id : editionIds.get(id);
  const standalone = new Set([...layout.standalone].map(resolve));
  const assigned = new Set();
  const stacks = [];
  const savedGroups = new Map(layout.collections.map(group => [group.id, group]));
  const automatic = new Map((shelf?.collections || []).map(group => [group.id, group]));
  const manualMembers = new Set(layout.collections.flatMap(group => group.books.map(resolve)).filter(Boolean));
  const eligibleAutomatic = id => !standalone.has(id) && !manualMembers.has(id);
  const groups = [...savedGroups.values(), ...(shelf?.collections || []).filter(group => !savedGroups.has(group.id))];
  for (const group of groups) {
    const saved = savedGroups.has(group.id);
    const books = group.books.map(resolve).filter(id => saved || eligibleAutomatic(id));
    if (group.followsSeries) {
      books.push(...(automatic.get(group.id)?.books || []).map(resolve).filter(eligibleAutomatic));
    }
    const available = [...new Set(books)].filter(id => data.has(id) && !assigned.has(id));
    if (available.length < 2) continue;
    stacks.push({ ...group, books: available });
    available.forEach(id => assigned.add(id));
  }
  return stacks;
}
