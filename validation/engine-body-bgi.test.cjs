// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 BGI（Ethornell）游戏：以前正文只能等写回答复再藏，位置要靠校准，全屏文字页尤其放不对。
   引擎文件的未校准层打开 draw.sourceHide（只有正文）和 draw.engineBody：消息窗的字由引擎照常排、照常打字，但画成全透明，
   每个字的屏幕位置随第一个字一起报出来，阅读层从第一句起画在那里，引擎清空文字层时整页收走。
   这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容；记录行由 native/megulithook/BgiBody.h 发出
   （selftest/bgibody.cpp 用同样的格式断言）。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=bgi ';
const UNSEEDED=Profiles.profileFor({engine:'bgi',exe:'BGI.exe'});
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*24},${y},24`).join(';');

test('没有种子的 BGI 游戏：控制文件只要求藏正文并上报位置，消息窗的文字流从第一句起就是台词',()=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 assert.match(ED.krkrControlText(ED.settings(UNSEEDED)),/^#cfg roles=0 embed=0 zh=1 srcHide=1 body=1\r\n/);
 const {HookNative}=require('../core/hook-native.cjs'),h=Object.create(HookNative.prototype);h.profile=UNSEEDED;h.profileInput={};h.state={};
 assert.equal(h.bridgeProfile().bodyStream,'EmbedBGI:1');
});

test('有种子的 素晴らしき日々～不連続存在～（美好的每一天）和 穢翼のユースティア（秽翼的尤斯蒂娅）与原来一字不差',()=>{
 for(const input of [{title:'素晴らしき日々',exeSha256:'f52f44c9a30cf061c286b6a16f4560802e307309c9610e08169f29ce9da94bf1'},{title:'穢翼のユースティア'}]){
  const p=Profiles.profileFor({engine:'bgi',exe:'BGI.exe',...input});
  assert.doesNotMatch(p.layers,/engine-uncalibrated/,input.title);
  assert.equal(Profiles.get(p,'draw.engineBody',null),false);assert.equal(Profiles.get(p,'draw.sourceHide',null),0);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=| srcHide=[1-9]/);
 }
});

test('一句两行、带注音：画在引擎排的位置上，读音跟着自己的字',t=>{
 const g=live(t,UNSEEDED);
 feed(g,'ruby=1 at=0 n=2 text=そら',`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(4,140,520)};${row(2,140,560)} text=宇宙から来た`);
 const p=g.page();
 assert.equal(p.engineRows,true);
 assert.deepEqual(p.lines.map(l=>l.text),['宇宙から来た']);
 assert.deepEqual(p.lines[0].rects.map(r=>r.slice(0,2)),[[140,520],[164,520],[188,520],[212,520],[140,560],[164,560]]);
 assert.deepEqual(g.hook.sourceRuby.get('宇宙から来た'),[['宇宙','そら',0]],'游戏自己的读音用作这两个字的注音');
});

test('全屏文字页：一段接一段往下加，前面的段落留在原位，清页时整页收走',t=>{
 const g=live(t,UNSEEDED);
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(3,100,80)} text=朝だ。`,
  `body=2 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(4,100,120)} text=空が青。`,
  `body=3 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(3,100,160)} text=夢だ。`);
 assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0][0],l.rects[0][1]]),[['朝だ。',100,80],['空が青。',100,120],['夢だ。',100,160]]);
 feed(g,'cleared=3');
 assert.deepEqual(g.page().lines,[],'上一页的字不留');
 feed(g,`body=4 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(2,100,80)} text=夜。`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['夜。']);
});

test('长句分几条记录到达：拼成一句；中间丢了一条就只画丢之前的，读音不错位',t=>{
 const g=live(t,UNSEEDED),a='春の風が吹いて花が散る川の音を聞',b='く。';
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(16,100,520)} text=${a}`,`body=1 at=16 canvas=1280,720 size=24 color=ffffffff pen=${row(2,484,520)} text=${b}`);
 assert.deepEqual(g.page().lines.map(l=>l.text),[a+b]);
 const h=live(t,UNSEEDED);
 feed(h,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(16,100,520)} text=${a}`,`body=1 at=32 canvas=1280,720 size=24 color=ffffffff pen=${row(2,484,560)} text=${b}`);
 assert.deepEqual(h.page().lines.map(l=>l.text),[a]);
});

test('游戏重开：新进程的句子从头编号，和旧进程的号相同也照画',t=>{
 const g=live(t,UNSEEDED);
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(3,100,80)} text=朝だ。`);
 g.hook.target={pid:525252,started:'2'};
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(2,100,80)} text=夜。`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['夜。']);
});

test('两千字以上的一句：引擎藏了多少，阅读层就画多少',t=>{
 const g=live(t,UNSEEDED),n=2100;
 for(let at=0;at<n;at+=10)feed(g,`body=1 at=${at} canvas=1280,720 size=4 color=ffffffff pen=${Array.from({length:10},(_,i)=>`${(at%300+i)*4},${Math.floor(at/300)*8},4`).join(';')} text=${'あいうえおかきくけこ'}`);
 assert.equal(g.page().lines.reduce((s,l)=>s+l.text.length,0),n);
});

test('没在隐藏原文、记录不完整：都不画',t=>{
 const g=live(t,UNSEEDED,{hiding:false});
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(2,100,80)} text=夜。`);assert.deepEqual(g.sent,[]);
 const h=live(t,UNSEEDED);
 feed(h,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(3,100,80)} text=夜。`,'body=1 at=0 canvas=1280,720 size=24 color=fff','cleared=1');assert.deepEqual(h.sent,[]);
});

