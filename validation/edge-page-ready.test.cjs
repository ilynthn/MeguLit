// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');

test('a boot notification finishes navigation even if the protocol reply is still pending', async () => {
  const session = new EventEmitter(), started = Promise.withResolvers(), reply = Promise.withResolvers();
  let binding;
  session.send = async (method, params) => {
    if (method === 'Runtime.addBinding') binding = params.name;
    if (method === 'Page.navigate') { started.resolve(); return reply.promise; }
    return {};
  };
  const boot = openAppPage({c:session}, 'home', 'about:blank');
  await started.promise;
  session.emit('Runtime.bindingCalled', {name:binding, payload:''});
  try {
    const settled = await Promise.race([boot.then(() => true), new Promise(r => setImmediate(r, false))]);
    assert.equal(settled, true, 'the new document has already reported ready');
  } finally { reply.resolve({}); await boot; }
});

test('a failed navigation reports the error before the document can start', async () => {
  const session = new EventEmitter();
  session.send = async method => method === 'Page.navigate' ? {errorText:'net::ERR_CONNECTION_REFUSED'} : {};
  await assert.rejects(openAppPage({c:session}, 'home', 'about:blank'), /ERR_CONNECTION_REFUSED/);
});

test('a fixture missing its ready notification fails within its own navigation budget', async t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const session = new EventEmitter(), started = Promise.withResolvers();
  session.send = async (method, params, ms) => {
    if (method === 'Page.navigate') started.resolve(ms);
    return {};
  };
  const boot = openAppPage({c:session}, 'fixture', 'about:blank', 30000);
  assert.equal(await started.promise, 30000);
  t.mock.timers.tick(30000);
  await assert.rejects(boot, /Missing fixture ready notification/);
});

test('releasing an absent preload preserves the startup result and releases the CDP binding', async () => {
  for (const startupError of ['', 'fixture startup failed']) {
    const session = new EventEmitter();
    let binding;
    session.send = async (method, params) => {
      switch (method) {
        case 'Runtime.addBinding': binding = params.name; break;
        case 'Page.addScriptToEvaluateOnNewDocument': return {identifier:'1'};
        case 'Page.navigate':
          session.emit('Runtime.bindingCalled', {name:binding, payload:startupError});
          return {};
        case 'Page.removeScriptToEvaluateOnNewDocument': throw new Error('Script not found');
        case 'Runtime.removeBinding': assert.equal(params.name, binding); binding = null; break;
        default: throw new Error('Unexpected CDP command ' + method);
      }
    };
    const result = openAppPage(session, 'home', 'about:blank');
    if (startupError) await assert.rejects(result, /fixture startup failed/);
    else await result;
    assert.equal(binding, null);
  }
});
