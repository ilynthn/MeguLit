// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-12 (maintainer: 反馈窗口也要全面优化 太丑 yui自动发送故障类型不用显示 默认开启 然后也深度优化一下yui的反馈机制)
   Yui on by default with no checkbox in the feedback window, an old "off" kept, records scrubbed, the dedupe key, the local
   rate limit, retries that never block, and the log package read by a copy of the QQ bot's download-failure reader.
   Nothing here reaches a real server: every fetch is a fake. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const web = name => fs.readFileSync(path.join(__dirname, '..', 'web', name), 'utf8');
const fresh = t => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yui-feedback-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root; };
const yui = () => { const m = require('../services/yui.cjs'); m._reset?.(); return m; };
const grant = (root, since) => { fs.mkdirSync(path.join(root, 'data/config'), { recursive: true }); fs.writeFileSync(path.join(root, 'data/config/yui.json'), JSON.stringify({ enabled: true, since, key: 'a'.repeat(64) })); };
const fake = (log, ok = true) => async (url, request) => { log.push(JSON.parse(request.body)); return { ok, json: async () => ({ ok }) }; };

test('Yui is on by default and sends without anyone ticking a box', async t => {
  const root = fresh(t), Y = yui();
  assert.equal(Y.enabled(root), true, 'a new install sends failure types');
  const dir = path.join(root, 'logs/yui'); fs.mkdirSync(dir, { recursive: true });
  const sent = [];
  await Y.flush(root, { urls: ['https://relay.invalid/api/yui'], fetcher: fake(sent) });
  fs.writeFileSync(path.join(dir, Date.now() + '-1.log'), '0 webview-build-start\n90 webview-failed\n');
  await Y.flush(root, { urls: ['https://relay.invalid/api/yui'], fetcher: fake(sent) });
  assert.equal(sent.length, 1);
  assert.deepEqual(Object.keys(sent[0]).sort(), ['id', 'ms', 'previous', 'stage'], 'still only the four fields');
  assert.equal(sent[0].stage, 'webview-failed');
});

test('a reader who turned Yui off stays off', async t => {
  const root = fresh(t), Y = yui();
  fs.mkdirSync(path.join(root, 'data/config'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data/config/yui.json'), JSON.stringify({ enabled: false }));
  assert.equal(Y.enabled(root), false);
  const dir = path.join(root, 'logs/yui'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, Date.now() + '-1.log'), '0 document\n10 route-failed\n');
  await Y.flush(root, { urls: ['https://relay.invalid/api/yui'], fetcher: assert.fail });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'data/config/yui.json'), 'utf8')), { enabled: false });
});

