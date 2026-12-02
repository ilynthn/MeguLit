// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { replay } = require('./helpers/hook-replay.cjs');
const Profiles = require('../core/profiles/index.cjs');
const printer = 'EHMF2@Elringus.Naninovel.Runtime:Naninovel.UI:RevealableText:SetTextValue:1:JIT:UNITY';
const raw = '「🔍手帳の<b><color=#ff0000>証<i>言</i></color></b>を読む」';
const plain = '「🔍手帳の証言を読む」';
function lines(t, texts, code = printer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-inline-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'frames.jsonl');
  fs.writeFileSync(file, texts.map((text, i) => JSON.stringify({
    t: 1000 + i * 3000, m: { type: 'hookSource', text, sourceCode: code, sourceName: 'Unity' },
  })).join('\n'));
  return replay(file, { profile: Profiles.profileFor({ engine: 'unity' }) }).events.filter(m => m.hookSource);
}

test('Naninovel dialogue replay paints only the keyword in the original reader glyphs', async t => {
  let chromium;
  try { ({ chromium } = require(process.env.MEGULIT_PLAYWRIGHT || 'playwright-core')); }
  catch { t.skip('headless Edge replay requires playwright-core'); return; }
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 540, height: 110 } });
  await page.setContent('<style>body{background:#23242c;color:white;font:32px Meiryo,sans-serif;margin:22px}.char-token{white-space:pre}</style><body class="megulit-gal-bound"><div class="sentence-window"></div>');
  await page.evaluate(() => { window.__megulitChinese = { galStatus() {} }; });
  for (const name of ['hook-reader', 'text-position']) {
    await page.addScriptTag({ path: path.join(__dirname, '../web/reader/modules', name + '.js') });
  }
  const [colored, normal] = lines(t, [raw, '次は普通の台詞だ。']);
  assert.equal(colored.hookSource, plain);
  const paint = async message => {
    await page.evaluate(m => window.__megulitChinese.galStatus(m), message);
    return page.locator('.megulit-hook-reader .char-token').evaluateAll(chars =>
      chars.map(c => [c.textContent, Number(c.dataset.index), getComputedStyle(c).webkitTextFillColor]));
  };
  const glyphs = await paint(colored);
  if (process.env.MEGULIT_INLINE_SCREENSHOT) await page.screenshot({ path: process.env.MEGULIT_INLINE_SCREENSHOT });
  const red = 'rgb(255, 0, 0)', white = 'rgb(255, 255, 255)';
  assert.deepEqual(glyphs, Array.from(plain, (c, i) => [c, i, '証言'.includes(c) ? red : white]));
  assert.deepEqual(await paint(normal), Array.from(normal.hookSource, (c, i) => [c, i, white]));

  // Fit the same annotated sentence into a narrow box with and without its ink.
  const overlay = await browser.newPage();
  await overlay.route('http://reader.test/', route => route.fulfill({ contentType: 'text/html',
    body: '<meta charset="utf-8"><style>.sentence-window{width:160px;font:26px Meiryo;margin:60px 120px}</style><main><div class="sentence-window"></div></main>' }));
  await overlay.goto('http://reader.test/');
  await overlay.evaluate(() => {
    window.__megulitChinese = { setTranslationVisible() {},
      localLookup(method, args) { window.lookup = { method, ...args }; },
      localTokenize: async () => [{ surface: '証言', reading: 'ショウゲン', pos: '名詞', source: 'SudachiDict Full' }] };
  });
  for (const name of ['furigana', 'ruby-layout', 'game-style', 'gal', 'hook-reader', 'text-position', 'selection']) {
    await overlay.addScriptTag({ path: path.join(__dirname, '../web/reader/modules', name + '.js') });
  }
  const result = await overlay.evaluate(async m => {
    const b = window.__megulitChinese;
    b.galStatus(m);
    const sentence = document.querySelector('.megulit-hook-reader .sentence-text');
    await b.prepareRuby(sentence);
    const chars = [...sentence.querySelectorAll('.char-token')];
    const geometry = () => chars.map(c => {
      const r = c.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height, getComputedStyle(c).fontSize];
    });
    const bounds = geometry(), base = [...sentence.querySelectorAll('.megulit-ruby-base')].find(n => n.textContent === '証言');
    const token = chars.find(c => c.textContent === '証');
    const ink = getComputedStyle(token).webkitTextFillColor;
    const r = token.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
    document.elementFromPoint(x, y).dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
    const tr = document.createElement('div'); tr.className = 'megulit-cn-output'; tr.textContent = '证言';
    sentence.after(tr);
    const translated = getComputedStyle(tr).webkitTextFillColor;
    b.galStatus({ hookColorSequence: m.hookSequence - 1, hookSourceColors: [] });
    const afterStaleSample = getComputedStyle(token).webkitTextFillColor;
    b.galStatus({ hookColorSequence: m.hookSequence, hookSourceColors: [] });
    return { bounds, after: geometry(), ink, translated, afterStaleSample, cleared: getComputedStyle(token).webkitTextFillColor,
      reading: base?.dataset.megulitReading, lookup: window.lookup };
  }, colored);
  assert.equal(result.reading, 'しょうげん');
  assert.equal(result.ink, red);
  assert.equal(result.afterStaleSample, red);
  assert.notEqual(result.cleared, red);
  assert.notEqual(result.translated, red);
  assert.deepEqual(result.lookup, { method: 'lookup_at_position', text: plain, position: 5 });
  assert.ok(new Set(result.bounds.map(r => r[1])).size > 1);
  assert.deepEqual(result.after, result.bounds);
});

