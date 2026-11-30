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
 await t.test('button geometry places readings above the corresponding glyphs and translations below', async () => {
  panel('clear');
  const captions=['看守とアリサの後を追った','その場から動かない'];
  panel('add','a',captions[0]); panel('add','b',captions[1]);
  const frame=(i,dy=0,part=0)=>{
   const y=260+i*74+dy, x=i?480:400;
   const glyphs=Array.from(captions[i],(_,j)=>[x+j*24,y,x+(j+1)*24,y+24]);
   send({type:'hookNaninovelChoice',event:'box',panel:'1',id:i?'b':'a',sw:1280,sh:720,
    button:[300,y-14,900,y+44],size:24,offset:part===2?4:0,count:glyphs.length,
    glyphs:part===1?glyphs.slice(0,4):part===2?glyphs.slice(4):glyphs});
  };
  const read=()=>browser.evaluate(`Array.from(document.querySelectorAll('.megulit-choice'), n=>{
   const rect=s=>n.querySelector(s).getBoundingClientRect().toJSON();
   return {ruby:rect('rt'),cn:rect('.megulit-choice-cn'),pass:getComputedStyle(n).pointerEvents==='none'};
  })`);
  await browser.evaluate(`window.__megulitChinese.rubyAnnotations = text => text.startsWith('看')
    ? [{start:0,end:2,reading:'かんしゅ'}] : [{start:2,end:3,reading:'ば'}]`);
  frame(0,0,1);
  await tick(); await render();
  assert.equal(await browser.evaluate("document.querySelectorAll('.megulit-choice-summary').length"),1,'incomplete geometry keeps the fallback');
  frame(0,0,2);
  await tick(); await render();
  assert.equal(await browser.evaluate("document.querySelectorAll('.megulit-choice-summary').length"),0,'one located button retires the detached list');
  frame(1);
  await tick();
  hooks.choiceBoxes({status:'miss',sw:1280,sh:720,items:[],missed:captions});
  await render();
  await browser.evaluate(`window.__megulitChinese.deliverChoiceTranslations(requests.at(-1).request,
    {rows:[{text:'追上看守和亚里沙'},{text:'留在原地'}]})`);
  const [first,second]=await read();
  for(const [row,top,center,rubyCenter] of [[first,260,400+captions[0].length*12,424],[second,334,480+captions[1].length*12,540]]){
   assert.ok(row.pass && row.ruby.height>0 && row.ruby.bottom<=top);
   assert.ok(Math.abs(row.ruby.left+row.ruby.width/2-rubyCenter)<1);
   assert.ok(row.cn.height>0 && row.cn.top>=top+24);
   assert.ok(Math.abs(row.cn.left+row.cn.width/2-center)<1);
  }
  assert.ok(first.cn.bottom<=320);
  frame(1,-20);
  await tick(); await render();
  const [tight,moved]=await read();
  assert.ok(tight.cn.bottom<=300 && tight.cn.height>=24*.55-1 && tight.cn.height<first.cn.height);
  assert.equal(Math.round(second.ruby.top-moved.ruby.top),20);
  panel('lost','a');panel('lost','b');
  await tick();await render();
  assert.equal(await browser.evaluate("document.querySelectorAll('.megulit-choice-summary').length"),1);
 });
 const box=(id,button,glyphs)=>send({type:'hookNaninovelChoice',event:'box',panel:'1',id,sw:1280,sh:720,
  button,size:24,offset:0,count:glyphs.length,glyphs});
 await t.test('cleaned captions keep readings centered on their original TMP glyphs',async()=>{
  panel('clear');
  const caption='看守と話す';
  await browser.evaluate(`window.__megulitChinese.rubyAnnotations=()=>[{start:0,end:2,reading:'かんしゅ'},{start:3,end:4,reading:'はな'}]`);
  const centers=[];
  for(const [raw,printed] of [[caption,caption],['　 '+caption,'　 '+caption],
   ['　看守<size=50%>かんしゅ</size>と話す','　看守かんしゅと話す']]){
   panel('add','a',raw);
   const glyphs=Array.from(printed,(_,j)=>[400+j*24,260,424+j*24,284]);
   box('a',[300,246,900,304],glyphs);
   await tick();await render();
   assert.equal(hooks.state.hookChoices.items[0].text,caption);
   centers.push(await browser.evaluate(`Array.from(document.querySelectorAll('.megulit-choice rt'),rt=>{
    const r=rt.getBoundingClientRect();return Math.round(r.left+r.width/2);
   })`));
  }
  assert.deepEqual(centers,[[424,484],[472,532],[448,604]]);
 });
 await t.test('OCR cannot replace dialogue while even one native option is located',async()=>{
  panel('clear');panel('add','a','その場から動かない');panel('add','b','先に進む');
  box('b',[300,320,900,378],Array.from('先に進む',(_,i)=>[400+i*24,334,424+i*24,358]));
  await tick();
  const line='まだ決めていないよ。';
  hooks.emitSource(line,'live');
  const clock=hooks.now()+10000;
  t.mock.method(hooks,'now',()=>clock);
  const shown=[];
  for(const [i,text] of ['その場所から動かない','静かな夜が明けていく'].entries()){
   hooks.ocrLine({source:'ocr',visible:true,once:true,id:71+i,text,sw:1280,sh:720,rows:[{text,x:400,y:260,w:240,h:24}]});
   hooks.ocrFlush();shown.push(hooks.state.hookSource);
  }
  assert.deepEqual(shown,[line,line]);
 });
 await t.test('minimum-size translation starts below its own ink when adjacent buttons touch',async()=>{
  await browser.evaluate(`window.__megulitChinese.rubyAnnotations=text=>text.startsWith('看')?[{start:0,end:2,reading:'かんしゅ'}]:[{start:2,end:3,reading:'ば'}]`);
  panel('clear');panel('add','a','看守と話す');panel('add','b','その場に残る');
  for(const [id,text,y] of [['a','看守と話す',260],['b','その場に残る',310]]){
   box(id,[300,y-16,900,y+34],Array.from(text,(_,j)=>[400+j*24,y,424+j*24,y+24]));
  }
  await tick();await render();
  await browser.evaluate(`window.__megulitChinese.deliverChoiceTranslations(requests.filter(r=>r.type==='choiceTranslations').at(-1).request,
   {rows:[{text:'与看守交谈'},{text:'留在原地'}]})`);
  const rect=await browser.evaluate(`document.querySelector('.megulit-choice-cn').getBoundingClientRect().toJSON()`);
  assert.ok(rect.top>=286 && rect.top<294,`translation starts at ${rect.top}, Japanese ends at 284 and button ends at 294`);
  assert.ok(Math.abs(rect.height-24*.55)<.1);
 });
});
