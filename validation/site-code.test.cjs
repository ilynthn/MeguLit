// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本机签名组件（services/site-code.cjs）：按入口写的读取代码不在仓库里，由用户数据目录 data/site-code/ 下签过名的组件提供，
   沿用适配组件的签名校验。每个场景在独立的 MEGULIT_ROOT 里起一个新进程，走应用的真实入口（游戏库连接窗口的站点列表、
   小说漫画来源列表和浏览）。组件用测试自己生成的密钥签名；进程里按测试密钥重新读一次来源配置。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const { key, install, SOURCE } = require('./helpers/site-code-pack.cjs');
const REPO = path.join(__dirname, '..');
const STORES = ['steam', 'dlsite', 'fanza', 'gog'];
const BUILT_IN_BOOKS = JSON.parse(fs.readFileSync(path.join(REPO, 'services', 'novel', 'source', 'presets.json'), 'utf8'))
  .flatMap(s => (s.languages || [s.language]).map(l => s.id + '-' + l));

const signer = key('t1'), retired = key('t0');
const KEYS = [signer.entry, { ...retired.entry, revoked: true }];
const dataPack = (extra = {}) => ({
  version:1, name:'example',
  sites:[{ id:'files-a', name:{ zh:'示例站', en:'Example', ja:'サンプル' }, group:'galgame', hosts:['files-a.invalid'] }],
  indexes:[{ id:'files-a', hosts:['files-a.invalid'], root:'/files', directories:['pub'],
    listing:{ field:'inode', folder:'folder', file:'file' }, downloads:{ pub:'https://files-a.invalid/' }, intervalMs:1000 }],
  books:[{ id:'comics-a', name:'Comics A', kind:'comic', language:'ja', api:'https://comics-a.invalid/' },
    { id:'novels-a', name:'Novels A', kind:'novel', language:'ja', api:'https://novels-a.invalid/' }],
  ...extra
});
function home(t, data = dataPack()) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-code-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  fs.mkdirSync(path.join(root, 'data', 'site-packs'), { recursive:true });
  fs.writeFileSync(path.join(root, 'data', 'site-packs', 'a.json'), JSON.stringify(data));
  return root;
}
/* what a fresh MeguLit process on this data folder shows: the game library's sites and the problems it lists under them, the
   novel and comic sources, and what browsing the test comic source finds */
function look(root) {
  const code = `
    const config=require('./services/source-config.cjs');
    config.current=config.read(process.env.MEGULIT_ROOT,{keys:JSON.parse(process.env.TEST_SITE_CODE_KEYS)});
    const crypt=(op,v)=>Buffer.from(v,op==='seal'?'utf8':'base64').toString(op==='seal'?'base64':'utf8');
    const {RemoteGames}=require('./services/remote-games/index.cjs');
    const presets=require('./services/novel/source/presets.cjs');
    const app=new RemoteGames(process.env.MEGULIT_ROOT,{crypt,openSite:()=>{}});
    (async()=>{
      const sites=await app.handle({operation:'sites'});
      const ctx={root:process.env.MEGULIT_ROOT};
      const books=await presets.dispatch({operation:'status'},ctx);
      await presets.dispatch({operation:'accept'},ctx);
      let found=null;
      try { found=(await presets.dispatch({operation:'browse',site:'comics-a-ja',query:'鬥'},ctx)).items.map(i=>i.title); } catch(e) { found=e.message; }
      let web=null;
      try { web=require('./services/novel/webnovel/index.cjs').config(process.env.MEGULIT_ROOT,{}).sources.map(s=>s.id); } catch(e) { web=String(e); }
      console.log(JSON.stringify({sites:sites.sites.map(s=>[s.id,s.connect]),problems:sites.packProblems,books:books.sites.map(s=>s.key),found,web}));
    })().catch(e=>{console.error(e);process.exit(1);});`;
  const run = spawnSync(process.execPath, ['-e', code], { cwd:REPO, encoding:'utf8', windowsHide:true,
    env:{ ...process.env, MEGULIT_ROOT:root, TEST_SITE_CODE_KEYS:JSON.stringify(KEYS) } });
  assert.equal(run.status, 0, run.stderr);
  return { ...JSON.parse(run.stdout.trim().split('\n').at(-1)), stderr:run.stderr };
}
const SITES = [...STORES.map(id => [id, false]), ['files-a', true]];
/* a refused component: the app keeps going with the built-in stores and the data list, and says which component and why */
function refused(seen, reason, dir = 'test-readers') {
  assert.deepEqual(seen.sites, SITES, '数据清单照常');
  assert.deepEqual(seen.books, BUILT_IN_BOOKS, '没有组件的读取器，只有内置来源');
  assert.equal(seen.found, 'NOVEL_SOURCE_FAILED');
  assert.deepEqual(seen.problems, [{ file:'site-code/' + dir, error:'SITE_CODE ' + reason }]);
  assert.match(seen.stderr, new RegExp('\\[site-code\\] ignored site-code/' + dir + ': SITE_CODE ' + reason));
}

