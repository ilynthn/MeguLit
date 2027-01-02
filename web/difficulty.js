// SPDX-License-Identifier: GPL-3.0-or-later
/* 学习难度在界面上只有两处：详情页的一格数字、按难度筛选。库的卡片、首页、榜单、推荐、列表行都不放（2027-01-02 店主）。分数来自 Jiten（services/work-difficulty.cjs），0–5。
   Jiten 上大半视觉小说都在 2 分多，直接取整几乎全是「普通」，所以按全部视觉小说的名次分成六档（2026-11-02 店主定的名字）。 */

/* jiten.moe 全部视觉小说（2765 部，2026-11-02）的分数，每 5% 一格 */
const PCT = [0, 1.35, 1.54, 1.69, 1.78, 1.84, 1.91, 1.97, 2.02, 2.08, 2.15, 2.22, 2.31, 2.39, 2.48, 2.58, 2.72, 2.85, 3.04, 3.26, 4.98];
/* 六档的分界：最容易的 15%、15–40、40–65、65–85、85–95、最难的 5% */
const CUTS = [15, 40, 65, 85, 95];
const WORDS = {
  zh: { title: '学习难度', names: ['入门友好', '轻松', '适中', '有点难', '很难', '硬核'], source: score => `Jiten 评分 ${score} / 5` },
  en: { title: 'Learning difficulty', names: ['Beginner-friendly', 'Easy read', 'Moderate', 'A bit tough', 'Tough', 'Hardcore'], source: score => `Jiten score ${score} / 5` },
  ja: { title: '学習難易度', names: ['初心者向け', '読みやすい', 'ふつう', 'やや難しい', '難しい', '超上級'], source: score => `Jiten 評価 ${score} / 5` }
};
export const difficultyWords = locale => WORDS[locale] || WORDS.zh;
export const BANDS = ['0', '1', '2', '3', '4', '5'];

export function percentile(score) {
  for (let i = 1; i < PCT.length; i++) if (score <= PCT[i]) return Math.round((i - 1 + Math.max(0, score - PCT[i - 1]) / (PCT[i] - PCT[i - 1])) * 5);
  return 100;
}
export const bandOf = score => String(CUTS.filter(cut => percentile(score) >= cut).length);

/* 库里每个条目的分数，键是 game:… / book:… */
let scores = {};
export const setDifficulties = items => { scores = items || {}; };
export const knownDifficulties = () => scores;
/* 一张卡有几个版本时，哪个版本查到了就用哪个 */
export function difficultyBand(item) {
  const keys = item.isBook ? [item.id, ...(item.editions || []).map(one => 'book:' + one.id)] : ['game:' + item.id, ...(item.versions || []).map(one => 'game:' + one.id)];
  const key = keys.find(one => Object.hasOwn(scores, one));
  return key ? bandOf(scores[key]) : '';
}

/* 详情页：游戏、小说、漫画在数字那一列（dl）里多一格，影视没有那一列，接在「共几集」后面。查不到就什么都不加。
   点它打开 Jiten 上这部作品的页面 */
export async function mountDifficulty(place, { api, item, locale, isCurrent = () => true }) {
  if (!place || !api) return;
  const found = await api('work_difficulty', { item }).catch(() => null);
  if (!Number.isFinite(found?.score) || !isCurrent()) return;
  const words = difficultyWords(locale), list = place.tagName === 'DL', make = tag => document.createElement(tag), cell = make(list ? 'div' : 'span'), link = make('button');
  cell.dataset.difficulty = bandOf(found.score);
  link.type = 'button';
  link.className = 'dh-stat-link';
  link.textContent = words.names[cell.dataset.difficulty];
  link.title = words.source(found.score.toFixed(1));
  link.addEventListener('click', () => void api('open_source', { url: found.url }).catch(() => {}));
  if (list) {
    const term = make('dt'), value = make('dd');
    term.textContent = words.title;
    value.append(link);
    cell.append(term, value);
  } else { cell.className = 'dh-difficulty'; cell.append(words.title, link); }
  place.querySelector('[data-difficulty]')?.remove();
  place.append(cell);
}
