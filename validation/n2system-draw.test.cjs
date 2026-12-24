// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 Nitroplus N2System (装甲悪鬼村正（装甲恶鬼村正）): a game no seed knows showed its vertical page through the
   generic text hooks, one glyph call at a time, with no place for any character. Now the engine's own text blocks are read
   (native/megulithook/N2Text.h): the block's sprite quad and each paragraph's cells in the block's image, put on the screen here
   (core/n2system-draw.cjs). This test replays the observer's records without the game and pins:
   - the key: off in the kernel, advised only for a game whose folder holds nss.npa and that nobody calibrated;
   - the control file tokens, and the hide following the reader's hiding;
   - a vertical page: columns right to left, one box a character, punctuation, the two-in-one cell, ruby, the page cleared;
   - a horizontal block through the same arithmetic;
   - a block without a click wait (a choice's option, a caption of the save screen): no sentence, never hidden; the option gets its
     translation beside it. A block that waits for the click is dialogue, logged by the engine or not;
   - whether dialogue is on the screen at all, said to the reader (the backlog, a menu, the text window erased by the player), and
     what the picture looks like not asked then;
   - where the game's text is left out of the picture: only where MeguLit draws in its place, and not while the player skips;
   - a block the script stopped (the backlog or a menu in front of it): off the page until it goes on;
   - a game whose automatic calibration was made before the observer: the same places, one hide;
   - who supplies the sentence: the observer once it is on, the generic hooks before that and in a build it does not know. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const D=require('../core/n2system-draw.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs'),TP=require('../core/text-paths.cjs');
const P='ToMe_DRAWRUN engine=n2system ';
const sjis=s=>[...s].map(c=>{
 const pair={'　':'8140','自':'8ea9','分':'95aa','善':'9150','悪':'88ab','。':'8142','、':'8141','「':'8175','」':'8176','は':'82cd','じ':'82b6','ぶ':'82d4','ん':'82f1','あ':'82a0','い':'82a2'}[c];
 return pair?'00'+pair:'0000'+c.charCodeAt(0).toString(16).padStart(2,'0');
}).join('');
/* a block of w x h image pixels turned a quarter (the engine's Rotate 90) with its origin at (x,y): image (u,v) -> screen (x-v, y+u) */
const quarter=(id,x,y,w,h,a=1,{log=1,run=1,talk=log}={})=>`xf id=${id} v=1 a=${a} log=${log} talk=${talk} run=${run} img=${w}x${h} pos=${x},${y} scr=1024x576 q=${[x,y,x,y+w,x-h,y+w,x-h,y].join(',')}`;
const flat=(id,x,y,w,h)=>`xf id=${id} v=0 a=1 log=1 talk=1 run=1 img=${w}x${h} pos=${x},${y} scr=1280x720 q=${[x,y,x+w,y,x+w,y+h,x,y+h].join(',')}`;
const cells=(n,x0,y,pitch=20,size=20)=>Array.from({length:n},(_,i)=>[x0+i*pitch,y,pitch,size].join(',')).join(';');
function hook(profile={draw:{n2systemText:true}}){
 const out={chars:[],sources:[],looks:[],syncs:0,windows:[]};
 const h={profile,gamePid:()=>7,charRects:l=>out.chars.push(TP.parseChars(l)),emitSource:(text,origin,engine,line)=>out.sources.push({text,origin,engine,line}),
  drawSync(){out.syncs++;},reapplyConfig(){},trace(){},emit:m=>m.type==='lineStyleSample'?out.looks.push([m,out.sources.length]):out.windows.push([m.type,m.engine,m.visible,m.settled])};
 return {h,out,feed:(...lines)=>{for(const l of lines)D.receive(h,P+l);}};
}
function folder(t,...names){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'n2system-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const n of names)fs.writeFileSync(path.join(dir,n),'');
 return dir;
}

test('配置键默认关，只有带 nss.npa 且没人校准过的游戏由引擎层建议打开',t=>{
 assert.equal(Profiles.get(Profiles.profileFor({}),'draw.n2systemText',null),false);
 const n2=folder(t,'nss.npa','system.npa','Game.exe'),pak=folder(t,'sound.pak','system.dll','Game.exe');
 const on=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2});
 assert.match(on.layers,/engine-uncalibrated/);assert.equal(on.draw.n2systemText,true);assert.equal(on.draw.ownFill,true);assert.equal(on.page.engineRows,true);
 /* the folder is found from the program's path too */
 assert.equal(Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe')}).draw.n2systemText,true);
 for(const input of [{engine:'Nitroplus (NPA)',exe:path.join(pak,'Game.exe'),folder:pak},{engine:'Nitroplus (NPA)',exe:'Game.exe'},{engine:'nitropak',exe:path.join(pak,'Game.exe'),folder:pak}]){
  const off=Profiles.profileFor(input);
  assert.equal(off.draw.n2systemText,false);assert.equal(off.page.engineRows,false);
 }
 /* somebody's diff for this game ends the advice, as for every engine */
 const calibrated=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2,official:{placement:{lineOffsetY:0}}});
 assert.doesNotMatch(calibrated.layers,/engine-uncalibrated/);assert.equal(calibrated.draw.n2systemText,false);
 /* an engine file with plain advice still gives it */
 assert.match(Profiles.profileFor({engine:'kirikiri',exe:'a.exe'}).layers,/engine-uncalibrated/);
});

