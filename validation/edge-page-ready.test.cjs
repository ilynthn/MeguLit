// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {openAppPage} = require('./helpers/edge-page-ready.cjs');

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
