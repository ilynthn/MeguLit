// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-02 (upgrade review of 1.4.49): a calibrated game (CHAOS;CHILD seed, no uncalibrated keys) whose lines come from the GPU layer
   (engine:'gpu') keeps the reader's own row pitch: the game's (placement.gameRowPitch) is for games nobody calibrated. */
const ROOT = require('node:path').join(__dirname, '..');
const test = require('node:test'), assert = require('node:assert/strict');
const {openAppPage} = require(ROOT + '/validation/helpers/edge-page-ready.cjs');
const {launch, findBrowser} = require(ROOT + '/services/cardinal/cdp.cjs');
const {startWeb} = require(ROOT + '/validation/library-views-perf.cjs');
const Profiles = require(ROOT + '/core/profiles/index.cjs');
const calibrated = Profiles.profileFor({engine: 'mages', exe: 'C:\\g\\Game.exe', title: 'CHAOS;CHILD', exeSha256: '51aeae59786ed60a519411e035b324bbc10f1bd49490a607fab69a3741133bd4'});
const prefs = {japaneseSize: 34, translationSize: 30, sizeSource: 'user', lineHeight: null, gap: -2, autoScale: true, x: 22.03125, y: 72.96, width: 60, height: 24,
  typewriter: false, furigana: true, rubyScale: .55, rubyOffsetY: 3, translationBlur: false, translationAutoShrink: false, translationAutoPlace: false};
const layout = {readerX: 256, readerY: 504, readerWidth: 768, readerHeight: 173, clientX: 0, clientY: 0, clientWidth: 1280, clientHeight: 720, workBottom: 720};

