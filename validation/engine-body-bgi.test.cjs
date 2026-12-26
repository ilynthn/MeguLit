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
 assert.equal(h.bridgeProfile().bodyStream,'EmbedBGI:1|MeguLitBody');
});

test('认出这一版以后，逐字的 BGI 钩子和走系统转码函数的字体名不再当台词；没认出之前照旧可选',()=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const skip=engineReady=>{const h=Object.create(HookNative.prototype);h.profile=Profiles.profileFor({engine:'bgi',exe:'BGI.exe',...(engineReady&&{layoutReady:'bgi'})});h.profileInput={};h.state={};return new RegExp((h.bridgeProfile().autoSelectSkip||['^$']).join('|'));};
 for(const name of ['BGI','MultiByteToWideChar','WideCharToMultiByte']){assert.equal(skip(true).test(name),true,name);assert.equal(skip(false).test(name),false,name);}
 for(const name of ['MeguLitBody','EmbedBGI'])assert.equal(skip(true).test(name),false,name);
});

/* 2026-12-24 一部没有种子的 BGI 游戏，回想里，当前句用到的字全是空白：字体层把它们抠掉，引擎又把空白字形留着用 */
test('认出这一版以后字体层不再抠字：引擎留着自己画过的字形，抠掉一次回想里就一直缺字',()=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const alone=input=>{const h=Object.create(HookNative.prototype);h.profile=Profiles.profileFor(input);h.profileInput={};h.state={};return h.bridgeProfile().engineAlone===true;};
 assert.equal(alone({engine:'bgi',exe:'BGI.exe',layoutReady:'bgi'}),true);
 assert.equal(alone({engine:'bgi',exe:'BGI.exe'}),false,'没认出之前照旧');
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

test('选项是图片、每项都带条件，选完又跳回同一组（素晴らしき日々 的教室选择）：清页后没有下一句就在画面上找剧本的选项，只画找到的',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const labels=['自分の教室へ','体育館へ','高島の教室へ','屋上へ'];
 const rows=['何かあったのかな？','教室に来てみたが、誰もいなかった……。'].map((text,index)=>({text,index,kind:'narration'}));
 const g=live(t,UNSEEDED),asked=[];g.hook.enabled=true;g.hook.locateChoices=(o,sure)=>asked.push([o,sure]);
 g.hook.scriptSync=new ScriptLineSync([{records:rows,choices:[{id:'room',after:0,options:labels.map(text=>({text,conditional:true}))}]}]);
 const line=n=>`body=${n} at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(9,100,80)} text=何かあったのかな？`;
 for(const said of rows){
  asked.length=0;g.hook.state.hookChoices=null;g.hook.scriptSync.observe(said.text);
  g.hook.pageEmptied();t.mock.timers.tick(1000);assert.deepEqual(asked,[[labels,false]],said.text);
 }
 g.hook.choiceBoxes({status:'miss',items:[],missed:labels,sw:1280,sh:960});t.mock.timers.tick(2100);assert.equal(asked.length,2,'还在淡入：再看一次');
 g.hook.choiceBoxes({status:'found',items:[labels[1],labels[2]].map((text,i)=>({text,x0:100,y0:200+i*100,x1:400,y1:240+i*100})),missed:[labels[0],labels[3]],sw:1280,sh:960});
 assert.deepEqual(g.hook.state.hookChoices.items.map(i=>i.text),[labels[1],labels[2]],'去过的不再给出，就不画');
 asked.length=0;g.hook.state.hookChoices=null;g.hook.pageEmptied();feed(g,line(1));t.mock.timers.tick(9000);assert.deepEqual(asked,[],'下一句马上来了就不找');
 g.hook.pageEmptied();feed(g,line(2).replace('body=','shown='));t.mock.timers.tick(9000);assert.deepEqual(asked,[],'游戏自己画的下一句也一样');
 g.hook.skipHeld(true);g.hook.pageEmptied();t.mock.timers.tick(9000);assert.deepEqual(asked,[],'快进中不看画面');
 g.hook.skipHeld(false);t.mock.timers.tick(1000);assert.deepEqual(asked,[[labels,false]],'快进停在选项上，松开就找');
});

