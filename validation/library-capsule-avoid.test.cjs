// SPDX-License-Identifier: GPL-3.0-or-later
/* 书架 / 漫画 / 日报里的胶囊不压住阅读页自己的控件（v1.4.29 实测：漫画菜单打开后胶囊压在「全屏阅读 / 返回书籍」上，
   日报页压在今日热词的一行上）。阅读页把看得见、点得到的控件位置交给胶囊（web/lookup-host.js 的 pageControls），
   胶囊落点被占就挪到最近的空位，控件收起后回到原位（web/reader/modules/capsule.js 的 placeClear）。
   日报那一处另有原因：在书里点顶栏去日报，阅读器被停放而胶囊没有收起；现在跟着阅读器一起停放（lookupHost.suspend）。
   真实的 lookup-host.js、reader/library.html 和阅读层模块在无头 Edge 里运行，后端是替身。没装 Edge 时跳过浏览器那一项。 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { startEdge } = require('./library-views-perf.cjs');
const core = require('../web/reader/modules/capsule.js');
const WEB = path.join(__dirname, '..', 'web'), sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const hasEdge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));

test('placeClear：落点空着就不动；被占时去最近的空位；没有空位时留在原处', () => {
  const size = { w: 88, h: 32 }, screen = { w: 1600, h: 1000 }, want = { x: 1332, y: 856 };
  const hits = (p, o) => p.x < o.x + o.w && p.x + size.w > o.x && p.y < o.y + o.h && p.y + size.h > o.y;
  assert.deepEqual(core.placeClear(want, size, screen, []), want);
  assert.deepEqual(core.placeClear(want, size, screen, [{ x: 100, y: 100, w: 50, h: 50 }]), want, '别处的控件不影响');
  /* 漫画菜单：右下角一整块面板里的两个按钮 */
  const menu = [{ x: 1240, y: 830, w: 310, h: 40 }, { x: 1240, y: 870, w: 310, h: 40 }];
  const moved = core.placeClear(want, size, screen, menu);
  assert.ok(!menu.some(o => hits(moved, o)), '让开了菜单按钮');
  assert.ok(moved.x >= 10 && moved.y >= 10 && moved.x + size.w <= screen.w - 10 && moved.y + size.h <= screen.h - 10, '还在窗口里');
  assert.ok(Math.hypot(moved.x - want.x, moved.y - want.y) <= 200, '没有跑远：' + JSON.stringify(moved));
  assert.deepEqual(core.placeClear(want, size, screen, [{ x: 0, y: 0, w: 1600, h: 1000 }]), want, '整个窗口都被占：留在原处');
  /* #1792 审查：让位以后展开的那一排快捷按钮也要整个留在窗口里。800×600 的区域，把手 88×32，展开后 400 宽、把手在其中 200 处；
     挡在 x=480–620 的控件原先把把手推到 x=622，展开后右边到 822，出了窗口 */
  const small = { w: 800, h: 600 }, open = { w: 400, h: 32, ax: 200, ay: 0 }, start = core.placeOut({ x: 590, y: 500 }, size, small, open);
  const moved2 = core.placeClear(start, size, small, [{ x: 480, y: 400, w: 140, h: 200 }], open);
  assert.ok(!hits(moved2, { x: 480, y: 400, w: 140, h: 200 }), '让开了控件：' + JSON.stringify(moved2));
  assert.ok(moved2.x - open.ax >= 10 && moved2.x - open.ax + open.w <= small.w - 10, '展开后的整排还在窗口里：' + JSON.stringify(moved2));
});

const STUB = `<script>window.__TAURI_INTERNALS__={transformCallback:()=>1,invoke:async(cmd,args)=>{const r=args&&args.request||{};
 if(cmd==='service'){if(r.action==='home')return {preferences:{language:'zh',themeMode:'dark'},games:[]};if(r.action==='ui_state')return {};
  if(r.action==='reader_bootstrap')return {engines:[],native:{}};if(r.action==='reader_message')return {replies:[]};return {};}return null;}};</script>`;
/* 阅读页的替身：右下角一个菜单按钮，点它展开一块带两个按钮的菜单（漫画阅读菜单的位置），再点收起；
   另有一个铺满页面的翻页热区和一个被盖在阅读页底下的按钮，这两样都不该把胶囊挤走。 */
