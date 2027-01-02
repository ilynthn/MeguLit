// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 读 .apkg（一个 zip，里面是一份 Anki 收藏和媒体），以及把它和用户自己的收藏比对：直接导入会不会动到已有的东西。
   AnkiConnect 的 importPackage 没有选项：同一条笔记、同一种卡片模板、同名牌组会用包里较新的那份盖过去，新版 Anki 还会合并改过字段的模板。
   所以只要碰得上就不由 MeguLit 导，交给 Anki 自己的导入窗口。 */
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), { createHash } = require('node:crypto');

const problem = (code, more) => Object.assign(Error(code), { code, ...more });
const MAX_COLLECTION = 1 << 30;

function readAt(fd, length, position) {
  const buffer = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const count = fs.readSync(fd, buffer, done, length - done, position + done);
    if (!count) throw problem('DECK_FILE_BROKEN');
    done += count;
  }
  return buffer;
}

/* zip 目录里的名字，和按名字取一份内容 */
function openZip(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size, tailSize = Math.min(size, 65557), tail = readAt(fd, tailSize, size - tailSize);
    const end = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
    if (end < 0) throw problem('DECK_FILE_BROKEN');
    const count = tail.readUInt16LE(end + 10), length = tail.readUInt32LE(end + 12), start = tail.readUInt32LE(end + 16);
    if (count === 0xffff || start === 0xffffffff || start + length > size) throw problem('DECK_NEEDS_ANKI');
    const table = readAt(fd, length, start), entries = new Map();
    for (let at = 0, i = 0; i < count; i++) {
      if (table.readUInt32LE(at) !== 0x02014b50) throw problem('DECK_FILE_BROKEN');
      const nameLength = table.readUInt16LE(at + 28);
      entries.set(table.toString('utf8', at + 46, at + 46 + nameLength), {
        method: table.readUInt16LE(at + 10), packed: table.readUInt32LE(at + 20), size: table.readUInt32LE(at + 24), at: table.readUInt32LE(at + 42)
      });
      at += 46 + nameLength + table.readUInt16LE(at + 30) + table.readUInt16LE(at + 32);
    }
    return {
      names: [...entries.keys()],
      read(name) {
        const entry = entries.get(name);
        if (!entry) return null;
        if (entry.size > MAX_COLLECTION) throw problem('DECK_NEEDS_ANKI');
        const head = readAt(fd, 30, entry.at), raw = readAt(fd, entry.packed, entry.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28));
        const data = entry.method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_COLLECTION }) : raw;
        if (data.length !== entry.size) throw problem('DECK_FILE_BROKEN');
        return data;
      },
      close: () => fs.closeSync(fd)
    };
  } catch (error) { fs.closeSync(fd); throw error; }
}

const open = file => new (require('node:sqlite').DatabaseSync)(file);
const withFile = (data, folder, use) => {
  const file = path.join(folder, `package-${process.pid}-${Date.now()}.anki2`);
  fs.writeFileSync(file, data);
  let db;
  try { db = open(file); return use(db); } finally { db?.close(); for (const end of ['', '-wal', '-shm', '-journal']) fs.rmSync(file + end, { force: true }); }
};
const shape = (fields, templates) => JSON.stringify([fields, templates].map(list => list.map(one => one.name)));
/* 一种模板的样子（样式和各张卡的正反面）记成一个摘要。templates 照 AnkiConnect 的写法：{ 卡名: { Front, Back } } */
const lookOf = ({ css, templates }) => createHash('sha256').update(JSON.stringify([css, Object.entries(templates).map(([name, { Front, Back }]) => [name, Front, Back])]).normalize('NFC')).digest('hex');
const parents = name => name.split('::').map((_, i, parts) => parts.slice(0, i + 1).join('::'));

/* 整份收藏的导出会换掉用户的全部卡片，Anki 按文件名认它，这里一律不收 */
const wholeCollection = file => /\.colpkg$/i.test(file) || /^(collection|backup-.*)\.apkg$/i.test(path.basename(file));

