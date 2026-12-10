// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const assert = require('node:assert/strict');
const {spawn, execFile} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const readline = require('node:readline');
const {PassThrough} = require('node:stream');
const run = require('node:util').promisify(execFile);
const {prepare} = require('../../services/macos/wine-session.cjs');
const {source} = require('../../services/macos/start-with-source.cjs');

// Every bridge event except the heartbeat, so a run that stops short names the stage it reached.
function report(bridge, pages) {
  let shown = 0, last;
  readline.createInterface({input:bridge.stdout}).on('line', line => {
    let event;
    try { event = JSON.parse(line); } catch { event = {type:'unparsed', text:line.slice(0, 200)}; }
    const {type, hookActive, hookMessage, text, sourceName, origin, code} = event;
    if (type === 'hookSource' && hookActive && origin !== 'history' && text !== pages.at(-1)) pages.push(text);
    if (type === 'hookHeartbeat' || type === 'hookThreads' || type === 'hookSource' && text === last || ++shown > 60) return;
    if (type === 'hookSource') last = text;
    console.log('bridge ' + JSON.stringify({type, hookActive, hookMessage, text, sourceName, origin, code}));
  });
  bridge.on('close', (code, signal) => console.log('bridge exited ' + (signal ?? code)));
}

async function frontmost() {
  try {
    const front = (await run('/usr/bin/lsappinfo', ['front'])).stdout.trim();
    return (await run('/usr/bin/lsappinfo', ['info', '-only', 'pid', '-only', 'name', front])).stdout.trim().replace(/\s+/g, ' ');
  } catch (error) { return 'unknown: ' + error.message; }
}

async function diagnostics(prefix, root) {
  console.log('frontmost application: ' + await frontmost());
  const shellLogs = path.join(root, 'logs');
  for (const name of fs.existsSync(shellLogs) ? fs.readdirSync(shellLogs) : []) {
    if (!['hook-events.log', 'reader-host.log'].includes(name)) continue;
    console.log('--- shell ' + name);
    console.log(fs.readFileSync(path.join(shellLogs, name), 'utf8').split('\n').slice(-30).join('\n'));
  }
  const base = path.join(prefix, 'drive_c', 'MeguLit-Bridge');
  for (const dir of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const logs = path.join(base, dir, 'logs');
    for (const name of fs.existsSync(logs) ? fs.readdirSync(logs) : []) {
      console.log('--- ' + name);
      console.log(fs.readFileSync(path.join(logs, name), 'utf8').split('\n').slice(-80).join('\n'));
    }
  }
}

async function main([root, runner, finder]) {
  if (process.platform !== 'darwin' || !process.env.RUNNER_TEMP || !process.env.WINEPREFIX)
    throw Error('Requires an isolated macOS Actions runner');
  const game = fs.realpathSync(path.join(process.env.WINEPREFIX,'drive_c','Reader Fixture','WineReaderFixture.exe'));
  const server = net.createServer();
  let fixture, shell, bridge, socket, feed;
  const close = () => {
    server.close(); socket?.destroy(); feed?.close();
    bridge?.stdin.end('{"type":"quit"}\n');
    shell?.kill(); fixture?.kill();
  };
  const deadline = setTimeout(() => { console.error('Wine/WKWebView deadline'); close(); process.exit(1); }, 180000);
  try {
    server.listen(0, '127.0.0.1');
    await once(server,'listening');
    const accepted = once(server,'connection');
    fixture = spawn(runner, [game, String(server.address().port)], {stdio:'inherit'});
    const exited = once(fixture, 'close');
    [socket] = await Promise.race([accepted, exited.then(() => { throw Error('Fixture exited before handshake'); })]);
    const replies = readline.createInterface({input:socket})[Symbol.asyncIterator]();
    assert.equal((await replies.next()).value, 'PE32+');
    console.log('Wine game fixture connected');
    const owners = (await run('/usr/sbin/lsof', ['-t', game])).stdout.trim().split(/\s+/);
    // Wine can keep the executable open in its server as well as the game.
    // Select the sole on-screen window among holders of this fixture file.
    const selected = (await run(finder, [owners.join(',')])).stdout.trim();
    assert.match(selected, /^[1-9]\d* [1-9]\d*$/);
    const [owner, windowID] = selected.split(' ').map(Number);
    const spec = await prepare(root, {owner,windowID}, {game,runner,title:'Wine reader fixture'});
    console.log('Game window paired; frontmost application: ' + await frontmost() + ', game ' + owner);
    const input = new PassThrough();
    feed = await source(input, {owner,windowID});
    shell = spawn(path.join(root,'megulit'), ['--headless-check','--reader-source-test'], {
      cwd:root, stdio:['ignore','pipe','inherit'], env:{...process.env, MEGULIT_ROOT:root,
        MEGULIT_TEST_WINDOW:owner + ':' + windowID, MEGULIT_READER_SOURCE:JSON.stringify(feed.grant)}});
    const shellExit = once(shell,'close');
    const pages = [];
    let step = 0;
    for await (const line of readline.createInterface({input:shell.stdout})) {
      if (!line.startsWith('WK_RESULT ')) continue;
      assert.equal(line, 'WK_RESULT ' + step);
      console.log(line);
      if (step === 0) {
        bridge = spawn(spec.runner, spec.args, {cwd:spec.cwd,env:spec.env,stdio:['pipe','pipe','inherit']});
        bridge.stdin.on('error', () => {});
        bridge.stdout.pipe(input);
        report(bridge, pages);
        socket.write('P');
        const painted = (await replies.next()).value;
        console.log('game painted ' + painted);
        assert.match(painted, /^P [1-9]\d*$/);
      } else if (step === 1) {
        const placement = [String(owner), String(shell.pid)];
        const before = (await run(finder, placement)).stdout.trim();
        socket.write('M');
        assert.equal((await replies.next()).value, 'M');
        await run(finder, [...placement, before]);
        socket.write('2');
      } else if (step === 2) {
        for (const [action, pattern] of [['P',/^P [1-9]\d*$/],['H',/^H 0$/],['R',/^R [1-9]\d*$/]]) {
          socket.write(action);
          assert.match((await replies.next()).value, pattern, 'game client pixels after ' + action);
        }
        bridge.stdin.end('{"type":"quit"}\n');
      }
      step++;
    }
    assert.equal(step, 4, 'ready, first DOM page, second DOM page, EOF cleared');
    assert.equal((await shellExit)[0], 0);
    assert.deepEqual(pages, ['今日は図書館へ行きます。', '明日は海に出かけます。'],
      'every live hookSource through the window move and page turn');
    socket.write('Q');
    assert.equal((await exited)[0], 0);
    console.log('PASS live Wine dialogue, native overlay, two WKWebView pages, GDI hide and restore');
  } catch (error) {
    await diagnostics(process.env.WINEPREFIX, root);
    throw error;
  } finally {clearTimeout(deadline); close();}
}
main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
