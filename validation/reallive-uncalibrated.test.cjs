// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 RealLive 游戏：以前正文、名字一直是游戏原文（文字流只读、字形缓存在引擎里，通用隐藏探测藏不住），
   位置要靠人量出 textBox / nameBox。引擎文件的未校准层让唯一的画字例程不画正文和名字，每个字的屏幕位置从引擎自己的消息窗对象读
   （native/megulithook/RealliveBodySig.h 按结构认出两个版本的字段），阅读层从第一个字起画在那里。
   这里走真实的 HookNative → OverlayPlacement，断言阅读层收到的内容；记录行的格式由 native/megulithook/selftest/reallivedraw.cpp 断言。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const S=require('../tools/engine-sigs/reallive-body.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs');
const P='ToMe_DRAWRUN engine=reallive ';
const UNSEEDED=Profiles.profileFor({engine:'reallive',exe:'RealLive.exe'});
const feed=(g,...lines)=>{for(const l of lines)B.receive(g.hook,P+l);};
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*25},${y},25`).join(';');
const at='canvas=800,600 size=24 color=ffffe010 pen=';
const client=[800,600];

test('没有种子的 RealLive 游戏：第一句之前就要求引擎不画正文和名字并上报位置',t=>{
 assert.match(UNSEEDED.layers,/engine-uncalibrated/);
 const g=live(t,UNSEEDED,{client});g.hook.preferences={hookHideNames:true};
 assert.equal(g.hook.enabled===true,false,'文字流只读，还没有可写回的流');
 assert.equal(g.hook.sourceHideWanted(),3);
 assert.match(ED.krkrControlText(ED.settings(UNSEEDED)),/^#cfg [^\r\n]*srcHide=3 body=1\r\n/);
 assert.equal(g.hook.bridgeProfile().bodyStream,'RealLive|avg3216d:1|avg3217d:1');
 g.hook.hidingWanted=false;assert.equal(g.hook.sourceHideWanted(),0,'隐藏关着就由游戏画');
});

const AFTER={engine:'reallive',exe:'RealLive.exe',exeSha256:'0075c027058b0c2f68d486e730fb5fe7948f979452518cc13d28b2b860364f9a'};
test('校准过的 鬼畜眼鏡（鬼畜眼镜）与原来一字不差；智代アフター ～It\'s a Wonderful Life～（智代After）在引擎认出排版之前也是',()=>{
 for(const exeSha256 of [AFTER.exeSha256,JSON.parse(fs.readFileSync(require.resolve('./fixtures/engine-sigs/reallive-draw.json'),'utf8')).games['kichiku-megane'].sha256]){
  const p=Profiles.profileFor({engine:'reallive',exe:'RealLive.exe',exeSha256});
  assert.doesNotMatch(p.layers,/engine-uncalibrated/);
  assert.equal(Profiles.get(p,'draw.engineBody',null),false);
  assert.doesNotMatch(ED.krkrControlText(ED.settings(p)),/ body=/);
  assert.equal(B.asked(p),false);
 }
});

/* 2026-12-26: its seed kept it off the engine's layer (and never asked for a hide), so every line stood there twice, the game's and MeguLit's */
test('智代アフター ～It\'s a Wonderful Life～（智代After）：引擎认出排版后，正文和名字游戏不画、由阅读层画在原位；不再报自己量过的文字区',t=>{
 const p=Profiles.profileFor({...AFTER,layoutReady:'reallive'}),control=ED.krkrControlText(ED.settings(p));
 assert.match(control,/^#cfg [^\r\n]*srcHide=3 body=1\r\n/);
 assert.doesNotMatch(control,/^#table/m,'两样都报时引擎按文字区走，不藏');
 const g=live(t,p,{client});assert.equal(B.asked(p),true);assert.equal(g.hook.sourceHideWanted(),3);
 feed(g,`body=1 at=0 ${at}${row(3,64,484)} text=朝だ。`);
 assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0].slice(0,2)]),[['朝だ。',[64,484]]]);
 const kichiku=Profiles.profileFor({engine:'reallive',exe:'RealLive.exe',layoutReady:'reallive',exeSha256:JSON.parse(fs.readFileSync(require.resolve('./fixtures/engine-sigs/reallive-draw.json'),'utf8')).games['kichiku-megane'].sha256});
 /* 2027-01-01: a skeleton written from the files alone, by nobody who ran the game: it says who the game is and keeps it off nothing (validation/seed-build-evidence.test.cjs) */
 assert.match(kichiku.layers,/seed-engine-layout/);
});

test('正在打字的一句跟着长出来，停下后才成为一句；读音跟着自己的字，点得到每个字',t=>{
 const g=live(t,UNSEEDED,{client});
 feed(g,`typing=1 at=0 ${at}${row(2,64,513)} text=漢字`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['漢字']);
 assert.equal(g.events.some(m=>m.type==='hookCharRects'&&!m.typing),false,'打到一半的字不当成一句');
 feed(g,`typing=1 at=2 ${at}${row(1,114,513)} text=を`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['漢字を']);
 feed(g,'ruby=1 at=0 n=2 text=かんじ',`body=1 at=0 ${at}${row(3,64,513)};64,542,25 text=漢字を読`);
 const [line]=g.page().lines;
 assert.equal(line.text,'漢字を読');
 assert.deepEqual(line.rects.map(r=>r.slice(0,2)),[[64,513],[89,513],[114,513],[64,542]]);
 assert.deepEqual(g.hook.sourceRuby.get('漢字を読'),[['漢字','かんじ',0]]);
 assert.equal(g.page().lines.length,1,'打字和整句是同一行');
});

test('同一页点一下再出一句：上一句留在原位；翻页后上一页一个字不留',t=>{
 const g=live(t,UNSEEDED,{client});
 feed(g,`body=1 at=0 ${at}${row(3,64,484)} text=朝だ。`,`typing=2 at=0 ${at}${row(2,64,513)} text=空が`,`body=2 at=0 ${at}${row(3,64,513)} text=空が。`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['朝だ。','空が。']);
 feed(g,'cleared=2');assert.deepEqual(g.page().lines,[]);
 feed(g,`typing=3 at=0 ${at}${row(1,64,484)} text=夜`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['夜']);
});

/* 2026-12-24: the page stands again as soon as the hide is back, under new numbers (native/megulithook/selftest/reallivedraw.cpp) */
test('连按两次 Alt+H：同一页的两句当场都回到原位，读过的句子不再进一次历史',t=>{
 const g=live(t,UNSEEDED,{client}),texts=()=>g.page().lines.map(l=>l.text);
 feed(g,`body=1 at=0 ${at}${row(3,64,484)} text=朝だ。`);assert.deepEqual(B.before(g.hook,'朝だ。'),[]);
 g.hook.hidingWanted=false;feed(g,'restored=1');assert.deepEqual(texts(),[]);
 g.hook.hidingWanted=true;feed(g,`body=2 at=0 ${at}${row(3,64,484)} text=朝だ。`);assert.deepEqual(texts(),['朝だ。']);
 feed(g,`body=3 at=0 ${at}${row(3,64,513)} text=空が。`);assert.deepEqual(texts(),['朝だ。','空が。']);
 assert.deepEqual(B.before(g.hook,'空が。'),[]);
});

/* 2026-12-24: 「…　…　…ちょっ！？」 comes in four clicks. The same 「…」 again was taken for the last piece drawn again, so the sentence was three
   characters short of the page: it stood in the middle of the box and not where the game types it */
test('一句话分几次点击出完、几段一模一样：读到的整句和页面上的字一字不差，每一段只算一次',t=>{
 const g=live(t,UNSEEDED,{client}),h=g.hook,flat=s=>String(s||'').replace(/\s+/g,'');let now=1e6;h.now=()=>now;h.gamePid=()=>424243;
 const pieces=['「…','…','…','ちょっ！？　冷っ！？」'];let x=35,shown='';
 const say=text=>h.source({type:'hookSource',text,sourceCode:'410500:11d275:19fd84',sourceName:'RealLive'},'RealLive');
 pieces.forEach((text,i)=>{
  feed(g,`body=${i+1} at=0 ${at}${row([...text].length,x,473)} text=${text}`);x+=25*[...text].length;now+=2300;shown+=text;
  say(text);assert.equal(flat(h.state.hookSource),flat(shown),'第 '+(i+1)+' 次点击');
  if(i===1){say(text);assert.equal(flat(h.state.hookSource),flat(shown),'同一段重画一遍不再加');}
 });
 assert.equal(g.page().lines.map(l=>flat(l.text)).join(''),flat(h.state.hookSource));
});

test('中间丢了一条打字记录：不拼出错位的字',t=>{
 const g=live(t,UNSEEDED,{client});
 feed(g,`typing=1 at=0 ${at}${row(1,64,484)} text=朝`,`typing=1 at=2 ${at}${row(1,114,484)} text=。`);
 assert.deepEqual(g.page().lines.map(l=>l.text),['朝']);
});

test('桥转发的记录走到阅读层，没校准的游戏不走量好的那条路',async t=>{
 assert.deepEqual(await throughBridge(t,UNSEEDED,[P+`body=1 at=0 ${at}${row(2,64,484)} text=夜。`]),['夜。']);
});

test('签名：两个版本都认出消息窗的字段；差一个字节就不认，不藏不画',()=>{
 const fx=JSON.parse(fs.readFileSync(S.JSON_FILE,'utf8'));
 assert.deepEqual(Object.keys(fx.games),['wonderful-life','kichiku-megane']);
 for(const [name,g] of Object.entries(fx.games)){
  const segs=()=>g.segments.map(s=>({va:parseInt(s.va,16),code:Buffer.from(s.hex,'hex')})),r=S.find(segs());
  assert.deepEqual(S.describe(r),g.expect,name);
  for(const va of [r.composeAt,r.visibleAt]){const off=segs(),s=off.find(s=>va>=s.va&&va<s.va+s.code.length);s.code[va-s.va]^=1;assert.equal(S.find(off).ok,false,name);}
 }
 assert.equal(fs.readFileSync(S.HEADER,'utf8').replace(/\r\n/g,'\n'),S.header(fx).replace(/\r\n/g,'\n'));
});

test('AVG32（RealLive 之前的引擎）：从代码认出消息窗、打字和重画；差一个字节、换过代码页的版本都不认，不藏不画',()=>{
 const A=require('../tools/engine-sigs/avg32-body.cjs'),fx=JSON.parse(fs.readFileSync(A.JSON_FILE,'utf8'));
 assert.ok(Object.keys(fx.games).length);
 for(const [name,g] of Object.entries(fx.games)){
  assert.deepEqual(A.describe(A.find(A.image(g))),g.expect,name);
  for(const k of ['emit','put','draw','redraw']){const m=A.image(g);m.mem[g.expect.fields[k]-m.va]^=0x55;assert.equal(A.find(m).ok,false,name+' '+k);}
  const gbk=A.image(g),at=gbk.mem.indexOf(0xfc,g.expect.fields.put-gbk.va);gbk.mem[at]=0xfe;assert.equal(A.find(gbk).ok,false,name+' 的汉化版');
 }
 assert.equal(fs.readFileSync(A.HEADER,'utf8').replace(/\r\n/g,'\n'),A.header(fx).replace(/\r\n/g,'\n'));
});

/* 2026-12-24: the engine types the line a character at a time; read after the short wait it came as 「てい」「空が、目の」「た。」 */
test('逐字送出的文本流：等整句打完再读，没校准的才这样',t=>{
 assert.equal(live(t,UNSEEDED,{client}).hook.bridgeProfile().typedStream,true);
 const measured=Profiles.profileFor({engine:'reallive',exe:'RealLive.exe',exeSha256:'0075c027058b0c2f68d486e730fb5fe7948f979452518cc13d28b2b860364f9a'});
 assert.equal(live(t,measured,{client}).hook.bridgeProfile().typedStream,undefined);
});

/* 2026-12-24 RealLiveMax 1.6（RealLive 的最后一代）：每个字各有自己的小图，旧版的画字例程不在程序里，原文一直没藏、译文落在量出来的偏位上。
   引擎侧从窗口的字表读位置和正文（native/megulithook/RealliveMaxBody.h；记录和隐藏由 selftest/reallivemaxbody.cpp 断言），这一版的正文走自己的文本流 */
test('RealLiveMax：引擎侧认出这一版后，正文走它自己的文本流，旧的读字流每次重排都会重复一遍，不再选它；旧版本照旧',t=>{
 const ready=stream=>{const g=live(t,Profiles.profileFor({engine:'reallive',exe:'RealLiveMax.exe',layoutReady:'reallive'}),{client});
  g.hook.layoutFound=()=>{};g.hook.layoutNotNeeded=()=>{};const m=B.parse(P+'ready'+stream);assert.equal(m?.ready,true);
  B.ready(g.hook,'reallive',stream!=='');return g.hook.bridgeProfile();};
 const max=ready(' stream=own'),skip=new RegExp(max.autoSelectSkip.join('|'));
 assert.equal(max.bodyStream,'MeguLitBody');assert.equal(max.typedStream,undefined,'整句送出，不用等打字');
 assert.equal(skip.test('MeguLitBody'),false);assert.equal(skip.test('RealLive'),true);
 const old=ready('');
 assert.equal(old.bodyStream,'RealLive|avg3216d:1|avg3217d:1');assert.equal(old.typedStream,true);assert.ok(!(old.autoSelectSkip||[]).some(s=>new RegExp(s).test('RealLive')));
});

/* 2026-12-24 云端实测：回想翻到最后一页（就是当前句）时汉字没了，剩「いを　かべ、　を　す。」。引擎重排这一页要重新取汉字字形，通用字形隐藏把它们当成
   要藏的当前句给了空白，引擎存进缓存。桥这边由 HookBridge --self-test 的 SourceHideSelfTest 断言（引擎从源头不画的流，字形层一个字都不动） */
test('引擎侧认出这一版后，通用字形隐藏不再动当前句的字形；没认出的照旧',t=>{
 const sent=p=>live(t,p,{client}).hook.bridgeProfile().engineAlone;
 assert.equal(sent(Profiles.profileFor({engine:'reallive',exe:'RealLiveMax.exe',layoutReady:'reallive'})),true);
 assert.equal(sent(UNSEEDED),undefined);
 assert.equal(sent(Profiles.profileFor(AFTER)),undefined);
 assert.equal(sent(Profiles.profileFor({...AFTER,layoutReady:'reallive'})),true);
});

test('RealLiveMax：桥转发的 ready 记录走到同一条路，第一句就画在引擎报的位置',async t=>{
 assert.deepEqual(await throughBridge(t,UNSEEDED,[P+'ready stream=own',P+`body=1 at=0 ${at}${row(3,135,470)} text=夜だ。`]),['夜だ。']);
});

test('RealLiveMax 签名：认出窗口、字表、色表；任何一处差一个字节就不认，不藏不画',()=>{
 const A=require('../tools/engine-sigs/reallive-max-body.cjs'),fx=JSON.parse(fs.readFileSync(A.JSON_FILE,'utf8'));
 assert.ok(Object.keys(fx.games).length);
 for(const [name,g] of Object.entries(fx.games)){
  const whole=A.find(A.image(g));assert.deepEqual(A.describe(whole),g.expect,name);
  for(const [part,a] of Object.entries(whole.at)){const m=A.image(g);m.mem[a-g.va]^=1;assert.equal(A.find(m).ok,false,name+' '+part);}
 }
 assert.equal(fs.readFileSync(A.HEADER,'utf8').replace(/\r\n/g,'\n'),A.header(fx).replace(/\r\n/g,'\n'));
});
