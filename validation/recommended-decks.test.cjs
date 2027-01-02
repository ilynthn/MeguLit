// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 推荐卡组和 Anki 账号：列表的每一条都来自登记好的作者页面；导入前先备份，碰得上已有卡片就不导，导一半就撤回，用户自己的卡片不动。
   这里的 Anki 是假的：收藏是一份小小的 SQLite，AnkiConnect 的动作照它的样子回答。 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createHash } = require('node:crypto'), { DatabaseSync } = require('node:sqlite');
const zlib = require('node:zlib'), { zip } = require('../services/diagnostics.cjs');
const { read, compare, legacy } = require('../services/anki-package.cjs');
const { AnkiAccount } = require('../services/anki-account.cjs');
const { AnkiDecks, catalog, publish } = require('../services/anki-decks.cjs');

const temp = t => { const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-decks-')); t.after(() => fs.rmSync(folder, { recursive: true, force: true })); return folder; };
const database = (file, fill) => { const db = new DatabaseSync(file); fill(db); db.close(); return file; };

/* 一个旧格式的包：两条笔记，一种模板，牌组 Deck::One */
function makePackage(folder, { name = 'deck.apkg', notes = [[11, 'a'], [12, 'b']], model = { id: 500, mod: 100, flds: ['Front', 'Back'] }, conf = 1, studied = false, stamp = 10 } = {}) {
  const inner = database(path.join(folder, 'inner.db'), db => {
    db.exec('CREATE TABLE col(ver INTEGER, models TEXT, decks TEXT, dconf TEXT); CREATE TABLE notes(id INTEGER, guid TEXT, mid INTEGER, mod INTEGER); CREATE TABLE cards(id INTEGER, nid INTEGER, did INTEGER, type INTEGER, queue INTEGER, reps INTEGER); CREATE TABLE revlog(id INTEGER)');
    db.prepare('INSERT INTO col VALUES(11,?,?,?)').run(JSON.stringify({ [model.id]: { name: 'Words', mod: model.mod, flds: model.flds.map(field => ({ name: field })), css: model.css || 'v1', tmpls: [{ name: 'Card 1', qfmt: '{{Front}}', afmt: '{{Back}}' }] } }), JSON.stringify({ 1: { name: 'Default', conf: 1 }, 2: { name: 'Deck::One', conf, desc: '' } }), '{}');
    for (const [id, guid] of notes) { db.prepare('INSERT INTO notes VALUES(?,?,?,?)').run(id, guid, model.id, stamp); db.prepare('INSERT INTO cards VALUES(?,?,2,?,0,?)').run(id + 100, id, studied ? 2 : 0, studied ? 5 : 0); }
  });
  const file = path.join(folder, name), data = fs.readFileSync(inner);
  fs.rmSync(inner);
  fs.writeFileSync(file, zip([{ name: 'collection.anki2', data }, { name: 'media', data: Buffer.from('{}') }]));
  return file;
}
/* 新版 Anki 导出的包：收藏是 schema 18，模板、牌组、选项各在自己的表里（protobuf），收藏和媒体都用 zstd 压过。第二张卡作者先停用了 */
const varint = n => { const out = []; for (; n > 127; n = Math.floor(n / 128)) out.push(n % 128 + 128); return Buffer.from([...out, n]); };
const proto = entries => Buffer.concat(entries.map(([number, value]) => { const data = typeof value === 'number' ? null : Buffer.from(value); return data ? Buffer.concat([varint(number * 8 + 2), varint(data.length), data]) : Buffer.concat([varint(number * 8), varint(value)]); }));
function makeModernPackage(folder, { reps = 0 } = {}) {
  const inner = database(path.join(folder, 'modern.db'), db => {
    db.exec('CREATE TABLE col(ver INTEGER, conf TEXT, models TEXT, decks TEXT, dconf TEXT, tags TEXT); CREATE TABLE notes(id INTEGER, guid TEXT, mid INTEGER, mod INTEGER); CREATE TABLE cards(id INTEGER, nid INTEGER, did INTEGER, type INTEGER, queue INTEGER, reps INTEGER); CREATE TABLE revlog(id INTEGER); CREATE TABLE notetypes(id INTEGER, name TEXT, mtime_secs INTEGER, config BLOB); CREATE TABLE fields(ntid INTEGER, ord INTEGER, name TEXT, config BLOB); CREATE TABLE templates(ntid INTEGER, ord INTEGER, name TEXT, config BLOB); CREATE TABLE decks(id INTEGER, name TEXT, mtime_secs INTEGER, kind BLOB); CREATE TABLE deck_config(id INTEGER); CREATE TABLE config(k TEXT); CREATE TABLE tags(tag TEXT); CREATE TABLE graves(oid INTEGER)');
    db.exec("INSERT INTO col VALUES(18,'','','','','')"); db.exec('INSERT INTO deck_config VALUES(77)');
    db.prepare('INSERT INTO notetypes VALUES(500,?,100,?)').run('Words', proto([[3, '.card{color:red}']]));
    db.prepare('INSERT INTO notetypes VALUES(501,?,100,?)').run('Unused', proto([[3, '']]));
    ['Front', 'Back'].forEach((name, i) => db.prepare('INSERT INTO fields VALUES(500,?,?,?)').run(i, name, proto([[3, 'Arial'], [4, 20]])));
    db.prepare("INSERT INTO templates VALUES(500,0,'Card 1',?)").run(proto([[1, '{{Front}}'], [2, '{{Back}}']]));
    db.prepare('INSERT INTO decks VALUES(2,?,1,?)').run('Deck\x1fOne', proto([[1, proto([[1, 77], [4, 'by the author']])]]));
    for (const [id, guid, queue] of [[11, 'a', 0], [12, 'b', -1]]) { db.prepare('INSERT INTO notes VALUES(?,?,500,10)').run(id, guid); db.prepare('INSERT INTO cards VALUES(?,?,2,0,?,?)').run(id + 100, id, queue, reps); }
  });
  const file = path.join(folder, 'modern.apkg'), pack = data => zlib.zstdCompressSync(data);
  fs.writeFileSync(file, zip([{ name: 'meta', data: proto([[1, 3]]) }, { name: 'collection.anki21b', data: pack(fs.readFileSync(inner)) }, { name: 'media', data: pack(proto([[1, proto([[1, 'a.mp3'], [2, 5]])]])) }, { name: '0', data: pack(Buffer.from('sound')) }]));
  fs.rmSync(inner);
  return file;
}
/* 用户的收藏：自己的一条笔记（guid mine） */
const PLAIN_DECK = Buffer.from([0x0a, 0x02, 0x08, 0x01]);
const makeCollection = (file, { notes = [[1, 'mine']], decks = ['Default', '我的'], notetypes = [], options = [1], synced = 0 } = {}) => database(file, db => {
  db.exec('CREATE TABLE col(ls INTEGER); CREATE TABLE notes(id INTEGER, guid TEXT, mod INTEGER); CREATE TABLE cards(nid INTEGER); CREATE TABLE notetypes(id INTEGER, name TEXT, mtime_secs INTEGER); CREATE TABLE fields(ntid INTEGER, ord INTEGER, name TEXT); CREATE TABLE templates(ntid INTEGER, ord INTEGER, name TEXT); CREATE TABLE decks(name TEXT, kind BLOB); CREATE TABLE deck_config(id INTEGER)');
  db.prepare('INSERT INTO col VALUES(?)').run(synced);
  for (const [id, guid, mod = 10] of notes) { db.prepare('INSERT INTO notes VALUES(?,?,?)').run(id, guid, mod); db.prepare('INSERT INTO cards VALUES(?)').run(id); }
  for (const name of decks) db.prepare('INSERT INTO decks VALUES(?,?)').run(name.replaceAll('::', '\x1f'), PLAIN_DECK);
  for (const one of notetypes) { db.prepare('INSERT INTO notetypes VALUES(?,?,?)').run(one.id, 'Words', one.changed); one.fields.forEach((name, i) => db.prepare('INSERT INTO fields VALUES(?,?,?)').run(one.id, i, name)); db.prepare("INSERT INTO templates VALUES(?,0,'Card 1')").run(one.id); }
  for (const id of options) db.prepare('INSERT INTO deck_config VALUES(?)').run(id);
});

function fakeAnki(t, { take = Infinity, mined = 0, collection = {}, sync = null } = {}) {
  const root = temp(t), base = path.join(root, 'Anki2');
  for (const name of ['User 1', 'Work']) fs.mkdirSync(path.join(base, name, 'collection.media'), { recursive: true });
  makeCollection(path.join(base, 'User 1', 'collection.anki2'), collection);
  makeCollection(path.join(base, 'Work', 'collection.anki2'));
  const state = { profile: 'User 1', notes: new Map([[1, '我的']]), fields: new Map(), tags: new Map(), model: 'Words', css: 'v1', version: 'v1', calls: [], broken: () => false, imported: () => {} };
  const inHome = use => { const db = new DatabaseSync(path.join(base, state.profile, 'collection.anki2')); try { return use(db); } finally { db.close(); } };
  const styled = name => { if (name !== state.model) throw Error('AnkiConnect：model was not found: ' + name); };
  const touch = id => inHome(db => db.prepare('UPDATE notes SET mod=? WHERE id=?').run(5000 + state.calls.length, id));
  /* 照真的 Anki：guid 一样的，包里更新才换，修改时间变成包里的；新来的编号被占了就加 999；模板按编号认，名字和样子换成包里的 */
  const bringIn = file => {
    const pack = read(file, root), guids = [...pack.guids];
    [...pack.noteIds].slice(0, take).forEach((wanted, i) => inHome(db => {
      const old = db.prepare('SELECT id, mod FROM notes WHERE guid=?').get(guids[i]);
      if (old && old.mod >= pack.stamp) return;
      let id = old?.id ?? wanted;
      if (old) db.prepare('UPDATE notes SET mod=? WHERE id=?').run(pack.stamp, id);
      else { while (db.prepare('SELECT 1 FROM notes WHERE id=?').get(id)) id += 999; db.prepare('INSERT INTO notes VALUES(?,?,?)').run(id, guids[i], pack.stamp); db.prepare('INSERT INTO cards VALUES(?)').run(id); }
      state.notes.set(id, 'Deck::One'); state.fields.set(id, { Back: state.version }); state.tags.set(id, ['pack', state.version]);
    }));
    if (mined) state.notes.set(mined, '我的');
    Object.assign(state, { css: state.version, model: 'Words' });
    state.imported();
    if (take < guids.length) throw Error('AnkiConnect：broken');
    return true;
  };
  const actions = {
    getProfiles: () => ['User 1', 'Work'], getActiveProfile: () => state.profile, getMediaDirPath: () => path.join(base, state.profile, 'collection.media'),
    modelNamesAndIds: () => ({ [state.model]: 500 }), modelNames: () => [state.model],
    modelStyling: ({ modelName }) => { styled(modelName); return { css: state.css }; }, modelTemplates: ({ modelName }) => { styled(modelName); return { 'Card 1': { Front: '{{Front}}', Back: '{{Back}}' } }; }, updateModelTemplates: ({ model }) => { styled(model.name); return null; }, updateModelStyling: ({ model }) => { styled(model.name); state.css = model.css; return null; },
    multi: ({ actions: list }) => list.map(one => { try { return { result: run(one.action, one.params), error: null }; } catch (error) { return { result: null, error: error.message }; } }),
    updateNoteFields: ({ note }) => { Object.assign(state.fields.get(note.id), note.fields); touch(note.id); return null; },
    addTags: ({ notes, tags }) => { for (const id of notes) { state.tags.set(id, [...new Set([...state.tags.get(id) || [], ...tags.split(' ')])]); touch(id); } return null; }, removeTags: ({ notes, tags }) => { for (const id of notes) { state.tags.set(id, (state.tags.get(id) || []).filter(tag => !tags.split(' ').includes(tag))); touch(id); } return null; },
    loadProfile: ({ name }) => { state.profile = name; return true; }, deckNames: () => [...new Set(['Default', ...state.notes.values()])],
    findNotes: () => [...state.notes.keys()], findCards: ({ query }) => [...state.notes].filter(([, deck]) => query.includes(deck)).map(([id]) => id), notesInfo: ({ notes }) => notes.map(id => state.notes.has(id) ? { noteId: id, tags: state.tags.get(id) || ['mine'], fields: Object.fromEntries(Object.entries(state.fields.get(id) || {}).map(([name, value]) => [name, { value }])) } : {}),
    importPackage: ({ path: file }) => bringIn(file),
    deleteNotes: ({ notes }) => { notes.forEach(id => { state.notes.delete(id); inHome(db => { db.prepare('DELETE FROM notes WHERE id=?').run(id); db.prepare('DELETE FROM cards WHERE nid=?').run(id); }); }); return null; }, deleteDecks: () => null, guiImportFile: () => null,
    sync: () => { if (sync) throw Error(sync); return null; }
  };
  const run = (action, params) => { state.calls.push([action, params]); if (state.broken(action, params)) throw Error('fetch failed'); return actions[action](params); };
  const anki = { call: async (_, action, params = {}) => run(action, params) };
  const runner = { started: true, hidden: true, shown: 0, reconnect: async () => ({}), rehide() {}, async show() { this.shown++; } };
  const account = new AnkiAccount({ root, config: { ankiWebAutoSync: true }, anki, runner, wait: async () => {} });
  const decks = new AnkiDecks({ root, account, runner });
  const finish = async () => { while (!['done', 'error'].includes(decks.status().phase)) await new Promise(resolve => setTimeout(resolve, 5)); return decks.status(); };
  return { root, state, runner, account, decks, did: action => state.calls.filter(call => call[0] === action), bring: file => { decks.bring(file); return finish(); }, finish };
}

test('推荐列表：每条字段齐，一键添加的有地址、大小、校验值和许可，语言和分组的名字三种语言都有', () => {
  const { groups, languages: all } = require('../services/recommended-decks.json'), listed = new Set(groups.map(group => group.id)), used = new Set(), ids = new Set();
  const hosts = fs.readFileSync(path.join(__dirname, '../services/bridge.cjs'), 'utf8').match(/case 'open_source':.*?\.includes\(url\.hostname\)/s)[0];
  const languages = catalog().map(one => one.language), perGroup = {};
  assert.equal(new Set(languages).size, languages.length);
  for (const language of [...require('../services/study-learning.cjs').supported, 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ar', 'th', 'vi']) assert.ok(languages.includes(language), language);
  for (const group of groups) for (const locale of ['zh', 'en', 'ja']) assert.ok(group[locale]?.trim(), group.id + ' ' + locale);
  for (const { language, decks } of catalog()) {
    assert.ok(decks.length, language);
    for (const locale of ['zh', 'en', 'ja']) { const name = new Intl.DisplayNames(locale, { type: 'language' }).of(language); assert.ok(name && name !== language, language); }
    for (const deck of decks) {
      assert.ok(!ids.has(deck.id), deck.id); ids.add(deck.id); used.add(deck.group);
      (perGroup[language + ' ' + deck.group] ||= []).push(deck.id);
      assert.ok(deck.name && deck.license && listed.has(deck.group), deck.id);
      assert.ok(deck.by || new URL(deck.page).hostname === 'ankiweb.net', deck.id + '：作者没写名字的只能是 AnkiWeb 页面');
      assert.ok(Number.isInteger(deck.words) && deck.words > 0, deck.id);
      assert.ok(deck.unit === undefined || ['word', 'phrase', 'sentence', 'card', 'character', 'point'].includes(deck.unit), deck.id);
      assert.ok(deck.meanings?.length && deck.meanings.every(one => ['zh', 'en', 'ja'].includes(one)), deck.id);
      assert.ok([true, false, 'some'].includes(deck.audio), deck.id);
      assert.match(deck.page, /^https:\/\//); assert.ok(hosts.includes(`'${new URL(deck.page).hostname}'`), deck.page);
      if (!deck.file) continue;
      assert.notEqual(deck.license, '未写', deck.id);
      assert.ok(deck.by && deck.decks?.length, deck.id);
      assert.match(deck.file.sha256, /^[a-f0-9]{64}$/);
      assert.ok(deck.file.size > 0 && /^[\w.-]+\.apkg$/.test(deck.file.name), deck.id);
      for (const url of deck.file.urls) assert.match(url, /^https:\/\/(github\.com|codeberg\.org)\//);
    }
  }
  for (const { decks } of all) for (const deck of decks) used.add(deck.group);
  assert.deepEqual([...listed].filter(id => !used.has(id)), [], '没有空的分组');
  for (const [group, decks] of Object.entries(perGroup)) assert.ok(decks.length <= 4, group + ' ' + decks);
});

test('自己做的卡组没传上去之前不出现在列表里，也加不了；登记的大小、校验值和许可先写齐', () => {
  const { languages } = require('../services/recommended-decks.json'), shown = new Set(catalog().flatMap(one => one.decks)), own = languages.flatMap(one => one.decks).filter(deck => /\/docs\/word-decks\.md$/.test(deck.page));
  assert.equal(own.length, 4);
  for (const deck of own) {
    assert.ok(deck.file.size > 1e6 && /^(?!0+$)[a-f0-9]{64}$/.test(deck.file.sha256) && deck.words > 500, deck.id);
    assert.equal(deck.license, 'CC BY-SA 4.0'); assert.match(deck.by, /(?:TSL|NAWL) 1\.2/, '写明词表出处');
  }
  for (const deck of languages.flatMap(one => one.decks)) assert.equal(shown.has(deck), !deck.file || deck.file.urls.length > 0 && deck.file.urls.every(url => url.startsWith('https://')), deck.id);
  const deck = urls => [{ language: 'en', decks: [{ id: 'x', file: { urls } }] }], count = urls => publish(deck(urls))[0].decks.length;
  assert.deepEqual([['待上传'], [], undefined, [''], ['https://github.com/a/b.apkg', '待上传'], ['http://github.com/a/b.apkg'], ['https://待上传/b.apkg']].map(count), [0, 0, 0, 0, 0, 0, 0]);
  assert.equal(count(['https://github.com/a/b.apkg']), 1);
});

test('添加一副：下载登记的文件，先备份再导入，列表显示已添加；再加一次不会重复导入', async t => {
  const anki = fakeAnki(t), file = makePackage(anki.root), bytes = fs.readFileSync(file), deck = catalog()[0].decks.find(one => one.file), kept = deck.file;
  t.after(() => { deck.file = kept; });
  deck.file = { name: 'deck.apkg', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), urls: ['https://github.com/x/deck.apkg'] };
  const asked = [];
  anki.decks.fetcher = async url => { asked.push(String(url)); return new Response(bytes, { headers: { 'content-length': String(bytes.length) } }); };
  anki.decks.add(deck.id);
  assert.deepEqual(await anki.finish(), { id: deck.id, phase: 'done', notes: 2, cards: 2, profile: 'User 1' });
  assert.ok(asked.length && asked.every(url => url === deck.file.urls[0]));
  const folder = path.join(anki.root, 'data', 'anki-backups', 'User%201'), [backup] = fs.readdirSync(folder);
  const copy = new DatabaseSync(path.join(folder, backup)); assert.equal(copy.prepare('SELECT guid FROM notes').get().guid, 'mine'); copy.close();
  assert.ok((await anki.decks.list()).languages[0].decks.find(one => one.id === deck.id).added);
  /* 用户的收藏里已经有这两条 */
  fs.rmSync(path.join(anki.root, 'Anki2', 'User 1', 'collection.anki2'));
  makeCollection(path.join(anki.root, 'Anki2', 'User 1', 'collection.anki2'), { notes: [[1, 'mine'], [11, 'a'], [12, 'b']] });
  anki.decks.add(deck.id);
  assert.equal((await anki.finish()).already, true);
  assert.equal(anki.did('importPackage').length, 1);
});

test('卡组出了新版本：加过的显示更新，更新后老卡还在、用户改过的放回原样；以前加的没有记录就不提示', async t => {
  const anki = fakeAnki(t), deck = catalog()[0].decks.find(one => one.file), kept = deck.file, home = path.join(anki.root, 'Anki2', 'User 1', 'collection.anki2');
  t.after(() => { deck.file = kept; });
  const type = { id: 500, changed: 100, fields: ['Front', 'Back'] }, shown = async () => (await anki.decks.list()).languages[0].decks.find(one => one.id === deck.id);
  const publishNext = options => { const bytes = fs.readFileSync(makePackage(anki.root, options)); deck.file = { name: 'deck.apkg', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), urls: ['https://github.com/x/deck.apkg'] }; anki.decks.fetcher = async () => new Response(bytes, { headers: { 'content-length': String(bytes.length) } }); };
  const have = options => { fs.rmSync(home); makeCollection(home, options); };
  publishNext(); anki.decks.add(deck.id); await anki.finish();
  assert.deepEqual([(await shown()).added, (await shown()).update], [true, undefined]);

  /* 用户改了第二条和卡片样式，作者发了新版本，多了一条 */
  have({ notes: [[1, 'mine'], [11, 'a'], [12, 'b', 15]], notetypes: [type] });
  anki.state.fields.get(12).Back = '我写的'; anki.state.css = '我的样式'; anki.state.version = 'v2';
  publishNext({ notes: [[11, 'a'], [12, 'b'], [13, 'c']], stamp: 20, model: { id: 500, mod: 200, flds: ['Front', 'Back'], css: 'v2' } });
  assert.equal((await shown()).update, true);
  anki.decks.add(deck.id, { update: true });
  assert.deepEqual(await anki.finish(), { id: deck.id, update: true, phase: 'done', updated: true, fresh: 1, mine: 1, profile: 'User 1' });
  assert.deepEqual([11, 12, 13].map(id => anki.state.fields.get(id).Back), ['v2', '我写的', 'v2']);
  assert.equal(anki.state.css, '我的样式');
  assert.equal(anki.did('deleteNotes').length, 0);
  assert.equal((await shown()).update, undefined, '更新过就不再提示');

  /* 换成别的一副、动了模板字段：不更新，交给 Anki */
  have({ notes: [[1, 'mine'], [11, 'a'], [12, 'b', 15], [13, 'c', 20]], notetypes: [type] });
  const imported = anki.did('importPackage').length;
  for (const next of [{ notes: [[21, 'x'], [22, 'y'], [23, 'a']] }, { notes: [[11, 'a'], [12, 'b']], model: { id: 500, mod: 300, flds: ['Front', 'Back', 'More'] } }]) { publishNext(next); anki.decks.add(deck.id, { update: true }); assert.equal((await anki.finish()).error, 'DECK_OVERLAPS'); }
  assert.equal(anki.did('importPackage').length, imported);

  fs.rmSync(anki.decks.versionsFile);
  assert.deepEqual([(await shown()).added, (await shown()).update], [true, undefined], '以前就加过、没有记录的');
  anki.decks.add(deck.id, { update: true }); assert.equal((await anki.finish()).phase, 'error');
});

/* 加过 1.0，用户改了第二条（内容和标签）和卡片样式，作者出了 2.0：多一条，标签也换了。again()：重开 MeguLit */
async function readyToUpdate(t, { notes = [[1, 'mine'], [11, 'a'], [12, 'b', 15]], next = {}, ...options } = {}) {
  const anki = fakeAnki(t), deck = catalog()[0].decks.find(one => one.file), kept = deck.file, home = path.join(anki.root, 'Anki2', 'User 1', 'collection.anki2');
  t.after(() => { deck.file = kept; });
  const publishOne = more => { const bytes = fs.readFileSync(makePackage(anki.root, more)); deck.file = { name: 'deck.apkg', size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), urls: ['https://github.com/x/deck.apkg'] }; anki.decks.fetcher = async () => new Response(bytes, { headers: { 'content-length': String(bytes.length) } }); };
  publishOne(); anki.decks.add(deck.id); await anki.finish();
  fs.rmSync(home); makeCollection(home, { notes, notetypes: [{ id: 500, changed: 100, fields: ['Front', 'Back'] }] });
  for (const [id] of notes) if (!anki.state.notes.has(id)) { anki.state.notes.set(id, '我的'); anki.state.fields.set(id, { Back: '自己的' }); }
  anki.state.fields.get(12).Back = '我写的'; anki.state.tags.set(12, ['常错']); anki.state.css = '我的样式'; anki.state.version = 'v2';
  Object.assign(anki.state, options);
  publishOne({ notes: [[11, 'a'], [12, 'b'], [13, 'c']], stamp: 20, model: { id: 500, mod: 200, flds: ['Front', 'Back'], css: 'v2' }, ...next });
  const shown = async () => (await anki.decks.list()).languages[0].decks.find(one => one.id === deck.id);
  const back = id => anki.state.fields.get(id).Back, saved = () => { try { return Object.values(JSON.parse(fs.readFileSync(path.join(anki.root, 'data', 'config', 'anki-deck-restore.json'), 'utf8'))).flatMap(Object.keys).length; } catch { return 0; } };
  return { anki, state: anki.state, shown, back, saved, id: deck.id, update: () => { anki.decks.add(deck.id, { update: true }); return anki.finish(); },
    again: () => { const { fetcher } = anki.decks; anki.decks = new AnkiDecks({ root: anki.root, account: anki.account, runner: anki.runner, fetcher }); } };
}

test('更新导完、还没放回用户改过的就断了：说实话，重开以后自己放回去，再更新一次也还在', async t => {
  const { anki, state, shown, back, saved, update, again } = await readyToUpdate(t);
  let seen = 0;
  state.imported = () => { seen = saved(); state.broken = action => /^(multi|update|addTags|removeTags)/.test(action); };
  const cut = await update();
  assert.deepEqual([cut.phase, back(12), state.css], ['error', 'v2', 'v2'], '新版已经盖过去了');
  state.broken = () => false; state.imported = () => {};
  again(); await shown(); const done = await anki.finish();
  assert.deepEqual([back(11), back(12), state.tags.get(12), state.css], ['v2', '我写的', ['常错'], '我的样式']);
  assert.deepEqual([cut.error, seen, done.restored, saved()], ['DECK_UPDATE_PENDING', 1, true, 0], '导入前就存好了，放完才删');
  assert.equal((await shown()).update, true, '没更新完，还能接着更新');
  assert.equal((await update()).updated, true);
  assert.deepEqual([back(12), state.tags.get(12), state.css, (await shown()).update], ['我写的', ['常错'], '我的样式', undefined]);
});

test('放回到一半断了：接着放剩下的，用户后来又改的不盖', async t => {
  const { anki, state, shown, back, update, again } = await readyToUpdate(t, { notes: [[1, 'mine'], [11, 'a', 15], [12, 'b', 15]] });
  state.fields.get(11).Back = '第一条';
  state.broken = (action, params) => action === 'updateNoteFields' && params.note.id === 12;
  assert.equal((await update()).phase, 'error');
  assert.deepEqual([back(11), back(12)], ['第一条', 'v2']);
  state.broken = () => false;
  await anki.account.call('updateNoteFields', { note: { id: 11, fields: { Back: '后来又改的' } } });
  again(); await shown(); await anki.finish();
  assert.deepEqual([back(11), back(12), state.css], ['后来又改的', '我写的', '我的样式']);
});

test('导入时 Anki 换了用户：不往别的用户里写，换回来再放', async t => {
  const { anki, state, shown, back, saved, update } = await readyToUpdate(t);
  state.imported = () => { state.profile = 'Work'; };
  const cut = await update(), writes = () => state.calls.filter(([action]) => /^(updateNote|updateModel|addTags|removeTags)/.test(action)).length;
  await shown();
  assert.equal(writes(), 0);
  state.profile = 'User 1'; await shown(); await anki.finish();
  assert.deepEqual([back(12), state.css, cut.error, saved()], ['我写的', '我的样式', 'DECK_UPDATE_PENDING', 0]);
});

test('更新后标签和原来一模一样；卡片模板改过名字的，样式也放得回去', async t => {
  const { state, back, update } = await readyToUpdate(t, { model: '我的模板' });
  const done = await update();
  assert.deepEqual([state.tags.get(12), back(12), state.css, done.phase], [['常错'], '我写的', '我的样式', 'done']);
});

test('更新里新词的编号被用户的笔记占了：认得出哪条是新来的，没成时只删它', async t => {
  const taken = { notes: [[1, 'mine'], [11, 'a'], [12, 'b', 15], [13, 'theirs']] }, good = await readyToUpdate(t, taken), done = await good.update();
  assert.deepEqual([done.updated, done.fresh, good.back(13), good.back(1012)], [true, 1, '自己的', 'v2']);
  const bad = await readyToUpdate(t, taken);
  bad.state.imported = () => { throw Error('AnkiConnect：broken'); };
  const failed = await bad.update();
  assert.deepEqual([failed.error, bad.anki.did('deleteNotes').map(call => call[1].notes), bad.back(13), bad.back(12)], ['DECK_UPDATE_FAILED', [[1012]], '自己的', '我写的']);
});

test('新版换了另一种卡片模板：Anki 不会换旧笔记的内容，不当作更新', async t => {
  const { anki, update } = await readyToUpdate(t, { next: { model: { id: 600, mod: 200, flds: ['Front', 'Back'] } } });
  const imported = anki.did('importPackage').length;
  assert.equal((await update()).error, 'DECK_OVERLAPS');
  assert.equal(anki.did('importPackage').length, imported);
});

test('存下用户改过的内容没成功就不导入', async t => {
  const { anki, state, update } = await readyToUpdate(t), imported = anki.did('importPackage').length;
  fs.mkdirSync(path.join(anki.root, 'data', 'config', 'anki-deck-restore.json.new'));
  assert.equal((await update()).error, 'DECK_NOT_IMPORTED');
  assert.deepEqual([anki.did('importPackage').length, state.fields.get(12).Back], [imported, '我写的']);
});

test('下载到的文件和登记的不一样就不导入', async t => {
  const anki = fakeAnki(t), deck = catalog()[0].decks.find(one => one.file), kept = deck.file;
  t.after(() => { deck.file = kept; });
  deck.file = { name: 'deck.apkg', size: 4, sha256: '0'.repeat(64), urls: ['https://github.com/x/deck.apkg'] };
  anki.decks.fetcher = async () => new Response(Buffer.from('fake'), { headers: { 'content-length': '4' } });
  anki.decks.add(deck.id);
  assert.equal((await anki.finish()).error, 'DECK_DOWNLOAD_FAILED');
  assert.equal(anki.did('importPackage').length, 0);
});

test('导到一半失败：刚进去的删掉，用户自己的卡片还在', async t => {
  const anki = fakeAnki(t, { take: 1 });
  assert.equal((await anki.bring(makePackage(anki.root))).error, 'DECK_IMPORT_FAILED');
  assert.deepEqual([...anki.state.notes.keys()], [1]);
  assert.deepEqual(anki.did('deleteNotes').map(call => call[1].notes), [[11]]);
});

test('导入时正好做了一张卡：不拿它凑数，少导一条照样算没成，那张卡留着', async t => {
  const anki = fakeAnki(t, { take: 1, mined: 77 });
  assert.equal((await anki.bring(makePackage(anki.root))).error, 'DECK_IMPORT_FAILED');
  assert.deepEqual([...anki.state.notes.keys()], [1, 77]);
});

test('会动到已有的笔记、模板、牌组或牌组设置时不导入，交给 Anki 自己的窗口', async t => {
  const folder = temp(t), pack = read(makePackage(folder), folder), against = (collection, one = pack) => { const file = path.join(folder, 'c.db'); fs.rmSync(file, { force: true }); return compare(one, makeCollection(file, collection)).kind; };
  const type = { id: 500, changed: 100, fields: ['Front', 'Back'] };
  assert.equal(against({}), 'free');
  assert.equal(against({ notetypes: [type] }), 'free', '同一种模板，包里的不更新');
  assert.equal(against({ notes: [[1, 'mine'], [2, 'a']] }), 'overlap');
  assert.equal(against({ notes: [[1, 'mine'], [11, 'theirs']] }), 'overlap', '编号被用户的笔记占了，Anki 会另给一个，撤的时候认不出');
  assert.equal(against({ notetypes: [{ ...type, changed: 99 }] }), 'overlap', '包里的模板更新，会盖过用户的');
  assert.equal(against({ notetypes: [{ ...type, fields: ['Front', 'Back', 'Note'] }] }), 'overlap', '用户改过字段，新版 Anki 会合并');
  const optioned = read(makePackage(folder, { conf: 77 }), folder);
  assert.equal(against({ decks: ['Default', 'Deck::One'] }), 'free');
  assert.equal(against({ decks: ['Default', 'Deck::One'] }, optioned), 'overlap');
  assert.equal(against({ options: [1, 77] }, optioned), 'overlap');

  const anki = fakeAnki(t, { collection: { notes: [[1, 'a']] } });
  const result = await anki.bring(makePackage(anki.root));
  assert.deepEqual([result.error, result.same, result.canOpen], ['DECK_OVERLAPS', 1, true]);
  assert.equal(anki.did('importPackage').length, 0);
  assert.equal(anki.runner.shown, 0, '没点之前不露 Anki 窗口');
  await anki.decks.openInAnki();
  assert.equal(anki.runner.shown, 1);
  assert.match(anki.did('guiImportFile')[0][1].path, /^[^\\]+deck\.apkg$/);
});

test('带别人复习进度的交给 Anki；整份收藏的导出和别的文件不收', async t => {
  const anki = fakeAnki(t);
  assert.equal((await anki.bring(makePackage(anki.root, { studied: true }))).error, 'DECK_HAS_PROGRESS');
  const broken = path.join(anki.root, 'broken.apkg'); fs.writeFileSync(broken, 'not a zip');
  assert.equal((await anki.bring(broken)).error, 'DECK_FILE_BROKEN');
  for (const name of ['all.colpkg', 'collection.apkg', 'words.txt']) { const file = path.join(anki.root, name); fs.writeFileSync(file, 'x'); assert.throws(() => anki.decks.bring(file), /DECK_FILE_KIND/); }
  assert.equal(anki.did('importPackage').length, 0);
});

test('新版 Anki 导出的包转成 AnkiConnect 读得懂的再导：卡片、模板、媒体都在，作者的选项不带，原件不动', async t => {
  const folder = temp(t), source = makeModernPackage(folder), before = fs.readFileSync(source), turned = await legacy(source, folder);
  assert.ok(before.equals(fs.readFileSync(source)));
  const pack = read(turned, folder), raw = fs.readFileSync(turned);
  assert.deepEqual([[...pack.guids], pack.cards, pack.studied, [...pack.decks.keys()]], [['a', 'b'], 2, false, ['Deck', 'Deck::One']], '作者停用的卡不算别人的复习进度');
  /* 旧格式：收藏不再压缩，模板和牌组是 col 里的 JSON，媒体按编号存原样的字节 */
  const at = raw.indexOf('SQLite format 3'), size = raw.readUInt16BE(at + 16) * raw.readUInt32BE(at + 28), db = new DatabaseSync(database(path.join(folder, 'seen.db'), () => {}));
  db.close(); fs.writeFileSync(path.join(folder, 'seen.db'), raw.subarray(at, at + size));
  const seen = new DatabaseSync(path.join(folder, 'seen.db')), col = seen.prepare('SELECT * FROM col').get(); seen.close();
  const models = JSON.parse(col.models), [deck] = Object.values(JSON.parse(col.decks));
  assert.equal(col.ver, 11);
  assert.deepEqual(Object.keys(models), ['500'], '没用到的模板不带进去');
  assert.deepEqual([models[500].css, models[500].flds.map(one => one.name), models[500].tmpls[0].qfmt, models[500].tmpls[0].afmt], ['.card{color:red}', ['Front', 'Back'], '{{Front}}', '{{Back}}']);
  assert.deepEqual([deck.name, deck.desc, deck.conf, Object.keys(JSON.parse(col.dconf))], ['Deck::One', 'by the author', 1, ['1']]);
  assert.ok(raw.includes('{"0":"a.mp3"}') && raw.includes('sound'));
  assert.equal(await legacy(makePackage(folder), folder), null, '本来就是旧格式的不用转');

  const anki = fakeAnki(t), done = await anki.bring(makeModernPackage(anki.root));
  assert.deepEqual([done.phase, done.notes], ['done', 2]);
  assert.deepEqual(fs.readdirSync(path.join(anki.root, 'data', 'cache', 'anki-decks')), [], '转出来的临时文件删掉了');
  assert.equal((await fakeAnki(t).bring(makeModernPackage(temp(t), { reps: 3 }))).error, 'DECK_HAS_PROGRESS');
});

test('Anki 账号：说得出现在是谁、上次同步；切换后是另一个用户', async t => {
  const at = Date.UTC(2026, 11, 31), anki = fakeAnki(t, { collection: { synced: at } });
  const status = await anki.account.status();
  assert.deepEqual([status.profile, status.profiles, status.syncedAt, status.login], ['User 1', ['User 1', 'Work'], at, '']);
  assert.deepEqual(await anki.account.switch('Work'), { profile: 'Work' });
  assert.equal((await anki.account.status()).profile, 'Work');
  await assert.rejects(anki.account.switch('Nobody'), /ANKI_PROFILE_MISSING/);
});

test('同步：没登录、要选留哪边、没网分得开；出过这两种问题后不再自动同步，也不打开窗口', async t => {
  let clock = Date.now();
  for (const [message, result, login, again] of [['AnkiConnect：sync: auth not configured', 'login', 'out', 1], ['AnkiConnect：Sync status 2 not one of [0, 1] - see', 'choose', 'in', 1], ['AnkiConnect：network', 'failed', '', 2], [null, 'ok', 'in', 2]]) {
    const anki = fakeAnki(t, { sync: message });
    assert.deepEqual(await anki.account.sync(), { result });
    assert.equal((await anki.account.status()).login, login, result);
    anki.account.now = () => (clock += 1e6);
    await anki.account.auto();
    assert.equal(anki.did('sync').length, again, result);
    assert.equal(anki.runner.shown, 0);
  }
});

test('自动同步默认关着；关着时复习完不同步', async t => {
  assert.equal(require('../core/v4-config.cjs').cleanV4({}).ankiWebAutoSync, false);
  const anki = fakeAnki(t);
  anki.account.config = { ankiWebAutoSync: false };
  await anki.account.auto();
  assert.equal(anki.did('sync').length, 0);
});

test('Anki 没开时列表也先拿得到，不等 Anki', async t => {
  const anki = fakeAnki(t); anki.state.calls.length = 0;
  const list = await anki.decks.list({ quick: true });
  assert.deepEqual([anki.state.calls.length, list.languages.length, list.groups.length > 0], [0, catalog().length, true]);
});

test('卡组说明只写查得到的；按考试分组，释义是界面语言的排前面', async () => {
  const { deckFacts, groupDecks } = await import('../web/recommended-decks.js');
  assert.deepEqual(deckFacts({ by: 'a', words: 1500, about: true, meanings: ['en'], audio: true }, 'zh'), ['a', '约 1,500 词', '英语释义', '有发音']);
  assert.deepEqual(deckFacts({ meanings: ['zh'] }, 'zh'), ['AnkiWeb', '中文释义']);
  const decks = [{ id: 1, group: 'ielts', meanings: ['en'] }, { id: 2, group: 'ielts', meanings: ['zh'] }, { id: 3, group: 'start', meanings: ['en'] }], groups = [{ id: 'start' }, { id: 'jlpt' }, { id: 'ielts' }];
  const sorted = locale => groupDecks(decks, groups, locale).map(([group, some]) => [group.id, some.map(deck => deck.id)]);
  assert.deepEqual(sorted('zh'), [['start', [3]], ['ielts', [2, 1]]]);
  assert.deepEqual(sorted('en'), [['start', [3]], ['ielts', [1, 2]]]);
});
