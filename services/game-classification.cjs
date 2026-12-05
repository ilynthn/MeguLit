// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 游戏的类型和题材：把 VNDB 给一部作品打的标签（上千种，多数是「男主角」「ADV」这类说明）归到一张不长的表里。
   每一项写明它对应哪些 VNDB 标签 id；和书架共有的项，中、英、日显示名直接取 services/novel/classification.cjs 那张表。
   一部作品有没有某一项，看对应标签里评分最高的那个（VNDB 的评分 0–3，是投票人觉得这个标签有多贴切）。
   VNDB 标为剧透的投票和成人类标签默认不算，设置里打开以后才算。 */
const novel = require('./novel/classification.cjs');

const shared = (table, key, tags) => ({ zh: table[key].zh, en: table[key].en, ja: table[key].ja, tags });
const own = (zh, en, ja, tags) => ({ zh, en, ja, tags });
const G = novel.GENRES;
const T = novel.THEMES;

const GENRES = {
  romance: shared(G, 'romance', [96]),
  comedy: shared(G, 'comedy', [104, 142, 151]),
  drama: shared(G, 'drama', [147, 168, 453]),
  mystery: shared(G, 'mystery', [19, 153, 323]),
  thriller: own('惊悚', 'Thriller', 'サスペンス', [789, 324]),
  horror: shared(G, 'horror', [7, 3520, 3324, 3280]),
  scifi: shared(G, 'scifi', [105, 106]),
  fantasy: shared(G, 'fantasy', [2, 994, 1765]),
  sliceOfLife: shared(G, 'sliceOfLife', [454, 455]),
  action: shared(G, 'action', [12, 31]),
  nakige: own('催泪', 'Nakige', '泣きゲー', [596]),
  utsuge: own('致郁', 'Utsuge', '鬱ゲー', [693]),
  denpa: own('电波', 'Denpa', '電波', [960]),
  otome: own('乙女', 'Otome', '乙女ゲーム', [542]),
  nukige: own('拔作', 'Nukige', '抜きゲー', [214]),
  rpg: own('RPG', 'RPG', 'RPG', [35, 339]),
  simulation: own('模拟', 'Simulation', 'シミュレーション', [34, 40, 3985]),
  strategy: own('策略', 'Strategy', 'ストラテジー', [33, 41]),
  puzzle: own('解谜', 'Puzzle', 'パズル', [864])
};
const THEMES = {
  school: shared(T, 'school', [47, 48, 49, 685]),
  magic: shared(T, 'magic', [4, 80]),
  superpowers: own('超能力', 'Superpowers', '異能', [6]),
  timeTravel: shared(T, 'timeTravel', [249, 349]),
  crime: shared(T, 'crime', [322, 216]),
  courtroom: own('法庭', 'Courtroom', '法廷', [539]),
  war: shared(T, 'war', [456, 46]),
  politics: shared(T, 'politics', [302]),
  philosophy: shared(T, 'philosophy', [1154]),
  family: shared(T, 'family', [215, 3894]),
  revenge: shared(T, 'revenge', [444]),
  survival: shared(T, 'survival', [3721]),
  deathGame: own('死亡游戏', 'Death game', 'デスゲーム', [3342]),
  vampire: shared(T, 'vampire', [5]),
  youkai: shared(T, 'youkai', [353, 344]),
  mythology: shared(T, 'mythology', [1011, 58, 898, 1014, 57, 1012]),
  isekai: shared(T, 'isekai', [2180]),
  reincarnation: shared(T, 'reincarnation', [432]),
  space: shared(T, 'space', [53, 103]),
  dystopia: shared(T, 'dystopia', [772, 68]),
  cyberpunk: shared(T, 'cyberpunk', [682]),
  robots: own('机器人', 'Robots', 'ロボット', [2103, 126]),
  mecha: shared(G, 'mecha', [377, 14]),
  sports: shared(G, 'sports', [199, 1215]),
  music: shared(G, 'music', [368]),
  idol: shared(T, 'idol', [2470, 189]),
  countryside: own('乡间', 'Countryside', '田舎', [1320, 550]),
  island: own('海岛', 'Island', '島', [424]),
  yuri: shared(T, 'yuri', [97, 1986]),
  boysLove: shared(T, 'boysLove', [98, 2002])
};
/* VNDB 的时长五档，和它网站上的写法一致。 */
const LENGTHS = {
  1: { zh: '很短（2 小时内）', en: 'Very short (under 2 h)', ja: 'とても短い（2時間未満）' },
  2: { zh: '短（2–10 小时）', en: 'Short (2–10 h)', ja: '短い（2〜10時間）' },
  3: { zh: '中（10–30 小时）', en: 'Medium (10–30 h)', ja: '普通（10〜30時間）' },
  4: { zh: '长（30–50 小时）', en: 'Long (30–50 h)', ja: '長い（30〜50時間）' },
  5: { zh: '很长（50 小时以上）', en: 'Very long (over 50 h)', ja: 'とても長い（50時間以上）' }
};
const display = table => Object.fromEntries(Object.entries(table).map(([key, { zh, en, ja }]) => [key, { zh, en, ja }]));
const labels = { genres: display(GENRES), themes: display(THEMES), length: LENGTHS };

/* 评分到这个数才算这部作品有这一项：VNDB 的 2 是「明显有」，1 是「沾一点」，取中间偏上。 */
const APPLIES = 1.6;
const index = table => new Map(Object.entries(table).flatMap(([key, item]) => item.tags.map(id => [id, key])));
const groups = [['genres', index(GENRES)], ['themes', index(THEMES)]];

/* tags: [{id:数字, rating, spoiler:0|1|2, adult:布尔}]（services/game-metadata.cjs 存下来的样子）
   -> {genres:[键], themes:[键]}，按贴切程度从高到低，同分按表里的顺序。 */
function classify(tags, { adult = false, spoilers = false } = {}) {
  const usable = (tags || []).filter(tag => tag.rating >= APPLIES && (adult || !tag.adult) && (spoilers || !tag.spoiler));
  return Object.fromEntries(groups.map(([name, byTag]) => {
    const best = new Map();
    for (const tag of usable) {
      const key = byTag.get(tag.id);
      if (key && !(best.get(key) >= tag.rating)) best.set(key, tag.rating);
    }
    const order = [...new Set(byTag.values())];
    return [name, [...best.keys()].sort((a, b) => best.get(b) - best.get(a) || order.indexOf(a) - order.indexOf(b))];
  }));
}

/* VNDB 的时长：有玩家报的平均分钟数就按它分档，没有就用条目上填的那一档。 */
function lengthBucket(length, minutes) {
  const hours = Number(minutes) / 60;
  if (hours > 0) return hours < 2 ? 1 : hours < 10 ? 2 : hours < 30 ? 3 : hours < 50 ? 4 : 5;
  return Number.isInteger(length) && length >= 1 && length <= 5 ? length : 0;
}

module.exports = { GENRES, THEMES, LENGTHS, labels, classify, lengthBucket };
