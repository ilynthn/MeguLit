// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(),'one-game-detail-'));
process.env.MEGULIT_WORK = process.env.MEGULIT_ROOT = root;
const store = require('../services/store.cjs');
const {dispatch} = require('../services/bridge.cjs');
const progress = require('../services/game-progress.cjs');
const db = store.openStore(root);
test.after(() => {
  db.close();
  fs.rmSync(root,{recursive:true,force:true});
});

const insert = db.prepare('INSERT INTO games(id,title,executable,original) VALUES(?,?,?,?)');
const executable = path.join(root,'game.exe');
insert.run('linked','Linked',executable,JSON.stringify({vndbManual:'v123',library:{missing:true,originalFor:'target'}}));
insert.run('target','Target',executable,'{}');
db.prepare("INSERT INTO vndb_works(vndb_id,languages,released,fetched_at) VALUES('v123',?,'2022-03-01',1)").run('["ja","zh"]');
for (let n=0; n<100; n++) insert.run('other-'+n,'Other '+n,path.join(root,'other-'+n+'.exe'),'{}');

for (const action of ['game_detail','game_engine_options']) {
  test(action+' 随库规模增长仍只读取当前作品的进度',async t => {
    const visited = [];
    t.mock.method(progress,'summary',(_root,game) => { visited.push(game.id); return null; });
    const result = await dispatch({action,id:'linked',locale:'zh'});
    if (action==='game_detail') assert.equal(result.game.title,'Linked');
    else assert.ok(Array.isArray(result.options));
    assert.equal(visited.length,1);
    assert.equal(visited[0],'linked');
  });
}

test('当前详情的封面、资料与启动入口保持列表语义，其他作品的坏资料不影响打开',async () => {
  const expected = store.games(db,root).find(g=>g.id==='linked');
  assert.equal(expected.work.year,2022);
  assert.ok(expected.work.chinese);
  assert.ok(expected.launchEntryKey);
  db.prepare("INSERT INTO vndb_works(vndb_id,tags,fetched_at) VALUES('v456','broken',2)").run();
  try {
    assert.deepEqual((await dispatch({action:'game_detail',id:'linked',locale:'zh'})).game,expected);
  } finally { db.exec("DELETE FROM vndb_works WHERE vndb_id='v456'"); }
});

test('链接目标隐藏时不再合并启动入口，已移除的游戏不能再访问',async () => {
  const original = store.games(db,root).find(g=>g.id==='linked');
  db.exec("UPDATE games SET hidden_at=1 WHERE id='target'");
  const hidden = store.games(db,root).find(g=>g.id==='linked');
  assert.notEqual(hidden.launchEntryKey,original.launchEntryKey);
  assert.deepEqual((await dispatch({action:'game_detail',id:'linked',locale:'zh'})).game,hidden);
  db.exec("UPDATE games SET removed_at=1 WHERE id='linked'");
  for (const action of ['game_detail','game_engine_options']) {
    await assert.rejects(dispatch({action,id:'linked',locale:'zh'}),/GAME_NOT_FOUND/);
  }
});