test('控制文件：打开时写 n2systemText=1，阅读层在隐藏时再加 n2systemHide=1；别的游戏不带这两个词',t=>{
 const n2=folder(t,'nss.npa','Game.exe');
 const profile=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2});
 const writes=[],transport={write(cfg,entries){writes.push(ED.krkrControlText(cfg,entries));},stop(){}};
 const draw=new ED.EngineDraw({profile,transport});
 assert.equal(draw.active,true);
 assert.match(writes.at(-1),/^#cfg[^\n]* n2systemText=1(?! n2systemHide)/);
 /* learning mode switched on again while the game runs: the observer sees another session and tells it the page that stands there */
 const session=/ n2systemReader=(\d{1,5}) n2systemText=1/;
 assert.match(writes.at(-1),session);
 draw.setHiding(true);assert.doesNotMatch(writes.at(-1),/n2systemHide/,'MeguLit draws elsewhere: the game keeps its text');
 draw.setHiding(true,false,true);assert.match(writes.at(-1),/^#cfg[^\n]* n2systemText=1 n2systemHide=1/);
 draw.setHiding(false);assert.doesNotMatch(writes.at(-1),/n2systemHide/);
 const other=[];new ED.EngineDraw({profile:Profiles.profileFor({engine:'Nitroplus (NPA)',exe:'Game.exe'}),transport:{write(cfg,e){other.push(ED.krkrControlText(cfg,e));},stop(){}},hiding:true,textPlaced:true});
 assert.doesNotMatch(other.join('\n'),/n2system/);
});

test('竖排页：一段一句，列从右到左，每个字一个格，行首空格不算，标点和注音都在',()=>{
 const {h,out,feed}=hook();
 feed('on: reveal=87510 draw=15da0 clear=87fd0 destroy=87400');
 assert.equal(h.n2system.on,true);assert.equal(out.syncs,1);
 /* 550 x 150 block at (575,55): the first row of the image is the rightmost column */
 feed(quarter(1,575,55,550,150),
  `par id=1 line=1 at=0 n=6 hid=1 cells=${cells(6,0,0)} raw=${sjis('　自分は')}00817521003f`,
  'ruby id=1 line=1 at=1 n=2 raw='+sjis('じぶん'),
  'end id=1 line=1');
 assert.equal(out.chars.length,1);
 const a=out.chars[0];
 assert.equal(a.engine,'n2system');assert.equal(a.line,1);assert.equal(a.hidden,true);assert.equal(a.vertical,true);
 assert.equal(a.text,'自分は「!?');assert.deepEqual([a.sw,a.sh],[1024,576]);
 /* the column is 20 wide at x 555..575; the characters go down from y 75 (the indent took the first cell) */
 assert.deepEqual(a.rects.slice(0,4),[[555,75,20,20],[555,95,20,20],[555,115,20,20],[555,135,20,20]]);
 /* two single-byte characters the engine sets in one cell stand side by side in it */
 assert.deepEqual(a.rects.slice(4),[[555,155,10,20],[565,155,10,20]]);
 assert.deepEqual(a.ruby,[[0,2,'じぶん']]);
 assert.deepEqual(out.sources,[{text:'自分は「!?',origin:'live','engine':'n2system',line:1}]);
 /* the next paragraph on the page: the second row of the image is the column to the left */
 feed(`par id=1 line=2 at=0 n=3 hid=1 cells=${cells(3,0,29)} raw=${sjis('善悪。')}`,'end id=1 line=2');
 const b=out.chars[1];
 assert.equal(b.text,'善悪。');assert.deepEqual(b.rects,[[526,55,20,20],[526,75,20,20],[526,95,20,20]]);
 assert.ok(Math.max(...b.rects.map(r=>r[0]+r[2]))<=Math.min(...a.rects.map(r=>r[0])),'left of the first column');
 assert.equal(h.n2system.shown,2);
 /* the engine wiped the block: both lines leave the page */
 feed('clear id=1');
 assert.deepEqual(out.chars.slice(2).map(c=>[c.line,c.rects.length,c.text]),[[1,0,''],[2,0,'']]);
 assert.equal(h.n2system.shown,0);assert.equal(out.sources.length,2);
});

