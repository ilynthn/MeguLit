// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 ファタモルガーナの館（海市蜃楼之馆）的选项页「……おはよう……」「…………」（居中）：选项出来时没有译文，选完以后译文反而显出来，
   停在后面两句上，而且偏在选项的右半边。三个原因各有一条测试：
   - 居中的一行每多一个字就整行左移，插件报的是每个字画出来那一刻的位置；
   - 选完后这一层随转场退到后台页，没有清空，插件就一直没说选项不在了；
   - 对话框藏着时阅读层也藏着，引擎报来的选项（role=choice）没有让它出来。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const TP=require('../core/text-paths.cjs'),ED=require('../core/engine-draw.cjs'),Profiles=require('../core/profiles/index.cjs');
const file=path.join(__dirname,'krkr-line-without-wait.test.cjs'),source=fs.readFileSync(file,'utf8'),rig=new Module(file,module);
rig.filename=file;rig.paths=Module._nodeModulePaths(path.dirname(file));rig._compile(source.slice(0,source.replace(/\r/g,' ').indexOf("\ntest('"))+'\nmodule.exports={stage};',file);
const {stage}=rig.exports,FATA={exe:'fata_jp.exe',engine:'kirikiri',title:'ファタモルガーナの館'},OPTIONS=['……おはよう……','…………'];

/* the game's own [choice] page: the frame 「選択肢」, centred rows, no [link] */
function page(){
 const seed=Profiles.profileFor(FATA),s=stage({...seed,draw:{...seed.draw,roles:true}}),L=s.L,ll=L.lineLayer,typed=L.processCh;
 L.frameGraphic='選択肢';
 const native=Object.getOwnPropertyDescriptor(L,'processCh');assert.ok(native);
 OPTIONS.forEach((o,i)=>{L.lineLayerPos=0;L.lineLayerOriginY=ll.top=44*(i+1);
  for(const ch of o){const draw=ll.drawText;ll.drawText=function(...a){const r=draw.apply(this,a);ll.left=580-(L.lineLayerPos+28)/2;return r;};typed.call(L,ch);ll.drawText=draw;}});
 s.tick(4);return s;
}
const options=s=>s.chars().map(TP.parseChars).filter(r=>r?.role==='choice');

test('居中的选项：每个字报的是整行排好以后的位置',()=>{
 const got=options(page());assert.deepEqual(got.map(r=>r.text),OPTIONS);
 for(const r of got){const n=[...r.text].length,left=60+580-n*14;
  assert.deepEqual(r.rects.map(q=>q[0]),Array.from({length:n},(_,i)=>left+28*i),r.text);assert.deepEqual([r.box[0],r.box[2]],[left,n*28]);}
});

test('选项那一层不清空就离开画面（转场、玩家藏起对话框）：选项当场收走；同一层回来，选项也回来',()=>{
 const s=page(),up=options(s).length,shown=s.kag.fore.messages;
 s.tick(20);assert.equal(options(s).length,up,'还在画面上就不重复报');
 s.kag.fore.messages=[];s.tick(3);
 let after=options(s).slice(up);assert.deepEqual(after.map(r=>[r.text,r.rects.length]),[['',0]],'一条空记录');
 const tracker=new ED.UiTracker({defer:fn=>fn()}),out=[];for(const r of options(s))out.push(...tracker.feed(r,late=>out.push(...late)));
 assert.equal(tracker.items.size,0,'阅读层上没有留下选项');
 s.kag.fore.messages=shown;s.tick(3);after=options(s).slice(up+1);assert.deepEqual(after.map(r=>r.text),OPTIONS);
 s.L.clear();s.tick(3);assert.equal(options(s).at(-1).text,'');
});

