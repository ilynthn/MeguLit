// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {Server} = require('node:http');
const {startWeb} = require('./library-views-perf.cjs');

test('startWeb returns a reachable page after two browser-restricted port assignments', async t => {
  const address = Server.prototype.address;
  const assigned = [6000, 6669];
  t.mock.method(Server.prototype, 'address', function () {
    const actual = address.call(this);
    return assigned.length ? {...actual, port:assigned.shift()} : actual;
  });
  const server = await startWeb({});
  t.after(() => new Promise(resolve => server.close(resolve)));
  const {port} = server.address();
  assert.ok(port !== 6000 && port !== 6669, 'returned a browser-restricted port: ' + port);
  const response = await fetch('http://127.0.0.1:' + port + '/');
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<html/i);
});
