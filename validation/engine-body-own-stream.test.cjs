// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23 没有种子、没人校准过的 Wolf RPG Editor、LiveMaker、DxLib、Malie、NeXAS 游戏：以前只有悬浮框，原文一直留在游戏窗口里。
   引擎侧（native/megulithook/WolfBody.h、LiveMakerBody.h、DxLibBody.h）认出这一版画正文的地方后说 ready，把正文按自己的文本流
   MeguLitBody 交出来，每个字的位置随记录行上报；这里走真实的 HookNative → OverlayPlacement。 */
require('./helpers/floating-box.cjs'); /* 悬浮框 offered */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),B=require('../core/engine-body.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const {live,throughBridge}=require('./helpers/engine-body-live.cjs');
const ENGINES=['wolf','livemaker','dxlib','ddsystem','lightvn','horkeye','med','qlie','luca','hunex','silky','rugp','gdi','malie','nexas'];
/* gdi：没人认得的引擎，引擎侧找到正文的位置以后才说出这个名字，那时它的文本流已经在了；控制行多带 glyphs=1，别的引擎的那层不会跟着动手 */
const LATE=new Set(['gdi']);
const row=(n,x,y)=>Array.from({length:n},(_,i)=>`${x+i*24},${y},24`).join(';');
const body=(e,m,at,n,x,y,text)=>`ToMe_DRAWRUN engine=${e} body=${m} at=${at} canvas=640,480 size=24 color=ffffffff pen=${row(n,x,y)} text=${text}`;
const unseeded=(engine,ready)=>Profiles.profileFor({engine,exe:'game.exe',...(ready&&{layoutReady:engine})});
const bridge=(profile,extra)=>{const h=Object.create(HookNative.prototype);Object.assign(h,{profile,profileInput:{},state:{}},extra);return h;};

for(const engine of ENGINES){
 test(`${engine}：没有种子的游戏只要求藏正文并上报位置，选项、名字、历史的开关都不动`,()=>{
  const p=unseeded(engine);
  assert.match(p.layers,/engine-uncalibrated/);
  assert.equal(ED.krkrControlText(ED.settings(p)).split('\r\n')[0],'#cfg roles=0 embed=0 zh=1 srcHide=1 body=1'+(LATE.has(engine)?' glyphs=1':''));
 });

 test(`${engine}：引擎侧没认出这一版之前，别的文本流照常可选；认出以后只用引擎侧自己的那条`,()=>{
  if(!LATE.has(engine))assert.equal(bridge(unseeded(engine)).bridgeProfile().autoSelectSkip,undefined);
  const q=bridge(unseeded(engine,true)).bridgeProfile();
  assert.equal(q.bodyStream,'MeguLitBody');
  const skip=new RegExp(q.autoSelectSkip.join('|'));
  assert.equal(skip.test('MeguLitBody'),false);
  for(const other of ['Wolf RPG','LiveMaker','GetGlyphOutlineA','TextOutA','Malie5','malie_6','NeXAS5'])assert.equal(skip.test(other),true,other);
 });

 test(`${engine}：别的钩子先交出同一句、又能写回，也不抢着用它：等引擎侧自己的那条`,()=>{
  const {HookControl}=require('../core/hook-control.cjs'),picked=[];
  const run=(layout,threads)=>{
   const hooks=bridge(unseeded(engine,layout),{state:{hookThreads:threads},gamePid:()=>1,configure(){},select:id=>picked.push(id)});
   const state={bound:true,coverEnabled:true,processName:'game',hookThreads:threads};
   const control=new HookControl({state,hooks,preferences:{hookAutoStart:true,hookHide:true,hookProfile:'read'},send(){},notify(){},save(p){this.preferences=p;}});
   control.running=true;control.apply();return hooks.preferredThread;
  };
  const other={id:'1:2:0',code:'ENHQ4@1000:game.exe',name:'EmbedOther',embeddable:true,sample:'朝が来た。'};
  const own={id:'9:0:0',code:'HVXN0@2000:hook.dll',name:'MeguLitBody',embeddable:true,hideOnly:true,sample:'朝が来た。'};
  assert.equal(run(true,[other]),undefined);
  assert.equal(run(true,[other,own]),own.id);
  assert.equal(run(false,[other]),LATE.has(engine)?undefined:other.id);
 });

 test(`${engine}：有种子的游戏照旧用原来的文本流，不会自动换到引擎侧自己的那条`,()=>{
  const seeded=Profiles.profileFor({engine,exe:'D:/g/Known.exe',officialGame:{source:{scriptReading:true}}});
  assert.doesNotMatch(seeded.layers,/engine-uncalibrated/);
  const p=bridge(seeded).bridgeProfile();
  assert.equal(p.bodyStream,undefined);
  const skip=new RegExp(p.autoSelectSkip.join('|'));
  assert.equal(skip.test('MeguLitBody'),true);
  for(const other of ['Wolf RPG','LiveMaker','GetGlyphOutlineA','TextOutA','Malie5','malie_6','NeXAS5'])assert.equal(skip.test(other),false,other);
 });

 test(`${engine}：第一句起就藏；悬浮框（不藏）时、按着快进键时都不藏`,()=>{
  const p=unseeded(engine,true),h=extra=>bridge(p,{enabled:false,preflight:false,probing:false,...extra});
  assert.equal(h({hidingWanted:true}).sourceHideWanted(),1);
  assert.equal(h({hidingWanted:false}).sourceHideWanted(),0);
  assert.equal(h({hidingWanted:true,skipKey:true}).sourceHideWanted(),0);
 });

 test(`${engine}：正文按引擎报的位置画出来；引擎清页时一起收走`,t=>{
  const g=live(t,unseeded(engine,true),{client:[640,480]});
  for(const l of [body(engine,1,0,3,40,360,'「春の'),body(engine,1,3,3,40,392,'風。」')])B.receive(g.hook,l);
  assert.deepEqual(g.page().lines.map(l=>l.text),['「春の風。」']);
  assert.deepEqual(g.page().lines[0].rects.map(r=>r.slice(0,2)),[[40,360],[64,360],[88,360],[40,392],[64,392],[88,392]]);
  B.receive(g.hook,`ToMe_DRAWRUN engine=${engine} cleared=1`);
  assert.deepEqual(g.page().lines,[]);
 });

 test(`${engine}：文本流还没选好时引擎侧已经在藏，第一句（连打字过程）也画在引擎报的位置`,t=>{
  const g=live(t,unseeded(engine,true),{client:[640,480],hiding:false}),h=g.hook;
  Object.assign(h,{enabled:true,preflight:false,preferences:{hookProfile:'read'}});
  h.sourceHideSent=h.sourceHideWanted();
  assert.equal(h.sourceHideSent,1);
  g.place.on=false;g.place.configure({readerMode:'hook',hookProfile:'read'},{bound:true,gameProcessId:1,clientWidth:640,clientHeight:480});
  B.receive(h,body(engine,1,0,2,40,360,'春の').replace('body=','typing='));
  assert.deepEqual(g.events.at(-1)?.rects?.[0]?.slice(0,2),[40,360]);
  B.receive(h,body(engine,1,0,4,40,360,'春の風。'));
  assert.deepEqual(g.page().lines.map(l=>[l.text,l.rects[0].slice(0,2)]),[['春の風。',[40,360]]]);
  assert.equal(g.place.hiding,true);
 });

 test(`${engine}：通用的「先校准再藏」还在等时照样向引擎侧要求藏正文，引擎侧认出排版后就不再校准`,t=>{
  const g=live(t,unseeded(engine),{client:[640,480],hiding:false}),h=g.hook;
  Object.assign(h,{pid:424243,started:'1',identity:'424243|1',ownTextFn:()=>true,compositedFn:()=>false,process:{kill(){}},send(){}});
  const state={bound:true,gameProcessId:424243,gameStarted:'1',gameHwnd:'1',coverEnabled:true,layout:{clientWidth:640,clientHeight:480}};
  const set=more=>h.configure({hookProfile:'read',hookHide:true,hookAutoStart:true,bindEnabled:true,...more},state);
  set();
  assert.equal(h.layoutWaits,true);assert.equal(h.enabled,false);
  assert.equal(h.sourceHideSent,1,'游戏画第一句之前引擎侧就收到了要求');
  set({hookHide:false});assert.equal(h.sourceHideWanted(),0,'关了隐藏游戏原文就不要求');
  set();B.ready(h,engine);
  assert.equal(h.layoutWaits,false);assert.equal(h.sourceHideWanted(),1);
 });

 test(`${engine}：没在藏的时候原文是游戏自己画的，对话框一清空（切到选项），这句的注音和译文也一起收走；同一句回来再放出`,t=>{
  const g=live(t,unseeded(engine,true),{client:[640,480]}),h=g.hook,place=()=>g.sent.filter(m=>m.type==='textPlace').at(-1);
  const shown=(m,at,text)=>B.receive(h,body(engine,m,at,[...text].length,40+at*24,360,text).replace('body=','shown='));
  /* a hidden line first: its empty page of rows must not outlive it */
  B.receive(h,body(engine,1,0,2,40,360,'朝。'));B.receive(h,`ToMe_DRAWRUN engine=${engine} cleared=1`);
  h.hidingWanted=false;h.sourceHideSent=0;
  shown(2,0,'そう、');shown(2,3,'最近。');
  assert.equal(place().visible,true);assert.equal(place().text,'そう、最近。');
  B.receive(h,`ToMe_DRAWRUN engine=${engine} cleared=2`);
  assert.equal(place().clearedFallback,true);assert.equal(place().text,'そう、最近。');
  assert.equal(g.page().lines,null,'空的行页不留着，阅读层才认得这句已经没了');
  const n=g.sent.length;B.receive(h,`ToMe_DRAWRUN engine=${engine} cleared=2`);assert.equal(g.sent.length,n);
  shown(3,0,'そう、最近。');
  assert.equal(place().visible,true);assert.equal(place().text,'そう、最近。');
 });

 test(`${engine}：桥转发的记录真的走到阅读层`,async t=>{
  assert.deepEqual(await throughBridge(t,unseeded(engine,true),[body(engine,1,0,2,40,360,'朝。')]),['朝。']);
 });
}

/* 2026-12-31：HuneX 接好以后，正文在引擎侧藏掉了，桥却没登记这个名字，位置全丢，字画在默认的框里 */
test('桥认得每个自己交出正文的引擎：位置和读音不会在半路丢掉',()=>{
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../native/HookBridge.cs'),'utf8');
 const passes=new RegExp(/Regex\.Match\(s\?\?"","(\^ToMe_DRAWRUN engine=\((?:\w+\|)*wolf\|[^"]+)"/.exec(source)[1]);
 for(const engine of ENGINES)for(const kind of ['body','typing','ruby','cleared'])assert.match(`ToMe_DRAWRUN engine=${engine} ${kind}=1 at=0`,passes,engine);
});

test('库里写的引擎名都认得出来',()=>{
 for(const [name,id] of [['Wolf RPG','wolf'],['Wolf RPG Editor','wolf'],['LiveMaker','livemaker'],['DxLib','dxlib'],['DDSystem','ddsystem'],['Bootup','ddsystem'],['Light.vn','lightvn'],['LightVN','lightvn'],['QLIE','qlie'],['Luca System','luca'],['HuneX','hunex'],['MED','med'],['HorkEye','horkeye'],['rUGP (AGES 7.0)','rugp'],['rUGP (age)','rugp']])
  assert.equal(unseeded(name).engine,id,name);
 /* a family of programs: only the ones whose text the engine side finds become `silky` */
 for(const name of ["Silky's",'AI6WIN'])assert.notEqual(unseeded(name).engine,'silky',name);
 assert.equal(unseeded('silky').engine,'silky');
});

/* 2026-12-25 盲测：没人认得的引擎，逐字 GDI 画字。桥先选了系统转码函数 MultiByteToWideChar，每句只剩「。。」；引擎侧找到整句的流以后要换过去 */
test('认不出的引擎：引擎侧一说找到正文，系统函数的碎片流就让位给整句的流，不用等位置',()=>{
 const {h}={h:bridge(Profiles.profileFor({engine:'',exe:'game.exe'}),{gamePid:()=>7,identity:'7|1',profileRun:'7|1',emit(){},trace(){},send(){},reapplyConfig(){}})};
 h.profileInput={engine:'',exe:'game.exe'};
 assert.equal(new RegExp((h.bridgeProfile().autoSelectSkip||['^$']).join('|')).test('MultiByteToWideChar'),false,'before that every stream may be chosen');
 h.learnEngine('gdi');
 assert.equal(h.profile.engine,'gdi');
 const q=h.bridgeProfile(),skip=new RegExp(q.autoSelectSkip.join('|'));
 assert.equal(q.bodyStream,'MeguLitBody');
 for(const other of ['MultiByteToWideChar','GetGlyphOutlineA','lstrlenA'])assert.equal(skip.test(other),true,other);
 assert.equal(skip.test('MeguLitBody'),false);
});
test('认得的引擎不会被它换掉：引擎的差分和流照旧',()=>{
 const h=bridge(Profiles.profileFor({engine:'kirikiri',exe:'game.exe'}),{gamePid:()=>7,identity:'7|1',profileRun:'7|1',emit(){},trace(){},send(){},reapplyConfig(){}});h.profileInput={engine:'kirikiri',exe:'game.exe'};
 const before=JSON.stringify(h.bridgeProfile());h.learnEngine('gdi');
 assert.equal(h.profile.engine,'kirikiri');assert.equal(JSON.stringify(h.bridgeProfile()),before);
});

test('比例字体的一行：字号用引擎侧说的，不按字宽猜小',()=>{
 const p=Profiles.profileFor({engine:'gdi',exe:'game.exe',layoutReady:'gdi'}),out=[];
 const h=bridge(p,{hidingWanted:true,gamePid:()=>7,charRects:r=>out.push(r),emit:r=>out.push(r),trace(){},deliverBody(){}});
 B.receive(h,'ToMe_DRAWRUN engine=gdi typing=1 at=0 canvas=800,600 size=24 color=ffffffff pen=80,470,18;98,470,17;115,470,18;133,470,18 text=うっせぇ');
 B.receive(h,'ToMe_DRAWRUN engine=gdi body=1 at=0 canvas=800,600 size=24 color=ffffffff pen=80,470,18;98,470,17;115,470,18;133,470,18 text=うっせぇ');
 B.reset(h);
 assert.equal(out.find(r=>r.typing).em,24);
 assert.match(out.find(r=>typeof r==='string'),/ em=24 /);
});

/* 2026-12-25 同一部：「…………」被当成画了两遍折成「……」，又被当成菜单帮助文字丢掉、换去转码流，画面上空了 6 秒，旧句子还画了回来 */
test('只有省略号的一句也是台词：引擎记录里就在画面上，不折半，不当菜单丢掉，也不换流',t=>{
 const g=live(t,Profiles.profileFor({engine:'gdi',exe:'game.exe',layoutReady:'gdi'}),{client:[800,600]}),h=g.hook,notes=[],picked=[];let at=1e6;h.now=()=>at;
 h.trace=s=>notes.push(s);h.select=id=>picked.push(id);h.process={};h.flowPage=true;
 h.state.hookThreads=[{id:'own',name:'MeguLitBody',selected:true,sample:'…………'},{id:'conv',name:'MultiByteToWideChar',sample:'出るまで鳴り続ける。'}];
 const line=(key,text)=>{at+=4000;B.receive(h,body('gdi',key,0,[...text].length,80,470,text));h.source({text:'…'/* the hook folds a text of one repeated character */,sourceName:'MeguLitBody',origin:'live'},'MeguLitBody');};
 line(1,'……');line(2,'…………');
 assert.equal(h.lastSource,'…………',notes.join('\n'));
 h.flowStreamCheck();
 assert.deepEqual(picked,[]);
});
test('正在打的一句被别的流切成碎片，不会当成选项去找；真的选项照收',t=>{
 const g=live(t,Profiles.profileFor({engine:'gdi',exe:'game.exe',layoutReady:'gdi'}),{client:[800,600]}),h=g.hook,tried=[];
 h.newChoiceCapture=()=>({add:text=>{tried.push(text);return [];}});/* nothing new: no search for it starts when this test is over already */
 [...'この幸福が永遠に続けと、'].forEach((c,i)=>B.receive(h,`ToMe_DRAWRUN engine=gdi typing=5 at=${i} canvas=800,600 size=24 color=ffffffff pen=${80+i*24},470,24 text=${c}`));
 for(const [text,sourceName] of [['幸福が永遠に続けと、','MultiByteToWideChar'],['永永遠遠にに','GetGlyphOutlineA'],['家に帰る','MultiByteToWideChar']])h.auxText({text,sourceName});
 assert.deepEqual(tried,['家に帰る']);
});
/* 2026-12-25 Wolf RPG 的一部实测：正文逐字画、每个字先描边，下一帧全部重画，别的流交上来「朝朝朝朝だだだだ」，被当成三个选项，识图找了六秒 */
test('一句连描边带重画叠出来的字串，打字时和停下以后都不当选项；真的选项照收，记录里一样的只写一次',t=>{
 const g=live(t,Profiles.profileFor({engine:'wolf',exe:'game.exe',layoutReady:'wolf'}),{client:[640,480]}),h=g.hook,tried=[],notes=[],trace=h.trace;
 h.trace=function(s){notes.push(String(s));return trace?.call(this,s);};h.newChoiceCapture=()=>({add:text=>{tried.push(text);return [];}});
 const redrawn=['朝だ朝だ。','朝朝朝朝朝朝朝朝だだだだ朝朝朝朝だだだだ','朝朝だ朝だ','朝だ。朝朝朝朝だ朝だ朝だ。朝だ。'],aux=text=>h.auxText({text,sourceName:'WolfRPG'});
 [...'朝だ。'].forEach((c,i)=>B.receive(h,`ToMe_DRAWRUN engine=wolf typing=5 at=${i} canvas=640,480 size=24 color=ffffffff pen=${40+i*24},344,24 text=${c}`));
 redrawn.forEach(aux);assert.deepEqual(tried,[]);
 B.receive(h,body('wolf',5,0,3,40,344,'朝だ。'));redrawn.forEach(aux);assert.deepEqual(tried,[]);
 for(let i=0;i<30;i++){aux('起きる');aux('朝だよ');}
 assert.deepEqual([...new Set(tried)],['起きる','朝だよ']);
 assert.equal(notes.filter(n=>n.startsWith('choice aux WolfRPG')).length,2);
});
test('停在一句上慢慢读：别的流冒出来的字体名、文件名不算离开对话，这一句不会消失',t=>{
 const g=live(t,Profiles.profileFor({engine:'gdi',exe:'game.exe',layoutReady:'gdi'}),{client:[800,600]}),h=g.hook;let at=1e6;h.now=()=>at;
 B.receive(h,body('gdi',1,0,6,80,470,'おっきした？'));h.source({text:'おっきした？',sourceName:'MeguLitBody',origin:'live'},'MeguLitBody');
 assert.equal(h.lastSource,'おっきした？');
 h.state.hookThreads=['MENU','ole32.dll','ＭＳ ゴシック'].map((sample,i)=>({id:'s'+i,name:'WideCharToMultiByte',sample}));
 at+=26000;assert.equal(h.leaveCheck(),false);
 assert.equal(h.lastSource,'おっきした？');
});
test('存档菜单关掉后同一句重画：逐字叠出来的头几个字被当成离开对话，整句画完要重新交出来',t=>{
 const g=live(t,Profiles.profileFor({engine:'wolf',exe:'game.exe'}),{client:[640,480]}),h=g.hook;let at=1e6;h.now=()=>at;
 const line='ノアの死体が上がったのは、もう日が出てからだった。',say=()=>h.source({text:line,sourceName:'MeguLitBody',origin:'live'},'MeguLitBody');
 B.receive(h,body('wolf',5,0,line.length,40,344,line));say();assert.equal(h.state.hookSource,line);
 at+=31000;B.receive(h,'ToMe_DRAWRUN engine=wolf cleared=1');
 h.state.hookThreads=['ノノ','ノノア','ノノノア'].map((sample,i)=>({id:'s'+i,name:'MultiByteToWideChar',sample}));
 h.leaveCheck();
 at+=2200;B.receive(h,body('wolf',6,0,line.length,40,344,line));say();
 assert.equal(h.state.hookSource,line);assert.equal(h.lastSource,line);
});
/* 2026-12-25 审核：有种子（校准过）或认得引擎的游戏，一个钩子都不能多下。引擎侧看到控制行的 glyphs=1 才改游戏的导入表（GdiGlyphBody.h Step），别的情形这个词根本不出现 */
test('取字形的钩子只给没人认得、没校准过的游戏，而且等 exe 哈希查完、确定没有种子才放行',t=>{
 const ask=(input,settle='a'.repeat(64))=>{
  const g=live(t,Profiles.profileFor({exe:'D:/g/old.exe',...input}),{hiding:false}),h=g.hook,run=HookNative.runOf(424243,'1');h.drawSync=()=>{};
  h.setProfile(Profiles.profileFor({exe:'D:/g/old.exe',...input}),{exe:'D:/g/old.exe',...input},run);const line=()=>ED.krkrControlText(ED.settings(h.hookDrawProfile())).split('\r\n')[0];
  const before=line();if(settle!==null)h.exeHashed(settle,run);return [before,line()].map(l=>/ glyphs=1( |$)/.test(l));};
 assert.deepEqual(ask({}),[false,true],'没人认得：哈希查完才放行');
 assert.deepEqual(ask({},''),[false,true],'哈希算不出来：也不会再有种子了');
 for(const engine of ['bgi','kirikiri','livemaker','unity'])assert.deepEqual(ask({engine}),[false,false],engine);
 assert.deepEqual(ask({officialGame:{source:{scriptReading:true}}}),[false,false],'有差分');
 assert.deepEqual(ask({auto:{calibrate:{hideMethod:'hide'}}}),[false,false],'这台电脑上校准过，已经在藏');
});
test('两层都不认引擎：先说出名字的那层接手，另一层说什么都不算',()=>{
 for(const [first,second] of [['gdi','keptglyphs'],['keptglyphs','gdi']]){
  const h=bridge(Profiles.profileFor({exe:'game.exe'}),{gamePid:()=>7,identity:'7|1',profileRun:'7|1',emit(){},trace(){},send(){},reapplyConfig(){},layoutNotNeeded(){}});h.profileInput={exe:'game.exe'};
  h.learnEngine(first);B.ready(h,first);const was=JSON.stringify(h.profile);assert.equal(h.profile.engine,first);assert.match(h.profile.layers,/engine-uncalibrated-ready/);
  h.learnEngine(second);B.ready(h,second);assert.equal(JSON.stringify(h.profile),was,second+' came after '+first);
 }
});
/* 哥哥と一緒！: the reading and the translation drawn over an option made of a picture kept the click, and the option could not be picked */
test('LiveMaker without a seed: a press on what is drawn over an option goes to the game',()=>{
 for(const ready of [false,true])assert.equal(Profiles.get(unseeded('livemaker',ready),'input.choicesToGame',false),true,'layout found: '+ready);
});

/* 3days（三天） 2026-12-25：回想一打开写了两个字体名，被当成一组选项，截图又开始跑；关回想那一下拿回想页去比，台词刚回来又被收掉 */
test('引擎说台词窗口不在，场景检查就一直知道；回想页上像选项的字不算台词回来了', () => {
  const {GalNative} = require('../core/gal-native.cjs'), {HookNative} = require('../core/hook-native.cjs');
  const sent = [], gal = Object.assign(Object.create(GalNative.prototype), {send: m => sent.push(m), artScan() {}, onEvent() {}});
  const h = gal.hooks = new HookNative({}, m => gal.visualEvent(m)); h.trace = () => {};
  const last = () => sent.filter(m => m.type === 'visualActivity').at(-1);
  const {receive} = require('../core/engine-body.cjs'); h.profile = {...h.profile, engine: 'gdi'};
  receive(h, 'ToMe_DRAWRUN engine=gdi window=0'); assert.equal(last()?.covered, true);
  gal.visualEvent({choiceGroup: true}); assert.equal(last().covered, true);
  receive(h, 'ToMe_DRAWRUN engine=gdi window=1'); assert.equal(last().covered, undefined); assert.equal(last().paused, false);
  clearTimeout(gal.artScanTimer);
});
