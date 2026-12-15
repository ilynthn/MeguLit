// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs'), fsp = require('node:fs/promises'), os = require('node:os'), path = require('node:path'), { randomBytes } = require('node:crypto');
const { execFile, execFileSync } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const windowsTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
const coded = (code, detail = '') => Object.assign(Error(code), detail ? { detail } : {});
async function run(args, signal, binaryLimit, cwd) {
  try {
    const command = exec(fs.existsSync(windowsTar) ? windowsTar : 'tar', args, { windowsHide:true, maxBuffer:binaryLimit || 16 * 1024 ** 2,
      ...(binaryLimit ? { encoding:'buffer', timeout:120000 } : {}), ...(cwd ? { cwd } : {}),
      env:{ ...process.env, LC_ALL:'C' }, signal });
    command.child.stdin.end();
    return (await command).stdout;
  } catch (e) {
    /* A local archive that takes too long is too big or too deep to unpack here, not a network problem */
    if (signal?.aborted && signal.reason?.name === 'TimeoutError' || e.killed && !signal?.aborted) throw coded('IMPORT_EXTRACT_TIMEOUT');
    signal?.throwIfAborted();
    throw coded('IMPORT_EXTRACT_FAILED', String(e.stderr || '').trim().slice(-300));
  }
}

// Windows tar.exe takes its arguments in the ANSI code page: a name outside it (kana on an English system,
// Hangul or ♡ on a Chinese one, a user folder in another script) reaches tar as '?'. Only such paths are handed
// over as ASCII names relative to a private working folder: junctions to the archive's folder and the output
// folder, and an ASCII hard link when the archive's own name is the problem. Nothing is ever copied; a place
// that cannot hold a link or a junction (a network share, a FAT drive) gets IMPORT_ARCHIVE_PATH.
const DECODERS = { 874:'windows-874', 932:'shift_jis', 936:'gbk', 949:'euc-kr', 950:'big5', 1250:'windows-1250', 1251:'windows-1251',
  1252:'windows-1252', 1253:'windows-1253', 1254:'windows-1254', 1255:'windows-1255', 1256:'windows-1256', 1257:'windows-1257', 1258:'windows-1258' };
let codePage;
function ansiChars() {
  if (codePage !== undefined) return codePage;
  codePage = null;
  try {
    const out = execFileSync('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Nls\\CodePage', '/v', 'ACP'], { windowsHide:true, encoding:'utf8', timeout:5000 });
    const acp = Number(/ACP\s+REG_SZ\s+(\d+)/.exec(out)?.[1]);
    if (acp === 65001) return (codePage = 'all');
    const decoder = DECODERS[acp] && new TextDecoder(DECODERS[acp], { fatal:true });
    if (!decoder) return codePage;
    const chars = new Set();
    const add = bytes => { try { const text = decoder.decode(Uint8Array.from(bytes)); if ([...text].length === 1) chars.add(text); } catch {} };
    for (let a = 0x80; a <= 0xff; a++) {
      add([a]);
      if ([932, 936, 949, 950].includes(acp)) for (let b = 0x40; b <= 0xfe; b++) add([a, b]);
    }
    codePage = chars;
  } catch {}
  return codePage;
}
const plain = value => /^[\x20-\x7e]*$/.test(value);
function fits(value) {
  if (plain(value)) return true;
  const chars = ansiChars();
  return chars === 'all' || !!chars && [...value].every(char => char.charCodeAt(0) < 0x80 || chars.has(char));
}

