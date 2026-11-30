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

// The combined build captured these captions as one source line, with no draw records
// for the menu. Replay the two game buttons at their separate rows in the render tree.
const captions = '大丈夫そうです。やります。\nちょっと怖いのでやめときます！！！'.split('\n');
const translations = ['我觉得没问题，我要玩。', '有点害怕，我还是算了！！！'];
const menu = captions.map((text, i) => [text, i === 0 ? 460 : 400, 223 + i * 70]);

test("Ren'Py opening menu shows each translation beside its own button and removes both after selection", {
  skip: (!python || !edge) && 'requires Python 3 and headless Edge',
  timeout: 90000,
}, async () => {
  const dir = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'megulit-renpy-choice-'));
  const env = {TEMP: dir, TMP: dir, TMPDIR: dir, MEGULIT_WORK: dir, MEGULIT_ROOT: dir};
  const saved = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  const events = [];
  const reader = Object.assign(Object.create(Reader.prototype), {
    active: () => true,
    emit: (_, message) => events.push(message),
    targetLanguage: () => 'zh',
    localTranslation: () => '',
    zeroLatencyEnabled: () => false,
    baseOptions: () => ({}),
    embedCached: () => {},
    chainTranslate: async text => ({text: translations[captions.indexOf(text)] || ''}),
  });
  const hooks = new HookNative({native: dir, hook: dir, logs: dir}, message => {
    if (message.type === 'hookDrawUi') reader.event(message);
  });
  let browser;
  try {
    hooks.windowState = {gameProcessId: process.pid};
    hooks.setProfile(profileFor({engine: 'renpy', exe: 'inlovedx.exe'}));
    const fixture = path.join(dir, 'menu.json');
    const control = krkrControlPath(process.pid);
    assert.equal(hooks.engineDraw, undefined, 'standard menus need no opt-in draw control');
    fs.writeFileSync(fixture, JSON.stringify(menu));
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
    assert.deepEqual(visible.map(item => item[0]), translations, 'each option has its own visible translation');
    assert.ok(visible[0][1] < menu[1][2] && visible[1][1] > menu[1][2], 'each translation stays beside its own row');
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
});
