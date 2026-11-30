// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-zero-latency-'));
process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root;
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const { dispatch } = require('../services/bridge.cjs');
const { openStore } = require('../services/store.cjs');
const { Reader } = require('../services/reader.cjs');
const config = path.join(root, 'data', 'config');
const stateFile = path.join(config, 'original-text.json');
const ja = ['おはよう、今日はいい天気だね。', 'そうだね、散歩に行こうか。'];
const zh = ['早上好，今天天气真好。', '是啊，去散步吧。'];
const api = (action, payload) => dispatch({ action, ...payload });
const status = id => api('text_source_status', { id, passive: true });

function fixture(id, { enabled = true, removed = false } = {}) {
  const dir = path.join(root, 'games', id, 'japanese');
  const patch = path.join(root, 'games', id, 'chinese');
  const executable = path.join(dir, 'game.exe');
  for (const [folder, lines] of [[dir, ja], [patch, zh]]) {
    fs.mkdirSync(folder, { recursive: true });
    const script = '*start\n@bg storage="room"\n' + lines.join('[p]\n@se storage="door"\n') + '[p]\n@s\n';
    fs.writeFileSync(path.join(folder, 'first.ks'), Buffer.from('\ufeff' + script, 'utf16le'));
  }
  fs.writeFileSync(executable, 'MZ');
  const db = openStore(root);
  try { db.prepare('INSERT INTO games(id,title,executable) VALUES(?,?,?)').run(id, id, executable); }
  finally { db.close(); }
  fs.mkdirSync(config, { recursive: true });
  fs.writeFileSync(path.join(config, 'preferences.json'), JSON.stringify({ scriptTranslation: enabled }));
  if (removed) {
    const entries = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
    entries[id] = { patchSearch: { declined: true, at: Date.now() } };
    fs.writeFileSync(stateFile, JSON.stringify(entries));
  }
  return { executable, patch };
}

async function openDialog(t, id) {
  const { openGameLanguage } = await import(pathToFileURL(path.join(__dirname, '../web/game-language.js')).href);
  const nodes = new Map();
  let onClose;
  const dialog = {
    addEventListener(event, handler) { if (event === 'close') onClose = handler; },
    remove() {}, setAttribute() {},
    showModal() { this.open = true; },
    close() { this.open = false; onClose(); },
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, { dataset: {}, removeAttribute() {} });
      return nodes.get(selector);
    },
  };
  const oldDocument = global.document;
  global.document = { createElement: () => dialog, body: { append() {} } };
  t.after(() => { dialog.close(); global.document = oldDocument; });
  let sawActivity;
  const opened = new Promise(resolve => { sawActivity = resolve; });
  openGameLanguage({ id, title: id, api, locale: 'zh', esc: String, onActivity: sawActivity });
  await opened;
  return dialog.querySelector.bind(dialog);
}

test('enabling in the dialog restores a skipped patch and shows the paired line count without Search again', async t => {
  const id = 'toggle-skipped';
  fixture(id, { enabled: false, removed: true });
  const query = await openDialog(t, id);
  const toggle = query('[data-ts-enabled]');
  assert.equal(toggle.checked, false);
  toggle.checked = true;
  await toggle.onchange();
  assert.match(query('[data-ts-status]').textContent, /已配对.*2 \/ 2/);
  assert.equal(query('[data-ts-activity]').textContent, '已开启，使用本地配对译文');
});

test('opening the dialog with the switch already on shows the pairs without a second action', async t => {
  const id = 'open-dialog';
  fixture(id);
  const query = await openDialog(t, id);
  assert.match(query('[data-ts-status]').textContent, /已配对.*2 \/ 2/);
  assert.equal(query('[data-ts-activity]').textContent, '已开启，使用本地配对译文');
});

test('opening game details pairs an unpaired work once and preserves an explicit removal', async () => {
  const id = 'open-details';
  const { patch } = fixture(id);
  const openDetails = () => api('text_source_activity', { id, discover: true });
  assert.equal((await openDetails()).active, true);
  assert.equal((await status(id)).patchAlignment.pairing.paired, 2);
  await api('text_source_clear', { id, kind: 'patch' });
  assert.equal((await openDetails()).active, false);
  assert.equal((await status(id)).patchSearch.declined, true);
  await api('text_source_status', { id, passive: true, search: true });
  assert.equal((await openDetails()).active, true, 'Search again still restores a removed patch');
  await api('text_source_import', { id, kind: 'patch', dir: patch });
  await api('text_source_clear', { id, kind: 'patch' });
  await api('text_source_clear', { id, kind: 'patch' });
  assert.equal((await openDetails()).active, false, 'a manually selected and removed patch stays removed');
  assert.equal((await status(id)).patchSearch.declined, true, 'the second removal preserves the choice');
});

test('saving the re-enabled Alt+T checkbox makes the current game use the local pair', async () => {
  const id = 'reader-toggle';
  const { executable } = fixture(id, { enabled: false, removed: true });
  const reader = new Reader({ root, folder: config, libraryOnly: () => false });
  reader.gal = { hooks: {}, state: {} };
  reader.gameId = id;
  reader.gameExe = executable;
  const response = await reader.message({ type: 'configure', provider: 'google', settings: { scriptTranslation: true } });
  assert.equal(response.replies.find(reply => reply.method === 'configured').args[0], true);
  await status(id); // Wait for the worker queue without delaying the Alt+T save acknowledgement.
  assert.equal(reader.gal.hooks.originalText?.resolve(ja[0]).translation, zh[0]);
});
