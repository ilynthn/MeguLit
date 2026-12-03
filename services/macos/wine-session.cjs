// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawn, execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {once} = require('node:events');
const {deploy, prefixForGame} = require('./bottle.cjs');
const {source} = require('./start-with-source.cjs');
const {bind, targetMatches} = require('./reader-events.cjs');
const execute = promisify(execFile);

function windowsPath(prefix, file) {
  const relative = path.relative(path.join(prefix, 'drive_c'), file);
  if (!relative || relative.split(path.sep).includes('..') || path.isAbsolute(relative))
    throw Error('WINE_GAME_OUTSIDE_BOTTLE');
  return 'C:\\' + relative.split(path.sep).join('\\');
}

function mappedGame(list, game) {
  return list.split('\0').some(field => field.replace(/^\n/, '') === 'n' + game);
}

async function prepare(root, target, selection, run = execute) {
  if (!targetMatches(target, target) || typeof selection.title !== 'string' || !selection.title.trim())
    throw Error('WINE_WINDOW_TITLE_REQUIRED');
  const game = fs.realpathSync(selection.game);
  const prefix = prefixForGame(game);
  const runner = selection.runner;
  if (!path.isAbsolute(runner) || !['wine', 'wine64'].includes(path.basename(runner)))
    throw Error('WINE_RUNNER_REQUIRED');
  // The mapped PE ties the CoreGraphics owner to the precise image the player selected.
  // Do not substitute a process or window name when macOS cannot see that mapping.
  const files = await run('/usr/sbin/lsof', ['-a', '-p', String(target.owner), '-d', 'txt', '-Fn0'],
    {timeout:10000, maxBuffer:4 << 20, encoding:'utf8'});
  if (!mappedGame(files.stdout, game)) throw Error('WINE_WINDOW_GAME_MISMATCH');
  const bridge = deploy(root, prefix, true);
  const env = {...process.env, WINEPREFIX:prefix};
  const args = [];
  if (fs.existsSync(path.join(prefix, 'cxbottle.conf'))) {
    env.CX_BOTTLE_PATH = path.dirname(prefix);
    args.push('--bottle', path.basename(prefix));
  }
  const cwd = path.dirname(bridge);
  const query = windowsPath(prefix, path.join(cwd, 'WineWindow.exe'));
  const {stdout} = await run(runner, [...args, query, windowsPath(prefix, game), selection.title],
    {cwd, env, timeout:30000, maxBuffer:4096, encoding:'utf8'});
  const identity = /^([1-9]\d*) ([1-9]\d*) ([1-9]\d*)$/.exec(stdout.trim());
  if (!identity) throw Error('WINE_WINDOW_CHANGED');
  const [, pid, hwnd, started] = identity;
  return {runner, cwd, env, args:[...args, windowsPath(prefix, bridge), pid, hwnd,
    path.parse(game).name, started, '--read-only']};
}

function stop(runtime) {
  const session = runtime.macWine;
  if (!session) return;
  runtime.macWine = null;
  runtime.macTextSession?.close();
  session.feed?.close();
  session.child?.stdin.end('{"type":"quit"}\n');
}

async function attach(runtime, target, selection) {
  if (runtime.macWine && !targetMatches(runtime.macWine.target, target)) stop(runtime);
  if (!selection) return bind(runtime, target, process.env.MEGULIT_READER_SOURCE);
  stop(runtime);
  const session = {target};
  runtime.macWine = session;
  try {
    const spec = await prepare(runtime.root, target, selection);
    if (runtime.macWine !== session || runtime.libraryOnly()) throw Error('WINE_WINDOW_CHANGED');
    const child = spawn(spec.runner, spec.args, {cwd:spec.cwd, env:spec.env, stdio:['pipe','pipe','ignore']});
    session.child = child;
    child.stdin.on('error', () => {});
    await once(child, 'spawn');
    const feed = await source(child.stdout, target);
    if (runtime.macWine !== session) { feed.close(); throw Error('WINE_WINDOW_CHANGED'); }
    session.feed = feed;
    runtime.macTextSession?.close();
    runtime.macTextGrantUsed = false;
    const result = bind(runtime, target, JSON.stringify(feed.grant));
    if (!result.sourceRequested) throw Error('WINE_READER_UNAVAILABLE');
    return result;
  } catch (error) {
    if (runtime.macWine === session) stop(runtime);
    throw error;
  }
}

module.exports = {attach, mappedGame, prepare, stop, windowsPath};