test('长段分片到齐才出字；显示开关切换时同一句只换隐藏状态，不当成新句',()=>{
 const {out,feed}=hook();
 const text='あい'.repeat(10),raw=sjis(text);
 feed(quarter(3,575,55,550,150),
  `par id=3 line=9 at=0 n=20 hid=1 cells=${cells(12,0,0)} raw=${raw.slice(0,72)}`);
 assert.equal(out.chars.length,0);
 feed(`par id=3 line=9 at=12 n=20 hid=1 cells=${cells(8,240,0)} raw=${raw.slice(72)}`);
 assert.equal(out.chars.length,0,'not before the paragraph is complete');
 feed('end id=3 line=9');
 assert.equal(out.chars[0].text,text);assert.equal(out.chars[0].rects.length,20);assert.deepEqual(out.chars[0].rects[19],[555,435,20,20]);
 /* Alt+H: the observer reports the paragraph again, shown by the game now */
 feed(`par id=3 line=9 at=0 n=20 hid=0 cells=${cells(12,0,0)} raw=${raw.slice(0,72)}`,`par id=3 line=9 at=12 n=20 hid=0 cells=${cells(8,240,0)} raw=${raw.slice(72)}`,'end id=3 line=9');
 assert.equal(out.chars.at(-1).hidden,false);assert.equal(out.chars.at(-1).text,text);
 assert.equal(out.sources.length,1,'one sentence');
 const told=out.chars.length;
 /* a piece out of order, a broken cell list and a line of another engine are not taken */
 feed(`par id=3 line=10 at=12 n=20 hid=1 cells=${cells(8,240,0)} raw=${raw.slice(72)}`,'end id=3 line=10',
  `par id=3 line=11 at=0 n=2 hid=1 cells=0,0,20;20,0,20,20 raw=${sjis('あい')}`,'end id=3 line=11');
 assert.equal(out.chars.length,told);
});

test('文字块不在画面上时不显示；块移动后字跟着走；块释放后清掉',()=>{
 const {h,out,feed}=hook();
 feed(quarter(1,575,134,550,150),`par id=1 line=4 at=0 n=2 hid=1 cells=${cells(2,0,0)} raw=${sjis('自分')}`,'end id=1 line=4');
 assert.deepEqual(out.chars[0].rects,[[555,134,20,20],[555,154,20,20]]);
 /* the script hid the block (alpha 0): nothing of it is on the screen */
 feed(quarter(1,575,134,550,150,0));
 assert.deepEqual([out.chars[1].line,out.chars[1].rects.length],[4,0]);assert.equal(h.n2system.shown,0);
 /* shown again 79 px higher */
 feed(quarter(1,575,55,550,150));
 assert.deepEqual(out.chars[2].rects,[[555,55,20,20],[555,75,20,20]]);
 feed('gone id=1');
 assert.deepEqual([out.chars[3].line,out.chars[3].rects.length],[out.chars[2].line,0]);
 assert.equal(h.n2system.blocks.size,0);assert.equal(out.sources.length,1);
});

test('字的样子由引擎说：颜色和字下面垫的几份都来自脚本设的字体，比正文先到；没开键或旧观察器不报',()=>{
 const par=(id,line)=>[`par id=${id} line=${line} at=0 n=2 hid=1 cells=${cells(2,0,10)} raw=${sjis('善悪')}`];
 const look=(sides,on=true)=>{const {out,feed}=hook({draw:{n2systemText:true,ownFill:on}});feed(quarter(1,575,55,504,127),...par(1,1),...(sides===null?[]:[`look id=1 line=1 sides=${sides} fill=fff0e0 side=222222`]),'end id=1 line=1');return out;};
 const right=look('0110');
 assert.deepEqual(right.looks,[[{type:'lineStyleSample',text:'善悪',origin:'draw-n2system',style:{fill:'#fff0e0',alpha:1,own:true,copies:{color:'#222222',at:[[.1,0],[0,.1],[.1,.1]]}}},0]],'RIGHTDOWN: right, down, the corner; 2 px of a 20 px font');
 assert.equal(right.sources.length,1);
 assert.equal(look('1111').looks[0][0].style.copies.at.length,8,'all sides: an outline');
 assert.deepEqual(look('0000').looks[0][0].style.copies.at,[],'bare glyphs');
 for(const out of [look(null),look('0110',false)]){assert.equal(out.looks.length,0);assert.equal(out.sources.length,1);}
});

/* 2026-12-24: the pairs were kept as [start, length, reading]; two of them in one line stopped the tokenizer, and the line had no reading at all */
test('脚本给的注音交给分词的是「词、读音」，一行有两处也照样有注音',()=>{
 const {h,feed}=hook();
 feed(quarter(1,575,55,504,127),`par id=1 line=1 at=0 n=6 hid=1 cells=${cells(6,0,10)} raw=${sjis('自分は善悪。')}`,
  'ruby id=1 line=1 at=0 n=2 raw='+sjis('じぶん'),'ruby id=1 line=1 at=3 n=2 raw='+sjis('ぶん'),'end id=1 line=1');
 const line=h.sourceRuby.get('自分は善悪。');
 assert.deepEqual(line,[['自分','じぶん',0],['善悪','ぶん',3]]);
 assert.deepEqual(require('../core/game-reading.cjs').readingsIn('自分は善悪。',{line}),[['自分','じぶん','line'],['善悪','ぶん','line']]);
});

test('横排文字块走同一套换算',()=>{
 const {out,feed}=hook();
 feed(flat(2,100,500,800,120),`par id=2 line=5 at=0 n=4 hid=1 cells=0,0,24,24;24,0,24,24;48,0,12,24;60,0,24,24 raw=${sjis('自分a。')}`,'end id=2 line=5');
 const a=out.chars[0];
 assert.equal(a.vertical,undefined);assert.equal(a.text,'自分a。');assert.deepEqual([a.sw,a.sh],[1280,720]);
 assert.deepEqual(a.rects,[[100,500,24,24],[124,500,24,24],[148,500,12,24],[160,500,24,24]]);
});