test('the feedback window has no Yui checkbox; the switch is in the settings', () => {
  const window = web('feedback-window.js'), ui = web('feedback-ui.js');
  for (const source of [window, ui]) {
    assert.doesNotMatch(source, /data-yui[\s>"]|type="checkbox"[^>]*yui|yui_consent_set/, 'no Yui checkbox in the feedback window');
    assert.doesNotMatch(source, /允许 Yui 自动发送/);
  }
  assert.match(web('yui-setting.js'), /yui_consent_set/);
  assert.match(web('settings.js'), /mountYuiSetting\(\{form,api,locale,esc,toast\}\)/);
  for (const locale of ['zh', 'ja', 'en']) assert.match(web('yui-setting.js'), new RegExp(`\\b${locale}: \\{ title:`));
});

test('scrub removes the Windows user name, profile paths, e-mail, QQ numbers and tokens and keeps codes', () => {
  const { scrub } = require('../services/diagnostics.cjs');
  const who = { user: 'megumi', profile: 'C:\\Users\\megumi', names: [] };
  const raw = 'open C:\\Users\\megumi\\Desktop\\a.zip by megumi, mail megumi.k@example.org, QQ号：123456789 uin=987654321 '
    + 'Authorization: Bearer abcdefghijklmnop1234 token=sk-abcdefghijklmnopqrstuv ghp_abcdefghijklmnopqrstuvwxyz0123 '
    + 'url https://x.test/f?sig=deadbeefcafe pid=31337 HOSTED_TRANSFER code 1234567 Win32 code=5';
  const out = scrub(raw, who);
  for (const secret of ['megumi', '123456789', '987654321', 'abcdefghijklmnop1234', 'sk-abcdefghijklmnopqrstuv', 'ghp_abcdefghijklmnopqrstuvwxyz0123', 'deadbeefcafe', '@example.org'])
    assert.ok(!out.includes(secret), secret + ' is gone: ' + out);
  for (const kept of ['pid=31337', 'HOSTED_TRANSFER', 'code 1234567', 'code=5', '%USERPROFILE%']) assert.ok(out.includes(kept), kept + ' is kept: ' + out);
});

test('Yui records are scrubbed before they are written', t => {
  const root = fresh(t), Y = yui();
  const user = process.env.USERNAME || os.userInfo().username;
  const entry = Y.record(root, { type: 'game-crashed', previous: 'launch-window-wait', ms: 4200, reasonCode: 'GAME_PROCESS_EXITED', rawError: `C:\\Users\\${user}\\Games\\x.exe QQ 1234567890 token=abcdef123456`, game: { title: 'Example', engine: 'kirikiri' } });
  const text = fs.readFileSync(path.join(root, 'logs/yui-faults.jsonl'), 'utf8');
  assert.ok(entry && text.includes('GAME_PROCESS_EXITED'));
  for (const secret of ['1234567890', 'abcdef123456', `\\Users\\${user}\\`]) assert.ok(!text.includes(secret), secret);
});

test('the dedupe key: one issue per problem, different problems apart, same in the app and the relay', async () => {
  const Y = yui(), relay = await import('../relay/src/yui.js');
  assert.deepEqual([...Y.faults].sort(), [...relay.faults].sort());
  assert.deepEqual([...Y.stages].sort(), [...relay.stages].sort());
  const cases = [
    [['frontend-error', 'home-ready'], 'frontend-error:page'], [['frontend-error', 'content-painted'], 'frontend-error:page'],
    [['frontend-error', 'document'], 'frontend-error:webview'], [['frontend-error', 'route-failed'], 'frontend-error:after-fault'],
    [['game-hook-failed', 'home-ready'], 'game-hook-failed'], [['game-hook-failed', 'notice-closed'], 'game-hook-failed'],
    [['game-crashed', 'launch-window-wait'], 'game-crashed:launch-window-wait'], [['game-crashed', 'launch-locale-start'], 'game-crashed:launch-locale-start'],
    [['download-network', 'download-downloading'], 'download-network:download-downloading'], [['download-disk-full', 'download-downloading'], 'download-disk-full:download-downloading'],
  ];
  for (const [[stage, previous], key] of cases) {
    assert.equal(Y.group(stage, previous), key, stage + ' after ' + previous);
    assert.equal(relay.group(stage, previous), key);
  }
  assert.equal(Y.downloadReason('HOSTED_SPACE'), 'disk-full');
  assert.equal(Y.downloadReason('disk_full'), 'disk-full');
  assert.equal(Y.downloadReason('ECONNRESET'), 'network');
  assert.deepEqual(Y.DOWNLOAD_REASONS, require('../services/remote-games/failure.cjs').reasonCodes.map(c => c.replace(/_/g, '-')), 'the reasons are the game-acquire codes');
  assert.equal(Y.launchFault('GAME_PROCESS_EXITED'), 'game-crashed');
  assert.equal(Y.launchFault('GAME_STEAM_REQUIRED'), 'game-launch-blocked');
});

test('the relay opens one issue per group and keeps different groups apart', async () => {
  const { yuiPost, syncYui } = await import('../relay/src/yui.js');
  const sql = new DatabaseSync(':memory:');
  for (const name of ['0032_yui.sql', '0048_yui_groups.sql']) sql.exec(fs.readFileSync(path.join(__dirname, '../relay/migrations', name), 'utf8'));
  const issues = [], env = { GITHUB_TOKEN: 'mock', DB: { prepare: q => ({ bind: (...v) => ({ run: () => sql.prepare(q).run(...v), first: () => sql.prepare(q).get(...v), all: () => ({ results: sql.prepare(q).all(...v) }) }) }) },
    fetch: async (url, { method, body }) => {
      if (method === 'GET') return { ok: true, json: async () => issues };
      if (method === 'POST') { const issue = { ...JSON.parse(body), number: 100 + issues.length }; issues.push(issue); return { ok: true, json: async () => issue }; }
      const n = Number(/\/issues\/(\d+)$/.exec(url)[1]), issue = issues.find(i => i.number === n); Object.assign(issue, JSON.parse(body)); return { ok: true, json: async () => issue };
    } };
  const post = v => yuiPost({}, env, { readJSON: async () => ({ value: v }), fail: () => false, json: v => v.ok, hit: async () => true }, 'mock', new Date());
  const id = n => String(n).padStart(64, '0');
  assert.equal(await post({ id: id(1), stage: 'frontend-error', previous: 'home-ready', ms: 1 }), true);
  assert.equal(await post({ id: id(2), stage: 'frontend-error', previous: 'content-painted', ms: 2 }), true);
  assert.equal(await post({ id: id(3), stage: 'frontend-error', previous: 'document', ms: 3 }), true);
  assert.equal(await post({ id: id(4), stage: 'download-network', previous: 'download-downloading', ms: 4 }), true);
  assert.equal(await post({ id: id(4), stage: 'download-network', previous: 'download-downloading', ms: 4 }), true, 'a resend is accepted and not counted');
  assert.equal(await post({ id: id(5), stage: 'download-network', previous: 'not-a-stage', ms: 5 }), false);
  await syncYui(env); await syncYui(env);
  assert.deepEqual(issues.map(i => i.title).sort(), ['[Yui] download-network:download-downloading', '[Yui] frontend-error:page', '[Yui] frontend-error:webview']);
  assert.match(issues.find(i => i.title.endsWith('frontend-error:page')).body, /Occurrences: 2/);
  assert.match(issues.find(i => i.title.endsWith('download-network:download-downloading')).body, /Occurrences: 1/);
  sql.close();
});

test('on this PC: one report per group per session, a daily cap, and the rest only counted', async t => {
  const root = fresh(t), Y = yui(), dir = path.join(root, 'logs/yui'); fs.mkdirSync(dir, { recursive: true });
  const now = Date.now();
  for (let s = 0; s < 5; s++) fs.writeFileSync(path.join(dir, (now - 5000 + s) + '-' + s + '.log'), '0 home-ready\n' + Array.from({ length: 20 }, (_, i) => `${10 + i} frontend-error`).join('\n') + '\n');
  grant(root, now - 60000);
  const sent = [];
  await Y.flush(root, { urls: ['https://relay.invalid/api/yui'], fetcher: fake(sent), now });
  assert.equal(sent.length, Y.PER_GROUP_DAY, '100 frontend errors in 5 sessions → 3 reports');
  await Y.flush(root, { urls: ['https://relay.invalid/api/yui'], fetcher: fake(sent), now: now + 1000 });
  assert.equal(sent.length, Y.PER_GROUP_DAY, 'nothing new the second time');
  const box = JSON.parse(fs.readFileSync(path.join(root, 'logs/yui-outbox.json'), 'utf8'));
  assert.equal(box.suppressed, 100 - Y.PER_GROUP_DAY);
});

test('a report that cannot be delivered waits and is retried; a refused one never blocks the next', async t => {
  const root = fresh(t), Y = yui(), now = Date.now();
  grant(root, now - 60000);
  Y.record(root, { type: 'game-crashed', previous: 'launch-window-wait', ms: 10, reasonCode: 'GAME_PROCESS_EXITED' }, { now: now - 3000 });
  Y.record(root, { type: 'game-no-text', previous: 'game-running', ms: 70000, reasonCode: 'NO_TEXT' }, { now: now - 2000 });
  const url = 'https://relay.invalid/api/yui', seen = [];
  /* offline: nothing reaches a relay, both stay queued */
  await Y.flush(root, { urls: [url], now, fetcher: async () => { throw Error('offline'); } });
  let box = JSON.parse(fs.readFileSync(path.join(root, 'logs/yui-outbox.json'), 'utf8'));
  assert.equal(box.pending.length, 2);assert.ok(box.pending[0].retryAt > now);
  /* before the retry time: not sent again */
  await Y.flush(root, { urls: [url], now: now + 1000, fetcher: assert.fail });
  /* later: the relay refuses the first (an older relay that does not know the type) and takes the second */
  await Y.flush(root, { urls: [url], now: now + 3600000, fetcher: async (u, request) => { const v = JSON.parse(request.body); seen.push(v.stage); const ok = v.stage !== 'game-crashed'; return { ok, status: ok ? 200 : 400, json: async () => ({ ok }) }; } });
  assert.deepEqual(seen, ['game-crashed', 'game-no-text']);
  box = JSON.parse(fs.readFileSync(path.join(root, 'logs/yui-outbox.json'), 'utf8'));
  assert.deepEqual(box.pending.map(p => p.stage), ['game-crashed'], 'the refused report is kept for a later relay');
  await Y.flush(root, { urls: [url], now: now + 3 * 3600000, fetcher: fake(seen) });
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'logs/yui-outbox.json'), 'utf8')).pending.length, 0);
});

