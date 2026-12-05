// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { translated } = require('./align-sample.cjs');

// A runtime index is positional. Keep verified script wording separately so a
// replacement script can use the same Japanese even when its positions change.
function read(file, engine) {
  if (!fs.existsSync(file)) return new Map();
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const pairs = new Map();
    for (const row of db.prepare('SELECT ja, zh FROM pairs WHERE engine = ? AND zh IS NOT NULL').iterate(engine)) {
      pairs.set(row.ja, row.zh);
    }
    return pairs;
  } finally { db.close(); }
}

function remember(file, engine, japanese, chinese, roles, sections) {
  if (japanese.length !== chinese.length) return;
  const pairs = new Map();
  let i = 0;
  for (const section of sections || [{ length: japanese.length }]) {
    const end = i + section.length;
    for (; i < end; i++) {
      const ja = japanese[i], zh = chinese[i];
      if (!ja || roles?.[i] === 'i' || section.scope === 'interface' || !translated(zh, ja)) continue;
      // Conflicting readings of the same sentence need their original context.
      const previous = pairs.get(ja);
      pairs.set(ja, previous === undefined || previous === zh ? zh : null);
    }
  }
  if (!pairs.size) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    // Discovery and a live reader can import different scenes concurrently.
    // A transaction commits every verified row or leaves the prior cache intact.
    db.exec(`PRAGMA busy_timeout = 5000;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS pairs(engine TEXT, ja TEXT, zh TEXT, PRIMARY KEY(engine, ja)) WITHOUT ROWID`);
    const save = db.prepare(`INSERT INTO pairs(engine, ja, zh) VALUES (?, ?, ?)
      ON CONFLICT(engine, ja) DO UPDATE SET zh = NULL
      WHERE pairs.zh IS NOT NULL AND pairs.zh IS NOT excluded.zh`);
    for (const [ja, zh] of pairs) save.run(engine, ja, zh);
    db.exec('COMMIT');
  } finally { db.close(); }
}

function apply(pairs, runtime, lines) {
  if (!pairs.size) return 0;
  let restored = 0;
  for (let i = 0; i < runtime.lines.length; i++) {
    const ja = runtime.lines[i], zh = pairs.get(ja);
    if (typeof zh === 'string' && runtime.roles?.[i] !== 'i' && translated(zh, ja) && !translated(lines[i], ja)) {
      lines[i] = zh;
      restored++;
    }
  }
  return restored;
}

module.exports = { read, remember, apply };
