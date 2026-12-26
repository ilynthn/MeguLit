// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 回想共用通道（docs/hide-layers.md「Backlog channel」，所有引擎唯一一条）。
   女装山脈（女装山脉）YU-RIS 实机（#2027 截图）：打开游戏自己的回想页时，阅读层还在底部画当前句，叠在回想页上。
   引擎钩子报 `ToMe_ENGINE_LOG engine=<id> ev=open|close`，HookBridge 转成 hookEngineLog，core/engine-log.cjs 变成引擎自己的文字窗信号
   hookDialog（阅读层不管沉浸设置都跟着它）：回想打开时句子窗收起，关回想后回来。回想页上引擎留空的行用 `ToMe_ENGINE_TEXT ... role=log`
   报出，按 kind b 由阅读层在原位画（和名字、选项同一条 extras 通道，句子窗收起时照常显示）。
   回放走真实 HookNative（桥接消息 → 内核）、真实 OverlayPlacement（→ 阅读层 textPlaceExtra）和真实 Immersion（→ dialogVisible）。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {GalNative}=require('../core/gal-native.cjs'),{HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),{Immersion}=require('../core/immersion.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const SETTLE=300;
const T='ToMe_ENGINE_TEXT engine=yuris ',NAME=T+'ev=text role=name id=name x=258 y=578 size=28 canvas=1280x720 hidden=1 text=行人';
const OPEN='ToMe_ENGINE_LOG engine=yuris ev=open',CLOSE='ToMe_ENGINE_LOG engine=yuris ev=close';
const row=(id,y,text)=>T+'ev=text role=log id='+id+' x=120 y='+y+' size=24 canvas=1280x720 hidden=1 text='+text;

/* the bridge's stdout into a real HookNative; its hookGlyphExtra into a real OverlayPlacement; its hookDialog into the reader's Immersion
   (services/reader.cjs: message.type==='hookDialog' -> immersion.engine(visible, engine, settled)) */
async function rig(t){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-');t.after(()=>{for(const d of [native,hook,logs])fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const sent=[],shown=[],dialog=[];let placement;
 const im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')shown.push(m.dialogVisible);});
 const h=new HookNative({native,hook,logs},e=>{if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);if(e.type==='hookDialog'){dialog.push(e);im.engine(e.visible,e.engine,e.settled===true);}},()=>child,()=>Date.now());
 clearInterval(h.timer);t.after(()=>{clearInterval(h.timer);clearTimeout(h.engineLog?.timer);});
 h.start({pid:process.pid,hwnd:'1',name:'女装山脈.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:1280,clientHeight:720});
 const say=async(type,...lines)=>{for(const line of lines)out.write(JSON.stringify({type,line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 const choices=()=>sent.filter(m=>m.type==='placeChoiceBoxes').at(-1)?.items||[];
 return {h,say,drawn,choices,shown,dialog};
}

test('女装山脈：回想页打开时阅读层的句子收起，关回想后回来；翻页（关了又开）不闪',async t=>{
 const r=await rig(t);
 await r.say('hookEngineText',NAME);
 await r.say('hookEngineLog',OPEN);
 assert.deepEqual(r.shown,[false],'回想页上不再画当前句');
 assert.deepEqual(r.dialog.map(m=>[m.engine,m.visible,m.settled,m.reason]),[['yuris',false,true,'backlog']]);
 await r.say('hookEngineLog',OPEN);assert.equal(r.dialog.length,1,'再报一次打开不重发');
 await r.say('hookEngineLog',CLOSE);await wait(50);await r.say('hookEngineLog',OPEN);await wait(SETTLE+80);
 assert.deepEqual(r.shown,[false],'翻页时句子不闪回来');
 await r.say('hookEngineLog',CLOSE);await wait(SETTLE+80);
 assert.deepEqual(r.shown,[false,true],'关回想后句子回来');
 assert.deepEqual(r.drawn().map(i=>[i.kind,i.text]),[['n','行人']],'原位画的名字一直在');
});

test('回想页上引擎留空的行（role=log）由阅读层在原位画，不进选项层；滚动换位、收回、关隐藏后不留',async t=>{
 const r=await rig(t);
 await r.say('hookEngineLog',OPEN);
 await r.say('hookEngineText',row(1,120,'「おはよう。今日も早いね」'),row(2,160,'ザッザッザ……'),row(3,200,'飛ばした台詞その1です。'));
 const items=r.drawn();
 assert.deepEqual(items.map(i=>[i.kind,i.text]),[['b','「おはよう。今日も早いね」'],['b','ザッザッザ……'],['b','飛ばした台詞その1です。']]);
 assert.deepEqual(items[1].rects[0].map(Math.round),[120,160,24,24],'画在引擎说的画布位置（1280x720 原样）');
 assert.deepEqual(r.choices(),[],'回想行不是选项');
 await r.say('hookEngineText',row(1,80,'「おはよう。今日も早いね」'));
 assert.deepEqual(r.drawn().find(i=>i.text==='「おはよう。今日も早いね」').rects[0].map(Math.round),[120,80,24,24],'同一 id 再报：换到新位置，不多出一行');
 assert.equal(r.drawn().length,3);
 await r.say('hookEngineText',T+'ev=gone id=2');
 assert.deepEqual(r.drawn().map(i=>i.text),['「おはよう。今日も早いね」','飛ばした台詞その1です。']);
 await r.say('hookEngineText',T+'ev=text role=log id=3 x=120 y=200 size=24 canvas=1280x720 hidden=0 text=飛ばした台詞その1です。');
 assert.deepEqual(r.drawn().map(i=>i.text),['「おはよう。今日も早いね」'],'游戏自己画了的行（hidden=0）不画第二份');
});

test('回想行最多 80 行，和名字、选项各算各的上限',async t=>{
 const r=await rig(t);
 await r.say('hookEngineText',NAME,T+'ev=text role=choice id=c1 x=584 y=240 size=28 canvas=1280x720 hidden=1 text=我慢する');
 const rows=[];for(let i=0;i<60;i++)rows.push(row('r'+i,10+i*10,'回想の'+i+'行目です。'));
 await r.say('hookEngineText',...rows);
 const items=r.drawn();
 assert.equal(items.filter(i=>i.kind==='b').length,Math.min(60,64-2),'engine-text-rows 每个进程的行表上限（64）');
 assert.deepEqual(items.filter(i=>i.kind!=='b').map(i=>i.text),['行人','我慢する'],'名字和选项没被回想行挤掉');
 /* the kernel's own cap for kind b, fed straight (an engine layer with its own placer, as SiglusEngine) */
 const all=[];for(let i=0;i<90;i++)all.push({type:'hookGlyphExtra',state:'placed',id:920000000+i,kind:'b',text:'行'+i,rects:[[0,i*8,8,8]],canvas:[1280,720]});
 for(const m of all)r.h.glyphExtra(m);
 const extras=Object.values(r.h.state.hookGlyphExtras);
 assert.equal(extras.filter(v=>v.kind==='b').length,80);assert.equal(extras.filter(v=>v.kind==='b')[0].text,'行10','最旧的先走');
 assert.deepEqual(extras.filter(v=>v.kind!=='b').map(v=>v.text).sort(),['我慢する','行人'].sort());
});

/* 2026-12-26 云端实测 S13：右键关掉回想，当前句回来半秒又没了。整个画面跟着那次点击变了，画面探测当成游戏的一页盖了上来 */
test('点一下关掉回想：画面跟着变不算又开了一页，当前句留着；之后再打开的页面照样收',async t=>{
 const r=await rig(t),gal=Object.create(GalNative.prototype);let now=1e6;r.h.now=()=>now;gal.hooks=r.h;
 const page=inputAt=>gal.staleScene({type:'dialogScene',visible:false,box:true,page:true,inputAt});
 await r.say('hookEngineLog',OPEN);now+=9000;const click=now;
 assert.equal(page(click),false,'引擎还没说回想关了');
 now+=20;await r.say('hookEngineLog',CLOSE);assert.equal(page(click),true);
 await wait(SETTLE+80);now+=900;assert.equal(page(click),true,'句子回来以后才认出来也一样');assert.equal(page(click+40),true,'点击比引擎晚一拍才被看到');
 assert.deepEqual(r.shown,[false,true]);
 assert.equal(page(click+2000),false,'游戏自己的菜单');
});

test('换进程：开着的回想算关上，句子回来；别的引擎的关闭不关这个引擎的回想',async t=>{
 const r=await rig(t);
 await r.say('hookEngineLog',OPEN,'ToMe_ENGINE_LOG engine=siglus ev=close');await wait(SETTLE+80);
 assert.deepEqual(r.shown,[false]);
 require('../core/engine-log.cjs').reset(r.h);
 assert.deepEqual(r.shown,[false,true]);assert.equal(r.h.engineLog,null);
 require('../core/engine-log.cjs').reset(r.h);assert.deepEqual(r.shown,[false,true],'没开着就什么都不发');
});

test('只认 engine=<id> ev=open|close 和 role=log；别的写法照旧丢掉',()=>{
 const L=require('../core/engine-log.cjs'),Rows=require('../core/engine-text-rows.cjs');
 assert.deepEqual(L.parse(OPEN),{engine:'yuris',open:true});assert.deepEqual(L.parse(CLOSE),{engine:'yuris',open:false});
 for(const bad of ['ToMe_ENGINE_LOG engine=yuris ev=opened','ToMe_ENGINE_LOG engine=Yuris ev=open','ToMe_ENGINE_LOG engine=yuris','ToMe_ENGINE_LOG engine=yuris ev=open x'])assert.equal(L.parse(bad),null,bad);
 assert.equal(Rows.parse(row(1,1,'あ')).role,'log');
 assert.equal(Rows.parse(T+'ev=text role=backlog id=1 x=1 y=1 size=24 hidden=1 text=あ'),null);
});

test('不报回想的引擎：名字、选项的上报和画出来的东西与之前逐条相同',async t=>{
 const r=await rig(t);
 await r.say('hookEngineText',NAME,T+'ev=text role=choice id=c1 x=584 y=240 size=28 canvas=1280x720 hidden=1 text=我慢する',T+'ev=gone id=c1',T+'ev=text role=name id=name x=230 y=578 size=28 canvas=1280x720 hidden=1 text=有栖');
 assert.deepEqual(r.drawn().map(i=>[i.kind,i.text,i.rects[0].map(Math.round)]),[['n','有栖',[230,578,28,28]]]);
 assert.deepEqual(r.shown,[],'没有回想信号就不动句子窗');assert.deepEqual(r.dialog,[]);
 assert.equal(r.h.engineLog,undefined,'没报过回想就没有回想状态');
});

test('接线：桥接转发并自测、阅读层收起的只有句子窗、回想行有自己的样式类',()=>{
 const b=read('native/HookBridge.cs');
 assert.ok(b.includes('if(System.Text.RegularExpressions.Regex.IsMatch(s??"",@"^ToMe_ENGINE_LOG engine=[a-z0-9]{2,12} ev=(?:open|close)$"))return new{type="hookEngineLog",line=s};'));
 assert.ok(b.includes('EngineInfo("ToMe_ENGINE_LOG engine=yuris ev=open")'),'HookBridge --self-test covers it');
 const css=read('web/reader/modules/v4.js').match(/\.megulit-dialog-text-hidden [^{]*\{/)[0];
 assert.match(css,/\.sentence-window/);assert.doesNotMatch(css,/megulit-place/,'placed names, options and backlog rows stay');
 assert.match(read('web/reader/modules/text-place.js'),/item\.kind === 'b' \? 'backlog'/);
});
