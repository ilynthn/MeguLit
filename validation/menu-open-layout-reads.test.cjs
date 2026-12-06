// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-06 (#1843, the calibration's Alt+T on the dialogue replay) Opening the menu inserts its dialog, and interaction.js adds
   a repaint layer whenever the window region changes. The wait marker (no frame of the game's marker to place) and the text
   placement (a placed line) read the page's style and boxes for each of them: forced layouts inside the task that opens the
   menu. Real Edge: count the layout reads made from these two files while a dialog and a repaint layer come and go, against
   the same time with nothing changing. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { findBrowser, launch } = require('../services/cardinal/cdp.cjs');
const source = name => fs.readFileSync(path.join(__dirname, '../web/reader/modules', name), 'utf8') + '\n//# sourceURL=' + name + '\n;true';

test('a menu dialog or a repaint layer coming and going makes the wait marker and text placement read no layout', { skip: !findBrowser() && 'no Edge / Chrome' }, async t => {
  const browser = await launch({ viewport: { width: 1280, height: 720 } });
  t.after(() => browser.close());
  const page = browser.page;
  page.route(() => ({ headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: `<!doctype html><meta charset="utf-8"><style>
.sentence-window{position:fixed;left:100px;bottom:20px;width:1000px;height:150px}.sentence-text{font-size:30px;line-height:1.2}</style>
<body class="megulit-ui-translation"><main><div class="sentence-window megulit-hook-reader"><div class="sentence-text"></div><div class="megulit-cn-row"></div></div></main>
<script>window.__megulitChinese={galStatus(){}};</script></body>` }));
  await page.goto('http://reader.test/');
  for (const name of ['wait-marker.js', 'text-place.js']) await page.evaluate(source(name));
  await page.evaluate(() => {
    const b = window.__megulitChinese, text = '「本文の台詞」';
    document.querySelector('.sentence-text').innerHTML = [...text].map(c => '<span class="char-token">' + c + '</span>').join('');
    b.textPlaceMode({ on: true });
    b.textPlace({ text, client: [1280, 720], rects: [...text].map((c, i) => [300 + i * 30, 600, 30, 30]) });
  });
  // -> layout reads per file over the same span of time, with or without the dialog and the layer coming and going
  const reads = change => page.evaluate(async change => {
    const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    await frames(); await wait(200);
    const count = { 'wait-marker.js': 0, 'text-place.js': 0 }, restore = [];
    const wrap = (owner, name) => {
      const original = owner[name];
      owner[name] = function (...args) { const stack = String(new Error().stack); for (const file in count) if (stack.includes(file)) count[file]++; return original.apply(this, args); };
      restore.push(() => { owner[name] = original; });
    };
    wrap(window, 'getComputedStyle');
    for (const owner of [Element.prototype, Range.prototype]) { wrap(owner, 'getBoundingClientRect'); wrap(owner, 'getClientRects'); }
    let dialog = null, layer = null;
    if (change) {
      dialog = document.createElement('dialog'); dialog.className = 'megulit-cn-dialog'; dialog.innerHTML = '<form><label>設定<input></label></form>';
      document.body.append(dialog); dialog.show();
      layer = document.createElement('div'); layer.dataset.megulitRepaint = ''; document.body.append(layer);
    }
    await frames();
    layer?.remove(); dialog?.remove();
    await frames(); await wait(320);
    for (const undo of restore) undo();
    return count;
  }, change);
  const quiet = await reads(false), changed = await reads(true);
  assert.deepEqual(changed, quiet, 'layout reads with a dialog and a repaint layer coming and going, against none changing');
  assert.equal(quiet['wait-marker.js'], 0, 'the wait marker read layout with no marker frame to place');
});
