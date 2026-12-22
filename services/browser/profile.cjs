// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 内置浏览器用哪个程序、哪个配置目录、什么启动参数。配置目录都在 MeguLit 的 cache 下，登录状态只留在那里，不读也不写用户
   自己浏览器的数据。书架来源和游戏库的清单入口共用（services/browser/session.cjs 的说明）。 */
const fs = require('node:fs');
const path = require('node:path');

function browserPath() {
  const locations = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean);
  for (const vendor of ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe']) {
    for (const root of locations) {
      const file = path.join(root, vendor);
      if (fs.existsSync(file)) return file;
    }
  }
  throw Error('NOVEL_WEBSITE_BROWSER_MISSING');
}

function launchArgs(profile, proxy, mode) {
  const args = ['--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-sync'];
  if (mode === 'direct') args.push('--no-proxy-server');
  if (mode === 'proxy') args.push('--proxy-server=' + proxy);
  return args;
}

function initializeProfile(profile, incoming) {
  const prefs = path.join(profile, 'Default', 'Preferences');
  fs.mkdirSync(path.dirname(prefs), { recursive: true });
  if (incoming) fs.mkdirSync(incoming, { recursive: true });
  if (fs.existsSync(prefs)) return;
  fs.writeFileSync(prefs, JSON.stringify({
    ...(incoming ? { download: { default_directory: incoming, directory_upgrade: true, prompt_for_download: false } } : {}),
    plugins: { always_open_pdf_externally: true }
  }), { flag: 'wx' });
}

module.exports = { browserPath, launchArgs, initializeProfile };
