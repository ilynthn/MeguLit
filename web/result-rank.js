// SPDX-License-Identifier: GPL-3.0-or-later
/* 在线搜索结果的先后只在这里定（12-19 店主：综合匹配度、热度、人气，冷门作品不能只凭字面匹配排到最前，只有完全同名的可以优先）。
   游戏的作品块（remote-aggregate.js）、小说与漫画的作品组（novel-search.js）和服务端每个来源截断前的排序
   （services/novel/search-all.cjs）都调用这里，不各写一份。

   The method is Meilisearch's ranking rules (https://www.meilisearch.com/docs/learn/relevancy/ranking_rules, read 2026-12-19;
   only the documented algorithm is followed, no code is taken): no single score, but a bucket sort. The rules are applied one
   after another and a later rule only orders results the earlier ones left level. Our sequence, as the owner put it:
     exactness  a name that is exactly the search words (Meilisearch keeps it last; here it goes first, the one case the
                owner lets words alone win)
     typo       matched without a fuzzy spelling first (Fuse.js in title-aliases.cjs is the typo tolerance)
     words      more of the search words found
     proximity  the words found together, as one phrase
     attribute  found in the work's own name before an alias or another edition's name
     popularity custom rule, Meilisearch's popularity:desc: ratings on VNDB or Bangumi, or なろう points (人气)
     heat       custom rule: how many list entries or novel and comic sources carry it (热度)
     position   Meilisearch's wordPosition: the name starts with the words
   so two works that both hold the words are told apart by how well known they are, not by where the words sit.
   pin (a book already on the shelf) and order (first seen, so a filling list does not shuffle) bracket the rules. */

const POINTS_PER_VOTE = 60; /* なろう points next to ratings: about 200 000 points for a work as known as 3000 ratings */

/* the rule inputs of one name list against the words. names[0] is the work's own name; fold is the caller's folding
   (title-aliases.cjs key on the service, remote-aggregate.js fold on the page), applied to names and words alike;
   fuzzy says the match came only from a fuzzy spelling. */
export function features(names, query, fold, { fuzzy = false } = {}) {
  const words = String(query || '').normalize('NFKC').split(/\s+/).map(fold).filter(Boolean);
  const phrase = fold(query), keys = names.map(name => fold(name || ''));
  let best = null;
  keys.forEach((key, at) => {
    if (!key) return;
    const found = words.filter(word => key.includes(word)).length;
    const one = { exact: !!phrase && key === phrase, typo: fuzzy ? 1 : 0, words: found, proximity: !!phrase && key.includes(phrase),
      attribute: at === 0 ? 0 : 1, position: phrase && key.startsWith(phrase) ? 0 : 1 };
    if (!best || compareFeatures(one, best) < 0) best = one;
  });
  return best || { exact: false, typo: fuzzy ? 1 : 0, words: 0, proximity: false, attribute: 1, position: 1 };
}

function compareFeatures(a, b) {
  return (Number(b.exact) - Number(a.exact)) || (a.typo - b.typo) || (b.words - a.words)
    || (Number(b.proximity) - Number(a.proximity)) || (a.attribute - b.attribute);
}
/* the best rule inputs of several results that are one work */
export const bestFeatures = list => list.filter(Boolean).sort(compareFeatures)[0];

const popularity = r => Math.max(Number(r.votes) || 0, (Number(r.points) || 0) / POINTS_PER_VOTE);

/* r: { features, votes, points, sources, pin, order } */
export function compareResults(a, b) {
  const fa = a.features || {}, fb = b.features || {};
  return (Number(!!b.pin) - Number(!!a.pin))
    || compareFeatures({ typo: 0, words: 0, attribute: 1, ...fa }, { typo: 0, words: 0, attribute: 1, ...fb })
    || (popularity(b) - popularity(a))
    || ((Number(b.sources) || 0) - (Number(a.sources) || 0))
    || ((fa.position ?? 1) - (fb.position ?? 1))
    || ((a.order ?? 0) - (b.order ?? 0));
}
