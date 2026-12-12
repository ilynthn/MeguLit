// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { once } = require('node:events');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'megulit-local-translation-'));
process.env.MEGULIT_ROOT = root;
process.env.MEGULIT_WORK = path.join(root, 'work');
test.after(() => fs.rmSync(root, { recursive:true, force:true }));
const { createTranslationService } = require('../core/providers.cjs');
const { Reader } = require('../services/reader.cjs');
const { ahead } = require('../services/script-prefetch.cjs');

const bad = 'engfo' + 'eng'.repeat(12);
const source = '駅まで走ろう。';
function json(res, content, finish_reason = 'stop') {
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ choices:[{ message:{ content }, finish_reason }] }));
}
function delta(res, content, finish_reason = null) {
  res.write('data: ' + JSON.stringify({ choices:[{ delta:{ content }, finish_reason }] }) + '\r\n\r\n');
}
// A generation keeps a slot until the client disconnects or the model finishes.
async function model(t, respond) {
  const calls = [], started = Promise.withResolvers(), stopped = Promise.withResolvers();
  const server = http.createServer(async (req, res) => {
    res.setHeader('Connection', 'close');
    if (req.url !== '/v1/chat/completions') return res.writeHead(404).end();
    let data = '';
    req.setEncoding('utf8');
    for await (const chunk of req) data += chunk;
    const body = JSON.parse(data);
    calls.push(body);
    const first = calls.length === 1;
    const timeout = setTimeout(() => res.end(), 3000);
    res.once('close', () => {
      clearTimeout(timeout);
      if (first) stopped.resolve(!res.writableFinished);
    });
    respond(res, body, calls.length);
    started.resolve();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const options = { provider:'sakura', baseUrl:'http://127.0.0.1:' + server.address().port + '/v1', contextEnabled:false };
  const service = createTranslationService((url, init) => {
    assert.ok(url.startsWith(options.baseUrl + '/'), 'offline fixture');
    return fetch(url, init);
  });
  return { calls, options, service, started:started.promise, stopped:stopped.promise };
}
function readerFor(f) {
  const r = new Reader({ root, folder:root, libraryOnly:() => false, emit() {} });
  r.prefs = () => ({ ...f.options, scriptTranslation:false });
  r.loadKeys = () => {};
  r.localReady = async () => {};
  r.translation = f.service;
  return r;
}
for (const cached of [false, true]) {
  test('rapid dialogue closes the old generation without retry, latest ' + (cached ? 'cached' : 'generated'), async t => {
    const f = await model(t, (res, body, n) => {
      if (n === 1) return res.flushHeaders();
      json(res, '我们到了。');
    });
    const reader = readerFor(f), last = '着いたよ。';
    if (cached) reader.embedCached(last, '我们到了。', {language:'zh',source:'script'});
    const first = reader.message({ id:1, text:source });
    await f.started;
    const skipped = Array.from({length:24}, (_, i) => reader.message({ id:i+2, text:'まだ遠いね。' + i }));
    const latest = await reader.message({ id:26, text:last });
    assert.equal(latest.replies[0].args[1], '我们到了。');
    assert.equal(await f.stopped, true, 'server observed disconnect before finishing');
    await Promise.all([first, ...skipped]);
    assert.equal(f.calls.length, cached ? 1 : 2);
    assert.equal(reader.retryQueue?.size || 0, 0);
  });
}
test('a revisit does not join a cancelled generation or revive its visible guard', async t => {
  const f = await model(t, (res, body, n) => n === 1 ? res.flushHeaders() : json(res, '跑到车站吧。'));
  const reader = readerFor(f);
  await reader.message({ type:'translateGuard', visibleSerial:1, text:source });
  await f.started;
  await reader.message({ id:2, disabled:true });
  const revisit = await reader.message({ id:3, text:source });
  assert.equal(await f.stopped, true);
  assert.equal(revisit.replies[0].args[1], '跑到车站吧。');
  assert.equal(f.calls.length, 2);
});
test('a failed local line loses its scheduled retry when the game moves on', async t => {
  const f = await model(t, res => json(res, '到了。'));
  const reader = readerFor(f);
  reader.chainTranslate = async () => { throw Error('offline'); };
  await reader.message({ id:1, text:source });
  assert.equal(reader.retryQueue.size, 1);
  delete reader.chainTranslate;
  assert.equal((await reader.message({ id:2, text:'着いたよ。' })).replies[0].args[1], '到了。');
  assert.equal(reader.retryQueue.size, 0);
});
test('a cloud request failing after the next line still backfills the history', async () => {
  const reader = readerFor({ options:{ provider:'deepseek' } });
  const old = Promise.withResolvers(), timers = [];
  reader.translationRetries().timers = { set:fn => timers.push(fn), clear() {} };
  reader.chainTranslate = () => old.promise;
  const first = reader.message({ id:1, text:source });
  reader.embedCached('はい。', '好的。', { language:'zh', source:'script' });
  await reader.message({ id:2, text:'はい。' });
  old.reject(Error('offline'));
  await first;
  assert.equal(reader.retryQueue.size, 1);
  reader.chainTranslate = async () => ({ text:'跑到车站吧。', source:'api', provider:'deepseek' });
  await timers.shift()();
  assert.equal(reader.embedCached(source), '跑到车站吧。');
});
test('rows on the same page finish together and leaving it stops the next generation', async t => {
  const third = Promise.withResolvers(), started = Promise.withResolvers();
  const f = await model(t, (res, body, n) => {
    if (n < 3) return json(res, n === 1 ? '跑到车站吧。' : '好的。');
    res.flushHeaders();
    res.on('close', () => third.resolve(!res.writableFinished));
    started.resolve();
  });
  const reader = readerFor(f), pageKey = 'p1';
  await reader.message({ type:'pageTranslationScope', key:pageKey });
  const rows = await Promise.all([source, 'はい。'].map((text,i) => reader.message({ id:i+1, pageKey, text })));
  assert.deepEqual(rows.map(row => row.replies[0].args[1]), ['跑到车站吧。', '好的。']);
  const pending = reader.message({ id:3, pageKey, text:'どこにいるの？' });
  await started.promise;
  await reader.message({ type:'pageTranslationScope', key:'p2' });
  assert.equal(await third.promise, true);
  assert.equal((await pending).replies[0].args[1], '');
});
test('a bounded local queue prioritises the visible row and shares duplicates', async t => {
  let release;
  const f = await model(t, (res, body, n) => {
    if (n === 1) release = () => json(res, '第一行');
    else json(res, '译文' + n);
  });
  const request = (text, visible = false) => f.service.translate(text, f.options, () => true, () => visible);
  const first = request(source);
  await f.started;
  const background = Promise.allSettled(Array.from({ length:20 }, (_,i) => request('背景の行' + i)));
  const front = request('今の行', true), duplicate = request('今の行', true);
  release();
  assert.deepEqual(await Promise.all([first, front, duplicate]), ['第一行', '译文2', '译文2']);
  assert.equal((await background).filter(r => r.status === 'fulfilled').length, 14);
  assert.equal(f.calls.length, 16);
});
test('a visible duplicate promotes a queued job and keeps it alive after the original caller leaves', async t => {
  let release, current = true;
  const f = await model(t, (res, body, n) => {
    if (n === 1) release = () => json(res, '第一行');
    else json(res, '译文' + n);
  });
  const first = f.service.translate(source, f.options);
  await f.started;
  const background = f.service.translate('別の行', f.options);
  const original = f.service.translate('同じ行', f.options, () => current);
  const visible = f.service.translate('同じ行', f.options, () => true, () => true);
  current = false;
  f.service.cancelStaleLocal();
  release();
  const results = await Promise.allSettled([first, background, original, visible]);
  assert.equal(results[3].value, '译文2');
  assert.equal(results[1].value, '译文3');
  assert.equal(f.calls.length, 3);
});
test('a running shared generation finishes for its remaining consumer', async t => {
  let release, current = true;
  const f = await model(t, res => { release = () => json(res, '跑到车站吧。'); });
  const original = f.service.translate(source, f.options, () => current);
  await f.started;
  const visible = f.service.translate(source, f.options, () => true, () => true);
  current = false;
  f.service.cancelStaleLocal();
  release();
  const [, result] = await Promise.allSettled([original, visible]);
  assert.equal(result.value, '跑到车站吧。');
  assert.equal(f.calls.length, 1);
});
test('repetition stops a live stream and the next visit gets a fresh translation', async t => {
  const f = await model(t, (res, body, n) => {
    if (n !== 1) return json(res, '跑到车站吧。');
    if (!body.stream) return json(res, bad);
    res.setHeader('Content-Type', 'text/event-stream');
    for (const piece of ['engfo', ...Array(12).fill('eng')]) delta(res, piece);
  });
  const ask = () => f.service.translate(source, f.options);
  await assert.rejects(ask(), /Invalid local translation/);
  assert.equal(await f.stopped, true);
  assert.equal(await ask(), '跑到车站吧。');
  assert.equal(await ask(), '跑到车站吧。');
  assert.equal(f.calls.length, 2);
  assert.ok(f.calls[0].max_tokens <= 256 && f.calls[0].frequency_penalty > 0);
});
test('JSON repetition, corrupt text, length and incomplete streams never populate cache or history', async t => {
  const f = await model(t, (res, body, n) => {
    if (n === 1) return json(res, bad);
    if (n === 2) return json(res, '这 one �engfo dis one dis onefo disfo');
    if (n === 3) return json(res, '只翻了半句', 'length');
    res.setHeader('Content-Type', 'text/event-stream');
    if (n === 4) { delta(res, '中途断开'); return res.end(); }
    if (n === 5) { delta(res, '输出到上限', 'length'); return res.end('data: [DONE]\n\n'); }
    delta(res, '哈哈哈，'); delta(res, '快跑！', 'stop'); res.end('data: [DONE]\n\n');
  });
  const options = { ...f.options, provider:'llamacpp', contextEnabled:true };
  const ask = () => f.service.translate(source, options);
  for (let i = 0; i < 5; ++i) await assert.rejects(ask(), /(?:Invalid|Incomplete) local translation/);
  assert.equal(await ask(), '哈哈哈，快跑！');
  assert.ok(f.calls[0].frequency_penalty > 0 && f.calls[0].max_tokens <= 256);
  assert.equal(f.calls.length, 6);
  await f.service.translate('着いたよ。', options);
  const previous = JSON.parse(f.calls.at(-1).messages.at(-1).content).previous;
  assert.deepEqual(previous, [{ source, translation:'哈哈哈，快跑！' }]);
});
test('laughter, shouts and repeated phrases follow the source in either language', () => {
  const { invalidGeneration } = require('../core/local-generation.cjs');
  for (const [jp, translation, count] of [
    ['は','哈',18], ['あ','啊',20], ['好き','喜欢',9], ['大好き','喜欢你',6],
    ['殺すぞ','杀了你',6], ['ドキドキ','扑通扑通',9], ['ドキドキ','ドキドキ',9],
    ['は','ha',12], ['い','o',20], ['あ','h',20],
  ]) {
    const prefix = translation === 'o' ? 'N' : translation === 'h' ? 'A' : '';
    const line = prefix + translation.repeat(count);
    assert.equal(invalidGeneration(line, jp.repeat(count)), false, line);
    assert.equal(invalidGeneration(line, '駅まで走ろう。今日は天気がよくて安心したよ。'), true, line);
  }
});
test('faithful repetitions survive JSON and streaming, runaway continuation is rejected', async t => {
  const jp = '好き'.repeat(9), zh = '喜欢'.repeat(9);
  const f = await model(t, (res, body, n) => {
    if (n === 1) return json(res, zh);
    res.setHeader('Content-Type', 'text/event-stream');
    for (let i = 0; i < (n === 2 ? 9 : 40); ++i) delta(res, '喜欢');
    delta(res, '', 'stop');
    res.end('data: [DONE]\n\n');
  });
  assert.equal(await f.service.translate(jp, f.options), zh);
  assert.equal(await f.service.translate(jp + '！', f.options), zh);
  await assert.rejects(f.service.translate(jp + '。', f.options), /Invalid local translation/);
});
test('LM Studio has room for reasoning tokens on a short line', async t => {
  const f = await model(t, (res, body) => body.max_tokens >= 512
    ? json(res, '好的。') : json(res, '', 'length'));
  assert.equal(await f.service.translate('はい。', { ...f.options, provider:'lmstudio', model:'reasoning' }), '好的。');
});
for (const replace of [false, true]) test('local prefetch restarts after ' + (replace ? 'provider replacement' : 'a cursor jump'), async t => {
  const f = await model(t, (res, body, n) => n === 1 ? res.flushHeaders() : json(res, '新位置'));
  const fill = new Map(), reader = readerFor(f);
  let at = 1;
  const provider = { fill, upcoming:() => [{ at, text:source, context:[] }] };
  reader.gal = {hooks:{originalText:provider}};
  reader.scriptPrefetch = {service:f.service, keysAt:Date.now()};
  const old = ahead(reader);
  await f.started;
  if (replace) reader.gal.hooks.originalText = { ...provider, fill:new Map() };
  else at = 50; // Same text, different script position.
  const next = ahead(reader);
  assert.equal(await f.stopped, true);
  assert.equal(await old, 0);
  await next;
  if (replace) assert.equal(fill.size, 0);
  assert.equal(reader.gal.hooks.originalText.fill.get(source), '新位置');
  assert.equal(f.calls.length, 2);
});
test('stationary and linear captures keep a still-upcoming prefetch running', async t => {
  let release;
  const f = await model(t, res => { release = () => json(res, '跑到车站吧。'); });
  const fill = new Map(), reader = readerFor(f);
  let rows = [{ at:8, text:source, context:[] }];
  reader.gal = {hooks:{originalText:{ fill, upcoming:() => rows }}};
  reader.scriptPrefetch = {service:f.service, keysAt:Date.now()};
  const pending = ahead(reader);
  await f.started;
  await ahead(reader);
  rows = [{ ...rows[0] }, { at:9, text:'次の駅です。', context:[] }];
  await ahead(reader);
  release();
  assert.equal(await pending, 1);
  assert.equal(fill.get(source), '跑到车站吧。');
  assert.equal(f.calls.length, 1);
});
test('existing machine fills ignore bad rows and preserve normal translations', () => {
  const ot = require('../services/original-text.cjs');
  const id = 'fixture', dir = path.join(root, 'data', 'original-text',
    require('node:crypto').createHash('sha256').update(id).digest('hex').slice(0,16));
  fs.mkdirSync(dir, {recursive:true});
  const file = path.join(dir, 'fill-live.json');
  const jp = '好き'.repeat(9), zh = '喜欢'.repeat(9);
  fs.writeFileSync(file, JSON.stringify({schema:ot.SCHEMA,lines:{
    [jp]:zh,
    [ot.norm(source)]:bad, [ot.norm('はい。')]:'好的。', [ot.norm('何？')]:'这 one �engfo dis one dis onefo disfo',
  }}));
  const store = ot._fillStore(root, id, 'live');
  assert.equal(store.get('はい。'), '好的。');
  assert.equal(store.get(jp), zh);
  store.set('あ'.repeat(20), '啊'.repeat(20));
  assert.equal(store.get('あ'.repeat(20)), '啊'.repeat(20));
  assert.equal(store.has(source), false);
  assert.equal(store.has('何？'), false);
  store.set(source, '请快走'.repeat(10));
  assert.equal(store.has(source), false);
  store.set(source, '跑到车站吧。');
  store.flush();
  assert.deepEqual(Object.values(JSON.parse(fs.readFileSync(file)).lines).sort(), [zh, '啊'.repeat(20), '好的。', '跑到车站吧。'].sort());
});
