// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 12-25: a dark empty panel with a red border came and went at the top left of recorded games. It was the frame of a headless
   Edge window (msedge.exe, 10,10 780x580), started by the browser tests; MeguLit's own background browser made the same one.
   Real Edge, no window on the desktop: where each start puts its window. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { startBrowser } = require('../services/browser/session.cjs');
const cdp = require('../services/cardinal/cdp.cjs');

const edge = ['ProgramFiles(x86)', 'ProgramFiles'].map(v => path.join(process.env[v] || '', 'Microsoft/Edge/Application/msedge.exe')).find(f => fs.existsSync(f));
const skip = edge ? false : 'Edge is not installed';
const offDesktop = (left, top) => assert.ok(left <= -30000 && top <= -30000, `the headless window is on the desktop at ${left},${top}`);

test('后台浏览器会话的窗口不落在桌面上，网页读到的窗口位置照旧', { skip }, async t => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-off-desktop-'));
  t.after(() => fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const session = await startBrowser(edge, ['--user-data-dir=' + profile, '--no-first-run'], { visible: false, agent: 'probe' });
  let seen;
  try { seen = await session.evaluate('[screenX, screenY, screen.width, screen.height]'); } finally { await session.close(); }
  assert.deepEqual(seen, [10, 10, 800, 600]);
  // Edge writes the window's last place to the profile when it closes
  const { left, top } = JSON.parse(fs.readFileSync(path.join(profile, 'Default', 'Preferences'), 'utf8')).browser.window_placement;
  offDesktop(left, top);
});

test('玩家电脑上的 Cardinal 回放同样不落在桌面上', { skip }, async () => {
  const context = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  let browser;
  try { browser = await cdp.launch({ executable: edge }); } finally { if (context !== undefined) process.env.NODE_TEST_CONTEXT = context; }
  try { offDesktop(...await browser.page.evaluate(() => [screenX, screenY])); } finally { await browser.close(); }
});

test('浏览器测试不带参数启动的 Edge 也不落在桌面上', { skip }, async t => {
  let chromium;
  try { ({ chromium } = require('./helpers/playwright.cjs')); } catch (error) { return t.skip(error.message); }
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage(), client = await page.context().newCDPSession(page);
    const { bounds } = await client.send('Browser.getWindowForTarget');
    offDesktop(bounds.left, bounds.top);
  } finally { await browser.close(); }
});
