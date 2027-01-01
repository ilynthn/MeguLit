// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 记忆曲线的开关（services/anki-curve.cjs）。Anki 是内存里的替身，不启动也不连真的 Anki */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const { AnkiCurve, NAME } = require('../services/anki-curve.cjs'), { Anki } = require('../core/anki.cjs');

function rig(t, { on = false } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-anki-curve-')), db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT)'); fs.mkdirSync(path.join(base, 'addons21'));
  t.after(() => { db.close(); fs.rmSync(base, { recursive: true, force: true }); });
  const folder = path.join(base, 'addons21', NAME), anki = { on, profile: 'Anna', loaded: false, supported: true, fail: false, writes: [] };
  const fetcher = async (_url, options) => {
    const { action, params } = JSON.parse(options.body); let result = null, error = null;
    if (action === 'getActiveProfile') result = anki.profile;
    else if (action === 'getMediaDirPath') result = path.join(base, anki.profile, 'collection.media');
    else if (action === 'megulitCurve' && anki.loaded) {
      if (params.on !== undefined) { anki.writes.push(params.on); if (anki.fail) error = 'database is locked'; else anki.on = params.on; }
      result = { supported: anki.supported, on: anki.on };
    } else error = 'unsupported action';
    return { ok: true, headers: { get: () => 'application/json' }, json: async () => ({ result, error }) };
  };
  const curve = () => new AnkiCurve({ db, config: {}, anki: new Anki(fetcher) });
  const look = async (from = curve().status()) => { const { available, on, live, ask, waiting, failed } = await from; return available ? [on && '开', live && '生效', ask && '要说明', waiting && '等重启', failed && '没成'].filter(Boolean).join() || '关' : '没有'; };
  return { anki, folder, curve, look, there: () => fs.existsSync(path.join(folder, '__init__.py')), restart: () => { anki.loaded = fs.existsSync(path.join(folder, '__init__.py')); } };
}

test('默认开，但点「好」之前不放插件也不写；放好以后到重启 Anki 之前不说已经生效', async t => {
  const { anki, curve, look, there, restart } = rig(t);
  assert.equal(await look(), '开,要说明'); assert.equal(there(), false);
  assert.equal(await look(curve().set(true)), '开,等重启'); assert.equal(there(), true);
  assert.equal(await look(), '开,等重启'); assert.deepEqual(anki.writes, []);
  restart(); assert.equal(await look(), '开,生效'); assert.equal(await look(), '开,生效');
  assert.deepEqual([anki.on, anki.writes], [true, [true]], '只写一次');
  assert.deepEqual(curve().get().profiles, { Anna: { original: false, done: true } }, '原来是关的，记下了');
});

test('关过一次就不再自己打开，重启和更新以后也一样；没说明过就关的连插件都不放', async t => {
  const { anki, curve, look, there, restart } = rig(t);
  assert.equal(await look(curve().set(false)), '关'); assert.equal(there(), false); assert.equal(await look(), '关');
  await curve().set(true); restart(); await curve().status();
  assert.equal(await look(curve().set(false)), '关'); assert.equal(anki.on, false);
  restart(); assert.equal(await look(), '关'); assert.deepEqual(anki.writes, [true, false]);
  assert.equal(await look(curve().set(true)), '开,生效');
  anki.on = false; assert.equal(await look(), '关', '在 Anki 里自己关掉的也算'); assert.equal(await look(), '关'); assert.deepEqual(anki.writes, [true, false, true]);
});

test('本来就开着的直接显示开，不重写；换一个 Anki 用户各记各的', async t => {
  const { anki, curve, look, restart } = rig(t, { on: true });
  await curve().set(true); restart(); assert.equal(await look(), '开,生效'); assert.deepEqual(anki.writes, []);
  assert.deepEqual(curve().get().profiles.Anna, { original: true, done: true });
  anki.profile = 'Ben'; anki.on = false; assert.equal(await look(), '开,生效');
  assert.deepEqual(curve().get().profiles.Ben, { original: false, done: true });
});

test('写失败、关失败、Anki 太旧：不假装成功', async t => {
  const { anki, curve, look, restart } = rig(t);
  await curve().set(true); restart(); anki.fail = true;
  assert.equal(await look(), '没成'); assert.equal(anki.on, false);
  anki.fail = false; assert.equal(await look(), '开,生效', '下次进来再试');
  anki.fail = true; await assert.rejects(curve().set(false)); assert.equal(await look(), '开,生效', '没关成就还是开');
  anki.supported = false; assert.equal(await look(), '没有', '到期日保不住不变的旧版 Anki 不给开关');
});

test('插件只换开关，不重新安排卡片；文件有变化才重写；在 Anki 里停用了照实说', async t => {
  const { folder, curve } = rig(t), source = fs.readFileSync(path.join(__dirname, '..', 'core', 'anki-curve-addon.py'), 'utf8');
  assert.match(source, /"fsrs_reschedule": False/); assert.doesNotMatch(source, /fsrs_reschedule": (?!False)|set_due_date|set_config/);
  await curve().set(true); assert.equal(fs.readFileSync(path.join(folder, '__init__.py'), 'utf8'), source); assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')).package, NAME);
  fs.writeFileSync(path.join(folder, '__init__.py'), 'old'); await curve().set(true); assert.equal(fs.readFileSync(path.join(folder, '__init__.py'), 'utf8'), source);
  fs.writeFileSync(path.join(folder, 'meta.json'), '{"disabled":true}');
  const now = await curve().status(); assert.deepEqual([now.disabled, now.on, now.waiting], [true, false, false]);
});
