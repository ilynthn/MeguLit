// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 女装山脈（女装山脉）YU-RIS 实机（#2027）：打开游戏自己的回想页时，阅读层还在底部画当前句。回想共用通道（docs/hide-layers.md）
   加一个不分引擎的信号：引擎钩子报 `ToMe_ENGINE_LOG engine=<id> ev=open|close`，HookBridge 转成 hookEngineLog，core/engine-log.cjs 变成
   引擎自己的文字窗信号 hookDialog（阅读层不管沉浸设置都跟着它）：回想打开时句子窗收起，关回想后回来；原位画的回想行（kind b）、名字、
   选项不在句子窗里，照常显示。SiglusEngine 是第一个发送方：回想页有行放在原位时就是开着。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const L=require('../core/engine-log.cjs'),{Immersion}=require('../core/immersion.cjs'),S=require('../core/siglus-draw.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
/* a HookNative stand-in whose hookDialog goes where services/reader.cjs sends it: the reader's Immersion (immersion setting off) */
function reader(){
 const shown=[],im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')shown.push(m.dialogVisible);});
 const h={emitted:[],trace(){},emit(m){h.emitted.push(m);if(m.type==='hookDialog')im.engine(m.visible,m.engine,m.settled===true);},glyphExtra(){}};
 return {h,shown};
}

test('记录行：只认 engine=<id> ev=open|close',()=>{
 assert.deepEqual(L.parse('ToMe_ENGINE_LOG engine=siglus ev=open'),{engine:'siglus',open:true});
 assert.deepEqual(L.parse('ToMe_ENGINE_LOG engine=yuris ev=close'),{engine:'yuris',open:false});
 for(const bad of ['ToMe_ENGINE_LOG engine=siglus ev=opened','ToMe_ENGINE_LOG engine=Siglus ev=open','ToMe_ENGINE_LOG engine=siglus','ToMe_ENGINE_TEXT engine=siglus ev=gone id=name','ToMe_ENGINE_LOG engine=siglus ev=open x'])assert.equal(L.parse(bad),null,bad);
});

test('回想打开：阅读层的句子收起；关回想：等一会儿没再打开就回来',async()=>{
 const {h,shown}=reader();
 L.receive(h,'ToMe_ENGINE_LOG engine=siglus ev=open');
 assert.deepEqual(shown,[false],'回想页上不再画当前句');
 assert.deepEqual(h.emitted.map(m=>[m.type,m.engine,m.visible,m.settled,m.reason]),[['hookDialog','siglus',false,true,'backlog']]);
 L.receive(h,'ToMe_ENGINE_LOG engine=siglus ev=open');assert.equal(h.emitted.length,1,'再报一次打开不重发');
 /* 翻页：先关后开，中间不闪 */
 L.receive(h,'ToMe_ENGINE_LOG engine=siglus ev=close');await wait(50);L.receive(h,'ToMe_ENGINE_LOG engine=siglus ev=open');await wait(L.CLOSE_SETTLE_MS+80);
 assert.deepEqual(shown,[false],'翻页时句子不闪回来');
 L.receive(h,'ToMe_ENGINE_LOG engine=siglus ev=close');await wait(L.CLOSE_SETTLE_MS+80);
 assert.deepEqual(shown,[false,true],'关回想后句子回来');
});

test('换进程或引擎重来：开着的回想算关上，句子回来；没开过的什么都不发',()=>{
 const {h,shown}=reader();
 L.reset(h);assert.deepEqual(h.emitted,[]);
 L.receive(h,'ToMe_ENGINE_LOG engine=siglus ev=open');L.reset(h);
 assert.deepEqual(shown,[false,true]);assert.equal(h.engineLog,null);
 /* 别的引擎的关闭不关这个引擎的回想 */
 L.receive(h,'ToMe_ENGINE_LOG engine=siglus ev=open');L.receive(h,'ToMe_ENGINE_LOG engine=yuris ev=close');
 assert.deepEqual(shown,[false,true,false]);L.reset(h);
});

test('SiglusEngine：回想页的行放上去就是打开，条目全清掉就是关上（经真实 engine-log 到阅读层）',async()=>{
 const {h,shown}=reader(),t=new S.SiglusTracker({canvas:[1280,960]});
 const feed=line=>{for(const e of t.feed(S.parse('ToMe_DRAWRUN engine=siglus '+line)))e.engineLog?L.receive(h,e.engineLog):e.engineText?null:h.glyphExtra(e);};
 feed('origin id=16bbef8c ox=96 oy=716');feed('run=1 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 hid=1 gw=35x1 text=朋也');
 assert.deepEqual(shown,[],'正文、名字不是回想');
 feed('run=14 role=system id=print:17e159f8 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 ox=40 oy=462 hid=1 gw=36x2 text=ああ…');
 assert.deepEqual(shown,[false],'回想行一放上去，阅读层的句子收起');
 feed('clear id=17e159f8');await wait(L.CLOSE_SETTLE_MS+80);
 assert.deepEqual(shown,[false,true],'条目全清掉（关回想），句子回来');
 /* 关掉隐藏（回想行全部收回）也算关上 */
 feed('run=15 role=system id=print:17e159f8 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 ox=40 oy=462 hid=1 gw=36x2 text=ああ…');
 for(const e of t.reset())if(e.engineLog)L.receive(h,e.engineLog);await wait(L.CLOSE_SETTLE_MS+80);
 assert.deepEqual(shown,[false,true,false,true]);
});

test('接线：桥接转发、HookNative 路由和换进程收尾、阅读层只收句子窗不收原位画的回想行',()=>{
 const b=read('native/HookBridge.cs');
 assert.ok(b.includes('if(System.Text.RegularExpressions.Regex.IsMatch(s??"",@"^ToMe_ENGINE_LOG engine=[a-z0-9]{2,12} ev=(?:open|close)$"))return new{type="hookEngineLog",line=s};'));
 assert.ok(b.includes('EngineInfo("ToMe_ENGINE_LOG engine=siglus ev=open")'),'HookBridge --self-test covers it');
 const n=read('core/hook-native.cjs');
 assert.ok(n.includes("if(m.type==='hookEngineLog'){require('./engine-log.cjs').receive(this,String(m.line||''));return;}"));
 assert.ok(n.includes("require('./siglus-draw.cjs').reset(this);require('./engine-log.cjs').reset(this);"));
 assert.match(read('services/reader.cjs'),/if\(message\.type==='hookDialog'\)this\.immersion\.engine\(message\.visible,message\.engine,message\.settled===true\);/);
 const css=read('web/reader/modules/v4.js').match(/\.megulit-dialog-text-hidden [^{]*\{/)[0];
 assert.match(css,/\.sentence-window/);assert.doesNotMatch(css,/megulit-place/,'placed names, options and backlog rows stay');
});
