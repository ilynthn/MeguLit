// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 店主：「包括书架的 只要是这样的搜索都全部做成这样 不要跳转外部浏览器也不要让用户觉得我们megulit里单开了个浏览器」，
   「做成 files-a 这种可以直接浏览文件目录的形式」。书架里的网页（原站书页、目录结果、网站本身、资料来源、中文配对来源搜索）由后台
   浏览器会话读成书架自己的界面：目录读成列表，一章读成正文段落和上一页 / 下一页；成为小说家吧的作品直接进网文阅读器；站点要人机
   验证时才说明并弹验证窗口。读这些网页时不出现任何浏览器窗口，也不启动系统浏览器。
   第一部分用真 Edge（无头）读一个本机的假书站；第二部分用假 Edge（helpers/fake-edge.cjs）看书架的动作启动了什么。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { fakeEdge } = require('./helpers/fake-edge.cjs');

const edgeBinary = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)', 'ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))]
  .find(p => p && fs.existsSync(p));

const LINE = '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。何でも薄暗いじめじめした所でニャーニャー泣いていた事だけは記憶している。';
function bookSite(t) {
  const page = (title, body) => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${title}</title></head><body>
    <header><nav><a href="/">トップ</a> <a href="/ranking">ランキング</a> <a href="/login">ログイン</a></nav></header>${body}
    <footer><a href="/about">運営</a> <a href="/terms">規約</a></footer></body></html>`;
  const chapters = Array.from({ length:8 }, (_, i) => `<li><a href="/book/7/${i + 1}.html">第${i + 1}話 ${['出会い', '雨', '約束', '夜', '手紙', '旅', '再会', '春'][i]}</a></li>`).join('');
  const server = http.createServer((req, res) => {
    const send = html => { res.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' }); res.end(html); };
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/book/7') return send(page('猫の本 - 書庫', `<h1>猫の本</h1><div class="intro"><p>名もない猫が語る、ある家の一年。</p></div>
      <div class="toc"><h2>目次</h2><ul>${chapters.slice(0, chapters.length / 2)}</ul><ul>${chapters.slice(chapters.length / 2)}</ul></div>
      <p><a href="/files/neko.epub">猫の本（EPUB）</a></p>`));
    const chapter = /^\/book\/7\/(\d)\.html$/.exec(url.pathname)?.[1];
    if (chapter) return send(page(`第${chapter}話 - 猫の本`, `<div class="side"><a href="/book/8">ほかの本</a><a href="/book/9">新着</a></div>
      <article><h1>第${chapter}話</h1><div id="novel_honbun">${Array.from({ length:6 }, (_, i) => `<p>${LINE}${i}</p>`).join('')}</div></article>
      <div class="pager"><a href="/book/7/${Number(chapter) - 1}.html">前へ</a> <a href="/book/7">目次</a> <a href="/book/7/${Number(chapter) + 1}.html">次へ</a></div>`));
    if (url.pathname === '/check') return send(`<!doctype html><title>Just a moment...</title><div id="challenge-form"></div>`);
    if (url.pathname === '/blank') return send(page('空', '<div></div>'));
    res.writeHead(404); res.end();
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => {
    t.after(() => { server.closeAllConnections(); server.close(); });
    done('http://127.0.0.1:' + server.address().port);
  }));
}

test('书架里的网页读成书架自己的界面：目录是列表，一章是正文和上下页；读的时候没有窗口', { skip:!edgeBinary }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-pages-native-')), origin = await bookSite(t);
  const pages = require('../services/novel/pages.cjs');
  const { startBrowser } = require('../services/browser/session.cjs');
  const launched = [];
  // a local page has no Cloudflare check, so the session skips reading the browser's own User-Agent (one Edge start fewer)
  const start = (binary, args, options) => { launched.push(options); return startBrowser(edgeBinary, args, { ...options, agent:'probe' }); };
  t.after(async () => { await pages.close(); fs.rmSync(root, { recursive:true, force:true, maxRetries:20, retryDelay:250 }); });
  const read = (url, extra) => pages.read(root, { url, ...extra }, { start });

  const toc = await read(origin + '/book/7');
  assert.equal(toc.kind, 'links', JSON.stringify(toc));
  assert.equal(toc.title, '猫の本');
  assert.deepEqual(toc.links.map(link => link.title).slice(0, 3), ['第1話 出会い', '第2話 雨', '第3話 約束'], 'the contents, both lists of it, not the site menu');
  assert.equal(toc.links.length, 8);
  assert.deepEqual(toc.files, [{ title:'猫の本（EPUB）', href:origin + '/files/neko.epub' }]);

  const chapter = await read(toc.links[2].href);
  assert.equal(chapter.kind, 'text');
  assert.equal(chapter.text.filter(block => block.t === 'p').length, 6);
  assert.equal(chapter.text[0].text, LINE + '0', 'the chapter’s own paragraphs, not the side links');
  assert.equal(chapter.next, origin + '/book/7/4.html');
  assert.equal(chapter.prev, origin + '/book/7/2.html');
  assert.equal(chapter.toc, origin + '/book/7');

  assert.deepEqual(await read('https://ncode.syosetu.com/n6316bn/'), { route:{ kind:'webnovel', id:'n6316bn' }, url:'https://ncode.syosetu.com/n6316bn/', site:'ncode.syosetu.com' },
    'a 小説家になろう work goes to the shelf’s web novel reader');
  assert.deepEqual(await read(origin + '/blank'), { fallback:true, url:origin + '/blank', site:'127.0.0.1' }, 'nothing to read: the caller offers the window');
  const check = await read(origin + '/check');
  assert.equal(check.auth, 'verify', 'a check that stays is said first, the window is not popped by reading');
  await assert.rejects(read('file:///C:/Windows/win.ini'), /URL_NOT_ALLOWED/);

  assert.ok(launched.length >= 1);
  assert.ok(launched.every(options => !options.visible), 'reading pages never showed a browser window');
});

function shelf(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-pages-'));
  const { edge, spawned } = fakeEdge(t, /[\\/](services[\\/](novel|browser)|core[\\/]explorer)/);
  const { dispatch } = require('../services/novel/index.cjs');
  t.after(async () => {
    await require('../services/novel/pages.cjs').close();
    fs.rmSync(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 });
  });
  const call = (action, request = {}) => dispatch({ action, ...request }, { root, db:null });
  const system = () => spawned.filter(p => p.binary !== edge).map(p => [path.basename(p.binary), ...p.args]);
  const windows = () => spawned.filter(p => p.binary === edge && !p.args.includes('--headless=new'));
  return { call, system, windows };
}

test('站点要人机验证时才弹窗口：无地址栏，标题写「需要在 xxx 完成验证」；书站不再「在原站打开」，不启动系统浏览器', async t => {
  const { call, system, windows } = shelf(t);
  assert.deepEqual(await call('novel_page_verify', { url:'https://books.example.org/book/1', locale:'zh' }), { pending:true });
  for (let i = 0; i < 50 && !windows()[0]?.titles.length; i++) await new Promise(resolve => setTimeout(resolve, 20));
  const [window] = windows();
  assert.ok(window.args.some(arg => arg.startsWith('--app=')), 'the check window has no address bar, no tabs');
  assert.deepEqual(window.titles, [JSON.stringify('需要在 books.example.org 完成验证 · MeguLit')]);
  assert.deepEqual(system(), [], 'the system browser was started');
  await assert.rejects(call('novel_source_open', { url:'https://books.example.org/' }), /UNKNOWN_ACTION/, 'the book site is read in the shelf, not opened');
});
