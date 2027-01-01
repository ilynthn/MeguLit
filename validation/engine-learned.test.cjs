// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 第一次开学习模式允许先看几句；学会以后重开游戏，第一句就要藏、就要画。引擎没人认得的两层（GdiGlyphBody.h、KeptGlyphs.h）和显卡层以前
   学到的东西只在进程里，每次启动重学。这里走核心这一段：原生层说一声 -> 按 exe 哈希存在本机 -> 下次启动写回控制文件 / 发给桥。
   原生那一段在 native/megulithook/selftest/gdiglyphbody.cpp 和 native/gpuhide/selftest/remember.cpp */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const Profiles=require('../core/profiles/index.cjs'),ED=require('../core/engine-draw.cjs'),auto=require('../core/auto-profile.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const KEY='a'.repeat(64),OTHER='b'.repeat(64),GDI='v=1 at=1a2b,60,60,2 x=0,0 y=1,0 win=800,600 to=-3,12,f0f0f0',GPU='v=1 rt=1280,720,0 bb=1280,720 area=0,540,1280,170 gh=24.5 tex=1024,1024';
const folder=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-learned-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;};
/* one start of the game: the exe's hash is known, its storage is bound (services/self-check-live.cjs bindKey) */
async function start(t,root,{key=KEY,input={}}={}){
 const said=[],started='1797256526000',full={exe:'D:/g/old.exe',exeSha256:key,...input},{hook:h}=live(t,Profiles.profileFor(full)),run=h.constructor.runOf(424243,started);h.target={pid:424243,started};
 const child=new EventEmitter();child.stdout=new PassThrough();child.stdin=new PassThrough();child.stdin.on('data',d=>said.push(...String(d).trim().split('\n').map(l=>JSON.parse(l))));
 for(const f of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(h.folder,f),'test');
 t.mock.method(h.constructor,'syncShippedHook',()=>{});t.mock.method(h.constructor,'fetchRuntimeDump',()=>{});
 h.exeHashed(key,run);
 h.learnedStorage={run,load:layer=>auto.learnedLoad(root,key,layer),save:(layer,text)=>auto.learnedStore(root,key,layer,text)};
 h.setProfile(Profiles.profileFor(full),full,run);h.spawn=()=>child;h.wanted=true;h.windowState={bound:true};h.start({pid:424243,hwnd:'1',name:'old.exe',started});
 t.after(async()=>{child.stdout.end();h.process=null;await h.stop();});
 const wait=()=>new Promise(r=>setTimeout(r,20));await wait();
 return {h,said:()=>said.filter(m=>m.type==='learned'),control:()=>ED.krkrControlText(ED.settings(h.engineDrawProfile())),says:async m=>{child.stdout.write(JSON.stringify(m)+'\n');await wait();}};
}
const from=(engine,text)=>({type:'hookEngineDraw',engine,line:`ToMe_DRAWRUN engine=${engine} learned ${text}`});
test('这次启动学会的，下次启动一开始就交回去：控制文件最后一行给原生层，显卡层的经桥给',async t=>{
 const root=folder(t),one=await start(t,root);assert.match(one.control(),/ glyphs=1/);assert.doesNotMatch(one.control(),/#learned/);assert.deepEqual(one.said(),[]);
 await one.says(from('gdi',GDI));await one.says({type:'hookLearned',layer:'gpu',text:GPU});
 assert.doesNotMatch(one.control(),/#learned/,'说了新的，不在这一局里把控制文件换掉');
 const two=await start(t,root);
 assert.equal(two.control().trimEnd().split('\r\n').at(-1),'#learned gdi '+GDI);assert.match(two.control().split('\r\n')[0],/^#cfg .* glyphs=1$/);
 assert.deepEqual(two.said(),[{type:'learned',layer:'gpu',text:GPU}]);
 two.h.setProfile(two.h.profile);assert.equal(two.said().length,1,'一个桥只说一次');
});
/* Dark Blue 实机 2027-01-01：显卡层把右下角的翻页图标（一个方块）当成正文存了下来，以后每次启动都照用，原文再也藏不掉 */
test('显卡层以前只靠一个方块学来的：启动时只丢这一份，重新学；别的层的、正常学到的都原样带着',async t=>{
 const BAD='v=1 rt=800,600,1 bb=800,600 area=0,535,922,132 gh=33.0 from=634,634,568,568 tex=800x600',FONT='v=1 src=gdi size=80 weight=700 face=efbcad';
 const root=folder(t);for(const [layer,text] of [['gpu',BAD],['font',FONT],['gdi',GDI]])assert.equal(auto.learnedStore(root,KEY,layer,text),true);
 const g=await start(t,root);assert.deepEqual(g.said(),[],'不交给显卡层');assert.match(g.control(),/#learned gdi /);
 assert.equal(auto.learnedLoad(root,KEY,'gpu'),null);assert.equal(auto.learnedLoad(root,KEY,'font'),FONT);assert.equal(auto.learnedLoad(root,KEY,'gdi'),GDI);
 /* 重新学到的照常存、照常用。依次：一行没写满（native/gpuhide/selftest/remember.cpp 的那份）、一行写到右边、从右半边起的两个字、几处起笔 */
 for(const good of ['v=1 rt=1280,720,1 bb=1280,720 area=0,518,1280,128 gh=32.0 from=340,340,550,550 tex=1792x1504','v=1 rt=800,600,1 bb=800,600 area=0,466,952,96 gh=24.0 from=40,40,490,490 tex=1024x1024',
  'v=1 rt=800,600,1 bb=800,600 area=0,535,948,132 gh=33.0 from=620,620,568,568 tex=800x600','v=1 rt=800,600,1 bb=800,600 area=0,535,922,132 gh=33.0 from=40,634,568,568 tex=800x600']){
  await (await start(t,root)).says({type:'hookLearned',layer:'gpu',text:good});
  assert.deepEqual((await start(t,root)).said(),[{type:'learned',layer:'gpu',text:good}]);assert.equal(auto.learnedLoad(root,KEY,'gpu'),good);}
});
test('原生层说对不上了：删掉，再下次重新学；别的层的留着',async t=>{
 const root=folder(t),one=await start(t,root);await one.says(from('gdi',GDI));await one.says(from('keptglyphs','v=1 paste=1f00'));await one.says(from('gdi','none'));
 const text=(await start(t,root)).control();assert.doesNotMatch(text,/#learned gdi/);assert.match(text,/#learned keptglyphs v=1 paste=1f00\r\n$/);
});
test('显卡层的位置上次学过：桥一说对不上，这一局就不再当作已经知道，重新看着画面学；新学会的留给下次',async t=>{
 const root=folder(t),again='v=1 rt=1280,720,0 bb=1280,720 area=0,500,1280,200 gh=26.0 tex=1024x1024';auto.learnedStore(root,KEY,'gpu',GPU);
 const g=await start(t,root);assert.equal(g.h.gpuKnown(),true);assert.equal(g.h.layoutWaits,false,'不用先看清楚');
 await g.says({type:'hookLearned',layer:'gpu',text:'none'});assert.equal(g.h.gpuKnown(),false);assert.equal(g.h.layoutWaits,true);assert.equal(auto.learnedLoad(root,KEY,'gpu'),null);
 await g.says({type:'hookLearned',layer:'gpu',text:again});assert.equal(g.h.gpuKnown(),false);assert.equal((await start(t,root)).h.gpuKnown(),true);
});
test('换了 exe（换版本）、清除校准：都不带；清一份剧本的记录不动它；它不算一份校准',async t=>{
 const root=folder(t);await (await start(t,root)).says(from('gdi',GDI));
 assert.doesNotMatch((await start(t,root,{key:OTHER})).control(),/#learned/);
 auto.clear(root,KEY,'c'.repeat(64));assert.match((await start(t,root)).control(),/#learned gdi/);assert.deepEqual(auto.list(root),[]);
 auto.clear(root,KEY);assert.doesNotMatch((await start(t,root)).control(),/#learned/);assert.equal(fs.existsSync(path.join(auto.dir(root),KEY+'.learned.json')),false);
});
test('有种子、引擎有自己那份配置的游戏：不存也不带，控制文件和以前一样',async t=>{
 const root=folder(t);auto.learnedStore(root,KEY,'gdi',GDI);auto.learnedStore(root,KEY,'gpu',GPU);
 const known=await start(t,root,{input:{officialGame:{source:{scriptReading:true}}}});
 assert.doesNotMatch(known.control(),/#learned|glyphs=1/);assert.deepEqual(known.said(),[]);
 await known.says({type:'hookLearned',layer:'gpu',text:'none'});assert.equal(auto.learnedLoad(root,KEY,'gpu'),GPU);
});
test('文件被改坏、内容不是这种格式：当没有',async t=>{
 const root=folder(t),file=path.join(auto.dir(root),KEY+'.learned.json');
 for(const text of ['v=2 at=1','v=1','v=1 at="x"','v=1 at=1\r\n#cfg','v=1 a='+'1'.repeat(950)])assert.equal(auto.learnedStore(root,KEY,'gdi',text),false,text.slice(0,20));
 assert.equal(auto.learnedStore(root,'../x','gdi',GDI),false);assert.equal(auto.learnedStore(root,KEY,'siglus',GDI),false);
 assert.equal(auto.learnedStore(root,KEY,'gdi',GDI),true);
 fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('at=1a2b','at=1a 2b'));assert.equal(auto.learnedLoad(root,KEY,'gdi'),null);
 fs.writeFileSync(file,'{');assert.equal(auto.learnedLoad(root,KEY,'gdi'),null);
});
test('两个钩子都编进这份接口',()=>{for(const f of ['build-x86.cmd','build-x64.cmd'])assert.match(fs.readFileSync(path.join(__dirname,'../native/megulithook',f),'utf8'),/ EngineLearned\.h /);});
test('原生层凭上次学的先说好了，结果这次对不上：撤回，游戏的原文照常显示并重新学；学好了再说一次又接管',async t=>{
 const root=folder(t),g=await start(t,root),line=x=>({type:'hookEngineDraw',engine:'gdi',line:'ToMe_DRAWRUN engine=gdi '+x}),over=()=>/engine-uncalibrated-ready/.test(g.h.profile.layers);
 await g.says({type:'hookEnginePackage',engine:'gdi'});await g.says(line('ready'));
 assert.equal(over(),true);assert.equal(g.h.profile.placement.calibrateThenHide,false);
 await g.says(line('lost'));assert.equal(over(),false);assert.equal(g.h.profile.placement.calibrateThenHide,true,'和第一次一样看着画面学');assert.equal(g.h.layoutOther||null,null);
 await g.says(line('ready'));assert.equal(over(),true);assert.equal(g.h.profile.placement.calibrateThenHide,false);
});
/* 存字图的老游戏（KeptGlyphs.h）：认出来以后换成它自己那份配置，许可还在。撤了的话学到的存不下，每次启动都要再学四句 */
test('存字图的游戏认出来以后学到的照样存，下次启动第一行许可、最后一行交回；对不上就删',async t=>{
 const K='v=1 at=1a2b0 sig=0a1b2c3d char=1,0 dib=2,16 pen=3,4,24,0 canvas=800,600,3 text=m1f00,n0,m2a10',root=folder(t),one=await start(t,root),line=x=>({type:'hookEngineDraw',engine:'keptglyphs',line:'ToMe_DRAWRUN engine=keptglyphs '+x});
 await one.says({type:'hookEnginePackage',engine:'keptglyphs'});await one.says(line('ready'));
 assert.equal(one.h.profile.engine,'keptglyphs');assert.match(one.control().split('\r\n')[0],/ glyphs=1$/);
 await one.says(from('keptglyphs',K));
 const two=await start(t,root);assert.equal(two.control().trimEnd().split('\r\n').at(-1),'#learned keptglyphs '+K);
 await two.says({type:'hookEnginePackage',engine:'keptglyphs'});await two.says(line('ready'));await two.says(from('keptglyphs','none'));
 assert.doesNotMatch((await start(t,root)).control(),/#learned/);
});
/* 穢翼のユースティア：在选项处存的档，读出来那句是一次画完的，不经过打字机；是不是正文要看它起笔的地方。重开游戏后第一件事就读这个档，这一局还没
   见过正文，靠上一局记下的起笔处认（原生那一段在 native/megulithook/selftest/bgibody.cpp） */
test('QLIE：读档读回的那句也是一次给全的，同样靠正文起笔的地方认，上一局说过的下一局带着',async t=>{
 const AT='v=1 at=304,919,42,1920,1080',root=folder(t),found={type:'hookEnginePackage',engine:'qlie'},ready={type:'hookEngineDraw',engine:'qlie',line:'ToMe_DRAWRUN engine=qlie ready'},one=await start(t,root);
 await one.says(found);await one.says(ready);await one.says(from('qlie',AT));assert.equal(auto.learnedLoad(root,KEY,'qlie'),AT);
 const two=await start(t,root);await two.says(found);await two.says(ready);assert.equal(two.control().trimEnd().split('\r\n').at(-1),'#learned qlie '+AT);
});
test('BGI：正文从哪里起笔，上一局说过的下一局一开始就带着；没有这一层的游戏不带',async t=>{
 const AT='v=1 at=0,0,140,520,400,120,5c1a0;24,0,140,520,400,120,5c1a0',root=folder(t),one=await start(t,root);
 await one.says({type:'hookEnginePackage',engine:'bgi'});await one.says({type:'hookEngineDraw',engine:'bgi',line:'ToMe_DRAWRUN engine=bgi ready'});
 assert.match(one.control().split('\r\n')[0],/ body=1/);assert.doesNotMatch(one.control(),/#learned/);
 await one.says(from('bgi',AT));assert.equal(auto.learnedLoad(root,KEY,'bgi'),AT);
 const two=await start(t,root);await two.says({type:'hookEnginePackage',engine:'bgi'});await two.says({type:'hookEngineDraw',engine:'bgi',line:'ToMe_DRAWRUN engine=bgi ready'});
 assert.equal(two.control().trimEnd().split('\r\n').at(-1),'#learned bgi '+AT);
 const plain=await start(t,root,{input:{officialGame:{source:{scriptReading:true}}}});assert.doesNotMatch(plain.control(),/#learned/);
});
/* 云端实机（Artemis）：同一次里重新开始，第一句是没有标点的「これは」。不知道哪一层是台词，就分不出它是台词还是标题，游戏自己画了一遍，
   阅读层又画了一遍。台词那一层的编号记到下一局，第一句之前就去掉校准、要求隐藏（原生那一段在 native/megulithook/selftest/artemisbody.cpp） */
test('Artemis：台词在哪一层，上一局说过的下一局带着；钩子说认得了，第一句之前就藏，不再看着画面学',async t=>{
 const AT='v=1 line=1.80.mw.adv_text whole=1',root=folder(t),input={input:{engine:'artemis',artemisLayerRoles:null}},known={type:'hookEngineDraw',engine:'unity',line:'ToMe_UNITYLINE known'},ready=g=>/engine-uncalibrated-ready/.test(g.h.profile.layers);
 const one=await start(t,root,input);assert.equal(one.h.profile.engine,'artemis');assert.match(one.control(),/#layerlines/);assert.doesNotMatch(one.control(),/#learned/);assert.equal(ready(one),false);
 await one.says(from('artemis',AT));assert.equal(auto.learnedLoad(root,KEY,'artemis'),AT);
 const two=await start(t,root,input);assert.equal(two.control().trimEnd().split('\r\n').at(-1),'#learned artemis '+AT);assert.equal(two.h.profile.placement.calibrateThenHide,true);
 await two.says(known);assert.equal(ready(two),true);assert.equal(two.h.profile.placement.calibrateThenHide,false);
 const other=await start(t,folder(t),{input:{engine:'bgi'}});await other.says(from('artemis',AT));assert.doesNotMatch(other.control(),/artemis/);
});
/* 字体探针要画满 30 个字才报字体：每次重开游戏，头几句都是上一个游戏留在设置里的字体（实机：重开后三句细明朝，第四句才变回粗黑体） */
process.env.MEGULIT_RELAY_BASE??='off';/* tests never reach the real relay */
const {Reader}=require('../services/reader.cjs'),selfCheck=require('../services/self-check-live.cjs');
const PROBE={type:'hookFont',engine:'gdi',probe:true,face:'ＭＳ ゴシック',size:136,weight:700,bold:true,chars:34,prerendered:''},LAST={japaneseFont:'engine:ＭＳ 明朝',japaneseBold:false,japaneseFontSource:'game'};
async function play(t,root,preferences=LAST){
 const exe=path.join(root,'old.exe');fs.writeFileSync(exe,'one game');
 const {h}=await start(t,root),gal={hooks:h,preferences,save(v){this.preferences=v;},setGameProfile:(p,i,run)=>h.setProfile(p,i,run)};h.learnedStorage=null;
 const reader=Object.assign(Object.create(Reader.prototype),{root,gal,gameExe:exe,gamePid:424243,gameBirth:'1797256526000',fonts:null,emit(){}});
 reader.applyGameProfile(exe,null);t.after(()=>selfCheck.stop());for(let i=0;i<100&&!h.learnedStorage;i++)await new Promise(r=>setTimeout(r,20));
 return {reader,font:()=>[gal.preferences.japaneseFont,gal.preferences.japaneseBold]};
}
test('重开游戏，还没画满 30 个字就用上次认出的字体；这一局报了别的，听这一局的',async t=>{
 const root=folder(t),one=await play(t,root);assert.deepEqual(one.font(),['engine:ＭＳ 明朝',false],'第一次：没人知道');
 one.reader.engineFont(PROBE);assert.deepEqual(one.font(),['engine:ＭＳ ゴシック',true]);
 const two=await play(t,root);assert.deepEqual(two.font(),['engine:ＭＳ ゴシック',true],'第一句之前就是这部游戏的字体');
 two.reader.engineFont({...PROBE,face:'メイリオ',weight:400,bold:false});two.reader.fontRead({hookSource:'あ'.repeat(68),hookSequence:1});two.reader.fontRead({hookSource:'い',hookSequence:2});assert.deepEqual(two.font(),['engine:メイリオ',false],'玩家在游戏里换了字体');
 assert.deepEqual((await play(t,root)).font(),['engine:メイリオ',false]);
});
/* 2027-01-02 实机，ほたるゆき -SnowSky Edition-：标题菜单用明朝画了 78 个字，正文才 9 个字，字体先换成菜单的，20 秒后又换回来 */
test('重开游戏，菜单的字比正文多：上次认出的正文字体一直不换',async t=>{
 const root=folder(t);(await play(t,root)).reader.engineFont(PROBE);
 const {reader,font}=await play(t,root),MENU={...PROBE,face:'ＭＳ 明朝',size:45,weight:400,bold:false,chars:78},read=(text,n)=>reader.fontRead({hookSource:text,hookSequence:n});
 read('「４年振りか……」',1);reader.engineFont(MENU);assert.equal(font()[0],'engine:ＭＳ ゴシック','第一句');
 read('あ'.repeat(30),2);read('あ'.repeat(54),2);read('い'.repeat(37),3);assert.equal(font()[0],'engine:ＭＳ ゴシック','第三句，逐字出现的同一句只算一次');
 read('う'.repeat(46),4);assert.equal(font()[0],'engine:ＭＳ ゴシック','第四句整句交上来了，字还没画完');
 reader.engineFont({...PROBE,chars:82});read('え'.repeat(90),5);assert.equal(font()[0],'engine:ＭＳ ゴシック','正文追上来以后');
 assert.equal((await play(t,root)).font()[0],'engine:ＭＳ ゴシック','存着的也没被菜单的换掉');
});
test('没人报字体，但画面上量出来是明朝体：用明朝体；黑体、玩家自己挑的都不动',async t=>{
 const root=folder(t),measured=p=>({...p,draw:{...p.draw,lookFromPicture:true}}),look=level=>({ffffff:{fill:'ffffff',edge:'',line:0,shadow:0,stem:.11,level}}),GOTHIC={...LAST,japaneseFont:'engine:ＭＳ ゴシック'};
 const at=async(level,preferences)=>{const one=await play(t,root,preferences),h=one.reader.gal.hooks;h.profile=measured(h.profile);h.glyphLook={run:h.identity,looks:look(level),stored:true,queue:[]};one.reader.fontGiven();return one.font()[0];};
 assert.equal(await at(.075,GOTHIC),'notoSerifJP');assert.equal(await at(.1,GOTHIC),'engine:ＭＳ ゴシック');assert.equal(await at(.075,LAST),'engine:ＭＳ 明朝');
 assert.equal(await at(.075,{japaneseFont:'user:x',japaneseFontSource:'user'}),'user:x');
 const named=await play(t,root,GOTHIC),h=named.reader.gal.hooks;h.profile=measured(h.profile);named.reader.engineFont(PROBE);h.glyphLook={run:h.identity,looks:look(.075),stored:true,queue:[]};named.reader.fontGiven();assert.equal(named.font()[0],'engine:ＭＳ ゴシック','a font that was named and is on this PC stays');
});
test('自己挑的字体不动；有种子的游戏也记得住，下次第一句就是它（智代アフター（智代后日谈））',async t=>{
 const root=folder(t);(await play(t,root)).reader.engineFont(PROBE);
 assert.equal((await play(t,root,{japaneseFont:'user:x',japaneseFontSource:'user'})).font()[0],'user:x');
 const Learned=require('../core/engine-learned.cjs'),{h}=await start(t,root,{input:{officialGame:{source:{scriptReading:true}}}});
 assert.equal(Learned.keepFont(h,PROBE),true);const again=await start(t,root,{input:{officialGame:{source:{scriptReading:true}}}});assert.equal(Learned.font(again.h)?.face,PROBE.face);
});
/* Light.vn：正文是哪个文字框要看它逐字打字才知道，第一句一次整句画出来时认不出。上次记住正文从哪里开始，这次第一句的第一个字就认得 */
test('Light.vn 学到的正文位置存下来，下次启动写进控制文件；有差分的作品不存',async t=>{
 const root=folder(t),L='v=1 at=139.0,600.0,167.0,628.0 em=30.0 canvas=1280,720',pack={type:'hookEnginePackage',engine:'lightvn'};
 const one=await start(t,root);await one.says(pack);assert.equal(one.h.profile.engine,'lightvn');assert.doesNotMatch(one.control(),/#learned|glyphs=1/);await one.says(from('lightvn',L));
 assert.equal(auto.learnedLoad(root,KEY,'lightvn'),L);
 const two=await start(t,root);assert.doesNotMatch(two.control(),/#learned lightvn/,'引擎还没认出来');
 await two.says(pack);assert.match(two.control().split('\r\n')[0],/ body=1( |$)/);assert.equal(two.control().trimEnd().split('\r\n').at(-1),'#learned lightvn '+L);
 const seeded=await start(t,root,{input:{officialGame:{source:{scriptReading:true}}}});await seeded.says(pack);
 assert.doesNotMatch(seeded.control(),/#learned/);
 assert.match(fs.readFileSync(path.join(__dirname,'../native/HookBridge.cs'),'utf8'),/engine=\(gdi\|keptglyphs\|lightvn\|bgi\|qlie\|artemis\) learned /);
});
/* Rance 1（System 3.x）：对白窗口每个进程从头学，每次启动的标题说明页都先露两秒原文 */
test('System 3.x 的对白窗口学会以后，下次启动第一个字之前就在控制文件里；换了 exe 不带',async t=>{
 const root=folder(t),dir=folder(t);fs.writeFileSync(path.join(dir,'XSA.ALD'),'');
 const input={engine:'System 3.x (AliceSoft)',exe:path.join(dir,'SYSTEM35.EXE')},control=g=>ED.krkrControlText(ED.settings(g.h.hookDrawProfile()));
 const one=await start(t,root,{input});assert.match(control(one),/#alice gdi System3/);assert.doesNotMatch(control(one),/#alice window/);
 await one.says({type:'hookEngineDraw',engine:'alicesoft',line:'ToMe_DRAWRUN engine=alicesoft on: gdi textout=1 blit=1'});
 one.h.aliceState.reader.page.keep('v=1 windows=16:304:432:70:16:0000aaaa');
 const two=await start(t,root,{input});assert.equal(two.h.aliceNow,null,'游戏还没说过话');
 assert.match(control(two),/\r\n#alice window x=16 y=304 w=432 h=70 site=0000aaaa\r\n/);
 await two.says({type:'hookEngineDraw',engine:'alicesoft',line:'ToMe_DRAWRUN engine=alicesoft on: gdi textout=1 blit=1'});
 assert.deepEqual(two.h.aliceNow.windows,['#alice window x=16 y=304 w=432 h=70 site=0000aaaa']);
 assert.doesNotMatch(control(await start(t,root,{key:OTHER,input})),/#alice window/);
});
/* Rance 1 第一次启动：标题说明页已经认出来、藏了，又为了先看一眼原文放回去两秒 */
test('AliceSoft 的观察器接手以后，不再为检查原文把第一页放出来',async t=>{
 const root=folder(t),dir=folder(t);fs.writeFileSync(path.join(dir,'XSA.ALD'),'');
 const g=await start(t,root,{input:{engine:'System 3.x (AliceSoft)',exe:path.join(dir,'SYSTEM35.EXE')}});
 g.h.preflight=true;assert.equal(g.h.preflight,true,'没接手：照旧先看原文');
 await g.says({type:'hookEngineDraw',engine:'alicesoft',line:'ToMe_DRAWRUN engine=alicesoft on: gdi textout=1 blit=1'});
 assert.equal(g.h.aliceOwnsText,true);assert.equal(g.h.preflight,false);
 g.h.enabled=true;assert.equal(g.h.drawsHidden,true,'自动量样式也不放原文出来（core/hook-control.cjs beginStyleSync）');
 await g.says({type:'hookEngineDraw',engine:'alicesoft',line:'ToMe_DRAWRUN engine=alicesoft off: x'});assert.equal(g.h.preflight,true);
});
