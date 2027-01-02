// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 勾几副一起背（services/anki-mix.cjs）和整理旧卡（services/anki-tidy.cjs）。Anki 是下面这个内存里的替身，不启动也不连真的 Anki */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openStore } = require('../services/store.cjs'), { AnkiReviewer } = require('../services/anki-review.cjs'), { AnkiTidy, undoable } = require('../services/anki-tidy.cjs'), { Anki } = require('../core/anki.cjs');
const DAY = 86400000;

/* Anki 的搜索，只有用到的词。牌组含下面的牌组，空格是并且，OR 是或者 */
function search(cards, query, now) {
  const words = query.match(/-?\(|\)|-?"(?:\\.|[^"\\])*"|[^\s()]+/g), today = Math.floor(now / DAY);
  const day = review => Math.floor(review.id / DAY), due = card => card.queue === 1 ? card.due <= now / 1000 : [2, 3].includes(card.queue) && card.due <= today;
  const word = (text, card) => {
    const at = text.indexOf(':'), key = text.slice(0, at), raw = text.slice(at + 1), star = /(?<!\\)\*$/.test(raw), value = raw.replace(/\\(.)/g, '$1').replace(/\*$/, star ? '' : '*');
    if (key === 'deck') return star ? card.deck.startsWith(value) : card.deck === raw.replace(/\\(.)/g, '$1') || card.deck.startsWith(raw.replace(/\\(.)/g, '$1') + '::');
    if (key === 'tag') return card.tags.includes(value);
    if (key === 'Game') return card.game === raw.replace(/\\(.)/g, '$1');
    if (key === 'nid') return raw.split(',').includes(String(card.note));
    if (key === 'is') return { new: card.queue === 0, learn: [1, 3].includes(card.queue), review: card.type === 2, due: due(card), suspended: card.queue === -1, buried: card.queue === -2 }[value];
    if (key === 'introduced') return card.reviews.length > 0 && day(card.reviews[0]) === today;
    if (key === 'rated') return card.reviews.some(one => day(one) === today);
    const prop = /^due(<=|>=|=|<|>)(-?\d+)$/.exec(raw); assert.ok(key === 'prop' && prop, 'unexpected search ' + text);
    if (![2, 3].includes(card.queue)) return false;
    const n = card.due - today, to = Number(prop[2]); return { '<=': n <= to, '>=': n >= to, '=': n === to, '<': n < to, '>': n > to }[prop[1]];
  };
  let i = 0;
  const any = card => { let ok = all(card); while (words[i] === 'OR') { i++; const next = all(card); ok = ok || next; } return ok; };
  const all = card => { let ok = true; while (i < words.length && words[i] !== ')' && words[i] !== 'OR') {
    let text = words[i++]; const not = text[0] === '-'; if (not) text = text.slice(1);
    const hit = text === '(' ? any(card) : word(text.replace(/^"|"$/g, ''), card); if (text === '(') i++;
    ok = ok && hit !== not; } return ok; };
  return cards.filter(card => { i = 0; return any(card); });
}

