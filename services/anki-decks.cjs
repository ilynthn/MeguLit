// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 推荐卡组：列表在 recommended-decks.json。添加 = 从表里登记的地址下载、核对大小和 SHA-256、备份用户的收藏、确认碰不到已有的卡片，
   再让用户自己的 Anki 导入。导入失败就把刚进去的那些删掉。拖进来的 .apkg 走同一条路。
   更新：列表里的文件和上次加的那份 SHA-256 不一样就能更新，导同一副的新版本。Anki 按 guid 认出同一条，只换内容，卡片和复习记录不动；
   用户改过的笔记、标签和卡片样式导完放回原样。一次只做一件，页面用 status() 看进度。 */
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const { read, legacy, compare, wholeCollection, problem } = require('./anki-package.cjs');
const { safe } = require('./anki-account.cjs');

const lookOf = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const IMPORT_MS = 30 * 60000, KEEP = 3;
/* 自己做的卡组先登记大小和 SHA-256，传上去之前地址写「待上传」：没有真实地址的不进列表，也就谁都看不到、加不了 */
const ready = ({ file }) => !file || file.urls?.length > 0 && file.urls.every(url => /^https:\/\/[\w.-]+\.[a-z]+\/\S+\.apkg$/.test(url));
const publish = languages => languages.map(one => ({ ...one, decks: one.decks.filter(ready) }));
let listed = null;
const catalog = () => listed ||= publish(require('./recommended-decks.json').languages);
const find = id => { for (const { decks } of catalog()) { const deck = decks.find(one => one.id === id); if (deck) return deck; } return null; };
let job = null, state = { phase: 'idle' };