test('the log package says reasonCode, site, stage and rawError where the QQ bot reads them', async t => {
  const root = fresh(t), Y = yui(), diag = require('../services/diagnostics.cjs'), bot = require('./fixtures/qqbot-download-parser.cjs');
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec('CREATE TABLE games(id TEXT,title TEXT,library TEXT,original TEXT,last_launched_at INTEGER,removed_at INTEGER)');
  const user = process.env.USERNAME || os.userInfo().username;
  Y.downloadFailure(root, { reasonCode: 'disk_full', stage: 'downloading', site: 'https://dl.example.com/a/b.7z?token=secret', rawError: `ENOSPC: no space left, write C:\\Users\\${user}\\Downloads\\x.7z`, game: { title: 'Example' } });
  Y.record(root, { type: 'game-crashed', previous: 'launch-window-wait', ms: 3000, reasonCode: 'GAME_PROCESS_EXITED', stage: 'window-wait', rawError: 'exit 3221225477' });
  const pack = diag.buildAll(root, db, { version: '9.9.9' });
  const entries = diag.zipEntries(fs.readFileSync(pack.path)).map(e => ({ name: e.name, text: e.data.toString('utf8') }));
  assert.ok(entries.some(e => e.name === 'yui/faults.json'));
  const read = bot.readPackage(entries);
  assert.equal(read.length, 1, 'one download failure, and the launch crash is not taken for one: ' + JSON.stringify(read));
  assert.equal(read[0].code, 'disk_full', 'the game-acquire reason code (services/remote-games/failure.cjs)');
  assert.equal(read[0].site, 'dl.example.com');
  assert.equal(read[0].stage, 'downloading');
  assert.match(read[0].error, /ENOSPC/);
  assert.match(read[0].time, /^\d{4}-\d\d-\d\dT/);
  const file = JSON.parse(entries.find(e => e.name === 'yui/faults.json').text);
  assert.equal(file.schema, 1);
  assert.deepEqual(Object.keys(file.downloads[0]).filter(k => ['reasonCode', 'siteId', 'stage', 'rawError', 'time'].includes(k)).sort(), ['rawError', 'reasonCode', 'siteId', 'stage', 'time']);
  assert.ok(!entries.find(e => e.name === 'yui/faults.json').text.includes(`\\Users\\${user}\\`));
  assert.ok(file.faults.some(f => f.type === 'game-crashed' && f.reasonCode === 'GAME_PROCESS_EXITED'));
});

test('a download failure in the remote game list lands in the fault journal with its step and reason', async t => {
  const root = fresh(t), Y = yui();
  const { Downloads } = require('../services/remote-games/downloads.cjs');
  const downloads = new Downloads(root, async () => { throw Object.assign(Error('HOSTED_NETWORK'), { code: 'ECONNRESET' }); }, () => {}, { siteOf: () => 'https://nas.example.org/dav' });
  downloads.setDestination(path.join(root, 'games'));
  downloads.start('lib1', '/Game.7z');
  await downloads.running?.done;
  const [entry] = Y.journal(root);
  assert.equal(entry.type, 'download-network');
  assert.equal(entry.previous, 'download-checking');
  assert.equal(entry.reasonCode, 'network', 'the reason code the download panel shows (job.failure)');
  assert.match(entry.rawError, /HOSTED_NETWORK/);
  assert.equal(entry.site, 'nas.example.org');
});