function rig(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-anki-mix-')), db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  const anki = { decks: new Set(['Default']), preset: {}, presets: { 1: { id: 1, name: 'Default', new: { perDay: 20, bury: false }, rev: { perDay: 200, bury: false } } }, cards: [], calls: [], now: Date.now(), profile: 'Anna', lose: '', stop: 0 };
  const today = () => Math.floor(anki.now / DAY), find = query => search(anki.cards, query, anki.now), byId = id => anki.cards.find(card => card.id === id);
  const make = deck => deck.split('::').forEach((_, i, all) => anki.decks.add(all.slice(0, i + 1).join('::')));
  const actions = {
    version: () => 6, deckNames: () => [...anki.decks], getActiveProfile: () => anki.profile, guiDeckBrowser: () => null, createDeck: ({ deck }) => { make(deck); return 1; },
    getDeckConfig: ({ deck }) => structuredClone(anki.presets[anki.preset[deck] || 1]), setDeckConfigId: ({ decks, configId }) => { for (const deck of decks) anki.preset[deck] = configId; return true; },
    findCards: ({ query }) => find(query).map(card => card.id), findNotes: ({ query }) => [...new Set(find(query).map(card => card.note))],
    cardsInfo: ({ cards }) => cards.map(byId).map(card => card ? { cardId: card.id, note: card.note, deckName: card.deck, queue: card.queue, type: card.type, due: card.due, interval: card.ivl, reps: card.reviews.length, question: 'front ' + card.id, answer: 'back ' + card.id, css: '', modelName: 'M', fields: {} } : {}),
    notesInfo: ({ notes }) => notes.map(id => { const own = anki.cards.filter(card => card.note === id); return { noteId: id, tags: own[0].tags, fields: { Game: { value: own[0].game || '' } }, cards: own.map(card => card.id) }; }),
    getReviewsOfCards: ({ cards }) => Object.fromEntries(cards.map(id => [id, byId(id).reviews])), getNumCardsReviewedToday: () => find('rated:1').length,
    changeDeck: ({ cards, deck }) => { if (anki.stop && !--anki.stop) throw Error('connection lost'); make(deck); for (const id of cards) byId(id).deck = deck; return null; },
    answerCards: ({ answers }) => answers.map(({ cardId, ease }) => { const card = byId(cardId); card.reviews.push({ id: anki.now, ease, type: card.type === 0 ? 0 : 1 }); Object.assign(card, ease === 1 ? { queue: 1, type: card.type || 1, due: anki.now / 1000 + 60 } : { queue: 2, type: 2, ivl: 3, due: today() + 3 }); return true; }),
    multi: ({ actions: list }) => list.map(one => ({ result: run(one.action, one.params), error: null }))
  };
  function run(action, params = {}) { assert.ok(actions[action], 'unexpected ' + action); anki.calls.push({ action, params }); return actions[action](params); }
  const fetcher = async (_url, options) => {
    const { action, params } = JSON.parse(options.body); let result = null, error = null;
    try { result = run(action, params); } catch (e) { if (e.code === 'ERR_ASSERTION') throw e; error = e.message; }
    if (anki.lose === action) { anki.lose = ''; throw Object.assign(Error('reset'), { cause: { code: 'ECONNRESET' } }); }
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ result, error }) };
  };
  /* n 张卡。due 是几天后到期（负数是过期），不写就是新卡 */
  const add = (deck, n, { due, ...more } = {}) => { make(deck); return Array.from({ length: n }, () => { const id = 1000 + anki.cards.length; const card = { id, note: id, deck, tags: [], ivl: 0, queue: 0, type: 0, due: id, reviews: [], ...(due !== undefined && { queue: 2, type: 2, ivl: 5, due: today() + due, reviews: [{ id: anki.now - 5 * DAY, ease: 3, type: 0 }] }), ...structuredClone(more) }; anki.cards.push(card); return id; }); };
  const reviewer = () => { const one = new AnkiReviewer({ db, config: { ankiDeck: 'M' }, fetcher }); const mix = one.mix(); mix.now = () => anki.now; one.mix = () => mix; return one; };
  let serial = 0; const op = () => 'operation-' + ++serial;
  const grade = async (one, card, ease = 3, operationId = op()) => { await one.mix().showAnswer(card.cardId); return one.grade({ cardId: card.cardId, ease, operationId }); };
  return { root, db, anki, add, byId, fetcher, reviewer, grade, op, writes: () => anki.calls.filter(one => /^(answerCards|changeDeck|createDeck|setDeckConfigId|saveDeckConfig|deleteDecks|guiDeckReview)$/.test(one.action)).map(one => one.action) };
}

