// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 一个网页在 MeguLit 窗口里打开（2026-12-14 店主：书架这类搜索也不跳系统浏览器，也不要让人觉得 MeguLit 里单开了个浏览器）。
   书架「在原站打开」、网文书源的书页和站外搜索都走这里：session.cjs 的 app 窗口（没有地址栏和标签栏），标题是站名 · MeguLit，
   配置目录在 MeguLit 的 cache 下，不碰用户自己浏览器的数据。同一个配置目录只开一个窗口，再打开别的页就在这个窗口里换页。 */
const { startBrowser } = require('./session.cjs');
const { browserPath, launchArgs, initializeProfile } = require('./profile.cjs');
const { windowTitle } = require('./titles.cjs');

const windows = new Map();

function pageUrl(raw) {
  let url;
  try { url = new URL(String(raw ?? '')); } catch { throw Error('URL_NOT_ALLOWED'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('URL_NOT_ALLOWED');
  return url;
}

async function windowFor(profile, start) {
  const current = windows.get(profile);
  if (current && !(await current.catch(() => null))?.exited?.()) return current;
  const opening = (async () => {
    initializeProfile(profile);
    let binary;
    try { binary = browserPath(); } catch { throw Error('NOVEL_WEBSITE_BROWSER_MISSING'); }
    const browser = await start(binary, launchArgs(profile), { visible: true, app: true });
    browser.onExit(() => { if (windows.get(profile) === opening) windows.delete(profile); });
    return browser;
  })();
  windows.set(profile, opening);
  opening.catch(() => { if (windows.get(profile) === opening) windows.delete(profile); });
  return opening;
}

async function openPage({ profile, url: raw, locale = 'zh', start = startBrowser }) {
  const url = pageUrl(raw);
  const browser = await windowFor(profile, start);
  await browser.title(windowTitle('site', locale, url.hostname));
  await browser.navigate(url.href);
  await browser.show().catch(() => {});
  return { opened: true };
}

async function closePages() {
  const open = [...windows.values()];
  windows.clear();
  await Promise.all(open.map(async opening => (await opening.catch(() => null))?.close().catch(() => {})));
}

module.exports = { openPage, closePages, pageUrl };
