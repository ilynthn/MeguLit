// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 Siglus 游戏：以前引擎层的画字观察器在这类游戏里不打开，正文只能等写回答复再藏，位置要靠校准。
   引擎文件的未校准层打开 draw.sourceHide（正文、名字、选项）和 draw.engineBody：引擎排版时就不画正文，并逐行上报每个字的位置，
   阅读层从第一句起画在引擎排的位置上，清页时整页收走。
   这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容；记录行的格式见 native/megulithook/SiglusDraw.h。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),S=require('../core/siglus-draw.cjs');
const body=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=siglus ';
const UNSEEDED=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine.exe'});

function live(t,profile,{canvas=[1280,720],...rest}={}){
 const g=body.live(t,profile,rest);
 g.hook.siglusDraw={pid:g.hook.gamePid(),folder:null,tracker:new S.SiglusTracker({canvas})};
 return {...g,feed:(...lines)=>{for(const l of lines)S.receive(g.hook,P+l);}};
}

test('没有种子的 Siglus 游戏：控制文件要求源头隐藏并上报正文位置，正文流从第一句起就是台词',()=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 assert.match(ED.krkrControlText(ED.settings(UNSEEDED)),/^#cfg roles=0 embed=0 zh=1 srcHide=7 body=1\r\n/);
 const {HookNative}=require('../core/hook-native.cjs'),h=Object.create(HookNative.prototype);h.profile=UNSEEDED;h.profileInput={};h.state={};
 assert.equal(h.bridgeProfile().bodyStream,'EmbedSiglus');
});

test('有种子的 CLANNAD（克兰娜德）和 Summer Pockets（夏日口袋）：引擎认出排版之前与原来一字不差',()=>{
 for(const input of [{title:'CLANNAD',exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'},{title:'Summer Pockets'}]){
  const p=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine_Steam.exe',...input});
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);
  assert.equal(Profiles.get(p,'draw.engineBody',null),false);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=/);
 }
});

/* 2026-12-26: on its first start the font layer blanked what it could reach, and some of the game's own characters stood beside MeguLit's line
   (「一面」 of the first sentence, 「そう」「だ。」 of the fourth). The engine side knows this build */
test('CLANNAD（克兰娜德）：引擎认出排版后，第一句起正文由引擎侧整句不画，阅读层画在引擎排的位置上',t=>{
 const p=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine_Steam.exe',title:'CLANNAD',exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d',layoutReady:'siglus'});
 assert.match(ED.krkrControlText(ED.settings(p)),/^#cfg roles=0 embed=0 zh=1 srcHide=7 body=1\r\n/);
 assert.equal(Profiles.get(p,'hide.preflight',null),false,'不先放一句原文出来看');
 const g=live(t,p,{canvas:[1280,960],client:[1280,960]});
 g.feed('origin id=1a2b3c ox=252 oy=788','run=1 role=line id=print:1a2b3c n=8 x0=0 y0=0 x1=288 y1=36 size=36 color=0 rgb=ffffff msg=1 ox=252 oy=788 hid=1 gw=36x7 text=一面、白い世界…');
 const [line]=g.page().lines;assert.equal(line.text,'一面、白い世界…');assert.deepEqual(line.rects[0].slice(0,2),[252,788]);
});

test('一句两行：阅读层从第一句起按引擎排的位置画，每个字一个框',t=>{
 const g=live(t,UNSEEDED);
 g.feed('origin id=1a2b3c ox=200 oy=560',
  'run=1 role=line id=print:1a2b3c n=4 x0=0 y0=0 x1=104 y1=26 size=26 color=0 rgb=ffffff msg=7 ox=200 oy=560 hid=1 gw=26x3 text=春の風が',
  'run=2 role=line id=print:1a2b3c n=3 x0=0 y0=40 x1=78 y1=66 size=26 color=0 rgb=ffffff msg=7 ox=200 oy=560 hid=1 gw=26x2 text=吹く。');
 const p=g.page();
 assert.equal(p.engineRows,true);
 assert.deepEqual(p.lines.map(l=>l.text),['春の風が吹く。'],'同一次排版的两行是一句');
 const boxes=p.lines[0].rects.map(r=>r.slice(0,2));
 assert.deepEqual(boxes,[[200,560],[226,560],[252,560],[278,560],[200,600],[226,600],[252,600]]);
});

