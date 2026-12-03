// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');

test('native host uses its configured Anki, Aivis and llama HTTP services', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-host-services-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const names = ['MEGULIT_ROOT','MEGULIT_WORK','HOME','APPDATA','LOCALAPPDATA','USERPROFILE'];
  for (const name of names) {
    const value = process.env[name];
    process.env[name] = root;
    t.after(() => { if (value === undefined) delete process.env[name]; else process.env[name] = value; });
  }
  const platform = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', {...platform, value:'darwin'});
  t.after(() => Object.defineProperty(process, 'platform', platform));

  const calls = [];
  const media = new Map();
  const wav = Buffer.alloc(48);
  wav.write('RIFF'); wav.write('WAVE', 8);
  const reply = http.createServer(async (req, res) => {
    const route = new URL(req.url, 'http://localhost').pathname;
    const chunks = [];
    for await (const bytes of req) chunks.push(bytes);
    const raw = Buffer.concat(chunks).toString();
    const data = raw ? JSON.parse(raw) : null;
    calls.push(route);
    res.setHeader('Content-Type', 'application/json');
    if (route === '/anki') {
      if (data.version !== 6) { res.writeHead(400).end(); return; }
      let result = null;
      if (data.action === 'version') result = 6;
      if (data.action === 'storeMediaFile') { media.set(data.params.filename, data.params.data); result = data.params.filename; }
      if (data.action === 'retrieveMediaFile') result = media.get(data.params.filename);
      res.end(JSON.stringify({result, error:null})); return;
    }
    if (route === '/version') { res.end('"fixture"'); return; }
    if (route === '/speakers') { res.end('[{"styles":[{"id":7}]}]'); return; }
    if (route === '/audio_query') { res.end('{"accent_phrases":[]}'); return; }
    if (route === '/synthesis') { res.end(wav); return; }
    if (route === '/health') { res.end('{"status":"ok"}'); return; }
    if (route === '/v1/chat/completions' && data.model === 'fixture' && data.messages.at(-1).content === 'こんにちは') {
      res.end(JSON.stringify({choices:[{message:{content:'你好'}}]})); return;
    }
    res.writeHead(404).end();
  });
  await new Promise(resolve => reply.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { reply.close(resolve); reply.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + reply.address().port;

  const {Runtime} = require('../services/runtime.cjs');
  const runtime = Object.create(Runtime.prototype);
  runtime.root = root;
  runtime.config = () => ({ankiUrl:origin + '/anki', aivisUrl:origin});
  const runner = runtime.ankiProcess();
  assert.deepEqual(await runner.reconnect(), {connected:true, started:false});
  const clip = await runtime.speech().synthesize({surface:'こんにちは',pitch:[]}, runtime.config());
  assert.equal(clip.data, wav.toString('base64'));
  assert.equal(await runner.anki.call(runtime.config(), 'storeMediaFile', {filename:'fixture.wav', data:clip.data}), 'fixture.wav');
  assert.equal(await runner.anki.call(runtime.config(), 'retrieveMediaFile', {filename:'fixture.wav'}), clip.data);
  assert.deepEqual(await runner.stop(), {closed:false});
  await runtime.services().ensureSpeech(origin);
  const options = {provider:'llamacpp', baseUrl:origin+'/v1', model:'fixture'};
  const local = runtime.local();
  await local.ensure(options);
  const service = require('../core/providers.cjs').createTranslationService();
  assert.equal(await service.translate('こんにちは', options), '你好');
  assert.equal(local.status().external, true);
  for (const route of ['/anki','/speakers','/synthesis','/v1/chat/completions']) assert.ok(calls.includes(route), route);

  const settings = new (require('../services/settings.cjs').Settings)(root).get();
  assert.equal(settings.macHost, true);
  assert.ok(settings.fields.some(f => f.key === 'ankiAutoStart'));
  assert.ok(!settings.fields.some(f => f.key === 'ankiAutoClose'));
  const {MacAnkiProcess} = require('../core/macos/anki.cjs');
  let finishCheck, launches = 0;
  const background = new MacAnkiProcess({config:runtime.config, launch:async () => launches++});
  background.online = () => new Promise(resolve => { finishCheck = resolve; });
  const pending = background.start();
  assert.equal(background.start(), pending);
  await background.stop();
  finishCheck(false);
  await assert.rejects(pending, /ANKI_OFFLINE/);
  assert.equal(launches, 0);

  const app = path.join(root, 'Applications', 'Anki.app');
  fs.mkdirSync(path.join(app, 'Contents'), {recursive:true});
  fs.writeFileSync(path.join(app, 'Contents', 'Info.plist'), '');
  assert.equal(runner.find(), app);
  const clean = require('../core/v4-config.cjs').cleanV4;
  assert.equal(clean({ankiPath:'/Volumes/Apps/Anki.app'}).ankiPath, '/Volumes/Apps/Anki.app');
  assert.equal(clean({ankiPath:'Z:\\Anki\\anki.exe'}).ankiPath, '');
  assert.throws(() => require('../core/anki-installer.cjs').start(root), /ANKI_MAC_SETUP/);
  await assert.rejects(require('../core/anki-process.cjs').installAnkiConnect(), /ANKI_CONNECT_MISSING/);
  assert.throws(() => local.download(), /LOCAL_SERVER_OFFLINE/);
  local.fetch = async () => ({ok:false});
  await assert.rejects(local.ensure(options), /LOCAL_SERVER_OFFLINE/);
  runtime.services().fetch = async () => ({ok:false});
  await assert.rejects(runtime.services().ensureSpeech(), {code:'SPEECH_REMOTE_UNREACHABLE'});
  assert.equal(fs.existsSync(path.join(root, 'runtime')), false);

  const cp = require('node:child_process');
  const envelopes = new Map();
  const rawSecret = 'synthetic-provider-value';
  const helper = path.join(root, 'native', 'KeyVault');
  t.mock.method(cp, 'spawnSync', (file, args, options) => {
    assert.equal(file, helper);
    assert.equal(args.length, 3);
    assert.match(args[2], /^[a-f0-9]{64}$/);
    assert.ok(!args.includes(rawSecret));
    if (args[1] === 'seal') {
      envelopes.set(args[2], options.input);
      return {status:0, stdout:'synthetic-envelope'};
    }
    return envelopes.has(args[2]) ? {status:0, stdout:envelopes.get(args[2])} : {status:1, stdout:''};
  });
  delete require.cache[require.resolve('../core/secrets.cjs')];
  const {SecretStore} = require('../core/secrets.cjs');
  const storeFor = dir => new SecretStore(dir, undefined, helper+'.exe');
  const first = path.join(root, 'profile-one'), second = path.join(root, 'profile-two');
  fs.mkdirSync(first); fs.mkdirSync(second);
  storeFor(first).set('fixture', rawSecret);
  const encrypted = fs.readFileSync(path.join(first, 'secrets.dpapi'), 'utf8');
  assert.equal(encrypted, 'synthetic-envelope');
  assert.deepEqual(storeFor(first).entries(), [['fixture', rawSecret]]);
  fs.writeFileSync(path.join(second, 'secrets.dpapi'), encrypted);
  assert.throws(() => storeFor(second), {code:'VAULT_UNAVAILABLE'});
  assert.equal(fs.readFileSync(path.join(second, 'secrets.dpapi'), 'utf8'), encrypted);
});
