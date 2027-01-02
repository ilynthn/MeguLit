// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #3080, #2431：更新后第一次打开、磁盘冷、杀毒在扫描时，后台服务十几秒后才回答第一句。页面只等 12 秒就说「加载失败」，答案其实在路上；
   点「重试」又从头等 12 秒，再失败一次。三个没有就画不出首页的回答（ui_state、preserve_ui、home）各晚过限时一次，首页照样画出来。
   游戏内功能随后准备，它的第一句也会晚到：不挂「游戏内功能未就绪」，接着准备。
   真实的 web/ 在无头 Edge 里；12 秒的定时器由测试手动触发，不用真等。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startWeb, startEdge } = require('./library-views-perf.cjs');

const SLOW = ['ui_state', 'preserve_ui', 'home'], READER = 'reader_status';

test('服务迟迟才回答第一句，界面等它，不说加载失败', { timeout: 120000 }, async t => {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'startup-slow-'));
  const gates = new Map([...SLOW, READER].map(action => [action, { asked: Promise.withResolvers(), answer: Promise.withResolvers() }]));
  let server, edge, statuses = 0;
  t.after(async () => {
    for (const gate of gates.values()) gate.answer.resolve();
    await edge?.stop(); server?.close();
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  });
  try { edge = await startEdge(path.join(dir, 'edge')); }
  catch (error) { if (error.message === 'EDGE_NOT_FOUND') return t.skip('Edge unavailable'); throw error; }
  server = await startWeb({ call: async ({ action, values }) => {
    if (action === READER) statuses++;
    const gate = gates.get(action);
    if (gate) { gate.asked.resolve(); await gate.answer.promise; }
    switch (action) {
      case 'ui_state': return {};
      case 'preserve_ui': return { keys: Object.keys(values).length };
      case 'home': return { games: [], stats: { readingSeconds: 0, words: 0, lookups: 0 }, preferences: { language: 'zh', accent: '#ad1539' } };
      case READER: return { ready: true };
      default: return null;
    }
  } });
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.stages = []; window.megulitYuiStage = stage => { window.stages.push(stage); };
    { const real = window.setTimeout, limits = [];
      window.setTimeout = (fn, ms, ...rest) => { const id = real(fn, ms, ...rest); if (ms === 12000) limits.push([id, fn]); return id; };
      window.passLimit = () => { for (const [id, fn] of limits.splice(0)) { clearTimeout(id); fn(); } }; }
  ` });
  const opened = openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/`);
  opened.catch(() => {});
  for (const action of SLOW) {
    await Promise.race([gates.get(action).asked.promise, opened]);
    await edge.evaluate('passLimit()');
    /* the page has dealt with the passed limit before the answer comes */
    await edge.evaluate('new Promise(resolve => requestAnimationFrame(() => resolve(1)))');
    assert.equal(await edge.evaluate("!!document.querySelector('#startup-retry')"), false, action + ' 晚到，页面说了加载失败');
    gates.get(action).answer.resolve();
  }
  await opened;
  assert.ok(await edge.evaluate("document.querySelector('#main')?.childElementCount"), '首页画出来了');
  assert.equal(await edge.evaluate("window.stages.includes('startup-failed')"), false, '没有记成启动失败');

  await gates.get(READER).asked.promise;
  await edge.evaluate('passLimit()');
  await edge.evaluate('new Promise(resolve => requestAnimationFrame(() => resolve(1)))');
  assert.equal(await edge.evaluate("document.querySelector('.reader-notice-title')?.textContent || ''"), '', '游戏内功能还在准备，不说未就绪');
  gates.get(READER).answer.resolve();
  /* asked again once the hotkeys were started: the preparation went on */
  while (statuses < 2) await new Promise(resolve => setTimeout(resolve, 20));
});
