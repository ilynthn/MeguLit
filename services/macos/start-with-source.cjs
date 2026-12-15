// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {execFileSync,spawn} = require('node:child_process');
const fs = require('node:fs');
const {randomBytes} = require('node:crypto');
const {once} = require('node:events');
const {pipeline} = require('node:stream/promises');
const net = require('node:net');
const path = require('node:path');
const {authentic, dialogue, lines, proof, targetMatches} = require('./reader-events.cjs');

// Feed the existing bridge's stdout to the shell without giving either end any
// control over the game. A second source needs a separate explicit pairing.
async function source(input, target) {
  if (!targetMatches(target, target)) throw Error('INVALID_MAC_WINDOW');
  const key = randomBytes(32).toString('hex');
  const peers = new Set();
  let paired = false;
  const server = net.createServer(socket => {
    peers.add(socket);
    socket.on('close', () => peers.delete(socket));
    socket.on('error', () => {});
    socket.setTimeout(5000, () => socket.destroy());
    let header = Buffer.alloc(0);
    function authenticate(bytes) {
      if (header.length + bytes.length > 65) { socket.destroy(); return; }
      header = Buffer.concat([header, bytes]);
      if (header.length < 65) return;
      if (paired || header[64] !== 10 || !authentic(header.toString('ascii', 0, 64), proof(key, 'reader'))) {
        socket.destroy();
        return;
      }
      paired = true;
      socket.removeListener('data', authenticate);
      socket.on('data', () => socket.destroy());
      socket.setTimeout(0);
      server.close();
      for (const other of peers) if (other !== socket) other.destroy();
      socket.write(proof(key, 'source') + '\n');
      const frames = async function* () {
        // The production bridge can send large thread inventories alongside dialogue.
        for await (const line of lines(input, {skipOversize:true})) {
          let record;
          try { record = dialogue(JSON.parse(line)); } catch { continue; }
          if (record) yield JSON.stringify(record) + '\n';
        }
      };
      socket.once('close', () => input.destroy());
      pipeline(frames(), socket).catch(() => socket.destroy());
    }
    socket.on('data', authenticate);
  });
  server.maxConnections = 8;
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const close = () => {
    if (server.listening) server.close();
    for (const socket of peers) socket.destroy();
    input.destroy();
  };
  return {grant:{version:1, ...target, key, port:server.address().port}, close};
}

function shellLaunch(directory, readPlist = (file, key) =>
  execFileSync('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', file], {encoding:'utf8'}).trim()) {
  const root = fs.realpathSync(directory);
  if (path.extname(root) !== '.app') return {executable:path.join(root, 'megulit'), cwd:root, env:{MEGULIT_ROOT:root}};
  const plist = path.join(root, 'Contents', 'Info.plist');
  const name = readPlist(plist, 'CFBundleExecutable');
  if (!['app.megulit.developer', 'app.megulit'].includes(readPlist(plist, 'CFBundleIdentifier')) ||
      !name || /[/\\]/.test(name) || name === '.' || name === '..') throw Error('INVALID_MEGULIT_BUNDLE');
  const bin = path.join(root, 'Contents', 'MacOS');
  const executable = fs.realpathSync(path.join(bin, name));
  if (path.dirname(executable) !== bin) throw Error('INVALID_MEGULIT_BUNDLE');
  const fd = fs.openSync(executable,'r'), header = Buffer.alloc(4);
  try { fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
  if (!['cffaedfe','feedfacf','cafebabe','bebafeca','cafebabf','bfbafeca'].includes(header.toString('hex')))
    throw Error('INVALID_MACH_O');
  // A bundle chooses its own external profile and resource links.
  return {executable, cwd:path.dirname(root), env:{}};
}

async function main(args) {
  if (process.platform !== 'darwin' || args.length !== 3 || process.stdin.isTTY) {
    throw Error('Pipe bridge JSON lines into: node start-with-source.cjs <MeguLit.app or staged shell directory> <macOS owner PID> <CGWindowID>');
  }
  const [directory, owner, windowID] = args;
  const feed = await source(process.stdin, {owner:Number(owner), windowID:Number(windowID)});
  try {
    const shell = shellLaunch(directory);
    const child = spawn(shell.executable, [], {cwd:shell.cwd, stdio:['ignore','inherit','inherit'],
      env:{...process.env, ...shell.env, MEGULIT_READER_SOURCE:JSON.stringify(feed.grant)}});
    const [code] = await once(child, 'close');
    process.exitCode = code ?? 1;
  } finally { feed.close(); }
}
if (require.main === module) main(process.argv.slice(2)).catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
module.exports = {source, main, shellLaunch};
