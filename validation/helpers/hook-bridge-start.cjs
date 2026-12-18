// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* HookBridge as core/hook-native.cjs starts it, with only the child process faked: a MeguLit layout under root (native\
   with HookBridge.exe, the hook runtime, logs), a HookNative on it, and every spawn's file, arguments and environment. */
const fs = require('node:fs'), path = require('node:path');
const {EventEmitter} = require('node:events'), {PassThrough} = require('node:stream');

function hookBridge(t, root) {
  const {HookNative} = require('../../core/hook-native.cjs');
  const out = new PassThrough(), child = Object.assign(new EventEmitter(), {stdout:out, stdin:{write:() => true, on() {}}, kill() {}});
  const native = path.join(root, 'native'), hook = path.join(root, 'hook-runtime'), logs = path.join(root, 'logs');
  for (const dir of [native, hook, logs]) fs.mkdirSync(dir, {recursive:true});
  fs.writeFileSync(path.join(native, 'HookBridge.exe'), '');
  for (const n of ['LunaHost64.dll', 'LunaHook32.dll', 'LunaHook64.dll']) fs.writeFileSync(path.join(hook, n), '');
  const spawned = [];
  const h = new HookNative({native, hook, logs}, () => {}, (file, args, opts) => { spawned.push({file, args, env:opts.env}); return child; }, () => Date.now());
  clearInterval(h.timer);
  t.after(() => { clearInterval(h.timer); h.disposed = true; });
  const start = name => h.start({pid:process.pid, hwnd:'1', name, started:'1234567890123'});
  const emit = async m => { out.write(JSON.stringify(m) + '\n'); await new Promise(r => setImmediate(r)); };
  return {h, spawned, start, emit};
}
module.exports = {hookBridge};
