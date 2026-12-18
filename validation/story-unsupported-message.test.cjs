// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-18 (UI tour): a game MeguLit has no story catalog for at all (CLANNAD on Siglus) showed 「这部游戏的进度暂时无法确认」 with
   「不能可靠区分已解锁和未解锁内容」 and a 重新读取 button on its 回想 and 分支图 tabs, which reads as something broken that a retry might fix.
   It says in one line that the game is not supported. A game whose catalog exists but whose progress cannot be read keeps the old text. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

function stubDom() {
  const noop = () => {};
  globalThis.document = { querySelector: () => ({ sheet: {} }), addEventListener: noop, removeEventListener: noop, hidden: false, hasFocus: () => true };
  globalThis.window = { addEventListener: noop, removeEventListener: noop, innerWidth: 1920 };
  globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.innerWidth = 1920; globalThis.innerHeight = 1080;
}
const target = () => ({ innerHTML: '', isConnected: true, parentElement: null, setAttribute() {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {}, style: { setProperty() {} },
  querySelector: () => null, querySelectorAll: () => [], classList: { toggle() {} }, clientWidth: 1200 });

async function render(listing, locale, mode) {
  stubDom();
  const { mountStory } = await import(pathToFileURL(path.join(__dirname, '..', 'web', 'detail-story.js')).href);
  const box = target();
  const dispose = mountStory(box, { api: async () => listing, gameId: 'g', locale, esc: String, mode });
  await new Promise(r => setTimeout(r, 30));
  dispose?.();
  return box.innerHTML;
}

test('回想 and 分支图 say plainly that a game with no story catalog is not supported, without a retry', async () => {
  /* CLANNAD (Siglus) answers analysis 'unsupported'; a discovery that found nothing answers 'unknown' */
  for (const analysis of ['unsupported', 'unknown']) {
  const none = { status: 'unknown', analysis, catalog: false };
  for (const [locale, line] of [['zh', '这部游戏还不支持回想和分支图'], ['en', 'Memories and the flowchart are not supported for this game yet'], ['ja', 'このゲームは回想と分岐図にまだ対応していません']]) {
    for (const mode of ['memories', 'graph']) {
      const html = await render(none, locale, mode);
      assert.ok(html.includes(line), `${locale} ${mode}: ${html}`);
      assert.ok(!html.includes('data-story-retry'), `${locale} ${mode}: no retry button`);
    }
  }
  }
  const unread = await render({ status: 'unknown', analysis: 'ready', catalog: true }, 'zh', 'memories');
  assert.ok(unread.includes('这部游戏的进度暂时无法确认') && unread.includes('data-story-retry'), '有目录但读不到进度时照旧');
});