test('勾三副一起背：页面上写几张就真来几张，每天的量算在一起，没勾的不动，不建牌组也不搬卡', async t => {
  const { anki, add, byId, reviewer, grade, writes } = rig(t), one = reviewer();
  for (const deck of ['T::A', 'T::B', 'T::C', 'T::D']) add(deck, 25);
  add('T::A', 7, { due: 0 }); add('T::C', 3, { due: -2 }); add('T::A', 1, { due: 0, queue: -1 });
  const picks = ['T::A', 'T::B', 'T::C'];
  one.mix().choose(picks);
  assert.deepEqual(await one.mix().counts(), { decks: picks, due: 10, new: 20 }, '三副都是每天 20 个新词，一起背还是 20，不是 60');
  assert.deepEqual(writes(), [], '看张数不改 Anki');
  let card = await one.mix().start(picks); const seen = [], fresh = {};
  while (!card.done && seen.length < 60) { const { deck, type } = byId(card.cardId); seen.push(card.cardId); if (!type) fresh[deck] = (fresh[deck] || 0) + 1; card = await grade(one, card, 4); }
  assert.deepEqual([seen.length, new Set(seen).size, card.finished, card.reviewedToday], [30, 30, true, 30]);
  assert.deepEqual(Object.values(fresh).sort(), [6, 7, 7], '新词几部轮着来');
  assert.ok(seen.slice(0, 6).some(id => byId(id).reviews[0].id === anki.now) && seen.slice(0, 6).some(id => byId(id).reviews[0].id !== anki.now), '新词夹在复习里');
  assert.ok(anki.cards.filter(one => one.deck === 'T::D').every(one => !one.reviews.length));
  assert.deepEqual(new Set(writes()), new Set(['answerCards']));
  assert.deepEqual(await one.mix().counts(), { decks: picks, due: 0, new: 0 });
  assert.equal(one.mix().active, false);
});

test('「X::」只含 X 自己那一层的卡；勾了上面的，下面的不重复算；牌组删了就不算', async t => {
  const { add, reviewer } = rig(t), mix = reviewer().mix(), count = async picks => { mix.choose(picks); const { decks, due, new: fresh } = await mix.counts(); return [decks, due, fresh]; };
  add('T::游戏', 2, { due: 0 }); add('T::游戏::A', 4, { due: 0 }); add('T::游戏::A', 3); add('T::游戏_A', 9, { due: 0 });
  assert.deepEqual(await count(['T::游戏::']), [['T::游戏::'], 2, 0]);
  assert.deepEqual(await count(['T::游戏::', 'T::游戏::A']), [['T::游戏::', 'T::游戏::A'], 6, 3]);
  assert.deepEqual(await count(['T::游戏', 'T::游戏::A', 'T::游戏::']), [['T::游戏'], 6, 3]);
  assert.deepEqual(await count(['没有了', 'T::游戏::A']), [['T::游戏::A'], 4, 3]);
  mix.choose(['没有了']); await assert.rejects(mix.start(), /ANKI_DECK_MISSING/);
});

test('每天的上限按 Anki 的算法：复习用完就没有新词，今天背过的算进去，下面牌组自己更小的数照用', async t => {
  const { anki, add, reviewer, grade } = rig(t), one = reviewer(), mix = one.mix(), count = async () => { const { due, new: fresh } = await mix.counts(); return [due, fresh]; };
  add('T::A', 10); add('T::A', 5, { due: 0 }); add('T::B', 10);
  anki.presets[2] = { id: 2, name: 'B', new: { perDay: 3, bury: false }, rev: { perDay: 200, bury: false } }; anki.preset['T::B'] = 2;
  Object.assign(anki.presets[1], { new: { perDay: 8, bury: false }, rev: { perDay: 2, bury: false } });
  mix.choose(['T::A', 'T::B']);
  assert.deepEqual(await count(), [2, 0]);
  anki.presets[1].rev.perDay = 200;
  assert.deepEqual(await count(), [5, 8]);
  mix.choose(['T::B']); assert.deepEqual(await count(), [0, 3]);
  let card = await mix.start(['T::A', 'T::B']); for (let i = 0; i < 4; i++) card = await grade(one, card, 4);
  const [due, fresh] = await count(); assert.equal(due + fresh, 9, '背了 4 张，剩 9 张');
});

test('重来的卡先让别的过去再回来，关掉再开还是同一张', async t => {
  const { anki, add, reviewer, grade } = rig(t), one = reviewer(); add('T::A', 3);
  const first = await one.mix().start(['T::A']), second = await grade(one, first, 1);
  assert.notEqual(second.cardId, first.cardId);
  assert.equal((await one.mix().counts()).due, 1, '重来的那张仍算待复习');
  await one.mix().showAnswer(second.cardId);
  const again = await reviewer().mix().current();
  assert.deepEqual([again.cardId, again.answerShown], [second.cardId, true]);
  anki.now += 61000;
  assert.equal((await grade(one, second, 4)).cardId, first.cardId, '到时间了就回来');
});

