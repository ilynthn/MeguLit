// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Finder does not normally inherit Homebrew's PATH. Prefer the developer's explicit
// interpreter, then the staged runtime and the usual native Python 3 installations.
function python(root, env = process.env, executable = file => {
  try { fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile(); }
  catch { return false; }
}) {
  if (env.MEGULIT_PYTHON) {
    if (path.isAbsolute(env.MEGULIT_PYTHON) && executable(env.MEGULIT_PYTHON)) return env.MEGULIT_PYTHON;
    throw Error('MACOS_PYTHON_UNAVAILABLE');
  }
  const choices = [
    path.join(root, 'runtime', 'python', 'bin', 'python3'),
    '/Library/Frameworks/Python.framework/Versions/3.13/bin/python3',
    '/opt/homebrew/bin/python3.13', '/usr/local/bin/python3.13',
    ...(env.PATH || '').split(':').filter(dir => path.isAbsolute(dir) && path.normalize(dir) !== '/usr/bin')
      .map(dir => path.join(dir, 'python3'))
  ];
  const found = choices.find(file => file !== '/usr/bin/python3' && executable(file));
  if (!found) throw Error('MACOS_PYTHON_UNAVAILABLE');
  return found;
}
// A dictionary repaired by the player takes precedence. The untouched app
// can read its interpreter's site-packages without copying dictionaries into
// the profile, or asking pip to write into the bundle.
function installedFolder(root, writable, env = process.env) {
  const dictionary = 'sudachidict_full/resources/system.dic';
  if (env.MEGULIT_PYTHON || fs.existsSync(path.join(writable, dictionary))) return writable;
  const bundled = path.join(root, 'runtime/python/lib/python3.13/site-packages');
  return fs.existsSync(path.join(bundled, dictionary)) ? bundled : writable;
}
module.exports = {python, installedFolder};
