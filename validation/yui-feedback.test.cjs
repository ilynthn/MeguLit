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
  assert.deepEqual(issues.map(i => i.title).sort(), ['[Yui] frontend-error:page', '[Yui] frontend-error:webview', '[Yui] task-network:task-transfer']);
  assert.match(issues.find(i => i.title.endsWith('frontend-error:page')).body, /Occurrences: 2/);
  const task = issues.find(i => i.title.endsWith('task-network:task-transfer'));
  assert.match(task.body, /Failure: task-network\nGroup: task-network:task-transfer\nOccurrences: 1\nLatest previous stage: task-transfer\n/);
  for (const issue of issues) assert.doesNotMatch(issue.title + issue.body, /download/i, 'public issue text: ' + issue.title);
  sql.close();
});

test('an issue opened under the old group name is found again: counted there, never opened twice', async () => {
  const { yuiPost, syncYui } = await import('../relay/src/yui.js');
  const sql = new DatabaseSync(':memory:');
  for (const name of ['0032_yui.sql', '0048_yui_groups.sql']) sql.exec(fs.readFileSync(path.join(__dirname, '../relay/migrations', name), 'utf8'));
  const old = { number: 42, title: '[Yui] download-network:download-downloading', labels: ['yui-report', 'diagnostics'], body: '<!-- megulit-yui:download-network:download-downloading -->\r\nFailure: download-network\r\nOccurrences: 3' };
  const issues = [old], posts = [], env = { GITHUB_TOKEN: 'mock', DB: { prepare: q => ({ bind: (...v) => ({ run: () => sql.prepare(q).run(...v), first: () => sql.prepare(q).get(...v), all: () => ({ results: sql.prepare(q).all(...v) }) }) }) },
    fetch: async (url, { method, body }) => {
      if (method === 'GET') return { ok: true, json: async () => /labels=yui-report/.test(url) ? issues : [] };
      if (method === 'POST') { const issue = { ...JSON.parse(body), number: 100 + issues.length }; posts.push(issue); if (/\/issues$/.test(url)) issues.push(issue); return { ok: true, json: async () => issue }; }
      const n = Number(/\/issues\/(\d+)$/.exec(url)?.[1]), issue = issues.find(i => i.number === n) || {}; Object.assign(issue, JSON.parse(body)); return { ok: true, json: async () => issue };
    } };
  const post = v => yuiPost({}, env, { readJSON: async () => ({ value: v }), fail: () => false, json: v => v.ok, hit: async () => true }, 'mock', new Date());
  assert.equal(await post({ id: '7'.repeat(64), stage: 'download-network', previous: 'download-downloading', ms: 9 }), true);
  await syncYui(env);
  assert.deepEqual(issues.filter(i => /^\[Yui\] /.test(i.title)).map(i => i.number), [42], 'no second issue for the same problem');
  assert.match(old.body, /^<!-- megulit-yui:task-network:task-transfer -->\nFailure: task-network\n/, 'the old issue gets the count, under the new name');
  assert.equal(old.title, '[Yui] task-network:task-transfer', 'and its title reads the new way too');
  assert.equal(sql.prepare('SELECT issue FROM yui_groups WHERE grp=?').get('download-network:download-downloading').issue, 42, 'the D1 group key is unchanged');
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
  Y.downloadFailure(root, { reasonCode: 'disk_full', stage: 'downloading', site: 'https://zd.files-a-cdn.invalid/file/a/b.7z?token=secret', rawError: `ENOSPC: no space left, write C:\\Users\\${user}\\Downloads\\x.7z`, game: { title: 'Example' } });
  Y.record(root, { type: 'game-crashed', previous: 'launch-window-wait', ms: 3000, reasonCode: 'GAME_PROCESS_EXITED', stage: 'window-wait', rawError: 'exit 3221225477' });
  const pack = diag.buildAll(root, db, { version: '9.9.9' });
  const entries = diag.zipEntries(fs.readFileSync(pack.path)).map(e => ({ name: e.name, text: e.data.toString('utf8') }));
  assert.ok(entries.some(e => e.name === 'yui/faults.json'));
  const read = bot.readPackage(entries);
  assert.equal(read.length, 1, 'one download failure, and the launch crash is not taken for one: ' + JSON.stringify(read));
  assert.equal(read[0].code, 'disk_full', 'the game-acquire reason code (services/remote-games/failure.cjs)');
  assert.equal(read[0].site, 'private', 'custom addresses stay private');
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
  /* review C: a NAS the user set up is no site name in a report */
  downloads.setDestination(path.join(root, 'games'));
  downloads.start('lib1', '/Game.7z');
  await downloads.running?.done;
  const [entry] = Y.journal(root);
  assert.equal(entry.type, 'download-network');
  assert.equal(entry.previous, 'download-checking');
  assert.equal(entry.reasonCode, 'network', 'the reason code the download panel shows (job.failure)');
  assert.match(entry.rawError, /HOSTED_NETWORK/);
  assert.equal(entry.site, 'private');
});

