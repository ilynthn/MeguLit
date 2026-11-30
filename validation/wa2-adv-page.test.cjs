// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { GalNative } = require('../core/gal-native.cjs');
const { Immersion } = require('../core/immersion.cjs');
const { profileFor } = require('../core/profiles/index.cjs');
const { Reader } = require('../services/reader.cjs');
const { startEdge, startWeb } = require('./library-views-perf.cjs');

const transport = () => {
  const callbacks = new Map();
  const actions = {
    home: { preferences: { language: 'zh' }, games: [] },
    ui_state: {},
    reader_bootstrap: { engines: [], native: {} },
    reader_message: { replies: [] },
  };
  window.__TAURI_INTERNALS__ = {
    transformCallback(callback) {
      const id = callbacks.size + 1;
      callbacks.set(id, callback);
      return id;
    },
    async invoke(command, args) {
      if (command === 'plugin:event|listen' && args.event === 'reader-event') {
        window.feedFixtureReader = payload => callbacks.get(args.handler)({ payload });
      }
      if (command === 'service') return actions[args.request.action] || {};
      return {};
    },
  };
};

test('WHITE ALBUM2 clears the previous rendered line after a short line returns with different prefixes', {
  skip: process.platform !== 'win32' && !process.env.MEGULIT_EDGE && 'requires headless Edge',
  timeout: 180000,
}, async t => {
  const root = fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP || os.tmpdir(), 'wa2-adv-page-'));
  let gal, cdp, web;
  t.after(async () => {
    await Promise.allSettled([gal?.stop(), cdp?.stop()]);
    if (web) await new Promise(resolve => web.close(resolve));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  // The OS window bridge and live game are the boundaries of the replay.
  // Start the real reader bootstrap and deliver its normal reader-event messages.
  web = await startWeb();
  cdp = await startEdge(path.join(root, 'edge'));
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + transport + ')()' });
  const url = 'http://127.0.0.1:' + web.address().port + '/reader/index.html';
  const navigation = await cdp.send('Page.navigate', { url });
  assert.ok(!navigation.errorText, navigation.errorText);
  const readiness = await cdp.evaluate(`new Promise(resolve => {
    const deadline = Date.now() + 60000;
    const poll = setInterval(() => {
      const error = document.querySelector('#reader-status')?.textContent;
      if (!window.__MEGULIT_READER_READY__ && !error && Date.now() < deadline) return;
      clearInterval(poll);
      resolve({ ready: !!window.__MEGULIT_READER_READY__, error });
    }, 25);
  })`);
  assert.equal(readiness.ready, true, readiness.error || 'reader bootstrap did not finish');
  await cdp.evaluate(`__megulitMode.set('translation');
    feedFixtureReader({ type: 'layout', bound: true, interfaceMode: 'translation', coverEnabled: true });`);

  const profile = profileFor({
    exe: 'WA2.exe',
    exeSha256: 'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b',
  });
  assert.equal(profile.gameKey, 'white-album-2');
  assert.equal(profile.match, 'exe');

  const events = [];
  let now = 1000000;
  const reader = new Reader({
    root,
    folder: root,
    config: () => ({}),
    services: () => ({ gameEvent: async () => {} }),
    emit: (event, payload) => { if (event === 'reader-event') events.push(payload); },
  });
  reader.immersion = new Immersion(payload => reader.emit('reader-event', payload), () => now);
  // There is no OS game window to calibrate or attach in the replay.
  fs.writeFileSync(path.join(root, 'gal-preferences.json'), JSON.stringify({
    hookAutoStart: false, hookProfile: 'off', autoGameStyle: false,
  }));
  gal = reader.gal = new GalNative({ native: path.join(root, 'native'), hook: root, config: root }, 0,
    message => reader.event(message));
  gal.hooks.now = () => now;
  gal.setGameProfile(profile);

  // The log had a seven-character line, two copies with distinct two-character
  // prefixes, then different lines. The text here is entirely synthetic.
  const first = '「また来て…」';
  const next = '雨がやんだので窓を開けた。';
  const last = '風が静かな部屋に入ってきた。';
  const following = 'テーブルに置いた本を手に取った。';
  for (const [text, gap, expected] of [
    [first, 4000, first],
    ['鈴木' + first, 3200, first],
    ['佐藤' + first, 4500, first],
    [next, 1500, next],
    [last, 4000, last],
    [following, 4000, following],
  ]) {
    now += gap;
    gal.hooks.sourcePage({ type: 'hookSource', text, origin: 'live', sourceName: 'EmbedLeaf' }, 'EmbedLeaf');
    const batch = events.splice(0);
    const state = await cdp.evaluate(`(async () => {
      for (const payload of ${JSON.stringify(batch)}) feedFixtureReader(payload);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const overlay = document.querySelector('.megulit-hook-reader .sentence-text');
      return {
        current: [...(overlay?.querySelectorAll('.char-token') || [])].map(node => node.textContent).join(''),
        earlier: overlay?.querySelector('.megulit-page-lines')?.textContent || '',
        drawn: overlay?.__megulitHookText,
        status: __megulitChinese.hookReaderStatus(),
        classes: document.body.className,
      };
    })()`);
    assert.equal(state.current, expected, 'the reader draws the current sentence ' + JSON.stringify({
      ...state, events: batch.map(({ type, hookActive, hookSource }) => ({ type, hookActive, hookSource })),
    }));
    assert.equal(state.earlier, '', 'the previous line is absent from the reader');
  }
});
