// SPDX-License-Identifier: GPL-3.0-or-later
/* 设置 → 游戏中 → 游戏内面板 的实时预览就是游戏里的面板（店主 2026-12-08：「这都是假的啊 我要真实的 这和我们的 Alt+T、log、
   点读窗口完全不一样」）。预览页 web/reader/panel-preview.html 和游戏阅读层 reader/index.html 加载同一份模块、同一套样式表；
   这里防止两边以后又分叉：
   1. 预览页的模块清单、样式表和游戏阅读层是同一份，设置页不再画示意图；
   2. 同样的设置、同样的数据，预览页和游戏阅读层画出的 Alt+T 菜单、对话记录、点读框结构和样式一致；
   3. 预览不出这一页：Tauri 在场（__TAURI_INTERNALS__ 不可改写）时也没有一个请求到原生，存储也不落进真正的 localStorage。
   真实页面在无头 Edge 里运行；没装 Edge 时 2、3 跳过。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const WEB = path.join(__dirname, '..', 'web'), READER = path.join(WEB, 'reader'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const read = file => fs.readFileSync(file, 'utf8');
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const W = 1120, H = 630;
const PANELS = { surfaces: { menu: 'image', log: 'glass', card: 'plain' }, panels: { menu: { alpha: 70, radius: 30, border: 40 }, log: { alpha: 40, radius: 24, border: 30, glassBlur: 12 }, card: { alpha: 90, radius: 6, border: 0 } } };

test('the preview page loads the game reader\'s own modules and stylesheets; Settings draws no panel of its own', () => {
  const preview = read(path.join(READER, 'panel-preview.js'));
  for (const host of ['bootstrap.js', 'library-bootstrap.js', 'panel-preview.js'])
    assert.match(read(path.join(READER, host)), /import \{modules\} from '\.\/module-list\.js'/, host + ' loads the shared module list');
  assert.match(preview, /for\(const name of modules\)/, 'every module of the list is loaded');
  const sheets = file => [...read(path.join(READER, file)).matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]);
  assert.deepEqual(sheets('panel-preview.html').filter(s => s !== 'panel-preview.css'), sheets('index.html'), 'the same stylesheets as the game reader, in the same order');
  const settings = read(path.join(WEB, 'settings-preview.js'));
  assert.match(settings, /src="reader\/panel-preview\.html"/, 'the settings preview shows the preview page');
  assert.doesNotMatch(settings, /MeguPanelLook\??\.thumb|pl-panel|pl-scene/, 'no hand-drawn panel in the settings preview');
});

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp' };
function serve(inject) {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(WEB, rel);
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (inject[rel]) data = Buffer.from(String(data).replace('<head>', '<head><script>' + inject[rel]() + '</script>'));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
async function browser(t, inject = {}) {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-panel-preview-'));
  const server = await serve(inject), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  return { cdp, base: `http://127.0.0.1:${server.address().port}` };
}
async function until(cdp, expression, what, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await cdp.evaluate(expression).catch(() => false)) return; await sleep(100); }
  assert.fail(what + ' did not happen: ' + await cdp.evaluate('document.querySelector("#reader-status")?.textContent||""').catch(() => ''));
}
const PANEL = '.megulit-cn-dialog[open],.megulit-backlog[data-open],body>.megulit-selection-card';
/* what the player sees of the open panel: its box, its look, and the classes of everything in it (text and inline geometry aside) */
const DESCRIBE = `(()=>{const p=document.querySelector('${PANEL}');if(!p)return null;const r=p.getBoundingClientRect(),cs=getComputedStyle(p),bg=p.querySelector(':scope>.megulit-menu-bg');
 const skeleton=n=>n.tagName.toLowerCase()+(n.classList.length?'.'+[...n.classList].sort().join('.'):'')+(n.children.length?'('+[...n.children].map(skeleton).join(',')+')':'');
 return JSON.stringify({rect:[r.left,r.top,r.width,r.height].map(Math.round),radius:cs.borderTopLeftRadius,border:cs.borderTopColor,font:cs.fontFamily,
  bg:bg&&getComputedStyle(bg).backgroundColor,surface:document.documentElement.dataset,skeleton:skeleton(p),text:p.innerText.replace(/\\d+\\/\\d+ \\d+:\\d+/g,'').slice(0,400)});})()`;