/* ---- review of #2177 (A–E): each fails on cc99f1f8f ---- */
test('A: a download failure keeps no netdisk passcode, share account, network share or user@host in Yui records', async t => {
  const root = fresh(t), Y = yui();
  const { Downloads } = require('../services/remote-games/downloads.cjs');
  const cause = 'GET https://pan.example.com/s/1x?pwd=ab12 via smb://bob:hunter2@nas/share copy \\\\NAS-HOME\\share\\x.7z as bob@nas';
  const downloads = new Downloads(root, async () => { throw Object.assign(Error('HOSTED_NETWORK'), { code: 'ECONNRESET', last: Error(cause) }); }, () => {}, { siteOf: () => 'smb' });
  downloads.setDestination(path.join(root, 'games'));
  downloads.start('lib1', '/Game.7z');
  await downloads.running?.done;
  const [entry] = Y.journal(root), pack = Y.packageFile(root).data;
  assert.match(entry.rawError, /HOSTED_NETWORK/);
  for (const secret of ['ab12', 'pan.example.com', 'hunter2', 'bob', 'NAS-HOME', '@nas']) {
    assert.ok(!entry.rawError.includes(secret), secret + ' left the journal: ' + entry.rawError);
    assert.ok(!pack.includes(secret), secret + ' left yui/faults.json');
  }
  assert.equal(require('../services/remote-games/failure.cjs').redact(cause).includes('hunter2'), false, 'one rule: game-acquire\'s');
});

test('B: scrub removes network shares', () => {
  const { scrub } = require('../services/diagnostics.cjs');
  for (const raw of ['open \\\\NAS-HOME\\share\\games\\x.7z', 'copy \\\\192.168.1.5\\games now', '{"dir":"\\\\\\\\NAS-HOME\\\\share\\\\a"}']) {
    const out = scrub(raw, { user: '', profile: '', names: [] });
    assert.doesNotMatch(out, /NAS-HOME|192\.168\.1\.5|share|games\\/, raw + ' → ' + out);
    assert.match(out, /<unc>/);
  }
  assert.equal(scrub('"%USERPROFILE%\\\\Desktop" D:\\Games\\a', { user: '', profile: '', names: [] }), '"%USERPROFILE%\\\\Desktop" D:\\Games\\a', 'local paths are not shares');
});
test('B: scrub removes the account in a URL', () => {
  const { scrub } = require('../services/diagnostics.cjs');
  for (const [raw, kept] of [['smb://bob:pw@host/share', 'smb://<user>@host/share'], ['https://alice:pw@host.example.com/a', 'https://<user>@host.example.com/a']]) {
    const out = scrub(raw, { user: '', profile: '', names: [] });
    assert.equal(out, kept);
  }
});
test('B: scrub removes pwd, key, session, uid and access_key query parameters', () => {
  const { scrub } = require('../services/diagnostics.cjs');
  for (const name of ['pwd', 'key', 'session', 'uid', 'access_key']) {
    const out = scrub(`https://pan.example.com/s/1x?a=1&${name}=v9z&b=2`, { user: '', profile: '', names: [] });
    assert.equal(out, `https://pan.example.com/s/1x?a=1&${name}=<secret>&b=2`, name);
  }
  assert.equal(scrub('提取码 ab12 访问码：Zx9q', { user: '', profile: '', names: [] }), '提取码 <secret> 访问码：<secret>');
  assert.equal(scrub('密码错误', { user: '', profile: '', names: [] }), '密码错误', 'words stay');
});
test('B: secret values of any length are removed', () => {
  const { scrub } = require('../services/diagnostics.cjs');
  for (const [raw, kept] of [['token=abc', 'token=<secret>'], ['password: x1', 'password: <secret>'], ['?sig=ab', '?sig=<secret>'], ['cookie=s', 'cookie=<secret>']])
    assert.equal(scrub(raw, { user: '', profile: '', names: [] }), kept);
});

