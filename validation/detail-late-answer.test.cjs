// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品详情的回答晚于页面的 12 秒限时才到（服务或窗口停住过：冷机、休眠醒来、忙的 CI 机器）。限时一到照旧说一声，那份回答到了就画出来，
   不重问；这期间换了作品，迟到的回答不盖住新的。真实的服务和 web/ 在无头 Edge 里。页面里的 12 秒定时器由测试手动触发，不用真等。
   2026-12-25：library-route-latency 在 CI 上等满 90 秒没有详情，让服务或窗口停 14 秒复现出来的就是这个。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { hasEdge, waitFor } = require('./helpers/altt-reader.cjs');
const { startWeb, startEdge, startService } = require('./library-views-perf.cjs');
const { startupNoticeVersion } = require('../tools/bench/release.cjs');

const QUIET = /^(seed_|game_enrich|game_developer|game_reviews|review_|reviews_|detail_banner|first_player|cn_version_guide|jp_fetch|text_source|remote_|launch|anki_|relay|account|profile_|community|online)/;
const TITLE = id => `document.querySelector('.lm-detail[data-id=${id}] .dh-title')`;

test('详情的回答过了限时才到，页面照样画出来，也不盖住后来打开的作品', { skip:!hasEdge && !process.env.CI, timeout:240000 }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'detail-late-'));
  const db = require('../services/store.cjs').openStore(dir);
  try { for (const id of ['game-a', 'game-b', 'game-c']) db.prepare('INSERT INTO games(id,title,original) VALUES(?,?,?)').run(id, id, 1); } finally { db.close(); }
  const service = startService(dir), calls = [], held = new Map();
  /* the answer to this work's detail waits until the test lets it go */
  const hold = id => { const gate = Promise.withResolvers(); held.set(id, gate); return gate; };
  let server, edge;
  t.after(async () => {
    for (const gate of held.values()) gate.resolve();
    await edge?.stop(); server?.close(); await service.stop();
    await fs.promises.rm(dir, { recursive:true, force:true, maxRetries:10, retryDelay:150 });
  });
  server = await startWeb({ call:async request => {
    if (request.action === 'game_detail') { calls.push(request.id); await held.get(request.id)?.promise; }
    if (request.action === 'library_scan') throw Error('NO_STARTUP_SCAN');
    return QUIET.test(request.action) ? null : service.call(request);
  } });
  edge = await startEdge(path.join(dir, 'edge'));
  const notice = startupNoticeVersion(fs.readFileSync(path.join(__dirname, '../web/about.js'), 'utf8'));
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source:`
    localStorage.setItem('megulit.startupNoticeOff', ${JSON.stringify(notice)});
    localStorage.setItem('megulit-library-view', 'manage');
    { const real = window.setTimeout, limits = [];
      window.setTimeout = (fn, ms, ...rest) => { const id = real(fn, ms, ...rest); if (ms === 12000) limits.push([id, fn]); return id; };
      window.passLimit = () => { for (const [id, fn] of limits.splice(0)) { clearTimeout(id); fn(); } }; }
  ` });
  await openAppPage(edge, 'home', 'http://127.0.0.1:' + server.address().port + '/');
  const until = expr => waitFor(edge, expr, process.env.CI ? 90000 : 15000);
  const asked = async id => { while (!calls.includes(id)) await new Promise(resolve => setTimeout(resolve, 20)); };
  const click = async id => { const button = `document.querySelector('.lm-side [data-open-game=${id}]')`; await until('!!' + button); await edge.evaluate(button + '.click()'); await asked(id); };
  const says = selector => `document.querySelector('${selector}')?.textContent.includes('SERVICE_TIMEOUT')`;
  await edge.evaluate("window.__megulitTest.navigate('library')");

  await t.test('右栏：限时一到说一声，同一份回答到了就画', async () => {
    const late = hold('game-a');
    await click('game-a');
    await edge.evaluate('passLimit()');
    await until(says('.lm-detail[data-id=game-a]'));
    late.resolve();
    await until('!!' + TITLE('game-a'));
    assert.deepEqual(calls, ['game-a'], '没有重问');
    assert.equal(await edge.evaluate(says('.lm-detail')), false);
  });
  await t.test('等的时候换了作品，迟到的回答不盖住新的', async () => {
    const late = hold('game-b');
    await click('game-b');
    await edge.evaluate('passLimit()');
    await until(says('.lm-detail[data-id=game-b]'));
    await click('game-c');
    await until('!!' + TITLE('game-c'));
    await edge.evaluate("window.kept = document.querySelector('.lm-detail'); void 0");
    late.resolve();
    /* the page has had b's answer once a later request is answered */
    await edge.evaluate("window.__MEGULIT_TEST_TRANSPORT__('service', { request:{ action:'home' } }).then(() => 1)");
    assert.equal(await edge.evaluate(`kept.isConnected && ${TITLE('game-c')}.textContent.includes('game-c')`), true);
  });
  await t.test('独立的作品页：说载入失败、给重试，回答到了自己画出来', async () => {
    const first = await edge.evaluate("window.__MEGULIT_TEST_TRANSPORT__('service', { request:{ action:'home' } }).then(home => home.games[0].id)");
    const late = hold(first); calls.length = 0;
    await edge.evaluate("void window.__megulitTest.navigate('game')");
    await asked(first);
    await edge.evaluate('passLimit()');
    await until("!!document.querySelector('#retry')");
    late.resolve();
    await until("!!document.querySelector('#main .dh-title') && !document.querySelector('#retry')");
    assert.deepEqual(calls, [first]);
  });
});
