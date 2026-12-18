// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 详情页回想和分支图（web/detail-story.js）：
   - 分支图拖右边加宽：和库左栏同一套无极拖动（web/pane-resize.js），跟手不吸附，松手记住，方向键微调；
   - 回想的 CG 大小有滑块连续调，一行放几张、每页几张跟着变，调完记住；
   - 右键已解锁的 CG 有「制卡」，点了打开卡片墙的制卡流程，直接到这张 CG 的取景。
   在无头 Edge 里挂真实的 detail-story.js / card-maker.js，服务端用假的 api（作品和图片是虚构的，不联网）。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { startEdge, png } = require('./library-views-perf.cjs');

const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const WEB = path.join(__dirname, '..', 'web');
const PICTURE = 'data:image/png;base64,' + png(64, 36, [180, 120, 90], [40, 30, 60]).toString('base64');

/* 假的服务：40 个已解锁的回想场景（同一组），一张两个节点的分支图，制卡那边这部作品能用的图片就是这些 CG */
const HARNESS = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="library-manage.css">
<body style="margin:0;background:#111;color:#eee"><main class="main" style="display:block;height:100vh;overflow:auto"><div class="game-detail-content" id="t" style="width:min(1352px,100%);margin-inline:auto"></div>
<div class="lm-main" id="pane" style="display:none;width:1200px;margin-left:600px;overflow:auto"><div class="game-detail-content" id="t2" style="width:min(1352px,100%);margin-inline:auto"></div></div></main>
<script type="module">
import {mountStory} from './detail-story.js';
const picture = ${JSON.stringify(PICTURE)};
const groups = Array.from({length: 40}, (_, i) => ({id: 'g' + i, state: 'done', label: 'Scene ' + i, items: [{id: 'i' + i}]}));
const replies = {
  story_list: () => ({status: 'ready', revision: 'r1', groups, endings: [], next: null, cgUnlocked: 40, cgTotal: 40, endingDone: 0, endingTotal: 0, remaining: null, choiceWalked: 1, choiceTotal: 1}),
  story_image: r => ({status: 'ready', src: picture, w: 64, h: 36, card: 'save:cg' + r.id}),
  story_graph: () => ({status: 'ready', revision: 'r1', chapter: 'c1', chapters: [{id: 'c1', position: 1, label: '一'}], routeAvailable: false,
    nodes: [{id: 'a', kind: 'scene', state: 'done', label: 'A'}, {id: 'b', kind: 'ending', state: 'done', label: 'B'}], edges: [{from: 'a', to: 'b', state: 'done'}]}),
  cards_games: () => [{gameId: 'g1', title: '霧の館', cover: '', unlockedCount: 40}],
  cards_unlocked: () => groups.map(g => ({id: 'save:cg' + g.items[0].id, kind: 'cg', source: 'save', src: picture, w: 64, h: 36})),
  cards_pending: () => ({pending: 0, total: 40}),
  cards_image: r => ({id: r.sourceId || r.id, src: picture, w: 64, h: 36})
};
window.calls = [];
const api = async (action, extra) => { window.calls.push(action); return replies[action](extra || {}); };
const esc = value => String(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
let dispose = null;
window.mount = (mode, id = 't') => { dispose?.(); document.getElementById('pane').style.display = id === 't2' ? 'block' : 'none'; const box = document.getElementById(id); box.replaceChildren(); dispose = mountStory(box, {api, gameId: 'g1', locale: 'zh', esc, mode, state: {}}); return true; };
window.ready = true;
</script>`;

function serve() {
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/' || url === '/harness.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(HARNESS); return; }
    const file = path.join(WEB, path.normalize(url).replace(/^([/\\])+/, ''));
    if (!file.startsWith(WEB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function openHarness(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-detail-story-tools-'));
  const server = await serve();
  const edge = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { await edge.stop(); server.close(); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  /* 回想只在窗口有焦点时读图（detail-story.js 的 active()），无头 Edge 要开焦点模拟 */
  await edge.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await edge.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/harness.html` });
  const until = async (js, what, tries = 80) => {
    for (let i = 0; i < tries; i++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(150); }
    assert.fail('没有等到：' + what);
  };
  await until('window.ready === true', '测试页面');
  const mouse = (type, x, y, button = 'left', buttons = 1) => edge.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: 1 });
  const key = async name => {
    const codes = { ArrowLeft: 37, ArrowRight: 39 };
    await edge.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: codes[name] });
    await edge.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: codes[name] });
  };
  return { edge, until, mouse, key };
}

