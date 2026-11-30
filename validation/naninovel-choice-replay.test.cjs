// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const {HookNative} = require('../core/hook-native.cjs');
const {startEdge} = require('./library-views-perf.cjs');

test('Naninovel choice panel sends both captions to the reader for ruby and translation, then retires them', async t => {
 const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'naninovel-choices-'));
 const saved = [process.env.MEGULIT_WORK, process.env.MEGULIT_ROOT];
 process.env.MEGULIT_WORK = process.env.MEGULIT_ROOT = dir;
 const child = new EventEmitter();
 child.stdout = new PassThrough();
 child.stdin = new PassThrough();
 const events = [], located = [];
 const hooks = new HookNative({native:dir, hook:dir, logs:dir}, m => events.push(m), () => child);
 let browser;
 t.after(async () => {
  child.stdout.end();
  hooks.process = null;
  await hooks.stop();
  await browser?.stop();
  for (const [i,key] of ['MEGULIT_WORK','MEGULIT_ROOT'].entries()) {
   if (saved[i] === undefined) delete process.env[key]; else process.env[key] = saved[i];
  }
  fs.rmSync(dir, {recursive:true, force:true, maxRetries:8, retryDelay:100});
 });
 for (const name of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])
  fs.writeFileSync(path.join(dir,name), 'fixture');
 t.mock.method(HookNative, 'syncShippedHook', () => {});
 t.mock.method(HookNative, 'fetchRuntimeDump', () => {});
 hooks.drawSync = () => {};
 hooks.locateChoices = texts => located.push(texts.slice());
 hooks.wanted = true;
 hooks.windowState = {bound:true};
 hooks.preferences = {hookProfile:'read'};
 hooks.start({pid:123, hwnd:'123', name:'fixture.exe', started:'1795280000000'});
 const send = m => child.stdout.write(JSON.stringify(m)+'\n');
 const panel = (event, id='', text='') => send({type:'hookNaninovelChoice', event, panel:'1', id, text});
 const tick = () => new Promise(resolve => setImmediate(resolve));
 const texts = ['レイアを庇った','ただ見守った'];
 const dialogue = 'それからどうしたの？';
 hooks.emitSource(dialogue, 'live');
 assert.equal(hooks.state.hookSource, dialogue);
 panel('add','a',texts[0]);
 panel('add','b',texts[1]);
 panel('add','b',texts[1]);
 await tick();
 assert.deepEqual(hooks.state.hookChoices?.items.map(i=>i.text), texts, 'both button captions reach hookChoices');
 assert.equal(hooks.state.hookSource, dialogue, 'choices preserve the dialogue');
 assert.deepEqual(located.at(-1), texts);
 const boxes = {status:'ok',sw:1280,sh:720,items:texts.map((text,i)=>({text,x0:300,x1:550,y0:200+i*90,y1:245+i*90}))};
 hooks.choiceBoxes(boxes);
 browser = await startEdge(path.join(dir,'edge'));
 await browser.evaluate(`window.requests = []; window.ruby = [];
  window.__megulitTranslateRequest = raw => requests.push(JSON.parse(raw));
  window.__megulitChinese = {rubyAnnotations: text => {
   ruby.push(text);
   return text.startsWith('レイア') ? [{start:4,end:5,reading:'かば'}] : [{start:2,end:4,reading:'みまも'}];
  }};`);
 await browser.evaluate(fs.readFileSync(path.join(__dirname,'../web/reader/modules/choice-overlay.js'),'utf8'));
 const render = () => browser.evaluate(`for (const m of ${JSON.stringify(events.splice(0))}) window.__megulitChinese.galStatus(m);`);
 await render();
 assert.deepEqual(await browser.evaluate('ruby'), texts);
 assert.deepEqual(await browser.evaluate('requests.filter(r=>r.type==="choiceTranslations").at(-1).items'), texts);
 assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll(".megulit-choice rt"),n=>n.textContent)'), ['かば','みまも']);
 await browser.evaluate(`window.__megulitChinese.deliverChoiceTranslations(requests.filter(r=>r.type==='choiceTranslations').at(-1).request,
  {rows:[{text:'袒护了蕾雅'},{text:'只是在旁观'}]});`);
 assert.deepEqual(await browser.evaluate('Array.from(document.querySelectorAll(".megulit-choice-cn:not([hidden])"),n=>n.textContent)'), ['袒护了蕾雅','只是在旁观']);
 panel('remove','a');
 await tick();
 assert.deepEqual(hooks.state.hookChoices?.items.map(i=>i.text), [texts[1]]);
 panel('hide');
 await tick();
 assert.equal(hooks.state.hookChoices, null);
 panel('show');
 await tick();
 assert.deepEqual(hooks.state.hookChoices?.items.map(i=>i.text), [texts[1]]);
 panel('clear');
 await tick();
 hooks.choiceBoxes(boxes);
 await render();
 assert.equal(await browser.evaluate('document.querySelectorAll(".megulit-choice-layer").length'), 0);
 assert.equal(hooks.state.hookChoices, null);
 panel('add','a',texts[0]);
 panel('add','b',texts[1]);
 await tick();
 await t.test('a buffered dialogue line leaves the panel and its locator active', () => {
  const pending = hooks.state.hookChoices;
  const timer = hooks.choiceTimer;
  hooks.emitSource('まだ選んでいないよ。', 'live');
  assert.equal(hooks.state.hookSource, 'まだ選んでいないよ。');
  assert.equal(hooks.state.hookChoices, pending);
  assert.equal(hooks.choiceTimer, timer);
 });
 await t.test('an entire group can be positioned with captions through 320 characters', async () => {
  for (const length of [121,320]) {
   const caption = '次の行動を選ぶ'.repeat(46).slice(0,length);
   panel('add','a',caption);
   await tick();
   hooks.choiceBoxes({status:'ok',sw:1280,sh:720,items:[caption,texts[1]].map((text,i)=>({text,x0:300,x1:900,y0:200+i*90,y1:245+i*90}))});
   assert.deepEqual(hooks.state.hookChoices.items.map(i=>[i.text,i.y0]), [[caption,200],[texts[1],290]]);
  }
 });
});