/* 2026-12-24 一部没有种子的 BGI 游戏云端实测：上一句以「、」结尾，点一下引擎清了页，后半句自己占一页；两句被拼成一句，比页上的字长，注音和译文都没了 */
test('上一句以「、」结尾、引擎已经清页：新的一页只读新的一句；没清页接着往下写的照旧连成一句',async t=>{
 const a='両手をあげた。だが、',b='目も眩むような闇だった。',drawn=(n,y,text)=>`body=${n} at=0 canvas=1280,720 size=24 color=ffffffff pen=${row([...text].length,100,y)} text=${text}`;
 const wait=()=>new Promise(r=>setTimeout(r,1000)),said=async(...between)=>{const g=live(t,UNSEEDED);g.hook.enabled=true;feed(g,drawn(1,80,a));g.hook.deliverSource(a,'live');await wait();feed(g,...between);g.hook.deliverSource(b,'live');await wait();return g.events.map(m=>m.hookSource).filter(Boolean);};
 assert.deepEqual(await said('cleared=1',drawn(2,80,b)),[a,b]);
 assert.deepEqual(await said('cleared=1'),[a,b],'文字流比引擎的记录先到');
 assert.deepEqual(await said(drawn(2,120,b)),[a,a+b]);
});
test('快进停下时文字流丢了屏幕上那一句：按引擎记录补交，只交一次；文字流给过的不重复',async t=>{
 const g=live(t,UNSEEDED);g.hook.enabled=true;const said=()=>g.events.map(m=>m.hookSource).filter(Boolean),wait=()=>new Promise(r=>setTimeout(r,800));
 const drawn=(n,text)=>`shown=${n} at=0 canvas=1280,720 size=24 color=ffffffff pen=${row([...text].length,100,80)} text=${text}`;
 g.hook.skipHeld(true);feed(g,drawn(1,'なるほど……掲示板。'));g.hook.deliverSource('管理人は誰だろう。','live');await wait();
 assert.deepEqual(said(),['管理人は誰だろう。'],'还按着快进');
 g.hook.skipHeld(false);await wait();assert.deepEqual(said(),['管理人は誰だろう。','なるほど……掲示板。']);
 feed(g,'cleared=1',drawn(2,'次の行。'));g.hook.deliverSource('次の行。','live');await wait();
 assert.deepEqual(said().slice(2),['次の行。']);
 feed(g,'cleared=2',drawn(3,'消えた行。'),'cleared=3');await wait();assert.equal(said().length,3,'已经清掉的不补');
});

test('快进停下的那一句由游戏自己画：阅读层知道它在哪，译文跟在它下面，日文不重画；清页时一起收走',t=>{
 const g=live(t,UNSEEDED);
 feed(g,`shown=1 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(5,100,80)} text=なるほど。`);
 const l=g.page()?.lines;assert.equal(l?.length,1);assert.equal(l[0].text,'なるほど。');assert.ok(l[0].nativeCells.every(Boolean),'日文是游戏的');
 assert.deepEqual(l[0].rects[0].slice(0,2),[100,80]);
 feed(g,'cleared=1');assert.deepEqual(g.page().lines,[]);
});

test('快进停在选项前，松开键引擎把站着的那句收回来重报：在原位画日文，已经给出过的不再给一遍',async t=>{
 const g=live(t,UNSEEDED);g.hook.enabled=true;const said=()=>g.events.map(m=>m.hookSource).filter(Boolean),text='しかしまあ、しばらくは取らねばならない。';
 const drawn=kind=>`${kind}=7 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row([...text].length,100,80)} text=${text}`;
 g.hook.skipHeld(true);feed(g,drawn('shown'));g.hook.deliverSource(text,'live');
 g.hook.skipHeld(false);feed(g,drawn('body'));await new Promise(r=>setTimeout(r,800));
 const l=g.page()?.lines.filter(l=>l.text===text);assert.equal(l?.length,1);assert.ok(!l[0].nativeCells?.some(Boolean),'日文由阅读层画');assert.deepEqual(l[0].rects[0].slice(0,2),[100,80]);assert.deepEqual(said(),[text]);
});

test('快进松开时最后一句已经先给出来过：停下后照样查它后面的选项',t=>{
 const g=live(t,UNSEEDED);let asked=0;g.hook.choiceAfterPage=()=>asked++;
 const S={held:null,count:0,last:1};g.hook.emptiedAt=2;g.hook.state.hookSourcePreview=true;
 g.hook.flushSkipBurst(S,false);assert.equal(asked,1);
});

/* サクラノ詩 -櫻の森の上を舞う-（樱之诗）：一句之后约半秒，引擎不等点击就在同一页的下一行接上第二句（消息以 \x05 开头）。
   以前阅读层把第二句当成新的一句，第一句的注音和译文还没到就没人管了；再往前，第二句被写回成空白，两句都丢了位置（selftest/bgibody.cpp） */
test('同一页自动接上的后半句：和前半句读成一句，两行各在引擎报的位置、各用引擎的颜色；点过一下才来的仍是另一句',async t=>{
 const page=async(gap,a,b)=>{
  const g=live(t,UNSEEDED);g.hook.enabled=true;g.hook.pid=424243;g.hook.layoutNotNeeded('bgi');let now=1e6,n=0;g.hook.now=()=>now;
  const said=(y,x,text)=>{feed(g,`body=${++n} at=0 canvas=1280,720 size=42 color=ff000000 pen=${Array.from({length:[...text].length},(_,i)=>`${x+i*28},${y},28`).join(';')} text=${text}`);};
  const src=text=>g.hook.source({type:'hookSource',text,sourceCode:'HS-1C@43B350:BGI.exe',sourceName:'EmbedBGI'},'EmbedBGI');
  said(586,90,a);src(a);now+=gap;said(628,118,b);src('\x05'+b);await new Promise(r=>setTimeout(r,50));
  const colors=g.events.filter(m=>m.type==='hookCharRects'&&m.text).map(m=>m.color);
  return {read:g.events.map(m=>m.hookSource).filter(Boolean),rows:g.page().lines.map(l=>[l.text,...l.rects[0].slice(0,2)]),colors:[...new Set(colors)]};
 };
 for(const [a,b] of [['　彼は窓の外を見ている。','返事はなかった。'],['　桜の花が静かに散る中で、','ただ、それだけだった。']]){
  const rows=[[a,90,586],[b,118,628]];
  /* 100：机器慢的时候两条消息挤在一起到，不能当成快进扣下 */
  for(const gap of [500,100])assert.deepEqual(await page(gap,a,b),{read:[a,a+'\n'+b],rows,colors:['#000000']});
  const later=await page(5000,'　彼は窓の外を見ている。','返事はなかった。');
  assert.deepEqual(later.read,['　彼は窓の外を見ている。','返事はなかった。']);assert.equal(later.rows.length,2);
 }
});

