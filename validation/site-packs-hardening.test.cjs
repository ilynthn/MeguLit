// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本机清单的边界（#2675 复审）：清单里的路径只能指向条目自己的主机，校验时拦一次、用的地方按 URL 解析再核对一次；
   覆盖规则按规则表校验；清单暂时不可用时，用户隐藏的入口和关掉的开关不会被写丢；本机配置只跳过写错的条目并告诉用户；
   故障记录不写出本机清单里的主机名；没写搜索的目录型条目照常能搜。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const REPO = path.join(__dirname, '..');
const sitePacks = require('../services/site-packs.cjs');
const config = require('../services/source-config.cjs');
const siteIndex = require('../services/remote-games/site-index.cjs');

const home = t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-packs-hardening-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  return root;
};
const put = (root, name, data) => {
  const dir = path.join(root, 'data', 'site-packs');
  fs.mkdirSync(dir, { recursive:true });
  fs.writeFileSync(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
};
const folderEntry = (extra = {}) => ({ id:'files-a', hosts:['files-a.invalid'], root:'/files', directories:['pub'],
  listing:{ field:'inode', folder:'folder', file:'file' }, downloads:{ pub:'https://files-a.invalid/' }, intervalMs:0, ...extra });
const folderPack = (extra = {}, id = 'a') => ({ version:1, name:'pack ' + id,
  sites:[{ id:'files-' + id, name:'Files ' + id, group:'galgame', hosts:['files-' + id + '.invalid'] }],
  indexes:[folderEntry({ id:'files-' + id, hosts:['files-' + id + '.invalid'], downloads:{ pub:'https://files-' + id + '.invalid/' }, ...extra })] });
const RULE = { work:'^/work/(\\d+)$', id:'^\\d+$', list:'/list', detail:'/work/{id}', card:'.card', search:{ path:'/search', input:'input' } };
const boardPack = (rule = {}, entry = {}) => ({ version:1, name:'board',
  sites:[{ id:'board-a', name:'Board A', group:'galgame', hosts:['board-a.invalid'] }],
  indexes:[{ id:'board-a', hosts:['board-a.invalid'], driver:'browser', rules:'board', ...entry }], rules:{ board:{ ...RULE, ...rule } } });
const rejected = (pack, field) => assert.throws(() => sitePacks.parse(pack), e => e.message.includes(field), JSON.stringify(pack).slice(0, 300));
/* what the app would use if the pack check let a pack through: compose() takes packs as they are */
const unchecked = pack => { config.current = config.compose({ packs:[{ file:'x.json', ...pack }] }); };
const original = config.current;
test.after(() => { config.current = original; });

/* ---------- 1. paths stay on the entry's own host ---------- */
const AWAY = ['.other.example/files', ':8443/files', '@other.example/files', '//other.example/files', '/\\other.example/files', '\\\\other.example/files',
  'https://other.example/files', '/files/..', '/files/%2e%2e', '/files/.%2E', ' /files', '/files\t', '/fi les', '/files#x', '/files?x=1', '/files/', '/ｆiles',
  '/files\u3002other', 'x'.repeat(300)];
const ROUTES_AWAY = ['.other.example/x', '@other.example/x', ':8443/x', '//other.example/x', '/\\other.example/x', '\\other.example/x', 'https://other.example/x',
  'HTTPS://other.example/x', '//[::1]/x', '/x/../../y', '/%2e%2e/x', '/x#y', ' /x', '/x\n', '/\u3002other.example', 'other.example/x', '/' + 'x'.repeat(300)];

test('校验：目录型条目的 root、search.route、signed.route 写成别的主机、端口或非站内路径，整份清单不用', () => {
  for (const root of AWAY) rejected(folderPack({ root }), 'indexes[0].root');
  const search = route => ({ route, query:'q', field:'inode', paths:{} });
  for (const route of ROUTES_AWAY) {
    rejected(folderPack({ search:search(route) }), 'indexes[0].search.route');
    rejected(folderPack({ signed:{ pub:{ route, hosts:['files-a.invalid'] } } }), 'indexes[0].signed.pub.route');
  }
  /* what the shipped readers do need still passes */
  sitePacks.parse(folderPack({ root:'/files', search:search('/search'), signed:{ pub:{ route:'/api/r2/download-url/', hosts:['files-a.invalid'] } } }));
});

test('校验：浏览器读法的规则 list、detail、search.path 写成别的主机或非站内路径，整份清单不用', () => {
  for (const route of ROUTES_AWAY) {
    rejected(boardPack({ list:route }), 'rules.board.list');
    rejected(boardPack({ detail:route.replace(/x$/, '{id}') }), 'rules.board.detail');
    rejected(boardPack({ search:{ path:route, input:'input' } }), 'rules.board.search.path');
  }
  sitePacks.parse(boardPack({ list:'/galgame', detail:'/galgame/{id}?tab=resource', search:{ path:'/search', input:'input' } }));
});

/* a transport that records every address asked for and answers with an empty page */
function recorder() {
  const asked = [];
  const answer = async url => { asked.push(String(url)); return { bytes:Buffer.from(''), status:500, ok:false, headers:new Headers(), body:{ destroy() {} } }; };
  return { asked, transport:{ request:answer, stream:answer } };
}
const offHost = (asked, host) => asked.filter(u => new URL(u).hostname !== host);

test('使用处：目录型条目的 root 指向别的主机或端口时不发请求', async () => {
  for (const root of ['.other.example/files', ':8443/files', '@other.example/files', '//other.example/files']) {
    unchecked({ indexes:[folderEntry({ root })] });
    const { asked, transport } = recorder();
    let source;
    try { source = siteIndex.open({ address:'https://files-a.invalid/' }, null, null, transport); } catch (e) { assert.match(e.message, /HOSTED_ADDRESS/, root); }
    if (source) { try { for await (const _ of source.list('/')) {} } catch {} } // eslint-disable-line no-unused-vars
    assert.equal(source, undefined, root + ': the entry is refused before anything is asked');
    assert.deepEqual(offHost(asked, 'files-a.invalid'), [], root);
  }
});

test('使用处：目录型条目的搜索和签名路由指向别的主机时不发请求', async () => {
  for (const route of ['//other.example/x', 'https://other.example/x', '/\\other.example/x']) {
    unchecked({ indexes:[folderEntry({ search:{ route, query:'q', field:'inode', paths:{} } })] });
    let { asked, transport } = recorder();
    let source = siteIndex.open({ address:'https://files-a.invalid/' }, null, null, transport);
    await assert.rejects(async () => { for await (const _ of source.search('/', 'q')) {} }, /HOSTED_ADDRESS/, route); // eslint-disable-line no-unused-vars
    assert.deepEqual(offHost(asked, 'files-a.invalid'), [], route);
    unchecked({ indexes:[folderEntry({ signed:{ pub:{ route, hosts:['files-a.invalid'] } } })] });
    ({ asked, transport } = recorder());
    source = siteIndex.open({ address:'https://files-a.invalid/' }, null, null, transport);
    await assert.rejects(source.file({ path:'/pub/a.7z', name:'a.7z' }), /HOSTED_ADDRESS/, route);
    assert.deepEqual(offHost(asked, 'files-a.invalid'), [], route);
  }
});

test('使用处：浏览器读法的条目，规则或覆盖里的 list、detail、search.path 指向别的主机时后台浏览器不打开它', async () => {
  const cases = [
    [{ list:'.other.example/x' }, {}, s => s.list('/')],
    [{ list:'@other.example/x' }, {}, s => s.list('/')],
    [{}, { overrides:{ list:'//other.example/x' } }, s => s.list('/')],
    [{}, { overrides:{ list:'.other.example/x' } }, s => s.list('/')],
    [{ list:'//other.example/x' }, {}, s => s.list('/')],
    [{ list:'/\\other.example/x' }, {}, s => s.list('/')],
    [{ detail:'https://other.example/{id}' }, {}, s => s.list('/1')],
    [{ detail:'@other.example/{id}' }, {}, s => s.list('/1')],
    [{ detail:'.other.example/{id}' }, {}, s => s.list('/1')],
    [{}, { overrides:{ detail:'@other.example/{id}' } }, s => s.list('/1')],
    [{ search:{ path:'.other.example/x', input:'input' } }, {}, s => s.search('/', 'q')],
    [{ search:{ path:'@other.example/x', input:'input' } }, {}, s => s.search('/', 'q')]
  ];
  for (const [rule, entry, run] of cases) {
    unchecked(boardPack(rule, entry));
    const opened = [];
    const browser = { read:async (url, script) => { opened.push(url); return script === 'location.origin' ? new URL(url).origin : { rows:[] }; } };
    const source = siteIndex.open({ address:'https://board-a.invalid/', browser }, null);
    /* read as a URL against the site, '.other.example/x' and '@other.example/x' are only paths on the site itself */
    try { for await (const _ of run(source)) {} } catch (e) { assert.match(e.message, /^HOSTED_/); } // eslint-disable-line no-unused-vars
    assert.ok(opened.length, 'the site itself was read');
    assert.deepEqual(offHost(opened, 'board-a.invalid'), [], JSON.stringify([rule, entry]));
  }
});

/* ---------- 2. overrides follow the rule table ---------- */
test('覆盖规则：键必须是规则表里的键，值按同一张表校验', () => {
  for (const overrides of [{ unknown:'x' }, { script:'alert(1)' }, { work:'(' }, { id:'[' }, { size:'(?<' }, { detail:'.other.example/{id}' }, { detail:'@other.example/{id}' },
    { list:'.other.example/x' }, { list:'@other.example/x' }, { list:'//other.example/x' }, { search:{ path:'.other.example/x', input:'input' } },
    { search:{ path:'/s', input:'input', extra:1 } }, { tags:{ raw:'(' } }, { list:42 }])
    rejected(boardPack({}, { overrides }), 'indexes[0].overrides');
  sitePacks.parse(boardPack({}, { overrides:{ list:'/otomegame', work:'^/o/(\\d+)$' } }));
});

/* ---------- 3. hidden entries survive a pack that is away ---------- */
test('隐藏的入口：所在清单暂时不可用时隐藏别的入口，清单修好后原先隐藏的仍然隐藏', t => {
  const root = home(t), { Sites } = require('../services/remote-games/sites.cjs');
  const visible = () => { config.current = config.read(root); return new Sites(root).visible().map(s => s.id); };
  put(root, 'a.json', folderPack({}, 'a')); put(root, 'b.json', folderPack({}, 'b'));
  visible();
  new Sites(root).hide('files-a');
  put(root, 'a.json', '{ broken');
  assert.ok(!visible().includes('files-a'));
  new Sites(root).hide('files-b');
  put(root, 'a.json', folderPack({}, 'a'));
  const now = visible();
  assert.ok(!now.includes('files-a'), 'hidden before the pack broke, still hidden');
  assert.ok(!now.includes('files-b'));
});

/* ---------- 4. switches survive an entry that is away ---------- */
test('网文来源开关：条目暂时不在时保存别的开关，装回后原来关掉的仍然关着', t => {
  const root = home(t);
  const linked = { version:1, name:'novels', books:[{ id:'linovelib', kind:'novel', language:'zh', format:'epub', images:'img-a.invalid', api:'https://www.novels-a.invalid/', name:'Novels A' }] };
  const run = code => {
    const r = spawnSync(process.execPath, ['-e', `const w=require('./services/novel/webnovel/index.cjs');const root=process.env.MEGULIT_ROOT;${code}`],
      { cwd:REPO, env:{ ...process.env, MEGULIT_ROOT:root }, encoding:'utf8', windowsHide:true });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim() ? JSON.parse(r.stdout.trim().split('\n').at(-1)) : null;
  };
  put(root, 'novels.json', linked);
  run(`w.config(root,{operation:'save',enabled:{linovelib:false}})`);
  fs.rmSync(path.join(root, 'data', 'site-packs', 'novels.json'));
  run(`w.config(root,{operation:'save',enabled:{syosetu:false}})`);
  put(root, 'novels.json', linked);
  const shown = run(`console.log(JSON.stringify(w.config(root,{}).sources.map(s=>[s.id,s.enabled])))`);
  assert.deepEqual(shown, [['syosetu', false], ['linovelib', false]]);
});

/* ---------- 5. the local configuration: a wrong entry is skipped and named ---------- */
test('本机配置：写错的条目跳过并告诉用户，其余条目和聚合搜索地址照用', async t => {
  const root = home(t);
  put(root, 'a.json', { ...folderPack({}, 'a'), books:[{ id:'comics-a', name:'Comics A', kind:'comic', language:'ja', api:'https://comics-a.invalid/' }] });
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive:true });
  fs.writeFileSync(path.join(root, 'data', 'config', 'reader-sources.json'), JSON.stringify({ version:1,
    indexes:[{ id:'files-a', hosts:['NOT A HOST'] }], books:[{ id:'comics-a', api:'https://comics-mine.invalid/' }], search:'https://search-mine.invalid/' }));
  const before = fs.readFileSync(path.join(root, 'data', 'config', 'reader-sources.json'));
  config.current = config.read(root);
  assert.equal(config.current.books.find(b => b.id === 'comics-a').api, 'https://comics-mine.invalid/', 'the good entry is used');
  assert.equal(config.current.search, 'https://search-mine.invalid/', 'the search address is used');
  assert.deepEqual(config.current.indexes.find(s => s.id === 'files-a').hosts, ['files-a.invalid'], 'the wrong entry is left out, the pack entry stays');
  const { RemoteGames } = require('../services/remote-games/index.cjs');
  const state = await new RemoteGames(root, { openSite:() => {} }).handle({ operation:'sites' });
  assert.deepEqual(state.configProblems, ['indexes[0]'], 'the game library window is told which entry was skipped');
  assert.deepEqual(fs.readFileSync(path.join(root, 'data', 'config', 'reader-sources.json')), before, 'the file is not rewritten');
});

