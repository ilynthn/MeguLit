// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {PassThrough} = require('node:stream');
const cp = require('node:child_process');
const {registryString} = require('../core/registry-string.cjs');
const {probe} = require('../core/hardware-advisor.cjs')._private;

test('registry and adapter queries retain their result after a cold interpreter or compiler', async t => {
  let child, finish, args, query;
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(cp, 'execFile', (_file, command, _options, done) => {
    args = command;
    query = '';
    finish = done;
    child = {stderr:new PassThrough(), stdin:new PassThrough(), kill() { done(Error('deadline')); }};
    child.stdin.on('data', s => { query += s; });
    return child;
  });
  for (const kind of ['registry','adapters']) {
    const registry = kind === 'registry', limit = registry ? 2500 : 15000;
    const read = () => registry ? registryString('HKCU','CodeBase',limit) : probe();
    const output = registry ? 'file:///C:/工具/LE.dll' : '{"adapters":[]}';
    const expected = registry ? output : JSON.parse(output);
    for (const completes of [true,false]) {
      const result = read();
      const script = registry ? args.at(-1) : query.split('Add-Type').at(-1);
      const marker = /\[Console\]::Error\.WriteLine\('([^']+)'\)/.exec(script);
      assert.ok(marker, 'the query announces readiness');
      t.mock.timers.tick(limit + 1);
      child.stderr.write(marker[1].slice(0, 3));
      child.stderr.write(marker[1].slice(3) + '\r\n');
      if (completes) finish(null, output);
      else {
        t.mock.timers.tick(limit - 1);
        child.stderr.write(marker[1] + '\r\n');
        t.mock.timers.tick(1);
      }
      assert.deepEqual(await result, completes ? expected : registry ? '' : null);
    }
    if (!registry) {
      const stalled = read();
      const beforeCompile = query.split('Add-Type')[0];
      const signal = /\[Console\]::Error\.WriteLine\('([^']+)'\)/.exec(beforeCompile);
      assert.ok(signal, 'the interpreter announces compilation');
      child.stderr.write(signal[1] + '\r\n');
      t.mock.timers.tick(29999);
      child.stderr.write(signal[1] + '\r\n');
      t.mock.timers.tick(1);
      assert.equal(await stalled, null);
    }
    const hung = read();
    t.mock.timers.tick(30000);
    assert.deepEqual(await hung, registry ? '' : null);
  }
});

test('a cold shell followed by slow compilation still gives model advice from dedicated GPU memory', async t => {
  const advisor = require('../core/hardware-advisor.cjs');
  let child, finish, script = '';
  t.mock.timers.enable({apis:['setTimeout']});
  t.mock.method(cp, 'execFile', (file, args, options, done) => {
    if (file !== 'powershell.exe') return done(Error('no other GPU sources'));
    finish = done;
    child = {stderr:new PassThrough(), stdin:new PassThrough(), kill() { done(Error('deadline')); }};
    child.stdin.on('data', data => { script += data; });
    if (args.at(-1) !== '-') script = args.at(-1);
    return child;
  });
  const result = advisor.detect({fresh:true, root:__dirname, backend:null,
    memory:{totalmem:()=>32 * 2**30, freemem:()=>16 * 2**30}});
  const [startup, compile] = script.split('Add-Type');
  const signal = part => {
    const line = /\[Console\]::Error\.WriteLine\('([^']+)'\)/.exec(part);
    if (line) child.stderr.write(line[1] + '\r\n');
  };
  t.mock.timers.tick(12000);
  signal(startup);
  t.mock.timers.tick(19000);
  signal(compile);
  finish(null, JSON.stringify({adapters:[{name:'AMD Radeon',vendorId:0x1002,dedicatedMB:12288,luid:'gpu'}],usedMB:{gpu:1024}}));
  const profile = await result;
  assert.equal(profile.sources.probe, true);
  assert.equal(profile.gpus[0].freeVramMB, 11264);
  assert.equal(advisor.recommend(profile).choices[0].fits, 'gpu');
});
