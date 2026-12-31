// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 正版商店搜索的服务端（services/official-stores.cjs）。不联网：每家的回应用固定样本，样本是开源项目里保存的真实回应
   （出处见 THIRD-PARTY.md；都只留用到的几行和字段，所以名字带 trimmed），手写的回应都写在测试里并叫 made-up。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { OfficialStores, countryOf } = require('../services/official-stores.cjs');
const sample = name => fs.readFileSync(path.join(__dirname, 'fixtures', 'official-stores', name + '.json'), 'utf8');
const reply = (body, init) => new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), init);

function setup(t, { nsfw = false, safe = false, answer, ...options } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-official-stores-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const config = path.join(root, 'data', 'config');
  fs.mkdirSync(config, { recursive:true });
  const adult = on => fs.writeFileSync(path.join(config, 'library.json'), JSON.stringify({ nsfw:on }));
  adult(nsfw);
  fs.writeFileSync(path.join(config, 'native-preferences.json'), JSON.stringify({ safe_cg:safe }));
  const asked = [], clock = { now:1e12 };
  const stores = new OfficialStores({ env:{}, country:() => 'JP', now:() => clock.now, wait:async ms => { clock.now += ms; },
    fetch:async (url, init) => { asked.push({ url:String(url), init }); return answer(String(url), init); }, ...options });
  return { root, config, adult, asked, clock, stores, search:(store, query = 'test', locale = 'zh') => stores.search(root, { store, query, locale }) };
}
const steam = url => reply(url.includes('/storesearch/') ? sample('steam-storesearch-trimmed') : sample('steam-getitems-trimmed'));
const dlsite = url => reply(url.includes('/fsr/ajax/') ? sample('dlsite-fsr-trimmed') : sample('dlsite-info-trimmed'));
const gog = () => reply(sample('gog-catalog-trimmed'));

test('Steam：名称、封面、价格和作品页来自商店的回应；一家只问自己的公开搜索，不带任何身份', async t => {
  const s = setup(t, { nsfw:true, answer:steam });
  const { name, items, error } = await s.search('steam', 'elden ring');
  assert.deepEqual([name, error, items.length], ['Steam', undefined, JSON.parse(sample('steam-storesearch-trimmed')).items.filter(i => i.type === 'app').length]);
  assert.deepEqual(items[0], { title:'ELDEN RING', url:'https://store.steampowered.com/app/1245620/', price:{ amount:3599, currency:'RUB' },
    cover:'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620/capsule_231x87.jpg?t=1790290043' });
  assert.ok(items.some(item => item.price === null), '没有价格的（未发售、免费或不在这里卖）不写价格');
  assert.equal(s.asked.length, 1);
  const { url, init } = s.asked[0], sent = new URL(url);
  assert.deepEqual([...sent.searchParams], [['term', 'elden ring'], ['l', 'japanese'], ['cc', 'JP']], '只发搜索词、语言和地区；没有地区时商店一条都不给（2026-12-31 真的问过）');
  assert.deepEqual([init.redirect, init.credentials, Object.keys(init.headers).sort()], ['manual', 'omit', ['Accept', 'Accept-Language', 'User-Agent']], '没有 Cookie、登录或来源页');
});

test('Steam：地区用这台 Windows 的设置，它没写地区时才看界面语言', () => {
  assert.deepEqual([countryOf('zh', 'zh-TW'), countryOf('ja', 'en-US'), countryOf('zh', 'zh'), countryOf('ja', 'es-419'), countryOf('en', '')], ['TW', 'US', 'CN', 'JP', 'US']);
});

test('Steam：价格按百分之一单位读，日元也一样；零元是免费（made-up）', async t => {
  const row = (id, price) => ({ type:'app', id, name:'作品' + id, tiny_image:'', price });
  const s = setup(t, { nsfw:true, answer:() => reply({ total:3, items:[row(1, { currency:'JPY', initial:877800, final:877800 }), row(2, { currency:'JPY', initial:0, final:0 }), row(3), { ...row(4), type:'sub' }] }) });
  assert.deepEqual((await s.search('steam')).items.map(i => i.price), [{ amount:8778, currency:'JPY' }, { amount:0, currency:'JPY' }, null]);
});

