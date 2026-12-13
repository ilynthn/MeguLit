// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-13 (CI #2244, reader_status took 2.1 s as a 576-game scan finished) autoGroup judges every game's work a slice at a time
   before its transaction (series-relations.cjs workIds) and then reuses those answers for the rows that did not change. The 合集 a
   library gets must be the same as with the old single pass: rows removed, added, renamed or given another VNDB id between the
   slices and the grouping are judged again, so the plan and the 合集 made from it match the plan judged all at once. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-series-sliced-'));
process.env.MEGULIT_ROOT = ROOT;
test.after(() => fs.rmSync(ROOT, { recursive: true, force: true }));
const store = require('../services/store.cjs'), meta = require('../services/game-metadata.cjs');
const series = require('../services/series.cjs'), relations = require('../services/series-relations.cjs');

const rel = (id, relation) => ({ id, relation, relation_official: true });
let count = 0;
/* 殻ノ少女 1-3 (VNDB v810 → v5922 → v17012, one series), the third installed without its VNDB id yet, and an unrelated game */
function library() {
  const root = path.join(ROOT, 'library' + (++count)); fs.mkdirSync(root, { recursive: true });
  const db = store.openStore(root);
  const add = (id, title, vndbId) => {
    const exe = path.join(root, 'GAL', id, 'game.exe'); fs.mkdirSync(path.dirname(exe), { recursive: true }); fs.writeFileSync(exe, 'MZ');
    db.prepare("INSERT INTO games(id,title,executable,source,original) VALUES(?,?,?,'folder',?)")
      .run(id, title, exe, JSON.stringify({ library: { source: 'folder', vndbId, dir: path.dirname(exe), exe, key: id } }));
  };
  meta.save(db, { id: 'v810', title: 'Kara no Shoujo', alttitle: '殻ノ少女', released: '2008-07-04', relations: [rel('v5922', 'seq')], developers: [] });
  meta.save(db, { id: 'v5922', title: 'Kara no Shoujo 2', alttitle: '虚ノ少女', released: '2013-02-08', relations: [rel('v810', 'preq'), rel('v17012', 'seq')], developers: [] });
  meta.save(db, { id: 'v17012', title: 'Kara no Shoujo 3', alttitle: '天ノ少女', released: '2020-12-25', relations: [rel('v5922', 'preq')], developers: [] });
  add('a', '殻ノ少女', 'v810'); add('b', '虚ノ少女', 'v5922'); add('c', '天ノ少女', ''); add('d', 'other', 'v999');
  return { root, db, add };
}
/* between the slices and the grouping: d is set to 虚ノ少女 by hand (another VNDB id), a is removed, e is added, b is renamed */
function change({ db, add, root }) {
  const d = db.prepare("SELECT executable FROM games WHERE id='d'").get().executable;
  db.prepare("UPDATE games SET original=? WHERE id='d'").run(JSON.stringify({ vndbManual: 'v5922', library: { source: 'folder', vndbId: 'v999', dir: path.dirname(d), exe: d, key: 'd' } }));
  db.prepare("UPDATE games SET removed_at=1 WHERE id='a'").run();
  add('e', '殻ノ少女 新装版', 'v810');
  db.prepare("UPDATE games SET title='虚ノ少女 DL版' WHERE id='b'").run();
}
const planned = (db, root, known) => relations.plan(db, root, known).map(s => ({ key: s.key, works: s.works.map(w => w.games.map(g => g.row.id + ':' + g.vid)) }));
/* the 合集 as the library page gets them, without what differs between two runs: generated ids and times */
function settled(db, root) {
  const strip = value => Array.isArray(value) ? value.map(strip)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([k]) => !/(_at|At)$/.test(k)).map(([k, v]) => [k, strip(v)]))
    : typeof value === 'string' ? value.replace(/series-[0-9a-f-]{36}/g, 'series') : value;
  return strip(series.snapshot(db, root));
}

test('work ids judged in slices give the plan judged at once, also for rows changed after the slices', async () => {
  const A = library();
  try {
    const known = await relations.workIds(A.db, A.root, { slice: 0 });
    assert.deepEqual(planned(A.db, A.root, known), planned(A.db, A.root), 'unchanged library');
    change(A);
    assert.equal(known.get('d').vid, 'v999', 'd was another work when the slices ran'); assert.equal(known.has('e'), false);
    const now = planned(A.db, A.root, known);
    assert.deepEqual(now, planned(A.db, A.root), 'removed, added, renamed and re-identified rows are judged again');
    assert.ok(now.some(s => s.works.flat().includes('d:v5922') && s.works.flat().includes('e:v810')), 'the changes reach the plan: ' + JSON.stringify(now));
    assert.ok(!JSON.stringify(now).includes('"a:'), 'the removed game is out');
  } finally { A.db.close(); }
});

test('autoGroup with the sliced work ids makes the same 合集 as autoGroup on its own', async () => {
  const A = library(), B = library();
  try {
    const known = await relations.workIds(A.db, A.root, { slice: 0 });
    change(A); change(B);
    series.autoGroup(A.db, A.root, known); series.autoGroup(B.db, B.root);
    const sliced = settled(A.db, A.root), whole = settled(B.db, B.root);
    assert.deepEqual(whole.memberships.map(m => m.gameId).sort(), ['b', 'c', 'd', 'e'], 'the series is grouped, with the changes: ' + JSON.stringify(whole.memberships));
    /* the roots differ (library1 / library2): compared with each library's own folder taken out */
    assert.deepEqual(JSON.parse(JSON.stringify(sliced).split(JSON.stringify(A.root).slice(1, -1)).join('<root>')),
      JSON.parse(JSON.stringify(whole).split(JSON.stringify(B.root).slice(1, -1)).join('<root>')));
  } finally { A.db.close(); B.db.close(); }
});