test('全屏文字页：翻页前后面的句子接着上一句排，前面的句子留在原位；清页时整页收走',t=>{
 const g=live(t,UNSEEDED);
 g.feed('origin id=5 ox=100 oy=80',
  'run=1 role=line id=print:5 n=2 x0=0 y0=0 x1=52 y1=26 size=26 color=0 msg=1 hid=1 gw=26x1 text=雪。',
  'run=2 role=line id=print:5 n=2 x0=0 y0=40 x1=52 y1=66 size=26 color=0 msg=2 hid=1 gw=26x1 text=空。');
 assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0][1]]),[['雪。',80],['空。',120]]);
 g.feed('clear id=5');
 assert.deepEqual(g.page().lines,[],'引擎清页：上一页的字不留');
 g.feed('run=3 role=line id=print:5 n=2 x0=0 y0=0 x1=52 y1=26 size=26 color=0 msg=3 hid=1 gw=26x1 text=海。');
 assert.deepEqual(g.page().lines.map(l=>l.text),['海。']);
});

test('窗口还在打开：位置没报之前不画，报了以后画在那里；窗口挪动时跟着挪',t=>{
 const g=live(t,UNSEEDED);
 g.feed('run=1 role=line id=print:9 n=2 x0=0 y0=0 x1=52 y1=26 size=26 color=0 msg=1 hid=1 gw=26x1 text=雪。');
 assert.equal(g.page(),undefined);
 g.feed('origin id=9 ox=300 oy=500');
 assert.deepEqual(g.page().lines[0].rects.map(r=>r.slice(0,2)),[[300,500],[326,500]]);
 g.feed('origin id=9 ox=300 oy=520');
 assert.deepEqual(g.page().lines.map(l=>l.rects[0].slice(0,2)),[[300,520]]);
});

test('位置没报之前连着来了两句：报了以后两句都在',t=>{
 const g=live(t,UNSEEDED);
 g.feed('run=1 role=line id=print:9 n=2 x0=0 y0=0 x1=52 y1=26 size=26 color=0 msg=1 hid=1 gw=26x1 text=雪。',
  'run=2 role=line id=print:9 n=2 x0=0 y0=40 x1=52 y1=66 size=26 color=0 msg=2 hid=1 gw=26x1 text=空。','origin id=9 ox=300 oy=500');
 assert.deepEqual(g.page().lines.map(l=>[l.text,...l.rects[0].slice(0,2)]),[['雪。',300,500],['空。',300,540]]);
 g.feed('origin id=9 ox=300 oy=520');assert.equal(g.page().lines.at(-1).rects[0][1],560,'窗口再挪动，最后一句跟着');
});

test('只有游戏字体里有的图形字留给游戏画，阅读层在它的位置空一格',t=>{
 const g=live(t,UNSEEDED);
 g.feed('origin id=9 ox=300 oy=500','run=1 role=line id=print:9 n=3 x0=0 y0=0 x1=78 y1=26 size=26 color=0 msg=1 hid=1 gw=26x2 text=好\ue010。');
 assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects.length]),[['好　。',3]]);
});

test('读不到画面尺寸：引擎一侧不藏，游戏照常显示',t=>{
 const first=canvas=>{const g=live(t,UNSEEDED,{canvas});g.hook.enabled=true;return ED.krkrControlText(ED.settings(g.hook.hookDrawProfile())).split('\r\n')[0];};
 assert.doesNotMatch(first(null),/srcHide|body=/);assert.match(first([1280,720]),/ srcHide=\d+ body=1$/);
});

