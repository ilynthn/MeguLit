// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const fs = require('node:fs/promises'), path = require('node:path');
const zip = require('../../core/zip-extract.cjs');
const tar = require('../../core/system-archive.cjs');
const { nameOK } = require('./paths.cjs');
const { error } = require('../remote-connections.cjs');

async function space(directory, bytes, statfs = fs.statfs) {
  const disk = await statfs(directory);
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > disk.bsize * disk.bavail) throw error('SPACE');
}
// Reject ambiguous Windows paths before creating anything. Directories may also be implied by files.
function checkedTree() {
  const paths = new Map();
  return (name, directory) => {
    const parts = name.replace(/\/$/, '').split('/');
    if (!parts.every(nameOK) || parts.length > 128) throw error('PATH');
    let current = '';
    for (const [index, part] of parts.entries()) {
      current += '/' + part;
      const key = current.toLowerCase(), dir = index < parts.length - 1 || directory;
      const existing = paths.get(key);
      if (existing && (existing.name !== current || !dir || !existing.dir)) throw error('PATH');
      paths.set(key, { name:current, dir });
    }
  };
}
async function unpack(archive, name, output, signal, {split=false,password,use7z=false}={}) {
  const seven=require('../../core/seven-zip.cjs'), command=seven.sevenZip();
  const useSeven=async()=>{
    if (!command) throw error('SEVENZIP');
    return seven.unpack(command,archive,output,{signal,password,check:checkedTree(),space});
  };
  if (use7z || split || password || command && /\.(7z|rar)$/i.test(name)) return useSeven();
  const check = checkedTree();
  let total = 0;
  if (/\.zip$/i.test(name)) {
    const list = await zip.entries(archive, { maxIndex:16 * 1024 ** 2, maxEntries:100000 });
    if (list.some(m=>m.flag & 0x41)) return useSeven();
    for (const member of list) {
      const relative = member.name.replace(/\\/g, '/'), dir = relative.endsWith('/');
      check(relative, dir);
      if (!Number.isSafeInteger(member.usize) || member.usize < 0 || member.flag & 0x41 || ![0,8].includes(member.method)) throw error('FORMAT');
      total += member.usize;
    }
    await space(output,total);
    await zip.extract(archive, output, { list, verify:true, signal }); return;
  }
  const file = await fs.open(archive, 'r');
  let signature;
  try { const h = Buffer.alloc(8); await file.read(h); signature = h.toString('hex'); } finally { await file.close(); }
  if (!signature.startsWith('377abcaf271c') && !signature.startsWith('526172211a07')) throw error('FORMAT');
  const listing = await tar.inventory(archive, signal);
  for (const line of listing.trimEnd().split(/\r?\n/)) {
    const row = /^([-d])\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\S+\s+\S+\s(.+)$/.exec(line);
    if (!row || / link to | -> |\\/.test(row[3])) throw error('FORMAT');
    check(row[3], row[1] === 'd'); total += Number(row[2]);
  }
  await space(output,total);
  await tar.extract(archive, output, { exclusive:true, signal });
}

async function register(root, directory, title, executable) {
  const lib = require('../../core/library.cjs');
  const found = executable ? {exe:executable,dir:path.dirname(executable),engine:lib.engineOf(path.dirname(executable))} : lib.findGame(directory);
  if (!found?.exe) return null;
  const game = lib.playableGame({ source:'folder', dir:found.dir, exe:found.exe, engine:found.engine?.name || '',
    title, names:lib.searchNames(title), variants:lib.findVariants(directory) });
  if (executable) game.exe=executable;
  const library = require('../library.cjs');
  await library.reconcile(root, [game], { responsive:true });
  const db = require('../store.cjs').openStore(root);
  try { return library.activeGameForProgram(db, game.exe)?.id || null; } finally { db.close(); }
}
module.exports = { space, checkedTree, unpack, register };
