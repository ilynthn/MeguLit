// SPDX-License-Identifier: GPL-3.0-or-later
/* 字幕和时间。轨是 [{ start, end, text }]（秒，按开始时间排好）。offset（秒）是「字幕整体推后多少」：画面时间减去它才是字幕自己的时间。 */

/* 画面走到 time 时该显示的文字：同时开着的几条按先后叠起来 */
export function textAt(cues, time, offset = 0) {
  const at = time - offset, shown = [];
  for (let index = firstAfter(cues, at) - 1, checked = 0; index >= 0 && checked < 12; index--, checked++) if (cues[index].end > at) shown.unshift(cues[index]);
  return shown;
}
/* 开始时间比 at 晚的第一条 */
export function firstAfter(cues, at) {
  let low = 0, high = cues.length;
  while (low < high) { const middle = (low + high) >> 1; if (cues[middle].start > at) high = middle; else low = middle + 1; }
  return low;
}
/* 按句跳：同一时刻的几条算一句。current 是正在说的，或者刚说完的那句 */
export function sentences(cues) {
  const out = [];
  for (const cue of cues) { const last = out.at(-1); if (last && cue.start - last.start < 0.05) last.end = Math.max(last.end, cue.end); else out.push({ start: cue.start, end: cue.end }); }
  return out;
}
export function step(list, time, offset, move) {
  const current = firstAfter(list, time - offset + 0.05) - 1, target = list[Math.max(move < 0 ? 0 : -1, current + move)];
  return target ? { start: target.start + offset, end: target.end + offset } : null;
}
export const formatOffset = ms => (ms > 0 ? '+' : ms < 0 ? '−' : '') + (Math.abs(ms) / 1000).toFixed(1);