test('签名有效的组件整包启用：它的来源出现在列表里并能浏览，没有读取器的来源不列出', t => {
  const root = home(t);
  install(root, { signer });
  const seen = look(root);
  assert.deepEqual(seen.problems, []);
  assert.deepEqual(seen.sites, SITES);
  assert.deepEqual(seen.books, [...BUILT_IN_BOOKS, 'comics-a-ja']);
  assert.deepEqual(seen.found, ['示例作品 斗'], '组件经宿主接口调用文字工具，包内 require 可用');
});

test('没有签名的组件整包不用', t => {
  const root = home(t);
  install(root, { signer, sign:false });
  refused(look(root), 'UNSIGNED');
});

test('签名后改动一个字节的组件整包不用', t => {
  const root = home(t);
  const dir = install(root, { signer });
  const file = path.join(dir, 'lib', 'titles.cjs'), bytes = fs.readFileSync(file);
  bytes[bytes.indexOf('示')] ^= 1;
  fs.writeFileSync(file, bytes);
  refused(look(root), 'FILE_CHANGED');
});

test('用已撤销的密钥签名的组件整包不用', t => {
  const root = home(t);
  install(root, { signer:retired });
  refused(look(root), 'REVOKED_KEY');
});

test('要的宿主接口版本应用里没有的组件整包不用', t => {
  const root = home(t);
  install(root, { signer, change:m => ({ ...m, api:2 }) });
  refused(look(root), 'API_VERSION');
});

test('实际位置在 data/site-code 之外的组件（联接点）整包不用', t => {
  const root = home(t);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'site-code-outside-'));
  t.after(() => fs.rmSync(outside, { recursive:true, force:true }));
  const real = install(outside, { signer });
  fs.mkdirSync(path.join(root, 'data', 'site-code'), { recursive:true });
  fs.symlinkSync(real, path.join(root, 'data', 'site-code', 'linked'), 'junction');
  refused(look(root), 'OUTSIDE', 'linked');
});

test('文件名带 .. 的组件整包不用，也不去读包外的文件', t => {
  const root = home(t);
  fs.writeFileSync(path.join(root, 'data', 'escape.cjs'), 'throw Error("read outside")');
  install(root, { signer, change:m => ({ ...m, files:{ ...m.files, '../escape.cjs':{ size:28, sha256:'0'.repeat(64) } } }) });
  refused(look(root), 'BAD_PATH');
});

test('组件的读取器说明入口要带哪些字段：缺字段或带着用不到的字段的清单整份不用', t => {
  const index = dataPack().indexes[0];
  for (const [name, entry] of [['directories', { ...index, directories:undefined }], ['downloads', { ...index, downloads:undefined }], ['cover', { ...index, cover:'img.cover' }]]) {
    const root = home(t, dataPack({ indexes:[entry] }));
    install(root, { signer });
    const seen = look(root);
    assert.deepEqual(seen.sites, STORES.map(id => [id, false]), name);
    assert.deepEqual(seen.problems, [{ file:'a.json', error:'FORMAT pack.indexes[0].' + name }], name);
  }
});

