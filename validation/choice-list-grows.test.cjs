// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 (RPG Maker MZ, a cloud run): the options of one question reached the reader one after another, seconds apart. Each new one took
   the translations of the others off the screen, answers on their way were dropped, and the options stood without a translation. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Reader } = require('../services/reader.cjs');
let chromium = null; try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}

const item = (text, i) => ({ text, x0: 580, y0: 208 + 44 * i, x1: 580 + text.length * 26, y1: 234 + 44 * i });
const list = texts => ({ items: texts.map(item), sw: 816, sh: 655 });

test('an option keeps its translation while more options of the question come in; a late answer still counts', { skip: !chromium && 'playwright-core unavailable', timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--window-position=-32000,-32000'] });
  try {
    const page = await browser.newPage({ viewport: { width: 816, height: 655 } });
    await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>window.__sent=[];window.__megulitTranslateRequest=s=>__sent.push(JSON.parse(s));window.__megulitChinese={galLayoutInfo:()=>({clientX:0,clientY:0,clientWidth:816,clientHeight:655}),galPreferences:()=>({}),translationTarget:()=>"zh"};</script></body>');
    await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname, '..', 'web', 'reader', 'modules', 'choice-overlay.js'), 'utf8') });
    const run = (name, ...args) => page.evaluate(([n, a]) => { const b = window.__megulitChinese;
      if (n === 'show') b.choiceOverlay.accept(a[0]); else b.deliverChoiceTranslations(a[0], a[1]);
      return { asks: __sent.filter(m => m.type === 'choiceTranslations').map(m => [m.request, m.items]), shown: [...document.querySelectorAll('.megulit-choice-cn')].filter(n => !n.hidden).map(n => n.textContent) }; }, [name, args]);
    const one = await run('show', list(['ねこさま']));
    const first = one.asks.at(-1);
    assert.deepEqual((await run('answer', first[0], { target: 'zh', rows: [{ text: '猫大人' }] })).shown, ['猫大人']);
    const two = await run('show', list(['ねこさま', '村長先生']));
    assert.deepEqual(two.shown.filter(Boolean), ['猫大人'], 'the first option keeps its translation');
    const second = two.asks.at(-1);
    assert.deepEqual(second[1], ['村長先生'], 'only the new option is asked for');
    await run('show', list(['ねこさま', '村長先生', '店長さん']));
    assert.deepEqual((await run('answer', second[0], { target: 'zh', rows: [{ text: '村长老师' }] })).shown.filter(Boolean), ['猫大人', '村长老师'], 'the answer of the shorter list');
    const third = (await run('show', list(['ねこさま', '村長先生', '店長さん']))).asks.at(-1);
    assert.deepEqual((await run('answer', third[0], { target: 'zh', rows: third[1].map(t => ({ text: { 村長先生: '村长老师', 店長さん: '店长' }[t] })) })).shown, ['猫大人', '村长老师', '店长']);
  } finally { await browser.close(); }
});

test('an answer on its way survives a longer list of the same question, not another question', async () => {
  const pending = [], reader = Object.assign(Object.create(Reader.prototype), {
    gal: { hooks: {} }, visualGeneration: 1, active: () => true, requestOptions: () => ({}), targetLanguage: () => 'zh', localChoice: () => null, recordTranslation() {}, emit() {}, folder: null, preferences: {},
    chainTranslate: (text, options, { current }) => new Promise((resolve, reject) => pending.push(() => (current() ? resolve({ text: 'T' + text, source: 'machine', provider: 'google' }) : reject(Error('Superseded sentence'))))),
  });
  const first = reader.choiceTranslations({ items: ['右'], request: 1 }), second = reader.choiceTranslations({ items: ['右', '左'], request: 2 });
  pending.splice(0).forEach(go => go());
  assert.deepEqual((await first).rows.map(r => r.text), ['T右']);
  assert.deepEqual((await second).rows.map(r => r.text), ['T右', 'T左']);
  const old = reader.choiceTranslations({ items: ['右'], request: 3 }), other = reader.choiceTranslations({ items: ['上'], request: 4 });
  pending.splice(0).forEach(go => go());
  assert.deepEqual((await old).rows, []);
  assert.deepEqual((await other).rows.map(r => r.text), ['T上']);
});
