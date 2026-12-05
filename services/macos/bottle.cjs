// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const execute = promisify(execFile);

// The same distribution layout used by HookBridge to select its unified PE runtime.
const bridgePayload = [
  'native/HookBridge.exe', 'native/HookInjector32.exe', 'native/HookInjector64.exe', 'native/D3D9Probe.exe',
  'runtime/megulithook/MeguLitHost64.dll', 'runtime/megulithook/MeguLitHook32.dll',
  'runtime/megulithook/MeguLitHook64.dll', 'runtime/megulithook/LunaTmpFontLoader.dll',
  'runtime/megulithook/components.json'
];
const payload = [...bridgePayload, 'native/WineWindow.exe'];

function prefixForGame(executable, explicitPrefix) {
  if (!path.isAbsolute(executable) || path.extname(executable).toLowerCase() !== '.exe' ||
      !fs.statSync(executable, {throwIfNoEntry:false})?.isFile()) throw Error('INVALID_EXECUTABLE');
  const game = fs.realpathSync(executable);
  for (let dir = path.dirname(game); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (path.basename(dir).toLowerCase() !== 'drive_c') continue;
    const base = path.dirname(dir);
    if (fs.statSync(path.join(base, 'system.reg'), {throwIfNoEntry:false})?.isFile()) return base;
  }
  if (explicitPrefix && path.isAbsolute(explicitPrefix)) {
    const base = fs.realpathSync(explicitPrefix);
    if (fs.statSync(path.join(base, 'system.reg'), {throwIfNoEntry:false})?.isFile() &&
        fs.lstatSync(path.join(base, 'drive_c'), {throwIfNoEntry:false})?.isDirectory()) return base;
  }
  throw Error('WINE_BOTTLE_REQUIRED');
}

function ownDirectory(dir) {
  try { fs.mkdirSync(dir, {mode:0o700}); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  if (!fs.lstatSync(dir).isDirectory()) throw Error('WINE_BRIDGE_DESTINATION_INVALID');
}

function deploy(root, prefix, withWindowQuery = false) {
  const drive = path.join(prefix, 'drive_c');
  if (!fs.lstatSync(drive).isDirectory()) throw Error('WINE_BRIDGE_DESTINATION_INVALID');
  const names = withWindowQuery ? payload : bridgePayload;
  const files = names.map(name => {
    const src = path.join(root, name);
    if (!fs.statSync(src, {throwIfNoEntry:false})?.isFile()) throw Error('WINE_BRIDGE_MISSING');
    return {name, data:fs.readFileSync(src)};
  });
  const digest = createHash('sha256');
  for (const {name,data} of files) digest.update(name).update(createHash('sha256').update(data).digest());
  const parent = path.join(drive, 'MeguLit-Bridge');
  ownDirectory(parent);
  // The legacy PE loader also needs space to append its dependency names below MAX_PATH.
  const dest = path.join(parent, digest.digest('hex').slice(0, 32));
  if (!fs.existsSync(dest)) {
    const staging = fs.mkdtempSync(path.join(parent, '.prepare-'));
    try {
      for (const {name,data} of files) {
        const target = path.join(staging, name);
        fs.mkdirSync(path.dirname(target), {recursive:true});
        fs.writeFileSync(target, data, {flag:'wx'});
      }
      try { fs.renameSync(staging, dest); } catch (e) {
        if (!fs.existsSync(dest)) throw e;
      }
    } finally { fs.rmSync(staging, {recursive:true, force:true}); }
  }
  // An existing deployment can be reused only while its loader directories still
  // contain exactly the files copied from the selected application distribution.
  function verify(dir, relative) {
    if (!fs.lstatSync(dir).isDirectory()) throw Error('WINE_BRIDGE_CHANGED');
    const expected = files.filter(f => f.name.startsWith(relative));
    const children = new Set(expected.map(f => f.name.slice(relative.length).split('/')[0]));
    const actual = fs.readdirSync(dir);
    if (actual.length !== children.size || actual.some(name => !children.has(name))) throw Error('WINE_BRIDGE_CHANGED');
    for (const name of actual) {
      const file = expected.find(f => f.name === relative + name);
      const here = path.join(dir, name);
      if (!file) verify(here, relative + name + '/');
      else if (!fs.lstatSync(here).isFile() || !fs.readFileSync(here).equals(file.data)) throw Error('WINE_BRIDGE_CHANGED');
    }
  }
  // The bridge writes per-session state alongside these two trees, never to them.
  if (!fs.lstatSync(dest).isDirectory()) throw Error('WINE_BRIDGE_CHANGED');
  for (const name of ['native', 'runtime']) {
    verify(path.join(dest, name), name + '/');
  }
  return path.join(dest, 'native', 'HookBridge.exe');
}

// Use the Wine binary chosen by the player. Never select a different engine just
// because a command with the same name is on PATH.
async function probe(prefix, bridge, runner, run = execute) {
  if (!path.isAbsolute(runner)) throw Error('WINE_RUNNER_REQUIRED');
  const relative = path.relative(path.join(prefix, 'drive_c'), bridge);
  const windowsPath = 'C:\\' + relative.split(path.sep).join('\\');
  const crossover = fs.existsSync(path.join(prefix, 'cxbottle.conf'));
  const args = crossover ? ['--bottle', path.basename(prefix), windowsPath, '--probe'] : [windowsPath, '--probe'];
  const env = {...process.env, WINEPREFIX:prefix};
  if (crossover) env.CX_BOTTLE_PATH = path.dirname(prefix);
  const {stdout} = await run(runner, args, {env, cwd:path.dirname(bridge), timeout:30000, maxBuffer:256*1024});
  for (const line of stdout.split(/\r?\n/)) {
    let value;
    try { value = JSON.parse(line); } catch { continue; }
    if (value?.type === 'probe' && value.available === true && Number.isSafeInteger(value.exports) && value.exports > 0)
      return value.exports;
  }
  throw Error('WINE_BRIDGE_PROBE_FAILED');
}

module.exports = {prefixForGame, deploy, probe, payload};
