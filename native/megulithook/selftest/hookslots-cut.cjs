// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The parts of main.cc and texthook.cc that insert a hook, as they are shipped, for hookslots.cpp: node hookslots-cut.cjs <source folder> <output header> */
const fs = require('node:fs'), path = require('node:path');
const [from, to] = process.argv.slice(2), read = f => fs.readFileSync(path.join(from, f), 'utf8').replace(/\r\n/g, '\n');
const main = read('main.cc'), hook = read('texthook.cc');
function cut(src, start, end) {
  const at = src.indexOf(start), stop = src.indexOf(end, at);
  if (at < 0 || stop < 0) throw Error('not found: ' + start);
  return src.slice(at, stop + end.length) + '\n';
}
fs.writeFileSync(to, cut(main, main.includes('\tvolatile LONG currentHook') ? '\tvolatile LONG currentHook' : '\tint currentHook', ';') +
  cut(hook, '#ifndef _WIN64\n\t' + (hook.includes('const BYTE common_hook[]') ? 'const ' : '') + 'BYTE common_hook[]', '#endif') +
  cut(hook, 'bool TextHook::InsertHookCode()', '\n}') + cut(main, 'bool NewHook_1(', '\n}'));
