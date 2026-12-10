// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 SiglusEngine：名字窗、选项、回想页在引擎画字处留空以后（draw.sourceHide 的 2 / 4 / 8 位），要由 MeguLit 在原位画出来，
   否则玩家看不到说话人、选项和回想。原生钩子（native/megulithook/SiglusDraw.h）把每一行的原文、角色和屏幕位置报上来，
   core/siglus-draw.cjs 把留空的行变成名字 / 选项行（各引擎共用的 ToMe_ENGINE_TEXT 行，core/engine-text-rows.cjs）和回想行（kind b，
   docs/hide-layers.md），都走 hookGlyphExtra → OverlayPlacement.extras → 阅读层通道。这里断言的是到达 glyphExtra 的内容（阅读层画什么、画在哪）。
   记录行取自 CLANNAD Steam 版 1.1.134.0 的实机日志。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../core/siglus-draw.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs');
const P='ToMe_DRAWRUN engine=siglus ';
const R=require('../core/engine-text-rows.cjs');
/* one HookNative stand-in per tracker: what reaches glyphExtra, the engine text rows through the real core/engine-text-rows.cjs */
const hosts=new WeakMap();
const L=require('../core/engine-log.cjs');
const pass=(t,events)=>{let h=hosts.get(t);if(!h){h={out:[],dialog:[],glyphExtra(e){h.out.push(e);},emit(e){h.dialog.push(e);},trace(){}};hosts.set(t,h);}h.out=[];for(const e of events)e.engineText?R.receive(h,e.engineText):e.engineLog?L.receive(h,e.engineLog):h.glyphExtra(e);return h.out;};
const feedAll=(t,lines)=>pass(t,lines.flatMap(l=>{const m=S.parse(P+l);assert.ok(m,'parses: '+l);return t.feed(m);}));
const CANVAS=[1280,960];

test('记录行的解析：run / clear / origin / sel，别的行不认',()=>{
 const r=S.parse(P+'run=4 role=line id=print:16b77234 n=6 x0=0 y0=0 x1=211 y1=36 size=36 color=0 rgb=963228 ox=252 oy=788 hid=1 gw=35x5 text=そう、雪だ。');
 assert.deepEqual({role:r.role,layout:r.layout,area:r.area,n:r.n,hidden:r.hidden,ox:r.ox,oy:r.oy,steps:r.steps,text:r.text},{role:'line',layout:'print',area:'16b77234',n:6,hidden:true,ox:252,oy:788,steps:[35,35,35,35,35],text:'そう、雪だ。'});
 assert.equal(S.parse(P+'run=463 role=choice id=msgsel:8fe750 n=10 x0=0 y0=0 x1=360 y1=36 size=36 color=0 rgb=963228 gw=36x9 text=上書きで何か吹き込む').hidden,false,'没有 hid=1 = 游戏自己画了');
 assert.deepEqual(S.parse(P+'origin id=16bbef8c ox=96 oy=716'),{ev:'origin',area:'16bbef8c',ox:96,oy:716});
 assert.deepEqual(S.parse(P+'clear id=16b77234'),{ev:'clear',area:'16b77234'});
 assert.deepEqual(S.parse(P+'sel id=17a03c10 n=5 box=240,836,1040,880 ox=252 oy=838'),{ev:'sel',item:'17a03c10',n:5,box:[240,836,1040,880],ox:252,oy:838});
 assert.deepEqual(S.parse(P+'sel gone id=17a03c10'),{ev:'selgone',item:'17a03c10'});
 for(const bad of ['on: push e54a00 add_msg e7daa0','off: no bracket check','run=1 role=line id=print:zz n=1 x0=0 y0=0 x1=1 y1=1 size=1 text=a','run=1 role=boss id=print:1 n=1 x0=0 y0=0 x1=1 y1=1 size=1 color=0 text=a','origin id=1 ox=a oy=1'])assert.equal(S.parse(P+bad),null,bad);
 assert.equal(S.parse('ToMe_DRAWRUN engine=mages ev=clear page=0 seq=1'),null);
});

