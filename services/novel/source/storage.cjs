// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const settingsFile = root => path.join(root, 'data', 'novel-download-settings.json');
const safePath = value => typeof value === 'string' && path.isAbsolute(value) && !/["\x00-\x1f]/.test(value) &&
  (process.platform !== 'win32' || /^(?:[a-z]:[\\/]|[\\/]{2}[^.?\\/])/i.test(value));

function settings(root) {
  let directory;
  try { directory = JSON.parse(fs.readFileSync(settingsFile(root), 'utf8')).directory; } catch { /* Use the default. */ }
  const custom = safePath(directory);
  return { directory: custom ? directory : path.resolve(root, 'data', 'novel-downloads'), custom };
}

function requireDirectory(directory, create = false) {
  try {
    if (create) fs.mkdirSync(directory, { recursive: true });
    if (!fs.statSync(directory).isDirectory()) throw Error();
    return directory;
  } catch (error) { throw Error(error.code === 'ENOSPC' ? 'NOVEL_DISK_FULL' : 'NOVEL_DOWNLOAD_DIRECTORY_UNAVAILABLE'); }
}

function customDirectory(root, directory) {
  requireDirectory(directory);
  let actual;
  try { actual = fs.realpathSync(directory); }
  catch { throw Error('NOVEL_DOWNLOAD_DIRECTORY_UNAVAILABLE'); }
  for (const folder of ['cache/novel-websites', 'data/novel-assets', 'data/novel-cache']) {
    const internal = path.resolve(root, folder);
    const relative = path.relative(fs.existsSync(internal) ? fs.realpathSync(internal) : internal, actual);
    if (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) {
      throw Error('NOVEL_DOWNLOAD_DIRECTORY_INVALID');
    }
  }
  return directory;
}

function saveSettings(root, value) {
  if (value !== '' && !safePath(value)) throw Error('NOVEL_DOWNLOAD_DIRECTORY_INVALID');
  const directory = value && customDirectory(root, path.normalize(value));
  const file = settingsFile(root);
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(temporary, JSON.stringify({ directory }) + '\n', { flag: 'wx' });
    fs.renameSync(temporary, file);
  } catch {
    discard(temporary);
    throw Error('NOVEL_DOWNLOAD_SETTINGS_FAILED');
  }
  return settings(root);
}

function directoryForDownload(root) {
  const { directory, custom } = settings(root);
  return custom ? customDirectory(root, directory) : requireDirectory(directory, true);
}

function discard(file) {
  try { fs.unlinkSync(file); } catch { /* The original failure still applies. */ }
}

function saveBook(directory, source, bytes) {
  const extension = path.extname(source).toLowerCase();
  let name = Array.from(path.basename(source, path.extname(source)).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' '))
    .slice(0, 100).join('').replace(/^[. ]+|[. ]+$/g, '') || 'book';
  if (/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name)) name = '_' + name;
  for (let number = 1; ; number++) {
    const target = path.join(directory, name + (number === 1 ? '' : ` (${number})`) + extension);
    let handle;
    try { handle = fs.openSync(target, 'wx'); }
    catch (error) {
      if (error.code === 'EEXIST') continue;
      if (error.code === 'ENOSPC') throw Error('NOVEL_DISK_FULL');
      throw Error('NOVEL_DOWNLOAD_DIRECTORY_UNAVAILABLE');
    }
    try {
      try { fs.writeFileSync(handle, bytes); }
      finally { fs.closeSync(handle); }
    } catch (error) {
      discard(target);
      if (error.code === 'ENOSPC') throw Error('NOVEL_DISK_FULL');
      throw Error('NOVEL_DOWNLOAD_WRITE_FAILED');
    }
    return target;
  }
}

module.exports = { settings, saveSettings, directoryForDownload, saveBook, discard };
