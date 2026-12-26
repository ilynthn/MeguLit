// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25: has the game with this pid ended, for a game whose exit code MeguLit cannot read. gone(): null while it runs, 0 once it has ended.
   A game run as administrator refuses process.kill(pid, 0) with EPERM, and goes on refusing it after it has ended for as long as anything
   holds a handle on it (measured), so its end was never seen. The process list (native/GameProcess.exe --list) has it only while it runs:
   it is asked then, in the background, at most every `every` ms; no answer means "still there". */
function watchGone(pid, {list, kill = process.kill, every = 6000, now = Date.now} = {}) {
  pid = Number(pid);
  let ended = false, asking = false, asked = -Infinity;
  return () => {
    if (ended) return 0;
    try { kill(pid, 0); return null; } catch (error) { if (error.code === 'ESRCH') { ended = true; return 0; } if (error.code !== 'EPERM') return null; }
    if (list && !asking && now() - asked >= every) {
      asking = true; asked = now();
      Promise.resolve().then(list).then(rows => { if (Array.isArray(rows) && rows.length && !rows.some(row => row.pid === pid)) ended = true; }, () => {}).finally(() => { asking = false; });
    }
    return null;
  };
}
module.exports = {watchGone};
