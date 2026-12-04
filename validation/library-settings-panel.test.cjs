// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架 / 漫画 / 日报里的设置面板（v1.4.29 实测）：
   1. 第一次点胶囊打开是空的。面板默认停在「校准」页，那一页在没有游戏的宿主里被收起，要点左边的「翻译」才有内容。
   2. 什么都没改，底部也一直摆着「取消修改目前的新设置」。
   真实的 library.html / index.html 和阅读层模块在无头 Edge 里运行，后端换成替身。没装 Edge 时跳过。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (/^\/reader\/(index|library)\.html$/.test(rel)) data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
/* 面板现在给用户看到的样子：停在哪一页、看得见的页签、当前页里看得见的控件数、底部有没有「取消修改」 */
const PANEL = `(()=>{const d=document.querySelector('.megulit-cn-dialog[open]');if(!d)return null;const seen=n=>n.getClientRects().length>0;
 const cancel=d.querySelector('[data-cancel]');
 return {tab:d.dataset.menuTab,tabs:[...d.querySelectorAll('.megulit-menu-tabs [data-menu-key]')].filter(seen).map(b=>b.dataset.menuKey),
  controls:[...d.querySelectorAll('.megulit-menu-content :is(input,select,textarea,button)')].filter(seen).length,cancel:!!cancel&&seen(cancel),cancelText:cancel?.textContent||''};})()`;
async function page(t, file) {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-library-panel-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/reader/${file}` });
  for (let i = 0; i < 300 && !await cdp.evaluate('window.__MEGULIT_READER_READY__===true'); i++) await sleep(100);
  assert.equal(await cdp.evaluate('window.__MEGULIT_READER_READY__===true'), true, file + ' 没有启动');
  return cdp;
}

test('书架的设置面板：第一次打开就有内容，只有书页用得上的几页，没改动时不出现「取消修改」', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const cdp = await page(t, 'library.html');
  /* 游戏里上次停在「校准」：书架不跟着它，也不改它 */
  await cdp.evaluate(`localStorage.setItem('megulit-menu-tab','calibrate');window.__megulitChinese.toggleGalMenu();1`);
  await sleep(1200);
  const first = await cdp.evaluate(PANEL);
  assert.ok(first, '面板打开了');
  assert.deepEqual(first.tabs, ['translate', 'learn', 'voice', 'misc'], '只有书页用得上的几页');
  assert.equal(first.tab, 'translate', '默认停在第一页');
  assert.ok(first.controls > 0, '第一次打开，当前页里有看得见的设置（之前是空的）');
  assert.equal(first.cancel, false, '什么都没改：底部不出现「' + first.cancelText + '」');
  /* 换到别的页再重开：记住书架自己停在哪，游戏那一份不动 */
  await cdp.evaluate(`document.querySelector('.megulit-cn-dialog [data-menu-key=voice]').click();window.__megulitChinese.toggleGalMenu();1`);
  await sleep(800);
  await cdp.evaluate(`window.__megulitChinese.toggleGalMenu();1`);
  await sleep(1200);
  const again = await cdp.evaluate(PANEL);
  assert.equal(again.tab, 'voice');
  assert.ok(again.controls > 0);
  assert.equal(await cdp.evaluate(`localStorage.getItem('megulit-menu-tab')`), 'calibrate', '游戏里的页签记忆没被书架改掉');
});

test('游戏里的 Alt+T：没改动时不出现「取消修改」，有还没保存的改动时出现，取消后收起', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const cdp = await page(t, 'index.html');
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');document.body.classList.add('megulit-gal-bound');
   b.galStatus({bound:true});b.gameStyleStatus({gameStyleState:'profile',gameStyleKey:'a'.repeat(64),gameStyleIdentity:'1|1',gameStyleEffectivePrefs:{japaneseSize:34,translationSize:30}});
   b.toggleGalMenu();return 1})()`);
  await sleep(1200);
  const clean = await cdp.evaluate(PANEL);
  assert.ok(clean.tabs.includes('calibrate') && clean.tabs.length >= 8, '游戏里各页都在：' + clean.tabs);
  assert.equal(clean.cancel, false, '没改动时不出现');
  await cdp.evaluate(`window.__megulitChinese.applyGalPreferences({japaneseSize:22,translationSize:22},{preview:true});1`);
  await sleep(600);
  const dirty = await cdp.evaluate(PANEL);
  assert.equal(dirty.cancel, true, '有还没保存的改动：可以取消');
  assert.equal(dirty.cancelText, '取消修改目前的新设置');
  await cdp.evaluate(`document.querySelector('.megulit-cn-dialog [data-cancel]').click();1`);
  await sleep(600);
  assert.equal((await cdp.evaluate(PANEL)).cancel, false, '取消后收起');
});
