// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
let chromium;
try { ({ chromium } = require('./helpers/playwright.cjs')); } catch {}

test('a GPU translation scrolls below where a row fits, otherwise above, inside the client without moving Japanese', { skip: !chromium && 'no playwright-core' }, async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1150, height: 900 }, deviceScaleFactor: 1.5 });
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      .sentence-window{position:fixed;left:140px;top:400px;width:485px}
      .sentence-text{font-size:23px;line-height:58px;padding-top:12px}
      .megulit-cn-row{margin-top:12px;font-size:20px;line-height:32px}
      .megulit-cn-output{display:block}
    </style><body class="megulit-gal-bound"><div class="sentence-window megulit-hook-reader">
      <div class="sentence-text"></div><div class="megulit-cn-row"><span class="megulit-cn-output"></span></div>
    </div><script>
      window.__megulitChinese={galPreferences:()=>({translationAutoPlace:true}),galLayoutInfo:()=>({clientX:300,clientY:377,clientWidth:1280,clientHeight:720,workBottom:1350})};
      window.MeguLitProfile={get:(k,d)=>k==='placement.translationGrowsDown'?true:d};
      window.packets=[];window.__megulitTranslateRequest=s=>packets.push(JSON.parse(s));
    </script></body>`);
    await page.addScriptTag({ path: path.join(__dirname, '..', 'web', 'reader', 'modules', 'text-place.js') });
    await page.addScriptTag({ path: path.join(__dirname, '..', 'web', 'reader', 'modules', 'interaction.js') });
    await page.evaluate(() => window.__megulitChinese.textPlaceMode({ on: true }));
    const setLine = (text, y) => page.evaluate(([text, y]) => {
      document.querySelector('.sentence-text').replaceChildren(...[...text].map(c =>
        Object.assign(document.createElement('span'), { className: 'char-token', textContent: c })));
      document.querySelector('.megulit-cn-output').textContent = '';
      window.__megulitChinese.textPlace({ engine: 'gpu', text, client: [1280, 720], rects: [...text].map((_, i) => [470 + i * 28, y, 32, 32]) });
    }, [text, y]);
    const translate = text => page.evaluate(text => { document.querySelector('.megulit-cn-output').textContent = text; }, text);
    const layout = () => page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
      const row = document.querySelector('.megulit-cn-row');
      return { jp: rect('.sentence-text'), glyph: rect('.char-token'), cn: rect('.megulit-cn-output'),
        row: rect('.megulit-cn-row'), overflow: getComputedStyle(row).overflowY, offset: row.style.translate };
    });
    const clientTop = 377 / 1.5, clientBottom = (377 + 720) / 1.5;

    await setLine('どうして、私を見捨てたの？', 334);
    await translate('你为什么抛弃我？');
    const middle = await layout();
    assert.ok(middle.cn.top >= middle.jp.bottom && middle.cn.bottom < clientBottom);
    assert.equal(middle.offset, '');

    await setLine('見捨てたわけじゃない。', 656);
    const pending = await layout();
    await translate('我没有抛弃你。'.repeat(7));
    const bottom = await layout();
    assert.ok(bottom.glyph.top > middle.glyph.top + 190);
    assert.equal(bottom.glyph.top, pending.glyph.top);
    const buttons = clientBottom - 32 / 1.5 * 1.5;
    assert.ok(bottom.jp.bottom + 32 > clientBottom, 'not even one line below');
    assert.ok(bottom.row.top >= clientTop && bottom.row.bottom <= bottom.jp.top && bottom.row.height > 0, JSON.stringify(bottom));
    assert.equal(bottom.overflow, 'visible', 'the entire translation fits above');
    await translate('我没有抛弃你。'.repeat(240));
    const long = await layout();
    assert.ok(long.row.top >= clientTop && long.row.bottom <= long.jp.top && long.row.height >= 32, JSON.stringify(long));
    assert.equal(long.row.height % 32, 0, 'only whole rows above the Japanese');
    assert.equal(long.overflow, 'auto');
    assert.equal(long.glyph.top, bottom.glyph.top);

    await setLine('そういうことだ。', 190);
    await translate('就是这样。');
    const next = await layout();
    assert.equal(next.offset, '');
    assert.ok(next.cn.top >= next.jp.bottom && next.cn.bottom < clientBottom);
    await translate('就是这样。'.repeat(240));
    const longBelow = await layout();
    assert.ok(longBelow.row.top > longBelow.jp.bottom && longBelow.row.bottom <= buttons + .05, JSON.stringify(longBelow));
    assert.equal(longBelow.row.height, Math.floor((buttons - longBelow.row.top) / 32) * 32, 'all whole rows below');
    assert.equal(longBelow.overflow, 'auto');

    await setLine('もう一度、話してくれませんか。', 370);
    await translate('我没有抛弃你。'.repeat(65));
    const scroll = await layout();
    const hits = await page.evaluate(async ({ row, jp }) => {
      /* interaction.js holds a report back by three times the cost of the last one (2026-11-26 オルフレール); on a slow runner the last
         galHitRegions packet can predate this translation. Ask for the report of the layout as it is now (what the bridge does after
         a bind) and read that one: it runs in a microtask, before this await resumes. */
      window.__megulitHitRegionsRefresh(true); await null;
      const x = row.left + 20, inside = row.top + 20, outside = row.bottom + 20; /* under the scrolled room: the cut-off rest of the translation */
      const { regions } = window.packets.findLast(p => p.type === 'galHitRegions');
      const occupied = y => regions.some(r => !r.pass && x * devicePixelRatio >= r.x && x * devicePixelRatio < r.x + r.width &&
        y * devicePixelRatio >= r.y && y * devicePixelRatio < r.y + r.height);
      const wheel = y => { window.__megulitResolveWheel(1, x, y); return window.packets.at(-1).panel; };
      const beforeMenu = { pressed: occupied(inside), clipped: occupied(outside), wheelInside: wheel(inside), wheelOutside: wheel(outside) };
      const menu = document.createElement('div');
      menu.className = 'mg-select-pop';
      menu.style.cssText = `position:fixed;left:${x - 5}px;top:${outside - 5}px;width:20px;height:20px`;
      document.body.append(menu);
      return { ...beforeMenu, wheelMenu: wheel(outside) };
    }, scroll);
    /* its words take no press: that is the game's (2026-12-27); the wheel over it is */
    assert.deepEqual(hits, { pressed: false, clipped: false, wheelInside: true, wheelOutside: false, wheelMenu: true });

    /* 2026-12-06 owner (「给译文加个滚轮可以上下滚不就行了 不使用自适应的话 这全游戏通用吧」): with 译文超出窗口边缘自动缩小 off the
       translation of a line with one free row under it stays under its Japanese at the user's size and scrolls there, not above it */
    await page.evaluate(() => { document.querySelector('.mg-select-pop')?.remove(); window.__megulitChinese.galPreferences = () => ({ translationAutoShrink: false,translationAutoPlace:true }); });
    await setLine('見捨てたわけじゃない。', 520);
    await translate('我没有抛弃你。'.repeat(7));
    const off = await layout();
    assert.ok(off.row.top >= off.jp.bottom - .5, 'under its Japanese, never above: ' + JSON.stringify(off));
    assert.equal(off.overflow, 'auto');
    assert.equal(off.row.height, 32, JSON.stringify(off));
    assert.ok(off.row.bottom <= buttons + .05, 'inside the game above the button strip');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.megulit-cn-output')).fontSize), '20px', 'the user\'s size');
  } finally { await browser.close(); }
});