test('游戏自己画的正文、没在隐藏原文、读不到画面尺寸：都不画',t=>{
 const shown='run=1 role=line id=print:9 n=2 x0=0 y0=0 x1=52 y1=26 size=26 color=0 msg=1 gw=26x1 text=雪。',hidden=shown.replace(' gw=',' hid=1 gw=');
 const a=live(t,UNSEEDED);a.feed('origin id=9 ox=300 oy=500',shown);assert.deepEqual(a.sent,[]);
 const b=live(t,UNSEEDED,{hiding:false});b.feed('origin id=9 ox=300 oy=500',hidden);assert.deepEqual(b.sent,[]);
 const c=live(t,UNSEEDED,{canvas:null});c.feed('origin id=9 ox=300 oy=500',hidden);assert.deepEqual(c.sent,[]);
});

/* the lines the bridge hands to the kernel (native/HookBridge.cs, EngineInfo): what it keeps to its own log never reaches the reader */
const HANDED=[...fs.readFileSync(path.join(__dirname,'../native/HookBridge.cs'),'utf8').split('\n').find(l=>l.includes('StartsWith("ToMe_DRAWRUN engine=siglus ",')&&l.includes('type="hookEngineDraw"')).matchAll(/rest\.StartsWith\("([^"]+)"/g)].map(m=>m[1]);
/* 2026-12-26 (CLANNAD（克兰娜德）): Alt+H off and on again, and MeguLit's line stood over the game's own: the bridge kept `restored` to itself */
test('关掉隐藏后引擎把当前句还给游戏：阅读层收走自己的字，再打开也不叠上去，下一句照常画',t=>{
 const all=live(t,UNSEEDED),g={...all,feed:(...lines)=>all.feed(...lines.filter(l=>HANDED.some(p=>l.startsWith(p))))},run=(n,msg,text)=>`run=${n} role=line id=print:9 n=2 x0=0 y0=0 x1=52 y1=26 size=26 color=0 msg=${msg} hid=1 gw=26x1 text=${text}`;
 g.feed('origin id=9 ox=300 oy=500',run(1,1,'雪。'));assert.equal(g.page().lines.length,1);
 g.hook.hidingWanted=false;g.feed('restored id=9');g.hook.hidingWanted=true;
 assert.deepEqual(g.page().lines||[],[]);
 g.feed('origin id=9 ox=300 oy=520');assert.deepEqual(g.page().lines||[],[],'窗口再挪动也不把还给游戏的字画回来');
 g.feed('clear id=9',run(2,2,'空。'));assert.deepEqual(g.page().lines.map(l=>l.text),['空。']);
});

/* 2026-12-27 銀色、遥か（银色，遥远）, user picture: the game's own text stream said 「雪月と優子さんが家に引っ越してきたのは。１年前の春休み。」 and the reader and its log had the last row
   alone. The compiled script of that scene prints two texts with the line break command (62) between them and the wait (14) only after the second; the
   bridge hands over the last callback of the burst. */
const ROWS=['雪月と優子さんが家に引っ越してきたのは。','１年前の春休み。'];
const row=(n,msg,text,y)=>`run=${n} role=line id=print:9 n=${[...text].length} x0=0 y0=${y} x1=${[...text].length*26} y1=${y+26} size=26 color=0 msg=${msg} hid=1 gw=26x${[...text].length-1} text=${text}`;
const lines=g=>g.events.map(m=>m.hookSource).filter(Boolean),later=ms=>new Promise(r=>setTimeout(r,ms));
test('剧本换行后接着写的一行：阅读层拿到整句，不只剩最后一行',async t=>{
 const only=live(t,UNSEEDED);only.hook.enabled=true;
 only.feed('origin id=9 ox=300 oy=500',row(1,1,ROWS[0],0),row(2,2,ROWS[1],40));only.hook.deliverSource(ROWS[1],'live');await later(1000);
 assert.deepEqual(lines(only),[ROWS.join('')],'桥接只交来最后一行');
 const each=live(t,UNSEEDED);each.hook.enabled=true;
 each.feed('origin id=9 ox=300 oy=500',row(1,1,ROWS[0],0));each.hook.deliverSource(ROWS[0],'live');
 await later(100);each.feed(row(2,2,ROWS[1],40));each.hook.deliverSource(ROWS[1],'live');await later(1000);
 assert.deepEqual(lines(each),[ROWS[0],ROWS.join('')],'两行先后交来：第一行接着长，不被换掉');
 assert.equal(each.events.filter(m=>m.hookSource).at(-1).hookSourceContinues,ROWS[0].length);
 const first=live(t,UNSEEDED);first.hook.enabled=true;
 first.feed('origin id=9 ox=300 oy=500',row(1,1,ROWS[0],0),row(2,2,ROWS[1],40));
 first.hook.deliverSource(ROWS[0],'live');first.hook.deliverSource(ROWS[1],'live');await later(1000);
 assert.deepEqual(lines(first),[ROWS.join('')],'第一行交来时两行都已在页上：直接是整句');
 const batch=live(t,UNSEEDED);batch.hook.enabled=true;
 batch.feed('origin id=9 ox=300 oy=500',row(1,1,ROWS[0],0),row(2,2,ROWS[1],40));
 batch.hook.sourcePage({type:'hookSource',text:ROWS.join(''),parts:ROWS,partsAgeMs:30,sourceName:'EmbedSiglus',sourceCode:'X'},'SiglusEngine.exe');await later(1000);
 assert.deepEqual(lines(batch),[ROWS.join('')],'一批交来的两行不用再点一下才接上');
});
/* 2026-12-31, cloud runs of another Siglus game: the engine types a text out before the script goes on, about 20 ms a character (17 characters 0.36 s,
   23 characters 0.48 s). The row above has 20, so the row below it comes some 0.43 s later, not 0.1 s */
test('上一行打完字才接着写下一行：长的一行隔得久，仍是同一句；短句后隔一样久的是另一句',async t=>{
 const play=async(a,b,ms)=>{const g=live(t,UNSEEDED);g.hook.enabled=true;let now=Date.now();g.hook.now=()=>now;
  g.feed('origin id=9 ox=300 oy=500',row(1,1,a,0));g.hook.deliverSource(a,'live');now+=ms;g.feed(row(2,2,b,40));g.hook.deliverSource(b,'live');await later(500);return lines(g);};
 assert.deepEqual(await play(...ROWS,430),[ROWS[0],ROWS.join('')]);
 assert.equal((await play('そうだ。','でも。',430)).at(-1),'でも。');
 assert.equal((await play(...ROWS,3000)).at(-1),ROWS[1],'自动播放停了几秒才来的是另一句');
});
test('点过一下才写在下一行的、清页以后的：仍是另一句',async t=>{
 const g=live(t,UNSEEDED);g.hook.enabled=true;let now=Date.now();g.hook.now=()=>now;
 g.feed('origin id=9 ox=300 oy=500',row(1,1,ROWS[0],0));g.hook.deliverSource(ROWS[0],'live');now+=300;g.hook.advance();now+=20;
 g.feed(row(2,2,ROWS[1],40));g.hook.deliverSource(ROWS[1],'live');await later(500);
 assert.equal(lines(g).at(-1),ROWS[1]);
 g.feed('clear id=9',row(3,3,'雪。',0));now+=1500;g.hook.deliverSource('雪。','live');await later(500);assert.equal(lines(g).at(-1),'雪。');
});
test('说话人是玩家自己起名的角色（剧本里写 ％Ｂ）：用引擎名字窗里的名字，还不知道就不写，不把 ％Ｂ 当名字',t=>{
 const g=live(t,UNSEEDED),line='一緒に登校するのは初めてだな」';g.hook.originalText={};
 g.hook.sourceCache=new Map([[line,{provider:g.hook.originalText,r:{status:'exact',speaker:'％Ｂ'}}]]);
 assert.equal(g.hook.scriptSpeaker(line),'');
 g.feed('run=1 role=name id=name:8 n=2 x0=0 y0=0 x1=52 y1=26 size=26 color=0 gw=26x1 text=悠人',row(2,1,line,0));
 assert.equal(g.hook.scriptSpeaker(line),'悠人');
 g.feed('clear id=9',row(3,2,line,0));assert.equal(g.hook.scriptSpeaker(line),'','下一页没有名字：不沿用');
 g.hook.sourceCache.get(line).r.speaker='雪月';assert.equal(g.hook.scriptSpeaker(line),'雪月');
});
