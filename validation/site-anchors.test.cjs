// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-17: the homepage redesign replaced #features and #start, while the changelog and account pages still linked
   to them, so their navigation landed at the top of the homepage. Every link to a homepage section, from any page of
   megulit.com, has to name a section the homepage has. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..', 'site', 'public');

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'data' ? [] : files(p);
    return /\.(html|js|mjs)$/.test(e.name) ? [p] : [];
  });
}

test('megulit.com: every link to a homepage section names a section the homepage has', () => {
  const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const ids = new Set([...home.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
  const broken = [];
  for (const f of files(root)) {
    const src = fs.readFileSync(f, 'utf8'), rel = path.relative(root, f).replace(/\\/g, '/');
    // links from other pages: href="/#x"; links on the homepage itself: href="#x"
    const re = rel === 'index.html' ? /href="\/?#([\w-]+)"/g : /href="\/#([\w-]+)"/g;
    for (const [, id] of src.matchAll(re)) if (!ids.has(id)) broken.push(`${rel} → #${id}`);
  }
  assert.deepEqual(broken, [], 'links to sections the homepage no longer has');
  for (const page of ['changelog.html', 'me/index.html']) {
    const nav = fs.readFileSync(path.join(root, page), 'utf8');
    assert.match(nav, /href="\/#journey"/, `${page}: the nav's 功能 link goes to the six-step story`);
  }
});