test('逐字框：x0 加前面的间距，最后一个字宽 = 字号；间距没带上时均分',()=>{
 const r=S.parse(P+'run=1 role=name id=name:16bbef8c n=3 x0=0 y0=0 x1=106 y1=36 size=36 color=0 hid=1 gw=35x2 text=女の子');
 assert.deepEqual(S.boxes(r),[[0,0,35,36],[35,0,35,36],[70,0,36,36]]);
 const even=S.parse(P+'run=1 role=name id=name:16bbef8c n=3 x0=10 y0=4 x1=116 y1=40 size=36 color=0 hid=1 text=女の子');
 assert.deepEqual(S.boxes(even),[[10,4,35,36],[45,4,35,36],[80,4,36,36]]);
});

test('名字窗：留空的名字等到名字窗的屏幕原点后画在原位；下一页没有说话人时收回',()=>{
 const t=new S.SiglusTracker({canvas:CANVAS});
 let out=feedAll(t,['clear id=16b77954','run=120 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 rgb=963228 hid=1 gw=35x1 text=朋也']);
 assert.deepEqual(out,[],'原点还没报：不猜位置');
 out=feedAll(t,['origin id=16bbef8c ox=96 oy=716']);
 assert.equal(out.length,1);assert.deepEqual({state:out[0].state,kind:out[0].kind,text:out[0].text,rects:out[0].rects,canvas:out[0].canvas},{state:'placed',kind:'n',text:'朋也',rects:[[96,716,36,36],[132,716,36,36]],canvas:CANVAS});
 const id=out[0].id;
 /* 同一个人接着说：名字窗重排一次，同一个 id，同一份内容不重发 */
 out=feedAll(t,['clear id=16b77954','run=122 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 rgb=963228 hid=1 gw=35x1 text=朋也','run=123 role=line id=print:16b77954 n=3 x0=0 y0=0 x1=106 y1=36 size=36 color=0 hid=1 gw=35x2 text=「…」']);
 assert.deepEqual(out,[]);
 /* 换人 */
 out=feedAll(t,['clear id=16b77954','run=124 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 rgb=963228 hid=1 gw=35x1 text=春原']);
 assert.equal(out.length,1);assert.equal(out[0].id,id);assert.equal(out[0].text,'春原');
 /* 旁白页：清页后直接是正文，没有名字 */
 out=feedAll(t,['clear id=16b77954','run=125 role=line id=print:16b77954 n=3 x0=0 y0=0 x1=106 y1=36 size=36 color=0 hid=1 gw=35x2 text=ああ…']);
 assert.deepEqual(out,[{type:'hookGlyphExtra',state:'gone',id}]);
});

test('名字窗离开画面（进选项、开回想）时名字跟着收回，名字窗回来时放回原位',()=>{
 const t=new S.SiglusTracker({canvas:CANVAS});
 const placed=feedAll(t,['origin id=1677bcb4 ox=240 oy=710','run=221 role=name id=name:1677bcb4 n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 rgb=51d8b8 ox=240 oy=710 hid=1 gw=35x1 text=朋也']);
 assert.deepEqual(placed.map(e=>[e.kind,e.text,e.rects[0]]),[['n','朋也',[240,710,36,36]]]);
 assert.deepEqual(S.parse(P+'origin gone id=1677bcb4'),{ev:'origingone',area:'1677bcb4'});
 assert.deepEqual(feedAll(t,['origin gone id=1677bcb4']),[{type:'hookGlyphExtra',state:'gone',id:placed[0].id}],'2026-12-08 CLANNAD 实机：选项和回想画面上还留着上一句的「朋也」');
 assert.deepEqual(feedAll(t,['origin gone id=1677bcb4']),[]);
 const back=feedAll(t,['origin id=1677bcb4 ox=240 oy=710']);
 assert.deepEqual(back.map(e=>[e.state,e.id,e.text,e.rects[0]]),[['placed',placed[0].id,'朋也',[240,710,36,36]]]);
 /* 名字窗清空（下一页没有说话人）是 clear：不再放回 */
 feedAll(t,['clear id=1677bcb4']);assert.deepEqual(feedAll(t,['origin gone id=1677bcb4','origin id=1677bcb4 ox=240 oy=710']),[]);
});

