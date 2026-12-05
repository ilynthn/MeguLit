// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseChars, toClient } = require('../core/text-paths.cjs');
const { OverlayPlacement } = require('../core/overlay-placement.cjs');
const { startEdge } = require('./library-views-perf.cjs');

// Two cells from the GPU dialogue band in #1872, with synthetic text.
const record = 'ToMe_CHARS engine=gpu line=24 hidden=1 sw=1440 sh=900 vx=0 vy=0 vw=1440 vh=900 n=2 rects=274,550,40,40;526,592,24,40 text=春風';
const cells = [[274, 550, 40, 40], [526, 592, 24, 40]];
const markup = '<main><div class="sentence-window megulit-hook-reader"><div class="sentence-text">' +
  '<span class="char-token">春</span><span class="char-token">風</span></div></div></main>';

test('only a full GPU back buffer follows the client on both axes', () => {
  const gpu = parseChars(record);
  assert.deepEqual(toClient(gpu, 2160, 1800), [[411, 1100, 60, 80], [789, 1184, 36, 80]]);
  assert.deepEqual(toClient(gpu, 0, 0), cells);
  assert.deepEqual(toClient({ ...gpu, engine: 'unity' }, 2880, 1800), cells);
  assert.deepEqual(toClient({ ...gpu, viewport: [100, 50, 720, 450] }, 2880, 1800),
    [[237, 325, 20, 20], [363, 346, 12, 20]]);
});

for (const scale of [1, 2]) {
  test('GPU dialogue and lookup targets at ' + scale * 100 + '% display scaling', {
    skip: process.platform !== 'win32' && !process.env.MEGULIT_EDGE,
  }, async t => {
    const messages = [];
    const placement = new OverlayPlacement({ send: message => messages.push(message) });
    const layout = { clientWidth: 1440 * scale, clientHeight: 900 * scale };
    placement.configure({}, { bound: true, layout });
    placement.hook(parseChars(record));

    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-gpu-dpi-'));
    let edge;
    t.after(async () => {
      await edge?.stop();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
    });
    edge = await startEdge(path.join(root, 'edge'));
    await edge.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: scale, mobile: false });
    await edge.evaluate(`document.body.innerHTML = ${JSON.stringify(markup)};
      window.__megulitChinese = { galLayoutInfo: () => (${JSON.stringify(layout)}) };`);
    await edge.evaluate(fs.readFileSync(path.join(__dirname, '../web/reader/modules/text-place.js'), 'utf8'));
    const result = await edge.evaluate(`(async () => {
      const reader = window.__megulitChinese;
      reader.textPlaceAnchor(false);
      for (const message of ${JSON.stringify(messages)}) reader[message.type](message);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const tokens = [...document.querySelectorAll('.char-token')];
      return {
        boxes: tokens.map(token => {
          const { x, y, width, height } = token.getBoundingClientRect();
          return [x, y, width, height];
        }),
        hits: ${JSON.stringify(cells)}.map(([x, y, width, height]) =>
          document.elementFromPoint(x + width / 2, y + height / 2)?.closest('.char-token')?.textContent ?? null),
      };
    })()`);
    assert.deepEqual(result, { boxes: cells, hits: ['春', '風'] });
  });
}