test('没开键的游戏不理这些记录；观察器报 off 后交还给通用路径',()=>{
 const off=hook({draw:{n2systemText:false}});
 off.feed('on: reveal=1',quarter(1,575,55,550,150));
 assert.equal(off.h.n2system,undefined);assert.equal(off.out.syncs,0);
 const {h,out,feed}=hook();
 feed(quarter(1,575,55,550,150),`par id=1 line=1 at=0 n=2 hid=1 cells=${cells(2,0,0)} raw=${sjis('自分')}`,'end id=1 line=1');
 assert.equal(h.n2system.on,true,'a record of a running observer is as good as its first word');
 feed('off: no typewriter routine');
 assert.equal(h.n2system.on,false);assert.equal(h.n2system.shown,0);assert.equal(out.chars.at(-1).rects.length,0);assert.equal(out.syncs,2);
});

test('选项：引擎不写进回想的文字块不当台词、不隐藏，按项报给界面文字，竖排的译文放在旁边；选完撤掉',()=>{
 const {out,feed}=hook(),tracker=new ED.UiTracker({defer:f=>f()}),ui=[];
 const flush=()=>{for(const c of out.chars.splice(0)){assert.equal(ED.routeOf(c),'ui');assert.equal(c.hidden,false);ui.push(...tracker.feed(c,g=>ui.push(...g)));}};
 const option=(id,x,line,text)=>[quarter(id,x,90,40,20,1,{log:0}),`par id=${id} line=${line} at=0 n=2 hid=0 cells=${cells(2,0,0)} raw=${sjis(text)}`,`end id=${id} line=${line}`];
 feed(...option(5,600,20,'自分'),...option(6,500,21,'善悪'));flush();
 assert.equal(out.sources.length,0,'an option is not a sentence');
 assert.deepEqual(ui.map(m=>[m.visible,m.role,m.text,m.originalHidden,m.rows]),[
  [true,'choice','自分',undefined,[{text:'自分',x:580,y:90,w:20,h:40,vertical:true}]],
  [true,'choice','善悪',undefined,[{text:'善悪',x:480,y:90,w:20,h:40,vertical:true}]]]);
 /* the same place again says nothing new; the options go with their blocks */
 feed(quarter(5,600,90,40,20,1,{log:0}));assert.equal(out.chars.length,0);
 const ids=ui.splice(0).map(m=>m.id);
 feed('gone id=5','gone id=6');flush();
 assert.deepEqual(ui.map(m=>[m.id,m.visible]),ids.map(id=>[id,false]));
});

test('选项出来时台词已经清掉，阅读层照样显示（译文不跟着台词消失）；选完才离开',async()=>{
 const {Immersion}=require('../core/immersion.cjs'),shown=[];
 const im=new Immersion(m=>shown.push(m));im.configure({immersion:true,dialogDetection:'marker'});
 const {h,feed}=hook();h.state={};
 h.emit=m=>{if(m.type==='hookDialog')im.engine(m.visible,m.engine,m.settled);};
 /* services/reader.cjs: options on the screen keep the reader */
 h.notify=m=>{h.state={...h.state,...m};if('hookPlacedChoices' in m)im.choices(m.hookPlacedChoices);};
 feed(quarter(1,575,55,550,150),`par id=1 line=1 at=0 n=2 hid=1 cells=${cells(2,0,0)} raw=${sjis('自分')}`,'end id=1 line=1');
 im.source('自分','n2system','live');assert.equal(im.visible,true);
 feed('clear id=1');await new Promise(r=>setTimeout(r,400));
 assert.equal(im.visible,false,'nothing on the screen: the reader is away');
 feed(quarter(5,600,90,40,20,1,{log:0}),`par id=5 line=20 at=0 n=2 hid=0 cells=${cells(2,0,0)} raw=${sjis('善悪')}`,'end id=5 line=20');
 assert.equal(im.visible,true);assert.equal(shown.at(-1).choiceOnly,true,'shown for the option, without a dialogue line');
 feed('gone id=5');
 assert.equal(h.state.hookPlacedChoices,false);
});

/* 2026-12-25 (CHAOS;HEAD（混沌之脑）): a chat log of the picture is text of the screen like an option, and it stands for minutes. The lines spoken
   meanwhile were hidden by the game and hidden by the reader as "the old line of a text window that is gone": an empty box */
test('画面上留着选项类的文字时，台词又出来：阅读层照样画这句台词',()=>{
 const {Immersion}=require('../core/immersion.cjs'),shown=[];
 const im=new Immersion(m=>shown.push(m));im.configure({immersion:true,dialogDetection:'marker'});
 im.engine(true,'n2system',true);im.choices(true);im.engine(false,'n2system',true);
 assert.equal(shown.at(-1).choiceOnly,true,'the game emptied its text window: only the screen text');
 im.engine(true,'n2system',true);
 assert.deepEqual([shown.at(-1).dialogVisible,shown.at(-1).choiceOnly],[true,false],'a line is spoken: it is drawn beside it');
 im.engine(false,'n2system',true);assert.equal(shown.at(-1).choiceOnly,true);
 im.choices(false);assert.equal(shown.at(-1).choiceOnly,false);
});

