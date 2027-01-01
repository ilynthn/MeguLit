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

test('主窗口切页后释放旧页面、监听器和淡出的光晕', { timeout: 180000 }, async t => {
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
    ? Promise.resolve({}) : request.action === 'home_feed' ? Promise.resolve({ offline: true }) : call(request, ms);
  server = await startWeb(service);
  try { edge = await startEdge(path.join(temp, 'edge')); }
  catch (error) {
    if (!process.env.CI && error.message === 'EDGE_NOT_FOUND') return t.skip(error.message);
    throw error;
  }
  await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/`);
  await edge.evaluate(`localStorage.setItem('megulit-library-edition','new');
    window.pages = { home: [], library: [] }; void 0`);
  // 首页没取到内容时隔一阵再取：等着的那段时间离开首页，旧页面也要放掉
  await edge.evaluate(`import('./home-discover.js').then(m => { m.homeTiming.feedRetry = [120000]; })`);
  const listeners = async (target, type) => {
    const { result } = await edge.send('Runtime.evaluate', {
      expression: `getEventListeners(${target}).${type}?.length ?? 0`,
      includeCommandLineAPI: true, returnByValue: true
    });
    assert.equal(result.type, 'number');
    return result.value;
  };
  // 导航返回时退场动画可能还没结束，五十音要等异步挂载完毕
  const visit = async (route, content, layer = '') => {
    await edge.evaluate(`__megulitTest.navigate('${route}', '${route === 'learning' ? 'kana' : ''}')`);
    for (let i = 0; i < 200; i++) {
      const sample = await edge.evaluate(`(() => {
        const page = document.querySelector('#main[data-route="${route}"] ${content}');
        if (!page || (page.shadowRoot && !page.shadowRoot.querySelector('.kn-view > *'))) return null;
        if (!'${layer}') return true;
        const active = document.querySelectorAll('${layer} > .grimoire-glow.ready > .ember').length;
        if (!active) return null;
        pages.${route}?.push(new WeakRef(page));
        return active;
      })()`);
      if (sample) return sample;
      await wait(100);
    }
    assert.fail(`${route} 的页面内容或光晕未就绪`);
  };
  for (const [label, route, selector, target, type] of [
    ['关于', 'about', '.ab-reel', 'document', 'visibilitychange'],
    ['五十音', 'learning', '.kana-host', 'window', 'beforeunload']
  ]) {
    await t.test(`退出${label}后不累积 ${type} 监听器`, async () => {
      const samples = [];
      for (let i = 0; i < 8; i++) {
        await visit(route, selector);
        await visit('home', '.hd');
        samples.push(await listeners(target, type));
      }
      t.diagnostic(`${type} ${samples.join('/')}`);
      // 有的模块第一次用到才载入，只加一次监听器，机器忙时会晚一两轮；漏掉的是每轮都涨
      assert.ok(samples.at(-1) <= samples[3], `${label}退出后仍在增加监听器`);
    });
  }
  // 详情的异步请求也会暂时引用页面，直接在常驻滚动容器上数退出后留下的监听器
  const counts = [], scroll = [];
  for (let i = 0; i < 6; i++) {
    counts.push(await visit('game', '.game-detail-content', '.titlebar'));
    counts.push(await visit('library', '#library-results.lib-manage', '.stage-cover'));
    counts.push(await visit('home', '.hd', '.titlebar'));
    scroll.push(await listeners("document.querySelector('#main')", 'scroll'));
  }
  // 只数早期的页面，排除当前页和刚离开的页面上尚未结束的短动画
  await edge.send('HeapProfiler.collectGarbage');
  const retained = await edge.evaluate(`Object.values(pages).map(refs =>
    refs.slice(0, -2).filter(ref => ref.deref()).length)`);
  t.diagnostic(`早期首页和库残留 ${retained.join('/')}，主区滚动监听器 ${scroll.join('/')}`);
  // 两组光晕可以在过渡时共存。快速切回时要复用旧层，等透明度过渡完成后才检查残留
  const glow = await edge.evaluate(`(async () => {
    const { paintGlow } = await import('./grimoire.js');
    const top = document.querySelector('.titlebar > .grimoire-glow');
    const stage = document.querySelector('.stage-cover > .grimoire-glow');
    const settle = async () => Promise.allSettled([top, stage].flatMap(layer =>
      layer.getAnimations().filter(a => a.transitionProperty === 'opacity').map(a => a.finished)));
    await settle();
    const first = top.querySelector('.ember');
    paintGlow('', '.stage-cover > .grimoire-glow');
    const fading = top.contains(first);
    await Promise.resolve();
    paintGlow('');
    await Promise.resolve();
    await settle();
    return { fading, reused: top.contains(first), active: top.querySelectorAll('.ember').length,
      stale: stage.querySelectorAll('.ember').length };
  })()`);
  t.diagnostic(`换层 ${JSON.stringify(glow)}`);
  assert.equal(glow.stale, 0, '淡出后旧层不应残留光斑');
  assert.ok(glow.fading && glow.reused, '旧光斑应保留至淡出完成，途中切回可复用');
  assert.ok(glow.active === 6 && counts.every(n => n === 6), '就绪后当前页应显示完整的一组光晕');
  assert.ok(scroll.at(-1) <= scroll[0], '详情退出后滚动监听器不应随访问次数增加');
  assert.ok(retained.every(n => n <= 1), '早期的首页和库不应随切页成批滞留');
});
