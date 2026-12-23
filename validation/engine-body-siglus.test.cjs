// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 Siglus 游戏：以前引擎层的画字观察器在这类游戏里不打开，正文只能等写回答复再藏，位置要靠校准。
   引擎文件的未校准层打开 draw.sourceHide（正文、名字、选项）和 draw.engineBody：引擎排版时就不画正文，并逐行上报每个字的位置，
   阅读层从第一句起画在引擎排的位置上，清页时整页收走。
   这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容；记录行的格式见 native/megulithook/SiglusDraw.h。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),S=require('../core/siglus-draw.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs');
const P='ToMe_DRAWRUN engine=siglus ';
const UNSEEDED=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine.exe'});

/* a bound, hiding HookNative of this profile and the reader's placement host behind it */
function live(t,profile,{hiding=true,canvas=[1280,720],client=[1280,720]}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-engine-body-')),keep={TEMP:process.env.TEMP,TMP:process.env.TMP};
 process.env.TEMP=process.env.TMP=dir;
 const sent=[],place=new OverlayPlacement({send:m=>sent.push(m)});
 const {HookNative}=require('../core/hook-native.cjs'),hook=new HookNative({native:dir,hook:dir,logs:dir},m=>place.hook(m),()=>{throw Error('native helper forbidden in replay');});
 t.after(()=>{try{hook.engineDraw?.stop();}catch{}for(const k of ['TEMP','TMP'])if(keep[k]===undefined)delete process.env[k];else process.env[k]=keep[k];fs.rmSync(dir,{recursive:true,force:true});});
 hook.trace=()=>{};hook.target={pid:424243,started:'1'};hook.profile=profile;hook.profileInput={folder:null};hook.hidingWanted=hiding;
 hook.siglusDraw={pid:hook.gamePid(),folder:null,tracker:new S.SiglusTracker({canvas})};
 place.profile=profile;place.on=true;place.hiding=true;place.client=client;
 const page=()=>sent.filter(m=>m.type==='textPlacePage').at(-1);
 return {hook,sent,page,feed:(...lines)=>{for(const l of lines)S.receive(hook,P+l);}};
}

test('没有种子的 Siglus 游戏：控制文件要求源头隐藏并上报正文位置，正文流从第一句起就是台词',()=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 assert.match(ED.krkrControlText(ED.settings(UNSEEDED)),/^#cfg roles=0 embed=0 zh=1 srcHide=7 body=1\r\n/);
 const {HookNative}=require('../core/hook-native.cjs'),h=Object.create(HookNative.prototype);h.profile=UNSEEDED;h.profileInput={};h.state={};
 assert.equal(h.bridgeProfile().bodyStream,'EmbedSiglus');
});

test('有种子的 CLANNAD（克兰娜德）和 Summer Pockets（夏日口袋）与原来一字不差',()=>{
 for(const input of [{title:'CLANNAD',exeSha256:'116a1b6ab5902bb6dc49e25086b1ef6f07d941dbb090b497fb7a158e997dea2d'},{title:'Summer Pockets'}]){
  const p=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine_Steam.exe',...input});
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);
  assert.equal(Profiles.get(p,'draw.engineBody',null),false);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=/);
 }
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

test('游戏自己画的正文、没在隐藏原文、读不到画面尺寸：都不画',t=>{
 const shown='run=1 role=line id=print:9 n=2 x0=0 y0=0 x1=52 y1=26 size=26 color=0 msg=1 gw=26x1 text=雪。',hidden=shown.replace(' gw=',' hid=1 gw=');
 const a=live(t,UNSEEDED);a.feed('origin id=9 ox=300 oy=500',shown);assert.deepEqual(a.sent,[]);
 const b=live(t,UNSEEDED,{hiding:false});b.feed('origin id=9 ox=300 oy=500',hidden);assert.deepEqual(b.sent,[]);
 const c=live(t,UNSEEDED,{canvas:null});c.feed('origin id=9 ox=300 oy=500',hidden);assert.deepEqual(c.sent,[]);
});