test('C: only a public download site game-acquire knows, or a protocol, is named; anything else is private', () => {
  const Y = yui();
  for (const [raw, kept] of [['http://bob-pc:5005/files', 'private'], ['bob-pc', 'private'], ['https://mynas.myds.me/dav', 'private'], ['192.168.1.5', 'private'], ['https://alice:pw@nas.example.org', 'private'],
    ['https://evilfiles-a.invalid/x', 'private'], ['https://zd.files-a-cdn.invalid/file/a.7z', 'private'], ['www.files-a.invalid', 'private'], ['smb', 'smb'], ['webdav', 'webdav']])
    assert.equal(Y.site(raw), kept, raw);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yui-site-'));
  try { assert.equal(Y.downloadFailure(root, { reasonCode: 'network', stage: 'downloading', site: 'http://bob-pc:5005' }).site, 'private'); } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('D: the upload sends the note the preview showed, the contact apart, and a scrubbed game title', async t => {
  const root = fresh(t);
  process.env.MEGULIT_ROOT = root; t.after(() => { delete process.env.MEGULIT_ROOT; });
  const dir = path.join(root, 'data/diagnostics'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'MeguLit-diag-all-1.zip'); fs.writeFileSync(file, 'PK');
  const up = require('../services/diagnostics-upload.cjs'), seen = [];
  t.mock.method(up, 'upload', async (zip, meta) => { seen.push(meta); return { state: 'uploaded', issueUrl: 'https://github.com/o/r/issues/1', id: 'x' }; });
  const { dispatch } = require('../services/bridge.cjs');
  const user = process.env.USERNAME || os.userInfo().username;
  const { texts } = await dispatch({ action: 'feedback_scrub', texts: [`卡在 C:\\Users\\${user}\\Games\\x 和 \\\\NAS-HOME\\share smb://bob:pw@nas QQ 12345678`, '[游戏] X'] });
  for (const secret of [`\\Users\\${user}\\`, 'NAS-HOME', 'bob:pw', '12345678']) assert.ok(!texts[0].includes(secret), secret + ': ' + texts[0]);
  const note = texts.join('\n\n');
  await dispatch({ action: 'diagnostics_upload', path: file, meta: { version: '9.9.9', game: { title: 'Example smb://bob:pw@nas \\\\NAS-HOME\\g' }, note, contact: 'QQ 12345678' } });
  assert.equal(seen[0].note, note, 'the note goes out as the preview showed it');
  assert.equal(seen[0].contact, 'QQ 12345678', 'the contact goes to the relay in its own field');
  assert.equal(up.requestMeta(Buffer.from('PK'), { contact: 'QQ 1' }).contact, 'QQ 1');
  /* review 2 item 4: the title becomes the issue title, so it is scrubbed like the preview's game line */
  assert.equal(seen[0].game.title, 'Example smb://<user>@nas <unc>');
});
test('D: the relay keeps the contact out of the public issue', async () => {
  const { validateMeta, issueBody } = await import('../relay/src/validate.js');
  const { feedbackIssue } = await import('../relay/src/feedback.js');
  const meta = validateMeta({ version: '1.4.40', game: { title: 'x' }, note: 'n', contact: 'QQ 12345678' });
  assert.equal(meta.value.contact, 'QQ 12345678', 'kept for the maintainers (D1 diagnostics.contact)');
  assert.doesNotMatch(issueBody(meta.value, 'https://relay.invalid/d', 30), /12345678/);
  assert.match(fs.readFileSync(path.join(__dirname, '../relay/src/worker.js'), 'utf8'), /INSERT INTO diagnostics\([^)]*contact\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '../relay/migrations/0049_diagnostics_contact.sql'), 'utf8'), /ALTER TABLE diagnostics ADD COLUMN contact/);
  assert.doesNotMatch(feedbackIssue({ kind: 'feedback', text: 'x', contact: 'QQ 12345678', lang: 'zh', page: 'app/1.4.40' }).body, /12345678/, 'the text-only report from the app too');
});

