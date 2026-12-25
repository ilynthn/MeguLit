// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 AdvHD（WillPlus）游戏：以前正文靠写回空白来藏，画面上只剩一个猜的对话框位置，名字、换行、每个字
   的位置都没有。未校准层让引擎照原文排版，正文和名字的文字层不画字，位置从文字层自己的字框读（native/megulithook/AdvhdBody.h，
   记录格式由 selftest/advhdbody.cpp 断言）。这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const S=require('../tools/engine-sigs/advhd-body.cjs');
const {live,throughBridge,readerPage}=require('./helpers/engine-body-live.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const P='ToMe_DRAWRUN engine=advhd ',at='canvas=1280,720 size=24 color=ffffffff pen=';
const UNSEEDED=Profiles.profileFor({engine:'advhd',exe:'AdvHD.exe'});
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*26},${y},26`).join(';');
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};

test('没有种子的 AdvHD 游戏：控制文件要求藏正文和名字并上报位置，正文流从第一句起就是台词',()=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 assert.match(ED.krkrControlText(ED.settings(UNSEEDED)),/^#cfg [^\r\n]* srcHide=3 body=1\r\n/);
 const {HookNative}=require('../core/hook-native.cjs'),h=Object.create(HookNative.prototype);h.profile=UNSEEDED;h.profileInput={};h.state={};
 assert.equal(h.bridgeProfile().bodyStream,'EmbedWillplusW1|EmbedWillplus3:1');
});

test('有种子的 AdvHD 游戏与原来一字不差',()=>{
 const p=seededFor('advhd',{exe:'AdvHD.exe'});
 assert.doesNotMatch(p.layers,/engine-uncalibrated/);assert.equal(B.asked(p),false);
 assert.doesNotMatch(ED.krkrControlText(ED.settings(p))||'',/ body=| srcHide=[1-9]/);
});

test('一句两行：每个字画在引擎排的位置，读音跟着自己的字；同一页的下一句接在后面，翻页后一个字不留',t=>{
 const g=live(t,UNSEEDED);
 feed(g,'ruby=1 at=0 n=2 text=そら',`body=1 at=0 ${at}${row(3,140,596)};${row(1,140,636)} text=宇宙の声`);
 const [line]=g.page().lines;
 assert.equal(line.text,'宇宙の声');
 assert.deepEqual(line.rects.map(r=>r.slice(0,2)),[[140,596],[166,596],[192,596],[140,636]]);
 assert.deepEqual(g.hook.sourceRuby.get('宇宙の声'),[['宇宙','そら',0]]);
 feed(g,`body=2 at=0 ${at}${row(2,140,676)} text=夜。`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['宇宙の声','夜。']);
 feed(g,'cleared=2');assert.deepEqual(g.page().lines,[]);
 feed(g,`body=3 at=0 ${at}${row(2,140,596)} text=朝。`);assert.deepEqual(g.page().lines.map(l=>l.text),['朝。']);
});

test('深色字白描边的游戏：阅读层照游戏的字色和描边画，不换成自己的白字黑边',t=>{
 const g=live(t,UNSEEDED);
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ff36100e edge=ffffff pen=${row(2,140,596)} text=夜。`);
 const line=g.sent.find(m=>m.type==='textPlace'),G=require('../web/reader/modules/game-style.js');
 globalThis.MeguLitProfile={get:(k,d)=>k.split('.').reduce((o,n)=>o?.[n],UNSEEDED)??d};t.after(()=>{delete globalThis.MeguLitProfile;});
 const paint=G.linePaint(G.clean({}),line.text,line.color,{fill:line.color,look:line.look});
 assert.equal(paint?.color,'#36100e');assert.match(paint.edge,/^#ffffff/);
});

/* 2026-12-25 新一代 AdvHD 云端实测：游戏用比例字体，字号一直是 21；满是假名的句子画成 16，汉字多的画成 23。字宽照那次的引擎记录 */
test('比例字体：假名多的句子和汉字多的句子都按引擎报的字号画，不跟着字宽变大变小',{timeout:90000},async t=>{
 const say=(m,widths,text)=>{let x=240;return `body=${m} at=0 canvas=1920,1080 size=21 color=ff36100e edge=ffffff pen=${widths.map(w=>{const p=`${x},595,${w}`;x+=w;return p;}).join(';')} text=${text}`;};
 const kana='（ちゃんと聞いてた',kanji='在校生代表歓迎申上';
 const r=await readerPage(t,UNSEEDED,feed,[{lines:[say(1,[13,18,17,19,15,23,16,17,18],kana)],read:kana},{lines:['cleared=1',say(2,[23,23,23,23,23,23,23,23,23],kanji)],read:kanji}]);if(!r)return;
 assert.deepEqual(r.out.map(o=>[o.text,o.fonts]),[[kana,[21]],[kanji,[21]]],JSON.stringify(r));
});

test('桥转发的记录走到阅读层',async t=>{
 assert.deepEqual(await throughBridge(t,UNSEEDED,[P+`body=1 at=0 ${at}${row(2,140,596)} text=夜。`]),['夜。']);
});

test('签名：按类名和代码形状认出文字层、字框和正文、名字、选项的来路；每一处差一个字节就不认，不藏不画',()=>{
 const fx=JSON.parse(fs.readFileSync(S.JSON_FILE,'utf8'));
 assert.deepEqual(Object.values(fx.games).map(g=>!!g.expect.fields.scale).sort(),[false,true],'两代程序各一部');
 for(const [name,g] of Object.entries(fx.games)){
  assert.deepEqual(S.describe(S.find(S.image(g))),g.expect,name);
  assert.deepEqual([...new Set(g.expect.sites.map(s=>s[1]))].sort(),[0,1,2,4],'正文、名字、选项、其他文字分得开');
  for(const va of [g.expect.vtable+32,g.expect.add+1]){const m=S.image(g);m.mem[va-m.va]^=0x55;assert.equal(S.find(m).ok,false,name+' '+va);}
 }
 assert.equal(fs.readFileSync(S.HEADER,'utf8').replace(/\r\n/g,'\n'),S.header(fx).replace(/\r\n/g,'\n'));
});