test('游戏自己画的名字（没有 hid）不画第二遍；已经画着的收回',()=>{
 const t=new S.SiglusTracker({canvas:CANVAS});
 feedAll(t,['origin id=16bbef8c ox=96 oy=716']);
 const placed=feedAll(t,['run=1 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 hid=1 gw=35x1 text=朋也']);
 assert.equal(placed.length,1);
 const back=feedAll(t,['run=2 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 gw=35x1 text=朋也']);
 assert.deepEqual(back,[{type:'hookGlyphExtra',state:'gone',id:placed[0].id}]);
});

test('选项：排版进临时区的两行按顺序和字数对上屏幕上的两个选项项，选完收回',()=>{
 const t=new S.SiglusTracker({canvas:CANVAS});
 let out=feedAll(t,['run=463 role=choice id=msgsel:8fe750 n=10 x0=0 y0=0 x1=360 y1=36 size=36 color=0 rgb=963228 hid=1 gw=36x9 text=上書きで何か吹き込む',
  'run=464 role=choice id=msgsel:8fe750 n=5 x0=0 y0=0 x1=180 y1=36 size=36 color=0 rgb=963228 hid=1 gw=36x4 text=やめておく']);
 assert.deepEqual(out,[],'选项项还没上屏');
 out=feedAll(t,['sel id=17a03c10 n=10 box=240,790,1040,834 ox=252 oy=792','sel id=17a03f80 n=5 box=240,836,1040,880 ox=252 oy=838']);
 assert.deepEqual(out.map(e=>[e.state,e.kind,e.text,e.rects[0],e.rects.length]),[['placed','o','上書きで何か吹き込む',[252,792,36,36],10],['placed','o','やめておく',[252,838,36,36],5]]);
 assert.notEqual(out[0].id,out[1].id);
 /* 悬停时选项项挪了位置：同一个 id 重发 */
 const moved=feedAll(t,['sel id=17a03f80 n=5 box=240,838,1040,882 ox=252 oy=840']);
 assert.deepEqual(moved.map(e=>[e.id,e.rects[0]]),[[out[1].id,[252,840,36,36]]]);
 const gone=feedAll(t,['sel gone id=17a03c10','sel gone id=17a03f80']);
 assert.deepEqual(gone,[{type:'hookGlyphExtra',state:'gone',id:out[0].id},{type:'hookGlyphExtra',state:'gone',id:out[1].id}]);
 /* 下一组选项：字数相同也不会拿到上一组的文字 */
 out=feedAll(t,['run=900 role=choice id=msgsel:8fe750 n=5 x0=0 y0=0 x1=180 y1=36 size=36 color=0 hid=1 gw=36x4 text=学校に行く','sel id=17a03c10 n=5 box=240,790,1040,834 ox=252 oy=792']);
 assert.deepEqual(out.map(e=>e.text),['学校に行く']);
});

test('游戏自己画的选项（没有 hid）不进通道',()=>{
 const t=new S.SiglusTracker({canvas:CANVAS});
 const out=feedAll(t,['run=463 role=choice id=msgsel:8fe750 n=5 x0=0 y0=0 x1=180 y1=36 size=36 color=0 gw=36x4 text=やめておく','sel id=17a03f80 n=5 box=240,836,1040,880 ox=252 oy=838']);
 assert.deepEqual(out,[]);
});

