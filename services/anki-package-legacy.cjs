// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 新版 Anki 导出的 .apkg（收藏是 collection.anki21b，媒体逐个用 zstd 压过）转成旧格式。
   AnkiConnect 的 importPackage 只读旧格式，拿到新的会导进去一张「请升级」的占位卡。
   笔记、卡片、模板、样式、牌组说明原样带过去；作者的牌组选项不带，导入后用默认选项，也就碰不到用户自己的选项。 */
const fs = require('node:fs'), zlib = require('node:zlib');

const ZSTD = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]), isZstd = data => data.subarray(0, 4).equals(ZSTD);
const LIMIT = 1 << 30, unpack = data => isZstd(data) ? zlib.zstdDecompressSync(data, { maxOutputLength: LIMIT }) : data;

/* protobuf：字段号 → 它的各个值（整数、字节、4 字节浮点） */
function fields(bytes) {
  const found = new Map();
  let at = 0;
  const varint = () => { let value = 0, scale = 1, byte; do { if (at >= bytes.length) throw Error('protobuf'); byte = bytes[at++]; value += (byte & 127) * scale; scale *= 128; } while (byte & 128); return value; };
  while (at < bytes.length) {
    const key = varint(), kind = key & 7, number = Math.floor(key / 8);
    let value;
    if (kind === 0) value = varint(); else if (kind === 2) { const length = varint(); value = bytes.subarray(at, at + length); at += length; } else if (kind === 5) { value = Buffer.from(bytes).readFloatLE(at); at += 4; } else if (kind === 1) { value = 0; at += 8; } else throw Error('protobuf');
    found.has(number) ? found.get(number).push(value) : found.set(number, [value]);
  }
  return { text: number => Buffer.from(found.get(number)?.[0] || []).toString('utf8'), number: number => Number(found.get(number)?.[0] || 0), bytes: number => found.get(number)?.[0], all: number => found.get(number) || [] };
}

const DEFAULT_OPTIONS = { id: 1, mod: 0, name: 'Default', usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true, dyn: false,
  new: { bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20 },
  rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 },
  lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 } };

/* 把新格式的表写回旧格式的那一行 JSON，再删掉新表 */
function rewriteCollection(db) {
  const used = new Set(db.prepare('SELECT DISTINCT mid FROM notes').all().map(row => row.mid)), models = {}, decks = {};
  const fieldRows = db.prepare('SELECT ord, name, config FROM fields WHERE ntid=? ORDER BY ord'), cardRows = db.prepare('SELECT ord, name, config FROM templates WHERE ntid=? ORDER BY ord');
  for (const type of db.prepare('SELECT id, name, mtime_secs mod, config FROM notetypes').all()) {
    if (!used.has(type.id)) continue;
    const config = fields(type.config);
    models[type.id] = { id: type.id, name: type.name, type: config.number(1), mod: type.mod, usn: 0, sortf: config.number(2), did: null, css: config.text(3), latexPre: config.text(5), latexPost: config.text(6), latexsvg: !!config.number(7), req: [], tags: [], vers: [],
      flds: fieldRows.all(type.id).map(row => { const one = fields(row.config); return { name: row.name, ord: row.ord, sticky: !!one.number(1), rtl: !!one.number(2), font: one.text(3) || 'Arial', size: one.number(4) || 20, description: one.text(5), media: [] }; }),
      tmpls: cardRows.all(type.id).map(row => { const one = fields(row.config); return { name: row.name, ord: row.ord, qfmt: one.text(1), afmt: one.text(2), bqfmt: one.text(3), bafmt: one.text(4), did: null, bfont: '', bsize: 0 }; }) };
  }
  for (const deck of db.prepare('SELECT id, name, mtime_secs mod, kind FROM decks').all()) {
    const normal = fields(deck.kind).bytes(1);
    if (!normal) throw Error('filtered deck');
    decks[deck.id] = { id: deck.id, name: deck.name.replaceAll('\x1f', '::'), mod: deck.mod, usn: 0, desc: fields(normal).text(4), dyn: 0, conf: 1, collapsed: false, browserCollapsed: false, extendNew: 0, extendRev: 0, newToday: [0, 0], revToday: [0, 0], lrnToday: [0, 0], timeToday: [0, 0] };
  }
  const conf = { nextPos: 1, estTimes: true, activeDecks: [1], sortType: 'noteFld', timeLim: 0, sortBackwards: false, addToCur: true, curDeck: 1, newSpread: 0, dueCounts: true, curModel: null, collapseTime: 1200, schedVer: 2 };
  db.prepare('UPDATE col SET ver=11, conf=?, models=?, decks=?, dconf=?, tags=?').run(JSON.stringify(conf), JSON.stringify(models), JSON.stringify(decks), JSON.stringify({ 1: DEFAULT_OPTIONS }), '{}');
  for (const table of ['deck_config', 'config', 'fields', 'templates', 'notetypes', 'decks', 'tags']) db.exec(`DROP TABLE ${table}`);
  db.exec('DROP TABLE graves; CREATE TABLE graves (usn integer NOT NULL, oid integer NOT NULL, type integer NOT NULL); DROP INDEX IF EXISTS idx_notes_mid; DROP INDEX IF EXISTS idx_cards_odid');
}

