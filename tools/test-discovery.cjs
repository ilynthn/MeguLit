// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), path = require('node:path');

// Fixture code and generated profiles are inputs, never test entry points.
const excluded = /^(?:\.|results|.*-profile-|(?:fixtures|helpers|node_modules|coverage|cache|logs|data|runtime|target|dist|out|tmp)$)/i;
function isTest(file) {
  const parts = file.split('/');
  return parts.shift() === 'validation' && parts.length > 0 && parts.pop().endsWith('.test.cjs') &&
    parts.every(part => part && !excluded.test(part));
}

// Git callers supply repository-relative regular files, including untracked edits or a historical tree.
function discover(root, files) {
  if (files) return [...new Set(files.filter(isTest))].sort();
  const tests = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = dir + '/' + entry.name;
      if (entry.isDirectory() && !excluded.test(entry.name)) walk(file);
      else if (entry.isFile() && isTest(file)) tests.push(file);
    }
  }
  walk('validation');
  return tests.sort();
}

module.exports = { discover, isTest };
