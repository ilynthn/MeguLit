// SPDX-License-Identifier: GPL-3.0-or-later
// 漫画阅读器里的日中对照：书库里同一卷的日文版和汉化版（汉化版多一张制作人员页、跨页拆成两张、缺一页）
// 自动配上，逐页按画面对齐叠放；按住快捷键或长按画面显示汉化、松开回到日文；改成点按切换后翻页仍保持；
// 快捷键可以改，不能改成翻页键；没有对应页的页不乱配。页面全部是合成图（validation/helpers/synthetic-manga.cjs）。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const test = require('node:test');
const { openReaderFixture } = require('./helpers/novel-reader-test.cjs');
const { listenWeb, startEdge } = require('./library-views-perf.cjs');
const { openStore } = require('../services/store.cjs');
const { dispatch } = require('../services/novel/index.cjs');
const manga = require('./helpers/synthetic-manga.cjs');

const edge = [process.env.MEGULIT_EDGE,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].some(file => file && fs.existsSync(file));
const web = path.resolve(__dirname, '../web');
const W = 440, H = 620;

/* 日文 8 页（第 4 页是跨页）；汉化 9 页：开头制作人员页、跨页拆成右半 + 左半、缺日文第 6 页 */
function books(root) {
  const rand = manga.random(7);
  const ja = [], zh = [];
  const art = Array.from({ length: 8 }, (_, n) => manga.drawArt(500 + n, n === 3 ? W * 2 : W, H, { layout: Math.floor(rand() * 5) }));
  art.forEach((page, n) => ja.push(manga.writeText(page, 'ja', 900 + n)));
  zh.push(manga.creditsPage(77, W, H));
  art.forEach((page, n) => {
    if (n === 5) return;
    const image = manga.writeText(page, 'zh', 1900 + n);
    if (n === 3) { const [left, right] = manga.split(image); zh.push(right, left); }
    else zh.push(image);
  });
  const write = (name, pages, scan) => {
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    pages.forEach((image, n) => fs.writeFileSync(path.join(directory, String(n + 1).padStart(3, '0') + '.png'),
      manga.png(scan ? manga.rescan(image, n, { scale: 1.15 }) : image)));
    return directory;
  };
  return [write('テスト漫画 第1巻', ja, false), write('[测试汉化组] テスト漫画 第1巻 [中文]', zh, true)];
}