test('对话框收起后出选项：阅读层出来画选项，不画旧台词；选项走了、下一句还没来，照旧藏着；下一句来了就显示',()=>{
 const {Reader}=require('../services/reader.cjs'),{Immersion}=require('../core/immersion.cjs');let now=1e6;const seen=[];
 const immersion=new Immersion(m=>{if(typeof m.dialogVisible==='boolean')seen.push([m.dialogVisible,m.choiceOnly===true]);},()=>now);
 immersion.configure({immersion:true,dialogDetection:'hook'});
 const reader=Object.assign(Object.create(Reader.prototype),{immersion,emit(){},targetLanguage:()=>'zh',zeroLatencyEnabled:()=>false,localTranslation:()=>'早上好',embedCached(){}});
 immersion.source('おはようございます、旦那さま……。','krkr','live');now+=2000;immersion.window(false);assert.equal(immersion.visible,false);seen.length=0;
 const option=(id,visible)=>reader.artText({type:'artText',id,visible,source:'engine',role:'choice',text:'……おはよう……',rows:[{text:'……おはよう……',x:324,y:252,w:160,h:22}]});
 option('a',true);option('b',true);assert.deepEqual([immersion.visible,seen.at(-1)],[true,[true,true]],'只画选项');
 option('a',false);assert.equal(immersion.visible,true);option('b',false);assert.equal(immersion.visible,false,'旧台词不跟着回来');
 now+=1000;immersion.window(true);immersion.source('ふふ……、どうしたのですか、そんなにぼんやりされて。','krkr','live');assert.deepEqual([immersion.visible,immersion.choiceOnly===true],[true,false]);
});

/* 2027-01-02 陰キャラブコメ (Ren'Py, nobody calibrated), live: the options were picked and every line after them was an empty box. The items a layer
   takes away carry their id alone, and the reader asked them for their role. Said here as the plug-in says it, through the tracker. */
test('选完以后：引擎层收走选项的消息只有编号，后面的台词照样显示',()=>{
 const {Reader}=require('../services/reader.cjs'),{Immersion}=require('../core/immersion.cjs');let now=1e6;
 for(const immersive of [true,false]){
  const immersion=new Immersion(()=>{},()=>now);immersion.configure({immersion:immersive,dialogDetection:'hook'});
  const reader=Object.assign(Object.create(Reader.prototype),{immersion,emit(){},targetLanguage:()=>'zh',zeroLatencyEnabled:()=>false,localTranslation:()=>'好',embedCached(){}});
  const tracker=new ED.UiTracker({defer:fn=>fn()}),say=rec=>{for(const m of tracker.feed(rec,gone=>{for(const g of gone)reader.artText(g);}))reader.artText(m);};
  const shown=()=>immersion.visible&&immersion.choiceOnly!==true;
  immersion.source('このゲーム…やりますか…？','renpy','live');now+=2000;assert.equal(shown(),true);
  for(const [i,text] of ['やります。','やめときます！'].entries())say({role:'choice',id:'C:'+i,line:1,text,hidden:true,rects:[...text].map((_,k)=>[600+k*30,300+i*60,30,40])});
  immersion.window(false,'scene text window hidden');assert.equal(shown(),false,'选项在，旧台词不画');
  say({role:'choice',id:'C:0',line:2,text:'',box:[0,0,0,0]});
  now+=300;immersion.source('よかった～！','renpy','live');now+=800;immersion.tick();assert.equal(shown(),true,'下一句显示');
 }
});