test('the preview page and the game reader draw the same Alt+T menu, dialogue log and lookup card', { skip: !hasEdge && 'Edge not installed', timeout: 240000 }, async t => {
  let session = '', word = '';
  const { cdp, base } = await browser(t, { '/reader/index.html': () => `(function(){const WORD=${word};const state=${JSON.stringify({ 'megulit-menu-tab': 'translate', 'megulit-onboarding-done': '1', 'megulit-menu-background': JSON.stringify(PANELS) })};
    state['megulit-backlog-session']=${JSON.stringify(session)};localStorage.clear();for(const k in state)localStorage.setItem(k,state[k]);
    window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};if(cmd!=='service')return null;
     if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return state;if(r.action==='reader_bootstrap')return {engines:[],native:{}};
     if(r.action==='reader_message'){const m=r.message||{};
      if(m.type==='v4'){const v=m.action==='backgroundGet'?(m.args&&m.args.slot==='game'?{image:''}:{image:'${base}/assets/default-background-dark.webp',builtIn:true}):m.action==='word'?{surface:WORD.surface,reading:WORD.morphology.reading,pitch:[0],pitchSource:'UniDic'}:{};return {replies:[{method:'v4Deliver',args:[m.id,v,'']}]};}
      if(m.type==='learningRequest')return {replies:[{method:'learningDeliver',args:[m.id,WORD]}]};
      if(m.type==='lookupTranslate')return {replies:[{method:'lookupDeliver',args:[m.id,{text:'',provider:''}]}]};return {replies:[]};}
     return {};}};})();` });
  /* the settings preview page */
  await cdp.send('Page.navigate', { url: base + '/reader/panel-preview.html' });
  await until(cdp, 'window.__megulitPanelPreview?.ready===true', 'the preview page');
  await cdp.evaluate(`window.__megulitPanelPreview.apply({scene:{home:'${base}/assets/default-background-dark.webp'},panels:${JSON.stringify(PANELS)}})`);
  session = await cdp.evaluate(`localStorage.getItem('megulit-backlog-session')`);
  word = /const WORD=(\{[\s\S]*?\]\}\]\});/.exec(read(path.join(READER, 'panel-preview.js')))[1];
  const preview = {};
  for (const kind of ['menu', 'log', 'card']) { await cdp.evaluate(`window.__megulitPanelPreview.show('${kind}')`); await sleep(1200); preview[kind] = JSON.parse(await cdp.evaluate(DESCRIBE)); }
  /* the game reader, given the same values and lines */
  await cdp.send('Page.navigate', { url: base + '/reader/index.html' });
  await until(cdp, 'window.__MEGULIT_READER_READY__===true', 'the game reader');
  await cdp.evaluate(`(()=>{const b=window.__megulitChinese;window.__megulitMode.set('translation');b.galStatus({bound:true,interfaceMode:'translation'});document.body.classList.add('megulit-gal-bound');
   b.galLayout({clientX:0,clientY:0,clientWidth:innerWidth,clientHeight:innerHeight,surfaceWidth:innerWidth,surfaceHeight:innerHeight});
   const s=document.createElement('style');s.textContent='#mg-cap,#mg-menu-tour,.megulit-tip,.megulit-learning-notice{display:none!important}';document.head.append(s);return 1;})()`);
  await sleep(800);
  const game = {}, b = 'window.__megulitChinese';
  await cdp.evaluate(`${b}.toggleGalMenu()`); await sleep(1200); game.menu = JSON.parse(await cdp.evaluate(DESCRIBE)); await cdp.evaluate(`${b}.toggleGalMenu()`); await sleep(400);
  await cdp.evaluate(`${b}.openBacklog()`); await sleep(1200); game.log = JSON.parse(await cdp.evaluate(DESCRIBE)); await cdp.evaluate(`${b}.closeBacklog()`); await sleep(400);
  await cdp.evaluate(`(()=>{const w=innerWidth,h=innerHeight;${b}.lookupAt({text:'黒より黒く、闇より暗き漆黒に、我が深紅の混淆を望みたもう',position:11,rects:[{left:w*.42,top:h*.70,right:w*.42+64,bottom:h*.70+36,width:64,height:36}]});return 1})()`);
  await sleep(1200); game.card = JSON.parse(await cdp.evaluate(DESCRIBE));
  for (const kind of ['menu', 'log', 'card']) {
    assert.ok(game[kind] && preview[kind], kind + ' opened in both pages');
    assert.deepEqual(preview[kind], game[kind], kind + ': the preview is the game\'s panel');
  }
  /* the settings reach the panels: each its own corners and surface */
  assert.deepEqual([preview.menu.radius, preview.log.radius, preview.card.radius], ['30px', '24px', '6px']);
  assert.deepEqual([preview.menu.surface.megulitMenuSurface, preview.menu.surface.megulitLogSurface, preview.menu.surface.megulitCardSurface], ['image', 'glass', 'plain']);
  assert.match(preview.menu.skeleton, /megulit-menu-tabs/, 'the real category bar');
  assert.match(preview.log.text, /我が名はめぐみん/);assert.match(preview.card.text, /漆黒/);
});