test('Unity paragraph replay keeps ranges across wrapped rows and removes small ruby before indexing', t => {
  const [line, plainLine] = lines(t, [
    '「前の段落」\n「<color=#00ccff>星<size=12>ほし</size>\n  空</color>には<color=#ffffff>白い<color=#ff0000>月</color>も</color>ある」',
    '次の場面へ。',
  ]);
  assert.equal(line.hookSource, '「星空には白い月もある」');
  assert.deepEqual(line.hookSourceColors.map(s => [line.hookSource.slice(s.start, s.end), s.color]),
    [['星空', '#00ccff'], ['白い', '#ffffff'], ['月', '#ff0000'], ['も', '#ffffff']]);
  assert.deepEqual(plainLine.hookSourceColors, []);
  const [other] = lines(t, [raw], 'HMF2@Unity.TextMeshPro:TMPro:TMP_Text:set_text:1:JIT:UNITY');
  assert.equal(other.hookSource, plain);
  assert.equal(other.hookSourceColors, undefined);
  const [, joined] = lines(t, ['空に<color=#00ccff>月</color>が出て、', '<color=#ff0000>星</color>も光る。']);
  assert.equal(joined.hookSource, '空に月が出て、星も光る。');
  assert.deepEqual(joined.hookSourceColors.map(s => [joined.hookSource.slice(s.start, s.end), s.color]),
    [['月', '#00ccff'], ['星', '#ff0000']]);
});

test('a plain printer frame recovers keyword colours only from unambiguous Japanese script rows', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-color-index-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = require('../services/original-text.cjs');
  const scenes = require('../services/original-engines/scenes.cjs');
  const exe = path.join(dir, 'game.exe');
  fs.writeFileSync(exe, 'fixture');
  t.mock.method(scenes, 'detect', () => 'naninovel');
  t.mock.method(scenes.ENGINES.naninovel, 'scenes', () => [{ name: 'test', read: () => Buffer.from([
    '# one', '; ' + raw, '<color=#ccccff>翻译</color>', '# two', '; <color=#ff0000>同じ行です。</color>',
    '# three', '; 同じ行です。', '# four', '; 別の行です。', '<color=#ff0000>红色译文</color>',
  ].join('\n')) }]);
  const state = script.scanRunning(dir, '1', exe);
  assert.equal(state.status, 'native-japanese');
  const provider = script.provider(dir, exe, { id: '1' });
  assert.deepEqual(provider.colorSpansFor(plain), [{ start: 6, end: 8, color: '#ff0000' }]);
  const { HookNative } = require('../core/hook-native.cjs');
  let message;
  const h = new HookNative({ native: dir, hook: dir, logs: dir }, m => { if (m.hookSource) message = m; }, () => {});
  t.after(() => h.stop());
  h.originalText = provider;
  h.sourcePage({ sourceCode: printer, text: plain }, '');
  assert.equal(message.hookSource, plain);
  assert.deepEqual(message.hookSourceColors, [{ start: 6, end: 8, color: '#ff0000' }]);
  for (const text of ['同じ行です。', '別の行です。', '証言', '翻译']) assert.deepEqual(provider.colorSpansFor(text), []);
});

test('low contrast uses the ordinary ink, dark ink on a light background keeps its light outline', () => {
  const { GameStyleSync } = require('../core/game-style-sync.cjs');
  const sync = new GameStyleSync({}, () => {});
  const spans = [{ start: 0, end: 1, color: '#121212' }, { start: 2, end: 3, color: '#a0c0ff' }];
  sync.textBackground = '#171717';
  assert.deepEqual(sync.inlineColors(spans, plain), [spans[1]]);
  sync.lineBackground = { text: plain, color: '#ffffff' };
  assert.deepEqual(sync.inlineColors(spans, plain), [{ ...spans[0], edge: '#ffffff' }, spans[1]]);
  assert.deepEqual(sync.inlineColors(spans, '別の背景'), [spans[1]]);
});