test('详情页分支图拖右边加宽：跟手不吸附，居中向两边长，松手记住，重开还是这个宽度，方向键 8px', { skip: !hasEdge && 'Edge not installed', timeout: 90000 }, async t => {
  const { edge, until, mouse, key } = await openHarness(t);
  await edge.evaluate("localStorage.removeItem('megulit-story-map-width');mount('graph')");
  await until("!!document.querySelector('.story-map-shell')", '分支图');
  const width = "Math.round(document.querySelector('.story-map-shell').getBoundingClientRect().width)";
  const start = await edge.evaluate(width);
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('#t h1, #t h2, #t h3')].map(h => h.textContent.trim()).filter(text => text === '分支图')"), [], '分支图标签下不再重复「分支图」标题');
  assert.ok(Math.abs(start - 1352) <= 2, `没拖过时和详情内容一样宽（${start}px）`);
  await until("!!document.querySelector('.story-map-shell .story-resize[role=separator]')", '分支图右边的拖动条', 10);
  const [x, y] = await edge.evaluate("(() => { const r = document.querySelector('.story-resize').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()");
  await mouse('mouseMoved', x, y, 'none', 0);
  await mouse('mousePressed', x, y);
  for (const dx of [10, 37, 60, 83]) await mouse('mouseMoved', x + dx, y);
  await until(`${width} === ${start + 83 * 2}`, '拖动中跟着指针，两边各长出拖动的距离');
  await mouse('mouseReleased', x + 83, y, 'left', 0);
  assert.equal(await edge.evaluate(width), start + 166);
  assert.equal(await edge.evaluate("localStorage.getItem('megulit-story-map-width')"), String(start + 166), '松手记住');
  const left = await edge.evaluate("document.querySelector('.story-map-shell').getBoundingClientRect().left");
  assert.ok(Math.abs(left - (1920 - start - 166) / 2) <= 1, `加宽后仍然居中（左边 ${left}）`);
  await edge.evaluate("mount('graph')");
  await until("!!document.querySelector('.story-map-shell .story-resize')", '重开的分支图');
  assert.equal(await edge.evaluate(width), start + 166, '重开还是这个宽度');
  await edge.evaluate("document.querySelector('.story-resize').focus();1");
  await key('ArrowLeft');
  assert.equal(await edge.evaluate(width), start + 158, '方向键一次 8px');
  /* 在库右栏（.lm-main）里打开：记住的宽度比右栏宽时收到右栏两边各留 24px，不盖到左栏上 */
  await edge.evaluate("mount('graph', 't2')");
  await until("!!document.querySelector('#t2 .story-map-shell .story-resize')", '库右栏里的分支图');
  const inPane = await edge.evaluate("(() => { const r = document.querySelector('#t2 .story-map-shell').getBoundingClientRect(), p = document.getElementById('pane').getBoundingClientRect(); const pane = document.getElementById('pane'); return [Math.round(r.width) === pane.clientWidth - 48, Math.round(r.left - p.left), Math.round(p.left + pane.clientWidth - r.right)]; })()");
  assert.deepEqual(inPane, [true, 24, 24], '收进右栏（滚动条以内两边各留 24px）');
});