test('本机配置：sites 写错时内置的正版商店还在；写了一份能用的 sites 才换掉它们', t => {
  const root = home(t), stores = require('../services/remote-games/download-sites.json').sites.map(s => s.id);
  put(root, 'a.json', folderPack({}, 'a'));
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive:true });
  const use = sites => { fs.writeFileSync(path.join(root, 'data', 'config', 'reader-sources.json'), JSON.stringify({ version:1, sites })); return config.read(root); };
  const mine = { id:'mine', name:'Mine', group:'galgame', hosts:['mine.invalid'] };
  for (const [wrong, named] of [['not a list', ['sites']], [[{ id:'BAD ID' }, { ...mine, hosts:['NOT A HOST'] }], ['sites[0]', 'sites[1]']]]) {
    const got = use(wrong);
    assert.deepEqual(got.sites.map(s => s.id), [...stores, 'files-a'], 'the stores and the pack entry stay: ' + JSON.stringify(wrong));
    assert.deepEqual(got.configProblems, named);
  }
  assert.deepEqual(use([mine, { id:'BAD ID' }]).sites.map(s => s.id), ['mine', 'files-a'], 'a list with a right entry takes the place of the stores');
  assert.deepEqual(use([]).sites.map(s => s.id), ['files-a'], 'so does an empty list the user wrote');
});

