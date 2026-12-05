// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {before, test} = require('node:test');
const replayReader = require('../../validation/helpers/script-layout-reader.cjs');

// Local replay: node engine/tests/kag-book.cjs <Japanese Steam release directory>
let scripts;
before(() => {
  assert.ok(process.argv[2], 'supply the game directory');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kag-book-'));
  try {
    const file = path.join(tmp, 'book.json');
    const engine = process.env.TEST_ENGINE || path.join(__dirname, '../target/debug/megulit-engine.exe');
    execFileSync(engine, ['dump', process.argv[2], '--out', file], {stdio: 'inherit'});
    scripts = JSON.parse(fs.readFileSync(file, 'utf8')).scripts.filter(script => script.active);
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
  }
});

test('full release carries the chapter nine window change through to the reader', async () => {
  const chapter = scripts.find(script => script.name === 'scenario/scenario9.ks');
  const rows = chapter.lines.slice(171, 174);
  assert.deepEqual(rows.map(row => row.text), ['私を、殺してください。', 'できない', '出来るわけがない……。']);
  assert.deepEqual(rows.map(({layout}) => layout && [layout.x, layout.y, layout.w, layout.h]), [
    [70, 420, 670, 160], [0, 100, 800, 500], [70, 420, 670, 160],
  ]);
  const events = rows.map((row, i) => ({
    hookSequence: i + 1, hookActive: true, hookSourceOrigin: 'live', hookSource: row.text, hookSourceLayout: row.layout,
  }));
  const boxes = await replayReader(events);
  assert.deepEqual(boxes.map(b => [b.x, b.y, b.w]), [[244, 504, 804], [160, 120, 960], [244, 504, 804]]);
});

test('most active records in the complete release have script geometry', () => {
  const lines = scripts.flatMap(script => script.lines);
  const covered = lines.filter(line => line.layout).length;
  assert.equal(lines.length, 48280, 'Japanese Steam edition fixture');
  assert.ok(covered > lines.length / 2, `records with layout: ${covered}/${lines.length}`);
});
