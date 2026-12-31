/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
/* 2026-12-12 使用教程扩充与互动引导 (owner: 「使用教程还需要加更多更多东西的教程以及互动性 非常重要 好多人都不会用」).
   The tutorial center (web/tutorial-center.js) lists every topic in Chinese, English and Japanese, finds them by what people type
   (「没有字」, 「Anki」), shows each step as a moving picture of the real interface, and on the main window walks the user through the
   real controls (web/tutorial-tour.js): a mask, the lit control and a bubble that waits until the control was used. A 「?」 beside a
   page's controls opens the topic on the step that explains them (web/tutorial-help.js). Progress is kept by the local service in
   data/tutorial-progress.json (services/tutorial-progress.cjs), whose first-time completions are the level system's hook.
   The main window runs in headless Edge with the real local service on a temporary root. Skipped without Edge. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');
const {startEdge, startService, startWeb} = require('./library-views-perf.cjs');
const ROOT = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const web = name => import(pathToFileURL(path.join(ROOT, 'web', name)).href);
const hasEdge = [process.env.MEGULIT_EDGE, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(p => p && fs.existsSync(p));

test('every topic and every word of the tutorial is there in Chinese, English and Japanese, step for step', async () => {
  const C = await web('tutorial-catalog.js');
  assert.ok(C.TOPICS.length >= 35, 'the tutorial covers the questions people ask: ' + C.TOPICS.length);
  for (const group of C.GROUPS) assert.ok(C.TOPICS.some(t => t.group === group), 'a topic in ' + group);
  const keys = Object.keys(C.WORDS.zh).sort();
  for (const l of C.LOCALES) {
    assert.deepEqual(Object.keys(C.WORDS[l]).sort(), keys, l + ' has every interface word');
    assert.deepEqual(Object.keys(C.WORDS[l].groups).sort(), [...C.GROUPS].sort(), l + ' names every group');
  }
  for (const t of C.TOPICS) {
    for (const l of C.LOCALES) {
      const x = C.topicText(t, l);
      assert.equal(t.text[l]?.length, 3, `${t.id} has ${l}`);
      assert.ok(x.title.trim() && x.summary.trim(), `${t.id} ${l} title and summary`);
      assert.equal(x.steps.length, t.steps.length, `${t.id} ${l} has one sentence per step`);
      for (const s of x.steps) assert.ok(s.trim().length > 4, `${t.id} ${l} step text`);
      if (l === 'en') assert.doesNotMatch(x.title + x.summary, /[\u4e00-\u9fff]/, `${t.id}: the English title and summary have no Chinese left`);
    }
    for (const s of t.steps) {
      for (const sel of s.at || []) assert.equal(typeof sel, 'string');
      if (s.text) for (const l of C.LOCALES) assert.ok(s.text[l], `${t.id} control label in ${l}`);
    }
  }
});

test('search finds the topic by what people type: 没有字, Anki, 日志在哪, black screen', async () => {
  const C = await web('tutorial-catalog.js');
  const ids = (q, l = 'zh') => C.searchTopics(q, l).map(t => t.id);
  assert.equal(ids('没有字')[0], 'no-text');
  const anki = ids('Anki');
  assert.ok(anki.slice(0, 4).every(id => C.topicById(id).group === 'anki'), 'Anki lists the Anki topics first: ' + anki.slice(0, 6));
  assert.ok(C.TOPICS.filter(t => t.group === 'anki').every(t => anki.indexOf(t.id) >= 0 && anki.indexOf(t.id) < 7), 'and all of them near the top');
  assert.equal(ids('日志在哪')[0], 'feedback-log');
  assert.equal(ids('black screen', 'en')[0], 'black-screen');
  assert.ok(ids('ａｎｋｉ').includes('anki-connect'), 'full-width letters are found too');
  assert.deepEqual(ids('完全没有这种东西xyz'), []);
});

test('every step shows a picture of the real interface with the thing it points at, not an empty frame', async () => {
  const C = await web('tutorial-catalog.js'), D = await web('tutorial-demo.js');
  for (const t of C.TOPICS) for (const [i, s] of t.steps.entries()) {
    assert.ok(s.demo?.scene, `${t.id} step ${i + 1} has a picture`);
    for (const l of C.LOCALES) {
      const html = D.demoHTML(s.demo, l);
      assert.ok((html.match(/<[a-z]/g) || []).length >= 5, `${t.id} step ${i + 1} draws a scene`);
      if (s.demo.focus && s.demo.focus !== 'key') assert.match(html, new RegExp(`data-d="${s.demo.focus}"`), `${t.id} step ${i + 1} (${l}) has its ${s.demo.focus}`);
    }
  }
});

test('the bubble sits beside the lit control, never over it, and inside the window', async () => {
  const {placeBubble} = await web('tutorial-tour.js');
  const view = {width: 1280, height: 800}, bubble = {width: 360, height: 160};
  const over = (b, t) => !(b.left >= t.left + t.width || b.left + bubble.width <= t.left || b.top >= t.top + t.height || b.top + bubble.height <= t.top);
  const inside = b => b.left >= 12 && b.top >= 12 && b.left + bubble.width <= view.width - 12 && b.top + bubble.height <= view.height - 12;
  for (const t of [{left: 1200, top: 20, width: 40, height: 30}, {left: 600, top: 700, width: 80, height: 40}, {left: 20, top: 380, width: 200, height: 40}, {left: 640, top: 380, width: 34, height: 34}]) {
    const b = placeBubble(t, bubble, view);
    assert.ok(!over(b, t), 'not over the control: ' + JSON.stringify([t, b]));
    assert.ok(inside(b), 'inside the window: ' + JSON.stringify([t, b]));
  }
  assert.equal(placeBubble({left: 600, top: 700, width: 80, height: 40}, bubble, view).side, 'top', 'a control low on the screen gets the bubble above it');
  assert.equal(placeBubble(null, bubble, view).side, 'center', 'a step with no control is in the middle');
  const big = placeBubble({left: 100, top: 60, width: 1080, height: 660}, bubble, view);
  assert.ok(big.side === 'inside' && inside(big), 'a control as large as the window keeps the bubble in its corner, on screen');
});

test('progress: done, taken back, the step, the pages that asked, quiet; a topic counts as learned the first time only, and the file survives damage', () => {
  const P = require('../services/tutorial-progress.cjs');
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-tutorial-'));
  const firsts = [], on = e => firsts.push(e.id);
  P.events.on('first-done', on);
  try {
    assert.deepEqual(P.read(root), {v: 1, done: {}, ever: {}, step: {}, asked: {}, quiet: false});
    assert.equal(P.save(root, {op: 'done', id: 'anki-connect'}).first, true);
    assert.equal(P.save(root, {op: 'done', id: 'anki-connect'}).first, false, 'twice is not twice');
    P.save(root, {op: 'undone', id: 'anki-connect'});
    assert.equal(P.read(root).done['anki-connect'], undefined, '我学会了 can be taken back');
    assert.equal(P.save(root, {op: 'done', id: 'anki-connect'}).first, false, 'learning it again after taking it back is not a first time');
    assert.deepEqual(firsts, ['anki-connect'], 'the level system hears of it once');
    P.save(root, {op: 'step', id: 'calibrate', index: 3});
    P.save(root, {op: 'asked', id: 'novel'});
    P.save(root, {op: 'quiet', value: true});
    for (const bad of [{op: 'done', id: '../x'}, {op: 'step', id: 'kana', index: -1}, {op: 'step', id: 'kana', index: 1.5}, {op: 'nope', id: 'kana'}, null]) P.save(root, bad);
    const s = P.read(root);
    assert.deepEqual({step: s.step, asked: s.asked, quiet: s.quiet, done: Object.keys(s.done)}, {step: {calibrate: 3}, asked: {novel: 1}, quiet: true, done: ['anki-connect']});
    fs.writeFileSync(P.FILE(root), '{not json');
    assert.deepEqual(P.read(root).done, {}, 'a damaged file reads as empty instead of failing');
    assert.equal(fs.existsSync(P.FILE(root) + '.tmp'), false, 'written whole or not at all');
  } finally { P.events.off('first-done', on); fs.rmSync(root, {recursive: true, force: true}); }
});

test('the main window: the spotlight lights the real control and waits for it, goes on into the dialog it opened, back and skip work over that dialog; a 「?」 opens its topic on its step; 我学会了 is kept', {skip: !hasEdge && 'Edge not installed', timeout: 240000}, async () => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-tutorial-main-'));
  fs.mkdirSync(path.join(root, 'data'), {recursive: true});
  let service, server, cdp;
  try {
    service = startService(root); server = await startWeb(service); cdp = await startEdge(path.join(root, 'edge'));
    await cdp.send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 800, deviceScaleFactor: 1, mobile: false});
    await openAppPage(cdp, 'home', `http://127.0.0.1:${server.address().port}/#%7B%7D`);
    let ok = false; for (let i = 0; i < 120 && !ok; i++) { await sleep(250); ok = await cdp.evaluate('!!document.querySelector("[data-top-guide]")').catch(() => false); }
    assert.ok(ok, 'main window with its top bar'); await sleep(1500);
    const closeAll = async () => { for (let i = 0; i < 3; i++) { await cdp.evaluate(`(()=>{document.querySelectorAll('dialog[open]').forEach(d=>d.close());document.querySelector('.tut-ask')?.remove();return 1;})()`); await sleep(400); } };
    await closeAll();
    const tour = () => cdp.evaluate(`import('/tutorial-tour.js').then(T=>JSON.stringify(T.tourState()))`).then(JSON.parse);
    const rect = sel => cdp.evaluate(`(e=>e?JSON.stringify(e.getBoundingClientRect()):'null')(document.querySelector(${JSON.stringify(sel)}))`).then(JSON.parse);
    /* a real pointer click, as the user's: a modal dialog's inert outside and the tour's own handling both take part */
    const click = async r => { const x = r.left + r.width / 2, y = r.top + r.height / 2;
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp.send('Input.dispatchMouseEvent', {type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1}); };
    const until = async (fn, what) => { let v; for (let i = 0; i < 40; i++) { v = await fn(); if (v) return v; await sleep(150); } assert.fail(what); };

    /* A page slides in over its first moments: a control measured on the way is no longer there when the click arrives. Its place
       counts once nothing it sits in is still moving, two looks agree and the pointer would hit it. */
    const settled = async (selector, what) => {
      const read = () => cdp.evaluate(`(() => {
        const control = document.querySelector(${JSON.stringify(selector)});
        if (!control) return null;
        if (document.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity && a.effect?.target?.contains(control))) return null;
        const r = control.getBoundingClientRect();
        return r.width && control.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) ? JSON.stringify(r) : null;
      })()`);
      let last = await read();
      return JSON.parse(await until(async () => { const now = await read(), same = now && now === last; last = now; return same && now; }, what));
    };

    /* 教程 → 添加本地游戏 → 带我做一遍 */
    await cdp.evaluate(`document.querySelector('[data-top-guide]').click()`); await sleep(900);
    await cdp.evaluate(`document.querySelector('dialog[open] .tut-card[data-topic="add-local"]').click()`); await sleep(500);
    await cdp.evaluate(`document.querySelector('dialog[open] [data-tut-start]').click()`);
    /* Two identical samples can both precede the first transition frame. Read the
       control and spotlight together, after the library entrance and bubble move.
       The ring's glow loops forever, only its geometry transitions need to end. */
    const still = async (selector, action = '') => {
      const read = () => cdp.evaluate(`import('/tutorial-tour.js').then(T => {
        const state = T.tourState(), control = document.querySelector(${JSON.stringify(selector)});
        if (!state?.target?.width || !control || control.closest('.lm-entering')) return null;
        const bubble = document.querySelector('.tut-bubble'), ring = document.querySelector('.tut-ring');
        if (bubble.getAnimations().length || ring.getAnimations().some(a => a instanceof CSSTransition)) return null;
        const box = control.getBoundingClientRect();
        if (!box.width || !box.height) return null;
        const sample = {...state, control: box.toJSON()};
        const action = ${JSON.stringify(action)};
        if (!action) return sample;
        const button = bubble.querySelector('[data-tut="' + action + '"]');
        if (!button || button.hidden || button.disabled) return null;
        const r = button.getBoundingClientRect();
        if (!r.width || !r.height) return null;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        // Over the modal dialog the bubble is inert. The document handles prev by coordinates.
        if (!button.contains(hit) && !(action === 'prev' && hit?.closest('dialog:modal')?.contains(control))) return null;
        return {...sample, button: r.toJSON()};
      })`);
      let a = await read();
      for (let i = 0; i < 20; i++) {
        await sleep(250);
        const b = await read();
        if (a?.target && JSON.stringify(a) === JSON.stringify(b)) return b;
        a = b;
      }
      assert.fail('the tour did not settle before the click');
    };
    await until(async () => (await tour())?.target, 'the tour lights a control');
    const addSelector = '.lm-statusbar [data-add]';
    let s = await still(addSelector);
    assert.equal(await cdp.evaluate(`document.querySelectorAll('dialog[open]').length`), 0, 'the tutorial window steps aside');
    const add = s.control;
    assert.equal(s.topic, 'add-local'); assert.equal(s.step, 0); assert.equal(s.waiting, true, 'it waits for the user to click');
    assert.deepEqual([s.target.left, s.target.top, s.target.width, s.target.height], [add.left, add.top, add.width, add.height], 'the lit control is the real ＋ of the library');
    assert.ok(s.hole.left <= add.left && s.hole.top <= add.top && s.hole.left + s.hole.width >= add.right && s.hole.top + s.hole.height >= add.bottom, 'the hole in the mask is around it');
    assert.ok(s.bubble.left >= add.right || s.bubble.left + s.bubble.width <= add.left || s.bubble.top >= add.bottom || s.bubble.top + s.bubble.height <= add.top, 'the bubble is beside it, not over it');
    assert.match(s.text, /＋/);
    assert.equal(await cdp.evaluate(`(r=>document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('.lm-statusbar [data-add]')?1:0)(document.querySelector('.lm-statusbar [data-add]').getBoundingClientRect())`), 1, 'the lit control takes the click');
    await cdp.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`); await sleep(300);
    assert.equal((await tour()).step, 0, 'a step that asks for a click does not go on by itself');
    await click(add);
    await until(() => rect('.lm-menu [data-menu="game"]'), '新版作品库打开添加菜单');
    s = await still('.lm-menu [data-menu="game"]');
    const item = s.control;
    assert.equal(s.step, 0, '展开菜单不跳到下一步');
    assert.deepEqual([s.target.left, s.target.top], [item.left, item.top], '引导随菜单移到添加游戏');
    await click(item);
    s = await still('dialog:modal #pick-exe', 'prev');
    assert.equal(s.step, 1, 'the click goes on to the add-game dialog');
    const pick = s.control;
    assert.deepEqual([s.target.left, s.target.top], [pick.left, pick.top], 'the next step lights 选择游戏程序 inside it');
    await click(s.button);
    s = await until(async () => { const x = await tour(); return x?.step === 0 && x.target ? x : null; }, '上一步 over the modal dialog goes back');
    assert.equal(await cdp.evaluate(`document.querySelectorAll('dialog[open]').length`), 0, 'back on the library, the dialog it opened is closed');
    /* ＋ and the menu item clicked before the tour has looked again (a quick hand, a busy machine): the step still counts as done */
    await still(addSelector);
    await cdp.evaluate(`(()=>{document.querySelector('.lm-statusbar [data-add]').click();document.querySelector('.lm-menu [data-menu="game"]').click();return 1;})()`);
    await until(async () => (await tour())?.step === 1, '连点 ＋ 和「添加游戏」，引导跟到添加游戏窗口');
    await click((await still('dialog:modal #pick-exe', 'prev')).button);
    await until(async () => { const x = await tour(); return x?.step === 0 && x.target; }, '上一步 goes back again');
    await click((await still(addSelector, 'skip')).button);
    await until(async () => (await tour()) === null, '跳过 ends the tour');
    assert.equal(await cdp.evaluate(`(t=>!t||!t.matches(':popover-open'))(document.querySelector('.tut-tour'))`), true, 'nothing of it stays on screen');

    /* a 「?」 beside a settings page title opens that page's topic, and a learning tab's on that tab's topic */
    await cdp.evaluate(`window.__megulitGo('settings')`); await sleep(1500); await closeAll();
    await cdp.evaluate(`document.querySelector('[data-section="translation"]').click()`);
    const help = await settled('main .sc-page-title .tut-help', 'settings 翻译 has its 「?」');
    assert.equal(await cdp.evaluate(`document.querySelector('main .sc-page-title .tut-help').dataset.tutHelp`), 'cloud-translate:0');
    await click(help);
    const opened = () => cdp.evaluate(`(()=>{const c=document.querySelector('dialog[open] .tut-center');if(!c||c.dataset.view!=='topic')return null;const cur=c.querySelector('[data-tut-step][aria-current="step"],[data-tut-step][aria-current="true"]');return JSON.stringify({topic:c.dataset.topic,step:cur?.dataset.tutStep,title:c.querySelector('[data-tut-topic] h3')?.textContent})})()`).then(x => x && JSON.parse(x));
    let o = await until(opened, 'the 「?」 opens the tutorial on a topic');
    assert.equal(o.topic, 'cloud-translate'); assert.equal(o.step, '0'); assert.match(o.title, /翻译/);
    await closeAll();
    await cdp.evaluate(`window.__megulitGo('learning','grammar')`); await sleep(1200);
    /* the first visit to 学习 asks for the level and the goal first */
    for (let i = 0; i < 4; i++) { await cdp.evaluate(`(()=>{document.querySelector('.lv-backdrop:not(.out) [data-lv-later],.lv-backdrop:not(.out) [data-lg-later]')?.click();return 1;})()`); await sleep(600); }
    const tabHelp = await settled('main .tabs .tut-help', 'the learning tabs have their 「?」');
    assert.equal(await cdp.evaluate(`document.querySelector('main .tabs .tut-help').dataset.tutHelp`), 'grammar:0', 'the 「?」 follows the open tab');
    await click(tabHelp);
    o = await until(opened, 'the learning 「?」 opens its topic'); assert.equal(o.topic, 'grammar');

    /* 我学会了: kept by the service, shown in the progress line, and the first time raises the level system's event once */
    await cdp.evaluate(`(()=>{window.__done=[];addEventListener('megulit-tutorial-done',e=>window.__done.push(e.detail));return 1;})()`);
    for (let i = 0; i < 3; i++) { await cdp.evaluate(`document.querySelector('dialog[open] [data-tut-learned]').click()`); await sleep(500); }
    const file = path.join(root, 'data', 'tutorial-progress.json');
    const saved = await until(() => { try { const x = JSON.parse(fs.readFileSync(file, 'utf8')); return x.done?.grammar ? x : null; } catch { return null; } }, 'learned, taken back and learned again is saved');
    assert.ok(saved.ever.grammar > 0);
    /* the file is written before the answer reaches the page, and the event waits for the answer (web/tutorial-state.js) */
    await until(() => cdp.evaluate(`window.__done.length>0`), 'the first-time event comes with the service\'s answer'); await sleep(500);
    assert.equal(await cdp.evaluate(`JSON.stringify(window.__done.map(d=>[d.id,d.first]))`), JSON.stringify([['grammar', true]]), 'the first-time event once, not again after taking it back');
    assert.match(await cdp.evaluate(`document.querySelector('dialog[open] [data-tut-progress]').textContent`), /已学会\s*1\s*\//);
    await closeAll();
    await cdp.evaluate(`document.querySelector('[data-top-guide]').click()`); await sleep(900);
    assert.equal(await cdp.evaluate(`document.querySelector('dialog[open] .tut-card[data-topic="grammar"]').hasAttribute('data-done')`), true, 'opened again, the topic shows as learned');
  } finally { await cdp?.stop(); server?.close(); await service?.stop(); await sleep(400); try { fs.rmSync(root, {recursive: true, force: true}); } catch {} }
});