function read(file, folder) {
  if (wholeCollection(file) || !/\.apkg$/i.test(file)) throw problem('DECK_FILE_KIND');
  let zip;
  try { zip = openZip(file); } catch (error) { throw error.code?.startsWith('DECK_') ? error : problem('DECK_FILE_BROKEN'); }
  try {
    const names = new Set(zip.names), legacy = ['collection.anki21', 'collection.anki2'].find(name => names.has(name));
    /* 新格式里的 collection.anki2 只是一张「请升级」的占位卡，先过一遍 legacy() */
    if (names.has('collection.anki21b')) throw problem('DECK_NEEDS_ANKI');
    if (!legacy || !names.has('media')) throw problem('DECK_FILE_BROKEN');
    return withFile(zip.read(legacy), folder, db => {
      const info = db.prepare('SELECT models, decks, dconf FROM col').get();
      const models = JSON.parse(info.models), decks = JSON.parse(info.decks), notes = db.prepare('SELECT id, guid, mid, mod FROM notes').all(), types = new Set(notes.map(note => note.mid));
      const cards = db.prepare('SELECT did, COUNT(*) n FROM cards GROUP BY did').all(), used = new Map();
      for (const { did } of cards) for (const name of parents(decks[did].name)) {
        const own = Object.values(decks).find(deck => deck.name === name);
        used.set(name, { description: own?.desc || '', options: Number(own?.conf || 1) });
      }
      return {
        stamp: notes.reduce((latest, note) => Math.max(latest, note.mod), 0), mods: new Map(notes.map(note => [note.guid, note.mod])), guids: new Set(notes.map(note => note.guid)), noteIds: new Set(notes.map(note => note.id)), list: notes, cards: cards.reduce((sum, row) => sum + row.n, 0),
        /* 没有笔记用的模板 Anki 不导 */
        models: new Map(Object.entries(models).filter(([id]) => types.has(Number(id))).map(([id, model]) => [Number(id), { changed: Number(model.mod) || 0, shape: shape(model.flds, model.tmpls), look: lookOf({ css: model.css, templates: Object.fromEntries(model.tmpls.map(one => [one.name, { Front: one.qfmt, Back: one.afmt }])) }) }])), decks: used,
        studied: !!db.prepare('SELECT 1 FROM cards WHERE type!=0 OR reps!=0 OR queue NOT IN (0,-1) LIMIT 1').get() || !!db.prepare('SELECT 1 FROM revlog LIMIT 1').get()
      };
    });
  } catch (error) { throw error.code?.startsWith('DECK_') ? error : problem('DECK_FILE_BROKEN'); } finally { zip.close(); }
}

/* 新格式的包转成 AnkiConnect 导得进去的旧格式，返回新文件；本来就是旧格式返回 null。转不了的交给 Anki 自己导 */
async function legacy(file, folder) {
  if (wholeCollection(file) || !/\.apkg$/i.test(file)) throw problem('DECK_FILE_KIND');
  let zip;
  try { zip = openZip(file); } catch (error) { throw error.code?.startsWith('DECK_') ? error : problem('DECK_FILE_BROKEN'); }
  const out = path.join(folder, `legacy-${process.pid}-${Date.now()}.apkg`);
  try {
    const names = new Set(zip.names), newest = ['collection.anki21', 'collection.anki2'].find(name => names.has(name));
    if (!names.has('media') || (!newest && !names.has('collection.anki21b'))) throw problem('DECK_FILE_BROKEN');
    if (!names.has('collection.anki21b') && withFile(zip.read(newest), folder, db => db.prepare('SELECT ver FROM col').get().ver) < 18) return null;
    await require('./anki-package-legacy.cjs').toLegacy(zip, out, open);
    return out;
  } catch (error) { fs.rmSync(out, { force: true }); throw error.code?.startsWith('DECK_') ? error : problem('DECK_NEEDS_ANKI', { message: String(error.message || error) }); } finally { zip.close(); }
}

/* protobuf 里某个字段的值：整数，或一段字节 */
function field(bytes, wanted) {
  let at = 0;
  const varint = () => { let value = 0, scale = 1, byte; do { byte = bytes[at++]; value += (byte & 127) * scale; scale *= 128; } while (byte & 128); return value; };
  while (at < bytes.length) {
    const key = varint(), kind = key & 7;
    let value;
    if (kind === 0) value = varint(); else if (kind === 2) { const length = varint(); value = bytes.subarray(at, at + length); at += length; } else if (kind === 5) at += 4; else if (kind === 1) at += 8; else return null;
    if (key >>> 3 === wanted) return value;
  }
  return null;
}
const descriptionOf = kind => { const normal = field(kind, 1); return normal ? Buffer.from(field(normal, 4) || []).toString('utf8') : null; };

