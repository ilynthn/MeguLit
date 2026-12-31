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

async function openDialog(t, id, invoke) {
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
  openGameLanguage({ id, title: id, api, invoke, locale: 'zh', esc: String, onActivity: sawActivity });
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

function script(file, lines) {
  fs.writeFileSync(file, Buffer.from('\ufeff*start\n@bg storage="room"\n' + lines.join('[p]\n') + '[p]\n@s\n', 'utf16le'));
}

test('a verified local translation follows its Japanese sentence after the only Chinese copy is replaced', async t => {
  const id = 'restore-reordered';
  const { executable, patch } = fixture(id);
  const gameScript = path.join(path.dirname(executable), 'first.ks');
  const source = path.join(patch, 'first.ks');
  const repeated = 'それはどうでしょうか。';
  const original = [ja[0], repeated, ja[1], repeated];
  script(gameScript, original);
  script(source, [zh[0], '那可难说呀。', zh[1], '这可未必。']);
  assert.equal((await api('text_source_activity', { id, discover: true })).active, true);
  const provider = () => require('../services/original-text.cjs').provider(root, executable);
  assert.equal(provider().resolve(ja[0]).translation, zh[0]);

  const added = '新しい話が始まります。';
  const restored = [added, repeated, ja[1], ja[0]];
  script(gameScript, restored);
  script(source, restored);
  const query = await openDialog(t, id);
  assert.equal(query('[data-ts-activity]').textContent, '已开启，使用本地配对译文');
  assert.match(query('[data-ts-status]').textContent, /缓存/);
  const reader = provider();
  assert.equal(reader.resolve(ja[1]).translation, zh[1]);
  assert.equal(reader.resolve(ja[0]).translation, zh[0]);
  assert.equal(reader.resolve(added).translation, undefined);
  assert.equal(reader.resolve(repeated).translation, undefined);
});

test('a third-party backup or adjacent .bak automatically supplies the Chinese script', async () => {
  for (const backup of ['JapanesePatch/backup/first.ks', 'first.ks.bak', '.megulit-japanese-import/files/first.ks']) {
    const id = 'backup-' + backup.split('/').join('-');
    const { executable, patch } = fixture(id);
    const dir = path.dirname(executable);
    const target = path.join(dir, backup);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.renameSync(path.join(patch, 'first.ks'), target);
    const activity = await api('text_source_activity', { id, discover: true });
    assert.equal(activity.active, true, backup);
    assert.equal(require('../services/original-text.cjs').provider(root, executable).resolve(ja[0]).translation, zh[0], backup);
  }
});

test('a removal recorded against an older script prompts a new check and reports what was searched', async t => {
  const id = 'old-decline';
  const { executable, patch } = fixture(id, { removed: true });
  fs.unlinkSync(path.join(patch, 'first.ks'));
  const backup = path.join(path.dirname(executable), 'JapanesePatch', 'backup');
  fs.mkdirSync(backup, { recursive: true });
  script(path.join(backup, 'first.ks'), ja);
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  saved[id].patchSearch.runtimeSha = 'a'.repeat(64);
  fs.writeFileSync(stateFile, JSON.stringify(saved));
  const query = await openDialog(t, id, async () => [path.dirname(executable)]);
  const message = query('[data-ts-status]').textContent;
  assert.doesNotMatch(message, /已移除/);
  assert.equal(query('[data-ts-activity]').textContent, '这个版本只有日文，译文用机器翻译');
  assert.match(query('[data-ts-example]').textContent, /JapanesePatch[/\\]backup/);
  assert.match(message, /只有日文.*机器翻译/);
  fs.unlinkSync(path.join(backup, 'first.ks'));
  await query('[data-ts="folder"]').onclick();
  assert.match(query('[data-ts-error]').textContent, /没找到能和日文正文对上的中文译文.*机器翻译/);
});

test('Chinese runtime paired with an imported Japanese original survives installing that original in place', async () => {
  const id = 'replace-chinese-edition';
  const { executable, patch: japanese } = fixture(id);
  const running = path.join(path.dirname(executable), 'first.ks');
  script(running, zh);
  script(path.join(japanese, 'first.ks'), ja);
  const paired = await api('text_source_import', { id, kind: 'original', dir: japanese });
  assert.equal(paired.status, 'ready');
  script(running, [ja[1], ja[0]]);
  const activity = await api('text_source_activity', { id, discover: true });
  assert.equal(activity.active, true);
  const reader = require('../services/original-text.cjs').provider(root, executable);
  assert.equal(reader.resolve(ja[0]).translation, zh[0]);
  assert.equal(reader.resolve(ja[1]).translation, zh[1]);
});

test('an existing verified index from before sentence-keyed caches migrates on restoration and still honors Remove', async () => {
  const id = 'upgrade-verified-pair';
  const { executable, patch } = fixture(id);
  await api('text_source_import', { id, kind: 'patch', dir: patch });
  const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'))[id];
  fs.rmSync(path.join(path.dirname(saved.runtime.index), 'verified-pairs.sqlite'), { force: true });
  fs.unlinkSync(path.join(patch, 'first.ks'));
  const installed = path.join(path.dirname(executable), 'first.ks');
  script(installed, [ja[1], ja[0]]);
  await status(id);
  const discover = () => api('text_source_activity', { id, discover: true });
  assert.equal((await discover()).active, true);
  const provider = () => require('../services/original-text.cjs').provider(root, executable);
  assert.equal(provider().resolve(ja[0]).translation, zh[0]);
  await api('text_source_clear', { id, kind: 'patch' });
  script(installed, [...ja, 'もう一度始めましょう。']);
  assert.equal((await discover()).active, false, 'an explicit removal remains in effect');
  assert.equal((await api('text_source_toggle', { id, enabled: true })).active, true);
  assert.equal(provider().resolve(ja[1]).translation, zh[1]);
});

/* 2026-12-31 (QQ group, 1.4.48: a Japanese release, "switched, and then it says there is no Chinese script"): 「从日文目录配对剧本」 on a game
   that is Japanese itself left it without machine translation ahead of the reader, for good */
test('a Japanese release paired with a Japanese folder stays readable with machine translation, and says so', async t => {
  const { mountOriginalExecutable } = await import(pathToFileURL(path.join(__dirname, '../web/game-language.js')).href);
  const ot = require('../services/original-text.cjs');
  const ahead = executable => { const p = ot.provider(root, executable); p?.resolve(ja[0]); return !!p?.fill && p.upcoming(2, 0).map(row => row.text).join('|'); };
  const folders = { same: ja, edited: [ja[0], 'うん、散歩に行きましょう。'], longer: [...ja, 'また明日。'], own: null };
  for (const [name, lines] of Object.entries(folders)) {
    const id = 'japanese-' + name;
    const { executable, patch } = fixture(id);
    const chinese = fs.readFileSync(path.join(patch, 'first.ks'));
    if (lines) script(path.join(patch, 'first.ks'), lines); else fs.rmSync(patch, { recursive: true });
    await api('text_source_activity', { id, discover: true });
    assert.equal(ahead(executable), ja[1], name + ': the next line is translated ahead');
    for (const [locale, said] of [['zh', '这个版本只有日文，译文用机器翻译'], ['en', /Japanese only.*machine-translated/], ['ja', /日本語だけ.*機械翻訳/]]) {
      const toasts = [], buttons = [{}, {}, {}], line = {};
      mountOriginalExecutable({ setAttribute() {}, isConnected: true, querySelector: () => line, querySelectorAll: () => buttons },
        { id, api, locale, toast: text => toasts.push(text), invoke: async () => [lines ? patch : path.dirname(executable)] });
      await buttons[2].onclick();
      assert.equal(ahead(executable), ja[1], name + ': and it still is afterwards');
      assert.equal(toasts.length, 1);
      if (typeof said === 'string') assert.equal(toasts[0], said, name); else assert.match(toasts[0], said, name);
    }
    if (name !== 'same') continue;
    /* a game an earlier version left that way is put right the next time its page opens, and a Chinese release found later is used */
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    Object.assign(saved[id], { status: 'ready', mode: 'original' });
    fs.writeFileSync(stateFile, JSON.stringify(saved));
    const activity = await api('text_source_activity', { id, discover: true });
    assert.equal(activity.japaneseOnly, true);
    assert.equal(ahead(executable), ja[1]);
    fs.writeFileSync(path.join(patch, 'first.ks'), chinese);
    await api('text_source_import', { id, kind: 'patch', dir: patch });
    const paired = await api('text_source_activity', { id });
    assert.equal(paired.active, true);
    assert.equal('japaneseOnly' in paired, false);
    assert.equal(ot.provider(root, executable).resolve(ja[0]).translation, zh[0]);
  }
});

test('Switch to Japanese on a Siglus release with no Chinese text says to just play, not to go and get a Chinese script', async () => {
  const { launchReason } = await import(pathToFileURL(path.join(__dirname, '../web/launch-feedback.js')).href);
  assert.doesNotMatch(launchReason('SIGLUS_CHINESE_STORY_MISSING', 'zh'), /另存|授权/);
  const { siglusStoryStatus } = await import(pathToFileURL(path.join(__dirname, '../web/game-language.js')).href);
  const none = { state: 'resources', chinese: { body: 0, bodyTotal: 9, choice: 0, choiceTotal: 1 } };
  assert.match(siglusStoryStatus('zh', '尚未验证', none), /^这个版本里没有中文剧本.*直接玩就行，译文用机器翻译$/);
  assert.match(siglusStoryStatus('en', 'unverified', none), /^There is no Chinese script.*machine-translated$/);
  assert.match(siglusStoryStatus('ja', '未確認', none), /^この版には中国語.*機械翻訳で表示します$/);
  assert.equal(siglusStoryStatus('zh', '可以恢复', { state: 'restorable', chinese: { body: 8, bodyTotal: 9, choice: 1, choiceTotal: 1 } }), '可以恢复 已核实中文正文 8/9，选项 1/1');
  assert.match(siglusStoryStatus('zh', '找到日文数据', { state: 'resources', chinese: { conflict: true } }), /^找到日文数据 .*备份/);
});
