// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* #1872 WHITE ALBUM2（白色相簿2）, live 2026-12-06: the Chinese patch was paired 92,032 / 92,032, yet every line on screen was sent to
   the machine translator. The game folder was reached through a directory junction. The library (and the pairing stored for it)
   keeps the path the player added; Windows reports the running program with the junction resolved. The reader asked for the
   pairing by the running program's path, the two were compared as strings, and the game had no text source at all.
   The replay: a game added through a junction, paired, then read by the path the running process reports. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-folder-alias-'));
process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root;
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const { dispatch } = require('../services/bridge.cjs');
const { openStore } = require('../services/store.cjs');
const { Reader } = require('../services/reader.cjs');
const config = path.join(root, 'data', 'config');
const ja = ['おはよう、今日はいい天気だね。', 'そうだね、散歩に行こうか。'];
const zh = ['早上好，今天天气真好。', '是啊，去散步吧。'];

function script(folder, lines) {
  fs.mkdirSync(folder, { recursive: true });
  const text = '*start\n@bg storage="room"\n' + lines.join('[p]\n@se storage="door"\n') + '[p]\n@s\n';
  fs.writeFileSync(path.join(folder, 'first.ks'), Buffer.from(String.fromCharCode(0xfeff) + text, 'utf16le'));
}

test('a game added through a folder junction keeps its paired translation when read by the running program\'s real path', {
  skip: process.platform !== 'win32' && 'directory junctions are a Windows feature',
}, async () => {
  const id = 'junction-game';
  const real = path.join(root, 'disk', 'games', id);
  const alias = path.join(root, 'library', id);
  script(real, ja);
  script(path.join(root, 'patches', id), zh);
  fs.writeFileSync(path.join(real, 'game.exe'), 'MZ');
  fs.mkdirSync(path.dirname(alias), { recursive: true });
  fs.symlinkSync(real, alias, 'junction');
  const libraryExe = path.join(alias, 'game.exe');
  const runningExe = fs.realpathSync.native(libraryExe);
  assert.notEqual(runningExe.toLowerCase(), libraryExe.toLowerCase(), 'the fixture has two names for one program');

  const db = openStore(root);
  try { db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id, id, libraryExe); }
  finally { db.close(); }
  fs.mkdirSync(config, { recursive: true });
  fs.writeFileSync(path.join(config, 'preferences.json'), JSON.stringify({ scriptTranslation: true }));

  const paired = await dispatch({ action: 'text_source_import', id, kind: 'patch', dir: path.join(root, 'patches', id) });
  assert.equal(paired.patchStatus, 'ready');
  assert.equal(paired.patchAlignment.pairing.paired, 2);

  // What the reader does when the game's process binds: its text source is asked for by the path Windows reports.
  const reader = new Reader({ root, folder: config, libraryOnly: () => false });
  reader.gal = { hooks: {}, state: {} };
  reader.gameId = id;
  reader.gameExe = runningExe;
  reader.refreshTextSource({ exe: runningExe });
  const provider = reader.gal.hooks.originalText;
  assert.ok(provider, 'the paired game has a text source under its real path');
  assert.equal(provider.resolve(ja[0]).translation, zh[0], 'the line on screen gets the patch\'s translation');
  assert.equal(provider.resolve(ja[1]).translation, zh[1]);

  // The library's own path keeps working, and another folder is still another game.
  const direct = require('../services/original-text.cjs').provider(root, libraryExe, { id });
  assert.equal(direct.resolve(ja[0]).translation, zh[0]);
  const other = path.join(root, 'disk', 'games', 'another');
  fs.mkdirSync(other, { recursive: true });
  fs.writeFileSync(path.join(other, 'game.exe'), 'MZ');
  assert.equal(require('../services/original-text.cjs').provider(root, path.join(other, 'game.exe')), null);
});