class AnkiDecks {
  constructor({ root, account, runner, fetcher, wait = account?.wait }) { Object.assign(this, { root, account, runner, fetcher, wait }); }
  call(...args) { return this.account.call(...args); }
  get folder() { return path.join(this.root, 'data', 'cache', 'anki-decks'); }
  get addedFile() { return path.join(this.root, 'data', 'config', 'anki-added-decks.json'); }
  readAdded() { try { return JSON.parse(fs.readFileSync(this.addedFile, 'utf8')) || {}; } catch { return {}; } }
  /* 加的是哪个文件，另放一份：{ 用户: { 卡组: { sha256, stamp, looks } } }。以前加的没有这份记录，就不提示更新 */
  get versionsFile() { return path.join(this.root, 'data', 'config', 'anki-deck-versions.json'); }
  readVersions() { try { return JSON.parse(fs.readFileSync(this.versionsFile, 'utf8')) || {}; } catch { return {}; } }
  write(file, all, profile, id, value) {
    (all[profile] ||= {})[id] = value;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(all));
  }
  remember(profile, id, noteId) { this.write(this.addedFile, this.readAdded(), profile, id, noteId); }
  rememberVersion(profile, id, version) { this.write(this.versionsFile, this.readVersions(), profile, id, version); }
  status() { return { ...state }; }
  /* 已添加：Anki 里有这副卡组的牌组而且不是空的，或者 MeguLit 导进去的那批卡还在（用户可能改过牌组的名字） */
  async added() {
    let open;
    try { open = await this.account.current(); if (!open) return []; } catch { return null; }
    const names = new Set(await this.call('deckNames')), known = catalog().flatMap(({ decks }) => decks), here = new Set();
    for (const deck of known) for (const name of deck.decks || []) if (names.has(name) && (await this.call('findCards', { query: 'deck:"' + name.replace(/["\\*_]/g, '\\$&') + '"' })).length) here.add(deck.id);
    const kept = Object.entries(this.readAdded()[open.profile] || {}).filter(([id]) => !here.has(id));
    if (kept.length) { const notes = await this.call('notesInfo', { notes: kept.map(one => one[1]) }); kept.forEach(([id], i) => { if (notes[i]?.noteId) here.add(id); }); }
    const versions = this.readVersions()[open.profile] || {};
    return known.filter(deck => here.has(deck.id)).map(deck => ({ id: deck.id, update: !!deck.file && !!versions[deck.id] && versions[deck.id].sha256 !== deck.file.sha256 }));
  }
  /* quick：不问 Anki，只要列表本身；Anki 没开或正忙时页面也马上有东西看 */
  async list({ quick } = {}) {
    const added = quick ? null : await this.added();
    return { connected: added !== null, groups: require('./recommended-decks.json').groups, languages: catalog().map(({ language, decks }) => ({ language, decks: decks.map(({ file, decks: names, license: _, ...deck }) => ({ ...deck, names, added: !!added?.some(one => one.id === deck.id), ...(added?.some(one => one.id === deck.id && one.update) && { update: true }), ...(file && { bytes: file.size }) })) })), job: this.status() };
  }
  start(task, run) {
    if (job) throw problem('DECK_BUSY');
    state = { ...task, phase: 'starting' };
    job = run().then(done => { state = { ...task, phase: 'done', ...done }; }, error => {
      state = { ...task, phase: 'error', error: /^(DECK|ANKI)_[A-Z_]+$/.test(error.code || error.message) ? error.code || error.message : 'DECK_IMPORT_FAILED', detail: String(error.message || error).slice(0, 200), ...(error.file && { canOpen: true }), ...(error.same && { same: error.same }) };
      AnkiDecks.handoff = error.file || '';
    }).finally(() => { job = null; });
    return this.status();
  }
  step(phase, more) { state = { ...state, phase, ...more }; }
  add(id, { update = false } = {}) {
    const deck = find(id);
    if (!deck?.file) throw problem('DECK_UNKNOWN');
    return this.start({ id, ...(update && { update }) }, async () => {
      await this.connect();
      const file = path.join(this.folder, deck.file.name);
      fs.mkdirSync(this.folder, { recursive: true });
      for (const left of fs.readdirSync(this.folder)) if (!left.startsWith(deck.file.name + '.part')) fs.rmSync(path.join(this.folder, left), { force: true });
      this.step('downloading', { received: 0, total: deck.file.size });
      try {
        await require('../core/fast-download.cjs').download({ urls: deck.file.urls, dest: file, size: deck.file.size, sha256: deck.file.sha256, ...(this.fetcher && { fetch: this.fetcher }), onProgress: ({ received }) => this.step('downloading', { received }) });
      } catch (error) { throw problem('DECK_DOWNLOAD_FAILED', { message: String(error.last?.message || error.message) }); }
      const done = await this.bringIn(file, { id, update, sha256: deck.file.sha256 });
      fs.rmSync(file, { force: true });
      return done;
    });
  }
  /* 用户自己下好拖进来的 */
  bring(file) {
    if (typeof file !== 'string' || !path.isAbsolute(file) || wholeCollection(file) || !/\.apkg$/i.test(file) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw problem('DECK_FILE_KIND');
    return this.start({ name: path.basename(file) }, async () => { await this.connect(); return this.bringIn(file, {}); });
  }
  async connect() { await this.runner?.reconnect({ timeout: 90000 }); }
  async backup(open) {
    const folder = path.join(this.root, 'data', 'anki-backups', safe(open.profile));
    fs.mkdirSync(folder, { recursive: true });
    const file = path.join(folder, new Date().toISOString().replace(/[:.]/g, '-') + '.anki2');
    let copy;
    try { copy = await this.account.copy(open.collection, file); } catch { throw problem('ANKI_BACKUP_FAILED'); }
    const old = fs.readdirSync(folder).filter(name => name.endsWith('.anki2')).sort().slice(0, -KEEP);
    for (const name of old) for (const end of ['', '-wal', '-shm']) fs.rmSync(path.join(folder, name + end), { force: true });
    return { file, notes: copy.notes };
  }
  async bringIn(source, { id, update, sha256 }) {
    const open = await this.account.current();
    if (!open) throw problem('ANKI_PROFILE_NEEDED');
    this.step('checking', { profile: open.profile });
    fs.mkdirSync(this.folder, { recursive: true });
    let turned = null, pack;
    try {
      try { turned = await legacy(source, this.folder); pack = read(turned || source, this.folder); } catch (error) {
        if (error.code !== 'DECK_NEEDS_ANKI') throw error;
        await this.backup(open);
        throw problem('DECK_NEEDS_ANKI', { file: source });
      }
      return await this.importPack(open, pack, { id, update, sha256, file: turned || source, source });
    } finally { if (turned) fs.rmSync(turned, { force: true }); }
  }
  /* file：AnkiConnect 导的那份；source：用户手里的原件，要在 Anki 里导时给它 */
  async importPack(open, pack, { id, update, sha256, file, source }) {
    const backup = await this.backup(open), all = () => this.call('findNotes', { query: 'deck:*' }, { timeout: 120000 });
    const before = new Set(await all()), decksBefore = new Set(await this.call('deckNames'));
    /* 抄的和 Anki 现在的对不上，说明抄的那会儿收藏正在变 */
    if (before.size !== backup.notes) throw problem('ANKI_BACKUP_FAILED');
    const last = update ? this.readVersions()[open.profile]?.[id] : null;
    if (update && !last) throw problem('DECK_UNKNOWN');
    const meets = compare(pack, backup.file, last ? { since: last.stamp } : {});
    if (meets.kind === 'exists') { if (id) await this.rememberExisting(open.profile, id, pack, before); return { already: true }; }
    if (meets.kind === 'overlap' || pack.studied) throw problem(pack.studied ? 'DECK_HAS_PROGRESS' : 'DECK_OVERLAPS', { file: source, same: meets.same });
    if ((await this.account.current())?.profile !== open.profile) throw problem('ANKI_PROFILE_CHANGED');
    const mine = last && await this.keepMine(meets, last);
    this.step('importing');
    let failure = null;
    try { await this.call('importPackage', { path: file }, { timeout: IMPORT_MS }); } catch (error) { failure = error; }
    await this.answering();
    if ((await this.account.current())?.profile !== open.profile) throw problem('ANKI_PROFILE_CHANGED');
    if (mine) await this.putBack(mine);
    /* 导入这段时间用户也可能在制卡：只数、只删这个包里的（编号不会被 Anki 换掉，见 compare） */
    const after = await all(), fresh = after.filter(note => !before.has(note) && pack.noteIds.has(note)), still = new Set(after);
    const wanted = pack.guids.size - (last ? meets.same : 0);
    /* 只有 Anki 自己说没成才算；连接先断了的，导入多半照样做完 */
    if (last && /^AnkiConnect/.test(failure?.message) || fresh.length < wanted) {
      await this.undo(fresh, pack, decksBefore);
      throw problem('DECK_IMPORT_FAILED', { message: failure?.message || `${fresh.length}/${wanted}` });
    }
    const ours = fresh[0];
    if (id && ours) this.remember(open.profile, id, ours);
    if (id && sha256) this.rememberVersion(open.profile, id, { sha256, stamp: pack.stamp, looks: { ...await this.looks(pack.names), ...mine?.kept } });
    if ([...before].some(note => !still.has(note))) throw problem('ANKI_NOTES_MISSING', { message: backup.file });
    return last ? { updated: true, fresh: fresh.length, mine: meets.edited.length, profile: open.profile } : { notes: pack.guids.size, cards: pack.cards, profile: open.profile };
  }
  /* 每种模板现在的样子，记一个摘要：下次更新时和它不一样，就是用户改过 */
  async look(modelName) { return { css: (await this.call('modelStyling', { modelName })).css, templates: await this.call('modelTemplates', { modelName }) }; }
  async looks(names) { const out = {}; for (const name of names) try { out[name] = lookOf(await this.look(name)); } catch { /* 改了名字的认不出来 */ } return out; }
  /* 新版本会盖过去的、用户自己的东西，先拿在手里 */
  async keepMine({ edited, types }, last) {
    const notes = (edited.length ? await this.call('notesInfo', { notes: edited }, { timeout: 120000 }) : []).filter(note => note.noteId), styles = [], kept = {};
    for (const name of types) { const look = await this.look(name); if (last.looks?.[name] !== lookOf(look)) { styles.push({ name, ...look }); kept[name] = last.looks?.[name] || ''; } }
    return { notes, styles, kept };
  }
  async putBack({ notes, styles }) {
    for (const { noteId: id, fields, tags } of notes) {
      await this.call('updateNoteFields', { note: { id, fields: Object.fromEntries(Object.entries(fields).map(([name, one]) => [name, one.value])) } });
      if (tags.length) await this.call('addTags', { notes: [id], tags: tags.join(' ') });
    }
    for (const { name, css, templates } of styles) { await this.call('updateModelStyling', { model: { name, css } }); await this.call('updateModelTemplates', { model: { name, templates } }); }
  }
  async rememberExisting(profile, id, pack, before) { const note = [...before].find(one => pack.noteIds.has(one)); if (note) this.remember(profile, id, note); }
  /* 导入时 Anki 一直忙，可能先断了这次连接：等到它又答话为止 */
  async answering() {
    for (let i = 0; i < 600; i++) { try { await this.call('getActiveProfile'); return; } catch { await this.wait(1000); } }
    throw problem('ANKI_OFFLINE');
  }
  /* 只删这次新出现、而且确实是这个包里的笔记；牌组只删这次新出现而且已经空了的 */
  async undo(notes, pack, decksBefore) {
    if (notes.length) await this.call('deleteNotes', { notes }, { timeout: 120000 });
    const empty = [];
    for (const name of await this.call('deckNames')) if (!decksBefore.has(name) && pack.decks.has(name) && !(await this.call('findCards', { query: 'deck:"' + name.replace(/["\\*_]/g, '\\$&') + '"' })).length) empty.push(name);
    if (empty.length) await this.call('deleteDecks', { decks: empty, cardsToo: true });
  }
  /* 交给 Anki 自己的导入窗口，由用户在那里决定 */
  async openInAnki() {
    const file = AnkiDecks.handoff;
    if (!file || !fs.existsSync(file)) throw problem('DECK_FILE_KIND');
    await this.runner.show();
    await this.call('guiImportFile', { path: file.replaceAll('\\', '/') }, { timeout: 120000 });
    return { opened: true, focused: false, shortcut: 'overview' };
  }
}
const importing = () => !!job;
module.exports = { AnkiDecks, catalog, publish, find, importing };
