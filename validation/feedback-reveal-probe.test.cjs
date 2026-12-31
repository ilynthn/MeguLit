// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { launch } = require('../services/cardinal/cdp.cjs');

const web = path.join(__dirname, '..', 'web');
const origin = 'https://feedback.test';
const name = 'MeguLit日志_示例_v1.0_20261130-0900.zip';
const harness = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="grimoire.css"><link rel="stylesheet" href="settings-grimoire.css"><script type="module">
import { openFeedback, openGuide } from './feedback-ui.js';
import { openAdaptationOverview } from './adaptation-overview.js';
window.calls = []; window.messages = [];
const api = async (action, params) => {
  calls.push([action, params]);
  switch (action) {
    case 'logs_export_desktop': case 'logs_export_reveal': case 'feedback_scrub': return window.logService(action, params);
    case 'diagnostics_build_all': return {path: 'diagnostics.zip'};
    case 'diagnostics_upload': return window.textOnly ? {state: 'failed'} : {state: 'uploaded', issueUrl: 'https://github.com/o/r/issues/4321', id: 'abc'};
    case 'feedback_send': return {ok: true};
    case 'feedback_context': return {game: {id: '7', title: 'サクラノ詩', engine: 'kirikiri'}, games: [{id: '7', title: 'サクラノ詩', engine: 'kirikiri'}, {id: '8', title: '千恋＊万花', engine: 'yuris'}], yui: {enabled: true, choice: 'default', latest: {type: 'download-network', previous: 'download-downloading', ms: 5200, at: new Date().toISOString(), reasonCode: 'network', site: 'private', stage: 'downloading'}}};
    case 'site_updates': return [];
    case 'adaptation_overview': return {games: [{id: '7', title: 'Example', reading: 'no-text', zeroLatency: 'none'}]};
    case 'adapter_probe_status': return {state: 'done', total: 1, done: 1};
    default: return {};
  }
};
const options = {api, locale: 'zh', toast: text => messages.push(text), esc: text => String(text)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')};
window.openFixture = (entry, locale) => {
  const open = {feedback: openFeedback, guide: openGuide, library: openAdaptationOverview}[entry];
  return open({...options, locale, tab: 'report'});
};
</script>`;

test('feedback actions and manual adaptation in Edge', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-feedback-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  const env = {MEGULIT_ROOT: root, MEGULIT_WORK: root};
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const desktop = path.join(root, 'Desktop');
  fs.mkdirSync(desktop);
  const file = path.join(desktop, name);
  const launches = [];
  let spawnError;
  const childProcess = require('node:child_process');
  t.mock.method(require('../core/explorer.cjs'), 'elevated', async () => false);
  t.mock.method(childProcess, 'execFileSync', () => Buffer.from(`    Desktop    REG_SZ    ${desktop}`));
  t.mock.method(childProcess, 'spawn', (exe, args) => {
    launches.push([exe, args]);
    const child = new EventEmitter();
    child.unref = () => {};
    queueMicrotask(() => spawnError ? child.emit('error', Error('ENOENT')) : child.emit('spawn'));
    return child;
  });
  const { dispatch } = require('../services/bridge.cjs');
  const browser = await launch();
  const { page } = browser;
  try {
    await page.exposeFunction('logService', (action, params) =>
      action === 'logs_export_desktop' ? { path: file, name } : dispatch({action, ...params}));
    page.route(url => {
      if (new URL(url).origin !== origin) return 'abort';
      const pathname = new URL(url).pathname;
      if (pathname === '/') return {body: harness, headers: {'content-type': 'text/html; charset=utf-8'}};
      if (/^\/[\w-]+\.css$/.test(pathname) && fs.existsSync(path.join(web, pathname))) {
        return {body: fs.readFileSync(path.join(web, pathname)), headers: {'content-type': 'text/css'}};
      }
      if (!/^\/[\w-]+\.js$/.test(pathname)) return 'abort';
      return {body: fs.readFileSync(path.join(web, pathname)), headers: {'content-type': 'text/javascript'}};
    });
    const open = async (entry, locale = 'zh') => {
      await page.goto(origin);
      await page.evaluate(async ([entry, locale]) => { await window.openFixture(entry, locale); }, [entry, locale]);
    };
    const click = selector => page.evaluate(selector => document.querySelector(selector).click(), selector);
    const exportLog = async locale => {
      await open('feedback', locale);
      fs.writeFileSync(file, 'fixture');
      await page.evaluate(() => { document.querySelector('.feedback-text').value = 'example'; });
      /* the window's own type and text name the problem: no second question */
      await click('[data-export]');
      await page.waitForFunction(() => !document.querySelector('[data-export-reveal]').hidden);
    };
    const readResult = () => page.evaluate(() => document.querySelector('.feedback-export-result span').innerText);
    const reveal = () => page.evaluate(async () => { await document.querySelector('[data-export-reveal]').onclick(); });
    await t.test('a deleted log package is explained beside the reveal button', async () => {
      await exportLog('zh');
      fs.unlinkSync(file);
      await reveal();
      assert.equal(launches.length, 0);
      assert.equal(await readResult(), '日志包已经不在桌面了，可能被移动或删掉了');
    });
    await t.test('Explorer launch failure shows the filename beside the reveal button', async () => {
      await exportLog('en');
      spawnError = true;
      await reveal();
      assert.equal(await readResult(), `Couldn't open the folder. The log package is on your desktop: ${name}`);
    });
    await t.test('an existing package is still selected through Explorer', async () => {
      await exportLog('ja');
      spawnError = false;
      const saved = await readResult();
      await reveal();
      assert.deepEqual(launches.at(-1), ['explorer.exe', [`/select,"${file}"`]]);
      assert.equal(await readResult(), saved);
    });
    for (const [entry, button] of [['feedback', '[data-send]'], ['guide', '[data-report]']]) {
      for (const textOnly of [false, true]) {
        await t.test(`${entry}: ${textOnly ? 'text-only fallback' : 'full upload'} succeeds without starting a probe`, async () => {
          await open(entry);
          const result = await page.evaluate(async ({button, textOnly}) => {
            window.textOnly = textOnly;
            document.querySelector('.feedback-text').value = 'example';
            await document.querySelector(button).onclick();
            /* the feedback window shows what will be sent first; the second press sends */
            if (button === '[data-send]') await document.querySelector(button).onclick();
            await import('./adapter-probe-ui.js');
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return {message: messages[0], probes: calls.filter(([action]) => action === 'adapter_probe_start')};
          }, {button, textOnly});
          assert.equal(result.message, textOnly ? '日志没传上去，但你写的原因已经收到了，谢谢！' : '已收到，谢谢！作者会尽快看');
          assert.deepEqual(result.probes, []);
        });
      }
    }
    await t.test('the window: no Yui checkbox, the game filled in, the hint follows the type, a preview, then the ticket', async () => {
      await open('feedback');
      await page.waitForFunction(() => document.querySelector('[data-game]').value === '7');
      const state = await page.evaluate(async () => {
        const d = document.querySelector('dialog.fb-sheet');
        const out = {checkboxes: d.querySelectorAll('input[type=checkbox]').length, yuiText: /Yui/.test(d.querySelector('.fb-body').innerText.replace(d.querySelector('[data-yui-seen]').innerText, '')),
          game: d.querySelector('[data-game]').selectedOptions[0].textContent, seen: d.querySelector('[data-yui-seen]').hidden ? '' : d.querySelector('[data-yui-seen]').innerText,
          groups: [...d.querySelectorAll('.fb-group-name')].map(n => n.textContent), icons: d.querySelectorAll('.fb-chip svg').length, chips: d.querySelectorAll('.fb-chip').length,
          export: d.querySelector('.fb-export').innerText};
        d.querySelector('[data-issue="choices"]').click();
        out.hint = d.querySelector('.feedback-text').placeholder;
        d.querySelector('[data-game]').value = '8';
        d.querySelector('.feedback-text').value = '第二章的选项没有翻译，游戏放在 \\\\NAS-HOME\\share\\games，网盘 smb://bob:pw@nas/x?pwd=ab12';
        d.querySelector('.feedback-contact').value = 'QQ 12345678';
        await d.querySelector('[data-send]').onclick();
        out.preview = d.querySelector('[data-step="preview"]').hidden ? '' : d.querySelector('[data-preview]').innerText;
        out.rows = Object.fromEntries([...d.querySelectorAll('[data-preview] > div')].map(n => [n.querySelector('dt').textContent, n.querySelector('dd').textContent]));
        out.scrubbed = d.querySelector('.fb-scrubbed').innerText;
        calls.length = 0;
        await d.querySelector('[data-send]').onclick();
        out.ticket = d.querySelector('[data-result-ticket]').innerText;
        out.upload = calls.find(([action]) => action === 'diagnostics_upload')?.[1];
        out.sentAlso = calls.filter(([action]) => action === 'feedback_send').length;
        out.history = JSON.parse(localStorage.getItem('megulit.feedbackHistory') || '[]')[0];
        return out;
      });
      assert.equal(state.checkboxes, 0, 'no checkbox of any kind');
      assert.equal(state.yuiText, false, 'no Yui consent text in the window');
      assert.equal(state.game, 'サクラノ詩');
      assert.match(state.seen, /Yui 记下了最近一次故障：下载失败（network）/);
      assert.deepEqual(state.groups, ['启动和运行', '台词与翻译', '其他']);
      assert.equal(state.icons, state.chips);
      assert.match(state.export, /1131267542/);assert.match(state.export, /@lazydoll/);
      assert.equal(state.hint, '是哪个场景的选项？截一张图会很有帮助');
      assert.match(state.preview, /选项没翻译/);assert.match(state.preview, /千恋＊万花/);assert.match(state.preview, /第二章的选项没有翻译/);
      assert.match(state.scrubbed, /QQ 号/);
      /* review D: the preview is the scrubbed text that goes out, Yui's line in full, the contact apart */
      assert.doesNotMatch(state.preview, /NAS-HOME|bob:pw|ab12/, 'the preview shows the scrubbed text');
      assert.match(state.rows['说明'], /<unc>/);assert.match(state.rows['说明'], /smb:\/\/<user>@nas/);
      assert.equal(state.rows['最近故障'], state.upload.meta.note.split('\n\n').at(-1), 'the Yui line in the preview is the one sent');
      assert.match(state.rows['最近故障'], /download-network · 上一步 download-downloading · 5200 ms · 原因码 network · 站点 private · 阶段 downloading/);
      assert.equal(state.upload.meta.note, ['选项没翻译', state.rows['说明'], state.rows['游戏'], state.rows['最近故障']].join('\n\n'), 'what is sent is what the preview showed');
      assert.doesNotMatch(state.upload.meta.note, /12345678|联系方式/, 'the contact is not in the note that becomes the public issue');
      assert.equal(state.upload.meta.contact, 'QQ 12345678');
      assert.match(state.scrubbed, /附件/);assert.match(state.scrubbed, /公开的 GitHub issue/);assert.match(state.scrubbed, /30 天/);assert.match(state.scrubbed, /只有维护者能看到/);
      assert.equal(state.ticket, '单号 #4321');
      assert.equal(state.upload.meta.game.title, '千恋＊万花');
      assert.match(state.upload.meta.note, /\[Yui\] download-network/);
      assert.equal(state.history.ticket, '#4321');
    });
    await t.test('the library overview still starts a manual check', async () => {
      await open('library');
      await click('[data-probe="7"]');
      await page.waitForFunction(() => document.querySelector('.probe-now')?.innerText.includes('检查完成'));
      assert.deepEqual(await page.evaluate(() => calls.filter(([action]) => action === 'adapter_probe_start')),
        [['adapter_probe_start', {ids: ['7'], reason: 'overview', force: true}]]);
    });
  } finally {
    await browser.close();
  }
});
