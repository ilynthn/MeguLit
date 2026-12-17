// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function timerHarness() {
  let serial = 0;
  const timers = new Map();
  return {
    timers,
    setTimeout(fn) { timers.set(++serial,fn); return serial; },
    clearTimeout(id) { timers.delete(id); },
    fire() { const [id,fn] = timers.entries().next().value; timers.delete(id); return fn(); }
  };
}
function reader() {
  const b = {}, maps = [], timer = timerHarness(), window = {
    __megulitChinese:b, __megulitTranslateRequest() {}
  };
  const source = fs.readFileSync(path.join(__dirname,'../web/reader/modules/save-sentence.js'),'utf8');
  vm.runInNewContext(source, {
    window, ...timer, document:{querySelectorAll:() => []}, addEventListener() {},
    Map:class extends Map { constructor() { super(); maps.push(this); } }
  });
  return {b, window, keep:b.savedSentences, ...timer, size:() => maps.reduce((n,m) => n+m.size,0)};
}

test('连续查询 3000 条收藏状态，回复即释放计时器、空队列，旧状态可重新查询', async () => {
  const {b,keep,timers,size} = reader();
  for (let i=0;i<3000;i++) {
    const text = '台詞'+i, result = keep.state(text);
    b.sentenceState(text,true,'');
    assert.equal((await result).saved,true);
  }
  assert.equal(timers.size,0);
  assert.ok(size()<=512,'收藏状态及已完成队列仍保留 '+size()+' 个键');
  assert.equal(keep.isSaved('台詞0'),undefined);
  assert.equal(keep.isSaved('台詞2999'),true);
  const old = keep.state('台詞0');
  b.sentenceState('台詞0',false,'');
  assert.equal((await old).saved,false);
  for (let i=0;i<1000;i++) keep.markSaved('自動'+i);
  assert.ok(size()<=512);
  assert.equal(keep.isSaved('自動999'),true);
});

test('同句请求逐个结算，超时、发送异常、服务失败均释放队列，不误通知收藏发生变化', async () => {
  const {b,keep,timers,fire,size,window} = reader();
  let changes = 0;
  keep.onChange(() => changes++);
  const first = keep.state('同じ'), second = keep.save('同じ','相同');
  fire();
  await assert.rejects(first,/TIMEOUT/);
  assert.equal(timers.size,1);
  b.sentenceState('同じ',true,'',true);
  assert.equal((await second).created,true);
  assert.equal(timers.size,0);
  const failed = keep.state('失敗');
  b.sentenceState('失敗',false,'FAIL');
  await assert.rejects(failed,/FAIL/);
  assert.equal(changes,1);
  window.__megulitTranslateRequest = () => { throw Error('offline'); };
  await assert.rejects(keep.remove('別の文'),/offline/);
  assert.equal(size(),1);
  assert.equal(timers.size,0);
});

function examples() {
  const timer = timerHarness(), els = [];
  const source = fs.readFileSync(path.join(__dirname,'../web/example-ruby.js'),'utf8').replace(/^export /gm,'');
  const doc = {querySelectorAll:() => els, documentElement:{style:{setProperty() {}},classList:{toggle() {}}}};
  const instance = vm.runInNewContext(source+'\n;({flush,cache,tries,setApi(fn){api=fn;}})',{document:doc,...timer});
  const elsOf = (n,prefix) => Array.from({length:n},(_,i) => ({isConnected:true, dataset:{exr:prefix+i}}));
  return {els,elsOf,...instance,...timer};
}

test('例句多于缓存上限时每条都在本轮挂载，淘汰后可重查，不触发重复重试', async () => {
  const {els,elsOf,setApi,flush,cache,timers} = examples();
  let requests = 0;
  setApi(async (action,args) => {
    if (action==='settings_get') return {};
    requests+=args.items.length;
    assert.ok(args.items.length<=120);
    return {ready:true,items:args.items.map(({text}) => ({text,spans:[]}))};
  });
  els.push(...elsOf(3500,'例文'));
  await flush();
  assert.ok(els.every(el => el.dataset.exrDone));
  assert.equal(requests,3500);
  assert.ok(cache.size<=3000,'例句缓存 '+cache.size);
  assert.equal(timers.size,0);
  els.push(...elsOf(1,'例文'));
  await flush();
  assert.equal(requests,3501);
  assert.ok(els.at(-1).dataset.exrDone);
});