async function withPlainPaths(archive, directory, task) {
  if (process.platform !== 'win32' || (fits(archive) && (!directory || fits(directory)))) return task(archive, directory);
  const made = [];
  /* Only the links themselves are recorded for cleanup, never a path reached through one */
  const place = async (make, link, check = link) => {
    try { await make(); made.push(link); await fsp.stat(check); }
    catch { throw coded('IMPORT_ARCHIVE_PATH'); }
  };
  let home;
  try { home = await fsp.mkdtemp(path.join(os.tmpdir(), 'megulit-tar-')); } catch { throw coded('IMPORT_ARCHIVE_PATH'); }
  const ext = plain(path.extname(archive)) ? path.extname(archive) : '';
  try {
    let name = path.basename(archive), source = path.dirname(path.resolve(archive));
    if (!fits(name)) {
      /* Same volume as the temp folder: link there; otherwise beside the archive */
      const inside = path.join(home, 'archive' + ext);
      try { await fsp.link(archive, inside); made.push(inside); name = path.basename(inside); source = ''; }
      catch {
        const beside = path.join(source, `.megulit-tar-${randomBytes(8).toString('hex')}${ext}`);
        await place(() => fsp.link(archive, beside), beside);
        name = path.basename(beside);
      }
    }
    let file = name;
    if (source) { const link = path.join(home, 'src'); await place(() => fsp.symlink(source, link, 'junction'), link, path.join(link, name)); file = 'src\\' + name; }
    let output = directory;
    if (directory) { const link = path.join(home, 'out'); await place(() => fsp.symlink(path.resolve(directory), link, 'junction'), link); output = 'out'; }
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
// A strict listing and a literal, bounded stdout stream. No untrusted member
// name is ever used to create a file. Windows tar takes ANSI arguments.
async function selectMembers(archive,signal,check,select){
  const listing=await inventory(archive,signal),entries=[];
  for(const line of listing.trimEnd().split(/\r?\n/)){
    const row=listingRow(line);
    if(!row||!['-','d'].includes(row[1])||/ link to | -> |\\/.test(row[3]))throw coded('IMPORT_EXTRACT_FAILED');
    check(row[3],row[1]==='d');
    if(row[1]==='-')entries.push({name:row[3],size:Number(row[2])});
  }
  const selected=select(entries),names=selected.map(item=>item.name);
  if(!names.length||names.some(name=>!/^[\x20-\x7e]+$/.test(name)||/^-|[*?[\]\\]/.test(name))||names.join(' ').length>24000)
    throw coded('IMPORT_ARCHIVE_PATH');
  const total=selected.reduce((n,item)=>n+item.size,0);
  const bytes=await withPlainPaths(archive,'',(file,_,cwd)=>run(['-xOf',file,...names],signal,total+1,cwd));
  if(bytes.length!==total)throw coded('IMPORT_EXTRACT_FAILED');
  let offset=0;
  return new Map(selected.map(item=>[item,bytes.subarray(offset,offset+=item.size)]));
}
const listingRow=line=>/^(\S)\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\S+\s+\S+\s(.+)$/.exec(line);
// The quick restore check (core/patch-pack.cjs) reads a pack at once. The archive is tar's standard input, so its
// path, whatever script it is in, never passes through tar's argument list.
function runSync(archive, args, maxBuffer) {
  const fd = fs.openSync(archive, 'r');
  try {
    return execFileSync(fs.existsSync(windowsTar) ? windowsTar : 'tar', args, { stdio:[fd, 'pipe', 'ignore'], windowsHide:true, maxBuffer,
      timeout:20000, env:{ ...process.env, LC_ALL:'C' } });
  } finally { fs.closeSync(fd); }
}
// Regular members as { name, size }; null when tar cannot read the file as an archive.
function inventorySync(archive) {
  let listing;
  try { listing = runSync(archive, ['--numeric-owner', '-tvf', '-'], 16 * 1024 ** 2).toString('utf8'); } catch { return null; }
  const out = [];
  for (const line of listing.trimEnd().split(/\r?\n/)) {
    const row = listingRow(line);
    if (row && row[1] === '-' && !/ link to | -> /.test(row[3])) out.push({ name:row[3], size:Number(row[2]) });
  }
  return out;
}
// The named members' bytes, one after another in the archive's order.
const contentsSync = (archive, members, maxBytes) => runSync(archive, ['-xOf', '-', ...members], maxBytes + 1);
module.exports = { extract, inventory, contents, inventorySync, contentsSync, selectMembers };
