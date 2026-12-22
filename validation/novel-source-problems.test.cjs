// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 小说和漫画的公开来源窗口（web/novel-presets.js 的「浏览」）也说出没有载入的本机清单和没有启用的读取组件：
   用组件的文件夹名和三种语言的原因，不露出内部路径和原因码。文字和游戏库连接窗口是同一份（web/list-problems.js）。 */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startWeb, startEdge } = require('./library-views-perf.cjs');
const edge = [process.env.MEGULIT_EDGE, ...['ProgramFiles(x86)', 'ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe'))].some(p => p && fs.existsSync(p));

const problems = [{ file: 'b.json', error: 'JSON' }, { file: 'site-code/reader-a', error: 'SITE_CODE SUPERSEDED' },
  { file: 'site-code/reader-b', error: 'SITE_CODE DUPLICATE' }, { file: 'site-code', error: 'SITE_CODE EACCES' },
  { file: 'site-code', error: 'SITE_CODE FOLDERS' }];

test('小说漫画来源窗口：没有载入的清单和没有启用的读取组件用三种语言写明，没有问题时不显示', { skip: !edge }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'novel-source-problems-'));
  let browser, web;
  t.after(async () => { await browser?.stop(); web?.close(); await fs.promises.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  web = await startWeb(); browser = await startEdge(path.join(root, 'edge'));
  await browser.send('Page.navigate', { url: 'http://127.0.0.1:' + web.address().port + '/novel-presets.js' });
  const out = JSON.parse(await browser.evaluate(`(async () => {
    const { presetShelf } = await import('/novel-presets.js');
    const until = async (fn, what) => { for (let i = 0; i < 300; i++) { if (fn()) return; await new Promise(r => setTimeout(r, 10)); } throw Error('UI wait timed out: ' + what); };
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const out = {};
    for (const [locale, list] of [['zh', ${JSON.stringify(problems)}], ['en', ${JSON.stringify(problems)}], ['ja', ${JSON.stringify(problems)}], ['none', []]]) {
      document.body.replaceChildren();
      const shelf = presetShelf({ locale: locale === 'none' ? 'zh' : locale, esc, active: () => true, toast: () => {}, downloads: { start: async () => ({}) },
        api: async (action, request) => request.operation === 'status'
          ? { accepted: true, sites: [{ key: 'a-ja', name: 'Site A', language: 'ja', kind: 'novel' }], problems: list, book: null }
          : { items: [], more: false } });
      void shelf.browse();
      await until(() => document.querySelector('dialog [data-results]'), 'browse dialog');
      const note = document.querySelector('dialog .nv-source-problems');
      out[locale] = note ? [note.textContent, note.getAttribute('role')] : null;
      shelf.close();
    }
    return JSON.stringify(out);
  })()`));
  const words = {
    zh: '这些本机清单没有载入：b.json（JSON 写法有误）。这些读取组件没有启用：reader-a（有同名的更新版本，用的是新版）；读取组件文件夹（读不出来）。这些读取组件只用了一部分：reader-b（有的读取方式前面的组件已经有了，用的是前面那个）。读取组件文件夹里的文件夹超过 256 个，排在后面的没有看',
    en: 'These local lists were not loaded: b.json (not valid JSON). These reader components were not enabled: reader-a (a newer version with the same name is used instead); the reader components folder (it could not be read). These reader components are only partly used: reader-b (a component listed earlier already reads some of the same sources, so that one is used). The reader components folder holds more than 256 folders; the ones after the first 256 were not looked at',
    ja: '読み込まなかったローカルリスト：b.json（JSON の書き方が正しくありません）。有効にしなかった読み取りコンポーネント：reader-a（同じ名前の新しいバージョンを使っています）；読み取りコンポーネントのフォルダー（読み込めません）。一部だけ使っている読み取りコンポーネント：reader-b（同じ読み取り方法を前のコンポーネントがすでに持っているので、そちらを使っています）。読み取りコンポーネントのフォルダーに 256 個を超えるフォルダーがあるため、後ろのものは見ていません'
  };
  for (const locale of ['zh', 'en', 'ja']) {
    assert.deepEqual(out[locale], [words[locale], 'status'], locale + ': the browse dialog names what was left out and why');
    assert.doesNotMatch(out[locale][0], /site-code|SITE_CODE|SUPERSEDED|DUPLICATE|EACCES|FOLDERS/, locale + ': no internal path or reason code');
  }
  assert.equal(out.none, null, 'nothing left out, no notice');
});