test('剧本里有的前半句不带行首空格，接上后半句时也不带：开头不变，阅读层只接后半句',async t=>{
 const g=live(t,UNSEEDED),A='　桜の花が静かに散る中で、',HALF='木箱を見つめていた。';g.hook.enabled=true;g.hook.pid=424243;g.hook.layoutNotNeeded('bgi');
 const script=g.hook.originalTextFor.bind(g.hook);g.hook.originalTextFor=(text,...rest)=>text===A?A.trimStart():script(text,...rest);
 const src=text=>g.hook.source({type:'hookSource',text,sourceCode:'HS-1C@43B350:BGI.exe',sourceName:'EmbedBGI'},'EmbedBGI');
 feed(g,`body=1 at=0 canvas=1280,720 size=30 color=ff000000 pen=${row([...A].length,90,586)} text=${A}`);src(A);
 feed(g,`body=2 at=0 canvas=1280,720 size=30 color=ff000000 pen=${row([...HALF].length,118,628)} text=${HALF}`);src('\x05'+HALF);await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(g.events.map(m=>m.hookSource).filter(Boolean),[A.trimStart(),A.trimStart()+'\n'+HALF]);
});

/* 2026-12-25 穢翼のユースティア（秽翼的尤斯蒂娅），按住快进到选项再松开：最后交出去的是快进途中并在一起的几句，站着的那句只是它的末尾，
   当成已经读过，注音有了，译文一直不来，直到点了选项 */
test('快进停在一句上：交出去的是并在一起的几句时，站着的那句自己再作为台词交付一次',async t=>{
 const g=live(t,{...UNSEEDED,hide:{...UNSEEDED.hide}}),h=g.hook,line='しかしまあ、しばらくはこいつの機嫌は取らねばならない。',n=[...line].length;
 const read=()=>g.events.filter(e=>e.hookSource).map(e=>e.hookSource);
 h.skipKey=true;h.skipBurst={cap:null,settle:null,held:{text:'「それなら結構」アイリスは黙ったままだ。'+line,origin:'live',sequence:h.state.hookSequence},count:3,last:0};
 h.flushSkipBurst(h.skipBurst,true);assert.equal(read().length,1);
 h.skipHeld(false);
 feed(g,`body=9 at=0 canvas=1280,720 size=24 color=ffffffff pen=${row(16,140,520)} text=${line.slice(0,16)}`,`body=9 at=16 canvas=1280,720 size=24 color=ffffffff pen=${row(n-16,140,560)} text=${line.slice(16)}`);
 await new Promise(r=>setTimeout(r,1100));
 assert.equal(read().at(-1),line);assert.equal(read().length,2);
});

/* 2026-12-26 云端一部没校准的 BGI：「これが──」单独占一页，文字流没给，只有游戏的画字调用见过它。它被当成下一句前面的名字，
   两次补交都丢了，阅读层一直画着上一句 */
test('单独一页的短句「これが──」只从画字调用见过：照样作为台词给出来，不当成说话人；名字牌还是名字',async t=>{
 const g=live(t,UNSEEDED),h=g.hook,A='内に凝縮された力を体中から噴き上げた。',B='これが──';h.enabled=true;
 const src=text=>h.source({type:'hookSource',text,sourceCode:'HS-1C@43B350:BGI.exe',sourceName:'EmbedBGI'},'EmbedBGI');
 feed(g,`body=1 at=0 canvas=800,600 size=24 color=ffffffff pen=${row([...A].length,100,480)} text=${A}`);src(A);
 feed(g,'cleared=1',`body=2 at=0 canvas=800,600 size=24 color=ffffffff pen=${row([...B].length,100,480)} text=${B}`);
 h.auxNames=[{text:B,at:h.now(),late:false}];
 await new Promise(r=>setTimeout(r,1500));
 assert.equal(h.state.hookSource,B);assert.notEqual(h.state.hookSpeaker,B);assert.ok(!h.knownSpeakers?.has(B));
 /* 画在名字牌上的名字，正文里没有它：还是名字 */
 h.auxNames=[{text:'少女',at:h.now(),late:false}];h.deliverSource('少女','live');
 assert.equal(h.state.hookSource,B);assert.ok(h.knownSpeakers.has('少女'));
});
