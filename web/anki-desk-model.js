// SPDX-License-Identifier: GPL-3.0-or-later
/* 背词页的数据：Anki 的牌组分成哪几行，勾了哪些。只算，不画（画在 anki-decks.js）。
   勾选存的是牌组名；「X::」是 X 自己那一层的卡，不含下面的牌组（Anki 的牌组名不会以 :: 结尾，services/anki-mix.cjs 也这样认）。 */
const KINDS = ['game', 'manga', 'novel', 'video', 'news', 'other'];
export const own = path => path + '::';
export const isOwn = pick => pick.endsWith('::');
const below = (path, top) => path.startsWith(top + '::');

export function deckTree(names) {
  const roots = [], byPath = new Map();
  for (const full of names || []) {
    let parent = null, path = '';
    for (const name of String(full).split('::')) {
      path = parent ? path + '::' + name : name;
      let node = byPath.get(path);
      if (!node) { node = { name, path, parent, children: [] }; byPath.set(path, node); (parent ? parent.children : roots).push(node); }
      parent = node;
    }
  }
  return { roots, byPath };
}

/* status：anki_status 的结果；places：anki_works 的结果（哪副是哪部作品）；last：上次直接开始的那副 */
export function deskOf({ decks = [], counts, mining = '', defaultDeck = '', languages = {} }, places = {}, last = '') {
  const known = !!counts, of = path => counts?.[path] || {};
  const sum = (due, fresh) => ({ due, new: fresh, left: due + fresh });
  const numbers = path => { const { due = 0, new: fresh = 0 } = of(path); return sum(due, fresh); };
  const bare = path => known && !of(path).total && !numbers(path).left;
  const empty = decks.every(bare), listed = decks.filter(path => !(decks.length > 1 && path === 'Default' && bare(path)) && !places[path]?.hidden);
  const { roots, byPath } = deckTree(listed);
  const mine = [...new Set([mining, ...Object.keys(languages)])].filter(path => byPath.has(path) && !places[path]);
  const ours = path => places[path] || mine.some(top => path === top || below(path, top));
  /* 自己那一层的卡：getDeckStats 的 total 不含下面的牌组，due 和 new 含 */
  const alone = path => {
    const children = decks.filter(one => below(one, path) && !one.slice(path.length + 2).includes('::')).map(numbers), all = numbers(path);
    return { total: of(path).total || 0, ...sum(Math.max(0, all.due - children.reduce((n, c) => n + c.due, 0)), Math.max(0, all.new - children.reduce((n, c) => n + c.new, 0))) };
  };
  const byLeft = (a, b) => !a.left - !b.left || b.due - a.due || b.new - a.new;
  const rows = [], deckItem = node => ({ pick: node.path, type: 'deck', title: node.name, language: languages[node.path] || '', ...numbers(node.path), children: node.children.filter(child => !ours(child.path)).map(deckItem) });
  const theirs = roots.filter(node => !ours(node.path)).map(deckItem).sort(byLeft);
  if (theirs.length) rows.push({ id: 'decks', items: theirs, ...sum(theirs.reduce((n, d) => n + d.due, 0), theirs.reduce((n, d) => n + d.new, 0)) });
  const tongues = [...new Set(mine.map(path => languages[path] || 'ja'))];
  for (const language of tongues) for (const kind of KINDS) for (const path of listed.filter(one => places[one]?.language === language && places[one].kind === kind && !places[one].title)) {
    const works = listed.filter(one => below(one, path) && places[one]?.title && !bare(one)).map(one => ({ pick: one, type: 'work', title: places[one].title, work: places[one].work, language, ...numbers(one) })).sort(byLeft);
    const rest = alone(path);
    if (bare(path) && !works.length) continue;
    if (works.length && rest.total) works.push({ pick: own(path), type: 'rest', title: '', language, ...rest });
    rows.push({ id: path, kind, language, pick: path, items: works, ...numbers(path) });
  }
  const loose = mine.map(path => ({ pick: own(path), type: 'rest', title: '', language: languages[path] || 'ja', ...alone(path) })).filter(item => item.total);
  const untidy = loose.length > 0 || rows.some(row => ['game', 'manga', 'novel', 'video'].includes(row.kind) && of(row.id).total);
  if (loose.length) rows.push({ id: 'loose', items: loose, ...sum(loose.reduce((n, d) => n + d.due, 0), loose.reduce((n, d) => n + d.new, 0)) });
  /* 什么都没勾时背哪副：上次那副，没有就是 MeguLit 制卡用的，再没有就是待复习最多的 */
  const left = path => numbers(path).left, any = !known || listed.some(left);
  const most = roots.reduce((top, node) => numbers(node.path).due > (top ? numbers(top.path).due : 0) ? node : top, null);
  const first = [last, mine.find(left), most?.path, listed.find(left), defaultDeck, listed[0]].find(path => listed.includes(path) && (!known || !any || left(path))) || '';
  return { known, empty, any, rows, first, listed, tongues, untidy, numbers, holds: path => !known || of(path).total > 0, label: path => places[path] || null };
}

