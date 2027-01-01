// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {HookNative} = require('../core/hook-native.cjs');
const {profileFor} = require('../core/profiles/index.cjs');
const {krkrControlPath} = require('../core/engine-draw.cjs');
const {Reader} = require('../services/reader.cjs');
const {startEdge} = require('./library-views-perf.cjs');

const root = path.join(__dirname, '..');
const edge = [process.env.MEGULIT_EDGE, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].some(file => file && fs.existsSync(file));
const python = [['python', '-I'], ['py', '-3', '-I']].find(([command, ...args]) =>
  spawnSync(command, [...args, '-c', 'import sys; sys.exit(sys.version_info[0] != 3)'], {windowsHide: true}).status === 0);

// The combined build captured each menu as one newline-joined source. The name
// screen also wraps the second caption across two glyph rows inside its button.
const menus = [
  {name: 'opening menu', items: [
    {caption: '大丈夫そうです。やります。', x: 460, y: 223, translation: '我觉得没问题，我要玩。'},
    {caption: 'ちょっと怖いのでやめときます！！！', x: 400, y: 293, translation: '有点害怕，我还是算了！！！'},
  ]},
  {name: 'protagonist name menu with parentheses and a wrapped label', items: [
    {caption: 'とおる(ボイスでの呼名あり)', x: 464, y: 205, translation: '彻（配音会叫出名字）'},
    {
      caption: '入力する(ボイスでの呼名の際、車が通過します)',
      rows: ['入力する(ボイスでの呼名', 'の際、車が通過します)'],
      x: 480, y: 275, translation: '输入名字（配音叫名字时会有车辆经过）',
    },
  ]},
];

async function replayMenu(menu) {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-renpy-choice-'));
  const env = {TEMP: dir, TMP: dir, TMPDIR: dir, MEGULIT_WORK: dir, MEGULIT_ROOT: dir};
  const saved = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  const events = [];
  const requests = [];
  const translations = new Map(menu.map(({caption, translation}) => [caption, translation]));
  const reader = Object.assign(Object.create(Reader.prototype), {
    active: () => true,
    emit: (_, message) => events.push(message),
    targetLanguage: () => 'zh',
    localTranslation: () => '',
    zeroLatencyEnabled: () => false,
    baseOptions: () => ({}),
    embedCached: () => {},
    chainTranslate: async text => {
      requests.push(text);
      return {text: translations.get(text) || ''};
    },
  });
  const hooks = new HookNative({native: dir, hook: dir, logs: dir}, message => {
    if (message.type === 'hookDrawUi') reader.event(message);
  });
  let browser;
  try {
    hooks.windowState = {gameProcessId: process.pid};
    // advice off: with it the engine side hides these menus and the page draws them (renpy-uncalibrated.test.cjs)
    hooks.setProfile(profileFor({engine: 'renpy', exe: 'inlovedx.exe', advice: false}));
    const fixture = path.join(dir, 'menu.json');
    const control = krkrControlPath(process.pid);
    assert.equal(hooks.engineDraw, undefined, 'standard menus need no opt-in draw control');
    fs.writeFileSync(fixture, JSON.stringify(menu.map(({caption, rows, x, y}) => ({caption, rows, x, y}))));
    const [command, ...args] = python;
    const result = spawnSync(command, [...args, path.join(root, 'native/renpytext/selftest/host.py'), '--replay-menu',
      path.join(root, 'native/MeguLitRenpy.py'), control, fixture], {
      encoding: 'utf8', windowsHide: true, timeout: 10000,
    });
    assert.equal(result.status, 0, result.stderr);
    const records = JSON.parse(result.stdout).filter(line => line.startsWith('ToMe_CHARS '));
    for (const record of records.filter(line => !line.endsWith('text='))) hooks.charRects(record);
    await new Promise(resolve => setImmediate(resolve));

    browser = await startEdge(path.join(dir, 'edge'));
    await browser.evaluate(`document.body.classList.add('megulit-ui-translation');
      window.__megulitChinese = {galLayoutInfo: () => ({clientWidth: 1280, clientHeight: 720})};`);
    await browser.evaluate(fs.readFileSync(path.join(root, 'web/reader/modules/art-text.js'), 'utf8'));
    const render = messages => browser.evaluate(`for (const message of ${JSON.stringify(messages)}) window.__megulitChinese.artText(message);`);
    await render(events.splice(0));
    const visible = await browser.evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() =>
      resolve([...document.querySelectorAll('.megulit-art-item.is-shown .megulit-art-cn')].map(node =>
        [node.textContent, node.getBoundingClientRect().top, getComputedStyle(node).pointerEvents])))))`);
    assert.deepEqual(visible.map(item => item[0]), menu.map(item => item.translation), 'each option has its own visible translation');
    assert.deepEqual(requests, menu.map(item => item.caption), 'the translator gets the full caption of each button');
    assert.ok(visible[0][1] < menu[1].y, 'the first translation stays above the second button');
    for (const [i, [, top]] of visible.entries()) {
      const {y, rows} = menu[i];
      assert.ok(top > y + 35 * (rows?.length || 1), 'the translation goes below all of its caption rows');
    }
    assert.ok(visible.every(item => item[2] === 'none'), 'translations leave game buttons clickable');

    for (const record of records.filter(line => line.endsWith('text='))) hooks.charRects(record);
    await new Promise(resolve => setTimeout(resolve, 90));
    await render(events);
    assert.equal(await browser.evaluate(`document.querySelectorAll('.megulit-art-item.is-shown').length`), 0);
  } finally {
    clearInterval(hooks.timer);
    hooks.engineDraw?.stop();
    try {
      await browser?.stop();
      fs.rmSync(dir, {recursive: true, force: true, maxRetries: 8, retryDelay: 100});
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }
}

for (const {name, items} of menus) {
  test(`Ren'Py ${name} shows separate button translations and removes them after selection`, {
    skip: (!python || !edge) && 'requires Python 3 and headless Edge',
    timeout: 90000,
  }, () => replayMenu(items));
}