test('一次评分只进 Anki 一次：连点两下、回应丢了、那张卡在 Anki 里已经背过', async t => {
  const { anki, add, byId, reviewer, op, grade } = rig(t), one = reviewer(); add('T::A', 9);
  let card = await one.mix().start(['T::A']); await one.mix().showAnswer(card.cardId);
  const rating = { cardId: card.cardId, ease: 3, operationId: op() }, next = await one.grade(rating);
  assert.deepEqual(await one.grade(rating), next);
  assert.equal(byId(card.cardId).reviews.length, 1);

  anki.lose = 'answerCards';
  await assert.rejects(grade(one, next), /ANKI_RATING_UNCERTAIN/);
  card = await reviewer().mix().current();
  assert.notEqual(card.cardId, next.cardId);
  assert.equal(byId(next.cardId).reviews.length, 1, 'Anki 收到了就不再发');

  const two = reviewer(); await two.mix().current(); await two.mix().showAnswer(card.cardId);
  byId(card.cardId).reviews.push({ id: anki.now, ease: 3, type: 0 }); Object.assign(byId(card.cardId), { queue: 2, type: 2, due: Math.floor(anki.now / DAY) + 3 });
  await assert.rejects(two.grade({ cardId: card.cardId, ease: 1, operationId: op() }), /ANKI_CARD_CHANGED/);
  assert.equal(byId(card.cardId).reviews.length, 1);
  assert.notEqual((await two.mix().current()).cardId, card.cardId);
});

test('接下来几天的量来自 Anki 里的到期日；存每天的量时写进上面那副用的选项', async t => {
  const { anki, add, reviewer, writes } = rig(t), mix = reviewer().mix();
  add('T::A', 3, { due: 1 }); add('T::A', 2, { due: 3 }); add('T::A', 4, { due: -1 }); add('T::B', 5, { due: 1 }); add('T::A', 6);
  anki.presets[2] = { id: 2, name: 'A 的', new: { perDay: 7 }, rev: { perDay: 70 } }; anki.preset['T::A'] = 2;
  const ticked = await mix.outlook(['T::A', 'T::B']), alone = await mix.outlook(['T::A'], { single: true });
  assert.deepEqual([ticked.days, ticked.today, ticked.limits], [[8, 0, 2, 0, 0, 0], 4, [{ deck: 'T', preset: 'Default', presetId: 1, others: ['Default', 'T'], newPerDay: 20, revPerDay: 200 }]]);
  assert.deepEqual([alone.days, alone.limits], [[3, 0, 2, 0, 0, 0], [{ deck: 'T::A', preset: 'A 的', presetId: 2, others: [], newPerDay: 7, revPerDay: 70 }]]);
  assert.deepEqual(writes(), []);
  assert.deepEqual((await mix.outlook(['T'])).limits[0].others, ['Default'], '整副都勾了，只剩别的牌组会跟着变');
  await assert.rejects(reviewer().saveDeckLimits('T::A', { newPerDay: 9, revPerDay: 70, presetId: 1 }), /ANKI_DECK_CHANGED/, '看的时候是另一份选项');
  assert.equal(anki.presets[2].new.perDay, 7);
});

test('下面牌组自己的复习上限更小就照它的；跨天的学习卡和 Anki 一样算进复习上限', async t => {
  const { anki, add, reviewer } = rig(t), mix = reviewer().mix(), count = async () => { const { due, new: fresh } = await mix.counts(); return [due, fresh]; };
  add('T::A', 6, { due: 0 }); add('T::B', 6, { due: 0 }); add('T::B', 3, { due: 0, queue: 3, type: 1 });
  anki.presets[2] = { id: 2, name: 'B', new: { perDay: 20 }, rev: { perDay: 4 } }; anki.preset['T::B'] = 2;
  mix.choose(['T']); assert.deepEqual(await count(), [10, 0]);
  anki.presets[1].rev.perDay = 5; assert.deepEqual(await count(), [5, 0]);
});

