// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { error } = require('../remote-connections.cjs');
const archive = name => /\.(zip|7z|rar)$/i.test(name);
function nameOK(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 255 &&
    !/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(name) &&
    !/^(?:con|prn|aux|nul|conin\$|conout\$|(?:lpt|com)[0-9¹²³]) *(?:\.|$)/i.test(name);
}
function remotePath(value) {
  if (value === '/') return '/';
  if (typeof value !== 'string' || value.length > 8192 || value[0] !== '/' || !value.slice(1).split('/').every(nameOK)) throw error('PATH');
  return value;
}
function entry(parent, name, dir, size, modified) {
  if (!nameOK(name)) return null;
  const bytes = size === '' || size == null ? NaN : Number(size);
  return { path:(parent === '/' ? '' : parent) + '/' + name, name, dir:!!dir,
    size:!dir && Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : null, modified:String(modified || '') };
}
function relativeURL(base, key, dir = false) {
  const url = new URL(base);
  url.pathname = url.pathname.replace(/\/$/, '') + remotePath(key).split('/').map(encodeURIComponent).join('/') + (dir && key !== '/' ? '/' : '');
  return url;
}
function childLink(base, parent, href) {
  try {
    const url = new URL(href, base);
    if (url.origin !== base.origin || url.search || url.hash || url.username || url.password || !url.pathname.startsWith(base.pathname)) return null;
    const tail = url.pathname.slice(base.pathname.length).replace(/\/$/, '');
    return entry(parent, decodeURIComponent(tail), url.pathname.endsWith('/'));
  } catch { return null; }
}
module.exports = { nameOK, remotePath, entry, childLink, relativeURL, archive };