test('E: a 429 ends the round at once; a 5xx tries the next relay and only all of them failing ends it; Yui has its own relay quota', async t => {
  const three = (root, Y, now) => {
    grant(root, now - 60000);
    Y.record(root, { type: 'game-crashed', previous: 'launch-window-wait', ms: 10, reasonCode: 'A' }, { now: now - 3000 });
    Y.record(root, { type: 'game-no-text', previous: 'game-running', ms: 70000, reasonCode: 'B' }, { now: now - 2000 });
    Y.record(root, { type: 'download-network', previous: 'download-downloading', ms: 5, reasonCode: 'network' }, { now: now - 1000 });
  };
  const urls = ['https://cn.relay.invalid/api/yui', 'https://relay.invalid/api/yui'];
  for (const [label, answer, expected] of [['429', () => 429, 1], ['all 5xx', () => 503, 2]]) {
    const root = fresh(t), Y = yui(), now = Date.now(); three(root, Y, now);
    let requests = 0;
    await Y.flush(root, { urls, now, fetcher: async () => { requests++; const status = answer(); return { ok: false, status, json: async () => ({ ok: false }) }; } });
    assert.equal(requests, expected, label + ': then the round stops');
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'logs/yui-outbox.json'), 'utf8')).pending.length, 3, label + ': nothing is lost');
  }
  /* review 2 item 1: the CN relay answers 502 for good; the other one still takes every report */
  const root = fresh(t), Y = yui(), now = Date.now(); three(root, Y, now);
  const hits = [];
  await Y.flush(root, { urls, now, fetcher: async url => { hits.push(url); const ok = !url.includes('cn.'); return { ok, status: ok ? 200 : 502, json: async () => ({ ok }) }; } });
  assert.equal(hits.filter(u => !u.includes('cn.')).length, 3, 'every report reached the working relay');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'logs/yui-outbox.json'), 'utf8')).pending.length, 0);
  const { yuiPost } = await import('../relay/src/yui.js'), kinds = [];
  await yuiPost({}, {}, { readJSON: async () => ({ error: 'X' }), fail: () => false, json: v => v, hit: async (env, kind) => { kinds.push(kind); return true; } }, 'ip', new Date());
  assert.deepEqual(kinds, ['yui'], 'not the logs upload\'s diag bucket');
  assert.match(fs.readFileSync(path.join(__dirname, '../relay/src/worker.js'), 'utf8'), /\byui:\[\d+,3600\]/);
});

test('megulit.com feedback: the contact is kept apart and the text goes through the app\'s own scrub rules', async () => {
  const { validateFeedback, feedbackIssue } = await import('../relay/src/feedback.js');
  const rules = require('../core/scrub-rules.cjs'), diag = require('../services/diagnostics.cjs');
  const text = '下载卡住 C:\\Users\\alice\\Downloads\\x.7z \\\\NAS-HOME\\share smb://bob:pw@nas https://pan.example.com/s/1?pwd=ab12 mail a.b@example.org QQ 12345678 token=abc';
  for (const page of ['/', 'app/1.4.40']) {
    const checked = validateFeedback({ kind: 'feedback', text, contact: 'QQ 87654321', lang: 'zh', page });
    assert.equal(checked.value.contact, 'QQ 87654321', 'kept in the relay\'s entry for the maintainers');
    assert.equal(checked.value.text, rules.scrubText(text), 'the same rules as the app');
    const issue = feedbackIssue(checked.value);
    for (const secret of ['87654321', '12345678', 'alice', 'NAS-HOME', 'bob:pw', 'ab12', 'example.org', 'token=abc'])
      assert.ok(!(issue.title + issue.body).includes(secret), page + ': ' + secret + ' reached the public issue');
    assert.match(issue.body, /联系方式：已留，由 relay 单独保存，仅维护者可见/);
  }
  assert.equal(diag.scrubSecrets, rules.scrubSecrets, 'the app\'s scrub uses the shared rules, not a copy');
});

