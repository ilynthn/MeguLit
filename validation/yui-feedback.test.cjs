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
  Y.downloadFailure(root, { reasonCode: 'disk_full', stage: 'downloading', site: 'https://zd.shinnku.top/file/a/b.7z?token=secret', rawError: `ENOSPC: no space left, write C:\\Users\\${user}\\Downloads\\x.7z`, game: { title: 'Example' } });
  Y.record(root, { type: 'game-crashed', previous: 'launch-window-wait', ms: 3000, reasonCode: 'GAME_PROCESS_EXITED', stage: 'window-wait', rawError: 'exit 3221225477' });
  const pack = diag.buildAll(root, db, { version: '9.9.9' });
  const entries = diag.zipEntries(fs.readFileSync(pack.path)).map(e => ({ name: e.name, text: e.data.toString('utf8') }));
  assert.ok(entries.some(e => e.name === 'yui/faults.json'));
  const read = bot.readPackage(entries);
  assert.equal(read.length, 1, 'one download failure, and the launch crash is not taken for one: ' + JSON.stringify(read));
  assert.equal(read[0].code, 'disk_full', 'the game-acquire reason code (services/remote-games/failure.cjs)');
  assert.equal(read[0].site, 'zd.shinnku.top', 'a public download site game-acquire knows keeps its host');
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
    ['https://evilshinnku.com/x', 'private'], ['https://zd.shinnku.top/file/a.7z', 'zd.shinnku.top'], ['www.shinnku.com', 'shinnku.com'], ['smb', 'smb'], ['webdav', 'webdav']])
    assert.equal(Y.site(raw), kept, raw);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yui-site-'));
  try { assert.equal(Y.downloadFailure(root, { reasonCode: 'network', stage: 'downloading', site: 'http://bob-pc:5005' }).site, 'private'); } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('D: the bridge scrubs the note before the upload and sends the contact apart', async t => {
  const root = fresh(t);
  process.env.MEGULIT_ROOT = root; t.after(() => { delete process.env.MEGULIT_ROOT; });
  const dir = path.join(root, 'data/diagnostics'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'MeguLit-diag-all-1.zip'); fs.writeFileSync(file, 'PK');
  const up = require('../services/diagnostics-upload.cjs'), seen = [];
  t.mock.method(up, 'upload', async (zip, meta) => { seen.push(meta); return { state: 'uploaded', issueUrl: 'https://github.com/o/r/issues/1', id: 'x' }; });
  const { dispatch } = require('../services/bridge.cjs');
  const user = process.env.USERNAME || os.userInfo().username;
  const note = `卡在 C:\\Users\\${user}\\Games\\x 和 \\\\NAS-HOME\\share smb://bob:pw@nas QQ 12345678`;
  await dispatch({ action: 'diagnostics_upload', path: file, meta: { version: '9.9.9', game: { title: 'Example' }, note, contact: 'QQ 12345678' } });
  assert.equal(seen.length, 1);
  for (const secret of [`\\Users\\${user}\\`, 'NAS-HOME', 'bob:pw', '12345678']) assert.ok(!seen[0].note.includes(secret), secret + ': ' + seen[0].note);
  assert.equal(seen[0].contact, 'QQ 12345678', 'the contact goes to the relay in its own field');
  const { texts } = await dispatch({ action: 'feedback_scrub', texts: [note] });
  assert.equal(texts[0], seen[0].note, 'the preview shows the very text the upload sends');
  assert.equal(up.requestMeta(Buffer.from('PK'), { contact: 'QQ 1' }).contact, 'QQ 1');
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

test('E: a 429 or 5xx ends the round; Yui has its own relay quota', async t => {
  for (const status of [429, 503]) {
    const root = fresh(t), Y = yui(), now = Date.now();
    grant(root, now - 60000);
    Y.record(root, { type: 'game-crashed', previous: 'launch-window-wait', ms: 10, reasonCode: 'A' }, { now: now - 3000 });
    Y.record(root, { type: 'game-no-text', previous: 'game-running', ms: 70000, reasonCode: 'B' }, { now: now - 2000 });
    Y.record(root, { type: 'download-network', previous: 'download-downloading', ms: 5, reasonCode: 'network' }, { now: now - 1000 });
    let requests = 0;
    await Y.flush(root, { urls: ['https://relay.invalid/api/yui', 'https://relay2.invalid/api/yui'], now, fetcher: async () => { requests++; return { ok: false, status, json: async () => ({ ok: false, error: 'RATE_LIMITED' }) }; } });
    assert.equal(requests, 1, status + ': one request, then the round stops');
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'logs/yui-outbox.json'), 'utf8')).pending.length, 3, 'nothing is lost');
  }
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