/* 用户收藏的一份副本里，包会碰到什么。exists：包里的笔记已经全有；overlap：有一部分，或模板、牌组、选项会被改。
   since 是更新：上次导进来的那一版里最晚的笔记时间。同一副的新版本是 update，edited 是那以后用户动过的笔记（正好是这一版的修改时间的，
   是上回导到一半进去的，不算用户的），types 是它用的模板，shifted 是新笔记的编号已经被占了、Anki 会另给一个 */
function compare(pack, file, { since = null } = {}) {
  const db = open(file);
  try {
    /* 编号被用户别的笔记占了，Anki 会给新来的换一个，那样导一半就认不出、撤不干净，也交给 Anki 自己导 */
    let same = 0, taken = false;
    for (const { id, guid } of db.prepare('SELECT id, guid FROM notes').iterate()) if (pack.guids.has(guid)) same++; else if (pack.noteIds.has(id)) taken = true;
    if (since !== null) return renewal(pack, db, same, since);
    if (same && same >= pack.guids.size) return { kind: 'exists', same };
    if (same || taken) return { kind: 'overlap', same };
    const named = table => { const query = db.prepare(`SELECT name FROM ${table} WHERE ntid=? ORDER BY ord`); return id => query.all(id); }, fields = named('fields'), templates = named('templates');
    for (const { id, mtime_secs: changed } of db.prepare('SELECT id, mtime_secs FROM notetypes').all()) {
      const incoming = pack.models.get(id);
      if (incoming && (incoming.changed > changed || incoming.shape !== shape(fields(id), templates(id)))) return { kind: 'overlap', same };
    }
    for (const row of db.prepare('SELECT name, kind FROM decks').all()) {
      const incoming = pack.decks.get(row.name.replaceAll('\x1f', '::'));
      if (incoming && (incoming.options !== 1 || descriptionOf(row.kind) !== incoming.description)) return { kind: 'overlap', same };
    }
    const options = new Set([...pack.decks.values()].map(deck => deck.options).filter(id => id !== 1));
    if (db.prepare('SELECT id FROM deck_config').all().some(row => options.has(row.id))) return { kind: 'overlap', same };
    return { kind: 'free', same };
  } finally { db.close(); }
}

/* 新版本里有一半以上是老面孔才算同一副；模板的字段改过、带着自己的选项，就对不上了 */
function renewal(pack, db, same, since) {
  const shapes = db.prepare('SELECT id FROM notetypes').all().filter(({ id }) => pack.models.has(id)), names = table => id => db.prepare(`SELECT name FROM ${table} WHERE ntid=? ORDER BY ord`).all(id);
  /* 模板换了编号的，Anki 不换旧笔记的内容 */
  const fits = shapes.length === pack.models.size && shapes.every(({ id }) => pack.models.get(id).shape === shape(names('fields')(id), names('templates')(id))) && [...pack.decks.values()].every(deck => deck.options === 1);
  if (!fits || same * 2 < pack.guids.size) return { kind: 'overlap', same };
  const mine = db.prepare('SELECT id, guid, mod FROM notes').all(), here = new Set(mine.map(note => note.guid)), used = new Set(mine.map(note => note.id));
  const edited = mine.filter(note => pack.guids.has(note.guid) && note.mod > since && note.mod !== pack.mods.get(note.guid)).map(note => ({ id: note.id, over: pack.mods.get(note.guid) }));
  return { kind: 'update', same, edited, types: shapes.map(one => one.id), shifted: pack.list.some(note => !here.has(note.guid) && used.has(note.id)) };
}

const counts = file => { const db = open(file); try { return { notes: db.prepare('SELECT COUNT(DISTINCT nid) n FROM cards').get().n, syncedAt: db.prepare('SELECT ls FROM col').get().ls }; } finally { db.close(); } };

/* 收藏的副本里每条笔记的 guid 和修改时间 */
const rows = file => { const db = open(file); try { return new Map(db.prepare('SELECT id, guid, mod FROM notes').all().map(note => [note.id, note])); } finally { db.close(); } };

module.exports = { read, legacy, compare, counts, rows, lookOf, wholeCollection, problem };
