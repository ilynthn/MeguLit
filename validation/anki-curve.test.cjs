// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 记忆曲线的开关（services/anki-curve.cjs）。Anki 是内存里的替身，不启动也不连真的 Anki */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { DatabaseSync } = require('node:sqlite');
const { AnkiCurve, NAME } = require('../services/anki-curve.cjs'), { Anki } = require('../core/anki.cjs');

function rig(t, { on = false } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-anki-curve-')), db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT)'); fs.mkdirSync(path.join(base, 'addons21'));
  t.after(() => { db.close(); fs.rmSync(base, { recursive: true, force: true }); });
  const folder = path.join(base, 'addons21', NAME), anki = { on, profile: 'Anna', loaded: false, supported: true, fail: false, writes: [], reviews: 0, work: null, reviewing: false, personal: false, fits: [],
    decks: { 1: { name: 'Default', conf: 1 }, 5: { name: '我的日语', conf: 7 }, 8: { name: 'MeguLit', conf: 1 }, 9: { name: 'MeguLit::游戏::甲', conf: 7 }, 10: { name: 'MeguLit::我也放了', conf: 1, foreign: true } } };
  /* 和 core/anki-curve-addon.py 的 _own 同样的一问一答；100 以上是 MeguLit 复制出来的选项 */
  const own = ({ tops = [], known = [], move, back, fit }) => {
    if (anki.reviewing) return { busy: true };
    if (back) { for (const [id, conf] of Object.entries(back)) if (anki.decks[id]?.conf > 100) anki.decks[id].conf = conf; return {}; }
    for (const [id, conf] of Object.entries(move || {})) anki.decks[id].conf = 100 + conf;
    const answer = { found: Object.fromEntries(Object.entries(anki.decks).filter(([id, one]) => id !== '1' && !known.includes(id) && !one.foreign && tops.some(top => one.name === top || one.name.startsWith(top + '::'))).map(([id, one]) => [id, one.conf > 100 ? one.conf - 100 : one.conf])) };
    if (anki.work === 'done') { anki.work = null; anki.personal = true; answer.fitted = anki.reviews; }
    else if (!anki.work && Object.values(anki.decks).some(one => one.conf > 100) && anki.reviews >= fit) { anki.work = 'working'; anki.fits.push(anki.reviews); }
    return { ...answer, working: anki.work === 'working', personal: anki.personal };
  };
  const fetcher = async (_url, options) => {
    const { action, params } = JSON.parse(options.body); let result = null, error = null;
    if (params?.profile !== undefined && params.profile !== anki.profile) error = 'megulit: another profile is open';
    else if (action === 'getActiveProfile') result = anki.profile;
    else if (action === 'getMediaDirPath') result = path.join(base, anki.profile, 'collection.media');
    else if (action === 'megulitCurve' && anki.loaded) {
      if (params.on !== undefined) { anki.writes.push(params.on); if (anki.fail) error = 'database is locked'; else anki.on = params.on; }
      result = { supported: anki.supported, on: anki.on };
      if (anki.slow && params.on === undefined) { const wait = anki.slow; anki.slow = 0; await new Promise(done => setTimeout(done, wait)); }
    } else if (action === 'deckNames') result = Object.values(anki.decks).map(one => one.name);
    else if (action === 'megulitCurveOwn' && anki.loaded) { if (anki.cut && params.move) { own(params); error = 'cut off'; } else result = own(params); }
    else error = 'unsupported action';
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
  anki.profile = 'Ben'; anki.on = false; assert.equal(await look(), '开,要说明'); assert.deepEqual([anki.writes, confs(anki)], [[], '1,7,101,107,1'], '另一个用户还没点过「好」，什么都不写');
  assert.equal(await look(curve().set(true)), '开,生效');
  assert.deepEqual(curve().get().profiles.Ben, { original: false, done: true });
  await curve().set(false); assert.equal(await look(), '关'); anki.profile = 'Anna'; anki.on = true; assert.equal(await look(), '开,生效', 'Ben 关掉的不算到 Anna 头上');
});

test('页面正在读的时候点关掉：关了就是关了，牌组也放回原来的选项', async t => {
  const { anki, curve, look, restart } = rig(t);
  await curve().set(true); restart(); await curve().status(); assert.equal(confs(anki), '1,7,101,107,1');
  anki.slow = 60; const reading = curve().status(); await new Promise(done => setTimeout(done, 20));
  await curve().set(false); await reading;
  assert.deepEqual([anki.on, confs(anki), await look()], [false, '1,7,1,7,1', '关']);
});

