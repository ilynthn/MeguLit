// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { steamHero } = require('../services/detail-banner.cjs');

test('download art prefers a local capsule for rows and a separate logo on the wide background', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'download-art-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const add = (dir, name) => {
    const dest = path.join(root,'appcache','librarycache','731',dir);
    fs.mkdirSync(dest,{ recursive:true });
    fs.writeFileSync(path.join(dest,name),name);
  };
  const read = format => steamHero('', { appid:'731', findSteam:async () => root, format });
  const name = img => Buffer.from(img.data,'base64').toString();
  add('aa','library_hero_blur.jpg');
  add('bb','logo.png');
  assert.equal(await read('lead'),null);
  add('cc','library_header_japanese.jpg');
  const capsule = await read('lead');
  assert.ok(capsule, 'a local header in a hash directory is usable without a library hero');
  assert.equal(name(capsule),'library_header_japanese.jpg');
  assert.equal((await read('lead')).logo,undefined);
  add('dd','library_hero.jpg');
  const lead = await read('lead'), row = await read('download');
  assert.equal(name(lead),'library_hero.jpg');
  assert.equal(name(lead.logo),'logo.png');
  assert.equal(name(row),'library_header_japanese.jpg');
  assert.equal(row.logo,undefined);
  assert.equal((await read()).logo,undefined);
});
