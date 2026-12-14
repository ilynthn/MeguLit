// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-14 店主：「包括书架的 只要是这样的搜索都全部做成这样 不要跳转外部浏览器也不要让用户觉得我们megulit里单开了个浏览器」。
   书架里所有打开网页的地方（网文书源的书页和站外搜索、书源站「在原站打开」、目录结果「在原站打开」、网页书源的打开和登录验证）
   都在 MeguLit 的窗口里：Edge 的 app 窗口（没有地址栏和标签栏），标题是 MeguLit 写的，配置目录在 MeguLit 的 cache 下。
   系统浏览器（explorer.exe 打开网址）一次也不出现。假 Edge 见 helpers/fake-edge.cjs，没有真程序启动。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { fakeEdge } = require('./helpers/fake-edge.cjs');

function shelf(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-pages-'));
  const { edge, spawned } = fakeEdge(t, /[\\/](services[\\/](novel|browser)|core[\\/]explorer)/);
  const { dispatch } = require('../services/novel/index.cjs');
  t.after(async () => {
    await require('../services/browser/page-window.cjs').closePages();
    fs.rmSync(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 });
  });
  const call = (action, request = {}) => dispatch({ action, ...request }, { root, db:null });
  const system = () => spawned.filter(p => p.binary !== edge).map(p => [path.basename(p.binary), ...p.args]);
  const windows = () => spawned.filter(p => p.binary === edge && !p.args.includes('--headless=new'));
  return { root, call, system, windows };
}

test('书架打开的网页（网文书页、站外搜索、书源站、目录结果）都在同一个 MeguLit 窗口里，不启动系统浏览器', async t => {
  const { root, call, system, windows } = shelf(t);
  const origin = 'https://books.example.org';
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive:true });
  fs.writeFileSync(path.join(root, 'data', 'config', 'novel-discover.json'), JSON.stringify({ origin }));

  assert.deepEqual(await call('novel_web_open', { url:'https://www.bing.com/search?q=a,b', locale:'ja' }), { opened:true });
  assert.deepEqual(await call('novel_source_open', { url:origin + '/s/key?a=b' }), { opened:true });
  assert.deepEqual(system(), [], 'the system browser was started');
  assert.deepEqual(await call('novel_page_open', { url:'https://ncode.syosetu.com/n6316bn/' }), { opened:true });
  await assert.rejects(call('novel_page_open', { url:'file:///C:/Windows/win.ini' }), /URL_NOT_ALLOWED/);
  await assert.rejects(call('novel_web_open', { url:'https://example.com/' }), /URL_NOT_ALLOWED/);

  assert.deepEqual(system(), [], 'the system browser was started');
  const [window, ...more] = windows();
  assert.equal(more.length, 0, 'one MeguLit window, the next page opens in it');
  assert.ok(window.args.some(arg => arg.startsWith('--app=')), 'no address bar, no tabs');
  assert.ok(window.args.includes('--user-data-dir=' + path.join(root, 'cache', 'novel-pages')), 'MeguLit’s own profile, not the user’s browser');
  assert.deepEqual(window.navigated, ['https://www.bing.com/search?q=a,b', origin + '/s/key?a=b', 'https://ncode.syosetu.com/n6316bn/']);
  assert.deepEqual(window.titles, ['www.bing.com · MeguLit', 'books.example.org · MeguLit', 'ncode.syosetu.com · MeguLit'].map(v => JSON.stringify(v)));
  assert.equal(window.windowState, 'normal');
});

test('网页书源「打开网站」和「登录或验证」是 MeguLit 窗口，验证时标题写「需要在 xxx 完成验证」', async t => {
  const { call, system, windows } = shelf(t);
  const { site } = await call('novel_website_sources', { operation:'save', url:'https://library.example.net/' });
  assert.deepEqual(await call('novel_website_sources', { operation:'open', id:site.id }), { opened:true });
  assert.deepEqual(system(), [], 'the system browser was started');
  const [window] = windows();
  assert.ok(window.args.some(arg => arg.startsWith('--app=')), 'no address bar, no tabs');
  assert.deepEqual(window.titles, [JSON.stringify('library.example.net · MeguLit')]);
  await call('novel_website_sources', { operation:'authenticate', id:site.id, reason:'challenge', locale:'en' });
  assert.equal(windows().length, 1, 'the same window');
  assert.deepEqual(window.titles.at(-1), JSON.stringify('Verify on library.example.net · MeguLit'));
  await call('novel_website_sources', { operation:'logout', id:site.id });
});
