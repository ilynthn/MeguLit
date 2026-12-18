// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const crypto = require('node:crypto');
const path = require('node:path');
const steam = require('../core/steam-owned.cjs');

/* 只供同一服务内的列表比较。密钥随进程生成，不把路径、命令行或可离线猜测的路径摘要交给页面。 */
const secret = crypto.randomBytes(32);
function program(value) {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) return '';
  if (/^[a-z]:[\\/]/i.test(value)) return path.win32.normalize(value).toLowerCase();
  return process.platform !== 'win32' && value.startsWith('/') && !value.startsWith('//') ? path.posix.normalize(value) : '';
}

/* 发现来源、扫描目录的 key、标题和阅读经历都不决定启动目标。
   参数必须逐项相同，不能用空格拼接或排序。保留明确指定的版本、启动方式和单项设置。 */
const fields = [
  'args', 'arguments', 'launchArgs', 'launchArguments', 'commandLine', 'launchOptions',
  'target', 'targetExe', 'launchTarget', 'originalFor', 'workingDirectory', 'cwd', 'env',
  'edition', 'version', 'releaseId', 'part', 'variant', 'contentLanguage', 'settings', 'launchSettings'
];
function choices(data) {
  return fields.map(key => {
    const value = data[key];
    return value === '' || (Array.isArray(value) && !value.length) ? null : value;
  });
}

/* 自动加入系列的记录也能在编辑器里改版本，成员的来源不会随之变化。
   只忽略和自动生成结果一致的标签。无法确认的旧标签保留，不写回系列或另设标记。 */
function editionLabel(row, original) {
  const label = row.entry_edition || '';
  if (!label || row.entry_membership !== 'automatic') return label;
  const entry = { row, o: original };
  const generated = require('./library-dedupe.cjs').edition(entry, [entry], require('../core/library.cjs').isTranslated);
  if (label === generated) return '';
  const folder = path.basename(original.library?.dir || path.dirname(row.executable));
  return folder !== generated && label === (generated + ' · ' + folder).slice(0, 100) ? '' : label;
}

function entryKeys(rows, findVisible) {
  const visible = new Map(rows.filter(row => row.hidden_at == null && row.removed_at == null)
    .map(row => [row.id, program(row.executable)]));
  const routes = new Map();
  function steamTarget(exe, library) {
    /* 手动或文件夹扫描到的 Steam 安装也经 Steam 启动。与 bridge 的判定共用同一来源；
       同一安装下的同一路由只查一次，普通本地程序不探测 Steam 文件。 */
    const root = steam.installRoot(exe);
    if (!root) return '';
    const id = library.source === 'steam' ? library.appid : '';
    const route = JSON.stringify([root, id]);
    if (!routes.has(route)) routes.set(route, steam.launchAppid(exe, library));
    return routes.get(route);
  }

  return (row, original) => {
    const exe = program(row.executable);
    if (!exe || row.hidden_at != null || row.removed_at != null || !original || typeof original !== 'object' || Array.isArray(original)) return '';
    const library = original.library ?? {};
    if (typeof library !== 'object' || Array.isArray(library)) return '';
    const script = program(library.launchScript), via = program(library.launchVia);
    if ((library.launchScript && !script) || (library.launchVia && !via)) return '';
    const emulator = library.emulator;
    /* 不读取模拟器的个人配置来猜目标。缺少可辨认的游戏就保留独立入口。 */
    if (emulator && (!emulator.key || (emulator.file ? !program(emulator.file) : !emulator.titleId))) return '';
    const target = emulator && [emulator.kind, emulator.key, emulator.titleId, program(emulator.file), choices(emulator)];
    // 恢复日文时自动记录的语言和转区不代表新发行版。保留用户指定的转区和可切换的语言入口
    const restored = library.originalExecutableVerified && library.contentLanguage === 'ja' && !library.languageExecutables;
    // 旧记录没有保存恢复前的转区，新记录用空串表示默认值。两者都按 auto 比较，明确的 off 保留
    const autoSwitched = restored && !library.localeUserSet && library.localeMode === 'japanese';
    const locale = autoSwitched ? library.localeBeforeJapanese || 'auto' : library.localeMode || (library.localeJapanese ? 'japanese' : 'auto');
    // 旧的原文来源被重扫到目标程序上时，它已经指向同一份安装。其他导入关系仍要区分
    const linked = library.missing && typeof library.originalFor === 'string' &&
      (visible.get(library.originalFor) ?? program(findVisible?.(library.originalFor))) === exe;
    const options = { ...library };
    if (restored) delete options.contentLanguage;
    if (linked) delete options.originalFor;
    const signature = [exe, steamTarget(row.executable, library), script, via, target,
      locale, editionLabel(row, original),
      choices(original), choices(options)];
    return crypto.createHmac('sha256', secret).update(JSON.stringify(signature)).digest('hex');
  };
}

module.exports = { entryKeys };
