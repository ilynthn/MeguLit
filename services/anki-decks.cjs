// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 推荐卡组：列表在 recommended-decks.json。添加 = 从表里登记的地址下载、核对大小和 SHA-256、备份用户的收藏、确认碰不到已有的卡片，
   再让用户自己的 Anki 导入。导入失败就把刚进去的那些删掉。拖进来的 .apkg 走同一条路。一次只做一件，页面用 status() 看进度。 */
const fs = require('node:fs'), path = require('node:path');
const { read, legacy, compare, wholeCollection, problem } = require('./anki-package.cjs');
const { safe } = require('./anki-account.cjs');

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
  remember(profile, id, noteId) {
    const all = this.readAdded();
    (all[profile] ||= {})[id] = noteId;
    fs.mkdirSync(path.dirname(this.addedFile), { recursive: true });
    fs.writeFileSync(this.addedFile, JSON.stringify(all));
  }
  status() { return { ...state }; }
  /* 已添加：Anki 里有这副卡组的牌组而且不是空的，或者 MeguLit 导进去的那批卡还在（用户可能改过牌组的名字） */
  async added() {
    let open;
    try { open = await this.account.current(); if (!open) return []; } catch { return null; }
    const names = new Set(await this.call('deckNames')), known = catalog().flatMap(({ decks }) => decks), here = new Set();
    for (const deck of known) for (const name of deck.decks || []) if (names.has(name) && (await this.call('findCards', { query: 'deck:"' + name.replace(/["\\*_]/g, '\\$&') + '"' })).length) here.add(deck.id);
    const kept = Object.entries(this.readAdded()[open.profile] || {}).filter(([id]) => !here.has(id));
    if (kept.length) { const notes = await this.call('notesInfo', { notes: kept.map(one => one[1]) }); kept.forEach(([id], i) => { if (notes[i]?.noteId) here.add(id); }); }
    return [...here];
  }
  /* quick：不问 Anki，只要列表本身；Anki 没开或正忙时页面也马上有东西看 */
  async list({ quick } = {}) {
    const added = quick ? null : await this.added();
    return { connected: added !== null, groups: require('./recommended-decks.json').groups, languages: catalog().map(({ language, decks }) => ({ language, decks: decks.map(({ file, decks: names, license: _, ...deck }) => ({ ...deck, names, added: !!added?.includes(deck.id), ...(file && { bytes: file.size }) })) })), job: this.status() };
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
  add(id) {
    const deck = find(id);
    if (!deck?.file) throw problem('DECK_UNKNOWN');
    return this.start({ id }, async () => {
      await this.connect();
      const file = path.join(this.folder, deck.file.name);
      fs.mkdirSync(this.folder, { recursive: true });
      for (const left of fs.readdirSync(this.folder)) if (!left.startsWith(deck.file.name + '.part')) fs.rmSync(path.join(this.folder, left), { force: true });
      this.step('downloading', { received: 0, total: deck.file.size });
      try {
        await require('../core/fast-download.cjs').download({ urls: deck.file.urls, dest: file, size: deck.file.size, sha256: deck.file.sha256, ...(this.fetcher && { fetch: this.fetcher }), onProgress: ({ received }) => this.step('downloading', { received }) });
      } catch (error) { throw problem('DECK_DOWNLOAD_FAILED', { message: String(error.last?.message || error.message) }); }
      const done = await this.bringIn(file, { id });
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
  async bringIn(source, { id }) {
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
      return await this.importPack(open, pack, { id, file: turned || source, source });
    } finally { if (turned) fs.rmSync(turned, { force: true }); }
  }
  /* file：AnkiConnect 导的那份；source：用户手里的原件，要在 Anki 里导时给它 */
  async importPack(open, pack, { id, file, source }) {
    const backup = await this.backup(open), all = () => this.call('findNotes', { query: 'deck:*' }, { timeout: 120000 });
    const before = new Set(await all()), decksBefore = new Set(await this.call('deckNames'));
    /* 抄的和 Anki 现在的对不上，说明抄的那会儿收藏正在变 */
    if (before.size !== backup.notes) throw problem('ANKI_BACKUP_FAILED');
    const meets = compare(pack, backup.file);
    if (meets.kind === 'exists') { if (id) await this.rememberExisting(open.profile, id, pack, before); return { already: true }; }
    if (meets.kind === 'overlap' || pack.studied) throw problem(pack.studied ? 'DECK_HAS_PROGRESS' : 'DECK_OVERLAPS', { file: source, same: meets.same });
    if ((await this.account.current())?.profile !== open.profile) throw problem('ANKI_PROFILE_CHANGED');
    this.step('importing');
    let failure = null;
    try { await this.call('importPackage', { path: file }, { timeout: IMPORT_MS }); } catch (error) { failure = error; }
    await this.answering();
    if ((await this.account.current())?.profile !== open.profile) throw problem('ANKI_PROFILE_CHANGED');
    const after = await all(), fresh = after.filter(note => !before.has(note)), still = new Set(after);
    if (fresh.length < pack.guids.size) {
      await this.undo(fresh.filter(note => pack.noteIds.has(note)), pack, decksBefore);
      throw problem('DECK_IMPORT_FAILED', { message: failure?.message || `${fresh.length}/${pack.guids.size}` });
    }
    const ours = fresh.find(note => pack.noteIds.has(note));
    if (id && ours) this.remember(open.profile, id, ours);
    if ([...before].some(note => !still.has(note))) throw problem('ANKI_NOTES_MISSING', { message: backup.file });
    return { notes: pack.guids.size, cards: pack.cards, profile: open.profile };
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
module.exports = { AnkiDecks, catalog, publish, find };