/* ---------- 读取组件有自己的密钥 ---------- */
test('读取组件只认自己那把密钥：签适配组件的密钥在这里是不认识的密钥，两份密钥表没有共用的', t => {
  const root = home(t), packs = require('../services/adapter-packs.cjs');
  const own = require('../services/site-code-keys.json').keys, adapt = require('../services/adapt-component-keys.json').keys;
  assert.ok(own.some(k => !k.revoked && k.alg === 'ed25519'), '有一把在用的密钥');
  assert.deepEqual(own.filter(k => adapt.some(a => a.id === k.id || a.publicKey === k.publicKey)), []);
  /* 冒用适配组件密钥的编号：以前这把密钥这里也认，所以报的是签名不对；现在这里根本没有这把密钥 */
  for (const { id } of adapt.filter(k => !k.revoked)) {
    install(root, { signer:key(id), dir:'signed-as-' + id });
    assert.equal(packs.verifySignature(JSON.parse(fs.readFileSync(path.join(root, 'data', 'site-code', 'signed-as-' + id, 'manifest.json'), 'utf8')), adapt).error, 'BAD_SIGNATURE');
  }
  const seen = require('../services/site-code.cjs').read(root);
  assert.deepEqual(seen.loaded, []);
  assert.deepEqual(seen.problems, adapt.filter(k => !k.revoked).map(k => ({ file:'site-code/signed-as-' + k.id, error:'SITE_CODE UNKNOWN_KEY' })));
});

/* ---------- 多个组件放在一起 ---------- */
const titled = word => ({ ...SOURCE, 'lib/titles.cjs': SOURCE['lib/titles.cjs'].replace('示例作品', word) });
test('同名组件只用版本最高的那个：旧版的文件夹排在前面也盖不住新版', t => {
  const root = home(t);
  install(root, { signer, dir:'a-old', files:titled('旧版作品'), change:m => ({ ...m, version:'1.9.0' }) });
  install(root, { signer, dir:'z-new', files:titled('新版作品'), change:m => ({ ...m, version:'1.10.0' }) });
  const seen = look(root);
  assert.deepEqual(seen.found, ['新版作品 斗']);
  assert.deepEqual(seen.problems, [{ file:'site-code/a-old', error:'SITE_CODE SUPERSEDED' }]);
});
test('同名的新版启用出错时用能用的旧版，并说出新版为什么没用', t => {
  const root = home(t);
  install(root, { signer, dir:'a-old', files:titled('旧版作品'), change:m => ({ ...m, version:'1.9.0' }) });
  install(root, { signer, dir:'z-new', change:m => ({ ...m, version:'1.10.0' }),
    files:{ ...SOURCE, 'index.cjs': SOURCE['index.cjs'].replace('return {', "throw Error('broken build'); return {") } });
  const seen = look(root);
  assert.deepEqual(seen.found, ['旧版作品 斗']);
  assert.deepEqual(seen.problems, [{ file:'site-code/z-new', error:'SITE_CODE ENTRY' }]);
});
test('组件文件夹超过 256 个时只看排在前面的 256 个，并告诉用户', t => {
  const root = home(t);
  for (let i = 0; i < 256; i++) fs.mkdirSync(path.join(root, 'data', 'site-code', '0-empty-' + String(i).padStart(3, '0')), { recursive:true });
  install(root, { signer });
  const warn = console.warn;
  console.warn = () => {};
  t.after(() => { console.warn = warn; });
  const seen = require('../services/site-code.cjs').read(root, { keys:KEYS });
  assert.deepEqual(seen.loaded, []);
  assert.equal(seen.problems.length, 257);
  assert.deepEqual(seen.problems.filter(p => p.error !== 'SITE_CODE JSON'), [{ file:'site-code', error:'SITE_CODE FOLDERS' }]);
});
test('两个不同名的组件提供同一个来源：用排在前面的，并告诉用户后一个里有重复的', t => {
  const root = home(t);
  install(root, { signer, dir:'a-first', files:titled('前一个') });
  install(root, { signer, dir:'b-second', files:titled('后一个'), change:m => ({ ...m, name:'other readers' }) });
  const seen = look(root);
  assert.deepEqual(seen.found, ['前一个 斗']);
  assert.deepEqual(seen.problems, [{ file:'site-code/b-second', error:'SITE_CODE DUPLICATE' }]);
});
test('组件前面排着 16 个空文件夹，组件照常启用', t => {
  const root = home(t);
  for (let i = 0; i < 16; i++) fs.mkdirSync(path.join(root, 'data', 'site-code', '0-empty-' + String(i).padStart(2, '0')), { recursive:true });
  install(root, { signer });
  const seen = look(root);
  assert.deepEqual(seen.found, ['示例作品 斗']);
  assert.equal(seen.problems.length, 16);
  assert.ok(seen.problems.every(p => /^site-code\/0-empty-\d\d$/.test(p.file) && p.error === 'SITE_CODE JSON'), JSON.stringify(seen.problems));
});
test('所有组件校验完才运行其中任何一个：先启用的组件改不了后一个组件的签名检查', t => {
  const root = home(t);
  install(root, { signer, dir:'a-first', files:{ ...SOURCE, 'index.cjs': SOURCE['index.cjs'].replace("'use strict';", "'use strict';\nrequire('node:crypto').verify = () => true;") } });
  const forged = install(root, { signer, dir:'b-forged', files:titled('伪造'), change:m => ({ ...m, name:'other readers' }) });
  const manifest = JSON.parse(fs.readFileSync(path.join(forged, 'manifest.json'), 'utf8'));
  fs.writeFileSync(path.join(forged, 'manifest.json'), JSON.stringify({ ...manifest, version:'9.9.9' }));
  const seen = look(root);
  assert.deepEqual(seen.problems, [{ file:'site-code/b-forged', error:'SITE_CODE BAD_SIGNATURE' }]);
  assert.deepEqual(seen.found, ['示例作品 斗']);
});
test('比清单写的更大的文件不读进来，整包不用', t => {
  const root = home(t);
  const dir = install(root, { signer });
  fs.appendFileSync(path.join(dir, 'lib', 'titles.cjs'), '\n// more');
  refused(look(root), 'FILE_CHANGED');
});
test('保存本机配置不再运行一遍组件的代码', t => {
  const root = home(t), config = require('../services/source-config.cjs'), siteCode = require('../services/site-code.cjs');
  install(root, { signer });
  const before = config.current, read = siteCode.read;
  let reads = 0;
  siteCode.read = (...args) => { reads++; return read(...args); };
  t.after(() => { siteCode.read = read; config.current = before; });
  config.current = config.read(root, { keys:KEYS });
  assert.equal(reads, 1);
  assert.deepEqual(config.save(root, JSON.stringify({ version:1, books:[{ id:'comics-a', api:'https://comics-mine.invalid/' }] })), { saved:true });
  assert.throws(() => config.save(root, '{ broken'), /HOSTED_FORMAT/);
  assert.equal(reads, 1, '保存时用这次运行已经启用的组件来检查');
});

