// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { startService, startWeb, startEdge } = require('./library-views-perf.cjs');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');

test('首页、库和详情反复切换后，旧页面可回收，光晕只保留当前页的一组', { timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-main-memory-'));
  const root = path.join(temp, 'root');
  fs.mkdirSync(root);
  const service = startService(root);
  let server, edge;
  t.after(async () => {
    await edge?.stop();
    server?.close();
    await service.stop();
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  const executable = path.join(temp, 'game.exe');
  fs.writeFileSync(executable, 'MZ');
  await service.call({ action: 'save_game', title: 'Test', executable });
  // 这里验证切页，无需查找外部作品资料或扫描游戏目录
  const call = service.call;
  service.call = (request, ms) => ['game_enrich', 'text_source_activity', 'jp_fetch_absence'].includes(request.action)
    ? Promise.resolve({}) : call(request, ms);
  server = await startWeb(service);
  try { edge = await startEdge(path.join(temp, 'edge')); }
  catch (error) {
    if (!process.env.CI && error.message === 'EDGE_NOT_FOUND') return t.skip(error.message);
    throw error;
  }
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/`);
  await edge.evaluate(`localStorage.setItem('megulit-library-edition','new');
    window.pages = { home: [], library: [] }; void 0`);
  // 导航返回时退场动画可能还没结束，在同一次页面求值里确认目标页、光晕和节点数
  const visit = async (route, content, layer) => {
    await edge.evaluate(`__megulitTest.navigate('${route}')`);
    for (let i = 0; i < 200; i++) {
      const sample = await edge.evaluate(`(() => {
        const page = document.querySelector('#main[data-route="${route}"] ${content}');
        const active = document.querySelectorAll('${layer} > .grimoire-glow.ready > .ember').length;
        if (!page || !active) return null;
        pages.${route}?.push(new WeakRef(page));
        return { active, total: document.querySelectorAll('.grimoire-glow > .ember').length };
      })()`);
      if (sample) return sample;
      await wait(100);
    }
    assert.fail(`${route} 的页面内容或光晕未就绪`);
  };
  // 详情的异步请求也会暂时引用页面，直接在常驻滚动容器上数退出后留下的监听器
  const counts = [], scroll = [];
  for (let i = 0; i < 6; i++) {
    counts.push(await visit('game', '.game-detail-content', '.titlebar'));
    counts.push(await visit('library', '#library-results.lib-manage', '.stage-cover'));
    counts.push(await visit('home', '.tv-home', '.titlebar'));
    const { result } = await edge.send('Runtime.evaluate', {
      expression: "getEventListeners(document.querySelector('#main')).scroll?.length ?? 0",
      includeCommandLineAPI: true, returnByValue: true
    });
    assert.equal(result.type, 'number');
    scroll.push(result.value);
  }
  // 只数早期的页面，排除当前页和刚离开的页面上尚未结束的短动画
  await edge.send('HeapProfiler.collectGarbage');
  const retained = await edge.evaluate(`Object.values(pages).map(refs =>
    refs.slice(0, -2).filter(ref => ref.deref()).length)`);
  const peak = Math.max(...counts.map(sample => sample.total));
  t.diagnostic(`早期首页和库残留 ${retained.join('/')}，主区滚动监听器 ${scroll.join('/')}，光斑峰值 ${peak}`);
  assert.ok(peak <= 6, '旧层不应累积光斑');
  assert.ok(counts.every(sample => sample.active === 6), '就绪后当前页应显示完整的一组光晕');
  assert.ok(scroll.at(-1) <= scroll[0], '详情退出后滚动监听器不应随访问次数增加');
  assert.ok(retained.every(n => n <= 1), '早期的首页和库不应随切页成批滞留');
});
