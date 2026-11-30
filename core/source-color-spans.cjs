// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

// The selected Unity paragraph may omit old typewriter frames, speaker prefixes or soft wraps.
// Only transfer ranges across matching text. Replaced Japanese/script words have no correspondence.
function spansForLine(source, line) {
  if (!source?.spans?.length || !line) return [];
  if (source.text === line) return source.spans;
  const compact = text => {
    const offsets = [];
    for (const match of text.matchAll(/\S/g)) offsets.push(match.index);
    return { value: text.replace(/\s/g, ''), offsets };
  };
  const raw = compact(source.text), target = compact(line);
  const at = raw.value.lastIndexOf(target.value);
  if (at < 0 || !target.value) return [];
  let index = 0;
  const result = [];
  for (const { start, end, color } of source.spans) {
    while (index < target.offsets.length && raw.offsets[at + index] < start) index++;
    const first = index;
    while (index < target.offsets.length && raw.offsets[at + index] < end) index++;
    if (index > first) result.push({ start: target.offsets[first], end: target.offsets[index - 1] + 1, color });
  }
  return result;
}
module.exports = { spansForLine };
