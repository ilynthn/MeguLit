// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 显示哪几行字幕：没有上限、按语言记着、旧的三行设置原样迁过来、只读勾上的那几条。不开页面。 */
const { test } = require('node:test'), assert = require('node:assert/strict'), { DatabaseSync } = require('node:sqlite');
const store = require('../services/video/store.cjs'), { Session } = require('../services/video/session.cjs');
const TEXT = { ja: 'これは日本語の字幕です', zh: '这是中文字幕', en: 'This is what you get for it', ko: '이것은 한국어 자막입니다', fr: 'Je vous dis que c’est pas pour nous' };
const srt = text => Buffer.from([1, 5].map((at, n) => `${n + 1}\n00:00:0${at},000 --> 00:00:0${at + 2},000\n${text}\n`).join('\n'));
/* 外挂的几条字幕，reads 记着真的读了哪几条 */
function session(tags, { specs, saved = {}, native = 'zh', wanted = '', usual = '', broken = [] } = {}) {
  const reads = [], one = new Session({ root: '.', gateway: {}, streams: [], saved, specs, native, wanted, usual, external: tags.map(tag => ({ language: tag, label: '', read: async () => { reads.push(tag); if (broken.includes(tag)) throw Error('VIDEO_LINK_BUSY'); return srt(TEXT[tag.split('-')[0]]); } })) });
  return { one, reads, rows: () => one.cues(-1).lines.filter(line => !line.hidden).map(line => line.auto ? 'auto:' + line.language : line.language) };
}
const open = async (...args) => { const made = session(...args); await made.one.settle(); return made; };
function library(works) {
  const db = store.ensure(new DatabaseSync(':memory:'));
  for (const [id, layout, opened, study = ''] of works) db.prepare("INSERT INTO video_works(id,title,source,ref,added_at,opened_at,layout,study) VALUES(?,?,'link','{}',1,?,?,?)").run(id, id, opened, typeof layout === 'string' ? layout : JSON.stringify(layout), study);
  return db;
}
/* 旧版存的一整套 */
const old = change => ({ looks: 2, mode: 'dual', place: 'bottom', back: 'none', assist: '', third: '', lift: 0, assistSize: 64, thirdSize: 64, assistFade: 100, thirdFade: 87, swapped: false, ...change });

test('旧的三行设置换成单子：显示几行、顺序、每行的样子都照旧；数据库里的原样不动', async () => {
  const cases = {
    dual: [old({}), 'all', ['ja', 'zh-Hans']], triple: [old({ mode: 'triple' }), 'all', ['ja', 'zh-Hans', 'en']], swapped: [old({ mode: 'triple', swapped: true }), 'all', ['ja', 'en', 'zh-Hans']],
    main: [old({ mode: 'main' }), 'first', ['ja', 'zh-Hans']], none: [old({ mode: 'none' }), 'none', ['ja', 'zh-Hans']], alone: [old({ assist: 'off' }), 'all', ['ja']], machine: [old({ assist: 'auto' }), 'all', ['ja', 'auto:zh']], older: [{ mode: 'triple', assistSize: 60, thirdSize: 50, assistFade: 88, thirdFade: 70 }, 'all', ['ja', 'zh-Hans', 'en']]
  };
  for (const [name, [layout, view, want]] of Object.entries(cases)) {
    const db = library([[name, layout, 1]]), got = store.layoutOf(db, name), { rows } = await open(['ja', 'zh-Hans', 'en'], { specs: got.lines });
    assert.equal(got.view, view, name); assert.deepEqual(rows(), want, name); assert.ok(got.lines.every(line => line.size === undefined && line.fade === undefined), name + '：默认的大小不算用户调过');
    assert.equal(db.prepare('SELECT layout FROM video_works').get().layout, JSON.stringify(layout), '读一下不改数据库');
  }
  const db = library([['tuned', old({ mode: 'peek', place: 'split', back: 'glass', lift: 12, assistSize: 80, thirdFade: 40 }), 1]]), { lines, ...rest } = store.layoutOf(db, 'tuned');
  assert.deepEqual(rest, { view: 'all', place: 'split', back: 'glass', lift: 12 });
  assert.deepEqual(lines, [{ slot: 'study' }, { slot: 'native', size: 80, peek: true }, { slot: 'other', fade: 40, peek: true }]);
  /* 存坏了的当没存过，照默认放，不报错 */
  assert.deepEqual(store.layoutOf(library([['bad', '{oops', 1]]), 'bad'), {});
});