test('换到全屏：停着的这页按新的画面重排（四周黑边不算），不等下一句',t=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs');
 const n2=folder(t,'nss.npa','Game.exe'),sent=[],p=new OverlayPlacement({send:m=>sent.push(m)});p.wanted=()=>true;
 p.profile=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2});
 const size=(w,h)=>p.configure({hookProfile:'embed',hookHide:true},{bound:true,clientWidth:w,clientHeight:h});size(1024,576);
 const k=hook(p.profile);k.h.charRects=l=>p.hook(TP.parseChars(l));
 k.feed(quarter(1,575,55,550,150),`par id=1 line=1 at=0 n=2 hid=1 cells=${cells(2,0,0)} raw=${sjis('自分')}`,'end id=1 line=1');
 const page=()=>sent.filter(m=>m.type==='textPlacePage'&&m.lines).at(-1),before=page().lines[0].rects;
 size(1024,768);
 assert.deepEqual(page().client,[1024,768]);assert.equal(page().lines[0].vertical,true);
 assert.deepEqual(page().lines[0].rects,before.map(([x,y,w,h])=>[x,y+96,w,h]));
});

/* the reader's side of a run: the observer's records through HookNative's record and the placement, as the game would send them */
function screen(profile){
 const {OverlayPlacement}=require('../core/overlay-placement.cjs');
 const sent=[],p=new OverlayPlacement({send:m=>sent.push(m)});p.wanted=()=>true;p.profile=profile;
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,clientWidth:1024,clientHeight:576});
 const k=hook(profile);k.h.charRects=l=>p.hook(TP.parseChars(l));
 return {...k,sent,page:()=>sent.filter(m=>m.type==='textPlacePage').at(-1)};
}
const PAGE=[quarter(1,575,55,550,150),
 `par id=1 line=1 at=0 n=3 hid=1 cells=${cells(3,0,0)} raw=${sjis('善悪。')}`,'end id=1 line=1',
 `par id=1 line=2 at=0 n=2 hid=1 cells=${cells(2,0,29)} raw=${sjis('自分')}`,'end id=1 line=2'];

test('打开回想或菜单时脚本停住文字块：这一页撤下，回来后原位再出，反复几次都一样，不当成新句',t=>{
 const n2=folder(t,'nss.npa','Game.exe');
 const {out,feed,page}=screen(Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2}));
 feed(...PAGE);
 const up=page().lines;assert.deepEqual(up.map(l=>l.text),['善悪。','自分']);
 for(let i=0;i<3;i++){
  feed(quarter(1,575,55,550,150,1,{run:0}));assert.deepEqual(page().lines,[],'stopped '+i);
  feed(quarter(1,575,55,550,150));assert.deepEqual(page().lines.map(({id,...l})=>l),up.map(({id,...l})=>l),'again '+i);
 }
 assert.equal(out.sources.length,2);
});

test('升级前自动校准过的游戏：拿到观察器后字的位置和没校准过的一样，只有观察器一处隐藏',t=>{
 const n2=folder(t,'nss.npa','Game.exe'),input={engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2};
 /* what the first-play calibration measured on the generic glyph route */
 const auto={placement:{lineOffsetY:7},calibrate:{positionSource:'glyph',hideMethod:'hide'}};
 const old=Profiles.profileFor({...input,auto}),fresh=Profiles.profileFor(input);
 assert.equal(old.layers,'core+engine+engine-uncalibrated+auto');assert.equal(old.placement.lineOffsetY,7);
 const a=screen(old),b=screen(fresh);
 a.feed(...PAGE);b.feed(...PAGE);
 assert.deepEqual(a.page().lines.map(l=>l.rects[0]),[[555,55,20,20],[526,55,20,20]]);
 assert.deepEqual(a.sent,b.sent,'the reader gets the same page: nothing blank, nothing moved');
 /* one hide: the observer's. The bridge keeps the generic streams out, so none of them is chosen to be blanked as well */
 const {HookNative}=require('../core/hook-native.cjs');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'n2-auto-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const h=new HookNative(tmp,()=>{});clearInterval(h.timer);Object.assign(h,{pid:42,process:null,send(){},trace(){}});h.gamePid=()=>42;h.profile=old;
 h.n2system={pid:42,on:true,blocks:new Map(),shown:0};
 assert.equal(h.bridgeProfile().textTarget,'nitroplus');
 const sources=[];h.notify=m=>{if(m.hookSource)sources.push(m.hookSource);};
 h.emitSource('自分',"live",'',3);assert.deepEqual(sources,[],'the generic stream does not bring the sentence a second time');
});