test('桥转发的记录真的走到阅读层',async t=>{
 assert.deepEqual(await throughBridge(t,UNSEEDED,[P+`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(2,100,80)} text=夜。`]),['夜。']);
});

test('字的描边跟引擎的字形图走；没有描边的不加',t=>{
 const g=live(t,UNSEEDED);
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ff000000 edge=fcfcfc pen=${row(3,100,80)} text=朝だ。`);
 const drawn=()=>g.sent.filter(m=>m.type==='textPlace'&&m.color).at(-1);
 assert.equal(drawn().color,'#000000');assert.match(drawn().look||'',/^s:[\d.]+:fcfcfcff$/);
 feed(g,'cleared=1',`body=2 at=0 canvas=1280,720 size=24 color=ff000000 pen=${row(3,100,80)} text=夜だ。`);
 assert.equal(drawn().text,'夜だ。');assert.equal(drawn().look,undefined);
});

test('只有半角字的一行（掲示板的 >>8）：字号跟同样高的全角行一样，不按框高放大',t=>{
 const g=live(t,UNSEEDED);
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${[0,1,2].map(i=>`${100+i*20},80,20`).join(';')} text=朝だ。`,
  `body=2 at=0 canvas=1280,720 size=24 color=ffffffff pen=100,120,10;110,120,10;120,120,10 text=>>8`);
 const [wide,narrow]=g.page().lines,high=narrow.rects[0][3];
 assert.equal(wide.emBox,undefined);assert.equal(Math.round(narrow.emBox*high),20);
});

test('按住快进时控制文件写 body=0：松开后的第一句引擎还没读到新状态也不写成空白，由游戏自己画',t=>{
 const g=live(t,UNSEEDED);g.hook.enabled=true;
 const first=()=>ED.krkrControlText(ED.settings(g.hook.hookDrawProfile())).split('\r\n')[0];
 assert.match(first(),/ srcHide=1 body=1$/);
 g.hook.skipKey=true;assert.match(first(),/ body=0$/);assert.doesNotMatch(first(),/srcHide/);
 g.hook.skipKey=false;assert.match(first(),/ srcHide=1 body=1$/);
});

test('一次点击出两条（掲示板的投稿者行和正文），文字流只给最后一条：先交前一条，最后停在正文上',async t=>{
 const g=live(t,UNSEEDED);g.hook.enabled=true;
 feed(g,`body=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(6,100,80)} text=名無しの生徒`,
  `body=2 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(5,100,120)} text=予言って。`);
 g.hook.deliverSource('予言って。','live');
 const lines=()=>g.events.map(m=>m.hookSource).filter(Boolean);
 assert.deepEqual(lines(),['名無しの生徒','予言って。']);
 await new Promise(r=>setTimeout(r,800));
 assert.deepEqual(lines(),['名無しの生徒','予言って。'],'之后不再回头补交前一条');
});

test('选项是图片、剧本选完又跳回同一组选项（共通の教室選択）：画面上认出剧本的选项就给出整组，读错一两个字也算',t=>{
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const labels=['自分の教室へ','体育館へ','高島の教室へ','屋上へ'];
 const rows=['何かあったのかな？','教室に来てみたが、誰もいなかった……。'].map((text,index)=>({text,index,kind:'narration'}));
 const choice={id:'room',after:0,options:labels.map(text=>({text}))};
 const seen=lines=>lines.map((text,i)=>({text,x:100,y:300+i*120,w:300,h:40}));
 const at=(others=[])=>{const g=live(t,UNSEEDED);g.hook.enabled=true;
  g.hook.scriptSync=new ScriptLineSync([{records:rows,choices:[choice,...others]}]);
  g.hook.scriptSync.observe(rows[1].text);const shown=[];g.hook.showScriptChoice=x=>shown.push(x.options.map(o=>o.text));
  return {g,shown,ocr:lines=>{g.hook.ocrLine({source:'ocr',id:lines.join(),visible:true,once:true,text:lines.join('\n'),rows:seen(lines),sw:1280,sh:960,others:3});g.hook.ocrFlush();}};};
 const read=['自ラ分=の。。。,教ラ室ーへ','体育館へ','局島の教室へ'];
 const a=at();a.g.hook.pageEmptied();assert.deepEqual(a.shown,[],'只凭清页不猜选项');
 a.ocr(read);assert.deepEqual(a.shown,[labels]);
 const b=at();b.ocr(read);assert.deepEqual(b.shown,[],'台词还在画面上时不认');
 const c=at();c.g.hook.pageEmptied();c.ocr(['体育館へ','設定','終了']);assert.deepEqual(c.shown,[],'只对上一项不算');
 const d=at([{id:'other',after:0,options:['体育館へ','高島の教室へ','校門へ'].map(text=>({text}))}]);
 d.g.hook.pageEmptied();d.ocr(read);assert.deepEqual(d.shown,[],'两组不同的选项都对得上就不猜');
});

test('快进松开时最后一句已经先给出来过：停下后照样查它后面的选项',t=>{
 const g=live(t,UNSEEDED);let asked=0;g.hook.choiceAfterPage=()=>asked++;
 const S={held:null,count:0,last:1};g.hook.emptiedAt=2;g.hook.state.hookSourcePreview=true;
 g.hook.flushSkipBurst(S,false);assert.equal(asked,1);
});