test('本机配置：整份读不出来和「多写了一个叫 file 的键」是两回事', async t => {
  const root = home(t), dest = path.join(root, 'data', 'config', 'reader-sources.json');
  put(root, 'a.json', folderPack({}, 'a'));
  fs.mkdirSync(path.dirname(dest), { recursive:true });
  const { RemoteGames } = require('../services/remote-games/index.cjs');
  const shown = async text => { fs.writeFileSync(dest, text); config.current = config.read(root); return new RemoteGames(root, { openSite:() => {} }).handle({ operation:'sites' }); };
  let state = await shown(JSON.stringify({ version:1, file:1, search:'https://search-mine.invalid/' }));
  assert.deepEqual([state.configUnread, state.configProblems], [false, ['file']], 'the extra key is named, the file is not called unreadable');
  assert.equal(config.current.search, 'https://search-mine.invalid/', 'and the rest of the file applies');
  for (const text of ['{ not json', JSON.stringify({ version:2 }), JSON.stringify([])]) {
    state = await shown(text);
    assert.deepEqual([state.configUnread, state.configProblems], [true, []], text);
  }
});

test('下载链接：只认下载地址自己的主机和目录，名字开头相同的别的主机、别的目录都不去', async () => {
  const page = links => ({ request:async () => ({ bytes:Buffer.from(links.map(href => '<a href="' + href + '">a.7z</a>').join('')) }) });
  const fetched = async (allowed, links) => {
    unchecked({ indexes:[folderEntry({ downloads:{ pub:allowed } })] });
    const got = [];
    const source = siteIndex.open({ address:'https://files-a.invalid/' }, null, (_net, href) => { got.push(href); return {}; }, page(links));
    await source.file({ path:'/pub/a.7z', name:'a.7z' }).catch(e => got.push(e.message));
    return got;
  };
  for (const allowed of ['https://dl-a.invalid', 'https://dl-a.invalid/'])
    assert.deepEqual(await fetched(allowed, ['https://dl-a.invalid.evil.example/pub/a.7z', 'https://dl-a.invalid:8443/pub/a.7z', 'https://dl-a.invalid/pub/a.7z']),
      ['https://dl-a.invalid/pub/a.7z'], allowed);
  assert.match((await fetched('https://dl-a.invalid', ['https://dl-a.invalid.evil.example/pub/a.7z']))[0], /FORMAT/);
  assert.deepEqual(await fetched('https://dl-a.invalid/pub', ['https://dl-a.invalid/public/a.7z', 'https://dl-a.invalid/pub/a.7z']), ['https://dl-a.invalid/pub/a.7z']);
});