test('the preview reaches no native command and keeps its storage to itself, even with Tauri present', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  /* like Tauri: __TAURI_INTERNALS__ is not writable and invoke posts to http://ipc.localhost, falling back to window.ipc */
  const tauri = `(function(){window.__ipcSeen=[];Object.defineProperty(window,'__TAURI_INTERNALS__',{value:{}});const i=window.__TAURI_INTERNALS__;let next=1;const cb=new Map();
   Object.defineProperty(i,'transformCallback',{value:fn=>{const id=next++;cb.set(id,fn);return id;}});Object.defineProperty(i,'unregisterCallback',{value:id=>cb.delete(id)});
   Object.defineProperty(i,'runCallback',{value:(id,v)=>cb.get(id)?.(v)});Object.defineProperty(i,'convertFileSrc',{value:(p,s)=>'http://'+s+'.localhost/'+encodeURIComponent(p)});
   Object.defineProperty(i,'invoke',{value:(cmd,args={})=>fetch(i.convertFileSrc(cmd,'ipc'),{method:'POST',body:JSON.stringify(args)}).then(r=>r.json())});
   window.ipc={postMessage:m=>window.__ipcSeen.push(m)};localStorage.setItem('megulit-menu-tab','calibrate');})();`;
  const { cdp, base } = await browser(t, { '/reader/panel-preview.html': () => tauri });
  const sent = [];
  await cdp.send('Network.enable');
  cdp.on('Network.requestWillBeSent', e => { if (/ipc\.localhost/.test(e.request.url)) sent.push(e.request.url); });
  await cdp.send('Page.navigate', { url: base + '/reader/panel-preview.html' });
  await until(cdp, 'window.__megulitPanelPreview?.ready===true', 'the preview page');
  await cdp.evaluate(`window.__megulitPanelPreview.apply({scene:{home:'${base}/assets/default-background-dark.webp'},panels:${JSON.stringify(PANELS)}})`);
  for (const kind of ['menu', 'log', 'card']) { await cdp.evaluate(`window.__megulitPanelPreview.show('${kind}')`); await sleep(1000); }
  const out = JSON.parse(await cdp.evaluate(`JSON.stringify({card:!!document.querySelector('body>.megulit-selection-card .megulit-word-heading'),ipc:window.__ipcSeen.length,
   own:window.localStorage.getItem('megulit-menu-tab'),real:window.localStorage instanceof Storage})`));
  /* the real storage still holds what the page found there; the preview's own writes stayed in its copy */
  const real = await cdp.evaluate(`(()=>{const f=document.createElement('iframe');f.src='about:blank';document.body.append(f);const v=f.contentWindow.localStorage.getItem('megulit-menu-tab');const s=f.contentWindow.localStorage.getItem('megulit-backlog-session');f.remove();return JSON.stringify({v,s});})()`);
  assert.ok(out.card, 'the preview still works through its own answers');
  assert.equal(out.ipc, 0, 'nothing posted through window.ipc');
  assert.equal(out.real, false, 'the page uses its own storage');
  assert.deepEqual(JSON.parse(real), { v: 'calibrate', s: null }, 'the real storage is untouched');
  assert.equal(out.own, 'translate', 'the preview keeps its own page choice');
  assert.deepEqual(sent, [], 'no request to ipc.localhost left the page');
});
