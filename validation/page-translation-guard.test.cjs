'use strict';
/* 2026-11-21 (owner: 「检测有没有译文，没有就再查赶紧补上」, the page's earlier lines too): every shown page line still without its translation is
   asked again by its text at 0.6 / 1.5 / 3 s and filled in its own row (hook-reader pageTranslationFill); its room is reserved, so the
   Japanese above it does not move when it fills. Headless Edge for inject.js; hook-reader's fill is checked in its source. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
test('hook-reader fills a page row by its text and keeps it', () => {
  const s = read('web/reader/modules/hook-reader.js');
  assert.match(s, /b\.pageTranslationFill=\(text,tr\)=>\{const k=pageKey\(text\)/);
  assert.match(s, /\.megulit-page-lines \.megulit-page-tr\{display:block;min-height:/, 'the row keeps its room before it fills');
});
let chromium; try { ({ chromium } = require(process.env.MEGULIT_PLAYWRIGHT || 'H:/MeguLit-Work/pw/node_modules/playwright-core')); } catch {}
test('page lines without a translation are asked by text and filled; the Japanese does not move', { skip: !chromium && 'no playwright-core' }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage();
    await page.route('http://megulit.test/**', r => r.fulfill({ contentType: 'text/html', body: '' })); await page.goto('http://megulit.test/');
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>.megulit-page-tr{display:block;min-height:32px;font-size:20px;line-height:1.3}.sentence-window{position:fixed;left:50px;bottom:20px;width:900px}</style><body><main><div class="sentence-window"><div class="megulit-page-lines">
      <div><span class="megulit-page-char">「おかげさまで」</span><div class="megulit-page-tr"></div></div><div><span class="megulit-page-char">「で？　１人？」</span><div class="megulit-page-tr"></div></div></div><div class="sentence-text">「じゃあ、行ってみるか」</div></div></main>
      <script>window.__sent=[];window.__ans={'「おかげさまで」':'「托你的福啦」','「で？　１人？」':'「话说，你是一个人来的？」'};window.__megulitTranslateRequest=s=>{const m=JSON.parse(s);window.__sent.push(m);if(m.type==='translateGuard'&&window.__ans[m.text]){const t=m.text;setTimeout(()=>window.__megulitChinese.deliverBackfill(t,window.__ans[t],'guard'),50);}};</script></body>`);
    await page.addScriptTag({ content: read('web/reader/modules/inject.js') });
    await page.evaluate(()=>{window.__megulitChinese.localLookup=async()=>({});});
    await page.addScriptTag({content:read('web/reader/modules/selection.js')});
    await page.waitForFunction(()=>window.__sent.some(m=>m.id&&m.text));
    const evidence=await page.evaluate(async()=>{
      const b=window.__megulitChinese,req=window.__sent.findLast(m=>m.id&&m.text);
      b.deliver(req.id,'译文',false,'',{target:'zh',source:'mt',provider:'bing',cached:true});
      await b.openLocalSelection({text:req.text,start:1,end:2});
      const row=document.querySelector('.megulit-cn-output');
      const result=[row.dataset.translationSource,row.dataset.translationOrigin,row.dataset.translationProvider,document.querySelector('.megulit-selection-card small')?.textContent];
      b.closeLocalSelection();return result;
    });
    assert.deepEqual(evidence,['cache','mt','bing','本句译文来源 · 缓存 · 机器翻译 · bing']);
    /* hook-reader's fill, as on main: by text into the row */
    await page.evaluate(() => { window.__megulitChinese.pageTranslationFill = (t, tr) => { let hit = false; for (const d of document.querySelectorAll('.megulit-page-lines > div')) if (d.querySelector('.megulit-page-char').textContent === t) { d.querySelector('.megulit-page-tr').textContent = tr; hit = true; } return hit; }; });
    const tops = () => page.evaluate(() => [...document.querySelectorAll('.megulit-page-char')].map(c => Math.round(c.getBoundingClientRect().top)));
    const before = await tops(); await page.waitForTimeout(800); /* the 600 ms check fills them */
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.megulit-page-tr')].map(n => n.textContent)), ['「托你的福啦」', '「话说，你是一个人来的？」']);
    assert.deepEqual(await tops(), before, 'the Japanese does not move');
    assert.ok(await page.evaluate(() => window.__sent.some(m => m.kind === 'translationGuard' && /page/.test(m.what))), 'noted');
  } finally { await browser.close(); }
});