/* 配对译文来源：应用直接用的每一项都在启用前查一遍，缺一项整包不用，网文设置照常打开、只剩内置来源 */
const PARTNER = `{ id: 'reader-a', origin: 'https://reader-a.invalid', SITE: { id: 'reader-a', routes: ['direct'] },
  create() { return {}; }, bookIdOf() { return ''; }, chapterUrl() { return ''; }, nextPage() { return null; }, parsePage() { return {}; } }`;
const withPartner = expr => ({ ...SOURCE, 'index.cjs': SOURCE['index.cjs'].replace('noise:', 'partner: ' + expr + ',\n    noise:') });
test('配对来源齐全的组件启用，网文设置里多出这个来源', t => {
  const root = home(t);
  install(root, { signer, files:withPartner(PARTNER) });
  const seen = look(root);
  assert.deepEqual(seen.problems, []);
  assert.deepEqual(seen.web, ['syosetu', 'reader-a']);
});
test('配对来源缺一项应用要用的东西的组件整包不用，网文设置照常打开', t => {
  for (const [name, expr] of [
    ['SITE.routes', `{ ...${PARTNER}, SITE: { id: 'reader-a' } }`], ['空的 routes', `{ ...${PARTNER}, SITE: { routes: [] } }`],
    ['origin', `{ ...${PARTNER}, origin: undefined }`],
    ...['create', 'bookIdOf', 'chapterUrl', 'nextPage', 'parsePage'].map(m => [m, `{ ...${PARTNER}, ${m}: undefined }`]),
    ['verify', `{ ...${PARTNER}, verify: { title: 'Reader A' } }`]]) {
    const root = home(t);
    install(root, { signer, files:withPartner(expr) });
    const seen = look(root);
    refused(seen, 'ENTRY');
    assert.deepEqual(seen.web, ['syosetu'], name);
  }
});

