// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-15 (grid audit: 反馈弹窗多行输入框下方有一个元素被裁掉一半) the 附加截图 row under the description sits inside
   the same framed box as the text; the dialog body scrolls, so the box must keep its full height and the row must show whole
   instead of being squeezed under the dialog's lower edge. Window sizes of an ordinary laptop and a small window. */
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), test = require('node:test');
const { startEdge, startWeb } = require('./library-views-perf.cjs');

test('the screenshot row under the feedback description shows whole at laptop and small window sizes', async t => {
  const server = await startWeb({});
  t.after(() => server.close());
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'megu-feedback-clip-'));
  let edge;
  t.after(async () => { await edge?.stop(); await new Promise(r => setTimeout(r, 500)); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  try { edge = await startEdge(profile); } catch (error) { if (error.message === 'EDGE_NOT_FOUND') return t.skip('Edge unavailable'); throw error; }
  const { send, evaluate } = edge;
  const links = fs.readFileSync(path.join(__dirname, '../web/index.html'), 'utf8').match(/<link rel="stylesheet" href="[^"]+">/g).join('');
  const html = '<html lang="zh-CN"><head>' + links + '</head><body></body></html>';
  const [serve] = server.listeners('request');
  server.off('request', serve).on('request', (req, res) => {
    if (req.url !== '/feedback-test') return serve(req, res);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  for (const [width, height] of [[1536, 864], [1180, 690]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/feedback-test' });
    for (let i = 0; i < 50 && !await evaluate("document.readyState==='complete'&&document.styleSheets.length>3"); i++) await new Promise(r => setTimeout(r, 20));
    const box = await evaluate(`(async()=>{
      const { openFeedback } = await import('/feedback-window.js');
      openFeedback({ api: async () => ({ games: [{ id: 'g', title: 'WHITE ALBUM2' }], game: { id: 'g', title: 'WHITE ALBUM2' } }), locale: 'zh', esc: String, toast: () => {} });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      await new Promise(r => setTimeout(r, 200));
      const write = document.querySelector('dialog.fb-sheet .fb-write'), shots = write.querySelector('.fb-shots'), attach = write.querySelector('.fb-attach');
      const w = write.getBoundingClientRect(), s = shots.getBoundingClientRect(), a = attach.getBoundingClientRect();
      return { writeBottom: w.bottom, shotsBottom: s.bottom, attachBottom: a.bottom, attachHeight: a.height, hidden: write.scrollHeight - write.clientHeight };
    })()`);
    assert.ok(box.attachHeight > 0, width + 'x' + height + ': the 附加截图 button is drawn');
    assert.ok(box.hidden <= 1, width + 'x' + height + ': the framed box keeps its content (' + box.hidden + 'px cut off)');
    assert.ok(box.shotsBottom <= box.writeBottom + 1 && box.attachBottom <= box.writeBottom + 1, width + 'x' + height + ': the screenshot row ends inside the box: ' + JSON.stringify(box));
  }
});