test('回想页：每一行是一条 kind b，滚动（原点变了）用同一个 id 重发，条目清掉就收回',()=>{
 const t=new S.SiglusTracker({canvas:CANVAS});
 let out=feedAll(t,['run=12 role=system id=print:17e12b98 n=22 x0=0 y0=0 x1=792 y1=36 size=36 color=0 rgb=963228 hid=1 gw=36x21 text=今なお、それは降り続け、僕の体を白く覆ってい',
  'run=13 role=system id=print:17e12b98 n=2 x0=0 y0=45 x1=72 y1=81 size=36 color=0 rgb=963228 hid=1 gw=36x1 text=く。']);
 assert.deepEqual(out,[],'条目的原点还没报');
 out=feedAll(t,['origin id=17e12b98 ox=40 oy=345']);
 assert.deepEqual(out.map(e=>[e.kind,e.text,e.rects[0]]),[['b','今なお、それは降り続け、僕の体を白く覆ってい',[40,345,36,36]],['b','く。',[40,390,36,36]]]);
 const ids=out.map(e=>e.id);
 const scrolled=feedAll(t,['origin id=17e12b98 ox=40 oy=201']);
 assert.deepEqual(scrolled.map(e=>[e.id,e.rects[0]]),[[ids[0],[40,201,36,36]],[ids[1],[40,246,36,36]]]);
 /* 带原点的行直接放 */
 const direct=feedAll(t,['run=14 role=system id=print:17e159f8 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 rgb=963228 ox=40 oy=462 hid=1 gw=36x2 text=ああ…']);
 assert.deepEqual(direct.map(e=>[e.kind,e.text,e.rects[0]]),[['b','ああ…',[40,462,36,36]]]);
 const closed=feedAll(t,['clear id=17e12b98']);
 assert.deepEqual(closed.map(e=>[e.state,e.id]).sort(),[['gone',ids[0]],['gone',ids[1]]].sort());
 /* 没隐藏的回想行（srcHide 没开 8）不进通道 */
 assert.deepEqual(feedAll(t,['run=20 role=system id=print:17e0fd38 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 ox=40 oy=273 gw=36x2 text=ああ…']),[]);
});

/* 回想共用通道（#2083，docs/hide-layers.md「Backlog channel」）：回想页有行放在原位就是开着（ToMe_ENGINE_LOG ev=open），阅读层的句子窗收起；
   条目全清掉（关回想）或隐藏关掉就是关上，300 ms 后句子回来。经真实 core/engine-log.cjs 和阅读层的 Immersion（沉浸设置关着也跟） */
test('回想页开关：回想行一放上去阅读层的句子收起，条目全清掉、隐藏关掉时句子回来',async()=>{
 const {Immersion}=require('../core/immersion.cjs'),shown=[],im=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')shown.push(m.dialogVisible);});
 const t=new S.SiglusTracker({canvas:CANVAS});feedAll(t,[]);const h=hosts.get(t);h.emit=m=>{if(m.type==='hookDialog')im.engine(m.visible,m.engine,m.settled===true);};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 feedAll(t,['origin id=16bbef8c ox=96 oy=716','run=1 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 hid=1 gw=35x1 text=朋也']);
 assert.deepEqual(shown,[],'正文、名字不是回想');
 feedAll(t,['run=14 role=system id=print:17e159f8 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 ox=40 oy=462 hid=1 gw=36x2 text=ああ…']);
 assert.deepEqual(shown,[false],'回想行放上去：阅读层的句子收起');
 /* 翻页：先清一条再放一条，句子不闪回来 */
 feedAll(t,['clear id=17e159f8','run=15 role=system id=print:17e15a00 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 ox=40 oy=462 hid=1 gw=36x2 text=うん。']);await wait(L.CLOSE_SETTLE_MS+80);
 assert.deepEqual(shown,[false]);
 feedAll(t,['clear id=17e15a00']);await wait(L.CLOSE_SETTLE_MS+80);
 assert.deepEqual(shown,[false,true],'关回想：句子回来');
 feedAll(t,['run=16 role=system id=print:17e159f8 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 ox=40 oy=462 hid=1 gw=36x2 text=ああ…']);
 pass(t,t.reset());await wait(L.CLOSE_SETTLE_MS+80);
 assert.deepEqual(shown,[false,true,false,true],'隐藏关掉（全部收回）：句子回来');
});