test('玩家藏起对话框（右键）：插件说出来、过得了插件自己的筛子，阅读层跟着消失，回来再出现；从没算作「在画面上」的层不报',async t=>{
 const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events'),dir=fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||require('node:os').tmpdir(),'krkr-away-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const n of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,n),'');
 const {HookNative}=require('../core/hook-native.cjs'),{Immersion}=require('../core/immersion.cjs'),root=path.join(__dirname,'..');
 const s=stage(Profiles.profileFor(FATA)),front=s.kag.fore.messages;for(const ch of '起きて……')s.L.processCh(ch);s.tick(20);
 const cpp=fs.readFileSync(path.join(root,'native/krkrtext/KrkrText.cpp'),'utf8'),at=cpp.indexOf('class ReportFunction'),sieve=cpp.slice(at,cpp.indexOf('Push(line)',at));
 const heads=[...sieve.matchAll(/wcsncmp\(text, L"(ToMe_[A-Z_]+ )", \d+\) == 0 && len < (\d+)/g)].map(m=>[m[1],Number(m[2])]);
 const told=()=>s.reports.filter(r=>/^ToMe_DIALOG /.test(r)&&heads.some(([h,n])=>r.startsWith(h)&&r.length<n)).map(r=>r.slice(-1));
 assert.deepEqual(told(),['1']);s.kag.fore.messages=[];s.tick(3);assert.deepEqual(told(),['1','0']);s.kag.fore.messages=front;s.tick(3);assert.deepEqual(told(),['1','0','1']);
 for(const immersive of [true,false]){let now=1e6;const events=[],immersion=new Immersion(()=>{},()=>now);immersion.configure({immersion:immersive,dialogDetection:'hook'});immersion.source('起きて……','krkr','live');now+=3000;
  const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
  const h=new HookNative({native:dir,hook:dir,logs:dir},m=>{events.push(m);if(m.type==='hookDialog')immersion.engine(m.visible,m.engine,m.settled===true);},()=>child,()=>now);clearInterval(h.timer);h.trace=()=>{};h.start({pid:process.pid,hwnd:'1',name:'fata_jp.exe',started:'1234567890123'});h.process=child;h.send=()=>{};
  const say=async visible=>{out.write(JSON.stringify({type:'hookDialog',engine:'krkr',visible})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));for(let i=0;i<20;i++){now+=100;immersion.tick();}};
  await say(false);assert.equal(immersion.visible,false);assert.notEqual(h.engineDialog,false,'藏着时来的句子仍是台词，不当成图上的字');await say(true);assert.equal(immersion.visible,true);clearInterval(h.timer);h.process=null;}
 const other=stage(Profiles.profileFor(FATA));other.kag.fore.messages=[];for(const ch of '起きて……')other.L.processCh(ch);other.tick(5);assert.ok(!other.reports.some(r=>/^ToMe_DIALOG .*=0$/.test(r)));
});

/* 2026-12-26 真愛の百合は赤く染まる: before a transition the script turns on [current withback=true]: every character goes to the front page's
   layer and then to the back page's. The last layer written was the back one, so the plug-in said the text window had left the screen, and the
   line stood on screen as nothing at all until the next one. */
test('一句话同时写到前台页和后台页：前台页还在画面上，就不算对话框走了；两页都收起才算走',()=>{
 const s=stage(Profiles.profileFor({engine:'kirikiri'})),told=()=>s.reports.filter(r=>/^ToMe_DIALOG /.test(r)).map(r=>r.slice(-1)),L=s.L;
 for(const ch of '空気をやや重く感じながら')L.processCh(ch);s.tick(3);assert.deepEqual(told(),['1']);
 const ll=L.lineLayer,B=Object.assign(Object.create(Object.getPrototypeOf(L)),{...L,name:'message0.back',children:[]}),bl=Object.assign(Object.create(Object.getPrototypeOf(ll)),{...ll,name:'message0.back.line',parent:B});
 delete bl.__mgOld;bl.drawText=function(){};B.lineLayer=bl;B.children=[bl];B.lineLayerPos=0;
 B.processCh=function(ch){this.lineLayer.drawText(this.lineLayerPos,0,ch,this.chColor,255,true);this.lineLayerPos+=28;return false;};B.clear=function(){this.lineLayerPos=0;this.lineLayerOriginY=0;};
 s.kag.back={messages:[B]};s.st.install(B);
 /* it was the front page once, before the pages changed places */
 s.kag.fore.messages=[B];for(const ch of '前の台詞')B.processCh(ch);s.tick(3);s.kag.fore.messages=[L];s.reports.length=0;
 L.clear();B.clear();for(const ch of '「えっと……今は……商店街？'){L.processCh(ch);B.processCh(ch);}
 s.tick(5);assert.deepEqual(told(),[],'the sentence is on screen, on the front page');
 for(const r of s.st.recs)s.st.flush(r);s.tick(5);assert.deepEqual(told(),[],'and so it is at the click wait, the sentence told');
 s.kag.fore.messages=[];s.tick(3);assert.deepEqual(told(),['0'],'the window is away on both pages');
 s.kag.fore.messages=[L];s.tick(3);assert.deepEqual(told(),['0','1']);
});

