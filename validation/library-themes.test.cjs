// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 库主题注册表（web/library-themes.js）：内置「标准」「原创」两个主题，旧的 new / old 偏好认作它们，
   没存过或存了不存在的主题回到标准；保存写主题 id 并通知 app.js 当场重画；以后的主题按同一接口注册。
   浏览器里的切换和两个主题的画面在 library-edition.test.cjs。 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const web = file => import(pathToFileURL(path.join(__dirname, '..', 'web', file)).href);
const from = stored => key => stored[key] ?? null;

test('内置主题：标准在前、原创在后，三种语言都有名字、说明和缩略图', async () => {
  const { libraryThemes } = await web('library-themes.js');
  const themes = libraryThemes();
  assert.deepEqual(themes.map(theme => theme.id).slice(0, 2), ['standard', 'original']);
  for (const theme of themes.slice(0, 2)) {
    for (const locale of ['zh', 'en', 'ja']) {
      assert.ok(theme.names[locale] && theme.blurbs[locale], `${theme.id} ${locale}`);
      assert.doesNotMatch(theme.names[locale], /steam/i, '主题名用中性名字');
    }
    assert.match(theme.thumbnail, /^<svg class="lib-theme-thumb" viewBox="0 0 136 80"/);
  }
  assert.equal(themes[0].merged, true, '标准主题把游戏和书合成一个库');
  assert.equal(themes[1].merged, false, '原创主题的书在书架页');
});

test('旧偏好迁移：old 是原创，new 是标准；没存过、坏值、已经没有的主题都回到标准', async () => {
  const { libraryTheme, resolveLibraryView } = await web('library-themes.js');
  const theme = stored => libraryTheme(from(stored)).id;
  assert.equal(theme({ 'megulit-library-edition': 'old' }), 'original');
  assert.equal(theme({ 'megulit-library-edition': 'new' }), 'standard');
  assert.equal(theme({ 'megulit-library-edition': 'original' }), 'original');
  assert.equal(theme({}), 'standard');
  assert.equal(theme({ 'megulit-library-edition': 'bogus' }), 'standard');
  assert.equal(theme({ 'megulit-library-edition': 'some-future-theme' }), 'standard', '降级后存着新版本才有的主题');
  assert.equal(resolveLibraryView(from({ 'megulit-library-edition': 'original', 'megulit-library-view': 'tracks' })), 'tracks', '原创主题用回存过的显示方式');
  assert.equal(resolveLibraryView(from({ 'megulit-library-edition': 'standard', 'megulit-library-view': 'tracks' })), 'manage');
});

test('切换：保存写主题 id（旧名也写成 id）并发 megulit:library-view；不存在的主题不保存', async t => {
  const store = new Map(), events = [];
  const saved = { localStorage: globalThis.localStorage, dispatchEvent: globalThis.dispatchEvent };
  globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) };
  globalThis.dispatchEvent = event => events.push(event.type);
  t.after(() => Object.assign(globalThis, saved));
  const { saveLibraryTheme, libraryTheme } = await web('library-themes.js');
  assert.equal(saveLibraryTheme('old'), true);
  assert.equal(store.get('megulit-library-edition'), 'original');
  assert.equal(saveLibraryTheme('standard'), true);
  assert.equal(libraryTheme(key => store.get(key)).id, 'standard');
  assert.equal(saveLibraryTheme('nope'), false);
  assert.equal(store.get('megulit-library-edition'), 'standard');
  assert.deepEqual(events, ['megulit:library-view', 'megulit:library-view']);
});

test('注册新主题：按同一接口加在后面，id 重复或没有 view 的不收', async () => {
  const { registerLibraryTheme, libraryThemes, findLibraryTheme, libraryTheme } = await web('library-themes.js');
  const before = libraryThemes().length;
  const extra = { id: 'unit-extra', aliases: ['unit-old'], names: { zh: '测试' }, blurbs: { zh: '测试' }, thumbnail: '<svg class="lib-theme-thumb" viewBox="0 0 136 80"></svg>', merged: true, view: () => 'unit-extra', render: () => () => {} };
  assert.equal(registerLibraryTheme(extra), true);
  assert.equal(registerLibraryTheme({ ...extra }), false, 'id 重复');
  assert.equal(registerLibraryTheme({ id: 'no-view' }), false, '没有 view');
  assert.equal(libraryThemes().length, before + 1);
  assert.equal(libraryThemes().at(-1).id, 'unit-extra');
  assert.equal(findLibraryTheme('unit-old'), extra);
  assert.equal(libraryTheme(from({ 'megulit-library-edition': 'unit-extra' })).view(), 'unit-extra');
});
