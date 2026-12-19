// SPDX-License-Identifier: GPL-3.0-or-later
/* 在线搜索结果的先后只在这里定（12-19 店主：综合匹配度、热度、人气，冷门作品不能只凭字面匹配排到最前）。
   游戏的作品块（remote-aggregate.js）、小说与漫画的作品组（novel-search.js）和服务端每个书源截断前的排序
   （services/novel/search-all.cjs）都调用 compareResults，不各写一份。

   A result is { match, votes, points, sources, pin, order }:
   - match: how its best name meets the search words. 'exact' (the same name), 'prefix', 'partial' (inside a name) or 'loose'
     (an alias, a reading, a fuzzy spelling). Only an exact name goes ahead of everything else.
   - votes: how many people rated it on VNDB or Bangumi (人气). points: 小説家になろう's total points, the same idea there.
   - sources: how many download sites or book sources carry it (热度).
   - pin: shown first whatever the rest says (a book already on the shelf). order: first seen, so a list that fills in does
     not shuffle what is already drawn when nothing else tells two results apart. */

const MATCH = { exact: 1, prefix: .7, partial: .5, loose: .25 };
/* about where a work counts as well known: 3000 VNDB or Bangumi ratings, 200 000 なろう points, eight download sites */
const VOTES = 3000, POINTS = 200000, SOURCES = 8;
const scale = (n, top) => Math.min(1, Math.log1p(Math.max(0, Number(n) || 0)) / Math.log1p(top));

export const popularity = ({ votes, points } = {}) => Math.max(scale(votes, VOTES), scale(points, POINTS));
export const heat = sources => scale(Math.max(0, (Number(sources) || 1) - 1), SOURCES - 1);
/* the words weigh less than how many people know the work: a famous work that holds the words beats an unknown one that
   starts with them */
export const score = result => .35 * (MATCH[result.match] ?? MATCH.loose) + .45 * popularity(result) + .2 * heat(result.sources);

export function compareResults(a, b) {
  return (Number(!!b.pin) - Number(!!a.pin))
    || (Number(b.match === 'exact') - Number(a.match === 'exact'))
    || (score(b) - score(a))
    || ((a.order ?? 0) - (b.order ?? 0));
}

/* how the words meet a list of names, both already folded the same way by the caller */
export function matchOf(names, words) {
  if (!words) return 'partial';
  let best = 'loose';
  for (const name of names) {
    if (!name) continue;
    if (name === words) return 'exact';
    if (name.startsWith(words)) best = 'prefix';
    else if (best === 'loose' && name.includes(words)) best = 'partial';
  }
  return best;
}

/* the best match of several results that are one work */
export const bestMatch = matches => Object.keys(MATCH).find(level => matches.includes(level)) || 'loose';