/* 导入两本、起服务和无头 Edge、打开日文那本；run 拿到 browser / until / shot */
async function withReader(makeBooks, { width = 1000, height = 740, settings, intercept } = {}, run) {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_WORK || os.tmpdir(), 'megulit-comic-pair-'));
  const db = openStore(root);
  const call = (action, params) => dispatch({ action, ...params }, { root, db });
  let browser, server;
  try {
    const [jaDir, zhDir] = makeBooks(root);
    const { imported } = await call('novel_import', { paths: [jaDir, zhDir] });
    const jaId = imported.find(book => !book.title.includes('中文')).id;
    server = http.createServer(async (req, res) => {
      try {
        if (req.url === '/') {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          return res.end('<link rel="stylesheet" href="/daily.css"><link rel="stylesheet" href="/novel.css"><style>#host>.nv-pdf{height:100%;width:100%}body{margin:0}body [hidden]{display:none!important}</style><div style="height:100vh" id="host"></div><script type="module" src="/fixture.mjs"></script>');
        }
        if (req.url === '/fixture.mjs') {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
          return res.end("import {openPdfReader} from '/novel-pdf-reader.js';\n" +
            "const api=async (action,args)=>{const response=await fetch('/api',{method:'POST',body:JSON.stringify({action,...args})});" +
            "if(!response.ok)throw Error(await response.text());return response.json()};" +
            'window.reader=()=>openPdfReader(document.querySelector("#host"),{api,id:' + JSON.stringify(jaId) + ',format:"comic",locale:"zh",esc:String,onExit:()=>{}});' +
            "window.key=(type,code)=>dispatchEvent(new KeyboardEvent(type,{code,key:/^Key/.test(code)?code.slice(3).toLowerCase():code,cancelable:true}));" +
            "window.view=()=>document.querySelector('.nv-pdf').dataset.pairView;" +
            "window.page=()=>document.querySelector('[data-pdf-page]').value;" +
            "window.sheet=n=>document.querySelector(`[data-pdf-sheet=\"${n}\"]`);");
        }
        if (req.url === '/api') {
          const chunks = [];
          for await (const data of req) chunks.push(data);
          const { action, ...args } = JSON.parse(Buffer.concat(chunks));
          const answer = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
          if (action === 'pack_status') return answer({ packs: [{ id: 'comic-ocr', installed: false }] });
          if (action === 'novel_comic_ocr') return answer(args.nativeOnly ? { available: true, nativeCorrections: {} } : { available: false });
          if (action === 'tokenize') return answer([]);
          if (action === 'novel_pdf_battery') return answer({ percent: 72 });
          const result = await call(action, args);
          return answer(intercept?.(action, args, result) ?? result);
        }
        const local = path.join(web, req.url);
        assert(local.startsWith(web + path.sep));
        res.setHeader('Content-Type', /\.m?js$/.test(local) ? 'text/javascript' : local.endsWith('.css') ? 'text/css' : 'application/octet-stream');
        res.end(fs.readFileSync(local));
      } catch (error) { res.statusCode = 500; res.end(error.message); }
    });
    await listenWeb(server);
    browser = await startEdge(path.join(root, 'edge'));
    await browser.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await openReaderFixture(browser, 'http://127.0.0.1:' + server.address().port, '/fixture.mjs');
    const until = async (expression, ms = 30000) => {
      const end = Date.now() + ms;
      for (;;) {
        const value = await browser.evaluate(`(()=>{try{return ${expression}}catch{return false}})()`);
        if (value) return value;
        if (Date.now() > end) throw Error('timed out: ' + expression + ' ' + await browser.evaluate(`JSON.stringify({page:page(),view:view(),sheets:[...document.querySelectorAll('[data-pdf-sheet]')].map(s=>s.dataset.pdfSheet+':'+[...s.children].map(c=>c.className+(c.dataset.pairPages||'')).join('|')),status:document.querySelector('[data-pair-status]').textContent})`));
        await new Promise(resolve => setTimeout(resolve, 60));
      }
    };
    const shot = async name => {
      if (!process.env.COMIC_PAIR_SHOTS) return;
      await new Promise(resolve => setTimeout(resolve, 500));
      const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(process.env.COMIC_PAIR_SHOTS, { recursive: true });
      fs.writeFileSync(path.join(process.env.COMIC_PAIR_SHOTS, name + '.png'), Buffer.from(data, 'base64'));
    };
    if (settings) await browser.evaluate(`localStorage.setItem('megulit-pdf-reader-settings', ${JSON.stringify(JSON.stringify(settings))});true`);
    await run({ browser, until, shot, root, jaId });
  } finally {
    await browser?.stop();
    if (server) await new Promise(resolve => server.close(resolve));
    db.close?.();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  }
}

