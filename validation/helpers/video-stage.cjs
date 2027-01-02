// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 播放页测试共用的台子：真实的服务、播放页和阅读层在无头 Edge 里放当场生成的片子（tools/video-sample.cjs）。
   翻译走真实的 Runtime（translate_preview），只有最外面那个翻译引擎换成假的；日语分词由测试给，查词一律查得到那个字、没有释义，不去下载组件；都不连外网。 */
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { openAppPage } = require('./edge-page-ready.cjs');
const { startService, startWeb, startEdge } = require('../library-views-perf.cjs');
const { sample } = require('../../tools/video-sample.cjs');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const V = "document.querySelector('.vp-video')", LAYER = "document.querySelector('iframe.mg-lookup-host')?.contentDocument";

/* films：{ 地址: [语言, [{ start, end, text }]] }，几条字幕轨就给几个这样的；settings：{ 文件名: 内容 } 是用户已有的设置；translate(原文, 选项) 是假的翻译引擎；tokens(句子) 给分词，可以慢慢给；
   serve(req, res, 整个文件, 从哪, 到哪) 自己决定画面怎么给（慢慢给、中途断开），给了就返回 true */
async function stage({ films, settings = {}, seconds = 40, translate, tokens = () => [], serve = null }) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-video-stage-')), root = path.join(temp, 'root'); fs.mkdirSync(root);
  const made = Object.fromEntries(Object.entries(films).map(([name, given]) => { const all = Array.isArray(given[0]) ? given : [given]; return [name, sample({ seconds, tracks: [{ language: all[0][0], pitch: 400 }] }).mkv(all.map(([language, lines]) => ({ language, name: language === 'en' ? 'English' : '', lines })))]; }));
  fs.mkdirSync(path.join(root, 'data', 'config'), { recursive: true });
  for (const [name, value] of Object.entries(settings)) fs.writeFileSync(path.join(root, 'data', 'config', name), JSON.stringify(value));
  const media = http.createServer((req, res) => {
    const data = made[req.url.split('?')[0]], range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (!data) { res.writeHead(404); res.end(); return; }
    const start = range ? Number(range[1]) : 0, end = Math.min(data.length - 1, range?.[2] ? Number(range[2]) : Infinity);
    res.writeHead(range ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}) });
    if (serve?.(req, res, data, start, end)) return;
    res.end(data.subarray(start, end + 1));
  });
  await new Promise(done => media.listen(0, '127.0.0.1', done));
  const home = 'http://127.0.0.1:' + media.address().port, service = startService(root);
  const was = { ...process.env }; process.env.MEGULIT_ROOT = process.env.MEGULIT_WORK = root;
  const { Runtime } = require('../../services/runtime.cjs'), { Settings } = require('../../services/settings.cjs');
  for (const name of ['MEGULIT_ROOT', 'MEGULIT_WORK']) if (was[name] === undefined) delete process.env[name]; else process.env[name] = was[name];
  const runtime = Object.assign(Object.create(Runtime.prototype), { root, folder: new Settings(root).folder, config: () => ({}), libraryOnly: () => false, emit() {}, translator: { setKey() {}, translate } });
  runtime.local = () => ({ ensure: async () => {} });
  const ask = service.call;
  service.call = (request, ms) => request.action === 'translate_preview' ? runtime.call(request)
    : request.message?.type === 'learningRequest' && request.message.command === 'tokenize_text' ? Promise.resolve(tokens(request.message.args.text, request.message)).then(list => ({ replies: [{ method: 'learningDeliver', args: [request.message.id, list.map(one => ({ source: 'SudachiDict Full', ...one }))] }] }))
    : request.message?.type === 'learningRequest' && request.message.command === 'lookup_at_position' ? Promise.resolve({ replies: [{ method: 'learningDeliver', args: [request.message.id, { start: request.message.args.position, end: request.message.args.position + 1, surface: [...request.message.args.text][request.message.args.position], entries: [] }] }] }) : ask(request, ms);
  const page = await startWeb(service), edge = await startEdge(path.join(temp, 'edge'));
  await edge.send('Page.addScriptToEvaluateOnNewDocument', { source: `if(window!==top)window.__TAURI_INTERNALS__={transformCallback:f=>{const i=Math.floor(Math.random()*1e9);window['_'+i]=f;return i},unregisterCallback(){},invoke:async(cmd,args)=>{if(cmd!=='service')return null;const r=await fetch('/svc',{method:'POST',body:JSON.stringify(args.request)}).then(x=>x.json());if(!r.ok)throw r.error;return r.data}};` });
  await openAppPage(edge, 'home', `http://127.0.0.1:${page.address().port}/#%7B%7D`);
  async function until(js, what, ms = 20000) {
    for (let at = 0; at < ms / 100; at++) { if (await edge.evaluate(js).catch(() => false)) return; await sleep(100); }
    assert.fail(`没有等到：${what} ` + await edge.evaluate(`JSON.stringify({at:${V}?.currentTime,paused:${V}?.paused,lines:[...(${LAYER}?.querySelectorAll('.sentence-text,[data-row]')||[])].map(x=>x.textContent),offer:document.querySelector('.vp-offer:not([hidden])')?.innerText||'',note:document.querySelector('.vp-note:not([hidden])')?.innerText||''})`));
  }
  await until('!!window.__megulitTest', '页面就绪');
  await edge.evaluate("document.querySelectorAll('dialog').forEach(d=>d.remove())");
  let held = 0; /* 按着键移动时要说按着，不然浏览器当成已经松开 */
  const mouse = (type, x, y) => { if (type !== 'mouseMoved') held = type === 'mousePressed' ? 1 : 0; return edge.send('Input.dispatchMouseEvent', { type, x, y, buttons: held, ...(type === 'mouseMoved' ? { button: held ? 'left' : 'none' } : { button: 'left', clickCount: 1 }) }); };
  const click = async (x, y) => { await mouse('mouseMoved', x, y); await sleep(60); await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); };
  /* 播放页上开着的都收掉：网页、弹窗、设置面板、查词卡、播放器。前一条测试停在哪一步都一样 */
  async function clean() {
    await edge.evaluate(`(()=>{${LAYER}?.querySelector('.megulit-cn-dialog[open]')?.dispatchEvent(new Event('cancel',{cancelable:true}));document.querySelectorAll('dialog[open]').forEach(one=>one.close());document.querySelector('.vp [data-vp=close]')?.click()})()`);
    await until("!document.querySelector('.vp')", '关了');
  }
  const names = "[...document.querySelectorAll('.vp-pick .vp-item')].map(one=>one.textContent)", item = name => `[...document.querySelectorAll('.vp-menu [data-tick]')].find(one=>one.textContent===${JSON.stringify(name)})`;
  const off = menu => `(()=>{document.querySelector('.vp-row [data-vp=${menu}]').click();document.querySelectorAll('.vp-menu [data-switch][aria-checked=true]').forEach(one=>one.click())})()`, shut = "if(!document.querySelector('.vp-menu').hidden)document.querySelector('.vp-row [data-vp='+document.querySelector('.vp-menu').dataset.menu+']').click()";
  return {
    edge, service, until, clean,
    /* 每条测试从这里开始：重新打开这部片子，开关都关着，画面上从上到下正好是 rows 这几行，停在 at 那一刻 */
    async ready(name, { rows = ['日语', '中文'], at = 5.5 } = {}) {
      await clean(); await edge.send('Emulation.clearDeviceMetricsOverride'); await this.open(name); await until(`!!${LAYER}?.querySelector('.megulit-hook-reader')`, '字幕层');
      await edge.evaluate(off('speed')); await edge.evaluate(shut); await edge.evaluate(off('subtitles'));
      if ((await edge.evaluate(names)).join() !== rows.join()) {
        const [first, ...rest] = rows, tick = async (one, on) => { await edge.evaluate(`${item(one)}.click()`); await until(`${names}.includes(${JSON.stringify(one)})===${on}`, (on ? '勾上 ' : '勾掉 ') + one); };
        if (!(await edge.evaluate(names)).includes(first)) await tick(first, true);
        for (const one of (await edge.evaluate(names)).filter(one => one !== first)) await tick(one, false);
        for (const one of rest) await tick(one, true);
      }
      await edge.evaluate(shut); await mouse('mouseMoved', 400, 200);
      await edge.evaluate(`(async()=>{const v=${V};v.pause();v.currentTime=${at};await new Promise(done=>v.addEventListener('seeked',done,{once:true}))})()`);
      await until(`[...${LAYER}.querySelectorAll('.sentence-text,[data-row]')].filter(one=>one.textContent.trim()&&one.getBoundingClientRect().height).length===${rows.length}`, '每一行都在');
      await sleep(200);
    }, mouse, click, sleep, evaluate: js => edge.evaluate(js),
    /* 只贴链接，不等它放起来 */
    async enter(name) {
      await edge.evaluate("window.__megulitTest.navigate('video')"); await until("!!document.querySelector('.vh-paste input')", '入口页');
      /* 真的点一下：没有用户操作过的页面，浏览器不让自动放 */
      const at = await edge.evaluate("(()=>{const b=document.querySelector('.vh-paste input').getBoundingClientRect();return {x:b.x+40,y:b.y+b.height/2}})()"); await click(at.x, at.y);
      await edge.evaluate(`(()=>{const i=document.querySelector('.vh-paste input'),d=new DataTransfer();d.setData('text',${JSON.stringify(home + name)});i.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})()`);
    },
    /* 接着上次的地方开时，还没放起来就已经停在那一刻了：要等它真的在放 */
    async open(name) {
      await this.enter(name); await until(`${V}?.currentTime>0.3&&!${V}.paused`, '放起来');
    },
    /* 字幕那一层里某一行真正画字用的字体（浏览器自己报的） */
    async fontOf(css) {
      await edge.send('DOM.enable'); await edge.send('CSS.enable'); await edge.send('DOM.getDocument', { depth: 0 });
      const { result } = await edge.send('Runtime.evaluate', { expression: `${LAYER}.querySelector(${JSON.stringify(css)})` });
      const { nodeId } = await edge.send('DOM.requestNode', { objectId: result.objectId }), { fonts } = await edge.send('CSS.getPlatformFontsForNode', { nodeId });
      return fonts.sort((a, b) => b.glyphCount - a.glyphCount)[0]?.familyName || '';
    },
    async close() { await edge.evaluate("document.querySelector('[data-vp=close]').click()"); await until("!document.querySelector('.vp')", '关了'); },
    async stop() { await edge.stop(); page.close(); media.closeAllConnections(); media.close(); await service.stop().catch(() => {}); await sleep(300); try { fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch {} }
  };
}
module.exports = { stage, hasEdge, sleep, V, LAYER };