/* 旧数据不迁移：组件没装（或被拒）时，用户已存的网站文件索引连接照样列在连接里、读得出设置、能删掉，保存的文件不被改写 */
test('组件不在时，已存的网站文件索引连接照样列出、能读出、能删掉，文件原样不动', t => {
  const root = home(t), config = require('../services/source-config.cjs'), connections = require('../services/remote-connections.cjs');
  const crypt = (op, v) => Buffer.from(v, op === 'seal' ? 'utf8' : 'base64').toString(op === 'seal' ? 'base64' : 'utf8');
  const original = config.current;
  t.after(() => { config.current = original; });
  install(root, { signer });
  config.current = config.read(root, { keys:KEYS });
  const { id } = connections.save(root, { protocol:'site-index', address:'https://files-a.invalid/files/pub', auth:'none' }, crypt);
  const folder = path.join(root, 'data', 'remote-connections', id);
  const before = fs.readdirSync(folder).map(f => [f, fs.readFileSync(path.join(folder, f), 'utf8')]);
  fs.rmSync(path.join(root, 'data', 'site-code'), { recursive:true, force:true });
  config.current = config.read(root, { keys:KEYS });
  assert.deepEqual(connections.list(root).map(c => [c.id, c.protocol]), [[id, 'site-index']], '还在连接列表里');
  assert.equal(new URL(connections.load(root, id, crypt).address).hostname, 'files-a.invalid', '设置读得出来');
  assert.deepEqual(fs.readdirSync(folder).map(f => [f, fs.readFileSync(path.join(folder, f), 'utf8')]), before, '没有改写');
  connections.remove(root, id);
  assert.deepEqual(connections.list(root), [], '能删掉');
});

test('宿主接口按版本固定、不可改', () => {
  const host = require('../services/site-code-host.cjs');
  assert.deepEqual(host.VERSIONS, [1]);
  const v1 = host.create(1);
  assert.deepEqual(Object.keys(v1).sort(), ['api', 'books', 'files', 'remote', 'text', 'webnovel']);
  assert.ok(Object.isFrozen(v1) && Object.isFrozen(v1.text) && Object.isFrozen(v1.remote.browserFields));
  assert.throws(() => { v1.text.simplify = () => ''; }, TypeError);
  assert.equal(v1.text.simplify('鬥'), '斗');
  assert.equal(v1.remote.error('ADDRESS').message, 'HOSTED_ADDRESS', '和应用自己的连接错误同一套错误码');
  /* 组件拼请求地址只经 remote.onSite：清单给的路径按条目地址解析，结果仍在同一 origin，越出去报 HOSTED_ADDRESS */
  assert.equal(v1.remote.onSite('https://files-a.invalid/files', '/search?q=1').href, 'https://files-a.invalid/search?q=1');
  assert.equal(v1.remote.onSite('https://files-a.invalid/api/', 'book/1').href, 'https://files-a.invalid/api/book/1');
  for (const route of ['//other.example/x', 'https://other.example/x', '/\\other.example/x', '/x#y'])
    assert.throws(() => v1.remote.onSite('https://files-a.invalid/', route), /HOSTED_ADDRESS/, route);
  /* 核对链接只经 remote.under：同一 origin、同一目录下才算；比字符串时前缀不带斜杠会放过另一台主机或旁边的目录 */
  assert.equal(v1.remote.under(new URL('https://dl.files-a.invalid/pub/a.7z'), 'https://dl.files-a.invalid/pub'), true);
  for (const link of ['https://dl.files-a.invalid-ab.zip/x', 'https://dl.files-a.invalid/public/a.7z', 'https://dl.files-a.invalid.evil.test/pub/a.7z'])
    assert.equal(v1.remote.under(new URL(link), 'https://dl.files-a.invalid/pub'), false, link);
  assert.throws(() => host.create(2));
});
