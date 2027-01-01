// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 店主 12-31：顶栏的「帮助」不显眼，换成第一行文字入口最右边的「遇到问题？点这里反馈」。
   真实的 index.html 在无头 Edge 里跑三种语言、从最窄窗口到 1920：按钮在最右、比旁边显眼、点了开反馈窗口，
   学习模式开关、QQ、游戏内功能提示都在时不重叠，也不挤掉别的入口；放不下时换短写法。没装 Edge 时跳过。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');
const { openAppPage } = require('./helpers/edge-page-ready.cjs');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const MIN_WIDTH = require('../desktop/tauri.conf.json').app.windows[0].minWidth;
const WORDS = {
  zh: { full: '遇到问题？点这里反馈', short: '反馈', before: '关于', dialog: '遇到什么问题了？' },
  en: { full: 'Having trouble? Send feedback', short: 'Feedback', before: 'About', dialog: 'What went wrong?' },
  ja: { full: '困ったときはこちら', short: '困ったとき', before: 'について', dialog: 'どんな問題がありましたか？' }
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function serveWeb() {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname), file = path.resolve(WEB, name === '/' ? 'index.html' : name.replace(/^\/+/, ''));
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(fs.readFileSync(file));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
const ROW = `(()=>{const box=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};
  const util=document.querySelector('.top-tabs-util'),tabs=[...util.querySelectorAll('.top-tab')].filter(t=>t.offsetParent),style=t=>getComputedStyle(t);
  const right=['.reader-notice','.qq-titlebar','.learning-mode','.top-me','.window-actions'].map(s=>document.querySelector('.titlebar-end '+s)).filter(e=>e&&e.offsetParent&&e.offsetWidth).map(e=>({name:e.className,...box(e)})).sort((a,b)=>a.left-b.left);
  const last=tabs.at(-1),prev=tabs.at(-2);
  return {names:tabs.map(t=>t.textContent.trim()),tabs:tabs.map(box),util:box(util),overflow:util.scrollWidth-util.clientWidth,right,width:innerWidth,
    isFeedback:last.matches('[data-top-feedback]'),label:last.getAttribute('aria-label'),color:style(last).color,near:style(prev).color,weight:+style(last).fontWeight,nearWeight:+style(prev).fontWeight,size:style(last).fontSize===style(prev).fontSize};})()`;

test('顶栏「遇到问题？点这里反馈」：最右、三语、点开反馈窗口、窄窗口缩短且不重叠', { skip: !hasEdge && 'Edge not installed', timeout: 300000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-topbar-feedback-'));
  let edge; const server = await serveWeb();
  t.after(async () => { await edge?.stop(); server.close(); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} });
  edge = await startEdge(path.join(temp, 'edge'));
  for (const [locale, w] of Object.entries(WORDS)) {
    const { identifier } = await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__MEGULIT_TEST_TRANSPORT__=async(command,args)=>{if(command!=='service')return {};
      switch(args?.request?.action){case 'home':return {games:[],stats:{readingSeconds:0,words:0,lookups:0},preferences:{language:'${locale}',accent:'#ad1539'}};
      case 'preferences':return {language:'${locale}',accent:'#ad1539'};default:return {};}};` });
    await edge.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 900, deviceScaleFactor: 1, mobile: false });
    await openAppPage(edge, 'home', `http://127.0.0.1:${server.address().port}/`);
    await sleep(500);
    /* 游戏内功能未就绪的提示一起亮着：右侧控件最挤的情形 */
    await edge.evaluate("document.querySelectorAll('dialog').forEach(d=>{try{d.close()}catch{}d.remove()});window.__megulitTest.readerNotice('READER_NATIVE_MISSING',0);1");
    for (const width of [1920, 1280, 1000, 881, 720, MIN_WIDTH]) {
      const at = `${locale} ${width}px`;
      await edge.send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await sleep(350);
      const row = await edge.evaluate(ROW);
      if (process.env.SHOW_ROW) console.log(at, row.names.join(' '), 'overflow', row.overflow, 'util', row.util.right - row.util.left);
      assert.equal(row.isFeedback, true, `${at}：反馈是这一排最右边的入口：${row.names}`);
      assert.equal(row.names.at(-2), w.before, `${at}：紧跟在「关于」后面`);
      assert.ok(!row.names.some(name => /^(帮助|Help|ヘルプ)$/.test(name)), `${at}：原来的「帮助」去掉了`);
      assert.equal(row.names.length, 6, `${at}：别的入口都在：${row.names}`);
      assert.ok([w.full, w.short].includes(row.names.at(-1)), `${at}：文字 ${row.names.at(-1)}`);
      if (width >= 1280) assert.equal(row.names.at(-1), w.full, `${at}：放得下，写整句`);
      assert.equal(row.label, w.full, `${at}：读屏总是读整句`);
      assert.ok(row.color !== row.near && row.weight > row.nearWeight && row.size, `${at}：同字号，字色和字重比旁边突出`);
      assert.ok(row.overflow <= 1, `${at}：这一排放得下，没有入口被挤出去（多出 ${row.overflow}px）`);
      for (const [i, tab] of row.tabs.entries()) assert.ok(tab.left >= (i ? row.tabs[i - 1].right - 1 : 0), `${at}：入口之间不重叠`);
      assert.ok(row.right.length >= 4, `${at}：右侧控件都在：${row.right.map(r => r.name)}`);
      let edgeOf = row.tabs.at(-1).right;
      for (const box of row.right) { assert.ok(box.left >= edgeOf - 1, `${at}：${box.name} 不和左边重叠`); edgeOf = box.right; }
      assert.ok(edgeOf <= row.width + 1, `${at}：窗口按钮在窗口里`);
    }
    /* 最窄的窗口再把界面尺寸调到 1.3：放不下整句，先缩短自己 */
    await edge.send('Emulation.setDeviceMetricsOverride', { width: Math.floor(MIN_WIDTH / 1.3), height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    const tight = await edge.evaluate(ROW);
    if (process.env.SHOW_ROW) console.log(locale, 'tight', tight.names.join(' '), 'overflow', tight.overflow);
    assert.equal(tight.names.at(-1), w.short, `${locale}：放不下时用短写法`);
    await edge.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(350);
    assert.equal(await edge.evaluate("document.querySelector('[data-top-feedback]').textContent"), w.full, `${locale}：拉宽后变回整句`);
    await edge.evaluate("document.querySelector('[data-top-feedback]').click();1");
    let text = '';
    for (let i = 0; i < 40 && !text.includes(w.dialog); i++) { await sleep(150); text = await edge.evaluate("[...document.querySelectorAll('dialog[open]')].map(d=>d.textContent).join()"); }
    assert.ok(text.includes(w.dialog), `${locale}：点了打开反馈窗口`);
    await edge.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
});

/* 教程、引导和报错里让用户去点这个按钮的地方，写的就是按钮上的字 */
test('提到这个按钮的文字和按钮一致，不再让用户去找「帮助」', () => {
  for (const file of ['tutorial-catalog.js', 'onboarding-steps.js', 'downloads-panel.js', 'novel-failure.js', 'update-notice.js', 'japanese-fetch.js']) {
    const text = fs.readFileSync(path.join(WEB, file), 'utf8');
    for (const w of Object.values(WORDS)) assert.ok(text.includes(w.full), `${file}：${w.full}`);
    assert.doesNotMatch(text, /「帮助」|「ヘルプ」|\b(In|with|under|through|click|Click) Help\b/, file);
  }
  assert.match(fs.readFileSync(path.join(WEB, 'tutorial-catalog.js'), 'utf8'), /keys: '帮助 help ヘルプ/, '搜「帮助」仍能找到这篇教程');
});

/* 1.4.49 整包验收：首启弹窗、教程和几处报错还叫人去「关于」页反馈，按钮早就在顶栏了 */
test('首启弹窗、教程和报错都指向顶栏的按钮，不再让用户去「关于」页反馈', () => {
  for (const file of ['feedback-ui.js', 'guide-content.js', 'embed-status.js', 'launch-feedback.js', 'speech-settings.js', 'reader/modules/hook-panel.js']) {
    const text = fs.readFileSync(path.join(WEB, file), 'utf8');
    for (const w of Object.values(WORDS)) assert.ok(text.includes(w.full), `${file}：${w.full}`);
    assert.doesNotMatch(text, /「关于( →|」(里|页))|「(について|情報)」|「About →|(from|through|open|Open) (the )?About\b/, file);
  }
  assert.match(fs.readFileSync(path.join(WEB, '..', 'core', 'hook-control.cjs'), 'utf8'), /EMBED_FEEDBACK='[^']*「遇到问题？点这里反馈」/);
});