test('不认识的版本：观察器报 off 后整套建议撤回，页面和注音的键回到原行为',t=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'n2-off-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const n2=folder(t,'nss.npa','Game.exe'),input={engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2};
 const h=new HookNative(tmp,()=>{});clearInterval(h.timer);Object.assign(h,{pid:42,process:null,send(){},trace(){},drawSync(){}});h.gamePid=()=>42;
 h.setProfile(Profiles.profileFor(input),input,'42|');
 const keys=['draw.n2systemText','draw.placedRubyFit','page.engineRows','page.rowContinues','page.engineRowsFit','page.oldLineRuby'],now=()=>keys.map(k=>Profiles.get(h.profile,k,null));
 assert.deepEqual(now(),keys.map(()=>true));
 D.receive(h,P+'off: no typewriter routine');
 const kernel=Profiles.profileFor({});
 assert.deepEqual(now(),keys.map(k=>Profiles.get(kernel,k,null)));
 /* what every uncalibrated game gets (core/profiles/uncalibrated.cjs) stays: the run goes on as such a game */
 assert.match(h.profile.layers,/engine-uncalibrated/);assert.equal(Profiles.get(h.profile,'source.drawnOnly',null),true);
 /* a profile made again later in the same run (the self-check with its layers) keeps it so; another run of the game asks again */
 h.setProfile(Profiles.profileFor(input),input,'42|');assert.equal(Profiles.get(h.profile,'page.engineRows',null),false);
 h.setProfile(Profiles.profileFor(input),input,'43|');assert.equal(Profiles.get(h.profile,'page.engineRows',null),true);
});

test('句子归属：观察器开着时正文只来自它，没开或没找到例程时通用钩子照旧',t=>{
 const {HookNative}=require('../core/hook-native.cjs');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'n2-own-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const n2=folder(t,'nss.npa','Game.exe');
 const h=new HookNative(tmp,()=>{});clearInterval(h.timer);
 Object.assign(h,{pid:42,started:'',drawPid:42,process:null,send(){},trace(){}});
 h.profile=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2});
 h.gamePid=()=>42;
 assert.equal(h.n2systemOwnsText,false);assert.equal(h.engineOwnsText,false);assert.notEqual(h.bridgeProfile().textTarget,'nitroplus');
 h.n2system={pid:42,on:true,blocks:new Map(),shown:0};
 assert.equal(h.n2systemOwnsText,true);assert.equal(h.bridgeProfile().textTarget,'nitroplus');
 /* another process, or the key off: not its text */
 h.n2system.pid=41;assert.equal(h.n2systemOwnsText,false);h.n2system.pid=42;
 h.profile=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:'Game.exe'});
 assert.equal(h.n2systemOwnsText,false);
});

test('ToMe_CHARS 的竖排标记往返不变，没有标记的行和以前一样',()=>{
 const line=TP.formatChars({engine:'n2system',line:3,hidden:true,sw:1024,sh:576,rects:[[555,55,20,20],[555,75,20,20]],text:'自分',vertical:true,ruby:[[0,2,'じぶん']]});
 assert.match(line,/ dir=v text=自分$/);
 const back=TP.parseChars(line);
 assert.equal(back.vertical,true);assert.deepEqual(back.rects,[[555,55,20,20],[555,75,20,20]]);assert.deepEqual(back.ruby,[[0,2,'じぶん']]);
 const plain=TP.formatChars({engine:'krkr',line:3,hidden:true,sw:1024,sh:576,rects:[[10,10,20,20]],text:'自'});
 assert.doesNotMatch(plain,/dir=/);assert.equal(TP.parseChars(plain).vertical,undefined);assert.equal(TP.parseChars(plain).text,'自');
 /* the font size field and the direction field stand side by side and both come back */
 const both=TP.parseChars(TP.formatChars({engine:'n2system',line:4,hidden:false,sw:1024,sh:576,rects:[[555,55,20,20]],text:'自',vertical:true,em:20}));
 assert.equal(both.vertical,true);assert.equal(both.em,20);assert.equal(both.text,'自');
});

test('竖排页的归并：往左接的新段留在同一页并带竖排标记，回到右边起头的段另起一页',t=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs');
 const n2=folder(t,'nss.npa','Game.exe');
 const sent=[],p=new OverlayPlacement({send:m=>sent.push(m)});p.wanted=()=>true;
 p.profile=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2});
 p.configure({hookProfile:'embed',hookHide:true},{bound:true,clientWidth:1024,clientHeight:576});
 const column=(line,x,text)=>({type:'hookCharRects',engine:'n2system',line,hidden:true,text,sw:1024,sh:576,vertical:true,rects:[...text].map((_,i)=>[x,55+i*20,20,20])});
 const page=()=>sent.filter(m=>m.type==='textPlacePage').at(-1);
 p.hook(column(1,555,'自分は'));p.hook(column(2,526,'善悪。'));p.hook(column(3,497,'あい'));
 assert.deepEqual(page().lines.map(l=>[l.id,l.text,l.vertical]),[['n2system:1','自分は',true],['n2system:2','善悪。',true],['n2system:3','あい',true]]);
 assert.deepEqual(page().lines[1].rects[0],[526,55,20,20]);
 /* the engine turned the page without a word: the next paragraph starts at the right again */
 p.hook(column(4,555,'あいあい'));
 assert.deepEqual(page().lines.map(l=>l.id),['n2system:4']);
 /* a line the game cleared leaves the page */
 p.hook({type:'hookCharRects',engine:'n2system',line:4,hidden:false,text:'',sw:1024,sh:576,rects:[]});
 assert.deepEqual(page().lines,[]);
});