test('Steam：成人内容关着时，成人作品和商店没说清的作品都不出现，查不到分级就算这家没搜成', async t => {
  const s = setup(t, { answer:steam });
  assert.deepEqual((await s.search('steam', 'elden ring')).items.map(i => i.title), ['ELDEN RING'], '只有商店确认过的那部');
  /* HuniePop 的真实描述码带 3 和 4 */
  const adult = JSON.parse(sample('steam-getitems-adult-trimmed')).response.store_items[0];
  const found = { total:1, items:[{ type:'app', id:adult.appid, name:adult.name, tiny_image:'' }] };
  const h = setup(t, { answer:url => reply(url.includes('/storesearch/') ? found : sample('steam-getitems-adult-trimmed')) });
  assert.deepEqual((await h.search('steam', 'huniepop')).items, []);
  h.adult(true);
  assert.deepEqual((await h.search('steam', 'huniepop')).items.map(i => i.title), ['HuniePop'], '打开以后马上能搜到，不用旧答案');
  /* 商店说没有这部、不公开，或整个没提到的，也不出现（made-up） */
  const many = { items:[1, 2, 3, 4].map(id => ({ type:'app', id, name:'作品' + id, tiny_image:'' })) };
  const codes = { response:{ store_items:[{ appid:1, success:1, visible:true }, { appid:2, success:15, visible:true }, { appid:3, success:1, visible:false }] } };
  const vague = setup(t, { answer:url => reply(url.includes('/storesearch/') ? many : codes) });
  assert.deepEqual((await vague.search('steam')).items.map(i => i.title), ['作品1']);
  const down = setup(t, { answer:url => url.includes('/storesearch/') ? steam(url) : reply('', { status:500 }) });
  assert.deepEqual(await down.search('steam'), { id:'steam', name:'Steam', items:[], error:'RESPONSE' });
});

test('Steam：汉字词用日文搜不到时再按中文名搜一次，带假名的不再问', async t => {
  const s = setup(t, { nsfw:true, answer:() => reply({ total:0, items:[] }) });
  await s.search('steam', '命运石之门'); await s.search('steam', '月影の譚');
  assert.deepEqual(s.asked.map(a => new URL(a.url).searchParams.get('l')), ['japanese', 'schinese', 'japanese']);
});

