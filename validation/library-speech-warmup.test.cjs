// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架 / 漫画 / 日报里第一次查词朗读一直显示「合成读音中… 22 秒」（v1.4.29 实测）。
   不是卡住：语音引擎这时才冷启动（启动、加载 BERT 和话者模型要二三十秒），计时是在照常走的。
   游戏里绑定游戏时就把引擎和话者备好了，书架没有这一步。现在打开阅读页就做同样的预热：
   页面（web/reader/library-bootstrap.js）→ 文库作用域（services/library-reader.cjs）→ core/services.cjs 的 warmSpeech。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

test('预热：引擎起来以后把设置里的话者模型也载入，和绑定游戏时走同一段', async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-reading-warm-'));
  fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const calls = [];
  const fetcher = async (url, options = {}) => {
    const route = String(url).replace('http://127.0.0.1:10101', '');
    calls.push((options.method || 'GET') + ' ' + route);
    if (route === '/speakers') return { ok: true, json: async () => [{ name: 'まお', styles: [{ id: 7, name: 'ノーマル' }, { id: 9, name: 'おちつき' }] }] };
    return { ok: true, json: async () => ({}) };
  };
  const { Services } = require('../core/services.cjs');
  const services = new Services(root, { fetch: fetcher, spawn: () => { throw Error('引擎已经在跑，不该再启动一个'); }, portOpen: async () => true });
  await services.warmSpeech({ aivisUrl: 'http://127.0.0.1:10101', aivisGpu: true, aivisSpeaker: 9 }, 'reading');
  assert.deepEqual(calls, ['GET /version', 'GET /speakers', 'POST /initialize_speaker?speaker=9&skip_reinit=true']);
  assert.match(fs.readFileSync(path.join(root, 'logs', 'speech-engine.log'), 'utf8'), /reading speech warmup[\s\S]*reading speech model ready/);
  assert.deepEqual(services.cachedSpeakers().map(speaker => speaker.name), ['まお'], '话者列表顺便记下，缓存读音不用等引擎');
});

test('文库作用域：阅读页打开的消息触发预热，不等它，也不把失败报给页面', async t => {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-reading-open-'));
  fs.mkdirSync(path.join(dir, 'data', 'config'), { recursive: true });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const warmed = [];
  const runtime = { root: dir, folder: path.join(dir, 'data', 'config'), libraryOnly: () => true, emit() {}, learning: () => ({ status: () => ({}) }),
    config: () => ({ aivisSpeaker: 9 }),
    services: () => ({ warmSpeech: (config, who) => { warmed.push([config.aivisSpeaker, who]); return Promise.reject(Error('SPEECH_ENGINE_MISSING')); } }) };
  const { LibraryReader } = require('../services/library-reader.cjs');
  const host = new LibraryReader(runtime);
  assert.deepEqual(await host.message({ type: 'readingOpened' }), { replies: [] });
  assert.deepEqual(warmed, [[9, 'reading']], '打开阅读页：按设置里的话者预热一次');
  await sleep(20);
});

const STUB = `<script>window.sent=[];window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message'){window.sent.push(r.scope+':'+r.message.type);return {replies:[]};}return {};}return null;}};</script>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };

test('阅读页一打开（胶囊出现）就请服务预热语音，同一次阅读只请一次', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-reading-warm-page-'));
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (rel === '/reader/library.html') data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/reader/library.html` });
  /* CI 2026-12-14 (#2312, shard 2): the test polled the ready flag 300 times and then used the page anyway; on a busy runner the
     page was not ready by then and the next evaluate failed with "__megulitLibraryHost is not defined", which said nothing about
     why. It now waits for the page's own signal (library-bootstrap.js sets the flag after the host is in place, or records why
     it failed in __megulitLibraryError), bounded only by the test's timeout. */
  for (;;) {
    const state = await cdp.evaluate(`({ ready: window.__MEGULIT_READER_READY__ === true, error: window.__megulitLibraryError || '' })`);
    if (state.error) assert.fail('library.html did not start: ' + state.error);
    if (state.ready) break;
    await sleep(100);
  }
  const opened = () => cdp.evaluate(`sent.filter(type=>type==='library:readingOpened').length`);
  assert.equal(await opened(), 0, '还没打开阅读页：不预热');
  await cdp.evaluate(`__megulitLibraryHost.capsule(true,{right:12,bottom:96});1`);
  await sleep(300);
  assert.equal(await opened(), 1, '阅读页打开：请服务预热语音');
  await cdp.evaluate(`__megulitLibraryHost.capsule(true,{right:72,bottom:12});1`);
  await sleep(300);
  assert.equal(await opened(), 1, '同一次阅读里只是换了让位：不重复请求');
  await cdp.evaluate(`__megulitLibraryHost.capsule(false);__megulitLibraryHost.capsule(true);1`);
  await sleep(300);
  assert.equal(await opened(), 2, '关了再开一本：再请一次（引擎可能已经被游戏退出时收掉）');
});
