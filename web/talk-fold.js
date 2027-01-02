// SPDX-License-Identifier: GPL-3.0-or-later
/* 一帖要不要先收着，只有这一处判断：交流的列表、帖子页、作品讨论区和社区「今日」的「大家在聊」都用它。
   折起来：标了剧透，或聊到的地方超过你读到的（同一种单位才比），自己的帖子不折。 */
import { fill, place } from './talk-words.js';

/* '' 不收，'spoiler' 标了剧透，'ahead' 聊到的地方比你读到的远 */
export function held(post, mine) {
  if (post.author?.mine) return '';
  const at = post.progress;
  if (at && mine) {
    if (mine.unit === 'done') return '';
    if (at.unit === 'done') return 'ahead';
    if (at.unit === mine.unit) return at.value > mine.value ? 'ahead' : '';
  }
  return post.spoiler ? 'spoiler' : '';
}
/* whole：这部作品选了「全部」。没读到的也列出来，作者明确标了剧透的还是收着 */
export const folded = (post, mine, whole = false) => { const why = held(post, mine); return !!why && !(whole && !post.spoiler); };
export function heldLine(post, mine, w) {
  const why = held(post, mine);
  if (why === 'ahead') return fill(w.foldMine, { at: place(post.progress, w), mine: place(mine, w) });
  return post.progress ? fill(w.fold, { at: place(post.progress, w) }) : w.foldSpoiler;
}