test('例句失败只重试当前页面，恢复后清掉失败记录，卸载的句子不占用重试表', async () => {
  const {els,elsOf,setApi,flush,tries,timers} = examples();
  let ready=false;
  setApi(async (action,args) => action==='settings_get'?{}:
    {ready,items:args.items.map(({text}) => ({text,retry:!ready,spans:[]}))});
  for (let i=0;i<12;i++) {
    els.splice(0,els.length,...elsOf(300,'未処理'+i+'-'));
    await flush();
  }
  assert.ok(timers.size<=1,'重复安排的重试 '+timers.size);
  assert.ok(tries.has(els[0]));
  ready=true;
  await flush();
  assert.ok(els.every(el => el.dataset.exrDone && !tries.has(el)));
  assert.equal(timers.size,0);
});

test('慢请求中切换 100 个页面，仅最后一页补查，最多一个注音请求在途', async () => {
  const {els,elsOf,setApi,flush,timers,fire} = examples();
  let release;
  const gate = new Promise(resolve => { release=resolve; });
  const requested = [];
  setApi(async (action,args) => {
    if (action==='settings_get') return {};
    requested.push(args.items[0].text);
    await gate;
    return {ready:true,items:args.items.map(({text}) => ({text,spans:[]}))};
  });
  els.push(...elsOf(1,'旧'));
  const requests = [flush()];
  await new Promise(setImmediate);
  for (let i=1;i<=100;i++) {
    els.splice(0,1,...elsOf(1,'新'+i+'-'));
    requests.push(flush());
  }
  await new Promise(setImmediate);
  release();
  await Promise.all(requests);
  assert.equal(requested.length,1);
  assert.equal(timers.size,1);
  await fire();
  assert.deepEqual(requested,['旧0','新100-0']);
  assert.ok(els[0].dataset.exrDone);
});

test('241 条例句的首批未返回时翻页，丢掉旧页后两批，直接给新页注音', async () => {
  const {els,elsOf,setApi,flush,timers,fire} = examples();
  let release;
  const gate = new Promise(resolve => { release=resolve; });
  const batches = [];
  setApi(async (action,args) => {
    if (action==='settings_get') return {};
    batches.push([args.items[0].text,args.items.length]);
    if (batches.length===1) await gate;
    return {ready:true,items:args.items.map(({text}) => ({text,spans:[]}))};
  });
  els.push(...elsOf(241,'旧'));
  const old = flush();
  await new Promise(setImmediate);
  for (const el of els) el.isConnected=false;
  els.splice(0,els.length,...elsOf(2,'新'));
  await flush();
  release();
  await old;
  assert.equal(timers.size,1);
  await fire();
  assert.deepEqual(batches,[['旧0',120],['新0',2]]);
  assert.ok(els.every(el => el.dataset.exrDone));
  assert.equal(timers.size,0);
});

test('切走一部分例句后，下一批只保留页面上仍待注音的内容', async () => {
  const {els,elsOf,setApi,flush} = examples();
  const batches = [];
  els.push(...elsOf(241,'文'));
  setApi(async (action,args) => {
    if (action==='settings_get') return {};
    batches.push(args.items.map(item=>item.text));
    if (batches.length===1) {
      for (const el of els.splice(120,119)) el.isConnected=false;
      els[120].dataset.exr='已改写';
    }
    return {ready:true,items:args.items.map(({text}) => ({text,spans:[]}))};
  });
  await flush();
  assert.equal(batches.length,2);
  assert.deepEqual(Array.from(batches[1]),['文240']);
  assert.ok(els.at(-1).dataset.exrDone);
});
