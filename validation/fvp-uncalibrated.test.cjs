// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 FVP 游戏：以前正文靠写回空白来藏，字的位置、换行、注音都没有，只能画在猜的对话框里。
   未校准层让引擎照原文排版，正文的字画成空的，位置从文字槽自己的笔位读（native/megulithook/FvpBody.h，记录格式由
   selftest/fvpbody.cpp 断言）。这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const S=require('../tools/engine-sigs/fvp-body.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs'),{seededFor}=require('./helpers/kirikiri-seeded.cjs');
const P='ToMe_DRAWRUN engine=fvp ',at='canvas=1280,720 size=26 color=ffffffff pen=';
const UNSEEDED=Profiles.profileFor({engine:'fvp',exe:'NoSeed.exe'});
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*28},${y},28`).join(';');
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};

test('没有种子的 FVP 游戏：控制文件只要求藏正文并上报位置，名字留给游戏；正文流从第一句起就是台词',()=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 assert.match(ED.krkrControlText(ED.settings(UNSEEDED)),/^#cfg [^\r\n]* srcHide=1 body=1\r\n/);
 const {HookNative}=require('../core/hook-native.cjs'),h=Object.create(HookNative.prototype);h.profile=UNSEEDED;h.profileInput={};h.state={};
 assert.equal(h.bridgeProfile().bodyStream,'EmbedFVP:1');
});

test('有种子的 FVP 游戏与原来一字不差',()=>{
 const p=seededFor('fvp',{exe:'NoSeed.exe'});
 assert.doesNotMatch(p.layers,/engine-uncalibrated/);assert.equal(B.asked(p),false);
 assert.doesNotMatch(ED.krkrControlText(ED.settings(p))||'',/ body=| srcHide=[1-9]/);
});

/* いろとりどりのセカイ 体験版：片名、程序名和 VNDB 号对上种子，程序却不是种子量过的那一份。以前照种子的写回老路走：字落在猜的框里，
   关掉隐藏后整句回不来 */
test('种子只凭名字认出、程序是另一份：引擎说认出了自己的排版，就由引擎藏正文、报位置；种子量过的那一份和还没认出时一字不变',()=>{
 const seed=Profiles.games().find(g=>g.key==='irotoridori-no-sekai'),input={engine:'fvp',exe:'World.exe',title:'いろとりどりのセカイ'};
 const other=Profiles.profileFor({...input,exeSha256:'ff'.repeat(32),layoutReady:'fvp'});
 assert.equal(other.gameKey,seed.key);
 assert.equal(B.asked(other),true);
 assert.match(ED.krkrControlText(ED.settings(other)),/^#cfg [^\r\n]* srcHide=1 body=1\r\n/);
 assert.equal(other.page.engineRows,true);assert.equal(other.hide.preflight,false);
 for(const same of [{exeSha256:seed.match.exeSha256[0],layoutReady:'fvp'},{exeSha256:'ff'.repeat(32)},{layoutReady:'fvp'}])
  assert.equal(B.asked(Profiles.profileFor({...input,...same})),false,JSON.stringify(same));
});

/* 2026-12-25 云端实测同一部体验版：上面那条规则只在重新生成配置时才用得上，而引擎说「认出来了」以后，种子撑着的配置没有重新生成，
   整场都走写回空白的老路：对话框外的句子没藏、日文没画，Alt+H 以后当前句是空的 */
test('种子只凭名字认出的另一份程序：引擎一说认出了自己的排版，正在玩的这一场就换成引擎藏正文、报位置',t=>{
 const seed=Profiles.games().find(g=>g.key==='irotoridori-no-sekai'),play=exeSha256=>{
  const input={engine:'fvp',exe:'World.exe',title:'いろとりどりのセカイ',exeSha256},g=live(t,Profiles.profileFor(input)),run='424243|1';
  g.hook.profileInput={...input,folder:null};g.hook.profileRun=run;g.hook.gamePid=()=>424243;g.hook.reapplyConfig=()=>{};
  B.ready(g.hook,'fvp');g.place.profile=g.hook.profile;feed(g,`body=1 at=0 ${at}${row(2,212,560)} text=夜。`);
  return {asked:B.asked(g.hook.profile),lines:g.page()?.lines.map(l=>l.text)||[]};
 };
 assert.deepEqual(play('ff'.repeat(32)),{asked:true,lines:['夜。']});
 assert.equal(play(seed.match.exeSha256[0]).asked,false,'种子量过的那一份一字不变');
});

test('一句两行：每个字画在引擎排的位置，读音跟着自己的字；下一句换掉上一句，清页后一个字不留',t=>{
 const g=live(t,UNSEEDED);
 feed(g,'ruby=1 at=0 n=2 text=そら',`body=1 at=0 ${at}${row(3,212,560)};${row(1,212,600)} text=宇宙の声`);
 const [line]=g.page().lines;
 assert.equal(line.text,'宇宙の声');
 assert.deepEqual(line.rects.map(r=>r.slice(0,2)),[[212,560],[240,560],[268,560],[212,600]]);
 assert.deepEqual(g.hook.sourceRuby.get('宇宙の声'),[['宇宙','そら',0]]);
 feed(g,'cleared=1',`body=2 at=0 ${at}${row(2,212,560)} text=夜。`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['夜。']);
 feed(g,'cleared=2');assert.deepEqual(g.page().lines,[]);
});

/* 2026-12-25 云端：读回上一句的存档再往下，「…………」又来一次。中间隔的那一句是照剧本认出来的，不在整页规则记着的几句里，
   这一句就被当成「还是当前这句」丢掉，阅读层停在再下一句上，游戏自己的字已经藏了 */
test('读档后再次出现的短句换得上去：中间隔着一句照剧本认出来的话；引擎没有重新画它时仍算重发',t=>{
 const play=drawn=>{const g=live(t,UNSEEDED);let line=0,now=1e6;g.hook.now=()=>now;g.hook.enabled=true;
  const say=(text,script=0,body=true)=>{if(body){if(line)feed(g,'cleared='+line);feed(g,`body=${++line} at=0 ${at}${row([...text].length,212,560)} text=${text}`);}now+=5000;g.hook.deliverSource(text,'live','',script,{type:'hookSource',origin:'live',text});};
  say('「…………」');say('見た事もない学生服だった。',1);say('「…………」',0,drawn);return g.hook.lastSource;};
 assert.equal(play(true),'「…………」');assert.equal(play(false),'見た事もない学生服だった。');
});

test('桥转发的记录走到阅读层',async t=>{
 assert.deepEqual(await throughBridge(t,UNSEEDED,[P+`body=1 at=0 ${at}${row(2,212,560)} text=夜。`]),['夜。']);
});

test('签名：从脚本命令名认出回想、印字、排版、清空和上屏的代码；差一个字节就不认，不藏不画',()=>{
 const fx=JSON.parse(fs.readFileSync(S.JSON_FILE,'utf8'));
 assert.ok(Object.keys(fx.games).length);
 for(const [name,g] of Object.entries(fx.games)){
  assert.deepEqual(S.describe(S.find(S.image(g))),g.expect,name);
  for(const k of ['put','clear','sprite']){const m=S.image(g);m.mem[g.expect.fields[k]-m.va]^=0x55;assert.equal(S.find(m).ok,false,name+' '+k);}
 }
 assert.equal(fs.readFileSync(S.HEADER,'utf8').replace(/\r\n/g,'\n'),S.header(fx).replace(/\r\n/g,'\n'));
});