test('以前给这部选的学习语言、自己载入的字幕都还在用', async () => {
  const cues = [{ start: 1, end: 2, text: TEXT.ja }], specs = store.layoutOf(library([['a', old({}), 1]]), 'a').lines;
  assert.deepEqual((await open(['ja', 'zh', 'en'], { specs, wanted: 'en' })).rows(), ['en', 'zh']);
  const { one, reads } = await open(['ja', 'zh'], { specs, wanted: 'ja', saved: { study: { name: 'mine.srt', language: 'ja', cues, signs: [] }, 'inside:3': { name: 'x', language: '', cues: [] } } });
  const [first, second] = one.cues(-1).lines; assert.deepEqual([first.key, first.name, first.cues], ['study', 'mine.srt', cues]); assert.equal(second.language, 'zh'); assert.deepEqual(reads, ['zh'], '用不着的那条不读');
  /* 换成外挂的那条：文件还在单子里，记成不自动用 */
  await one.set([{ key: 'x0' }, { key: 'x1' }]); assert.ok(one.subtitles().some(item => item.id === 'study' && item.own)); assert.equal(one.cues(-1).lines[0].key, 'x0');
  assert.deepEqual((await open(['ja', 'zh'], { specs, saved: { 'off:study': { name: 'mine.srt', language: 'ja', cues, signs: [] } } })).one.cues(-1).lines.map(line => line.key), ['x0', 'x1']);
});

test('勾几种就几种，没有上限；只读勾上的；顺序和样子存得下、读得回', async () => {
  const { one, reads, rows } = await open(['ja', 'zh', 'en', 'ko', 'fr']); assert.deepEqual(rows(), ['ja', 'zh']); assert.deepEqual(reads, ['ja', 'zh'], '没勾的不预先取');
  const specs = await one.set([{ key: 'x4', size: 90 }, { key: 'x3', peek: true }, { key: 'x0' }, { key: 'auto:en' }, { key: 'auto:vi', fade: 50 }, { key: 'x1' }]);
  assert.deepEqual(rows(), ['fr', 'ko', 'ja', 'auto:en', 'auto:vi', 'zh']); assert.deepEqual(reads, ['ja', 'zh', 'fr', 'ko']);
  const db = library([['a', '', 1], ['b', '', 2]]); store.saveLines(db, 'a', specs); store.saveLayout(db, 'a', { view: 'first', place: 'split', back: 'none', lift: 3, lines: [] });
  const kept = store.layoutOf(db, 'a'); assert.equal(kept.view, 'first'); assert.equal(kept.lines.length, 6, '改位置不会丢掉勾的那几行'); assert.deepEqual([kept.lines[0].size, kept.lines[1].peek, kept.lines[4].fade], [90, true, 50]);
  /* 新作品沿用；只有其中几种的就显示那几种，没有的那几种换到有的那部还在 */
  const next = await open(['ja', 'ko', 'zh'], { specs: store.layoutOf(db, 'b').lines }); assert.deepEqual(next.rows(), ['ko', 'ja', 'auto:en', 'auto:vi', 'zh']);
  const after = await next.one.set(next.one.cues(-1).lines.filter(line => line.language !== 'vi').map(({ key }) => ({ key }))); assert.deepEqual(after.map(line => line.language), ['fr', 'ko', 'ja', 'en', 'zh']);
});

test('沿用的语言这部一种都没有：换成这部有的；母语没有就自动翻译；只勾自动翻译时原文照样读进来', async () => {
  assert.deepEqual((await open(['en'], { specs: [{ language: 'ja', name: '' }, { language: 'zh', name: '' }] })).rows(), ['en', 'auto:zh']);
  const { one, rows } = await open(['ja', 'zh']); await one.set([{ key: 'auto:en' }]); assert.deepEqual(rows(), ['auto:en']);
  const hidden = one.cues(-1).lines.find(line => line.hidden); assert.equal(hidden.language, 'ja'); assert.equal(hidden.cues.length, 2);
  assert.deepEqual(one.cues(-1).lines.map(line => line.speaks), [true, true]);
});

test('读不出来的一条：自动挑时换下一条，手动勾时说原因、原来那几行不动', async () => {
  const { one, rows } = await open(['ja', 'zh', 'en'], { broken: ['en'] }); await assert.rejects(one.set([{ key: 'x0' }, { key: 'x2' }]), /VIDEO_LINK_BUSY/); assert.deepEqual(rows(), ['ja', 'zh']);
  await assert.rejects(one.set([{ key: 'x9' }]), /VIDEO_SUBTITLE_MISSING/); assert.deepEqual((await open(['ja', 'zh', 'en'], { broken: ['ja'] })).rows(), ['en', 'zh']);
});

test('载入自己的文件：同一种语言的换成它，新的语言多一行', async () => {
  const subtitles = require('../services/video/subtitles.cjs'), { one, rows } = await open(['ja', 'zh']); const load = (name, tag) => one.load(name, subtitles.open(srt(TEXT[tag]), { language: tag }));
  const { files, specs } = await load('a.srt', 'ja'); assert.deepEqual(rows(), ['ja', 'zh']); assert.equal(one.cues(-1).lines[0].name, 'a.srt'); assert.match(files[0].role, /^file:[0-9a-f]{16}$/); assert.equal(specs[0].name, 'a.srt');
  await load('b.srt', 'ko'); assert.deepEqual(rows(), ['ja', 'ko', 'zh']);
});
