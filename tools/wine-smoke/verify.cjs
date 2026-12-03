// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const net = require('node:net');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const {once} = require('node:events');

async function verify(root, bits) {
  assert.ok(['32', '64'].includes(bits));
  const executable = path.join(root, bits, 'WineReaderFixture.exe');
  const pages = ['今日は図書館へ行きます。', '明日は海に出かけます。'];
  let index = 0, peer, connected = false, failure;
  const events = new Map();
  const server = net.createServer(socket => {
    if (peer) { socket.destroy(); return; }
    peer = socket;
    socket.on('error', e => { failure = e.message; });
    createInterface({input:socket}).on('line', line => {
      connected = line === (bits === '32' ? 'PE32' : 'PE32+');
      if (connected) console.log('PASS socket from PE' + bits);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = String(server.address().port);
  const windows = process.platform === 'win32';
  const command = windows ? process.execPath : 'wine';
  const args = windows ? [path.join(__dirname, '..', 'run-isolated.cjs'), executable, port] : [executable, port];
  const child = spawn(command, args, {cwd:root, stdio:['pipe','pipe','inherit'], windowsHide:true});
  const deadline = setTimeout(() => { failure = 'fixture deadline exceeded'; peer?.destroy(); child.kill(); }, 115000);
  const lines = createInterface({input:child.stdout});
  try {
    lines.on('line', line => {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      events.set(event.type, (events.get(event.type) || 0) + 1);
      if (event.type === 'hookError') {
        failure = 'HookBridge: ' + event.hookMessage;
        peer?.end('Q');
        return;
      }
      if (!connected || event.type !== 'hookSource' || event.hookActive !== true ||
          index >= pages.length || event.text !== pages[index]) return;
      index++;
      console.log('PASS live HookBridge text callback, page ' + index);
      peer.write(index === 1 ? '2' : 'Q');
    });
    const [code] = await once(child, 'exit');
    assert.ifError(failure && new Error(failure));
    assert.equal(code, 0, 'fixture exit, bridge events ' + JSON.stringify(Object.fromEntries(events)));
    assert.ok(connected, 'Wine fixture must connect to the host');
    assert.equal(index, pages.length, 'both pages must arrive from the live bridge');
  } finally {
    clearTimeout(deadline);
    lines.close();
    child.stdin.destroy();
    child.stdout.destroy();
    peer?.destroy();
    server.close();
  }
}

verify(path.resolve(process.argv[2]), process.argv[3]).catch(e => { console.error(e.message); process.exitCode = 1; });
