// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-24 没有种子的 NScripter 游戏（实测样本 S04）：打开回想后，MeguLit 的当前句和译文还盖在回想列表上。剧本自己画的回想、右键菜单、
   存读档都先用 textoff / texthide 收走文字窗口，解释器把「窗口在不在」记在自己的全局量里。原生侧看这个量报 window=0 / window=1
   （native/megulithook/NScripterText.h Follow，selftest/nscriptergame.cpp），阅读层跟着收走、回来。 */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),{Immersion}=require('../core/immersion.cjs');
const W=require('../tools/engine-sigs/nscripter-window.cjs'),F=require('../tools/engine-sigs/nscripter-window-fixture.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=nscripter ',BODY=P+'body=1 at=0 canvas=800,600 size=17 color=ffffffff pen=193,490,17;210,490,17;227,490,17 text=朝だ。';
const UNSEEDED=Profiles.profileFor({engine:'nscripter',exe:'nscr.exe'});

for(const immersion of [true,false])test('游戏收走文字窗口时当前句跟着收走，窗口回来时原样回来（沉浸'+(immersion?'开':'关')+'）',t=>{
 const g=live(t,UNSEEDED,{client:[800,600]});let now=1e6;const shown=[];
 const reader=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')shown.push(m.dialogVisible);},()=>now);
 reader.configure({immersion,dialogDetection:'marker'});reader.awayWithoutLine=()=>true;reader.source('朝だ。','nscripter','live');now+=5000;
 const feed=line=>{const n=g.events.length;B.receive(g.hook,line);for(const m of g.events.slice(n))if(m.type==='hookDialog')reader.engine(m.visible,m.engine,m.settled===true);};
 feed(BODY);assert.deepEqual(g.page().lines.map(l=>l.text),['朝だ。']);
 feed(P+'window=0');assert.equal(reader.visible,false,'回想、菜单打开：当前句不在画面上');assert.equal(reader.awayByDialog(),true,'这时没有原文要还给游戏');
 feed(P+'window=0');now+=5000;
 feed(P+'window=1');now+=200;reader.tick?.();
 assert.equal(reader.visible,true);assert.deepEqual(shown.slice(-2),[false,true],'只收一次、只回来一次');
 assert.deepEqual(g.page().lines.map(l=>l.text),['朝だ。'],'还是那一页，不用等下一句');
});
/* 2026-12-25 云端实测 S54：停在选项时打开自带回想。原生侧先收选项再收窗口、先放回窗口再放回选项（selftest/nscriptergame.cpp），
   以前退出后只有选项回来，上面那句一直不见 */
for(const immersion of [true,false])test('停在选项时打开回想：当前句和选项一起收走，退出后一起回来（沉浸'+(immersion?'开':'关')+'）',t=>{
 const g=live(t,UNSEEDED,{client:[800,600]});let now=1e6,line=true;
 const reader=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')line=m.dialogVisible&&m.choiceOnly!==true;},()=>now);
 reader.configure({immersion,dialogDetection:'marker'});reader.awayWithoutLine=()=>true;reader.source('朝だ。','nscripter','live');now+=5000;
 const feed=s=>{const n=g.events.length;B.receive(g.hook,s);for(const m of g.events.slice(n))if(m.type==='hookDialog')reader.engine(m.visible,m.engine,m.settled===true);};
 feed(BODY);reader.choices(true);assert.equal(line,true);
 reader.choices(false);feed(P+'window=0');assert.equal(line,false,'回想页上没有当前句');now+=5000;reader.tick();assert.equal(line,false);
 feed(P+'window=1');reader.choices(true);now+=1000;reader.tick();assert.equal(line,true,'退出后当前句和选项都在');
});
/* 2026-12-25 云端实测 S51：一句停了 13 秒，中间看过回想，转码调用里的字体名、路径凑够三个就被当成「回到了菜单」，译文没了 */
test('一句停得久、别的调用冒出几个短字串：引擎没清页，这一句就还在；清了页照旧判断',t=>{
 const g=live(t,UNSEEDED,{client:[800,600]}),h=g.hook;let now=1e6;h.now=()=>now;
 const left=()=>g.events.some(m=>m.hookSource===''&&m.hookSourceOrigin==='leave');
 const look=()=>['ＭＳ ゴシック','セーブ','ロード','Config'].forEach(sample=>{now+=4000;h.state.hookThreads=[{id:'a',selected:true,sample:'朝だ。'},{id:'b',sample}];h.leaveCheck();});
 B.receive(h,BODY);h.lastSource='朝だ。';h.lastSourceAt=now;look();
 assert.equal(left(),false);assert.equal(h.lastSource,'朝だ。');
 B.receive(h,P+'cleared=1');h.lastSource='朝だ。';h.lastSourceAt=now;look();assert.equal(left(),true,'回标题：清了页，和以前一样收走');
});
test('换了一个游戏进程时，收走的当前句不会一直收着',t=>{
 const g=live(t,UNSEEDED);B.receive(g.hook,P+'window=0');B.reset(g.hook);
 assert.deepEqual(g.events.filter(m=>m.type==='hookDialog').map(m=>m.visible),[false,true]);
});
/* 2027-01-02 ほたるゆき（萤雪）：换图前先清页、再收窗口，阅读层等下一页等了半秒，旧的一页留在背景图上 */
test('清了页又收走窗口：告诉阅读层别再留着旧的一页；窗口的去留不变',t=>{
 const g=live(t,UNSEEDED,{client:[800,600]});B.receive(g.hook,BODY);B.receive(g.hook,P+'cleared=1');
 assert.equal(g.events.some(m=>m.type==='hookWindowShut'),false,'只清了页：等下一页');
 B.receive(g.hook,P+'window=2');assert.equal(g.events.filter(m=>m.type==='hookWindowShut').length,1);assert.equal(g.events.some(m=>m.type==='hookDialog'),false);
});
test('只认 0、1、2；桥把这条记录转过来',()=>{
 assert.deepEqual(B.parse(P+'window=0'),{engine:'nscripter',window:0});assert.equal(B.parse(P+'window=3'),null);assert.equal(B.parse(P+'window=1 x'),null);
 // The bridge's own pattern for the short records, run on the record itself: which other words it lists is not this test's business.
 const cs=fs.readFileSync(path.join(__dirname,'../native/HookBridge.cs'),'utf8'),short=[...cs.matchAll(/@?"(\^?ToMe_DRAWRUN engine=\([a-z0-9|]*\) \(\?:[a-z|]*\)=\[0-9\])"/g)].map(m=>new RegExp(m[1]));
 assert.ok(short.some(r=>r.test(P+'window=0')&&r.test(P+'window=1')&&!r.test(P+'windows=1')));
});
test('2001 到 3.07 的九个构建都找得到文字窗口的全局量；对不上就当没有，不猜',()=>{
 const files=JSON.parse(fs.readFileSync(F.JSON_FILE,'utf8')).files,parts=l=>l.map(w=>({va:w.va,bytes:Buffer.from(w.hex,'hex')}));
 assert.equal(files.length,9);
 for(const f of files){
  const code=parts(f.code),data=parts(f.data),r=W.find(code,data);
  assert.deepEqual([r.shown-f.base,r.hidden&&r.hidden-f.base],[f.shown,f.hidden],f.name);
  assert.equal(!!f.hidden,!['build-2001','build-2002'].includes(f.name),f.name+' texthide');
  assert.deepEqual(W.find(code,[]),{shown:r.shown,hidden:0,lookback:0});assert.deepEqual(W.find([],data),{shown:0,hidden:0,lookback:0});
 }
 assert.equal(fs.readFileSync(F.HEADER,'utf8').replace(/\r/g,''),F.header(files));
});
/* 2026-12-25 自带的回想（点击等待时滚轮上翻）自己把文字窗口又放上去，再画以前的句子：只看窗口在不在，当前句就叠在回想页上（实测样本
   S03 S51 S53 S54）。回想是一个自己的循环，进去写 1、出来写 0。 */
test('自带回想开着没有：2002 到 3.07 都找得到它自己的全局量，别的例程也写它就当没有',()=>{
 for(const f of JSON.parse(fs.readFileSync(F.JSON_FILE,'utf8')).files){
  assert.equal(!!f.lookback,f.name!=='build-2001',f.name);if(!f.lookback)continue;
  const parts=l=>l.map(w=>({va:w.va,bytes:Buffer.from(w.hex,'hex')})),loop=F.loopSection(f.loop),code=[...parts(f.code),loop],data=parts(f.data),r=W.find(code,data);
  assert.deepEqual([r.shown-f.base,r.lookback-f.base],[f.shown,f.lookback],f.name);assert.notEqual(r.lookback,r.shown);
  const b=loop.bytes;let at=0;for(let i=2;i+8<=b.length&&!at;i++)if(b.readUInt32LE(i)===r.lookback&&b[i-2]===0xc7&&!b.readUInt32LE(i+4))at=i;
  b.writeUInt32LE(1,at+4);assert.equal(W.find(code,data).lookback,0,f.name);
 }
});
/* 2026-12-26 右键菜单和它打开的存档页、读档页开着时，上一句一直盖在上面（实测样本 S51）。菜单自己收了文字窗口，画菜单项的例程（选项也用它）
   又把窗口放上去，只看窗口就以为台词还在。菜单在不在是另一个全局量，这个例程一开头就反复看它。 */
test('右键菜单开着没有：九个构建都找得到它自己的全局量，不是文字窗口那个；没有种子的游戏才看它',()=>{
 const X=require('../tools/engine-sigs/nscripter-text-fixture.cjs'),shown=new Map(JSON.parse(fs.readFileSync(F.JSON_FILE,'utf8')).files.map(f=>[f.name,f]));
 const want={'umineko-ep1':0x1dcee8,'hotaruyuki-snowsky':0x19ad1c,'build-2001':0x24b9cc,'build-2002':0x2b9698,'build-2006':0x20c884,'build-2015':0x18fb10,'build-2018':0x19cb18,'build-3.05':0x108ae4,'build-3.07':0x108ae4};
 const files=JSON.parse(fs.readFileSync(X.JSON_FILE,'utf8')).files;assert.equal(files.length,9);
 for(const f of files){const g=W.menuIn(Buffer.from(f.windows.find(w=>w.kind==='select').hex,'hex'))-f.base;assert.equal(g,want[f.name],f.name);assert.ok(![shown.get(f.name).shown,shown.get(f.name).lookback].includes(g),f.name);}
 assert.equal(W.menuIn(Buffer.alloc(0x200)),0);assert.equal(W.menuIn(Buffer.alloc(8)),0);
 const h=fs.readFileSync(path.join(__dirname,'../native/megulithook/NScripterText.h'),'utf8');
 assert.match(h,/bool Menus\(\)\s*\{\s*__try \{ return W\.menu && InterlockedCompareExchange\(&PlacedOnly, 0, 0\) && Int\(W\.menu\); \}/);
 assert.match(h,/bool Away\(\)\s*\{\s*__try \{ return Own\(\) \|\|/);
});
test('NScripterText.h 用到的每个头文件都会被复制进钩子的构建目录',()=>{
 const dir=path.join(__dirname,'../native/megulithook'),build=fs.readFileSync(path.join(dir,'build-x86.cmd'),'utf8');
 for(const [,h] of fs.readFileSync(path.join(dir,'NScripterText.h'),'utf8').matchAll(/#include "([^"]+)"/g))if(fs.existsSync(path.join(dir,h)))assert.ok(new RegExp('[( ]'+h.replace('.','\\.')+'[ )]').test(build),h);
});