test('DLsite：成人内容关着只问全年龄区、只留全年龄作品；打开后问成人区，不带年龄确认的 Cookie', async t => {
  const s = setup(t, { answer:dlsite });
  const off = await s.search('dlsite', 'Fate/stay night');
  assert.deepEqual(off.items, [{ title:'【通常版】FORTUNE×WORLD ～僕らがゲームを作る理由～', url:'https://www.dlsite.com/home/work/=/product_id/VJ01006709.html',
    cover:'https://img.dlsite.jp/modpub/images2/work/professional/VJ01007000/VJ01006709_img_main.jpg', price:{ amount:5980, currency:'JPY' } }]);
  assert.match(s.asked[0].url, /^https:\/\/www\.dlsite\.com\/home\/fsr\/ajax\/=\/language\/jp\/keyword\/Fate\+stay\+night\/age_category%5B0%5D\/general\//, '空格写成 +，斜杠不会多出一段路径');
  assert.equal(s.asked[1].url, 'https://www.dlsite.com/home/product/info/ajax?product_id=VJ01006811,VJ01006817,VJ01006709');
  const vague = setup(t, { nsfw:true, answer:url => url.includes('/fsr/ajax/') ? dlsite(url) : reply({ VJ01006709:{ ...JSON.parse(sample('dlsite-info-trimmed')).VJ01006709, age_category:null } }) });
  assert.deepEqual((await vague.search('dlsite')).items, [], '没有年龄分级的不显示（made-up）');
  /* 商店还没回应时把开关关了：成人区的答案不再交给页面 */
  const late = setup(t, { nsfw:true, answer:url => { late.adult(false); return dlsite(url); } });
  assert.deepEqual((await late.search('dlsite')).items, []);
  s.asked.length = 0; s.adult(true);
  const on = await s.search('dlsite', 'Fate/stay night');
  assert.deepEqual(on.items.map(i => [new URL(i.url).pathname.split('/')[1], i.price.amount]), [['pro', 7029], ['pro', 2970], ['home', 5980]]);
  assert.ok(s.asked.every(a => a.url.startsWith('https://www.dlsite.com/maniax/') && !Object.keys(a.init.headers).some(k => /cookie/i.test(k))));
});

test('DLsite：要求年龄确认（跳转）时停下，不跟过去；列表改版读不到作品号时说明白，不当成没有结果', async t => {
  const s = setup(t, { nsfw:true, answer:() => reply(null, { status:302, headers:{ location:'https://www.dlsite.com/age-check' } }) });
  assert.equal((await s.search('dlsite')).error, 'MOVED');
  assert.equal(s.asked.length, 1);
  const changed = setup(t, { answer:() => reply({ search_result:'<ul></ul>', page_info:{ count:5 } }) });
  assert.equal((await changed.search('dlsite')).error, 'RESPONSE');
  const none = setup(t, { answer:() => reply({ search_result:'', page_info:{ count:0 } }) });
  assert.deepEqual(await none.search('dlsite'), { id:'dlsite', name:'DLsite', items:[] });
});

test('GOG：成人标签的作品跟设置走，没有标签的按成人处理；封面按尺寸取', async t => {
  const s = setup(t, { answer:gog });
  assert.deepEqual((await s.search('gog')).items.map(i => i.title), ['Sleeping Dogs: Definitive Edition', 'Kingdom Come: Deliverance Royal Edition']);
  s.adult(true);
  const island = (await s.search('gog')).items.find(i => i.title === 'Wicked Island');
  assert.deepEqual(island, { title:'Wicked Island', url:'https://www.gog.com/pl/game/wicked_island', price:{ amount:92.99, currency:'PLN' },
    cover:'https://images.gog-statics.com/b2e35bad28f6370f86d01ee813d784e7e9d07c99719548d74d584f94d5709453_glx_vertical_cover.jpg' });
  const bare = setup(t, { answer:() => reply({ products:[{ title:'made-up', storeLink:'https://www.gog.com/en/game/made_up', price:null }] }) });
  assert.deepEqual((await bare.search('gog')).items, []);
});

test('FANZA：只有成人内容打开时才出现，不去读它的页面，只给搜索页的入口', async t => {
  const s = setup(t, { answer:() => assert.fail('不该联网') });
  const names = () => s.stores.list(s.root).map(e => e.id);
  assert.deepEqual(names(), ['steam', 'dlsite', 'gog']);
  await assert.rejects(s.search('fanza'), /STORE_REQUEST/);
  s.adult(true);
  assert.deepEqual(names(), ['steam', 'dlsite', 'fanza', 'gog']);
  const { link, items } = await s.search('fanza', '月影 の譚');
  assert.deepEqual([new URL(link).host, new URL(link).searchParams.get('searchstr'), items], ['dlsoft.dmm.co.jp', '月影 の譚', []]);
  /* 录屏过滤开着时照关着处理，和封面一样 */
  const filtered = setup(t, { nsfw:true, safe:true, answer:dlsite });
  assert.deepEqual(filtered.stores.list(filtered.root).map(e => e.id), ['steam', 'dlsite', 'gog']);
  assert.equal((await filtered.search('dlsite')).items.length, 1);
});

test('用户移除的商店不问，自己清单里同名的别的站不当成商店；联网功能关着时一家都不问', t => {
  const s = setup(t, { answer:() => assert.fail('不该联网') });
  fs.writeFileSync(path.join(s.config, 'hidden-sites.json'), JSON.stringify(['https://www.gog.com/']));
  assert.deepEqual(s.stores.list(s.root).map(e => e.id), ['steam', 'dlsite']);
  const config = require('../services/source-config.cjs'), before = config.current;
  t.after(() => { config.current = before; });
  config.current = { ...before, sites:before.sites.map(site => site.id === 'steam' ? { ...site, hosts:['steam.example.com'] } : site) };
  assert.deepEqual(s.stores.list(s.root).map(e => e.id), ['dlsite']);
  for (const env of [{ MEGULIT_OFFLINE:'1' }, { MEGULIT_RELAY_BASE:'off' }]) assert.deepEqual(new OfficialStores({ env }).list(s.root), []);
});

test('一家连不上、超时或拒绝，只有那一家没有结果；被拒绝后歇十分钟', async t => {
  let refuse = true;
  const s = setup(t, { timeout:40, answer:(url, init) => {
    if (url.includes('steampowered')) throw TypeError('fetch failed');
    if (url.includes('gog.com')) return refuse ? reply('', { status:429 }) : gog();
    if (url.includes('hang')) return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)));
    return dlsite(url);
  } });
  /* AbortSignal.timeout alone does not keep Node running */
  const alive = setInterval(() => {}, 20); t.after(() => clearInterval(alive));
  const [a, b, c] = await Promise.all(['steam', 'dlsite', 'gog'].map(id => s.search(id)));
  assert.deepEqual([a.error, a.items, b.error, b.items.length, c.error, c.items], ['NETWORK', [], undefined, 1, 'BLOCKED', []]);
  assert.equal((await s.search('dlsite', 'hang')).error, 'TIMEOUT');
  refuse = false; s.asked.length = 0;
  assert.deepEqual([(await s.search('gog')).error, s.asked.length], ['BLOCKED', 0], '歇着的时候不再问');
  s.clock.now += 10 * 6e4 + 1;
  assert.equal((await s.search('gog')).items.length, 2);
});

