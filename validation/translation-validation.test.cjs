// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTranslationService } = require('../core/providers.cjs');
const { Reader } = require('../services/reader.cjs');

const previous = '電車が駅に着いた。';
const current = '明日は早く起きなくちゃ。';
const next = '駅まで歩いていこう。';
const translated = '明天得早点起床。';
const nextTranslation = '走路去车站吧。';
const deepseek = { provider: 'deepseek' };
const response = (content, index = 0) => ({ index, message: { content } });

function chatFixture(respond) {
  const requests = [];
  const service = createTranslationService(async (_url, init) => {
    const body = JSON.parse(init.body);
    const user = body.messages.at(-1).content;
    let input;
    try { input = JSON.parse(user); } catch { input = { current: user }; }
    requests.push({ body, input });
    const choices = respond(input, requests.length, body);
    return { ok: true, json: async () => ({ choices }) };
  }, 'test-key');
  service.setKey('https://api.deepseek.com', 'test-key');
  return { service, requests };
}

for (const [label, invalid] of [
  ['原句原样返回', current],
  ['原句只改了标点和一个假名', '「明日は早く起きなきゃ！」'],
  ['改写后仍是日文', '明日は早起きしないといけないね。'],
]) {
  test(`DeepSeek：${label}时去掉上下文重试一次`, async () => {
    const { service, requests } = chatFixture((_, count) => [response(count === 1 ? invalid : translated)]);
    service.observeSource(previous);
    assert.equal(await service.translate(current, deepseek), translated);
    assert.deepEqual(requests.map(({ input }) => input.previous?.map(line => line.source) || []), [[previous], []]);
    assert.equal(await service.translate(current, deepseek), translated);
    assert.equal(requests.length, 2);
  });
}

test('同一句重试后仍是日文时无译文可显示，两次请求共享结果', async () => {
  const { service, requests } = chatFixture(() => [response(current)]);
  assert.deepEqual(await Promise.all([service.translate(current, deepseek), service.translate(current, deepseek)]), ['', '']);
  assert.equal(requests.length, 2);
});

test('回包校验保留单引号里的日语引用', async () => {
  const source = '「ありがとう」と彼は囁いた。';
  for (const [result, learnerLanguage] of [
    ['他轻声说了句‘ありがとう’。', 'zh'],
    ["他轻声说了句'ありがとう'。", 'zh'],
    ["He'd whispered 'ありがとう'.", 'en'],
  ]) {
    const { service, requests } = chatFixture(() => [response(result)]);
    assert.equal(await service.translate(source, { ...deepseek, learnerLanguage }), result);
    assert.equal(requests.length, 1);
  }
});

test('日文回声加上单引号后仍应拦截', async () => {
  const source = '「ありがとう」と彼は囁いた。';
  for (const echo of [
    "'ありがとう'と彼は囁いた。",
    '‘どうもありがとう’',
  ]) {
    const { service, requests } = chatFixture(() => [response(echo)]);
    assert.equal(await service.translate(source, deepseek), '');
    assert.equal(requests.length, 2);
  }
});

test('免费机翻原样回传时可换线路，后续读取干净的译文', async () => {
  const hosts = [];
  const service = createTranslationService(async (url) => {
    const host = new URL(url).hostname;
    hosts.push(host);
    return { ok: true, json: async () => host === 'edge.microsoft.com'
      ? [{ translations: [{ text: translated }] }] : [[[current, current]]] };
  });
  for (let i = 0; i < 2; i++) assert.equal(await service.translate(current, { provider: 'google' }), translated);
  assert.deepEqual(hosts, ['translate.googleapis.com', 'edge.microsoft.com']);
});

for (const [label, choices] of [
  ['少一条', []],
  ['多一条', [response('错误的批次译文。'), response(nextTranslation, 1)]],
  ['编号乱序', [response(nextTranslation, 1), response('错误的批次译文。')]],
  ['仅返回其他编号', [response(nextTranslation, 1)]],
]) {
  test(`单句请求收到${label}时整份回包作废`, async () => {
    const { service, requests } = chatFixture((input, count) => count === 1 ? choices : [response(input.current === current ? translated : nextTranslation)]);
    service.observeSource(previous);
    assert.deepEqual([await service.translate(current, deepseek), await service.translate(next, deepseek)], [translated, nextTranslation]);
    assert.deepEqual(requests.map(({ input }) => input.current), [current, current, next]);
    assert.equal(requests[1].input.previous, undefined);
  });
}

