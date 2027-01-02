// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 带引号的 CSV → 行和格 */
function table(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const mark = text[i];
    if (quoted) { if (mark !== '"') cell += mark; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; continue; }
    if (mark === '"') quoted = true;
    else if (mark === ',') { row.push(cell); cell = ''; }
    else if (mark === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (mark !== '\r') cell += mark;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}
module.exports = { table };
