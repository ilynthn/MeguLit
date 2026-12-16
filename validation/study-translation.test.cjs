// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const providers = require('../core/providers.cjs');
const {machineTranslate} = require('../core/engines.cjs');

test('an unchanged reader still asks for Japanese to Simplified Chinese', async () => {
  const service = providers.createTranslationService(async url => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('sl'), 'ja');
    assert.equal(params.get('tl'), 'zh-CN');
    return Response.json([[['明天见']]]);
  });
  assert.equal(await service.translate('また明日', {provider:'google'}), '明天见');
});

test('both languages reach the selected provider and Japanese and Korean answers are retained', async () => {
  const requests = [];
  const service = providers.createTranslationService(async url => {
    const params = new URL(url).searchParams;
    requests.push([params.get('sl'), params.get('tl')]);
    return Response.json([[[requests.length === 1 ? 'また明日' : '내일 봐']]]);
  });
  const request = targetLanguage => service.translate('See you tomorrow', {provider:'google',sourceLanguage:'en',targetLanguage});
  assert.equal(await request('ja'), 'また明日');
  assert.equal(await request('ko'), '내일 봐');
  assert.deepEqual(requests, [['en','ja'],['en','ko']]);
});

test('a user-selected chat model gets the actual language direction and keeps its custom prompt', async () => {
  const messages = [];
  const service = providers.createTranslationService(async (_url, request) => {
    const payload = JSON.parse(request.body);
    messages.push(payload.messages[0].content);
    return Response.json({choices:[{message:{content:messages.length === 1 ? 'おやすみ' : '잘 자요'}}]});
  });
  const options = {provider:'localapi',baseUrl:'http://localhost:8080/v1',model:'test',translationPrompt:'Keep names.',sourceLanguage:'zh',contextEnabled:false};
  assert.equal(await service.translate('晚安', {...options,targetLanguage:'ja'}), 'おやすみ');
  assert.equal(await service.translate('晚安', {...options,targetLanguage:'ko'}), '잘 자요');
  assert.equal(await service.translate('明天见', {...options,targetLanguage:'ko-KR'}), '잘 자요');
  assert.match(messages[0], /Chinese.*Japanese.*\n.*\nKeep names\./s);
  assert.match(messages[1], /Chinese.*Korean/s);
  await assert.rejects(service.translate('Good night', {provider:'sakura',sourceLanguage:'en',targetLanguage:'ko'}), /TRANSLATION_TARGET_UNSUPPORTED/);
  assert.equal(messages.length, 3);
});

test('paid translation APIs retain both language codes and their own spelling of each code', async () => {
  const sent = {};
  for (const name of ['baiduapi','youdaoapi','tencentapi','aliyunapi','xiaoniu','googleapi','yandexapi']) {
    await machineTranslate(name,'잘 자요','id:key',async (_url, {body}) => {
      sent[name] = body[0]==='{' ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body));
      return Response.json({translation:['おやすみ'],trans_result:[{dst:'おやすみ'}],Response:{TargetText:'おやすみ'},
        Code:'200',Data:{Translated:'おやすみ'},tgt_text:'おやすみ',data:{translations:[{translatedText:'おやすみ'}]},translations:[{text:'おやすみ'}]});
    },undefined,'ja','ko');
  }
  const {baiduapi:b,youdaoapi:y,tencentapi:t,aliyunapi:a,xiaoniu:x,googleapi:g,yandexapi:r} = sent;
  assert.deepEqual([b.from,b.to], ['kor','jp']);
  for (const pair of [[y.from,y.to],[t.Source,t.Target],[a.SourceLanguage,a.TargetLanguage],[x.from,x.to],[g.source,g.target],[r.sourceLanguageCode,r.targetLanguageCode]]) {
    assert.deepEqual(pair, ['ko','ja']);
  }
});
