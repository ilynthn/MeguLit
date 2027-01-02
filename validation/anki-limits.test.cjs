// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 背词页上每天的量和记忆曲线（web/anki-decks.js）：数字只写进改的时候看着的那几副，碰到没勾的先写明、等用户动手。
   不开浏览器：页面是下面这个只认 data-* 的替身，Anki 的回答也是假的。真页面在 anki-review-deck-tree.test.cjs。 */
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url');

/* 一个元素：选择器问到什么就给一个，同一个选择器总是同一个；带 [data-x] 的从写进去的 HTML 里找 */
class Element {
  constructor(data = {}) { Object.assign(this, { dataset: data, attributes: {}, found: new Map(), lists: new Map(), html: '', style: { setProperty() {} }, hidden: false, disabled: false, value: '', max: '99999', textContent: '', childElementCount: 0, clientWidth: 1200 }); this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  set innerHTML(html) { this.html = html; this.found.clear(); this.lists.clear(); }
  get innerHTML() { return this.html; }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelector(query) { if (!this.found.has(query)) this.found.set(query, new Element()); return this.found.get(query); }
  querySelectorAll(query) {
    const name = /^\[data-([\w-]+)(?:=(\w+))?\]$/.exec(query); if (!name) return [];
    if (!this.lists.has(query)) this.lists.set(query, [...this.html.matchAll(/<[a-z]+ [^>]*>/g)].map(([tag]) => Object.fromEntries([...tag.matchAll(/data-([\w-]+)="([^"]*)"/g)].map(one => [one[1], one[2]]))).filter(data => name[1] in data && (!name[2] || data[name[1]] === name[2])).map(data => new Element(data)));
    return this.lists.get(query);
  }
  append() {} closest() { return this; }
}
const tick = ms => new Promise(done => setTimeout(done, ms));
const PRESET = { A: { deck: 'A', presetId: 1, preset: '甲', newPerDay: 10, revPerDay: 200 }, B: { deck: 'B', presetId: 2, preset: '乙', newPerDay: 5, revPerDay: 100 } };

async function page(t, { stored = {}, presets = PRESET, others = {}, decks = ['A', 'B', 'C'], curve = { available: false }, slow = {} } = {}) {
  const kept = new Map(Object.entries(stored)), calls = [], limits = structuredClone(presets);
  Object.assign(globalThis, { localStorage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) }, document: { activeElement: null }, matchMedia: () => ({ matches: true }), requestAnimationFrame: run => run() });
  const { drawDeckList } = await import(pathToFileURL(path.join(__dirname, '..', 'web', 'anki-decks.js')));
  const counts = Object.fromEntries(decks.map(deck => [deck, { due: 5, new: 5, total: 9 }]));
  const status = { connected: true, decks, counts, defaultDeck: decks[0], mix: { decks: [], due: 0, new: 0 } }, view = { open: new Set(), query: '', places: {}, failed: error => calls.push(['failed', error.message]) };
  const api = async (action, request = {}) => {
    calls.push([action, structuredClone(request)]);
    const wait = slow[action]; if (wait) await tick(wait);
    if (action === 'anki_outlook') return { decks: request.decks, days: [0, 0, 0, 0, 0, 0], today: 90, limits: request.decks.filter(deck => limits[deck]).map(deck => ({ ...limits[deck], others: others[deck] || [] })) };
    if (action === 'anki_deck_limits') return Object.assign(limits[request.deck], { newPerDay: request.newPerDay, revPerDay: request.revPerDay });
    if (action === 'anki_mix') return { decks: request.decks, due: request.decks.length, new: 0 };
    if (action === 'anki_status') return { ...status, mix: { decks: [], due: 99, new: 99 } };
    if (action === 'anki_curve') return curve;
    if (action === 'anki_curve_set') return { available: true, on: request.on, live: true };
    return {};
  };
  const host = new Element(), started = [], draw = () => drawDeckList(host, { api, esc: String, locale: 'zh', status, view, start: request => started.push(request), changed() {} });
  draw(); await tick(20);
  const box = () => host.querySelector('[data-pace-box]');
  return { host, view, limits, started, calls, draw, box, press: data => host.onclick({ target: new Element(data) }), type: (key, value) => { const input = box().querySelector(`[data-${key}]`); input.value = value; input.onchange(); },
    said: () => [...box().querySelector('.ad-saved').innerHTML.matchAll(/<span>(.*?)<\/span>/g)].map(one => one[1]), wrote: () => calls.filter(([action]) => action === 'anki_deck_limits').map(([, one]) => [one.deck, one.newPerDay, one.revPerDay]), did: action => calls.filter(one => one[0] === action).length };
}
const PACE = 'megulit-anki-pace';

test('改完数字马上勾别的牌组：写进的是改的那副，新勾的那副不变', async t => {
  const one = await page(t); assert.equal(one.view.picks.size, 0);
  one.press({ pick: 'A' }); await tick(20);
  one.type('new', 40); one.press({ pick: 'A' }); one.press({ pick: 'B' }); await tick(700);
  assert.deepEqual(one.wrote(), [['A', 40, 200]]); assert.deepEqual([one.limits.A.newPerDay, one.limits.B.newPerDay], [40, 5]);
  /* 新那副还没问到时，旧数字改不动 */
  const late = await page(t, { slow: { anki_outlook: 60 } }); await tick(80);
  late.press({ pick: 'B' }); late.press({ step: 'new', d: '1' }); await tick(700);
  assert.deepEqual(late.wrote(), []);
});

test('改完数字马上重画、马上开始背：都先存好', async t => {
  const one = await page(t); one.type('new', 40); one.draw(); await tick(40);
  assert.deepEqual(one.wrote(), [['A', 40, 200]]);
  const two = await page(t); two.type('rev', 90); await two.host.querySelector('[data-start]').onclick({});
  assert.deepEqual([two.wrote(), two.started], [[['A', 10, 90]], [{ deck: 'A' }]]);
});

test('没勾的牌组用着同一份选项：改之前就写明是谁；新的一天不自己写，用户动手才写', async t => {
  const stored = { [PACE]: JSON.stringify({ A: { mode: 'even', own: 10, wrote: 10 } }) };
  const alone = await page(t, { stored }); await tick(600); assert.deepEqual(alone.wrote(), [['A', 30, 200]], '只有自己用的照旧跟着当天的量');
  const shared = await page(t, { stored, others: { A: ['B', 'C'] } });
  assert.deepEqual(shared.said(), ['「B」等 2 副也会一起变']); await tick(600); assert.deepEqual(shared.wrote(), []);
  shared.press({ do: 'pace', value: 'even' }); await tick(600); assert.deepEqual(shared.wrote(), [['A', 30, 200]]);
  assert.deepEqual(shared.said(), ['已保存到 Anki', '「B」等 2 副也会一起变']);
  assert.deepEqual((await page(t, { others: { A: ['B'] } })).said(), ['「B」也会一起变']);
});

test('一起勾的几副原来的数不一样：改总数不抹平，调下去再调回来也还在', async t => {
  const one = await page(t); one.press({ pick: 'A' }); await tick(20); one.press({ pick: 'B' }); await tick(20);
  const now = () => [one.limits.A.newPerDay, one.limits.B.newPerDay, one.limits.A.revPerDay, one.limits.B.revPerDay];
  one.press({ step: 'new', d: '1' }); await tick(600); assert.deepEqual(now(), [15, 5, 200, 100]);
  one.press({ do: 'pace', value: 'none' }); await tick(600); assert.deepEqual(now(), [0, 0, 200, 100]);
  one.press({ pick: 'C' }); await tick(20); one.press({ pick: 'C' }); await tick(20);
  one.press({ do: 'pace', value: 'own' }); await tick(600); assert.deepEqual(now(), [15, 5, 200, 100]);
  one.type('rev', 50); await tick(600); one.type('rev', 300); await tick(600); assert.deepEqual(now(), [15, 5, 300, 100]);
});

test('没存进去就退回 Anki 里的数；存的时候又勾了别的，张数听新勾的', async t => {
  const one = await page(t); one.limits.A = null; one.type('new', 40); await tick(600);
  assert.equal(one.did('failed'), 1); assert.equal(one.box().querySelector('[data-new]').value, 10);
  const two = await page(t, { slow: { anki_status: 80 } }); two.type('new', 40); await tick(530); two.press({ pick: 'B' }); await tick(150);
  assert.deepEqual(two.view.total, { decks: ['B'], due: 1, new: 0 });
});

test('没点「好」直接开始背：照旧背，记忆曲线不打开；连点「好」只发一次', async t => {
  const one = await page(t, { curve: { available: true, on: true, ask: true }, slow: { anki_curve_set: 30 } });
  await one.host.querySelector('[data-start]').onclick({}); await tick(40);
  assert.deepEqual([one.started, one.did('anki_curve_set')], [[{ deck: 'A' }], 0]);
  one.press({ do: 'curve-ok' }); one.press({ do: 'curve-ok' }); await tick(60); assert.equal(one.did('anki_curve_set'), 1);
});

test('关掉以后，之前问的那次晚到了也不把开关画回去', async t => {
  const one = await page(t, { curve: { available: true, on: true, live: true }, slow: { anki_curve: 80 } });
  one.view.curve = { available: true, on: true, live: true }; one.press({ do: 'curve' }); await tick(120);
  assert.equal(one.view.curve.on, false);
});

test('推荐卡组连点两下只发一次；登录那一行晚到的旧回答不算', async () => {
  const click = host => data => host.listener({ target: new Element(data) }), make = () => Object.assign(new Element(), { isConnected: true, contains: () => false, addEventListener(_, run) { this.listener = run; }, ownerDocument: { addEventListener() {}, removeEventListener() {} } });
  globalThis.document = { activeElement: null, addEventListener() {}, removeEventListener() {} }; globalThis.window ??= { addEventListener() {}, removeEventListener() {} };
  const { mountRecommended } = await import('../web/recommended-decks.js'), { mountAccount } = await import('../web/anki-account.js');
  const host = make(), sent = []; let mounted;
  const api = async (action, request) => { sent.push([action, request]); await tick(20); return action === 'anki_deck_add' ? { id: request.id, phase: 'error', error: 'DECK_DOWNLOAD_FAILED' } : { languages: [], job: {} }; };
  mounted = mountRecommended(host, { api, invoke: async () => null, esc: String, locale: 'zh', page: make(), openAnki() {}, onAdded() {}, start() {}, decks: () => [], first: () => null });
  const press = click(host); press({ do: 'add', value: 'x' }); press({ do: 'add', value: 'y' }); await tick(60); mounted.stop();
  assert.deepEqual(sent.filter(([action]) => action === 'anki_deck_add').map(([, one]) => one.id), ['x']);

  const line = make(), answers = [[60, 'Anna', 1], [5, 'Ben', 2]], account = mountAccount(line, { api: async () => { const [wait, profile, at] = answers.shift(); await tick(wait); return { connected: true, profiles: ['Anna', 'Ben'], profile, login: profile === 'Ben' ? 'out' : 'in', syncedAt: at }; }, esc: String, locale: 'zh', openAnki() {}, onChanged() {} });
  await Promise.all([account.refresh(), account.refresh()]); assert.match(line.innerHTML, /没登录/);
});