test('同一家一次只问一个词、隔一秒；还没轮到的旧词让给新词；问过的词十分钟内不再问', async t => {
  let open = 0, most = 0;
  const s = setup(t, { nsfw:true, answer:async () => { open++; most = Math.max(most, open); await new Promise(r => setTimeout(r, 5)); open--; return gog(); } });
  const started = s.search('gog', 'a1');
  while (!s.asked.length) await new Promise(r => setImmediate(r));
  const [first, second, third, same] = await Promise.all([started, s.search('gog', 'a2'), s.search('gog', 'a3'), s.search('gog', 'A3')]);
  assert.deepEqual([first.items.length, second.error, third.items.length, same.items.length], [3, 'STALE', 3, 3]);
  assert.deepEqual([s.asked.map(a => new URL(a.url).searchParams.get('query')), most], [['like:a1', 'like:a3'], 1]);
  assert.ok(s.clock.now >= 1e12 + 1000);
  await s.search('gog', 'a3'); assert.equal(s.asked.length, 2);
  s.clock.now += 10 * 6e4; await s.search('gog', 'a3'); assert.equal(s.asked.length, 3);
});

test('回应当作不可信（made-up）：别的主机、带账号或端口的地址、脚本协议、读不懂的回应都不要', async t => {
  const good = 'https://www.gog.com/en/game/ok', row = (storeLink, more) => ({ title:'x', storeLink, tags:[], ...more });
  const products = [null, 7, row('javascript:alert(1)'), row('http://www.gog.com/en/game/a'), row('https://www.gog.com.evil.example/en/game/a'), row('https://u@www.gog.com/en/game/a'),
    row('https://www.gog.com:8443/en/game/a'), row('https://www.gog.com/en/game/a?ref=1'), row('https://www.gog.com/en/game/a#b'), row('https://www.gog.com/redirect'), row('https://store.steampowered.com/app/1/'), row(good, { title:{} }), row(good, { title:' \u202e ' }),
    row(good, { title:'<img src=x onerror=alert(1)>\u202e' + 'あ'.repeat(500), coverVertical:'https://evil.example/a.jpg', price:{ finalMoney:{ amount:'1e9', currency:'<b>' } } }), row(good, { title:'重复' })];
  const s = setup(t, { answer:() => reply({ products }) });
  const { items } = await s.search('gog');
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].url, items[0].cover, items[0].price, items[0].title.length, items[0].title.startsWith('<img src=x onerror=alert(1)>')], [good, '', null, 200, true], '名字原样当文字交出去，页面用 textContent 写');
  const fine = JSON.stringify({ products:[row(good)] });
  for (const [body, headers] of [[fine, { 'content-length':'99999999' }], ['<html>'], ['[]'], ['{"products":{}}'], ['null']]) {
    const bad = setup(t, { answer:() => reply(body, { headers }) });
    assert.deepEqual(await bad.search('gog'), { id:'gog', name:'GOG', items:[], error:'RESPONSE' });
  }
});