const itemsIn = item => item.children?.length ? [item, ...item.children.flatMap(itemsIn)] : [item];
export const everyItem = desk => desk.rows.flatMap(row => row.items.flatMap(itemsIn));
/* 一项勾没勾：自己在，或者上面的整副在 */
export const isPicked = (picks, pick) => picks.has(pick) || [...picks].some(one => !isOwn(one) && (isOwn(pick) && pick === own(one) || below(pick, one)));
export const rowState = (picks, row) => {
  const on = row.pick && picks.has(row.pick) ? row.items.length : row.items.filter(item => isPicked(picks, item.pick)).length;
  const part = row.items.some(item => [...picks].some(one => below(one, item.pick)));
  return row.pick && picks.has(row.pick) || row.items.length && on === row.items.length ? 'all' : on || part ? 'some' : '';
};
const clear = (picks, pick) => { for (const one of [...picks]) if (one === pick || !isOwn(pick) && below(one, pick)) picks.delete(one); };
/* 勾上或取消一项。整副勾着时取消其中一项：换成其余的各自勾着 */
export function toggle(desk, picks, pick) {
  const next = new Set(picks);
  if (!isPicked(next, pick)) { clear(next, pick); next.add(pick); return next; }
  if (next.has(pick)) { next.delete(pick); return next; }
  const top = [...next].find(one => !isOwn(one) && below(pick, one)), { byPath } = deckTree(desk.listed), row = desk.rows.find(one => one.pick === top);
  next.delete(top);
  const open = path => {
    const children = row && path === top ? row.items.map(item => item.pick) : [...byPath.get(path)?.children.map(node => node.path) || [], ...desk.holds(path) ? [own(path)] : []];
    for (const child of children) if (child === pick) continue; else if (!isOwn(child) && below(pick, child)) open(child); else next.add(child);
  };
  open(top);
  return next;
}
export function toggleRow(picks, row) {
  const next = new Set(picks), full = rowState(picks, row) === 'all';
  if (row.pick) clear(next, row.pick);
  for (const item of row.items) clear(next, item.pick);
  if (!full) for (const pick of row.pick ? [row.pick] : row.items.map(item => item.pick)) next.add(pick);
  return next;
}

/* 每天新词跟着今天的复习量走。今天的复习量按至少 40 算，刚开始时才有词可背 */
export const PACES = [['none', 0], ['review', 4], ['even', 3], ['more', 2]];
/* 几份选项一起改成总数 n。总数看最大的那份：它改成 n，比它小的只在超过 n 时才压下来，各自的差别留着 */
export const spread = (before, n) => { const top = Math.max(...before); return before.map(one => one === top ? n : Math.min(one, n)); };
export const paceNumber = (ratio, today) => ratio ? Math.round(Math.max(today, 40) / ratio) : 0;
