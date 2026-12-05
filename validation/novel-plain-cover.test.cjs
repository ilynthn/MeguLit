// SPDX-License-Identifier: GPL-3.0-or-later
/* 没有封面的书（v1.4.29 实测）：
   1. 书架上只显示一条深色书脊加小字书名。现在是程序画的布面精装封面：烫金竖排书名和作者、细金框，底色按书名固定。
   2. 「走れメロス」是一张近乎全白的封面。#1776 已经认定这种图不是封面，但只在下一轮联网补全时才把存下的那张作废；
      补全没再跑，书架就一直显示白封面。现在读封面的地方也认这条规则。
   封面的版式一项在无头 Edge 里用真实的 novel.css 量，没装 Edge 时跳过。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const esc = value => String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* 只有文件头和尺寸的 JPEG（同 novel-wrong-edition.test.cjs）：空白与否看的是字节数和像素数 */
function jpeg(width, height, size) {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  return Buffer.concat([head, Buffer.alloc(size - head.length, 0x11)]);
}

test('存下的空白封面不显示：书架和详情都当这本书没有封面，正常的小封面照常显示', t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-blank-cover-'));
  const { openStore } = require('../services/store.cjs'), library = require('../services/novel/library.cjs');
  const db = openStore(root);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const add = (id, title, bytes) => {
    db.prepare("INSERT INTO novels(id,title,author,languages,local_path,word_count,added_at,original) VALUES(?,?,?,?,?,?,1,'{}')").run(id, title, '太宰治', 'ja', title + '.epub', 10000);
    const name = 'online-cover-' + id.slice(-12) + '.jpg';
    fs.mkdirSync(path.join(root, 'data', 'novel-assets', id), { recursive: true });
    fs.writeFileSync(path.join(root, 'data', 'novel-assets', id, name), bytes);
    /* 联网补全早就跑完、封面也配上了的状态：不会再排队 */
    library.lookupState(root, id, { sources: {}, cover: { status: 'matched', provider: 'openlibrary', file: name, at: Date.now() }, pending: false });
  };
  /* 走れメロス 在 Open Library 上的那张：180×222，只有 1621 字节 */
  add('novel-0000aaaaaaaaaaaa', '走れメロス', jpeg(180, 222, 1621));
  add('novel-0000bbbbbbbbbbbb', '人間失格', jpeg(144, 204, 9874));
  const books = Object.fromEntries(library.shelf(db, root).books.map(book => [book.title, book]));
  assert.equal(books['走れメロス'].cover, '', '近乎全白的图不当封面：书架用程序画的封面');
  assert.match(books['人間失格'].cover, /^data:image\/jpeg;base64,/, '同样小但有内容的封面照常显示');
});

test('程序封面：书名、作者、按书名固定的底色；书名和作者都在封面里、竖排、书名居中；列表里的小封面只留书名', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-plain-cover-'));
  const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/novel.css"><body style="margin:0;background:#17141a"><div id="card" style="width:190px;height:290px"></div><div id="row" style="width:45px;height:64px"></div>');
    const file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await sleep(600);
  const seen = await cdp.evaluate(`(async()=>{
    const { plainCover } = await import('/novel-shelf.js');
    const esc=value=>String(value).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    const book={title:'注文の多い料理店',author:'宮沢賢治'};
    const measure=host=>{host.innerHTML=plainCover(book,esc);const cover=host.firstElementChild,c=cover.getBoundingClientRect(),title=cover.querySelector('span'),author=cover.querySelector('small');
      const box=node=>{const r=node.getBoundingClientRect();return {shown:r.width>0&&r.height>0,inside:r.left>=c.left&&r.right<=c.right&&r.top>=c.top&&r.bottom<=c.bottom,centre:Math.round((r.left+r.right)/2-(c.left+c.right)/2),w:Math.round(r.width),h:Math.round(r.height)};};
      return {fills:Math.round(c.width)+'x'+Math.round(c.height),title:box(title),author:box(author),vertical:getComputedStyle(title).writingMode,frame:getComputedStyle(cover,'::before').display,
       plain:getComputedStyle(cover).backgroundImage.includes('gradient'),columns:title.getBoundingClientRect().width/parseFloat(getComputedStyle(title).fontSize)};};
    await document.fonts.ready;
    const html={kumo:plainCover({title:'蜘蛛の糸',author:'芥川龍之介'},esc),again:plainCover({title:'蜘蛛の糸',author:'芥川龍之介'},esc),
     tones:['蜘蛛の糸','風の又三郎','吾輩は猫である','銀河鉄道の夜','注文の多い料理店','走れメロス','こころ','坊っちゃん','羅生門','人間失格'].map(title=>plainCover({title},esc).match(/data-tone="([0-9])"/)[1]),
     long:plainCover({title:'注文の多い料理店',author:'宮沢賢治'},esc,'nv-spine-lg'),noAuthor:plainCover({title:'作者不详的书'},esc),
     collection:plainCover({title:'全集',author:'夏目漱石',collection:{books:[]}},esc),escaped:plainCover({title:'<b>&',author:'"'},esc)};
    return {html,card:measure(document.querySelector('#card')),row:measure(document.querySelector('#row'))};})()`);
  const { card, row, html } = seen;
  assert.match(html.kumo, /^<span class="nv-spine" data-tone="[0-5]"><span>蜘蛛の糸<\/span><small>芥川龍之介<\/small><\/span>$/, '封面上是书名和作者');
  assert.equal(html.again, html.kumo, '同一本书每次都是同一张');
  assert.ok(new Set(html.tones).size >= 3, '一架书不是同一个颜色：' + html.tones);
  assert.match(html.long, /^<span class="nv-spine nv-spine-lg" data-tone="[0-5]" data-long="1">/, '书名长的缩一号；调用处的类名保留');
  assert.equal(html.noAuthor.includes('<small>'), false, '没有作者就不留作者的位置');
  assert.match(html.collection, /^<span class="nv-spine" data-tone="[0-5]"><\/span>$/, '合集的封面不写字（书名在卡片下面）');
  assert.match(html.escaped, /<span>&lt;b&gt;&amp;<\/span><small>&quot;<\/small>/, '书名和作者转义');
  assert.equal(card.fills, '190x290', '封面铺满书卡');
  assert.equal(card.vertical, 'vertical-rl', '书名竖排');
  assert.ok(card.title.shown && card.title.inside, '书名完整地在封面里：' + JSON.stringify(card.title));
  assert.ok(Math.abs(card.title.centre) <= 12, '书名在封面中间（之前详情页里顶在左上角）：' + card.title.centre);
  assert.ok(card.columns < 2.2, '八个字的书名排成一列，不拆出一个字（之前「店」单独一列）：' + card.columns);
  assert.ok(card.author.shown && card.author.inside, '作者也在封面上：' + JSON.stringify(card.author));
  assert.equal(card.frame !== 'none', true, '有一圈细框');
  assert.ok(row.title.shown && row.title.inside, '列表里的小封面上书名在封面里：' + JSON.stringify(row.title));
  assert.equal(row.author.shown, false, '45 px 宽的小封面不挤作者');
  assert.equal(row.frame, 'none', '小封面不画框');
});