test('回想的 CG 大小：滑块连续调缩略图，一行和每页的张数跟着变，调完记住', { skip: !hasEdge && 'Edge not installed', timeout: 90000 }, async t => {
  const { edge, until } = await openHarness(t);
  await edge.evaluate("localStorage.removeItem('megulit-story-cg-size');mount('memories')");
  await until("document.querySelectorAll('.story-scene').length > 0", '回想格子');
  const shown = "document.querySelectorAll('.story-scene').length";
  const columns = "getComputedStyle(document.querySelector('.story-grid')).gridTemplateColumns.split(' ').length";
  assert.deepEqual(await edge.evaluate("[...document.querySelectorAll('#t h1, #t h2, #t h3')].map(h => h.textContent.trim()).filter(text => text === '回想')"), [], '回想标签下不再重复「回想」标题');
  assert.equal(await edge.evaluate(columns), 7, '默认一行 7 张（和原来一样）');
  assert.equal(await edge.evaluate(shown), 21, '默认每页三行');
  await until("!!document.querySelector('.story-heading .story-size input[type=range]')", 'CG 大小滑块', 10);
  /* 拖动中：只换缩略图大小 */
  await edge.evaluate("(() => { const input = document.querySelector('.story-size input'); input.value = 248; input.dispatchEvent(new Event('input', {bubbles: true})); return true; })()");
  assert.equal(await edge.evaluate(columns), 5, '调大后一行 5 张');
  const art = await edge.evaluate("Math.round(document.querySelector('.story-scene .story-art').getBoundingClientRect().width)");
  assert.ok(art >= 248 && art < 270, `缩略图跟着变大（${art}px）`);
  /* 松手：每页还是三行 */
  await edge.evaluate("document.querySelector('.story-size input').dispatchEvent(new Event('change', {bubbles: true}));1");
  assert.equal(await edge.evaluate(shown), 15, '每页张数跟着变成 5 × 3');
  assert.equal(await edge.evaluate("localStorage.getItem('megulit-story-cg-size')"), '248', '按 4px 记住');
  await edge.evaluate("mount('memories')");
  await until(`${shown} > 0`, '重开的回想');
  assert.equal(await edge.evaluate(shown), 15, '重开还是这个大小');
  assert.equal(await edge.evaluate("document.querySelector('.story-size input').value"), '248');
});

test('右键已解锁的 CG 有「制卡」，点了打开制卡流程并直接到这张 CG 的取景', { skip: !hasEdge && 'Edge not installed', timeout: 90000 }, async t => {
  const { edge, until, mouse } = await openHarness(t);
  await edge.evaluate("mount('memories')");
  await until("!!document.querySelector('.story-scene[data-scene=g3] .story-art img')", '第 4 个场景的缩略图');
  const [x, y] = await edge.evaluate("(() => { const r = document.querySelector('.story-scene[data-scene=g3] .story-art').getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()");
  await mouse('mouseMoved', x, y, 'none', 0);
  await mouse('mousePressed', x, y, 'right', 2);
  await mouse('mouseReleased', x, y, 'right', 0);
  await until("!!document.querySelector('.lm-menu [data-menu=card]')", '右键菜单', 20);
  assert.equal(await edge.evaluate("document.querySelector('.lm-menu [data-menu=card]').textContent.trim()"), '制卡');
  await edge.evaluate("document.querySelector('.lm-menu [data-menu=card]').click();1");
  await until("!!document.querySelector('.cm-root .cm-view .cm-pic')", '制卡流程的取景', 60);
  assert.equal(await edge.evaluate("document.querySelector('.cm-root .cm-cgs .cm-cg.is-picked').dataset.id"), 'save:cgi3', '选好的就是右键的那张');
  assert.equal(await edge.evaluate("document.querySelector('.cm-root .cm-view .cm-pic').src.startsWith('data:image/png')"), true);
  assert.deepEqual(await edge.evaluate("window.calls.filter(action => ['cards_create', 'cards_insert'].includes(action))"), [], '只打开制卡流程，不替用户做卡');
});
