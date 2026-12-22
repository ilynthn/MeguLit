// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 作品来源清单改为本地扩展：应用只内置正版商店；用户放进 data/site-packs 的扩展清单（只含数据）和内置清单合并。
   每个场景在独立的 MEGULIT_ROOT 里起一个新进程，走应用的真实入口（游戏库连接窗口、小说来源列表）。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const REPO = path.join(__dirname, '..');
const STORES = ['steam', 'dlsite', 'fanza', 'gog'];

const pack = (id, extra = {}) => ({
  version:1, name:'example ' + id,
  sites:[{ id:'files-' + id, name:{ zh:'示例站' + id, en:'Example ' + id, ja:'サンプル' + id }, group:'galgame', hosts:['files-' + id + '.invalid'] }],
  indexes:[{ id:'files-' + id, hosts:['files-' + id + '.invalid'], root:'/files', directories:['pub'],
    listing:{ field:'inode', folder:'folder', file:'file' }, downloads:{ pub:'https://files-' + id + '.invalid/' }, intervalMs:1000 }],
  books:[{ id:'comics-' + id, name:'Comics ' + id, kind:'comic', language:'ja', api:'https://comics-' + id + '.invalid/' }],
  ...extra
});
function home(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-packs-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  return root;
}
function put(root, name, data) {
  const dir = path.join(root, 'data', 'site-packs');
  fs.mkdirSync(dir, { recursive:true });
  fs.writeFileSync(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
}
/* what a fresh MeguLit process started on this data folder shows: the game library's site buttons and connections, and the
   novel and comic sources */
function look(root, extra = '') {
  const code = `
    const crypt=(op,v)=>Buffer.from(v,op==='seal'?'utf8':'base64').toString(op==='seal'?'base64':'utf8');
    const {RemoteGames}=require('./services/remote-games/index.cjs');
    const app=new RemoteGames(process.env.MEGULIT_ROOT,{crypt,openSite:()=>{}});
    (async()=>{
      ${extra}
      const sites=await app.handle({operation:'sites'});
      const list=await app.handle({operation:'list'});
      const books=await require('./services/novel/source/presets.cjs').dispatch({operation:'status'},{root:process.env.MEGULIT_ROOT});
      const config=require('./services/source-config.cjs').current;
      console.log(JSON.stringify({sites:sites.sites.map(s=>[s.id,s.connect]),libraries:list.libraries.map(l=>[l.name,l.protocol]),books:books.sites.map(s=>s.key),
        problems:sites.packProblems,bookProblems:books.problems,pages:config.indexes.filter(s=>s.driver==='browser').map(s=>[s.id,config.rules[s.rules]?.list])}));
    })().catch(e=>{console.error(e);process.exit(1);});`;
  const run = spawnSync(process.execPath, ['-e', code], { cwd:REPO, env:{ ...process.env, MEGULIT_ROOT:root }, encoding:'utf8', windowsHide:true });
  assert.equal(run.status, 0, run.stderr);
  return { ...JSON.parse(run.stdout.trim().split('\n').at(-1)), stderr:run.stderr };
}
const BUILT_IN_BOOKS = JSON.parse(fs.readFileSync(path.join(REPO, 'services', 'novel', 'source', 'presets.json'), 'utf8'))
  .flatMap(s => (s.languages || [s.language]).map(l => s.id + '-' + l));

test('没有扩展清单时只有正版商店入口，小说漫画只有内置的公开来源', t => {
  const seen = look(home(t));
  assert.deepEqual(seen.sites, STORES.map(id => [id, false]));
  assert.deepEqual(seen.libraries, []);
  assert.deepEqual(seen.books, BUILT_IN_BOOKS);
});

/* 来源的读取代码由本机签名组件提供（site-code.test.cjs）；这里没装组件，清单里的小说漫画来源没有读取器，不列出 */
test('放进扩展清单后，清单里的站接在正版商店后面，连接能保存；没装读取组件时小说漫画只有内置来源', t => {
  const root = home(t);
  put(root, 'a.json', pack('a'));
  const seen = look(root);
  assert.deepEqual(seen.sites, [...STORES.map(id => [id, false]), ['files-a', true]]);
  assert.deepEqual(seen.books, BUILT_IN_BOOKS);
  const saved = look(root, `await app.handle({operation:'sites_consent',accepted:true});
    require('./services/remote-connections.cjs').save(process.env.MEGULIT_ROOT,{protocol:'site-index',address:'https://files-a.invalid/',name:'files-a.invalid'},crypt);`);
  assert.deepEqual(saved.libraries, [['files-a.invalid', 'site-index']]);
});

test('坏的扩展清单整份不用并记下原因，其他清单照常', t => {
  const root = home(t);
  put(root, 'a.json', pack('a'));
  put(root, 'b.json', '{ not json');
  put(root, 'c.json', pack('c', { script:'alert(1)' }));
  put(root, 'd.json', pack('d', { books:[{ id:'comics-d', name:'D', kind:'comic', language:'ja', api:'http://comics-d.invalid/' }] }));
  put(root, 'e.json', pack('e', { indexes:[{ id:'files-e', hosts:['files-e.invalid'], driver:'browser', rules:'missing' }] }));
  put(root, 'f.json', pack('f', { sites:[{ id:'files-f', name:'F', group:'galgame', hosts:['C:\\Users'] }] }));
  const seen = look(root);
  assert.deepEqual(seen.sites, [...STORES.map(id => [id, false]), ['files-a', true]]);
  assert.deepEqual(seen.books, BUILT_IN_BOOKS);
  for (const file of ['b.json', 'c.json', 'd.json', 'e.json', 'f.json']) assert.match(seen.stderr, new RegExp('ignored ' + file.replace('.', '\\.')), file);
  assert.doesNotMatch(seen.stderr, /ignored a\.json/);
  /* 小说漫画来源一侧拿到同一份问题，和游戏库的连接窗口一样提示 */
  assert.deepEqual(seen.bookProblems, seen.problems);
  assert.deepEqual(seen.bookProblems.map(p => p.file), ['b.json', 'c.json', 'd.json', 'e.json', 'f.json']);
});

test('升级前保存的连接和同意记录原样保留：没有扩展清单时仍列出可移除，放回清单后照常浏览', t => {
  const root = home(t);
  put(root, 'a.json', pack('a'));
  look(root, `await app.handle({operation:'sites_consent',accepted:true});
    require('./services/remote-connections.cjs').save(process.env.MEGULIT_ROOT,{protocol:'site-index',address:'https://files-a.invalid/',name:'files-a.invalid'},crypt);`);
  fs.rmSync(path.join(root, 'data', 'site-packs'), { recursive:true });
  const files = dir => fs.readdirSync(dir, { recursive:true, withFileTypes:true }).filter(e => e.isFile())
    .map(e => [path.relative(dir, path.join(e.parentPath ?? e.path, e.name)), fs.readFileSync(path.join(e.parentPath ?? e.path, e.name), 'base64')]).sort();
  const before = files(path.join(root, 'data'));
  const without = look(root);
  assert.deepEqual(without.libraries, [['files-a.invalid', 'website']], '连接还在，暂时按网站打开');
  assert.deepEqual(files(path.join(root, 'data')), before, '读取时不改写任何用户数据');
  put(root, 'a.json', pack('a'));
  assert.deepEqual(look(root).libraries, [['files-a.invalid', 'site-index']]);
});

const browserPack = (id, list) => ({
  version:1, name:'example ' + id,
  sites:[{ id:'board-' + id, name:'Board ' + id, group:'galgame', hosts:['board-' + id + '.invalid'] }],
  indexes:[{ id:'board-' + id, hosts:['board-' + id + '.invalid'], driver:'browser', rules:'board' }],
  rules:{ board:{ work:'^/work/(\\d+)$', id:'(\\d+)', list:list, detail:'/work/{id}', card:'.card' } }
});

test('两份清单用同一个规则名定义不同的规则：各站用自己清单里的那一套', t => {
  const root = home(t);
  put(root, 'a.json', browserPack('a', '/list-a'));
  put(root, 'b.json', browserPack('b', '/list-b'));
  assert.deepEqual(look(root).pages, [['board-a', '/list-a'], ['board-b', '/list-b']]);
});

test('没有读取器的小说漫画来源不出现在来源列表里（有组件读取器的见 site-code.test.cjs）', t => {
  const root = home(t);
  put(root, 'a.json', pack('a', { books:[
    { id:'novels-a', name:'Novels A', kind:'novel', language:'ja', api:'https://novels-a.invalid/' },
    { id:'comics-a', name:'Comics A', kind:'comic', language:'ja', api:'https://comics-a.invalid/' }] }));
  assert.deepEqual(look(root).books, BUILT_IN_BOOKS);
});

/* 其余入口要带哪些字段由本机组件的读取器决定，见 site-code.test.cjs */
test('浏览器入口缺规则、其他入口带着浏览器入口的字段，整份清单不用', t => {
  const root = home(t);
  const base = pack('a').indexes[0];
  put(root, 'a.json', pack('a', { indexes:[{ id:'files-a', hosts:['files-a.invalid'], driver:'browser' }] }));
  put(root, 'd.json', { ...pack('d', { indexes:[{ ...base, id:'files-d', hosts:['files-d.invalid'], rules:'board' }] }), rules:browserPack('d').rules });
  put(root, 'e.json', pack('e'));
  const seen = look(root);
  assert.deepEqual(seen.sites, [...STORES.map(id => [id, false]), ['files-e', true]]);
  assert.deepEqual(seen.problems.map(p => p.file), ['a.json', 'd.json']);
});

test('没写语言的小说漫画来源整份清单不用', t => {
  const root = home(t);
  put(root, 'a.json', pack('a', { books:[{ id:'comics-a', name:'A', kind:'comic', api:'https://comics-a.invalid/' }] }));
  const seen = look(root);
  assert.deepEqual(seen.books, BUILT_IN_BOOKS);
  assert.deepEqual(seen.problems, [{ file:'a.json', error:'FORMAT pack.books[0].language' }]);
});

test('没载入的清单和原因交给游戏库窗口的站点列表显示', t => {
  const root = home(t);
  put(root, 'a.json', pack('a'));
  put(root, 'b.json', '{ not json');
  put(root, 'c.json', pack('c', { script:'alert(1)' }));
  assert.deepEqual(look(root).problems, [{ file:'b.json', error:'JSON' }, { file:'c.json', error:'FORMAT pack.script' }]);
});
