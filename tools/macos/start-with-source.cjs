// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {spawn} = require('node:child_process');
const {randomBytes} = require('node:crypto');
const {once} = require('node:events');
const {pipeline} = require('node:stream/promises');
const net = require('node:net');
const path = require('node:path');
const {authentic, dialogue, lines, proof, targetMatches} = require('../../services/macos/reader-events.cjs');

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
        for await (const line of lines(input)) {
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

async function main(args) {
  if (process.platform !== 'darwin' || args.length !== 3 || process.stdin.isTTY) {
    throw Error('Pipe bridge JSON lines into: node start-with-source.cjs <staged shell directory> <macOS owner PID> <CGWindowID>');
  }
  const [directory, owner, windowID] = args;
  const feed = await source(process.stdin, {owner:Number(owner), windowID:Number(windowID)});
  try {
    const root = path.resolve(directory);
    const child = spawn(path.join(root, 'megulit'), [], {cwd:root, stdio:['ignore','inherit','inherit'],
      env:{...process.env, MEGULIT_ROOT:root, MEGULIT_READER_SOURCE:JSON.stringify(feed.grant)}});
    const [code] = await once(child, 'close');
    process.exitCode = code ?? 1;
  } finally { feed.close(); }
}
if (require.main === module) main(process.argv.slice(2)).catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
module.exports = {source};
