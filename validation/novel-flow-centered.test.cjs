// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架流（店主：「3D 书架流只占画面上半部分，右侧几本被工具栏压住」）：书流在留给它的高度里上下居中；
   工具栏压进书列时两边让出同样的宽度。真实的 novel.css 在无头 Edge 里量。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startEdge } = require('./library-views-perf.cjs');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const css = fs.readFileSync(path.join(__dirname, '..', 'web', 'novel.css'), 'utf8');

test('书架流上下居中，并让开压进来的工具栏', { skip: !hasEdge && 'Edge not installed', timeout: 60000 }, async t => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-novel-flow-'));
  let browser;
  t.after(async () => { try { await browser?.stop(); } finally { await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  browser = await startEdge(profile);
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  const measured = await browser.evaluate(`(async () => {
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    document.head.append(style);
    document.body.style.margin = '0';
    /* 留给书流 800 px 高；书流自己（书列 + 标题）不到 500 px */
    document.body.innerHTML = '<section class="nv-body nv-flow-active" style="--nv-flow-room:800px;width:1200px">' +
      '<div class="nv-flow"><div class="nv-flow-rail"><button class="nv-flow-book"></button></div><p style="height:60px;margin:0"></p></div></section>';
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const body = document.querySelector('.nv-body'), flow = document.querySelector('.nv-flow');
    const box = node => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
    const centred = { body: box(body), flow: box(flow) };
    body.style.setProperty('--nv-flow-dock-inset', '40px');
    await new Promise(resolve => requestAnimationFrame(resolve));
    return { centred, inset: { body: box(body), flow: box(flow) } };
  })()`);
  const { body, flow } = measured.centred;
  assert.equal(body.bottom - body.top, 800);
  assert.ok(flow.bottom - flow.top < 600, '书流比留给它的高度矮：' + JSON.stringify(flow));
  const above = flow.top - body.top, below = body.bottom - flow.bottom;
  assert.ok(Math.abs(above - below) <= 2, '书流上下的空白一样多，不是全挤在上面：上 ' + above + '，下 ' + below);
  assert.deepEqual([measured.inset.flow.left - measured.inset.body.left, measured.inset.body.right - measured.inset.flow.right], [40, 40],
    '工具栏压进来 40 px：书列两边各让 40 px，仍然居中');
});
