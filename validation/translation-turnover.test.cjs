// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
let chromium;
try { ({chromium} = require('./helpers/playwright.cjs')); } catch {}

const first = '今日は月曜日です。', second = '駅まで走ろう。';
async function reader(t, browser) {
  const page = await browser.newPage();
  t.after(() => page.close());
  await page.route('http://megulit.test/', route => route.fulfill({contentType:'text/html',body:
    '<!doctype html><meta charset="utf-8"><div class="sentence-window"><div class="sentence-text"></div></div>'}));
  await page.goto('http://megulit.test/');
  await page.clock.install({time:new Date('2026-12-15T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-12-15T00:01:00Z'));
  await page.evaluate(() => {
    window.sent = [];
    window.__megulitTranslateRequest = value => {
      const m = JSON.parse(value);
      if (m.id && m.text) window.sent.push(m);
    };
  });
  await page.addScriptTag({path:path.join(__dirname,'../web/reader/modules/inject.js')});
  await page.evaluate(() => { window.__megulitChinese.quietTranslation = true; });
  // Change only the original, as a real page turn does. Calling refresh()
  // would already cancel the request that this regression needs in flight.
  return {
    show: text => page.evaluate(t => { document.querySelector('.sentence-text').textContent = t; }, text),
    wait: ms => page.clock.runFor(ms),
    requests: () => page.evaluate(() => window.sent),
    output: () => page.evaluate(() => document.querySelector('.megulit-cn-output')?.textContent || ''),
    answer: (request, text, error = false) => page.evaluate(({id,text,error}) =>
      window.__megulitChinese.deliver(id,text,error,'旧请求失败'), {id:request.id,text,error}),
    fill: (source,text) => page.evaluate(([s,t]) => window.__megulitChinese.deliverBackfill(s,t,'guard'), [source,text]),
  };
}

test('ordinary translations follow the visible sentence during the request debounce', {skip: !chromium && 'no playwright-core'}, async t => {
  const browser = await chromium.launch({channel:'msedge',headless:true});
  t.after(() => browser.close());
  for (const error of [false,true]) await t.test('a late '+(error?'error':'answer')+' cannot appear under the next line', async t => {
    const r = await reader(t,browser);
    await r.show(first); await r.wait(220);
    const [old] = await r.requests();
    await r.show(second); await r.wait(219);
    await r.answer(old,'今天是星期一。',error);
    assert.equal(await r.output(),'');
    assert.equal((await r.requests()).length,1);
    await r.wait(1);
    const next = (await r.requests())[1];
    assert.equal(next.text,second);
    await r.answer(next,'跑到车站吧。');
    assert.equal(await r.output(),'跑到车站吧。');
  });
  await t.test('returning to the first line before a request for the middle line still gets a translation', async t => {
    const r = await reader(t,browser);
    await r.show(first); await r.wait(220);
    const [old] = await r.requests();
    await r.answer(old,'星期一。');
    await r.show(second); await r.wait(50);
    await r.show(first); await r.wait(220);
    const requests = await r.requests();
    assert.deepEqual(requests.map(m=>m.text),[first,first]);
    await r.answer(requests[1],'今天是星期一。');
    await r.answer(old,'星期一。');
    assert.equal(await r.output(),'今天是星期一。');
  });
  await t.test('a different line immediately clears a displayed translation', async t => {
    const r = await reader(t,browser);
    await r.show(first); await r.wait(220);
    await r.answer((await r.requests())[0],'今天是星期一。');
    assert.equal(await r.output(),'今天是星期一。');
    await r.show(second);
    assert.equal(await r.output(),'');
  });
  await t.test('returning to a growing line renews its request while keeping the translated prefix', async t => {
    const r = await reader(t,browser);
    await r.show('今日は'); await r.wait(220);
    await r.answer((await r.requests())[0],'今天');
    await r.show(first); await r.wait(220);
    const old = (await r.requests())[1];
    await r.show(first+'行こう。'); await r.wait(50);
    await r.show(first); await r.wait(220);
    await r.answer(old,'旧译文');
    assert.equal(await r.output(),'今天');
    const requests = await r.requests();
    assert.deepEqual(requests.map(m=>m.text),['今日は',first,first]);
    await r.answer(requests[2],'今天是星期一。');
    assert.equal(await r.output(),'今天是星期一。');
  });
  await t.test('a cleared source cannot keep or regain its translation', async t => {
    const r = await reader(t,browser);
    await r.show(first); await r.wait(220);
    const [old] = await r.requests();
    await r.answer(old,'星期一。');
    await r.show('');
    assert.equal(await r.output(),'');
    await r.fill(first,'旧译文');
    await r.wait(300);
    assert.equal(await r.output(),'');
    await r.show(first); await r.wait(220);
    assert.equal((await r.requests()).length,2);
  });
  await t.test('a late failure for a translated prefix cannot replace it while it grows', async t => {
    const r = await reader(t,browser);
    await r.show('今日は'); await r.wait(220);
    const [old] = await r.requests();
    await r.fill('今日は','今天');
    await r.show(first); await r.wait(50);
    await r.answer(old,'',true);
    assert.equal(await r.output(),'今天');
  });
  await t.test('a growing line keeps a ready translation and a current backfill is still accepted', async t => {
    const r = await reader(t,browser);
    await r.show('今日は'); await r.wait(220);
    await r.answer((await r.requests())[0],'今天');
    await r.show(first); await r.wait(220);
    assert.equal(await r.output(),'今天');
    await r.answer((await r.requests())[1],'今天是星期一。');
    assert.equal(await r.output(),'今天是星期一。');
    await r.show(second); await r.wait(40);
    await r.fill(second,'跑到车站吧。');
    await r.wait(220);
    assert.equal(await r.output(),'跑到车站吧。');
    assert.equal((await r.requests()).length,2);
  });
});