test('读不到画面尺寸（Gameexe #SCREEN_SIZE）就什么都不放；关掉隐藏时全部收回',()=>{
 const blind=new S.SiglusTracker({canvas:null});
 assert.deepEqual(feedAll(blind,['origin id=16bbef8c ox=96 oy=716','run=1 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 hid=1 gw=35x1 text=朋也']),[]);
 const t=new S.SiglusTracker({canvas:CANVAS});
 const placed=feedAll(t,['origin id=16bbef8c ox=96 oy=716','run=1 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 hid=1 gw=35x1 text=朋也','run=14 role=system id=print:17e159f8 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 ox=40 oy=462 hid=1 gw=36x2 text=ああ…']);
 assert.equal(placed.length,2);
 assert.deepEqual(pass(t,t.reset()).map(e=>[e.state,e.id]).sort(),placed.map(e=>['gone',e.id]).sort());
 assert.deepEqual(pass(t,t.reset()),[]);
});

test('完整链路：桥接的记录行 → HookNative → hookGlyphExtras → OverlayPlacement.extras 给阅读层的名字、选项和回想行',async t=>{
 const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events'),Profiles=require('../core/profiles/index.cjs');
 const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hookDir=tmp('h-'),logs=tmp('l-');t.after(()=>{for(const d of [native,hookDir,logs])fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hookDir,n),'');
 const sent=[];let placement;
 const {HookNative}=require('../core/hook-native.cjs'),h=new HookNative({native,hook:hookDir,logs},e=>{if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);},()=>child,()=>100000);
 clearInterval(h.timer);t.after(()=>clearInterval(h.timer));
 h.start({pid:process.pid,hwnd:'1',name:'SiglusEngine.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=()=>{};
 h.target={pid:process.pid,started:'1234567890123'};h.profile=Profiles.profileFor({engine:'siglus'});h.profileInput={folder:null};
 /* the canvas comes from the game folder's Gameexe (#SCREEN_SIZE); this replay hands the tracker CLANNAD's 1280x960 */
 h.siglusDraw={pid:process.pid,folder:null,tracker:new S.SiglusTracker({canvas:CANVAS})};
 placement=new OverlayPlacement({send:m=>sent.push(m)});
 /* the game window is 640x480: the canvas is halved */
 placement.configure({},{bound:true,clientWidth:640,clientHeight:480});
 const say=async(...lines)=>{for(const line of lines)out.write(JSON.stringify({type:'hookEngineDraw',engine:'siglus',line:P+line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 await say('origin id=16bbef8c ox=96 oy=716','run=1 role=name id=name:16bbef8c n=2 x0=0 y0=0 x1=71 y1=36 size=36 color=0 hid=1 gw=35x1 text=朋也',
  'run=464 role=choice id=msgsel:8fe750 n=5 x0=0 y0=0 x1=180 y1=36 size=36 color=0 hid=1 gw=36x4 text=やめておく','sel id=17a03f80 n=5 box=240,836,1040,880 ox=252 oy=838',
  'run=14 role=system id=print:17e159f8 n=3 x0=0 y0=0 x1=108 y1=36 size=36 color=0 ox=40 oy=462 hid=1 gw=36x2 text=ああ…');
 assert.deepEqual(Object.values(h.state.hookGlyphExtras||{}).map(e=>[e.kind,e.text]).sort(),[['b','ああ…'],['n','朋也'],['o','やめておく']]);
 assert.deepEqual(drawn().map(i=>[i.kind,i.text,i.rects[0]]).sort(),[['b','ああ…',[20,231,18,18]],['n','朋也',[48,358,18,18]],['o','やめておく',[126,419,18,18]]]);
 assert.deepEqual(sent.filter(m=>m.type==='placeChoiceBoxes').at(-1).items.map(i=>i.text),['やめておく'],'选项框也给阅读层的选项叠层（注音 + 译文）');
 /* 选完、关回想：只剩名字 */
 await say('sel gone id=17a03f80','clear id=17e159f8');
 assert.deepEqual(drawn().map(i=>i.kind),['n']);
 /* 钩子自己的 on / off 说明不是记录 */
 await say('on: push e54a00 add_msg e7daa0 clear e7bf60');assert.deepEqual(drawn().map(i=>i.kind),['n']);
});