test('今天轮不到的卡，不挤掉同一条笔记的另一张', async t => {
  const { anki, add, reviewer } = rig(t), mix = reviewer().mix();
  Object.assign(anki.presets[1], { new: { perDay: 2, bury: true }, rev: { perDay: 200, bury: true } });
  anki.presets[2] = { id: 2, name: 'A', new: { perDay: 1, bury: true }, rev: { perDay: 200, bury: true } }; anki.preset['T::A'] = 2;
  const [first] = add('T::A', 1), [, late] = add('T::A', 2); add('T::B', 1, { note: late }); add('T::B', 1, { note: first });
  mix.choose(['T::A', 'T::B']);
  assert.equal((await mix.counts()).new, 2, 'T::A 第一张和 T::B 里它今天轮不到的那张的同伴');
});

function tidyRig(t) {
  const all = rig(t), { root, db, add, fetcher } = all, config = { ankiDeck: '日本語' }, tidy = () => new AnkiTidy({ root, db, config, anki: new Anki(fetcher) });
  db.prepare("INSERT INTO games(id,title,cover) VALUES('g1','作品A',''),('g2','作品B',''),('gh','隠し','')").run(); db.prepare("UPDATE games SET hidden_at=1 WHERE id='gh'").run();
  const mine = (deck, n, game, more = {}) => add(deck, n, { tags: ['megulit_megumin'], game, ...more });
  const cards = { a: mine('日本語', 3, '作品A', { due: 0 }), b: mine('日本語::游戏', 2, '作品B'), lost: mine('日本語', 2, '知らない作品'), hidden: mine('日本語', 1, '隠し'), moved: mine('自分の', 2, '作品A'), theirs: add('日本語', 2, { game: '作品A' }) };
  const where = () => Object.fromEntries(Object.entries(cards).map(([key, ids]) => [key, [...new Set(ids.map(id => all.byId(id).deck))].join()]));
  const rest = () => JSON.stringify(all.anki.cards.map(({ deck: _, ...card }) => card));
  return { ...all, tidy, cards, where, rest };
}

test('整理旧卡：先列出来什么都不动，点了只换牌组，能原样放回去', async t => {
  const { root, tidy, where, rest, writes, byId, cards } = tidyRig(t), before = where(), same = rest();
  const list = await tidy().preview();
  assert.deepEqual(list.works.map(work => [work.deck, work.cards]), [['日本語::游戏::作品A', 3], ['日本語::游戏::作品B', 2]]);
  assert.deepEqual([list.cards, list.unknown, list.undo], [5, 3, null], '认不出作品的和隐藏作品的留下');
  assert.deepEqual([writes(), where(), undoable(root)], [[], before, false]);

  const stale = await tidy().apply('old list'); assert.equal(stale.changed, true); assert.deepEqual(where(), before, '清单和看到的不一样时不搬，再给看一次');
  const done = await tidy().apply(list.token);
  assert.deepEqual([done.moved, done.cards, undoable(root)], [5, 0, true]);
  assert.deepEqual(where(), { ...before, a: '日本語::游戏::作品A', b: '日本語::游戏::作品B' }, '自己挪走的、别处来的卡不碰');
  assert.equal(rest(), same, '排期、历史、标签一字不变');
  assert.ok(!writes().some(action => /delete|saveDeckConfig/.test(action)));

  byId(cards.a[0]).deck = '自分の';
  const back = await tidy().undo(done.undo.id);
  assert.deepEqual([back.back, back.kept], [4, 1]);
  assert.deepEqual(where(), { ...before, a: '自分の,日本語' }, '搬完以后自己又挪走的那张不拉回来');
  assert.equal(rest(), same); assert.equal(undoable(root), false);
  await assert.rejects(tidy().undo(done.undo.id), /ANKI_TIDY_UNDONE/);
});

test('整理到一半断了：搬过去的也能放回去；换了用户、记录坏了都先不动', async t => {
  const { root, anki, tidy, where } = tidyRig(t), before = where(), list = await tidy().preview();
  anki.stop = 2;
  await assert.rejects(tidy().apply(list.token));
  assert.notDeepEqual(where(), before);
  const { undo } = await tidy().preview(); assert.equal(undoable(root), true);
  anki.profile = 'Ben'; const half = where(); await assert.rejects(tidy().undo(undo.id), /ANKI_TIDY_PROFILE/); assert.deepEqual(where(), half);
  anki.profile = 'Anna'; await tidy().undo(undo.id); assert.deepEqual(where(), before);
  const file = path.join(root, 'data', 'anki-tidy.json'); fs.writeFileSync(file, '{"runs":');
  const again = (await tidy().plan()).token; await assert.rejects(tidy().apply(again), /ANKI_TIDY_RECORD/); assert.deepEqual(where(), before); assert.equal(fs.readFileSync(file, 'utf8'), '{"runs":');
});

