// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 看影视时做的卡带着什么出门，以及影视里改样式碰不碰游戏。Anki、窗口、网络都不参与。 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openStore } = require('../services/store.cjs'), store = require('../services/video/store.cjs');

/* 一部日语动画第二季的第三集，或者一部美剧 */
const add = (db, title = '長い旅 第二季') => {
  const id = store.save(db, { key: title, title, source: 'link', ref: {}, form: 'series' }, [{ key: title + 1, title: '出发', number: 3, ref: {} }]);
  return { id, episode: store.episodeId(title + 1) };
};
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-cards-')), folder = path.join(root, 'data', 'config');
  fs.mkdirSync(folder, { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const { LibraryReader } = require('../services/library-reader.cjs');
  const host = new LibraryReader({ root, folder, libraryOnly: () => true, emit() {}, learning: () => ({ status: () => ({}) }), config: () => ({}) });
  const db = openStore(root);
  let work; try { work = add(db); } finally { db.close(); }
  return { root, folder, host, ...work };
}
const files = folder => Object.fromEntries(fs.readdirSync(folder).sort().map(name => [name, fs.readFileSync(path.join(folder, name), 'utf8')]));

test('做卡带着：在学哪种语言、哪部第几季第几集第几秒、这一句和它的译文', async t => {
  const { host, id, episode, root } = fixture(t), sent = [];
  host.reader.message = async message => { sent.push(message); return { replies: [] }; };
  const context = { videoId: id, episode, time: 83.456, sentence: 'Is that an issue?', translation: '这有问题吗？', studyLanguage: 'en-US', assistLanguage: 'zh', name: '長い旅 第二季 · 第 3 集' };
  await host.message({ type: 'v4', id: 1, action: 'anki', args: { text: 'Is that an issue?', start: 11, end: 16, captured: { image: '页面自己塞的' }, source: { kind: 'game' } } }, context);
  const { args } = sent[0];
  assert.deepEqual(args.source, { kind: 'video', workId: id, title: '長い旅 第二季', season: 2, episode: 3, episodeTitle: '出发', time: 83.46 });
  assert.equal(args.language.split('-')[0], 'en'); assert.equal(args.studyLanguage.split('-')[0], 'en');
  assert.equal(args.assistLanguage.split('-')[0], 'zh');
  assert.deepEqual([args.sentence, args.translation], ['Is that an issue?', '这有问题吗？']);
  assert.equal(args.bookTitle, '長い旅 第二季 · 第 3 集', '卡片上的出处和播放页显示的一样，不带文件名');
  assert.equal(args.captured, null, '原声和截图只认播放页录下的，页面传来的不算');
  await host.message({ type: 'v4', id: 2, action: 'anki', args: { text: '行くよ', start: 0, end: 2 } }, { videoId: id, episode, time: 5, sentence: '行くよ' });
  await host.message({ type: 'v4', id: 3, action: 'anki', args: { text: '行くよ', start: 0, end: 2 } }, { videoId: id, episode, time: 5, sentence: '行くよ', name: '' });
  assert.equal(sent[2].args.bookTitle, '', '还没名字的视频，出处空着');
  const { place } = require('../core/anki-deck.cjs'), at = one => place({ root, config: { ankiDeck: 'MeguLit', ankiDeckSplit: 'work' }, language: one.args.studyLanguage, source: one.args.source }).deck;
  assert.equal(at(sent[2]), 'MeguLit::影视', '「未命名视频」不当卡组名');
  assert.equal(at(sent[0]), 'MeguLit · English::影视::長い旅 第二季');
  assert.equal(sent[1].args.language, 'ja'); assert.equal(sent[1].args.studyLanguage, undefined);
});

test('影视里改单部作品的样式：只写影视自己的文件，通用设置和游戏的一个字不动，另一部影视也不变', async t => {
  const { host, folder, id, root } = fixture(t);
  fs.writeFileSync(path.join(folder, 'text-defaults.json'), JSON.stringify({ textColor: '#ffeecc', textGradient: true, furigana: false, spacingDefaults: 1 }));
  fs.writeFileSync(path.join(folder, 'game-style-profiles.json'), JSON.stringify({ version: 3, entries: { a: { name: '游戏', prefs: { textColor: '#123456' } } } }));
  const before = files(folder), db = openStore(root); let other; try { other = add(db, '另一部'); } finally { db.close(); }
  const style = async (work, message) => (await host.message(message, { videoId: work, title: work })).replies.map(reply => reply.args[0]);
  const colour = list => list.map(one => one.gameStyleEffectivePrefs?.textColor).filter(Boolean).at(-1);
  const opened = await style(id, { type: 'videoStyle', title: '甲' });
  /* 2027-01-01 起：通用设置里的字体、颜色是照着游戏画面调的，不带到影视里；注音开不开这些习惯照旧跟着 */
  assert.equal(colour(opened), '#ffffff', '没单独存过，用影视自己的默认字样：' + JSON.stringify(opened).slice(0, 400));
  const first = opened.find(one => one.gameStyleEffectivePrefs).gameStyleEffectivePrefs; assert.equal(first.textGradient, false); assert.equal(first.furigana, false);
  await style(id, { type: 'gameStyleConfirm', part: 'text', key: opened.at(-1).gameStyleKey, prefs: { textColor: '#00ff00' }, saveId: 'one' });
  assert.equal(colour(await style(id, { type: 'videoStyle', title: '甲' })), '#00ff00');
  assert.equal(colour(await style(other.id, { type: 'videoStyle', title: '乙' })), '#ffffff');
  const after = files(folder);
  for (const name of Object.keys(before)) assert.equal(after[name], before[name], name);
  assert.deepEqual(Object.keys(after).filter(name => !(name in before) && !name.startsWith('video-')), []);
  /* 设置页再改通用设置的颜色，影视的两部都不动 */
  fs.writeFileSync(path.join(folder, 'text-defaults.json'), JSON.stringify({ textColor: '#abcdef', spacingDefaults: 1 }));
  assert.equal(colour(await style(other.id, { type: 'videoStyle', title: '乙' })), '#ffffff');
  assert.equal(colour(await style(id, { type: 'videoStyle', title: '甲' })), '#00ff00');
});

test('同步 Bangumi 收藏：看完的集数、用户自己选的条目都从影视的表里读得到', t => {
  const { root, id, episode } = fixture(t), db = openStore(root), { TYPES } = require('../services/bangumi-sync/types.cjs');
  try {
    assert.deepEqual(TYPES.video.collect(db).units, [], '没对上条目就不同步');
    store.saveInfo(db, id, { bangumi: 70, manual: true });
    store.saveProgress(db, id, episode, 1430, 1440);
    const [unit] = TYPES.video.collect(db).units;
    assert.deepEqual([unit.id, unit.chosen, unit.items], [70, true, ['book:video:' + id]]);
    assert.equal(TYPES.video.episode(unit, 12), 3, '看完的是第三集');
  } finally { db.close(); }
});