const PAGE = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#111}button{position:fixed}
 #turn{inset:0;opacity:0}#under{right:330px;bottom:96px;width:120px;height:40px}#cover{position:fixed;inset:0;background:#111}
 #menu{right:12px;bottom:12px;width:44px;height:44px}#panel{position:fixed;right:12px;bottom:70px;width:320px;height:120px}
 #panel button{position:static;display:block;width:100%;height:40px}</style>
 <button id="under">底下的书架</button><div id="cover"></div><button id="turn" aria-label="翻页"></button>
 <div id="main"><div id="panel" hidden><button id="full">全屏阅读</button><button id="back">返回书籍</button></div><button id="menu">菜单</button></div>
 <script>document.querySelector('#menu').onclick=()=>{const p=document.querySelector('#panel');p.hidden=!p.hidden;};</script>`;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel === '/') return res.writeHead(200, { 'content-type': TYPES['.html'] }).end(PAGE);
    const file = path.join(WEB, rel);
    if (!file.startsWith(WEB) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    let data = fs.readFileSync(file);
    if (rel === '/reader/library.html') data = Buffer.from(String(data).replace('<head>', '<head>' + STUB));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
/* 胶囊现在压住了哪些看得见的按钮 */
const COVERED = `(()=>{const c=document.querySelector('iframe.mg-lookup-host').contentWindow.__megulitCapsule.rect();
 const out=[...document.querySelectorAll('#menu,#full,#back')].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&r.left<c.x+c.w&&r.right>c.x&&r.top<c.y+c.h&&r.bottom>c.y;}).map(b=>b.textContent);
 return {covered:out,x:Math.round(c.x),y:Math.round(c.y),w:Math.round(c.w),h:Math.round(c.h)};})()`;

async function openReader(t, scale = 1) {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-capsule-avoid-'));
  const server = await serve(), cdp = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await cdp.stop(); } finally { server.close(); await sleep(300); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: scale, mobile: false });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
  await sleep(500);
  /* 和漫画阅读器一样的让位：右边 12、下边 96 */
  await cdp.evaluate(`import('/lookup-host.js').then(m=>{window.host=m;m.lookupHost.capsule(true,{right:12,bottom:96});return 1})`);
  for (let i = 0; i < 300 && !await cdp.evaluate(`!!document.querySelector('iframe.mg-lookup-host')?.contentWindow?.__megulitCapsule?.rect()`); i++) await sleep(100);
  await sleep(800);
  return cdp;
}

test('library capsule glass stays inside the visible pill, rail and dot as they move and fade', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const cdp = await openReader(t, 1.25);
  const shots = await cdp.evaluate(`(async()=>{
    const w=document.querySelector('iframe.mg-lookup-host').contentWindow,c=w.__megulitCapsule;
    const surface=w.document.querySelector('.mg-cap-s'),wrap=surface.parentElement;
    const frames=()=>new Promise(resolve=>w.requestAnimationFrame(()=>w.requestAnimationFrame(resolve)));
    const out=[];
    const read=label=>{
      const plate=document.querySelector('.mg-lookup-glass'),box=plate?.getBoundingClientRect(),r=surface.getBoundingClientRect();
      const v=surface.style.clipPath.split(' round')[0].match(/-?[\\d.]+px/g).map(parseFloat);
      const [top,right=top,bottom=top,left=right]=v;
      const visible=[r.left+left,r.top+top,r.right-right,r.bottom-bottom];
      const actual=box&&[box.left,box.top,box.right,box.bottom];
      const alpha=parseFloat(w.getComputedStyle(wrap).opacity);
      const radius=parseFloat(surface.style.clipPath.split(' round ')[1]),blurRadius=plate&&parseFloat(plate.style.borderRadius);
      out.push({label,visible,actual,radius,blurRadius,alpha,blurAlpha:plate&&Number(plate.style.opacity)});
    };
    c.hold('rest');
    for(const style of ['a','b','c']){
      c.set({style,out:{on:true,x:550,y:320}},{rebuild:true});await frames();read(style);
    }
    // The book is in the parent document. Its glass must follow the painted clip mid-transition too.
    const clock=w.gsap.globalTimeline;clock.pause();
    c.hold('open');clock.time(clock.time()+.08,false);await frames();read('opening');
    clock.time(clock.time()+1,false);await frames();read('open');
    w.gsap.set(wrap,{opacity:.45});w.__megulitGlassReport();read('fading');
    clock.resume();
    window.host.lookupHost.capsule(false);await frames();
    return {out,remaining:document.querySelectorAll('.mg-lookup-glass').length};
  })()`);
  for (const s of shots.out) {
    assert.ok(s.actual && s.actual.every((v,i)=>Math.abs(v-s.visible[i])<=1), 'blur outside the capsule: '+JSON.stringify(s));
    assert.ok(Math.abs(s.radius-s.blurRadius)<=1, 'rounded edge: '+JSON.stringify(s));
    assert.ok(Math.abs(s.alpha-s.blurAlpha)<.011, 'opacity: '+JSON.stringify(s));
  }
  assert.equal(shots.remaining, 0);
});

test('胶囊让开阅读页的菜单按钮，菜单收起后回到原位；翻页热区和被盖住的按钮不算；阅读器停放时胶囊不留在别的页面上', { skip: !hasEdge && 'Edge not installed', timeout: 120000 }, async t => {
  const cdp = await openReader(t);
  const home = await cdp.evaluate(COVERED);
  assert.deepEqual(home.covered, [], '菜单没开：原位不压任何按钮');
  assert.ok(home.x + home.w > 1400 && home.y + home.h > 850, '原位在右下角：' + JSON.stringify(home));

  await cdp.evaluate(`document.querySelector('#menu').click();1`);
  await sleep(1500);
  const open = await cdp.evaluate(COVERED);
  assert.deepEqual(open.covered, [], '菜单开着：胶囊不压「全屏阅读 / 返回书籍」');
  assert.ok(open.x !== home.x || open.y !== home.y, '胶囊挪开了');
  assert.ok(open.x >= 0 && open.y >= 0 && open.x + open.w <= 1600 && open.y + open.h <= 1000, '还在窗口里');
  assert.ok(Math.hypot(open.x - home.x, open.y - home.y) < 420, '挪到最近的空位，没有跑远：' + JSON.stringify(open));

  await cdp.evaluate(`document.querySelector('#menu').click();1`);
  await sleep(1500);
  const closed = await cdp.evaluate(COVERED);
  assert.deepEqual({ x: closed.x, y: closed.y }, { x: home.x, y: home.y }, '菜单收起：回到原位');
  const controls = await cdp.evaluate(`host.pageControls().length`);
  assert.equal(controls, 1, '只有看得见、点得到的小控件算数（菜单按钮）；翻页热区和被盖住的按钮不算');

  /* 在书里直接点顶栏去别的页面：阅读器被停放，胶囊不留在那一页上（实测留在日报页，压住今日热词）。
     停放期间日报文章开关自己的胶囊；回到书里恢复原样。base 上没有 suspend，这一步什么也不做，下面的断言失败。 */
  const VISIBLE = `document.querySelector('iframe.mg-lookup-host').contentWindow.__megulitCapsule.state().visible`;
  await cdp.evaluate(`host.lookupHost.suspend?.(true);1`);
  await sleep(600);
  assert.equal(await cdp.evaluate(VISIBLE), false, '阅读器停放后，胶囊不留在别的页面上');
  await cdp.evaluate(`host.lookupHost.capsule(true);1`);
  await sleep(600);
  assert.equal(await cdp.evaluate(VISIBLE), true, '停放期间日报文章照常显示自己的胶囊');
  await cdp.evaluate(`host.lookupHost.capsule(false);1`);
  await sleep(600);
  assert.equal(await cdp.evaluate(VISIBLE), false, '日报文章关掉，胶囊收起');
  await cdp.evaluate(`host.lookupHost.suspend(false);1`);
  await sleep(900);
  const back = await cdp.evaluate(COVERED);
  assert.equal(await cdp.evaluate(VISIBLE), true, '回到书里，胶囊回来');
  assert.deepEqual({ x: back.x, y: back.y }, { x: home.x, y: home.y }, '还在阅读器要的位置（右 12、下 96 的让位没丢）');

  /* #1792 审查：胶囊被挤到靠窗口边的空位以后，展开的快捷按钮不能伸到窗口外面。一个高高的控件压住原位的左半边（上下都要挪很远），
     最近的空位在右边，但那里展开后放不下：要选展开后整排都在可用范围里的空位 */
  await cdp.evaluate(`(()=>{const edge=document.createElement('button');edge.id='edge';edge.textContent='边上的按钮';
    edge.style.cssText='left:${home.x - 70}px;top:${home.y - 150}px;width:120px;height:240px';document.querySelector('#main').append(edge);})()`);
  await sleep(1500);
  const squeezed = await cdp.evaluate(`(()=>{const c=document.querySelector('iframe.mg-lookup-host').contentWindow.__megulitCapsule,rest=c.rect(),e=document.querySelector('#edge').getBoundingClientRect();
    c.hold('open');const open=c.rect();c.hold('');
    return {rest:[rest.x,rest.y,rest.w,rest.h].map(Math.round),open:[open.x,open.y,open.w,open.h].map(Math.round),covers:rest.x<e.right&&rest.x+rest.w>e.left&&rest.y<e.bottom&&rest.y+rest.h>e.top,limit:innerWidth-12};})()`);
  assert.equal(squeezed.covers, false, '让开了边上的按钮：' + JSON.stringify(squeezed));
  assert.ok(squeezed.open[2] > squeezed.rest[2] + 100, '量到的是展开后的整排：' + JSON.stringify(squeezed));
  assert.ok(squeezed.open[0] >= 0 && squeezed.open[0] + squeezed.open[2] <= squeezed.limit, '展开后的快捷按钮整排在可用范围里，不伸到窗口外：' + JSON.stringify(squeezed));
});
