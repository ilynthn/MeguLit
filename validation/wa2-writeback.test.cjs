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
  emit({type:'hookWriteback', stream, text, replaced:false});
  await new Promise(resolve=>setImmediate(resolve));
  hook.locatePage('次の台詞','live');
  assert.deepEqual(located, [text], "another line's reply does not decide this one: with no reply of its own the replacement state does");
  emit({type:'hookWriteback', stream, text:'<R空|そら>を\n見た', replaced:false});
  await new Promise(resolve=>setImmediate(resolve));
  hook.locatePage('空を 見た','live');
  assert.deepEqual(located, [text,'空を 見た'], 'ruby and layout whitespace still refer to the same line');
});

test('a line written back in several pieces stays the reader\'s to draw', async t => {
  /* #1929 review: the game hands one line over in two callbacks, each written back hidden and reported on its own; the hook then
     outputs the joined line. Only the last piece was kept, so the joined line matched no reply, counted as drawn by the game
     (textPlace visible) and the reader stopped drawing its Japanese while the game's was hidden: only the translation was left. */
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wa2-writeback-pieces-'));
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
  gal.setGameProfile(profileFor({exe:'WA2.exe', exeSha256:'c395d93f74695d2bb7a4fb2fe30486a5d37715b4c30bf20451883569bba3990b'}));
  hook.spawn = () => child;
  hook.locate = text => located.push(text);
  gal.state = {bound:true, gameProcessId:process.pid, gameHwnd:'123', processName:'WA2', gameStarted:'639320970317208548'};
  gal.preferences = {...gal.preferences, hookAutoStart:true, bindEnabled:true, hookHide:true, maskMode:'hook', hookProfile:'embed'};
  hook.configure(gal.preferences, gal.state);
  await new Promise(resolve=>setImmediate(resolve));
  gal.placement.on = true;
  hook.enabled = true;
  emit({type:'hookStatus', processAttached:true, streamSelected:true, replacementState:'clear-requested'});
  const first = '空港に着いたときから、', second = 'いつ泣き出すかもしれなかった空は、';
  const line = first + '\n' + second;
  /* what the bridge reports per callback */
  emit({type:'hookWriteback', stream, text:first, replaced:true});
  emit({type:'hookWriteback', stream, text:second, replaced:true});
  emit({type:'hookGlyphDots', state:'line', seq:1, text:line});
  await new Promise(resolve=>setImmediate(resolve));
  hook.locatePage(line,'live');
  assert.equal(messages.some(m => m.type==='textPlace' && m.visible && m.text===line.replace(/\s+/g,'')), false,
    'the joined line is not handed back to the game: the reader keeps drawing its Japanese');
  assert.deepEqual(located, [], 'a written-back line has no original on screen to locate');
  /* the joined line's own verdict, as the bridge now sends it with the line (ReportLineWriteback) */
  emit({type:'hookWriteback', stream, text:line, replaced:true});
  await new Promise(resolve=>setImmediate(resolve));
  hook.locatePage(line,'live');
  assert.deepEqual(located, []);
  /* one piece passed through unchanged: the bridge reports the joined line as the game's */
  const next = '冷たい風で凍らせた。' + '\n' + 'その涙を。';
  emit({type:'hookWriteback', stream, text:next, replaced:false});
  emit({type:'hookGlyphDots', state:'line', seq:2, text:next});
  await new Promise(resolve=>setImmediate(resolve));
  hook.locatePage(next,'live');
  assert.deepEqual(located, [next], 'a line the game drew itself is left to the game: its original is on screen to locate');
  /* the joined line's verdict comes from the batch that joined it (HookBridge.exe --self-test: LineWritebackSelfTest) */
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'native', 'HookBridge.cs'), 'utf8');
  assert.ok(bridge.includes('string joined=text;var utage=TakeUtageRead(code,text);'), 'the joined line is kept before codes are stripped');
  assert.ok(bridge.includes('GlyphLine(text);ReportLineWriteback(tp,joined,text);'), 'reported with the line the reader gets, after the glyph push that has to come first');
  assert.ok(bridge.includes('if(!LineWritebackSelfTest()){Console.Error.WriteLine("FAIL a line written back in pieces");return 3;}'));
});

test('on a PC with no remembered stream, the line that makes the bridge choose its stream counts as drawn by the game', () => {
  /* #1872 live 2026-12-06 22:11:52, stream memory removed: "auto-select EmbedLeaf (first dialogue stream of 3)" on the line
     「空港に着いたときから、…」. Its write-back had been answered unchanged before the choice and no reply was reported, so the reader
     logged "the write-back replaced the original (the reader draws it)" and drew a second Japanese line over the game's. */
  const bridge = fs.readFileSync(path.join(__dirname, '..', 'native', 'HookBridge.cs'), 'utf8');
  const select = bridge.indexOf('Diagnostic("auto-select "+c.name+" (first dialogue stream of "+Candidates.Count+")");');
  assert.ok(select > 0);
  const report = bridge.indexOf('ReportWriteback(tp,text,false);}', select);
  assert.ok(report > select && report - select < 600, 'the selecting line is reported as not written back right where the stream is chosen');
});