/* 2026-12-26 a KAG3 game (cloud run): its load page is a picture over the open text window, and the reader's line lay across the save slots. */
test('游戏自己的读档页盖住了对话框：阅读层跟着消失，关上再出现；半透明的、只盖住一角的、排在对话框下面的都不算',()=>{
 const s=stage(Profiles.profileFor({engine:'kirikiri'})),L=s.L,base=L.parent,told=()=>s.reports.filter(r=>/^ToMe_DIALOG /.test(r)).map(r=>r.slice(-1));
 L.order=5;for(const ch of 'これは名台詞だ')L.processCh(ch);s.tick(3);assert.deepEqual(told(),['1']);s.reports.length=0;
 const over=(o={})=>Object.assign(Object.create(Object.getPrototypeOf(L.lineLayer)),{visible:true,opacity:255,type:2,order:9,left:0,top:0,width:1280,height:720,hasImage:true,imageLeft:0,imageTop:0,imageWidth:1280,imageHeight:720,children:[],getMaskPixel:()=>255,parent:base},o);
 const put=o=>{base.children=[L,over(o)];s.tick(3);const r=told();base.children=[L];s.tick(3);s.reports.length=0;return r;};
 assert.deepEqual(put(),['0'],'an opaque picture');
 assert.deepEqual(put({hasImage:false,children:[over({type:1})]}),['0'],'a page whose picture is a layer in it');
 assert.deepEqual([put({opacity:128}),put({getMaskPixel:()=>120}),put({width:100,imageWidth:100}),put({order:1}),put({visible:false}),put({type:3}),put({hasImage:false})],[[],[],[],[],[],[],[]]);
 base.children=[L,over()];s.tick(3);base.children=[L];s.tick(3);assert.deepEqual(told(),['0','1'],'and back when it is closed');
});

/* 2026-12-26 the same game, back from its load page (KAG3 MainWindow.tjs backupLayer / exchangeForeBack): [backlay] copies the front page to the
   back one (MessageLayer.assign(comp)) and the pages change places, so the sentence stands on a layer nothing was written on. */
test('游戏把前台页整页抄到后台页再对调：句子还在画面上，就还算在；抄过去的那页清掉以后不算；关掉隐藏时放回来的字一个不少',()=>{
 const s=stage(Profiles.profileFor({engine:'kirikiri'})),L=s.L,told=()=>s.reports.filter(r=>/^ToMe_DIALOG /.test(r)).map(r=>r.slice(-1)),again=[];
 const twin=(of,name)=>{const ll=of.lineLayer,B=Object.assign(Object.create(Object.getPrototypeOf(of)),{...of,name,children:[]}),bl=Object.assign(Object.create(Object.getPrototypeOf(ll)),{...ll,name:name+'.line',parent:B});
  B.lineLayer=bl;B.children=[bl];return B;};
 const B=twin(L,'message0.back');
 B.processCh=function(ch){this.lineLayer.drawText(this.lineLayerPos,0,ch,this.chColor,255,true);this.lineLayerPos+=28;return false;};B.clear=function(){this.lineLayerPos=0;};delete B.lineLayer.__mgOld;delete B.lineLayer.__mgKind;B.lineLayer.drawText=function(){};
 const copy=function(){const c=this.comp;this.lineLayerPos=c.lineLayerPos;};L.comp=B;B.comp=L;B.assign=copy;L.assign=copy;
 /* L was wrapped before it had its counterpart */
 s.st.recs.length=0;L.processCh=function(ch){this.lineLayer.drawText(this.lineLayerPos,0,ch,this.chColor,255,true);this.lineLayerPos+=28;return false;};L.clear=function(){this.lineLayerPos=0;};
 s.st.install(L);s.st.install(B);assert.notEqual(B.assign,copy,'the copy is followed');
 s.kag.back={messages:[B]};for(const ch of 'これは名台詞だ')L.processCh(ch);s.tick(3);assert.deepEqual(told(),['1']);s.reports.length=0;
 for(const r of s.st.recs)s.st.flush(r);
 B.assign(L);s.kag.fore.messages=[B];s.kag.back.messages=[L];s.tick(5);assert.deepEqual(told(),[],'the copy is on screen');
 const kept=s.st.kept.filter(k=>k[6]===B);assert.deepEqual(kept.map(k=>k[4][2]).join(''),'これは名台詞だ','the copy has every hidden draw');assert.ok(kept.every(k=>k[0]===B.lineLayer&&k[1]===B));
 B.clear();s.tick(3);assert.deepEqual(told(),['0'],'the page on screen is empty now');
});