test('每个 Anki 用户各记各的：换了用户不拿别人那次来放，自己以前那次还能放回去', async t => {
  const { root, anki, tidy, where, add } = tidyRig(t), before = where();
  anki.profile = 'Ben'; const ben = await tidy().apply((await tidy().preview()).token); assert.ok(ben.undo);
  anki.profile = 'Anna'; assert.equal((await tidy().preview()).undo, null); assert.equal(undoable(root, 'Anna'), false); assert.equal(undoable(root, 'Ben'), true);
  add('日本語', 1, { tags: ['megulit_megumin'], game: '作品A' }); await tidy().apply((await tidy().preview()).token);
  anki.profile = 'Ben'; const { undo } = await tidy().preview(); assert.equal(undo.id, ben.undo.id);
  await tidy().undo(undo.id); assert.deepEqual(where(), before);
});

test('搬的时候又点了一次：排着队做，两次的记录都在，都放得回去', async t => {
  const { root, tidy, where, add, byId } = tidyRig(t), before = where(), { token } = await tidy().preview(), first = tidy().apply(token), second = tidy().apply(token);
  assert.deepEqual([(await first).moved, (await second).changed], [5, true]);
  const [late] = add('日本語', 1, { tags: ['megulit_megumin'], game: '作品A' }), list = await tidy().preview(), moving = tidy().apply(list.token), back = tidy().undo(list.undo.id).catch(error => error.message);
  await moving; assert.equal(await back, 'ANKI_TIDY_UNDONE', '排到它的时候最近一次已经是新的');
  for (let i = 0; i < 2; i++) await tidy().undo((await tidy().preview()).undo.id);
  assert.deepEqual([where(), byId(late).deck, undoable(root)], [before, '日本語', false]);
});

test('换 Anki 用户：上一个用户背到一半的都作废，勾的还在；正在导入卡组时先不换', async t => {
  const { root, db, anki } = rig(t), { handle } = require('../services/anki-actions.cjs'), load = require('node:module').createRequire(require.resolve('../services/bridge.cjs'));
  const calls = [], fake = { call: async (_config, action) => { calls.push(action); return action === 'getProfiles' ? ['Anna', 'Ben'] : action === 'getActiveProfile' ? anki.profile : path.join(root, 'x', 'collection.media'); } };
  const meta = key => db.prepare('SELECT value FROM meta WHERE key=?').get(key)?.value, put = (key, value) => db.prepare('INSERT OR REPLACE INTO meta VALUES (?,?)').run(key, JSON.stringify(value));
  let importing = false;
  const swap = id => id === '../core/anki.cjs' ? { Anki: class { constructor() { return fake; } } } : id === './anki-decks.cjs' ? { ...load(id), importing: () => importing } : load(id);
  const change = () => handle(db, root, { action: 'anki_account_switch', profile: 'Anna' }, null, { require: swap, path });
  put('anki-mix', { decks: ['T::A'], active: true, share: .5 }); put('anki-practice', { deck: 'T', ids: [1], index: 0, active: true }); put('anki-review-state', { cardId: 1 });
  importing = true; await assert.rejects(change(), /DECK_BUSY/); assert.ok(meta('anki-practice')); assert.deepEqual(calls, []);
  importing = false; await change();
  assert.deepEqual([JSON.parse(meta('anki-mix')), meta('anki-practice'), meta('anki-review-state')], [{ decks: ['T::A'] }, undefined, undefined]);
});

test('搬过的卡三十天后不再提放回去', async t => {
  const { root, tidy } = tidyRig(t), { token } = await tidy().preview(); await tidy().apply(token);
  const file = path.join(root, 'data', 'anki-tidy.json'), record = JSON.parse(fs.readFileSync(file, 'utf8')); record.runs[0].at -= 31 * DAY; fs.writeFileSync(file, JSON.stringify(record));
  assert.equal(undoable(root), false); assert.ok((await tidy().preview()).undo, '记录还在，页面里仍能放回去');
});
