// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (owner's library showed a 合集 named "verify1428-higurashi-wata"): a 1.4.28 verification run drove the installed
   MeguLit over its debugging port and added its own game copy (…\copies\higu-wata-verify1428\HigurashiEp02.exe) with
   save_game; the copy then joined the real ひぐらしのなく頃に as a "version" and named the 合集.
   Copies that tests, verifications and adaptations play are made by tools/game-copies.cjs, which leaves MARK in the copy's
   folder. The user's own MeguLit never takes such a copy into its library, neither by 添加游戏 / save_game nor by a folder
   scan. A test build runs side by side with its own data folder (tools/megulit-adapter/test-start.cjs sets
   MEGULIT_SIDE_BY_SIDE=1 and MEGULIT_TEST_BUILD): there copies are what it is for, so it takes them. */
const fs = require('node:fs');
const path = require('node:path');

const MARK = '.megulit-copy.json';
/* the copy's folder holds MARK; the program can sit a few folders down (a disc's Input\, a game's bin\) */
function copyRoot(executable, depth = 4) {
  if (!executable || !path.isAbsolute(String(executable))) return '';
  let dir = path.dirname(path.resolve(String(executable)));
  for (let i = 0; i < depth; i++) {
    try { if (fs.statSync(path.join(dir, MARK)).isFile()) return dir; } catch {}
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return '';
}
const acceptsCopies = (env = process.env) => env.MEGULIT_SIDE_BY_SIDE === '1' || !!env.MEGULIT_TEST_BUILD;
/* true: this program is a test copy and this MeguLit is the user's own, so it stays out of the library */
const refused = (executable, env = process.env) => !acceptsCopies(env) && !!copyRoot(executable);

module.exports = { MARK, copyRoot, acceptsCopies, refused };
