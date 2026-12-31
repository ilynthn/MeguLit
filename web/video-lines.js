// SPDX-License-Identifier: GPL-3.0-or-later
/* 几条字幕轨对齐成「一句」。时间轴以主字幕为准：第二、第三行跟着它那一句一起出现、一起消失。
   一句译文横跨两句原文时两句都带着它；几句译文对一句原文时接在一起；对不上的就空着，绝不拿旁边那句来凑。
   主字幕那会儿没人说话、只有副字幕有字的（片名、画外的说明），按它自己的时间单独出现。 */
import { firstAfter, textAt } from './video-cues.js';

const HALF = 0.5, TOUCH = 0.2, TAIL = 0.4, COVER = 0.4;
/* 只有音符、破折号的（♪〜）不是一句话，不跟译文配对，那会儿的译文（歌词）单独出现 */
const spoken = cue => /[\p{L}\p{N}]/u.test(cue.text);
const length = cue => cue.end - cue.start, overlap = (one, other) => Math.min(one.end, other.end) - Math.max(one.start, other.start);

/* 返回 { of: 每句主字幕 → 对应的副字幕, alone: 没有主字幕时单独出现的 } */
export function pair(all, other) {
  const of = new Map(), alone = [], main = all.filter(spoken);
  let from = 0;
  const longest = main.reduce((most, cue) => Math.max(most, length(cue)), 0);
  for (const cue of other) {
    while (from < main.length && main[from].start < cue.start - longest) from++;
    let touched = false, found = false;
    for (let at = from; at < main.length && main[at].start < cue.end; at++) {
      const shared = overlap(main[at], cue);
      if (shared > TOUCH) touched = true;
      if (shared > 0 && shared >= HALF * Math.min(length(main[at]), length(cue))) { found = true; const list = of.get(main[at]); if (list) list.push(cue); else of.set(main[at], [cue]); }
    }
    if (!found && !touched) alone.push(cue);
  }
  /* 一长句原文里只有一小段对着这几句译文：是别处的话，不硬配 */
  for (const [cue, list] of of) if (list.reduce((sum, one) => sum + overlap(cue, one), 0) < COVER * length(cue)) of.delete(cue);
  return { of, alone };
}

/* 副字幕一句尽量排成一行：换行接起来；两个人的话（- 开头）照样分行 */
export const flat = text => /^\s*[-–—‐]/m.test(text) ? text : text.replace(/([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}，、。！？…])\n(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '$1　').replaceAll('\n', ' ');

/* tracks: [主, 第二, 第三]，每条是 [{ start, end, text }] 或 null；at(时间) 给出这一刻的一句，没有字时是 null */
export function lines(tracks) {
  const [main, ...others] = tracks.map(track => track || []), pairs = others.map(other => pair(main, other));
  return {
    at(time, offset = 0) {
      const now = textAt(main, time, offset);
      /* 前一句的尾巴压在后一句上：后一句出来，前一句就走。真是几个人同时说话，每人排一行，最多两行 */
      const cues = now.filter((cue, index) => !now.slice(index + 1).some(next => next.start > cue.start && cue.end - next.start <= TAIL)).slice(-2);
      const rows = pairs.map(({ of, alone }) => {
        const found = cues.some(spoken) ? [...new Set(cues.flatMap(cue => of.get(cue) || []))].sort((a, b) => a.start - b.start) : textAt(alone, time, offset);
        return [...new Set(found.map(cue => flat(cue.text)))].join('\n');
      });
      if (!cues.length && !rows.some(Boolean)) return null;
      return { text: cues.map(cue => cues.length > 1 ? flat(cue.text) : cue.text).join('\n'), rows, start: cues.length ? Math.min(...cues.map(cue => cue.start)) : null, end: cues.length ? Math.max(...cues.map(cue => cue.end)) : null };
    },
    /* 字幕列表里的一行一行 */
    list: () => main.map(cue => ({ start: cue.start, end: cue.end, text: flat(cue.text), rows: pairs.map(({ of }) => (of.get(cue) || []).map(one => flat(one.text)).join(' ')) })),
    /* 时间走到哪一句（正在说的，或者刚说完的） */
    index: (time, offset = 0) => firstAfter(main, time - offset + 0.05) - 1
  };
}