/* 一台本机的服务器代替商店，走真的 fetch：解压、断开和超时都是真的（回应是 made-up） */
async function local(t, serve) {
  const http = require('node:http'), closed = [];
  const server = http.createServer((request, response) => { response.on('close', () => closed.push(response.writableFinished)); response.on('error', () => {}); serve(response); });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { closed, ask:init => fetch(`http://127.0.0.1:${server.address().port}/`, init) };
}
const MB = 1024 * 1024;

test('一家搜一次最多收 2 MB，几个请求合起来算；超了就断开，只少那一家', async t => {
  /* 2 MB 以内照常；说明的长度、实际的长度、两个请求加起来，哪样超了都不要 */
  const padded = (body, size) => body + ' '.repeat(size - Buffer.byteLength(body));
  const full = setup(t, { answer:() => reply(padded(sample('gog-catalog-trimmed'), 2 * MB)) });
  assert.equal((await full.search('gog')).items.length, 2);
  const over = setup(t, { answer:() => reply(padded(sample('gog-catalog-trimmed'), 2 * MB + 1)) });
  assert.deepEqual(await over.search('gog'), { id:'gog', name:'GOG', items:[], error:'RESPONSE' });
  const both = setup(t, { answer:url => url.includes('gog.com') ? gog() : reply(padded(sample(url.includes('/fsr/ajax/') ? 'dlsite-fsr-trimmed' : 'dlsite-info-trimmed'), 1.2 * MB)) });
  const [dl, other] = await Promise.all([both.search('dlsite'), both.search('gog')]);
  assert.deepEqual([dl.error, dl.items, other.error, other.items.length], ['RESPONSE', [], undefined, 2]);
  /* 下一次搜索重新算 */
  assert.equal((await both.search('gog', 'again')).items.length, 2);
  /* 传来的很小，解压以后很大 */
  const bomb = require('node:zlib').gzipSync(Buffer.alloc(64 * MB, 32)), packed = await local(t, response => { response.writeHead(200, { 'content-encoding':'gzip', 'content-length':bomb.length }); response.end(bomb); });
  assert.ok(bomb.length < MB);
  assert.equal((await setup(t, { answer:(url, init) => packed.ask(init) }).search('gog')).error, 'RESPONSE');
  /* 一直不停地发：够了 2 MB 就断开，不等它发完 */
  let sent = 0;
  const endless = await local(t, response => { const more = () => { while (!response.destroyed && response.write(Buffer.alloc(65536, 32))) sent += 65536; }; response.on('drain', more); more(); });
  assert.equal((await setup(t, { answer:(url, init) => endless.ask(init) }).search('gog')).error, 'RESPONSE');
  while (!endless.closed.length) await new Promise(done => setTimeout(done, 5));
  assert.deepEqual(endless.closed, [false]);
  assert.ok(sent < 32 * MB, String(sent));
});

test('一家搜一次的时间也是几个请求合起来算：一点一点地发拖不过去', async t => {
  const slow = await local(t, response => { const timer = setInterval(() => response.write(' '), 10); response.on('close', () => clearInterval(timer)); });
  const s = setup(t, { timeout:300, answer:(url, init) => url.includes('gog.com') ? gog() : slow.ask(init) });
  const [late, other] = await Promise.all([s.search('steam'), s.search('gog')]);
  assert.deepEqual([late.error, other.items.length], ['TIMEOUT', 2]);
  /* 第一个请求用掉的时间，第二个不再重新给 */
  const signals = [], twice = setup(t, { answer:(url, init) => { signals.push(init.signal); return dlsite(url); } });
  await twice.search('dlsite');
  assert.deepEqual([signals.length, new Set(signals).size], [2, 1]);
});

