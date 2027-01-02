// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { HookNative } = require('../core/hook-native.cjs');
const { OverlayPlacement } = require('../core/overlay-placement.cjs');
const { formatChars } = require('../core/text-paths.cjs');
const { seededInput } = require('./helpers/kirikiri-seeded.cjs');
const readerScripts = ['typewriter.js', 'hook-reader.js'].map(name =>
  fs.readFileSync(path.join(__dirname, '../web/reader/modules', name), 'utf8'));
const start = Date.parse('2026-11-30T06:55:38.029Z');

function reader(shown, firstGlyphs) {
  function element() {
    const node = {
      children: [], dataset: {},
      style: {}, classList: {
        toggle() {}, contains() { return false; },
        remove(name) {
          if (name === 'megulit-typewriter-pending' && node.dataset.index === '0') {
            firstGlyphs.push([Date.now() - start, node.textContent]);
          }
        },
      },
      append(child) { this.children.push(child); },
      appendChild(child) { this.append(child); },
      replaceChildren(...children) { this.children = children; },
      querySelector(selector) { return this.children.find(child => `.${child.className}` === selector); },
      querySelectorAll(selector) { return this.children.filter(child => child.className?.split(' ').includes(selector.slice(1))); },
      remove() {},
    };
    return node;
  }
  const native = { ...element(), before() {} };
  const document = {
    documentElement: {}, body: element(), head: element(), createElement: element, addEventListener() {},
    querySelectorAll: selector => selector === '.sentence-window' ? [native] : [],
  };
  const bridge = {
    galStatus() {},
    textPlaceFirstPaint(_root, sentence) {
      shown.push([Date.now() - start, sentence.children.map(child => child.textContent).join('')]);
    },
  };
  const context = vm.createContext({ document, __megulitChinese: bridge, Date,
    performance: { now: () => Date.now() - start }, setTimeout, clearTimeout, MutationObserver: class { observe() {} } });
  context.window = context;
  for (const code of readerScripts) vm.runInContext(code, context);
  return bridge;
}

function replay(t, engine = 'renpy') {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-renpy-adv-'));
  t.mock.method(os, 'tmpdir', () => root);
  const shown = [], firstGlyphs = [], placed = [], readings = [];
  const bridge = reader(shown, firstGlyphs);
  const hook = new HookNative({ native: root, hook: root, config: root, logs: root }, message => {
    placement.hook(message);
    if (message.type === 'hook') {
      bridge.galStatus(message);
      if (message.hookSourceRuby?.length) readings.push(message.hookSourceRuby);
    }
    if (message.type === 'hookPage') bridge.hookPage(message);
  }, () => { throw new Error('Native helper started in replay'); });
  const placement = new OverlayPlacement({
    root, hidden: line => hook.placedHidden(line.text, line),
    send: message => { if (message.type === 'textPlace' && message.rects) placed.push(message.text); },
  });
  hook.setProfile(seededInput({ engine }));
  hook.windowState = { bound: true, gameProcessId: 4242 };
  placement.configure({}, { bound: true, clientWidth: 1739, clientHeight: 978 });
  t.after(async () => {
    placement.stop();
    await hook.stop();
    fs.rmSync(root, { recursive: true, force: true });
  });
  return {
    shown, firstGlyphs, placed, readings,
    at: time => t.mock.timers.tick(start + time - Date.now()),
    begin: (line, overrides = {}) => hook.pageLine({ engine, phase: 'begin', line, nvl: false, ...overrides }),
    source: (text, overrides = {}) => hook.sourcePage({ sourceName: 'PyUnicode_Format',
      sourceCode: 'EXHQXFN0@106920:libpython3.9.dll', origin: 'live', text, ...overrides }, 'game'),
    draw: (line, text, overrides = {}) => hook.charRects(formatChars({
      engine, line, hidden: true, sw: 1920, sh: 1080, viewport: [0.5, 0, 1738, 978],
      rects: text.split('\n').flatMap((row, y) => Array.from(row, (_, x) => [171 + x * 46, 786 + y * 57, 46, 57])),
      text, ...overrides,
    })),
  };
}

