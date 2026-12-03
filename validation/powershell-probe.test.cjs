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
      const script = registry ? args.at(-1) : query;
      const marker = /\[Console\]::Error\.WriteLine\('([^']+)'\)/.exec(script);
      assert.ok(marker, 'the query announces readiness');
      t.mock.timers.tick(limit + 1);
      child.stderr.write(marker[1].slice(0, 3));
      child.stderr.write(marker[1].slice(3) + '\r\n');
      if (completes) finish(null, output);
      else t.mock.timers.tick(limit);
      assert.deepEqual(await result, completes ? expected : registry ? '' : null);
    }
    const hung = read();
    t.mock.timers.tick(30000);
    assert.deepEqual(await hung, registry ? '' : null);
  }
});