test('不写进回想的正文照样是台词：有点击等待就读、就藏；没有点击等待的存档界面文字不碰',()=>{
 const {out,feed}=hook();
 feed(quarter(1,575,55,550,150,1,{log:0,talk:1}),`par id=1 line=1 at=0 n=2 hid=1 cells=${cells(2,0,0)} raw=${sjis('自分')}`,'end id=1 line=1');
 assert.deepEqual(out.sources.map(s=>s.text),['自分']);assert.equal(out.chars.at(-1).hidden,true);assert.equal(out.chars.at(-1).role,undefined);
 out.chars.length=0;
 feed(quarter(2,300,55,40,20,1,{log:1,talk:0}),`par id=2 line=2 at=0 n=2 hid=0 cells=${cells(2,0,0)} raw=${sjis('善悪')}`,'end id=2 line=2','gone id=2');
 assert.equal(out.sources.length,1);assert.deepEqual(out.chars,[],'a caption of the save screen is neither a sentence nor an option');
});

test('一屏几百个界面文字块：正文那一块还在，换页时照样撤下',()=>{
 const {h,out,feed}=hook();
 feed(...PAGE);
 for(let i=0;i<600;i++)feed(quarter(100+i,300,55,40,20,1,{log:1,talk:0}));
 out.chars.length=0;feed('clear id=1');
 assert.deepEqual(out.chars.map(c=>[c.line,c.text]),[[1,''],[2,'']]);assert.equal(h.n2system.shown,0);
});

test('画面上有没有台词由引擎说：回想、菜单、空格擦掉对话框时阅读层离开，回来时跟着回来，不看画面猜',t=>{
 t.mock.timers.enable({apis:['setTimeout','Date']});
 const {Immersion}=require('../core/immersion.cjs'),{GalNative}=require('../core/gal-native.cjs');
 const {h,out,feed}=hook(),shown=[],im=new Immersion(m=>shown.push(m.dialogVisible),()=>Date.now());
 im.configure({immersion:true,dialogDetection:'marker'});im.contextActive=true;
 const emit=h.emit,source=h.emitSource;
 h.emit=m=>{emit(m);im.engine(m.visible,m.engine,m.settled);};
 h.emitSource=(...a)=>{source(...a);im.source(a[0],a[2],a[1]);};
 const run=ms=>{for(let i=0;i<ms;i+=50){t.mock.timers.tick(50);im.tick();}};
 feed(...PAGE);run(100);assert.equal(im.visible,true);
 /* the next page comes within the wait: the reader stays */
 feed('clear id=1');run(200);feed(`par id=1 line=3 at=0 n=2 hid=1 cells=${cells(2,0,0)} raw=${sjis('自分')}`,'end id=1 line=3');run(600);
 assert.equal(im.visible,true);assert.ok(!shown.includes(false),'it never left between two pages');
 for(const away of [{run:0},{a:0}]){
  feed(quarter(1,575,55,550,150,away.a??1,{run:away.run??1}));run(400);assert.equal(im.visible,false,JSON.stringify(away));
  /* 2026-12-23: the picture had changed by 90 % behind the menu; that hide outlived the menu and nothing was left of the line */
  const gal=Object.assign(Object.create(GalNative.prototype),{hooks:{windowKnown:typeof h.n2system.said==='boolean'}});
  assert.equal(gal.staleScene({type:'dialogScene',visible:false,reason:'scene changed 90%'}),true);
  feed(quarter(1,575,55,550,150));run(300);assert.equal(im.visible,true,'back with the text');
 }
 assert.deepEqual([...new Set(out.windows.map(w=>w.slice(0,2).join()+','+w[3]))],['hookDialog,n2system,true']);
 /* any other engine: the picture is asked as before */
 const other=Object.assign(Object.create(GalNative.prototype),{hooks:{windowKnown:false}});
 assert.equal(other.staleScene({type:'dialogScene',visible:false}),false);
 /* the game is let go while the reader is away: nothing keeps it away */
 feed(quarter(1,575,55,550,150,0));run(400);assert.equal(im.visible,false);
 D.end(h);run(200);assert.equal(im.visible,true);assert.equal(h.n2system,null);
});

