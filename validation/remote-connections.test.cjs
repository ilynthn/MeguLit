// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http');
const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto');
const c = require('../services/remote-connections.cjs');

test('both libraries use one vault with grouped labels and no plaintext connection details', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'connections-')), key = randomBytes(32), iv = randomBytes(16);
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const crypt = (action, value) => {
    const cipher = (action === 'seal' ? createCipheriv : createDecipheriv)('aes-256-ctr', key, iv);
    return Buffer.concat([cipher.update(value, action === 'seal' ? 'utf8' : 'base64'), cipher.final()]).toString(action === 'seal' ? 'base64' : 'utf8');
  };
  const options = { name:'Library', address:'https://example.invalid/private-location', auth:'basic', username:'test-user', secret:randomBytes(16).toString('hex') };
  const book = c.save(root, { ...options, protocol:'opds' }, crypt);
  const game = c.save(root, { ...options, protocol:'webdav' }, crypt);
  assert.deepEqual(c.list(root, c.books), [book]); assert.deepEqual(c.list(root, c.games), [game]);
  assert.deepEqual(c.load(root, book.id, crypt), c.settings({ ...options, protocol:'opds' }));
  for (const item of [book, game]) {
    const dir = path.join(root,'data','remote-connections',item.id);
    for (const file of fs.readdirSync(dir)) {
      const saved = fs.readFileSync(path.join(dir,file),'utf8');
      for (const word of [options.secret, options.username, options.address]) assert.ok(!saved.includes(word));
    }
  }
  assert.throws(() => c.save(root, { ...options, protocol:'alist' }, () => { throw Error(); }), /HOSTED_VAULT/);
  assert.throws(() => c.remove(root, '../'), /HOSTED_LIBRARY/);
  const http = c.save(root, { ...options, protocol:'webdav',address:'http://example.invalid/test' }, crypt);
  assert.throws(() => c.allowHttp(root,http.id,'http://different.invalid',crypt), /HOSTED_ADDRESS/);
  assert.equal(c.load(root,http.id,crypt).allowHttp,false);
  c.allowHttp(root,http.id,'http://example.invalid',crypt);
  assert.equal(c.load(root,http.id,crypt).allowHttp,true); c.remove(root,http.id);
  c.remove(root, game.id); assert.deepEqual(c.list(root), [book]);
});

test('credentials can only reach the configured origin, with public plaintext blocked before connecting', async t => {
  const requests = [], server = http.createServer((req, res) => {
    requests.push([req.url, req.headers.authorization]);
    if (req.url === '/away') res.writeHead(302, { Location:'https://example.invalid/' }).end();
    else res.end('ok');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); t.after(() => server.close());
  const config = c.settings({ protocol:'webdav', address:'http://127.0.0.1:'+server.address().port, auth:'basic', username:'a', secret:'b' });
  const net = c.client(config);
  assert.equal((await net.request('/')).bytes.toString(), 'ok');
  assert.equal(requests[0][1], 'Basic ' + Buffer.from('a:b').toString('base64'));
  await assert.rejects(net.request('/away'), /HOSTED_ORIGIN/);
  await assert.rejects(net.request('https://example.invalid/'), /HOSTED_ORIGIN/);
  await assert.rejects(c.client({ ...config, address:'http://192.0.2.1' }).request('/'), /HOSTED_INSECURE/);
  const publicCatalog = c.client({ ...config, auth:'none', address:'http://192.0.2.1' });
  await assert.rejects(publicCatalog.request('/item?access_token=fixture'), /HOSTED_INSECURE/);
  const noNetwork = AbortSignal.abort(Error('reached transport'));
  await assert.rejects(publicCatalog.stream('/search?page=0&query=sample&size=30', { signal:noNetwork }), /reached transport/);
  assert.throws(() => c.settings({ protocol:'webdav', address:'https://u:p@example.invalid' }), /HOSTED_ADDRESS/);
  assert.throws(() => c.settings({ protocol:'smb', address:'\\\\.\\device' }), /HOSTED_ADDRESS/);
  assert.throws(() => c.settings({ protocol:'smb', address:'\\\\host\\share\\..' }), /HOSTED_ADDRESS/);
  assert.equal(c.settings({ protocol:'smb', address:'\\\\nas\\Games' }).address,'\\\\nas\\Games');
});

test('anonymous OPDS recognizes a Kavita key in its path and permits ordinary HTTP paging', async t => {
  const server = http.createServer((req, res) => res.end('catalog'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const local = 'http://127.0.0.1:' + server.address().port;
  const route = '/reader/api/opds/fixture-key';
  const client = (address, allowHttp = false) => c.client(c.settings({ address, protocol:'opds', auth:'none', allowHttp }));
  assert.equal((await client(local + route).request(route + '/libraries')).bytes.toString(), 'catalog');
  const publicOrigin = 'http://192.0.2.1';
  const options = { signal:AbortSignal.abort(Error('reached transport')) };
  await assert.rejects(client(publicOrigin + route).stream(route, options), /HOSTED_INSECURE/);
  await assert.rejects(client(publicOrigin).stream(route + '/series?query=test', options), /HOSTED_INSECURE/);
  await assert.rejects(client(publicOrigin).stream('/reader/%61pi/opds/fixture-key', options), /HOSTED_INSECURE/);
  await assert.rejects(client(publicOrigin + route, true).stream(route, options), /reached transport/);
  const paging = '/opds?page=0&size=30&query=example';
  await assert.rejects(client(publicOrigin + paging).stream(paging, options), /reached transport/);
});

