// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter, once} = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const {PassThrough, Readable} = require('node:stream');
const {shellLaunch, source} = require('../services/macos/start-with-source.cjs');
const {bind, dialogue, lines, receive} = require('../services/macos/reader-events.cjs');
const target = {owner:130, windowID:321};
const row = text => ({type:'hookSource', origin:'live', hookActive:true, text});

test('stage selects its private root and bundle launches the plist Mach-O with an external profile', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-bundle-source-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const root = fs.realpathSync(dir);
  assert.deepEqual(shellLaunch(root), {executable:path.join(root,'megulit'),cwd:root,env:{MEGULIT_ROOT:root}});
  const app = path.join(root, 'MeguLit.app'), bin = path.join(app, 'Contents', 'MacOS');
  fs.mkdirSync(bin, {recursive:true});
  const exe = path.join(bin, 'MeguLit');
  const plist = (_file,key) => key === 'CFBundleExecutable' ? 'MeguLit' : 'app.megulit.developer';
  fs.writeFileSync(exe, Buffer.from('cffaedfe', 'hex'));
  assert.deepEqual(shellLaunch(app,plist), {executable:exe,cwd:root,env:{}});
  const release = (_file,key) => key === 'CFBundleExecutable' ? 'MeguLit' : 'app.megulit';
  assert.deepEqual(shellLaunch(app,release), {executable:exe,cwd:root,env:{}});
  assert.throws(() => shellLaunch(app,() => 'app.megulit.other'), /BUNDLE/);
  fs.writeFileSync(exe, '#!/bin/sh');
  assert.throws(() => shellLaunch(app,plist), /MACH_O/);
  assert.throws(() => shellLaunch(app,(_file, key) => key === 'CFBundleExecutable' ? '../escape' : 'app.megulit.developer'), /BUNDLE/);
});

test('selected source sends two UTF-8 pages through TCP, clears on unbind, and cannot follow a second window', {timeout:12000}, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-reader-source-'));
  const env = {MEGULIT_WORK:process.env.MEGULIT_WORK, MEGULIT_ROOT:process.env.MEGULIT_ROOT};
  process.env.MEGULIT_WORK = root;
  process.env.MEGULIT_ROOT = root;
  t.after(() => {
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    fs.rmSync(root, {recursive:true,force:true});
  });
  const input = new PassThrough();
  const feed = await source(input, target);
  t.after(feed.close);
  const events = new EventEmitter();
  const runtime = {root, reader:{}, libraryOnly:() => false, emit:(_type, event) => events.emit('page', event)};
  t.after(() => runtime.macTextSession?.close());
  const grant = JSON.stringify(feed.grant);
  assert.equal(bind(runtime, {...target, owner:131}, grant).sourceRequested, undefined);
  assert.equal(bind(runtime, target, grant).sourceRequested, true);
  for (const expected of ['今日は図書館へ行きます。', '明日は海に出かけます。']) {
    const ready = once(events, 'page');
    input.write(JSON.stringify({type:'call',method:'example'}) + '\n');
    input.write('{"type":"hookThreads","sample":"');
    input.write('x'.repeat(66000));
    input.write('"}\n');
    const bytes = Buffer.from(JSON.stringify(row(expected)) + '\n');
    const cut = bytes.indexOf(Buffer.from(expected)) + 1;
    input.write(bytes.subarray(0, cut));
    input.write(bytes.subarray(cut));
    const [event] = await ready;
    assert.deepEqual(event.target, target);
    assert.equal(event.payload.hookSource, expected);
    assert.equal(event.payload.hookActive, true);
    assert.equal(event.payload.processAttached, false);
    assert.equal(runtime.reader.lastLine, expected);
  }
  const clear = once(events, 'page');
  bind(runtime, {...target, windowID:322}, grant);
  assert.equal((await clear)[0].payload.hookSource, null);
  assert.equal(runtime.reader.lastLine, '');
  assert.equal(bind(runtime, target, grant).sourceRequested, undefined);
});

test('reject other record kinds, stale history, incomplete frames and a source with an incorrect proof', {timeout:5000}, async t => {
  assert.equal(dialogue({...row('履歴'), origin:'history'}), null);
  assert.equal(dialogue({...row('読む'), type:'hookName'}), null);
  assert.deepEqual(dialogue({...row('読む'), sourceCode:'discard', pid:1}), row('読む'));
  await assert.rejects(async () => { for await (const _ of lines(Readable.from(['x'.repeat(65537)]))) {} }, /SIZE/);
  await assert.rejects(async () => { for await (const _ of lines(Readable.from(['abc']))) {} }, /INCOMPLETE/);
  const server = net.createServer(socket => {
    socket.on('error', () => {});
    socket.end('incorrect\n' + JSON.stringify(row('届かない')) + '\n');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  let pages = 0, ends = 0;
  const peer = receive({port:server.address().port, key:'a3'.repeat(32)}, () => ++pages, () => ++ends);
  await peer.finished;
  assert.equal(pages,0);
  assert.equal(ends,1);
});