/* 只存不压的 zip：里面是 mp3 和图片，再压也小不了 */
function zipWriter(file) {
  const fd = fs.openSync(file, 'w'), table = [];
  let at = 0;
  const write = data => { fs.writeSync(fd, data); at += data.length; };
  return {
    add(name, data) {
      const label = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46), crc = zlib.crc32(data);
      head.writeUInt32LE(0x04034b50); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x21, 12); head.writeUInt32LE(crc, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(label.length, 26);
      entry.writeUInt32LE(0x02014b50); head.copy(entry, 6, 4, 30); entry.writeUInt16LE(20, 4); entry.writeUInt32LE(at, 42);
      table.push(entry, label); write(head); write(label); write(data);
    },
    end() {
      const start = at, count = table.length / 2, tail = Buffer.alloc(22);
      write(Buffer.concat(table));
      tail.writeUInt32LE(0x06054b50); tail.writeUInt16LE(count, 8); tail.writeUInt16LE(count, 10); tail.writeUInt32LE(at - start, 12); tail.writeUInt32LE(start, 16);
      write(tail);
    },
    close: () => fs.closeSync(fd)
  };
}

const breathe = () => new Promise(done => setImmediate(done));

/* zip：anki-package.cjs 打开的那个。openDatabase(file) 打开一份 SQLite。写到 out；做不了就抛错，由调用方交给 Anki 自己导 */
async function toLegacy(zip, out, openDatabase) {
  const names = new Set(zip.names), source = ['collection.anki21b', 'collection.anki21', 'collection.anki2'].find(name => names.has(name)), folded = `${out}.anki2`;
  const list = zip.read('media'), modern = isZstd(list), map = {};
  let writer;
  try {
    fs.writeFileSync(folded, unpack(zip.read(source)));
    const db = openDatabase(folded);
    try { rewriteCollection(db); db.exec('VACUUM'); } finally { db.close(); }
    writer = zipWriter(out);
    writer.add('collection.anki21', fs.readFileSync(folded));
    if (modern) fields(unpack(list)).all(1).forEach((entry, i) => { map[i] = fields(entry).text(1); }); else Object.assign(map, JSON.parse(list));
    writer.add('media', Buffer.from(JSON.stringify(map)));
    let n = 0;
    for (const key of Object.keys(map)) {
      if (!names.has(key)) continue;
      const data = zip.read(key);
      writer.add(key, modern ? unpack(data) : data);
      if (++n % 40 === 0) await breathe();
    }
    writer.end();
  } finally { writer?.close(); for (const end of ['', '-wal', '-shm', '-journal']) fs.rmSync(folded + end, { force: true }); }
}
module.exports = { toLegacy, zipWriter };