async function reader(t) {
  const web = await startWeb({call() {}}); t.after(() => new Promise(r => web.close(r)));
  const browser = await launch({viewport: {width: 1920, height: 1080}}); t.after(() => browser.close());
  const {page} = browser;
  await page.addInitScript(() => { window.errors = []; addEventListener('error', e => window.errors.push(String(e.error)));
    window.__TAURI_INTERNALS__ = {transformCallback: () => 1, invoke: async (cmd, args) => { const r = args?.request || {};
      if (cmd === 'service' && r.action === 'home') return {preferences: {language: 'zh', themeMode: 'dark'}, games: []};
      if (cmd === 'service' && r.action === 'reader_bootstrap') return {engines: [], native: {}};
      /* readings: every kanji gets a two-kana reading, so the rows carry furigana */
      if (cmd === 'tokenize_text') { const text = args?.text || ''; return [...text].map((c, i) => ({surface: c, reading: /[一-鿿]/.test(c) ? 'かな' : c, start: i, end: i + 1, pos: '名詞'})); }
      return {replies: []}; }}; });
  await openAppPage(page, 'reader', 'http://127.0.0.1:' + web.address().port + '/reader/index.html');
  await page.evaluate(([data, layout, prefs]) => { const b = window.__megulitChinese;
    window.MeguLitProfile = {data, get: (key, fallback) => key.split('.').reduce((v, k) => v?.[k], data) ?? fallback};
    window.__megulitMode.set('translation'); b.galLayout(layout); b.galStatus({bound: true, hookActive: true, dialogVisible: true, interfaceMode: 'translation'});
    b.applyGalPreferences(prefs, {persist: false});
    const kata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)), words = [['科学者','かがくしゃ'],['実験','じっけん'],['結果','けっか'],['報告書','ほうこくしょ'],['纏','まと'],['提出','ていしゅつ'],['彼女','かのじょ'],['静','しず'],['頷','うなず'],['今日','きょう'],['晴','は']];
    b.localTokenize = async text => { const out = []; for (let i = 0; i < text.length;) { const hit = words.find(([w]) => text.startsWith(w, i)); if (hit) { out.push({surface: hit[0], reading: kata(hit[1]), pos: '名詞', source: 'SudachiDict Full'}); i += hit[0].length; continue; } const c = text[i++]; out.push({surface: c, reading: /[ぁ-ヿ]/.test(c) ? kata(c) : '', pos: '助詞', source: 'SudachiDict Full'}); } return out; };
  }, [calibrated, layout, prefs]);
  let seq = 10;
  const show = async ([jp, zh]) => {
    await page.evaluate(([s, n]) => window.__megulitChinese.galStatus({hookActive: true, dialogVisible: true, hookSequence: n, hookSourceOrigin: 'live', hookSource: s}), [jp, ++seq]);
    await page.waitForFunction(text => window.__megulitChinese.current === text && document.querySelector('.megulit-hook-reader .char-token'), jp);
    await page.evaluate(([jp, zh]) => window.__megulitChinese.deliverBackfill(jp, zh, 'better', {source: 'machine', target: 'zh'}), [jp, zh]);
    await page.waitForFunction(zh => document.querySelector('.megulit-hook-reader .megulit-cn-output')?.textContent === zh, zh);
  };
  const place = (text, rects) => page.evaluate(([text, rects]) => { const b = window.__megulitChinese; b.textPlaceMode({on: true}); b.textPlaceAnchor(true); b.textPlace({text, engine: 'gpu', client: [1280, 720], rects}); }, [text, rects]);
  const look = () => page.evaluate(async () => { await document.fonts.ready; for (let i = 0; i < 6; i++) await new Promise(r => requestAnimationFrame(r));
    const s = document.querySelector('.megulit-hook-reader .sentence-text:not(.megulit-old-line)'), rows = [];
    for (const n of s.querySelectorAll('.char-token')) { const r = n.getBoundingClientRect(); if (!r.width) continue; const y = (r.top + r.bottom) / 2, row = rows.find(o => Math.abs(o.y - y) < 12);
      if (row) { row.right = Math.max(row.right, r.right); row.top = Math.min(row.top, r.top); } else rows.push({y, top: r.top, left: r.left, right: r.right}); }
    await new Promise(r => setTimeout(r, 1200)); for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(r));
    const ruby = [...s.querySelectorAll('.megulit-ruby-base')].map(n => { const cs = getComputedStyle(n, '::before'), r = n.getBoundingClientRect(), m = new DOMMatrix(cs.transform === 'none' ? undefined : cs.transform);
      return {w: n.textContent, baseTop: Math.round(r.top), size: parseFloat(cs.fontSize), high: Math.round(parseFloat(cs.fontSize) * m.d * 10) / 10, rtTop: cs.top, rtBottom: cs.bottom, ty: Math.round(m.f)}; });
    const cn = document.querySelector('.megulit-hook-reader .megulit-cn-row').getBoundingClientRect();
    return {lineHeight: getComputedStyle(s).lineHeight, pitchClass: s.classList.contains('megulit-game-pitch'), rows: rows.sort((a, z) => a.y - z.y).map(r => ({y: Math.round(r.y), top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right)})),
      ruby: ruby.slice(0, 40), cn: {top: Math.round(cn.top), left: Math.round(cn.left), bottom: Math.round(cn.bottom)}, errors: window.errors}; });
  return {show, place, look};
}
const three = ['科学者達は、実験の結果を', '報告書に纏めて提出した。', '彼女は静かに頷いた。'];
const cells = (x, y, step, cell, down) => three.flatMap((row, r) => [...row].map((_, i) => [x + i * step, y + r * down, cell, cell]));
test('a calibrated game whose lines the GPU layer places keeps the reader row pitch', {skip: !findBrowser()}, async t => {
  assert.match(calibrated.layers, /seed-game/); assert.doesNotMatch(calibrated.layers, /uncalibrated/);
  const {show, place, look} = await reader(t);
  /* three rows 38 px apart, 32 px letters: the game's own pitch */
  await show([three.join('\n'), '科学家们把实验结果\n整理成报告提交了。\n她静静地点了点头。']);
  await place(three.join(''), cells(300, 540, 32, 32, 38));
  const a = await look(); t.diagnostic('three rows: ' + JSON.stringify(a));
  /* one row at the window's foot */
  await show(['今日は晴れました。', '今天是晴天。']);
  await place('今日は晴れました。', [...'今日は晴れました。'].map((_, i) => [160 + i * 32, 664, 32, 32]));
  const b = await look(); t.diagnostic('foot row: ' + JSON.stringify(b));
  const pitch = a.rows.length > 1 ? a.rows[1].y - a.rows[0].y : 0;
  t.diagnostic(JSON.stringify({ROOT, rowPitch: pitch, lineHeight: a.lineHeight, pitchClass: a.pitchClass, footJpTop: b.rows[0]?.top, footCn: b.cn}));
  /* v1.4.49 behaviour for a calibrated game: rows not forced to the game's 38 px pitch (reader's own line-height with room for readings) */
  assert.ok(!a.pitchClass, 'a calibrated game gets the game-row pitch (megulit-game-pitch) and line-height ' + a.lineHeight);
  /* what the player sees: the readings of rows 2 and 3 stay as large as those of row 1 (at the game's tight pitch they fell to 8 px) */
  const sizes = a.ruby.map(r => r.size).filter(Number.isFinite);
  assert.ok(sizes.length && Math.min(...sizes) >= Math.max(...sizes) * .9, 'ruby sizes ' + JSON.stringify(sizes));
  assert.deepEqual(a.errors, []);
});
