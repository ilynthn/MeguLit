// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* page.coveredByPage: the text of a page the player opened over the line (settings, a menu) can come some 200 ms before the picture shows the page,
   and is taken for the next line. 2026-12-25 (KiriKiri, cloud run): 686 characters of control names became the line; back from the settings the
   text box stood empty, for neither the reader nor the hidden game drew the line that is still there.
   When the page is seen and the engine still has its line where it was, what was read since the player's click or key was the page's.
   The line is read again when the page goes. */
const { covers, flat } = require('./drawn-proof.cjs');
/* the bridge looks at the keys and buttons some 100 ms after the game had them */
const EARLY = 250, KEPT = 6;
/* a line went to the reader: args of HookNative.emitSource */
function read(h, args) { const lines = h.linesRead ||= []; lines.push({ at: h.now(), args }); if (lines.length > KEPT) lines.shift(); }
/* a page stands over the line the engine has on its own page (placed: its text), since the input at `input` ms */
function opened(h, placed, input) {
  h.pageTook = null; const lines = h.linesRead || [], own = flat(placed); if (!own || !(input > 0)) return;
  let i = lines.length - 1; while (i >= 0 && !covers(own, flat(lines[i].args[0]))) i--;
  if (i < 0 || i === lines.length - 1 || lines[i + 1].at < input - EARLY) return;
  h.pageTook = { line: lines[i].args, texts: lines.slice(i).map(l => l.args[0]) };
}
/* the page is gone. stands: the engine's line is still the one it was opened over */
function closed(h, stands) {
  const took = h.pageTook; h.pageTook = null; if (!took || !stands || h.lastSource !== took.texts.at(-1)) return;
  h.trace?.('the last text was a page over the line: the line is read again ' + JSON.stringify(String(took.line[0]).slice(0, 24)));
  for (const text of took.texts.reverse()) h.pageText?.forget(text); /* or it is an earlier line drawn again */
  h.emitSource(...took.line);
}
/* 2026-12-27 (千恋＊万花（千恋万花）, the installed 1.4.47): the game's own backlog hands over one entry by itself some 400 ms before the rest of its page.
   That entry was read as the next line, and it stood over the backlog and, back in the story, over the line that is still there.
   page: the flat text of the backlog page, which holds the line it was opened over. Null when the last text read is that line */
const FIRST = 1000;
function logOpened(h, page) {
  const [line, first] = (h.linesRead || []).slice(-2); if (!first || h.lastSource !== first.args[0] || h.now() - first.at > FIRST) return null;
  const own = flat(line.args[0]); return own && flat(page).includes(own) && !own.includes(flat(first.args[0])) ? { line: line.args, texts: [line.args[0], first.args[0]] } : null;
}
function logClosed(h, under) { if (under) { h.pageTook = under; closed(h, true); } }
module.exports = { read, opened, closed, logOpened, logClosed };
