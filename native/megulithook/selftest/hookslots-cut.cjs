// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* The parts of main.cc and texthook.cc that insert a hook, as they are shipped, for hookslots.cpp: node hookslots-cut.cjs <source folder> <output header>
   With a third path: those that insert and remove one, and embed_util.cc's replaced functions, for hookkept.cpp */
const fs = require('node:fs'), path = require('node:path');
const [from, to, kept] = process.argv.slice(2), read = f => fs.readFileSync(path.join(from, f), 'utf8').replace(/\r\n/g, '\n');
const main = read('main.cc'), hook = read('texthook.cc');
function cut(src, start, end) {
  const at = src.indexOf(start), stop = src.indexOf(end, at);
  if (at < 0 || stop < 0) throw Error('not found: ' + start);
  return src.slice(at, stop + end.length) + '\n';
}
const reuse = hook.includes('static std::mutex reusedLock;') ? cut(hook, 'static std::mutex reusedLock;', '\n}') : ''; // older sources have none
const stub = cut(hook, '#ifndef _WIN64\n\t' + (hook.includes('const BYTE common_hook[]') ? 'const ' : '') + 'BYTE common_hook[]', '#endif');
if (kept) {
  const embed = read('embed_util.cc');
  fs.writeFileSync(kept, stub + reuse + cut(hook, 'bool TextHook::InsertHookCode()', '\n}') + cut(hook, 'void TextHook::RemoveHookCode()', '\n}') +
    cut(embed, 'static std::mutex replacedLock;', 'replacedHooks;') + cut(embed, 'static bool RemoveReplaced(', '\n}') + cut(embed, 'bool ReplaceFunction(', '\n}'));
}
fs.writeFileSync(to, cut(main, main.includes('\tvolatile LONG currentHook') ? '\tvolatile LONG currentHook' : '\tint currentHook', ';') +
  stub + reuse +
  cut(hook, 'bool TextHook::InsertHookCode()', '\n}') + cut(main, 'bool NewHook_1(', '\n}'));