/* ---- second review of #2177 (items 2–9; item 1 is in E above): each fails on 00e6beeee ---- */
const plain = text => require('../core/scrub-rules.cjs').scrubText(text);
test('review 2 item 2: a network share right after Chinese text or full-width punctuation is removed', () => {
  assert.equal(plain('路径：\\\\NAS-HOME\\games\\x'), '路径：<unc>');
  assert.equal(plain('游戏在\\\\NAS-HOME\\games'), '游戏在<unc>');
  assert.equal(plain('"C:\\\\Users\\\\x\\\\y" "%USERPROFILE%\\\\Desktop"'), '"C:\\\\Users\\\\<user>\\\\y" "%USERPROFILE%\\\\Desktop"', 'not a share');
});
test('review 2 item 3: the relay takes an old app\'s "联系方式：" line out of the note and the text, and scrubs the rest', async () => {
  const { validateMeta, issueBody } = await import('../relay/src/validate.js');
  const { validateFeedback, feedbackIssue } = await import('../relay/src/feedback.js');
  /* web/feedback-ui.js in v1.4.39: [reason, game, 联系方式：…].join('\n\n') */
  const old = '游戏打不开 C:\\Users\\alice\\x\n\n[游戏] X\n\n联系方式：12345678';
  const meta = validateMeta({ version: '1.4.39', game: { title: 'X' }, note: old }).value;
  assert.equal(meta.contact, '12345678');
  assert.equal(meta.note, '游戏打不开 C:\\Users\\<user>\\x\n\n[游戏] X');
  assert.doesNotMatch(issueBody(meta, 'https://relay.invalid/d', 30), /12345678|alice/);
  const text = validateFeedback({ kind: 'feedback', text: old + '\n\n[日志未上传：upload failed]', contact: '', lang: 'zh', page: 'app/1.4.39' }).value;
  assert.equal(text.contact, '12345678');
  assert.doesNotMatch(feedbackIssue(text).body, /12345678|alice/);
});
test('review 2 item 4: the relay scrubs the game title of an upload too', async () => {
  const { validateMeta, issueBody } = await import('../relay/src/validate.js');
  const meta = validateMeta({ version: '1.4.39', game: { title: 'X C:\\Users\\alice\\g smb://bob:pw@nas' }, note: 'n' }).value;
  assert.equal(meta.game.title, 'X C:\\Users\\<user>\\g smb://<user>@nas');
  assert.doesNotMatch(issueBody(meta, 'https://relay.invalid/d', 30), /alice|bob:pw/);
});
test('review 2 item 5: what the relay puts in the issue is the preview word for word, even after "token:"', async t => {
  const { dispatch } = require('../services/bridge.cjs');
  const { validateMeta } = await import('../relay/src/validate.js');
  const { texts } = await dispatch({ action: 'feedback_scrub', texts: ['弹出 token:', '[游戏] 千恋＊万花', '[Yui] download-network · 站点 private'] });
  assert.equal(texts[1], '[游戏] 千恋＊万花');
  const note = texts.join('\n\n');
  assert.equal(validateMeta({ note }).value.note, note);
  assert.equal(plain('token:\n\n[游戏] 千恋＊万花'), 'token:\n\n[游戏] 千恋＊万花', 'no rule reaches over a line break');
});
test('review 2 item 6: the AList sign parameter is removed', () => {
  assert.equal(plain('https://alist.example.com/d/a.7z?sign=AbC123=:0&x=1'), 'https://alist.example.com/d/a.7z?sign=<secret>&x=1');
});
test('review 2 item 7: placeholder words and non-ASCII values are no secrets', () => {
  for (const kept of ['token: expired', 'cookie: none', 'password: 不对', 'secret=null', 'token=undefined', 'cookie: missing', 'token: invalid', 'sig=true', 'password=false'])
    assert.equal(plain(kept), kept);
  assert.equal(plain('token: abc123'), 'token: <secret>');
  assert.equal(plain('token=expiredabc'), 'token=<secret>', 'a word only when it is the whole value');
});
test('review 2 item 8: this PC\'s user name alone is replaced in logs, never in what a person typed or a game title', async t => {
  const diag = require('../services/diagnostics.cjs'), who = { user: 'rance', profile: 'C:\\Users\\rance', names: [] };
  assert.equal(diag.scrubUser('Rance X 很好玩，装在 C:\\Users\\rance\\Games', who), 'Rance X 很好玩，装在 %USERPROFILE%\\Games');
  assert.match(diag.scrub('user rance logged in', who), /<user>/, 'logs still lose the user name');
  const saved = { USERNAME: process.env.USERNAME, USERPROFILE: process.env.USERPROFILE };
  Object.assign(process.env, { USERNAME: 'rance', USERPROFILE: 'C:\\Users\\rance' });
  t.after(() => Object.assign(process.env, saved));
  const { dispatch } = require('../services/bridge.cjs');
  assert.deepEqual((await dispatch({ action: 'feedback_scrub', texts: ['Rance X 打不开', '[游戏] Rance X'] })).texts, ['Rance X 打不开', '[游戏] Rance X']);
  const root = fresh(t), Y = yui();
  assert.equal(Y.record(root, { type: 'game-crashed', previous: 'launch-window-wait', ms: 1, game: { title: 'Rance X' } }).game.title, 'Rance X');
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec('CREATE TABLE games(id TEXT,title TEXT,library TEXT,original TEXT,last_launched_at INTEGER,removed_at INTEGER)');
  db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?)').run('1', 'Rance X', '{}', '', 1, null);
  const all = diag.collectAll(root, db, { who, extra: [{ name: '问题说明.txt', data: '问题：Rance X 打不开' }] });
  assert.match(all.files.find(f => f.name === 'info.json').data, /"title": "Rance X"/);
  assert.match(all.files.find(f => f.name === '问题说明.txt').data, /Rance X 打不开/);
});
test('review 2 item 9: the contact of an upload goes when its download link expires', async () => {
  const { clearDiagnosticContacts } = await import('../relay/src/worker.js');
  const sql = new DatabaseSync(':memory:');
  for (const name of ['0001_init.sql', '0049_diagnostics_contact.sql']) sql.exec(fs.readFileSync(path.join(__dirname, '../relay/migrations', name), 'utf8'));
  const env = { DB: { prepare: q => ({ bind: (...v) => ({ run: () => { const r = sql.prepare(q).run(...v); return { meta: { changes: Number(r.changes) } }; } }) }) } };
  const insert = sql.prepare('INSERT INTO diagnostics(id,object_key,issue_url,ip_hash,size,sha256,created_at,expires_at,contact) VALUES(?,?,?,?,?,?,?,?,?)');
  insert.run('old', 'k1', '', 'h', 1, 's', 1000, 2000, 'QQ 1'); insert.run('new', 'k2', '', 'h', 1, 's', 1000, 9e9, 'QQ 2');
  assert.equal(await clearDiagnosticContacts(env, new Date(3000 * 1000)), 1);
  assert.deepEqual(sql.prepare('SELECT id,contact FROM diagnostics ORDER BY id').all().map(r => ({ ...r })), [{ id: 'new', contact: 'QQ 2' }, { id: 'old', contact: null }]);
  assert.match(fs.readFileSync(path.join(__dirname, '../relay/src/worker.js'), 'utf8'), /clearDiagnosticContacts\(env,new Date\(event\?\.scheduledTime/, 'on the half-hourly cron');
  sql.close();
});
