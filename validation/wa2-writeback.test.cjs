// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { GalNative } = require('../core/gal-native.cjs');
const { profileFor } = require('../core/profiles/index.cjs');

test('the reader keeps one Japanese line when the selected Leaf callback returns its input for glyph placement', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wa2-writeback-'));
  const messages = [], located = [];
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
    kill() {}, exitCode: null,
  });
  child.stdin.resume();
  child.stdin.on('finish', () => { child.exitCode = 0; child.emit('exit', 0); child.emit('close', 0); });
  const stream = '451554:0:0';
  const emit = message => child.stdout.write(JSON.stringify(message) + '\n');
  const gal = new GalNative({native:root, hook:root, config:root, logs:root}, 0, m => messages.push(m));
  t.after(async () => { await gal.stop(); fs.rmSync(root, {recursive:true, force:true}); });
  for (const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll']) fs.writeFileSync(path.join(root,file), '');
  const hook = gal.hooks;
  const profile = profileFor({exe:'WA2.exe', exeSha256:'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b'});
  gal.setGameProfile(profile);
  hook.spawn = () => child;
  hook.locate = text => located.push(text);
  gal.state = {bound:true, gameProcessId:process.pid, gameHwnd:'123', processName:'WA2', gameStarted:'639320970317208548'};
  gal.preferences = {...gal.preferences, hookAutoStart:true, bindEnabled:true, hookHide:true, maskMode:'hook', hookProfile:'embed'};
  hook.configure(gal.preferences, gal.state);
  await new Promise(resolve=>setImmediate(resolve));
  gal.placement.on = true;
  hook.enabled = true;
  emit({type:'hookStatus', processAttached:true, streamSelected:true, replacementState:'clear-requested'});
  const text = '「あ…」';
  emit({type:'hookWriteback', stream, text, replaced:false});
  emit({type:'hookGlyphDots', state:'line', seq:1, text});
  await new Promise(resolve=>setImmediate(resolve));
  hook.locatePage(text,'live');
  assert.ok(messages.some(m => m.type==='textPlace' && m.visible && m.text===text),
    'the reader leaves the original as the only Japanese text until a renderer reports hidden glyphs');
  assert.deepEqual(located, [text], 'the visible original can be located');
  emit({type:'hookWriteback', stream, text, replaced:true});
  await new Promise(resolve=>setImmediate(resolve));
  hook.locatePage(text,'live');
  assert.deepEqual(located, [text], 'a rewritten line has no original to locate');
  hook.locatePage('次の台詞','live');
  assert.deepEqual(located, [text,'次の台詞'], 'a previous reply does not claim the next line');
  emit({type:'hookWriteback', stream, text:'<R空|そら>を\n見た', replaced:true});
  await new Promise(resolve=>setImmediate(resolve));
  hook.locatePage('空を 見た','live');
  assert.deepEqual(located, [text,'次の台詞'], 'ruby and layout whitespace still refer to the same line');
});
