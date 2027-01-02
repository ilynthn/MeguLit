// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { startEdge } = require('./library-views-perf.cjs');

const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sheets = ['app.css', 'controls.css', 'reception.css', 'grimoire.css', 'grimoire-controls.css', 'detail.css', 'unify.css', 'judge-r2.css', 'controls-b-tokens.css', 'controls-b.css', 'select-blueprint.css', 'novel.css'];
const assets = new Set([...sheets, 'novel-online.js', 'detail-head.js', 'difficulty.js', 'library-art.js', 'novel-page-view.js', 'novel-pairing.js', 'book-search.js', 'game-reception.js', 'synopsis-view.js', 'select-control.js']);
const html = `<!doctype html><html lang="zh-CN" data-theme="black"><meta charset="utf-8">
${sheets.map(file => `<link rel="stylesheet" href="/${file}">`).join('')}
<style>body{padding:28px} .nv-detail{max-width:480px}.detail-main{min-width:0}</style>
<main class="main novel-page"><div class="nv-detail"><aside class="nv-detail-side detail-main"></aside></div></main>
<script type="module">
  import { bindNovelOnline } from '/novel-online.js';
  const book = { id:'fixture', onlineSources:{ ndl:{ title:'海辺の図書館', summary:'海辺の小さな図書館をめぐる物語。', author:'高橋' } },
    onlineLookup:{ sources:{ bangumi:{status:'failed'}, ndl:{status:'matched'} } } };
  book.localInfo = { title:'海辺の図書館', isbn:'9784094531640', author:'高橋' };
  const douban = { recordId:'98', title:'海辺の図書館', score:null, votes:0, url:'https://book.douban.com/subject/98/',
    localized:{ title:'海边的图书馆', isbn:'9787530683859', publisher:'中文译本出版社', summary:'在海边图书馆发生的故事。', url:'https://book.douban.com/subject/99/' } };
  const comic = { recordId:'31415', title:'海边的图书馆', reviewCount:6, scope:'work', url:'https://manga.bilibili.com/m/detail/mc31415' };
  const openlibrary = { recordId:'OL10W', title:'海辺の図書館', url:'https://openlibrary.org/works/OL10W' };
  const matched = { ...book, onlineSources:{ ...book.onlineSources, douban, openlibrary }, online:{ subjectId:2229, title:'海辺の図書館', score:8, votes:25 },
    onlineLookup:{ sources:{ bangumi:{status:'matched'}, ndl:{status:'matched'} } } };
  window.bangumiCalls=[];
  let reviews = 0;
  const api = async (action, args) => {
    window.bangumiCalls.push([action,args]);
    if (action === 'novel_community_score') {
      const records = {
        syosetu: { recordId:'n1000a', title:'海辺の図書館', score:8.6, votes:90, scale:10, bookmarks:42, reviewCount:7, scope:'work' },
        bookmeter: { recordId:'120', title:'海辺の図書館', score:79, registrations:53, scale:100, reviewCount:8 },
        anilist: { recordId:'850', title:'海辺の図書館', score:84, votes:123, scale:100, scope:'work' },
        myanimelist: { recordId:'203', title:'海辺の図書館', score:8.1, votes:61, scale:10, scope:'work' }
      };
      return records[args.provider];
    }
    if (action === 'reviews_translate') return { texts:['读到最后才明白她为什么一直留着那张借书证'], engine:'machine' };
    if (action === 'novel_online_bangumi_retry') return { matched:true };
    if (action === 'novel_detail') return { book: matched };
    if (action === 'novel_online_save') {
      matched.onlineSources['bilibili-manga'] = comic;
      return { online:comic };
    }
    if (action === 'novel_online_reviews') {
      if (args.provider === 'syosetu') return { items:[{ id:'syosetu-1', author:'読者', text:'最後まで読んで、あの貸出カードを取っておいた理由がわかりました' }],
        matched:'海辺の図書館', sample:true, total:1, page:1, pages:1, available:true };
      if (args.provider) return {items:[{id:args.provider,author:'读者',date:'2025-06-15',likes:0,rating:{value:4,scale:5},
        text:args.provider === 'douban' ? '豆瓣书评。' + '对人物在故事里的选择写得很细致，值得重读。'.repeat(17) : '漫画点评'}],total:args.provider === 'douban' ? 13 : 1,page:1,pages:1,
        available:true,matched:args.provider === 'douban' ? douban.title : comic.title,url:args.provider === 'douban' ? douban.url : comic.url};
      if (++reviews === 1) throw Error('REVIEW_HTTP_502');
      return {items:[{id:'1',text:'もう一度読みたい。'}],total:1,page:1,pages:1,available:true};
    }
    return {};
  };
  bindNovelOnline(document.querySelector('.nv-detail'), { book, api, esc:String, locale:'zh', isCurrent:()=>true });
  window.fixtureReady=true;
</script>`;