test('Ren\'Py ADV replay shows the rendered name once and keeps the next normal line at its original time', t => {
  const r = replay(t);
  const raw = 'なんだ。[fp]は海じゃなくてカードショップにいたのか。';
  const resolved = 'なんだ。ワイは海じゃなくてカードショップにいたのか。';
  const normal = '聴こえていたのは、さざ波じゃなくてシャカパチの音だった。';

  // Relative to 06:55:38.029Z. Draw/source timestamps are logged. The ADV begin and glyph positions are reconstructed.
  r.at(550); r.begin(17);
  r.at(559); r.draw(17, resolved);
  r.at(748); r.source(raw);
  r.at(778);
  r.at(1009); r.at(1209); r.at(1239); r.at(1800);
  // The next advance is at 5812 ms (06:55:43.841Z), so its source becomes available in 296 ms.
  r.at(5900); r.begin(18);
  r.at(5908); r.draw(18, normal);
  r.at(6108); r.source(normal);
  r.at(6138);
  r.at(7100);

  assert.deepEqual(r.placed, [resolved, normal]);
  assert.deepEqual({ shown: r.shown, firstGlyphs: r.firstGlyphs }, {
    shown: [[748, resolved], [6108, normal]],
    firstGlyphs: [[748, 'な'], [6108, '聴']],
  });
});

test('a raw hook packet and a stale or UI draw cannot advance confirmed Ren\'Py dialogue', t => {
  const r = replay(t);
  r.at(1000); r.begin(1);
  r.at(1020); r.source('【別メニュー】セーブしますか？');
  r.at(1030); r.draw(1, 'セーブする', { hidden: false, role: 'choice' });
  assert.deepEqual(r.shown, []);

  r.at(1040); r.begin(2);
  r.at(1050); r.source('前の行の再描画。');
  r.at(1060); r.draw(1, '前の行の再描画。', { hidden: false });
  assert.deepEqual(r.shown, []);
  r.at(1070); r.draw(2, '画面に描かれた次の台詞。');
  r.at(1080); r.source('遅れて届いた書式付きの文。');
  r.at(1800);

  assert.deepEqual(r.shown, [[1070, '画面に描かれた次の台詞。']]);
});

test('KiriKiri ADV still shows ordinary text immediately', t => {
  const r = replay(t, 'krkr');
  r.at(1000); r.begin(1);
  r.source('別のエンジンの台詞。', { sourceName: 'KiriKiri' });
  assert.deepEqual(r.shown, [[1000, '別のエンジンの台詞。']]);
});

test('Ren\'Py without an ADV begin still shows ordinary hook text immediately', t => {
  const r = replay(t);
  r.at(1000); r.source('古いフックでも読める。');
  assert.deepEqual(r.shown, [[1000, '古いフックでも読める。']]);
});

test('a Ren\'Py layout with both literal spaces and a soft wrap keeps its native ruby', t => {
  const r = replay(t);
  r.at(1000); r.begin(1);
  r.at(1020); r.draw(1, '次は 春の\n風が吹く。', { ruby: [[5, 1, 'かぜ']] });
  r.at(1200); r.source('次は 春の{rb}風{/rb}{rt}かぜ{/rt}が吹く。');
  assert.deepEqual(r.shown, [[1200, '次は 春の風が吹く。']]);
  assert.deepEqual(r.readings, [[['風', 'かぜ', 4]]]);
});

test('restoring an earlier Ren\'Py line shows it after the native-log check', t => {
  const r = replay(t);
  const earlier = '森の奥に灯りが見えた。';
  const later = '足元には細い道が続いていた。';
  r.at(1000); r.begin(1); r.draw(1, earlier, { hidden: false }); r.source(earlier);
  r.at(3000); r.begin(2); r.draw(2, later, { hidden: false }); r.source(later);

  r.at(184000); r.begin(3); r.draw(3, earlier, { hidden: false }); r.source(earlier);
  r.at(184200); r.source(earlier);
  r.at(184399);
  assert.deepEqual(r.shown, [[1000, earlier], [3000, later]]);
  r.at(184400);
  assert.deepEqual(r.shown, [[1000, earlier], [3000, later], [184400, earlier]]);
});

test('a Ren\'Py line with no matching draw shows its hook text after 750 ms', t => {
  const r = replay(t);
  const text = '別の窓から風が入ってきた。';
  r.at(1000); r.begin(1);
  r.at(1020); r.source(text);
  r.at(1600); r.source(text);
  r.at(1769);
  assert.deepEqual(r.shown, []);
  r.at(1770);
  assert.deepEqual(r.shown, [[1770, text]]);

  r.at(1800); r.source(text); r.draw(1, text);
  r.at(2450); r.at(2650);
  assert.deepEqual(r.shown, [[1770, text]]);
});