/* ---------- 6. failure records never name a host from a local pack ---------- */
test('故障记录：本机清单里的主机一律记成 private，只有内置商店写原名', () => {
  unchecked(folderPack({ downloads:{ pub:'https://dl.files-a.invalid/' } }, 'a'));
  const Y = require('../services/yui.cjs'), store = require('../services/remote-games/download-sites.json').sites[0].hosts[0];
  for (const raw of ['https://files-a.invalid/x', 'files-a.invalid', 'https://dl.files-a.invalid/a.7z']) assert.equal(Y.site(raw), 'private', raw);
  assert.equal(Y.site('https://' + store + '/app/1'), store);
});

/* ---------- 7. a folder entry without search is searched folder by folder ---------- */
test('没写 search 的目录型条目：搜索逐个目录查找，不报内部错误', async () => {
  unchecked({ indexes:[folderEntry()] });
  const asked = [];
  const transport = { request:async url => { asked.push(String(url)); return { bytes:Buffer.from('<a href="/files/pub">Pub</a>') }; } };
  const source = siteIndex.open({ address:'https://files-a.invalid/' }, null, null, transport);
  const found = [];
  for await (const item of require('../services/remote-games/providers.cjs').browse(source, '/', 'pu')) { if (item) { found.push(item.name); break; } }
  assert.deepEqual(found, ['pub']);
});
