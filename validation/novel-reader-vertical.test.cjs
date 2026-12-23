// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 本机 EPUB：设置里没有竖排，切过去也会停在章末；「字体与排版」面板是透明的，压在正文上，搜索框的字几乎看不见。
   真实的 novel-reader.js 在无头 Edge 里跑。没装 Edge 时跳过。 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');
const { openReaderFixture, waitForReader } = require('./helpers/novel-reader-test.cjs');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const web = path.join(__dirname, '..', 'web');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(f => f && fs.existsSync(f));
const html = '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/novel.css"><style>body{margin:0}#host{height:100vh}body [hidden]{display:none!important}</style><div id="host"></div><script type="module" src="/fixture.js"></script>';
const js = `import {openReader} from '/novel-reader.js';
const h=document.getElementById('host'),esc=s=>String(s??''),w=new Proxy({},{get:(_,k)=>k==='chapters'?n=>n:String(k)});
const paragraphs=Array.from({length:60},(_,i)=>'第'+i+'段。'+'吾輩は猫である。名前はまだ無い。'.repeat(8));
const api=async(action,args)=>action==='novel_detail'?{book:{languages:'ja',chapterCount:2}}:action==='novel_bookmarks'?[]:action==='novel_chapter'?{idx:args.index,paragraphs}:{};
window.mount=async()=>{await window.reader?.exit?.();window.reader=await openReader(h,{api,esc,w,id:'v',onExit:()=>h.replaceChildren()});return true;};
window.key=key=>dispatchEvent(new KeyboardEvent('keydown',{key,cancelable:true}));
window.box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};
await mount();`;

test('本机小说：竖排入口，面板不压正文', { skip: !edge && 'Edge not installed', timeout: 90000 }, async t => {
  const temp = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-vertical-'));
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(web, rel);
    if (rel === '/page.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(html); }
    if (rel === '/fixture.js') { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); return res.end(js); }
    if (!file.startsWith(web) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  const base = await listenWeb(server), browser = await startEdge(path.join(temp, 'edge'));
  t.after(async () => { try { await browser.stop(); } finally { server.close(); fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 }); } });
  await browser.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await openReaderFixture(browser, (typeof base === 'string' ? base : 'http://127.0.0.1:' + server.address().port) + '/page.html');
  await waitForReader(browser, "document.querySelector('[data-off]')&&Boolean(window.mount)");
  const js1 = code => browser.evaluate(code);

  await js1('key("a");1');
  await js1(`document.querySelector('[data-setting="typography"]').click();1`);
  await waitForReader(browser, `document.querySelector('.novel-reader').dataset.panel==='typography'&&!document.querySelector('.nr-stage').getAnimations().length&&!document.querySelector('.nr-panel').getAnimations().length`);
  const type = await js1(`(()=>{const p=document.querySelector('.nr-panel'),find=p.querySelector('.nr-type-find'),v=box('.nr-viewport');
    return {text:v.right,start:v.left,panel:box('.nr-panel').left,alpha:Number((getComputedStyle(p).backgroundColor.match(/\\/ ?([\\d.]+)\\)|, ([\\d.]+)\\)$/)||[]).slice(1).find(Boolean)??1),hint:Number(getComputedStyle(find,'::placeholder').opacity),same:getComputedStyle(find,'::placeholder').color===getComputedStyle(find).color};})()`);
  assert.ok(type.text <= type.panel, `正文让到面板左边（正文右缘 ${type.text}，面板左缘 ${type.panel}）`);
  assert.ok(type.start >= 0, '正文没被推出窗口');
  assert.ok(type.alpha >= 0.9, `面板底色够实，字透不出来（${type.alpha}）`);
  assert.ok(type.same && type.hint >= 0.6, '搜索框的提示字用正文颜色');
  await js1('key("Escape");1');
  await waitForReader(browser, `!document.querySelector('.nr-stage').style.translate`);

  await js1('key("a");1');
  assert.equal(await js1(`document.querySelectorAll('[data-setting="writing"]').length`), 2, '设置里有横排、竖排');
  await js1(`document.querySelector('[data-setting="writing"][data-value="v"]').click();1`);
  const first = () => js1(`(()=>{const p=box('[data-off]'),v=box('.nr-viewport');return p.right<=v.right+2&&p.right>v.right-120;})()`);
  await waitForReader(browser, `document.querySelector('.novel-reader').dataset.dir==='v'`);
  assert.equal(await js1(`getComputedStyle(document.querySelector('.nr-body')).writingMode`), 'vertical-rl');
  assert.ok(await first(), '切过去还在原来那一段：第一列贴着右边');
  assert.deepEqual(await js1(`['.nr-spread-choice','.nr-setting-pop-group'].map(s=>document.querySelector(s).hidden)`), [true, true], '竖排用不到的选项收起');
  await js1('key("Escape");1');
  await waitForReader(browser, `!document.querySelector('.novel-reader').dataset.panel`);
  await js1('key("ArrowLeft");1');
  await waitForReader(browser, `document.querySelector('.nr-viewport').scrollLeft < -500`);
  await js1('key("ArrowRight");1');
  await waitForReader(browser, `document.querySelector('.nr-viewport').scrollLeft > -2`);
  assert.ok(await js1(`box('.nr-viewport').right <= innerWidth - 80`), '右边留出退出和菜单按钮的位置');

  assert.ok(await js1('mount()'));
  await waitForReader(browser, "document.querySelector('[data-off]')");
  assert.equal(await js1(`document.querySelector('.novel-reader').dataset.dir`), 'v', '重新打开还是竖排');
  await js1('key("a");1');
  await js1(`document.querySelector('[data-setting="writing"][data-value="h"]').click();1`);
  await waitForReader(browser, `document.querySelector('.novel-reader').dataset.dir==='h'`);
});