test('封面一张最多 1 MB、长宽各 4096：超了只少这张图，别的封面和作品照样有', async t => {
  const png = (size, width = 1) => { const b = Buffer.alloc(size); Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b); b.writeUInt32BE(width, 16); b.writeUInt32BE(1, 20); return b; };
  const pictures = [png(MB), png(MB + 1), png(64, 4097)];
  const s = setup(t, { nsfw:true, answer:url => url.includes('img.dlsite.jp') ? reply(new Uint8Array(pictures.shift())) : dlsite(url) });
  const { items } = await s.search('dlsite'), got = [];
  for (const item of items) got.push((await s.stores.cover(item.cover)).src.length > 0);
  assert.deepEqual([items.length, got], [3, [true, false, false]]);
});

test('DLsite：作品行的标签换行、作品号不是第一个属性时照样读到（2026-12-04 起的写法）', async t => {
  const page = JSON.parse(sample('dlsite-fsr-trimmed')), before = page.search_result;
  page.search_result = before.replace(/<(tr|li)([^>]*?)\sdata-list_item_product_id=/g, '<$1\n  data-component="search-result-item"$2\n  data-list_item_product_id=');
  assert.notEqual(page.search_result, before);
  const s = setup(t, { answer:url => url.includes('/fsr/ajax/') ? reply(page) : dlsite(url) });
  assert.deepEqual((await s.search('dlsite')).items.map(i => i.url), ['https://www.dlsite.com/home/work/=/product_id/VJ01006709.html']);
});

test('封面只取商店回应里给过的地址，成人作品的封面带标记；打开只认给过的商店页，用系统浏览器', async t => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  let picture = () => reply(new Uint8Array(png));
  const s = setup(t, { nsfw:true, answer:url => url.includes('img.dlsite.jp') ? picture() : dlsite(url) });
  assert.deepEqual(await s.stores.cover('https://img.dlsite.jp/modpub/a.jpg'), { src:'' });
  await assert.rejects(s.stores.open('https://www.dlsite.com/home/work/=/product_id/VJ01006709.html'), /URL_NOT_ALLOWED/);
  const { items } = await s.search('dlsite'), src = [];
  for (const item of items) src.push((await s.stores.cover(item.cover)).src);
  assert.deepEqual(src.map(x => [x.startsWith('data:image/png;base64,'), x.endsWith('#r18')]), [[true, true], [true, true], [true, false]]);
  const asked = s.asked.length; await s.stores.cover(items[0].cover); assert.equal(s.asked.length, asked, '同一张不再问商店');
  picture = () => reply('<svg onload="alert(1)"/>');
  const other = setup(t, { answer:url => url.includes('img.dlsite.jp') ? picture() : dlsite(url) });
  assert.deepEqual(await other.stores.cover((await other.search('dlsite')).items[0].cover), { src:'' });
  /* 浏览器真的打开了才说打开了；没打开就报错，页面照实说（core/explorer.cjs） */
  t.mock.method(require('../core/explorer.cjs'), 'elevated', async () => false);/* 云端的测试机是管理员身份，会改走桌面的 Explorer（那条路在 explorer.test.cjs 里测） */
  const started = [], child = event => ({ on(name, done) { if (name === event) setImmediate(done, Error('made-up')); return this; }, unref() {} });
  assert.deepEqual(await s.stores.open(items[2].url, (...args) => { started.push(args); return child('spawn'); }), { opened:true });
  assert.deepEqual([started.length, started[0][0], started[0][1][0]], [1, 'explorer.exe', '"' + items[2].url + '"']);
  await assert.rejects(s.stores.open(items[2].url, () => child('error')), /OPEN_FAILED/);
});
