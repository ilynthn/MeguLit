// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Exercise the real web/reader/modules/gal.js menu in Edge. A timer in the reader's
// activity registry keeps every listener in the detached dialog alive, even while paused.
const test = require('node:test');
const assert = require('node:assert/strict');
const {withReader, hasEdge, waitFor} = require('./helpers/altt-reader.cjs');
const {setTimeout:wait} = require('node:timers/promises');

test('反复开关 Alt+T 不保留旧表单的计时器和监听器', {skip:!hasEdge && !process.env.CI, timeout:90000}, async t => {
  await withReader(async (cdp,load) => {
    await load();
    await cdp.evaluate(`(() => {
      window.__megulitReaderIntervals.setBound(true);
      window.closedMenus = [];
      const post = window.__megulitTranslateRequest;
      window.__megulitTranslateRequest = raw => {
        const message = JSON.parse(raw);
        if (message.type === 'galMenu') window.menuHidden = !message.open;
        return post(raw);
      };
    })()`);
    async function cycle() {
      await cdp.evaluate('window.__megulitChinese.toggleGalMenu()');
      await waitFor(cdp,"!!document.querySelector('.megulit-cn-dialog[open] [name=galScanAuto]')");
      await cdp.evaluate("window.closedMenus.push(new WeakRef(document.querySelector('.megulit-cn-dialog[open]')))");
      await wait(220);
      await cdp.evaluate('window.__megulitChinese.toggleGalMenu()');
      // Include the final galMenu close notification in each cycle.
      await waitFor(cdp,"window.menuHidden && !document.querySelector('.megulit-cn-dialog')");
    }
    async function counts() {
      await cdp.send('HeapProfiler.collectGarbage');
      const {jsEventListeners} = await cdp.send('Memory.getDOMCounters');
      const jobs = await cdp.evaluate('window.__megulitReaderIntervals.count');
      const retained = await cdp.evaluate('window.closedMenus.filter(ref => ref.deref()).length');
      return {jobs,jsEventListeners,retained};
    }
    await cycle();
    await cycle();
    const warm = await counts();
    for (let i=0; i<8; i++) await cycle();
    const final = await counts();
    t.diagnostic(JSON.stringify({warm,final}));
    assert.equal(final.jobs,warm.jobs,'每次开关都必须释放轮询任务');
    // One-time style and image loads may vary. A single leaked menu retains >400 listeners.
    assert.ok(final.jsEventListeners <= warm.jsEventListeners + 10, '离开的菜单仍持有监听器');
    assert.equal(final.retained,0,'关闭的设置弹框必须能够被回收');
  });
});

test('自动扫描在打开、同步设置和手动修改后立即禁用或启用四个范围框', {skip:!hasEdge && !process.env.CI, timeout:60000}, async () => {
  await withReader(async (cdp,load) => {
    await load();
    await cdp.evaluate("window.__megulitChinese.applyGalPreferences({scanAuto:true});window.__megulitChinese.openSettings()");
    await waitFor(cdp,"!!document.querySelector('.megulit-cn-dialog[open] [name=galScanAuto]')");
    const states = await cdp.evaluate(`(() => {
      const field = name => document.querySelector('.megulit-cn-dialog[open] [name=galScan'+name+']');
      const bounds = () => ['X','Y','Width','Height'].map(name => field(name).disabled);
      const initial = bounds();
      window.__megulitChinese.applyGalPreferences({scanAuto:false});
      const synced = bounds();
      field('Auto').checked = true;
      field('Auto').dispatchEvent(new Event('change', {bubbles:true}));
      return [initial,synced,bounds()];
    })()`);
    assert.deepEqual(states,[true,false,true].map(value => Array(4).fill(value)));
  });
});