test('算参数时换了 Anki 用户：别人的参数不写进来，换回去再写；问的时候已经换了用户就什么都不写', t => {
  const { spawnSync } = require('node:child_process'), file = path.join(__dirname, '..', 'core', 'anki-curve-addon.py');
  const script = `
import sys, types
aqt = types.ModuleType("aqt"); aqt.gui_hooks = types.SimpleNamespace(main_window_did_init=[]); sys.modules["aqt"] = aqt
class AnkiConnect:
    name = "Anna"
    def window(self): return types.SimpleNamespace(state="overview", pm=types.SimpleNamespace(name=self.name))
    def collection(self): return col(self.name)
connect = types.ModuleType("connect"); connect.AnkiConnect = AnkiConnect; connect.util = types.SimpleNamespace(api=lambda: lambda run: run); sys.modules["connect"] = connect
code = {"__name__": "addon"}; exec(open(sys.argv[1], encoding="utf8").read(), code)
writes = []
def col(name):
    db = types.SimpleNamespace(all=lambda *a: [], scalar=lambda *a: 0)
    return types.SimpleNamespace(path=name + ".anki2", db=db, get_config=lambda key: None, decks=types.SimpleNamespace(all=lambda: [{"conf": 9, "id": 5, "dyn": 0}]))
preset = lambda: types.SimpleNamespace(id=9, name=code["PREFIX"] + "Default", config=types.SimpleNamespace(p=[], ignore_revlogs_before_date="", relearn_steps=[]))
state = types.SimpleNamespace(all_config=[types.SimpleNamespace(config=preset(), use_count=1)])
class Thread:
    def __init__(self, target=None, daemon=None): pass
    def start(self): pass
    def is_alive(self): return False
code.update(_switch=lambda c, on: True, _look=lambda *a: {}, _state=lambda c, deck=1: state, _reviews=lambda c: 400, _params=lambda one: [], _params_field=lambda one: "p", _write=lambda c, deck, one, on: writes.append((c.path, list(one.config.p))))
code["threading"] = types.SimpleNamespace(Thread=Thread)
api = AnkiConnect()
def ask(name):
    api.name = name
    return api.megulitCurveOwn(fit=400)
ask("Carl"); print("Carl", ask("Carl").get("fitted"), writes)
ask("Anna")
for job in code["_work"].values():
    if len(code["_work"]) == 1 or job is not code["_work"].get("Carl.anki2"): job["params"] = [1.0]
print("Ben", ask("Ben").get("fitted"), writes)
print("Anna", ask("Anna").get("fitted"), writes)
api.name = "Ben"
for call in (lambda: api.megulitCurve(on=True, profile="Anna"), lambda: api.megulitCurveOwn(back={"5": 1}, profile="Anna")):
    try: call(); print("wrote")
    except Exception as error: print(error)
`;
  const run = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-X', 'utf8', '-c', script, file], { encoding: 'utf8', windowsHide: true });
  if (run.error?.code === 'ENOENT') return t.skip('没有 Python');
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(run.stdout.trim().split(/\r?\n/), ['Carl None []', 'Ben None []', "Anna 400 [('Anna.anki2', [1.0])]", 'megulit: another profile is open', 'megulit: another profile is open']);
});

const confs = anki => Object.values(anki.decks).map(one => one.conf).join();

test('MeguLit 自己的牌组另用一份选项，用户的牌组和放了自己卡的那副不动；关掉放回原来的', async t => {
  const { anki, curve, restart } = rig(t);
  await curve().set(true); assert.equal(confs(anki), '1,7,1,7,1', '重启之前什么都不动');
  restart(); await curve().status(); assert.equal(confs(anki), '1,7,101,107,1');
  assert.deepEqual(curve().ours('Anna').decks, { 8: 1, 9: 7 }, '原来用哪份记下了');
  anki.decks[11] = { name: 'MeguLit::小说::乙', conf: 1 }; anki.decks[9].conf = 3; await curve().status();
  assert.equal(confs(anki), '1,7,101,3,1,101', '新作品的牌组跟上，用户在 Anki 里另外换过的不抢回来');
  await curve().set(false); assert.equal(confs(anki), '1,7,1,3,1,1');
  await curve().status(); assert.equal(confs(anki), '1,7,1,3,1,1');
});

test('换牌组选项时断了线：原来的已经记下，下次接着换，关掉也放得回去', async t => {
  const { anki, curve, restart } = rig(t), { error } = console; t.after(() => { console.error = error; }); console.error = () => {};
  await curve().set(true); restart(); anki.cut = true;
  assert.equal((await curve().status()).live, true, '曲线本身照常'); assert.deepEqual(curve().ours('Anna').decks, { 8: 1, 9: 7 }); assert.deepEqual(curve().ours('Anna').moving, ['8', '9']);
  anki.cut = false; await curve().status(); assert.deepEqual(curve().ours('Anna').moving, []); assert.deepEqual(curve().ours('Anna').decks, { 8: 1, 9: 7 });
  await curve().set(false); assert.equal(confs(anki), '1,7,1,7,1');
});

test('记录满 400 次才按用户自己的算，翻一倍再算一次；正在背卡时不动', async t => {
  const { anki, curve, restart } = rig(t), look = async () => { const { personal, working } = await curve().status(); return [personal && '自己的', working && '在算'].filter(Boolean).join() || '默认'; };
  anki.reviews = 399; await curve().set(true); restart(); assert.equal(await look(), '默认'); assert.deepEqual(anki.fits, []);
  anki.reviews = 400; anki.reviewing = true; assert.equal(await look(), '默认'); assert.deepEqual(anki.fits, []);
  anki.reviewing = false; assert.equal(await look(), '在算'); assert.equal(await look(), '在算'); anki.work = 'done'; assert.equal(await look(), '自己的');
  anki.reviews = 799; assert.equal(await look(), '自己的'); assert.deepEqual(anki.fits, [400]);
  anki.reviews = 800; assert.equal(await look(), '自己的,在算'); assert.deepEqual(anki.fits, [400, 800]);
  anki.reviewing = true; assert.equal(await look(), '自己的', '背卡时照上次说的显示');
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
  assert.match(source, /"fsrs_reschedule": False/); assert.doesNotMatch(source, /fsrs_reschedule": (?!False)|set_due_date|(?<!copy)\.set_config/);
  await curve().set(true); assert.equal(fs.readFileSync(path.join(folder, '__init__.py'), 'utf8'), source); assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')).package, NAME);
  fs.writeFileSync(path.join(folder, '__init__.py'), 'old'); await curve().set(true); assert.equal(fs.readFileSync(path.join(folder, '__init__.py'), 'utf8'), source);
  fs.writeFileSync(path.join(folder, 'meta.json'), '{"disabled":true}');
  const now = await curve().status(); assert.deepEqual([now.disabled, now.on, now.waiting], [true, false, false]);
});