test('书架可主动重试 Bangumi，短评按需加载且失败后能重试', { skip: !edge && 'Edge not installed', timeout: 180000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-bangumi-ui-'));
  const server = http.createServer((request, response) => {
    if (request.url === '/') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    const file = request.url.slice(1);
    if (!assets.has(file)) return response.writeHead(404).end();
    response.writeHead(200, { 'Content-Type': file.endsWith('.css') ? 'text/css' : 'text/javascript; charset=utf-8' });
    fs.createReadStream(path.join(__dirname, '../web', file)).pipe(response);
  });
  let browser;
  t.after(async () => {
    server.close();
    try { await browser?.stop(); }
    finally { await fs.promises.rm(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await startEdge(path.join(temp, 'browser'));
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 680, deviceScaleFactor: 1, mobile: false });
  /* 2026-12-13 (CI of #2227: 「Expected visible state: window.fixtureReady」) the page's twelve style sheets and its modules took
     longer than the 2 s that visible() looks for on a busy runner. The fixture's script runs before the page's load event, so the
     test waits for that event, as long as it takes, and the fixture must be ready then. */
  const loaded = new Promise(resolve => browser.on('Page.loadEventFired', resolve));
  await browser.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  async function visible(expression) {
    for (let i = 0; i < 70; i++) {
      if (await browser.evaluate(`Boolean(${expression})`).catch(() => false)) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.fail('Expected visible state: ' + expression);
  }
  await loaded;
  assert.equal(await browser.evaluate('window.fixtureReady === true'), true, 'the fixture page ran its script');
  if (process.env.MEGULIT_BANGUMI_SCREENSHOT) {
    const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.MEGULIT_BANGUMI_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  assert.equal(await browser.evaluate('document.querySelector(".synopsis-content").textContent.includes("図書館")'), true);
  const retry = 'document.querySelector("[data-nv-bangumi-retry]")';
  assert.equal(await browser.evaluate(`Boolean(${retry})`), true, 'failed metadata has a user-triggered retry');
  await browser.evaluate(`${retry}.click()`);
  await visible('document.querySelector("button[data-nv-source*=bgm]")');
  assert.deepEqual(await browser.evaluate('bangumiCalls.filter(([name])=>name.startsWith("novel_online"))'),
    [['novel_online_bangumi_retry', { id: 'fixture' }]], 'metadata recovery does not fetch reviews automatically');
  await browser.evaluate('document.querySelector("[data-review-platform=bangumi]").click()');
  await visible('document.querySelector("[data-review-retry]")');
  await browser.evaluate('document.querySelector("[data-review-retry]").click()');
  await visible('document.querySelector(".review-list")?.textContent.includes("もう一度読みたい")');
  const douban = 'document.querySelector("[data-review-platform=douban]")';
  await visible(douban + '?.textContent.includes("暂无总评")');
  assert.equal(await browser.evaluate('document.querySelector(".synopsis-content").textContent.includes("在海边图书馆发生的故事")'), true);
  assert.equal(await browser.evaluate('document.querySelector(".detail-aside").textContent.includes("9784094531640")'), true, 'ISBN 收在右侧资料栏的「更多资料」里');
  assert.equal(await browser.evaluate('document.querySelector(".nv-detail-side").textContent.includes("中文译本出版社")'), false);
  await browser.evaluate(douban + '.click()');
  await visible('document.querySelector(".review-list")?.textContent.includes("豆瓣书评")');
  assert.equal(await browser.evaluate('bangumiCalls.at(-1)[1].provider'), 'douban');
  await visible(douban + '.textContent.includes("13 条短评")');
  assert.equal(await browser.evaluate(douban + '.textContent.includes("0 人评价")'), false);
  await visible('document.querySelector(".review-body .is-clamped") && !document.querySelector("[data-expand]").hidden');
  const settings = 'document.querySelector("[data-review-options]")';
  assert.equal(await browser.evaluate(settings + '.getAttribute("aria-expanded")'), 'false');
  assert.equal(await browser.evaluate('document.querySelector(".rv-controls").getClientRects().length'), 0);
  if (process.env.MEGULIT_BOOK_REVIEW_SCREENSHOT) {
    await browser.evaluate('document.querySelector(".book-reception").scrollIntoView({block:"start"})');
    await browser.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.MEGULIT_BOOK_REVIEW_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  await browser.evaluate('document.querySelector(".nv-detail").style.width = "320px"');
  await browser.evaluate(settings + '.click()');
  await visible(settings + '.getAttribute("aria-expanded")==="true" && document.querySelector("[data-review-settings]").getClientRects().length');
  await visible('document.querySelectorAll(".rv-controls .select-trigger").length === 4');
  const layout = await browser.evaluate(`(() => {
    const controls = document.querySelector('.rv-controls');
    const inside = document.querySelector('.review-drawer-inner').getBoundingClientRect();
    const panel = controls.getBoundingClientRect();
    const toggle = document.querySelector('[data-review-options]').getBoundingClientRect();
    const widgets = [...controls.querySelectorAll('.select-trigger,.review-auto')].map(element => element.getBoundingClientRect());
    return {
      withinPanel: widgets.every(rect => rect.width > 0 && rect.left >= inside.left - 1 && rect.right <= inside.right + 1),
      noHorizontalScroll: controls.scrollWidth <= controls.clientWidth + 1,
      belowToggle: panel.top >= toggle.bottom - 1 && panel.top - toggle.bottom < 20
    };
  })()`);
  assert.deepEqual(layout, { withinPanel: true, noHorizontalScroll: true, belowToggle: true });
  if (process.env.MEGULIT_BOOK_REVIEW_SETTINGS_SCREENSHOT) {
    await browser.evaluate('document.querySelector(".review-toolbar").scrollIntoView({block:"center"})');
    const shot = await browser.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.env.MEGULIT_BOOK_REVIEW_SETTINGS_SCREENSHOT, Buffer.from(shot.data, 'base64'));
  }
  await browser.evaluate('document.querySelector(".review-size .select-trigger").scrollIntoView({block:"center",behavior:"instant"})');
  await browser.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const options = await browser.evaluate(`(() => {
    document.querySelector('.review-size .select-trigger').click();
    return [...document.querySelectorAll('.select-popup [role="option"]')].map(button => button.textContent.trim());
  })()`);
  assert(options.includes('20 条'), 'the page-size dropdown opens inside the expanded settings');
  await browser.evaluate(`document.querySelector('.select-popup [aria-label="20 条"]').click()`);
  await visible('bangumiCalls.some(([name,args])=>name==="novel_online_reviews" && args.provider==="douban" && args.size===20)');
  await visible(settings + '.getAttribute("aria-expanded")==="true" && document.querySelector(".review-size .select-trigger")?.textContent.includes("20")');
  await browser.evaluate(settings + '.click()');
  assert.equal(await browser.evaluate('document.querySelector("[data-review-settings]").hidden'), true);
  await browser.evaluate('document.querySelector("[data-expand]").click()');
  await visible('!document.querySelector(".review-body .is-clamped")');
  const manga = 'document.querySelector("[data-review-platform=bilibili-manga]")';
  assert.equal(await browser.evaluate(`Boolean(${manga})`), false, '没收录的哔哩哔哩漫画不在评分条里占位');
  await browser.evaluate(`(() => {
    const form = document.querySelector('[data-nv-manga-link]');
    form.parentElement.open = true;
    form.querySelector('input').value = 'https://manga.bilibili.com/detail/mc31415';
    form.requestSubmit();
  })()`);
  await visible(manga + '?.textContent.includes("公开点评 6 条")');
  await browser.evaluate(manga + '.click()');
  await visible('document.querySelector(".review-list")?.textContent.includes("漫画点评")');
  assert.equal(await browser.evaluate('bangumiCalls.at(-1)[1].provider'), 'bilibili-manga');
  const openlibrary = 'document.querySelector("[data-review-platform=openlibrary]")';
  await visible(openlibrary + '?.textContent.includes("暂无评分")');
  await browser.evaluate(openlibrary + '.click()');
  assert.equal(await browser.evaluate('bangumiCalls.at(-1)[1].url'), 'https://openlibrary.org/works/OL10W');
  await browser.evaluate('document.querySelector("[data-review-platform=syosetu]").click()');
  const japanese = 'document.querySelector("[data-book-region=ja]")';
  await visible(japanese + '?.querySelector(".review-item [lang=ja]")');
  assert.match(await browser.evaluate(japanese + '.textContent'), /53 人登记/);
  assert.match(await browser.evaluate('document.querySelector("[data-book-region=en]").textContent'), /MyAnimeList.*AniList/);
  await browser.evaluate(japanese + '.querySelector("[data-review-translate]").click()');
  await visible(japanese + '.querySelector(".review-body > p")?.textContent.includes("借书证")');
  assert.equal(await browser.evaluate('bangumiCalls.find(([name])=>name==="reviews_translate")[1].target'), 'zh-CN');
  if (process.env.MEGULIT_WORLD_REVIEW_SCREENSHOT) {
    await browser.send('Emulation.setDeviceMetricsOverride', { width:720, height:1000, deviceScaleFactor:1, mobile:false });
    await browser.evaluate('document.querySelector(".nv-detail").style.cssText="width:640px;max-width:100%"');
    await browser.evaluate('document.querySelector(".book-reception").scrollIntoView({block:"start",behavior:"instant"})');
    const shot = await browser.send('Page.captureScreenshot', { format:'png' });
    fs.writeFileSync(process.env.MEGULIT_WORLD_REVIEW_SCREENSHOT, Buffer.from(shot.data,'base64'));
  }
});
