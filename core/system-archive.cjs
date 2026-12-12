// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), fsp = require('node:fs/promises'), os = require('node:os'), path = require('node:path'), { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const windowsTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
async function run(args, signal, binaryLimit, cwd) {
  try {
    const command = exec(fs.existsSync(windowsTar) ? windowsTar : 'tar', args, { windowsHide:true, maxBuffer:binaryLimit || 16 * 1024 ** 2,
      ...(binaryLimit ? { encoding:'buffer', timeout:120000 } : {}), ...(cwd ? { cwd } : {}),
      env:{ ...process.env, LC_ALL:'C' }, signal });
    command.child.stdin.end();
    return (await command).stdout;
  } catch (e) { signal?.throwIfAborted(); throw Object.assign(Error('IMPORT_EXTRACT_FAILED'), { detail:String(e.stderr || '').trim().slice(-300) }); }
}

// Windows tar.exe takes its arguments in the ANSI code page: a name outside it (kana on an English system,
// Hangul or ♡ on a Chinese one, a user folder in another script) reaches tar as '?'. Such paths are handed over
// as ASCII names relative to a private working folder: junctions to the archive's folder and the output folder,
// and an ASCII hard link when the archive's own name is the problem (a copy when the volume has no hard links).
const plain = value => /^[\x20-\x7e]*$/.test(value);
async function withPlainPaths(archive, directory, task) {
  if (process.platform !== 'win32' || (plain(archive) && (!directory || plain(directory)))) return task(archive, directory);
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'megulit-tar-'));
  const ext = plain(path.extname(archive)) ? path.extname(archive) : '';
  const made = [];
  try {
    let name = path.basename(archive), source = path.dirname(path.resolve(archive));
    if (!plain(name)) {
      /* Same volume as the temp folder: link there. Otherwise beside the archive, and a copy as the last resort */
      const inside = path.join(home, 'archive' + ext), beside = path.join(source, `.megulit-tar-${process.pid}-${Date.now().toString(36)}${ext}`);
      try { await fsp.link(archive, inside); made.push(inside); name = path.basename(inside); source = ''; }
      catch {
        try { await fsp.link(archive, beside); made.push(beside); name = path.basename(beside); }
        catch { await fsp.copyFile(archive, inside); made.push(inside); name = path.basename(inside); source = ''; }
      }
    }
    let file = name;
    if (source) { await fsp.symlink(source, path.join(home, 'src'), 'junction'); made.push(path.join(home, 'src')); file = 'src\\' + name; }
    let output = directory;
    if (directory) { await fsp.symlink(path.resolve(directory), path.join(home, 'out'), 'junction'); made.push(path.join(home, 'out')); output = 'out'; }
    return await task(file, output, home);
  } finally {
    /* Junctions and links are removed one by one, never recursively, so nothing behind them is touched */
    for (const item of made.reverse()) await fsp.unlink(item).catch(() => {});
    await fsp.rmdir(home).catch(() => {});
  }
}

const extract = (archive, directory, { signal, exclusive = false } = {}) => withPlainPaths(archive, directory, (file, output, cwd) => run(exclusive
  ? ['-xkf', file, '--no-same-owner', '--no-same-permissions', '-C', output]
  : ['-xf', file, '-C', output], signal, undefined, cwd));
const inventory = (archive, signal) => withPlainPaths(archive, '', (file, _, cwd) => run(['--numeric-owner', '-tvf', file], signal, undefined, cwd));
// Read regular members in archive order without writing untrusted member names to disk.
const contents = (archive, maxBytes, signal) => withPlainPaths(archive, '', (file, _, cwd) => run(['-xOf', file], signal, maxBytes, cwd));
module.exports = { extract, inventory, contents };