test('原文只在 MeguLit 原位画字时藏：阅读窗口、悬浮框不藏，按住快进时还给游戏，松开再藏',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {HookNative}=require('../core/hook-native.cjs');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'n2-hide-'));t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const n2=folder(t,'nss.npa','Game.exe'),h=new HookNative(tmp,()=>{});clearInterval(h.timer);
 Object.assign(h,{pid:42,started:'1',drawPid:42,target:{pid:42,hwnd:'7',name:'Game',started:'1'},process:{stdin:{}},send(){},trace(){},start(){}});h.gamePid=()=>42;
 h.profile=Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2});
 h.n2system={pid:42,on:true,blocks:new Map(),shown:1,said:true,skipping:false};
 let line='';h.engineDraw=new ED.EngineDraw({profile:h.profile,transport:{write(c,e){line=ED.krkrControlText(c,e);},stop(){}}});h.engineDraw.pid=42;
 let placed=true;h.ownTextFn=()=>placed;
 const hides=(prefs={},state={})=>{h.configure({hookAutoStart:true,hookHide:true,bindEnabled:true,...prefs},{bound:true,gameProcessId:42,gameHwnd:'7',processName:'Game',gameStarted:'1',...state});return / n2systemText=1 n2systemHide=1/.test(line);};
 const reader={active:()=>true,gal:{hooks:h},visualIdentity:'42|1',logVisibility(){},emit(){},runtime:{config:()=>({}),services:()=>({gameEvent:async()=>{}})},immersion:{bind(){}}};
 const surface=(ready,between=false)=>require('../services/reader.cjs').Reader.prototype.event.call(reader,{type:'layerRaise',pid:42,started:'1',above:ready,ready,between});
 for(const hookProfile of ['read','embed']){
  assert.equal(hides({hookProfile}),true,hookProfile);
  assert.equal(hides({hookProfile,coverFrame:true}),false,hookProfile+' with the frame over the text');assert.equal(h.n2systemFramed,true);
  placed=false;assert.equal(hides({hookProfile}),false,hookProfile+' in the reader window');assert.equal(h.n2systemFramed,false);placed=true;
  assert.equal(hides({hookProfile,hookHide:false}),false,'隐藏游戏原文 off');
  assert.equal(hides({hookProfile},{coverEnabled:false}),false,'Alt+H');surface(false);
  /* on again: the game keeps its line until the reader's window is on the screen, or nobody draws it for a frame or two */
  assert.equal(hides({hookProfile}),false,'Alt+H on, the reader not on the screen yet');
  surface(hookProfile==='read',hookProfile!=='read');assert.match(line,/n2systemHide=1/,'the reader is there, or down only for want of a line');
  assert.equal(hides({hookProfile}),true);
  /* a tap of the skip key changes nothing; held, the game draws its own text until the key is let go */
  h.skipHeld(true);t.mock.timers.tick(50);h.skipHeld(false);t.mock.timers.tick(400);assert.match(line,/n2systemHide=1/);
  h.skipHeld(true);t.mock.timers.tick(150);assert.doesNotMatch(line,/n2systemHide/);
  assert.equal(hides({hookProfile}),false,'a settings pass meanwhile does not hide it');
  h.skipHeld(false);assert.match(line,/n2systemHide=1/);
 }
 h.engineDraw.stop();
});

/* 2026-12-23 (装甲悪鬼村正 live, 悬浮框 on): the frame lay empty and the reader's Japanese was nowhere: the paragraphs were reported as the
   game's own, and the reader leaves such a line to the game. Under the frame the game's text is covered, so the line is the reader's */
test('悬浮框：游戏原文不藏，框里的日文由阅读层画；中途打开当场换过来',t=>{
 const n2=folder(t,'nss.npa','Game.exe'),{h,out,feed,page}=screen(Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2}));
 const shown=PAGE.map(l=>l.replace('hid=1','hid=0')),own=()=>page().lines.map(l=>l.text);
 feed(...shown);assert.equal(page().armed,false,'the game draws them');
 h.n2systemFramed=true;D.framed(h);
 assert.deepEqual([page().awake,page().armed,own()],[true,true,['善悪。','自分']]);
 assert.equal(out.sources.length,2,'no new sentence');
});

/* 2026-12-24 (装甲悪鬼村正 live): 隐藏游戏原文 switched off, the game drew its text again and MeguLit's Japanese stayed on top of it */
test('关掉「隐藏游戏原文」：这一页还给游戏，阅读层的日文撤下，不叠两份；再打开原位回来，不当成新句',t=>{
 const n2=folder(t,'nss.npa','Game.exe'),{out,feed,page,sent}=screen(Profiles.profileFor({engine:'Nitroplus (NPA)',exe:path.join(n2,'Game.exe'),folder:n2}));
 const shown=PAGE.slice(1).map(l=>l.replace('hid=1','hid=0'));
 feed(...PAGE);
 const up=page().lines.map(({id,...l})=>l);assert.equal(up.length,2);
 for(let i=0;i<2;i++){
  const from=sent.length;
  feed(...shown);
  assert.equal(page().armed,false,'nothing of the reader over the game\'s text');
  assert.deepEqual(page().lines.map(l=>[l.text,l.vertical,l.nativeCells.every(Boolean)]),[['善悪。',true,true],['自分',true,true]],'its columns are told, for the translation beside them');
  assert.ok(sent.slice(from).some(m=>m.type==='textPlace'&&m.visible&&m.text==='自分'),'the sentence is the game\'s own on the screen');
  feed(...PAGE.slice(1));
  assert.deepEqual(page().lines.map(({id,...l})=>l),up);
 }
 assert.equal(out.sources.length,2);
 feed(...shown,'clear id=1');assert.deepEqual(page().lines,[],'the game turned the page');
});