for (const [provider, base, wrap] of [
  ['deepl', 'https://api-free.deepl.com', texts => ({ translations: texts.map(text => ({ text })) })],
  ['bing', 'https://api.cognitive.microsofttranslator.com', texts => texts.map(text => ({ translations: [{ text }] }))],
  ['caiyunapi', 'https://api.interpreter.caiyunai.com', texts => ({ target: texts })],
  ['googleapi', 'https://translation.googleapis.com', texts => ({ data: { translations: texts.map(translatedText => ({ translatedText })) } })],
]) {
  test(`${provider} 只接收单句请求对应的一条译文`, async () => {
    let calls = 0;
    const service = createTranslationService(async () => {
      const texts = ++calls === 1 ? [nextTranslation, translated] : [translated];
      return { ok: true, json: async () => wrap(texts) };
    });
    service.setKey(base, 'test-key');
    assert.equal(await service.translate(current, { provider }), translated);
    assert.equal(calls, 2);
  });
}

test('后到的旧台词翻译只用该句之前的上下文', async () => {
  for (const options of [deepseek, { ...deepseek, detached: true, historical: true }]) {
    const { service, requests } = chatFixture(input => [response(input.previous?.some(line => line.source === next)
      ? translated + '\n' + nextTranslation : translated)]);
    for (const line of [previous, current, next]) service.observeSource(line);
    assert.equal(await service.translate(current, options), translated);
    assert.deepEqual(requests[0].input.previous?.map(line => line.source), [previous]);
  }
});

test('整段机翻缓存只回填到相同原文，保留精确命中', () => {
  const reader = Object.create(Reader.prototype);
  reader.zeroLatencyEnabled = () => false;
  const paragraph = current + '行こう。';
  const paragraphTranslation = translated + nextTranslation;
  reader.embedCached(paragraph, paragraphTranslation, { language: 'zh', source: 'local' });
  assert.equal(reader.localTranslation(current, 'zh'), '');
  assert.equal(reader.localTranslation(paragraph, 'zh'), paragraphTranslation);
});

test('坏的预翻译缓存作废，已配对的人工翻译可继续使用', () => {
  const reader = Object.create(Reader.prototype);
  reader.zeroLatencyEnabled = () => false;
  let source = 'machine';
  reader.gal = { hooks: { scriptTranslation(_text, returned) {
    returned.source = source;
    return source === 'machine' ? current : translated;
  } } };
  assert.equal(reader.localTranslation(current, 'zh'), '');
  source = 'patch';
  assert.equal(reader.localTranslation(current, 'zh'), translated);
});

test('档案里命中的角色别名和用户指定的译名一起送到 DeepSeek 和 Sakura', async () => {
  const memory = require('../core/game-memory.cjs');
  const gameMemory = memory.view(memory.clean({ schema: 1, characters: [
    { id: 'hero', name: '七瀬花', aliases: ['ハナ', 'ナナ'], zh: '七濑花', user: { zh: '七濑华' } },
  ] }, 'g1'));
  const line = 'ハナちゃん、早く来て。';
  const chat = chatFixture((input, _, body) => {
    const aliasIsMapped = body.messages[1].content.includes('ハナ->七濑华')
      || input.profile?.characters?.some(person => person.aliases?.includes('ハナ') && person.zh === '七濑华');
    return [response(aliasIsMapped ? '七濑华，快过来。' : '花奈，快过来。')];
  });
  assert.equal(await chat.service.translate(line, { ...deepseek, gameMemory }), '七濑华，快过来。');
  assert.deepEqual(chat.requests[0].input.profile.characters[0].aliases, ['ハナ']);

  const sakura = chatFixture((_input, _, body) => [
    response(body.messages[1].content.includes('ハナ->七濑华') ? '七濑华，快过来。' : '花奈，快过来。'),
  ]);
  assert.equal(await sakura.service.translate(line, { provider: 'sakura', gameMemory }), '七濑华，快过来。');
});

test('只有术语表登记了译名时，角色档案仍带上该译名', async () => {
  const memory = require('../core/game-memory.cjs');
  const gameMemory = memory.view(memory.clean({ schema: 1,
    characters: [{ id: 'hero', name: '七瀬花' }],
    terms: [{ id: 'name', ja: '七瀬花', kind: 'name', user: { zh: '七濑华' } }],
  }, 'g1'));
  const { service } = chatFixture(input => [
    response(input.profile?.characters?.some(person => person.zh === '七濑华') ? '七濑华，快过来。' : '七濑花，快过来。'),
  ]);
  assert.equal(await service.translate('七瀬花ちゃん、早く来て。', { ...deepseek, gameMemory }), '七濑华，快过来。');
});

test('保留带明确中文正文的日语引用、同形中文以及原有多行格式', async () => {
  for (const [source, result] of [
    ['「ありがとう」って言った。', '他说了声「ありがとう」。'],
    ['確認', '确认'],
    ['了解。', '了解。'],
    ['準備はできた。\n始めよう。', '准备好了。\n开始吧。'],
  ]) {
    const { service, requests } = chatFixture(() => [response(result)]);
    assert.equal(await service.translate(source, deepseek), result);
    assert.equal(requests.length, 1);
  }
});