test('日中对照：自动配对、按住/点按切换、快捷键可改、翻页保持、对不上的页不乱配', { skip: !edge && 'Edge not installed', timeout: 90000 }, () =>
  withReader(books, {}, async ({ browser, until, shot, root, jaId }) => {
    await browser.evaluate('window.reader();true');

    // 自动配对：工具栏出现「日文 / 汉化」，匹配完成后第 1 页叠着汉化第 2 页（汉化版第 1 页是制作人员页）
    await until(`!document.querySelector('.nv-pair-switch').hidden`);
    await until(`sheet(1)?.querySelector('.nv-pair-page.is-ready')`);
    assert.equal(await browser.evaluate(`sheet(1).querySelector('.nv-pair-page').dataset.pairPages`), '2');
    assert.match(await browser.evaluate(`document.querySelector('[data-pair-status]').textContent`), /自动找到：\[测试汉化组\] テスト漫画 第1巻 \[中文\]\n已匹配 7\/8 页/);
    assert.equal(await browser.evaluate('view()'), 'base', '默认显示日文');
    assert.equal(await browser.evaluate(`getComputedStyle(sheet(1).querySelector('.nv-pair-page')).opacity`), '0');
    // 叠放的汉化页和日文页同一位置、同一尺寸，并且画面对齐（扫描放大 1.15 倍、四边裁过）
    assert.equal(await browser.evaluate(`JSON.stringify(sheet(1).querySelector('canvas').getBoundingClientRect())===JSON.stringify(sheet(1).querySelector('.nv-pair-page').getBoundingClientRect())`), true);
    const aligned = await browser.evaluate(`(()=>{
      const [a,b]=sheet(1).querySelectorAll('canvas');const w=64,h=90;
      const read=c=>{const t=document.createElement('canvas');t.width=w;t.height=h;const x=t.getContext('2d');x.drawImage(c,0,0,w,h);return x.getImageData(0,0,w,h).data;};
      const da=read(a),db=read(b);let same=0,shifted=0;
      for(let y=0;y<h;y++)for(let x=0;x<w-3;x++){const i=(y*w+x)*4;same+=Math.abs(da[i]-db[i]);shifted+=Math.abs(da[i]-db[i+12]);}
      return {same:same/(w*h),shifted:shifted/(w*h)};})()`);
    assert.ok(aligned.same < aligned.shifted * .7, `对齐：${JSON.stringify(aligned)}`);
    await shot('1-japanese');

    // 按住 C 显示汉化，交叉淡入 120ms；松开回到日文
    assert.equal(await browser.evaluate(`getComputedStyle(sheet(1).querySelector('.nv-pair-page')).transitionDuration`), '0.12s');
    await browser.evaluate(`key('keydown','KeyC');true`);
    assert.equal(await browser.evaluate('view()'), 'alt');
    await until(`getComputedStyle(sheet(1).querySelector('.nv-pair-page')).opacity==='1'`);
    assert.equal(await browser.evaluate(`document.querySelector('[data-pair-show="zh"]').ariaPressed`), 'true');
    await shot('2-chinese-held');
    await browser.evaluate(`key('keyup','KeyC');true`);
    assert.equal(await browser.evaluate('view()'), 'base');

    // 长按画面显示汉化，松开回到日文，不翻页、不放大
    const center = await browser.evaluate(`(()=>{const r=document.querySelector('.nv-pdf-stage').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: center.x, y: center.y, button: 'left', clickCount: 1 });
    await until(`view()==='alt'`, 2000);
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: center.x, y: center.y, button: 'left', clickCount: 1 });
    assert.equal(await browser.evaluate('view()'), 'base');
    assert.equal(await browser.evaluate('page()'), '1');
    assert.equal(await browser.evaluate(`document.querySelector('[data-action="fit"]').textContent`), '100%');

    // 工具栏按钮
    await browser.evaluate(`document.querySelector('[data-pair-show="zh"]').click();true`);
    assert.equal(await browser.evaluate('view()'), 'alt');
    await browser.evaluate(`document.querySelector('[data-pair-show="ja"]').click();true`);
    assert.equal(await browser.evaluate('view()'), 'base');

    // 跨页：日文第 4 页对汉化第 5、6 页（右开本：第 5 页在右半）
    await browser.evaluate(`key('keydown','ArrowRight');key('keydown','ArrowRight');key('keydown','ArrowRight');true`);
    await until(`sheet(4)?.querySelector('.nv-pair-page.is-ready')`);
    assert.equal(await browser.evaluate(`sheet(4).querySelector('.nv-pair-page').dataset.pairPages`), '6,5');

    // 改成点按切换：按一下 C 保持汉化，翻页后仍是汉化；再按一下回到日文
    await browser.evaluate(`(()=>{const s=document.querySelector('[data-pair-setting="mode"]');s.value='toggle';s.dispatchEvent(new Event('change'));})();true`);
    await browser.evaluate(`key('keydown','KeyC');key('keyup','KeyC');true`);
    assert.equal(await browser.evaluate('view()'), 'alt');
    await shot('3-spread-chinese');
    await browser.evaluate(`key('keydown','KeyC');key('keyup','KeyC');true`);
    await shot('3-spread-japanese');
    await browser.evaluate(`key('keydown','KeyC');key('keyup','KeyC');true`);
    await browser.evaluate(`key('keydown','ArrowRight');true`);
    await until(`page()==='5' && sheet(5)?.querySelector('.nv-pair-page.is-ready')`);
    assert.equal(await browser.evaluate('view()'), 'alt', '翻页后保持汉化');
    assert.equal(await browser.evaluate(`sheet(5).querySelector('.nv-pair-page').dataset.pairPages`), '7');

    // 汉化版缺的那一页：不配别的页，提示没有对应页
    await browser.evaluate(`key('keydown','ArrowRight');true`);
    await until(`page()==='6' && sheet(6)?.querySelector('.nv-pair-missing')`);
    assert.equal(await browser.evaluate(`sheet(6).querySelector('.nv-pair-page')`), null);
    assert.equal(await browser.evaluate(`sheet(6).querySelector('.nv-pair-missing').textContent`), '这一页没有对应的汉化页');
    await until(`getComputedStyle(sheet(6).querySelector('.nv-pair-missing')).opacity>'0.9'`);
    await shot('4-missing-page');
    await browser.evaluate(`key('keydown','KeyC');key('keyup','KeyC');true`);
    assert.equal(await browser.evaluate('view()'), 'base');

    // 改快捷键：翻页键不收，换成 V 以后 V 生效、C 不再生效
    await browser.evaluate(`document.querySelector('[data-pair-key]').click();true`);
    assert.equal(await browser.evaluate(`document.querySelector('[data-pair-key]').textContent`), '请按一个键…');
    await browser.evaluate(`key('keydown','ArrowLeft');true`);
    assert.equal(await browser.evaluate('page()'), '6', '捕获按键时不翻页');
    assert.equal(await browser.evaluate(`document.querySelector('[data-pair-status]').textContent`), 'ArrowLeft 已用于翻页或关闭，换一个键');
    assert.equal(await browser.evaluate(`document.querySelector('[data-pair-key]').textContent`), 'C');
    await browser.evaluate(`document.querySelector('[data-pair-key]').click();key('keydown','KeyV');true`);
    assert.equal(await browser.evaluate(`document.querySelector('[data-pair-key]').textContent`), 'V');
    await browser.evaluate(`key('keydown','KeyC');key('keyup','KeyC');true`);
    assert.equal(await browser.evaluate('view()'), 'base');
    await browser.evaluate(`key('keydown','KeyV');key('keyup','KeyV');true`);
    assert.equal(await browser.evaluate('view()'), 'alt');
    assert.equal(await browser.evaluate(`JSON.parse(localStorage.getItem('megulit-comic-pair-settings')).key`), 'KeyV');

    // 「默认显示汉化」：打开后静止状态就是汉化，按住快捷键临时看日文（点按模式下按一下切回）
    await browser.evaluate(`(()=>{const s=document.querySelector('[data-pair-setting="mode"]');s.value='hold';s.dispatchEvent(new Event('change'));})();true`);
    await browser.evaluate(`(()=>{const c=document.querySelector('[data-pair-setting="translated"]');c.checked=false;c.dispatchEvent(new Event('change'));})();true`);
    assert.equal(await browser.evaluate('view()'), 'base');
    await browser.evaluate(`(()=>{const c=document.querySelector('[data-pair-setting="translated"]');c.checked=true;c.dispatchEvent(new Event('change'));})();true`);
    assert.equal(await browser.evaluate('view()'), 'alt');
    await browser.evaluate(`key('keydown','KeyV');true`);
    assert.equal(await browser.evaluate('view()'), 'base', '按住时看日文');
    await browser.evaluate(`key('keyup','KeyV');true`);
    assert.equal(await browser.evaluate('view()'), 'alt');

    // 手动指定「不对照」：工具栏按钮收起，长按恢复成放大；再选回自动
    await browser.evaluate(`(()=>{const s=document.querySelector('[data-pair-choice]');s.value='';s.dispatchEvent(new Event('change'));})();true`);
    await until(`document.querySelector('.nv-pair-switch').hidden`);
    assert.equal(await browser.evaluate('view()'), 'base');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'data', 'novel-comic-pairs.json'), 'utf8'))[jaId], { other: null });
    await browser.evaluate(`(()=>{const s=document.querySelector('[data-pair-choice]');s.value='@auto';s.dispatchEvent(new Event('change'));})();true`);
    await until(`!document.querySelector('.nv-pair-switch').hidden && sheet(6)?.querySelector('.nv-pair-missing')`);
  }));

/* 150 页的书：日文和汉化各 150 页（汉化版开头多一张制作人员页） */
function longBooks(root) {
  const rand = manga.random(9);
  const write = (name, pages) => {
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    pages.forEach((image, n) => fs.writeFileSync(path.join(directory, String(n + 1).padStart(3, '0') + '.png'), manga.png(image)));
    return directory;
  };
  const art = Array.from({ length: 150 }, (_, n) => manga.drawArt(3000 + n, 200, 280, { layout: Math.floor(rand() * 5) }));
  return [write('長いテスト漫画 第2巻', art.map((page, n) => manga.writeText(page, 'ja', 5000 + n))),
    write('[测试汉化组] 長いテスト漫画 第2巻 [中文]', [manga.creditsPage(5, 200, 280), ...art.map((page, n) => manga.writeText(page, 'zh', 7000 + n))])];
}

// CI 管家审 #2021：① 阅读器移走离屏页后，对照层还一直持有那一页的格子和 canvas，翻得越多占得越多；
// ② 连续模式一屏 7 页以上时，6 项源图缓存把还在画的页清成 0×0，drawImage 出错被当成「没有对应页」。
test('对照层：连续模式一屏 7 页以上全部画出（不把读取错误当成没有对应页）；翻 150 页后占用的格子和像素有上限', { skip: !edge && 'Edge not installed', timeout: 180000 }, () =>
  withReader(longBooks, { width: 2200, height: 640, settings: { mode: 'flow-ltr' } }, async ({ browser, until }) => {
    await browser.evaluate('window.handle=window.reader();true');
    // 先缩小到一屏 7 页以上，再等匹配结果：结果一到，屏幕上这些页同时开画（源图同时在读的页多于缓存项数）
    await until(`sheet(1)?.querySelector(':scope > canvas')`, 30000);
    for (let k = 0; k < 3; k++) await browser.evaluate(`document.querySelector('[data-action="smaller"]').click();true`);
    assert.equal(await browser.evaluate(`!!document.querySelector('.nv-pair-page')`), false, '缩小时匹配还没出结果');
    await until(`document.querySelector('.nv-pair-page.is-ready')`, 120000);
    const visible = `[...document.querySelectorAll('[data-pdf-sheet]')].filter(s=>{const r=s.getBoundingClientRect();return r.right>0&&r.left<innerWidth&&s.querySelector(':scope > canvas:not(.nv-pair-page)')})`;
    await until(`${visible}.length >= 7 && ${visible}.every(s=>s.querySelector('.nv-pair-page.is-ready'))`, 30000);
    // 按住看汉化：每一页补成全分辨率，同时在画的页超过源图缓存的项数
    await browser.evaluate(`key('keydown','KeyC');true`);
    await until(`${visible}.every(s=>s.querySelector('.nv-pair-page.is-ready[data-pair-quality="full"]'))`, 30000);
    const pages = await browser.evaluate(`${visible}.map(s=>[s.dataset.pdfSheet, s.querySelector('.nv-pair-page').dataset.pairPages, s.querySelector('.nv-pair-missing')?.textContent||''])`);
    assert.ok(pages.length >= 7, JSON.stringify(pages));
    for (const [page, paired, note] of pages) {
      assert.equal(paired, String(Number(page) + 1), `日文第 ${page} 页对汉化第 ${Number(page) + 1} 页`);
      assert.equal(note, '');
    }
    // 每一页对照 canvas 确实画上了内容（不是被清空的 0×0 或白板）
    assert.equal(await browser.evaluate(`${visible}.every(s=>{const c=s.querySelector('.nv-pair-page');if(!c.width)return false;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let dark=0;for(let i=0;i<d.length;i+=16)if(d[i]<100)dark++;return dark>50;})`), true);
    await browser.evaluate(`key('keyup','KeyC');true`);

    // 换回翻页模式，一页一页翻 150 次
    await browser.evaluate(`(()=>{const s=document.querySelector('[data-pdf-setting="mode"]');s.value='page-ltr';s.dispatchEvent(new Event('change',{bubbles:true}));s.dispatchEvent(new Event('input',{bubbles:true}));})();true`);
    await until(`!document.querySelector('.nv-pdf').dataset.pdfMode.startsWith('flow')`);
    for (let k = 0; k < 150; k++) {
      await browser.evaluate(`key('keydown', ${k < 75 ? "'ArrowRight'" : "'ArrowLeft'"});true`);
      if (k % 10 === 9) await until(`sheet(Number(page()))?.querySelector('.nv-pair-page.is-ready')`, 20000);
    }
    const stats = await browser.evaluate('handle.pairStats()');
    const onScreen = await browser.evaluate(`document.querySelectorAll('[data-pdf-sheet]').length`);
    assert.ok(stats.slots <= onScreen, `对照层只记屏幕上的页：${JSON.stringify(stats)}，屏幕上 ${onScreen} 页`);
    assert.ok(stats.sources <= 8, JSON.stringify(stats));
    assert.ok(stats.pixels <= 24_000_000 + onScreen * 4_000_000, JSON.stringify(stats));
  }));

// 自动配到远程书库（NAS 等）的书：不先整本读取，也就不会弹 HTTP 同意框；用户点「开始匹配」后才读
test('对照版本在远程书库时，点「开始匹配」之前不读它的任何一页', { skip: !edge && 'Edge not installed', timeout: 90000 }, () => {
  const reads = [];
  let zhId;
  return withReader(books, { intercept: (action, args, result) => {
    if (action === 'novel_comic_pair' && result.pair) { zhId = result.pair.id; result.pair.remote = true; }
    if (action === 'novel_picture_page' && args.id === zhId) reads.push(args.page ?? 'count');
  } }, async ({ browser, until }) => {
    await browser.evaluate('window.reader();true');
    await until(`!document.querySelector('.nv-pair-switch').hidden && sheet(1)?.querySelector('.nv-pair-missing')`);
    assert.equal(await browser.evaluate(`sheet(1).querySelector('.nv-pair-missing').textContent`), 'NAS 或网盘上的漫画，在菜单里点「开始匹配」后对照');
    assert.match(await browser.evaluate(`document.querySelector('[data-pair-status]').textContent`), /点「开始匹配」后才读取/);
    await new Promise(resolve => setTimeout(resolve, 1500));
    assert.deepEqual(reads, [], '没读远程那本');
    await browser.evaluate(`document.querySelector('[data-pair-start]').click();true`);
    await until(`sheet(1)?.querySelector('.nv-pair-page.is-ready')`);
    assert.ok(reads.length > 8, '点了以后才读');
    assert.equal(await browser.evaluate(`document.querySelector('[data-pair-start]').hidden`), true);
  });
});
