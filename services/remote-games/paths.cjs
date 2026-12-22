// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const { error } = require('../remote-connections.cjs');
const archive = name => /\.(zip|7z|rar|(?:7z|zip)\.001)$/i.test(name);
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
// modified is the version token a download compares; time is the listed modification time (ms), shown in the browser.
function entry(parent, name, dir, size, modified, time) {
  if (!nameOK(name)) return null;
  const bytes = size === '' || size == null ? NaN : Number(size);
  const stamp = typeof time === 'number' ? (time < 1e11 ? time * 1000 : time) : Date.parse(time || '');
  return { path:(parent === '/' ? '' : parent) + '/' + name, name, dir:!!dir,
    size:!dir && Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : null, modified:String(modified || ''),
    time:Number.isFinite(stamp) && stamp > 0 ? stamp : null };
}
function relativeURL(base, key, dir = false) {
  const url = new URL(base);
  url.pathname = url.pathname.replace(/\/$/, '') + remotePath(key).split('/').map(encodeURIComponent).join('/') + (dir && key !== '/' ? '/' : '');
  return url;
}
/* a path a local pack gives (a folder root, a search or page route) read against the address of its entry: the result must
   stay on that address's origin. site-packs.cjs already refuses such a path when it reads the pack; this is the check where the
   address is built, so no reader glues an address and a path together as text. */
function onSite(base, route) {
  let url, origin;
  try { origin = new URL(base).origin; url = new URL(route, base); } catch { throw error('ADDRESS'); }
  if (typeof route !== 'string' || origin === 'null' || url.origin !== origin || url.username || url.password || url.hash) throw error('ADDRESS');
  return url;
}
/* a link is under a download address when it is on that address's own host and inside its folder: comparing the two as text
   also let https://files.example.evil.test/ pass for https://files.example, and /public for /pub */
function under(url, address) {
  const at = new URL(address), dir = at.pathname.endsWith('/') ? at.pathname : at.pathname + '/';
  return url.origin === at.origin && url.pathname.startsWith(dir);
}
function childLink(base, parent, href) {
  try {
    const url = new URL(href, base);
    if (url.origin !== base.origin || url.search || url.hash || url.username || url.password || !url.pathname.startsWith(base.pathname)) return null;
    const tail = url.pathname.slice(base.pathname.length).replace(/\/$/, '');
    return entry(parent, decodeURIComponent(tail), url.pathname.endsWith('/'));
  } catch { return null; }
}
module.exports = { nameOK, remotePath, entry, childLink, relativeURL, archive, onSite, under };
