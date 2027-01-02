/* CHAOS;CHILD acceptance (2026-11-20): two-row box lines stay above the game's button strip; a centred line re-measures its middle while typing; a cleared page hides the placed line */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const {openAppPage} = require('./helpers/edge-page-ready.cjs'), {launch, findBrowser} = require('../services/cardinal/cdp.cjs'), {startWeb} = require('./library-views-perf.cjs'), Profiles = require('../core/profiles/index.cjs');
const src = fs.readFileSync(path.join(__dirname, '../web/reader/modules/text-place.js'), 'utf8');
test('box line: Japanese-only fitting is separate from translation overflow, with an 80% translation floor', () => {
  assert.match(src, /uiLimit = cy0 \+ chc - glyph \* 2/);
  assert.match(src, /set\(sentence, 'line-height', closeRows\(sentence\)\)/); /* rows close up, never under 1.45 and never so far the furigana sits on the row above */
  assert.match(src, /Math\.max\(1\.45, Math\.round\(\(1 \+ rs \+ \.12\)/);
  assert.match(src, /\.megulit-anchor-window\.megulit-game-rows \.sentence-text\{white-space:nowrap!important\}/, 'a line on the game rows breaks only where the game did');
  assert.match(src, /Math\.ceil\(base \* \.8\)/);
  assert.match(src, /!anchor\.center && tr && tr\.height/);
});
test('centred line keeps only its top while typing', () => { assert.match(src, /anchor\.center && Number\.isFinite\(center\) && anchorLine === lineKey[^\n]*a = \[projected && Math\.abs\(center - anchor\[0\]\) <= Math\.max\(6, size \* \.6\) \? anchor\[0\] : center, anchor\[1\]\]/); });
test('page redrawn as plain text on clear hides the placed line', () => {
  assert.match(src, /vis\.length > cur\.length && vis\.endsWith\(cur\)\) \{ document\.body\.classList\.add\('megulit-place-gone'\)/);
  assert.match(src, /body\.megulit-place-gone \.sentence-window\.megulit-hook-reader \*\{opacity:0!important;visibility:hidden!important\}/);
});
test('the whole page arriving unplaced (earlier lines + the placed one) also hides it', () => { assert.match(src, /nt\.length > cur\.length && nt\.endsWith\(cur\)/); });

/* what is seen: the translation right under a two-row line, as many whole rows as there are over the game's buttons, the arrow for the rest */
test('box line near the strip kept for the buttons: the translation under it, whole rows only', {skip: !findBrowser() && 'no browser'}, async () => {
  const web = await startWeb({call() {}}), browser = await launch({viewport: {width: 1600, height: 900}});
  try {
    const {page} = browser, profile = Profiles.profileFor({engine: 'ciel', exe: 'C:\\g\\a.exe', title: 'x'}), zh = '“听了学长的演奏，我肯定什么话都说不出来，所以请再为我弹一次吧，就这一次，拜托了。再弹一次，好吗，学长？”';
    profile.placement = {...profile.placement, translationAboveFirst: false};
    await page.addInitScript(() => { window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => args?.request?.action === 'home' ? {preferences: {language: 'zh', themeMode: 'dark'}, games: []} : args?.request?.action === 'reader_bootstrap' ? {engines: [], native: {}} : {replies: []}}; });
    for (const [y, rows, arrow] of [[500, 2, false], [700, 1, true]]) {
      await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
      const seen = await page.evaluate(async ([profile, zh, y]) => {
        const b = window.__megulitChinese, wait = ms => new Promise(r => setTimeout(r, ms));
        window.MeguLitProfile = {data: profile, get: (key, or) => key.split('.').reduce((v, k) => v?.[k], profile) ?? or}; window.__megulitMode.set('translation');
        b.galLayout({readerX: 300, readerY: y, readerWidth: 960, readerHeight: 200, clientX: 0, clientY: 0, clientWidth: 1600, clientHeight: 900});
        b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
        b.applyGalPreferences({japaneseSize: 24, translationSize: 24, sizeSource: 'user', autoScale: true, translationAutoShrink: false, translationAutoPlace: false, furigana: false, typewriter: false, display: 'bilingual', x: 18.75, y: y / 9, width: 60, height: 22, paddingX: 0, paddingY: 0, translationWidth: 60}, {persist: false});
        b.galStatus({hookActive: true, dialogVisible: true, hookSequence: 1, hookSourceOrigin: 'live', hookSource: '「先輩の演奏を聞いたら、\nきっと何も言えなくなる。」'});
        const out = () => document.querySelector('.megulit-hook-reader .megulit-cn-output');
        for (let i = 0; i < 100 && out()?.textContent !== zh; i++) { if (b.current && document.querySelector('.megulit-hook-reader .char-token')) b.deliverBackfill(b.current, zh, 'better', {source: 'machine', target: 'zh'}); await wait(50); }
        await document.fonts.ready; await wait(500);
        const cn = out(), row = cn.closest('.megulit-cn-row'), clip = [row, cn].filter(n => getComputedStyle(n).overflowY !== 'visible').map(n => n.getBoundingClientRect()), size = parseFloat(getComputedStyle(cn).fontSize), mids = new Set();
        const walk = document.createTreeWalker(cn, NodeFilter.SHOW_TEXT);
        for (let n; n = walk.nextNode();) for (let i = 0; i < n.data.length; i++) { const q = document.createRange(); q.setStart(n, i); q.setEnd(n, i + 1); const r = q.getBoundingClientRect(), mid = (r.top + r.bottom) / 2; if (r.width && clip.every(c => mid + size * .45 <= c.bottom + 1 && mid - size * .45 >= c.top - 1)) mids.add(Math.round(mid)); }
        const jp = Math.max(...[...document.querySelectorAll('.megulit-hook-reader .sentence-text .char-token')].map(n => { const r = n.getBoundingClientRect(); return (r.top + r.bottom + parseFloat(getComputedStyle(n).fontSize)) / 2; }));
        return {under: Math.min(...mids) - size / 2 - jp, size, rows: mids.size, foot: Math.max(...mids) + size / 2, arrow: [row, cn].some(n => { const s = getComputedStyle(n, '::after'); return s.content !== 'none' && s.display !== 'none'; })};
      }, [profile, zh, y]), say = JSON.stringify({y, ...seen});
      assert.ok(seen.under >= -1 && seen.under <= seen.size, 'right under the line ' + say); assert.equal(seen.rows, rows, say); assert.equal(seen.arrow, arrow, say); assert.ok(seen.foot <= 900, say);
    }
  } finally { await browser.close(); await new Promise(r => web.close(r)); }
});
