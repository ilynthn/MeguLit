// SPDX-License-Identifier: GPL-3.0-or-later
/* 没有封面的书（v1.4.29 实测）：
   1. 书架上只显示一条深色书脊加小字书名。现在是程序画的封面：书名和作者，底色按书名固定。
      12-19 店主：搜索结果里的小封面竖排日文、英文、中文挤在一起叠字、被裁，要和库里没有封面的游戏统一。
      现在和库里的游戏「空盒」一样：左上横排主标题，字号按字数算、在封面里换行缩小，作者压在底下一道金线下面；很小的封面只写第一个字。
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

/* 12-19 店主截图里的搜索结果（成为小说家吧），加上书架上常见的长书名 */
const TITLES = [['WHAT A WONDERFUL WORLD', 'うつろあくた'], ['What is this box？', 'インテグラル'], ['What Remain', '丟居瑞香'],
  ['DOLL-What can the doll do for you-', '刹那END'], ['FOR WHAT REASON', '七ツ枝 茱'], ['So what?', 'らいとてん'],
  ['アメリカン転生+同盟愛 追放された米国が異世界で金髪美少女転生!', 'たまり'], ['Re:ゼロから始める異世界生活', '長月達平'],
  ['本好きの下剋上 ～司書になるためには手段を選んでいられません～', '香月美夜'], ['蜘蛛の糸', '芥川龍之介'],
  ['ソードアート・オンラインオルタナティブ ガンゲイル・オンライン', '時雨沢恵一'], ['Supercalifragilisticexpialidocious Unbreakable', 'Long Author Name Here']];

test('程序封面：和库里没有封面的游戏同一套，横排主标题在封面里换行缩小、不叠字不裁字；很小的封面只写第一个字', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-plain-cover-'));
  const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/novel.css"><body style="margin:0;background:#17141a"><div id="host"></div>');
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
    await document.fonts.ready;
    const host=document.querySelector('#host'),out=[];
    for(const width of [44,72,120,150,190,240])for(const [title,author] of ${JSON.stringify(TITLES)}){
     host.innerHTML='<div style="width:'+width+'px;height:'+Math.round(width*4/3)+'px">'+plainCover({title,author},esc)+'</div>';
     const cover=host.querySelector('.nv-spine'),c=cover.getBoundingClientRect(),name=cover.querySelector('span'),by=cover.querySelector('small');
     const r=node=>node.getBoundingClientRect(),shown=node=>r(node).width>0&&r(node).height>0,inside=node=>{const b=r(node);return b.left>=c.left-.5&&b.right<=c.right+.5&&b.top>=c.top-.5&&b.bottom<=c.bottom+.5;};
     const after=getComputedStyle(cover,'::after');
     out.push({width,title,text:name.textContent,shown:shown(name),inside:inside(name),author:shown(by),authorInside:inside(by),overlap:shown(name)&&shown(by)&&r(name).bottom>r(by).top+.5,
      clipped:name.scrollHeight>name.clientHeight+1||name.scrollWidth>name.clientWidth+1,writing:getComputedStyle(name).writingMode,font:getComputedStyle(name).fontFamily,size:parseFloat(getComputedStyle(name).fontSize),
      initial:after.content,initialShown:after.display!=='none'&&after.content!=='none'});
    }
    const html={kumo:plainCover({title:'蜘蛛の糸',author:'芥川龍之介'},esc),again:plainCover({title:'蜘蛛の糸',author:'芥川龍之介'},esc),
     tones:['蜘蛛の糸','風の又三郎','吾輩は猫である','銀河鉄道の夜','注文の多い料理店','走れメロス','こころ','坊っちゃん','羅生門','人間失格'].map(title=>plainCover({title},esc).match(/data-tone="([0-5])"/)[1]),
     classes:plainCover({title:'注文の多い料理店',author:'宮沢賢治'},esc,'nv-spine-lg'),noAuthor:plainCover({title:'作者不详的书'},esc),
     collection:plainCover({title:'全集',author:'夏目漱石',collection:{books:[]}},esc),escaped:plainCover({title:'<b>&',author:'"'},esc)};
    return {html,out};})()`);
  const { html, out } = seen;
  for (const cover of out) {
    const tag = cover.width + 'px「' + cover.title + '」';
    if (cover.width <= 90) {
      assert.ok(!cover.shown && !cover.author, tag + '：很小的封面不挤书名和作者');
      assert.ok(cover.initialShown && cover.initial.length >= 3, tag + '：只写第一个字 ' + cover.initial);
      continue;
    }
    assert.equal(cover.writing, 'horizontal-tb', tag + '：横排');
    assert.match(cover.font, /Segoe UI|sans-serif/, tag + '：无衬线');
    assert.ok(cover.shown && cover.inside && !cover.clipped, tag + '：书名完整地在封面里，没有被裁');
    assert.ok(cover.author && cover.authorInside, tag + '：作者在封面里');
    assert.ok(!cover.overlap, tag + '：书名和作者不叠在一起');
    assert.ok(cover.size >= 9, tag + '：字不小于 9px（' + cover.size + '）');
    assert.ok(!/[～「]/.test(cover.text), tag + '：封面上只写主标题 ' + cover.text);
  }
  assert.match(html.kumo, /^<span class="nv-spine" data-tone="[0-5]" data-initial="蜘" style="--fit:[\d.]+"><span>蜘蛛の糸<\/span><small>芥川龍之介<\/small><\/span>$/, '封面上是书名和作者');
  assert.equal(html.again, html.kumo, '同一本书每次都是同一张');
  assert.ok(new Set(html.tones).size >= 3, '一架书不是同一个颜色：' + html.tones);
  assert.match(html.classes, /^<span class="nv-spine nv-spine-lg" /, '调用处的类名保留');
  assert.equal(html.noAuthor.includes('<small>'), false, '没有作者就不留作者的位置');
  assert.match(html.collection, /<\/span>$/);
  assert.equal(html.collection.includes('<span>'), false, '合集的封面不写字（书名在卡片下面）');
  assert.match(html.escaped, /<span>&lt;b&gt;&amp;<\/span><small>&quot;<\/small>/, '书名和作者转义');
});
