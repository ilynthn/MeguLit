// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* A fake Edge for tests of MeguLit's built-in windows (services/browser/): spawn is replaced, the fake answers the debugging pipe
   (CDP) and records what it was asked to open; any other program (explorer.exe opening the system browser) is only recorded.
   Modules that keep a reference to spawn are loaded again, so they start the fake processes. Nothing real starts. */
const childProcess = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { PassThrough } = require('node:stream');

function fakeProcesses(edge) {
  const spawned = [];
  function spawn(binary, args = []) {
    const child = new EventEmitter();
    const launch = { binary, args, navigated:[], titles:[], windowState:'' };
    spawned.push(launch);
    child.unref = () => {};
    if (binary !== edge) { setImmediate(() => child.emit('exit', 0)); return child; }
    const input = new PassThrough(), output = new PassThrough();
    child.stdio = [null, null, null, input, output];
    let exited = false;
    const exit = () => { if (!exited) { exited = true; setImmediate(() => child.emit('exit', 0)); } };
    launch.close = exit;
    const page = { title:'' };
    const handlers = {
      'Target.getTargets': () => ({ targetInfos:[{ type:'page', targetId:'page-1' }] }),
      'Target.attachToTarget': () => ({ sessionId:'s' }),
      'Browser.getVersion': () => ({ userAgent:'Mozilla/5.0 Chrome/150.0.0.0' }),
      'Page.navigate': ({ url }) => { launch.navigated.push(url); page.title = new URL(url).hostname; return { frameId:'f' }; },
      'Page.addScriptToEvaluateOnNewDocument': ({ source }) => { launch.titles.push(/__megulitTitle = ("[^"]*")/.exec(source)?.[1]); return { identifier:String(launch.titles.length) }; },
      'Runtime.evaluate': () => ({ result:{ value:page.title } }),
      'Browser.getWindowForTarget': () => ({ windowId:1 }),
      'Browser.setWindowBounds': ({ bounds }) => { launch.windowState = bounds.windowState; return {}; },
      'Browser.setDownloadBehavior': params => { launch.downloads = params; return {}; },
      'Browser.close': () => { exit(); return {}; }
    };
    let packet = '';
    input.setEncoding('utf8');
    input.on('data', text => {
      packet += text;
      for (let index; (index = packet.indexOf('\0')) >= 0;) {
        const message = JSON.parse(packet.slice(0, index));
        packet = packet.slice(index + 1);
        const result = handlers[message.method]?.(message.params || {}) ?? {};
        if (!exited) output.write(JSON.stringify({ id:message.id, result }) + '\0');
      }
    });
    return child;
  }
  return { spawn, spawned };
}

/* the fake Edge installed where browserPath() looks, spawn mocked for the test; modules matching reload are loaded again */
function fakeEdge(t, reload) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-fake-edge-'));
  const programs = path.join(root, 'Programs'), edge = path.join(programs, 'Microsoft/Edge/Application/msedge.exe');
  fs.mkdirSync(path.dirname(edge), { recursive:true }); fs.writeFileSync(edge, '');
  const previous = process.env.ProgramFiles, previous86 = process.env['ProgramFiles(x86)'], local = process.env.LOCALAPPDATA;
  process.env.ProgramFiles = programs; delete process.env['ProgramFiles(x86)']; delete process.env.LOCALAPPDATA;
  const fake = fakeProcesses(edge);
  t.mock.method(childProcess, 'spawn', fake.spawn);
  const fresh = () => { for (const file of Object.keys(require.cache)) if (reload.test(file)) delete require.cache[file]; };
  fresh();
  t.after(() => {
    for (const launch of fake.spawned) launch.close?.();
    fresh();
    process.env.ProgramFiles = previous;
    if (previous86 !== undefined) process.env['ProgramFiles(x86)'] = previous86;
    if (local !== undefined) process.env.LOCALAPPDATA = local;
    fs.rmSync(root, { recursive:true, force:true, maxRetries:10, retryDelay:200 });
  });
  return { edge, spawned:fake.spawned };
}

module.exports = { fakeEdge };
