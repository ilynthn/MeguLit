// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {trial,install}=require('./helpers/naninovel-model.cjs');
const profile=require('../core/profiles/index.cjs');
const models=require('../services/script-model.cjs');
const {HookNative}=require('../core/hook-native.cjs');
test('Naninovel 的 Trial04 选项按原文认作剧本选项',async()=>{
 const hooks=new HookNative('.',()=>{});
 clearInterval(hooks.timer);
 const {playlist}=require('../services/original-engines/naninovel-rows.cjs');
 const model=playlist(trial());
 hooks.setScriptModel([model]);
 const text=model.choices[0].options[0].text;
 assert.equal(text,'矢は刺さらなかった');
 assert.equal(hooks.scriptSync.find(text).row.kind,'choice');
});
test('读取层从剧本取得原文、AnAn 的颜色和姓名，屏蔽菜单与未知字串',async t=>{
 const events=[],dir=fs.mkdtempSync(path.join(os.tmpdir(),'nani-replay-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const exe=install(dir),h=new HookNative({native:__dirname,hook:__dirname},v=>events.push(v),()=>{},()=>1000);
 clearInterval(h.timer);h.trace=()=>{};
 await models.bind(h,dir,exe,profile.profileFor({engine:'unity',exe}));
 const text='【エマを疑え】！';
 h.emitSource(text,'live');
 const e=events.find(e=>e.hookSource===text);
 assert.deepEqual([e?.hookSourceKind,e?.hookSpeaker,e?.hookSourceColors],['dialogue','AnAn',[{start:0,end:7,color:'#9c8eff'}]]);
 h.emitSource('劇本外のボタン','live');assert.equal(h.state.hookObservationKind,'unknown');
 assert.equal(h.semanticTranslation('劇本外のボタン'),false);
 h.emitSource('戻る','live');assert.equal(h.state.hookObservationKind,'choice');
 h.naninovelOptions=['下','上'];h.locateChoices=()=>{};h.requestChoices(0);
 h.choiceBoxes({sw:800,sh:600,items:[{text:'下',x0:10,y0:30,x1:90,y1:40},{text:'上',x0:10,y0:60,x1:90,y1:80}]});
 assert.deepEqual(h.state.hookChoices.items.map(i=>[i.text,i.y0]),[['上',60],['下',30]]);
 clearTimeout(h.choiceTimer);
});
test('从打包的文本表、播放列表和本地化文档同步同一句话',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nani-bundle-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const data=path.join(dir,'Demo_Data','StreamingAssets','aa','StandaloneWindows64');fs.mkdirSync(data,{recursive:true});
 const [script,locale]=require('./helpers/naninovel-bundle.cjs').bundles();
 fs.writeFileSync(path.join(data,'naninovel-scripts_assets_trial.bundle'),script);
 fs.writeFileSync(path.join(data,'game-localization-zhhans-scripts-trial.bundle'),locale);
 const exe=path.join(dir,'Demo.exe'),scripts=models.read(dir,exe,'naninovel');
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const row=new ScriptLineSync(scripts||[]).observe('怀疑艾玛！');
 assert.deepEqual([row?.text,row?.kind,row?.speaker,row?.colors?.[0]?.color],['【エマを疑え】！','dialogue','AnAn','#9c8eff']);
});
test('Trial04 用同一处理器收集带和不带跳转的按钮；选项体里的等待不会拆组',()=>{
 const {playlist}=require('../services/original-engines/naninovel-rows.cjs');
 const scene=playlist(trial());
 assert.deepEqual(scene.choices.map(g=>g.options),[[{text:'矢は刺さらなかった',target:'Judge1-4-4',targetKind:'label'},{text:'戻る',target:undefined}]]);
});
test('原文的冒号、行内指令与转义括号按画面显示的正文同步',()=>{
 const {source}=require('../services/original-engines/naninovel-rows.cjs');
 const {ScriptLineSync}=require('../core/script-line-sync.cjs');
 const clock='12:30に駅前で待ち合わせ。',url='http://example.jp を開いた。';
 const sync=new ScriptLineSync([source('S06',[String.raw`Ema.Happy: 「待って[i]……\[注意\]」`,clock,url].join('\n'))]);
 assert.equal(sync.observe('「待って……[注意]」').speaker,'Ema');
 for(const text of [clock,url])assert.equal(sync.observe(text).kind,'narration');
});
test('换行指令保留换行及之后的字色区间，转义的指令保留字面文本',()=>{
 const {source}=require('../services/original-engines/naninovel-rows.cjs');
 const row=source('S06',String.raw`Ema.Happy: 待って[i][br]<color=#112233>\[br\]</color>`).records.at(-1);
 assert.equal(row.text,'待って\n[br]');
 assert.deepEqual(row.colors,[{start:4,end:8,color:'#112233'}]);
});
test('冒号前的标点和路径不构成角色 ID',()=>{
 const {source}=require('../services/original-engines/naninovel-rows.cjs');
 for(const line of ['12:30に駅前で待ち合わせ。','https://example.jp を開いた。','注意!: 戻る','docs/file: 開く']){
  const row=source('S06',line).records.at(-1);
  assert.deepEqual([row.kind,row.text],['narration',line]);
 }
});
test('本地化按钮按屏幕上的译名定位，并在剧本顺序中返回两项原文',()=>{
 const {playlist}=require('../services/original-engines/naninovel-rows.cjs');
 const blocks=new Map([['0101Trial04_Choice002',{dst:['箭没刺中']}],['Common_Return',{dst:['返回']}]]);
 const model=playlist(trial(),[{lang:'zh-hans',blocks}]);
 const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>1000);
 clearInterval(h.timer);h.trace=()=>{};h.setScriptModel([model]);
 h.locateChoices=options=>assert.deepEqual(options,['箭没刺中','返回']);
 h.naninovelOptions=['返回','箭没刺中'];h.requestChoices(0);
 h.choiceBoxes({sw:800,sh:600,items:[{text:'返回',x0:1,y0:40,x1:80,y1:60},{text:'箭没刺中',x0:1,y0:10,x1:80,y1:30}]});
 clearTimeout(h.choiceTimer);
 assert.deepEqual(h.state.hookChoices.items.map(i=>[i.text,i.y0]),[['矢は刺さらなかった',10],['戻る',40]]);
});
test('同层 @wait、阻塞 @print 和 @stop 分隔选项，各处理器分别收集',()=>{
 const {source}=require('../services/original-engines/naninovel-rows.cjs');
 const script=['@choice "一"','@choice "二" handler:Trial','@stop','@choice "三"','@wait 1',
  '@choice "四"','@print "続ける" waitInput:false','@choice "五"','@print "待つ"','@choice "六"'].join('\n');
 assert.deepEqual(source('menus',script).choices.map(g=>g.options.map(o=>o.text)),[['一'],['二'],['三'],['四','五'],['六']]);
});

test('有剧本索引时，证物图鉴仍按界面来源翻译，普通未知字串保持隐藏',async()=>{
 const {Reader}=require('../services/reader.cjs');
 const {receive}=require('../core/naninovel-ui-source.cjs');
 const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>1000);
 clearInterval(h.timer);h.trace=()=>{};h.windowState={bound:true};
 h.profile=profile.profileFor({engine:'Unity (Naninovel)',official:{draw:{engineTable:{
  engine:'naninovel',assembly:'Example',namespace:'Novel.Views',title:'Entry.Show',uiBody:['Debate.Print']
 }}}});
 h.setScriptModel([{records:[{index:0,id:'Trial12:1',kind:'dialogue',speaker:'AnAn',text:'【エマを疑え】！'}]}]);
 const translated=[],events=[],reader=Object.assign(Object.create(Reader.prototype),{
  gal:{hooks:h},emit:(_,m)=>events.push(m),targetLanguage:()=> 'zh',localTranslation:()=> '',
  zeroLatencyEnabled:()=>false,baseOptions:()=>({}),embedCached(){},
  chainTranslate:async text=>{translated.push(text);return {text:'希罗的钢笔'};}
 });
 const title='ヒロの万年筆',item={type:'artText',source:'engine',id:'menu:title',visible:true};
 let drawn;h.locateMenu=(slot,text)=>{assert.equal(slot,'title');drawn=reader.artText({...item,role:'menu',text});};
 receive(h,{code:'HMF2@Example:Novel.Views:Entry:Show:1:JIT:UNITY',text:title});
 await drawn;
 await reader.artText({...item,id:'other',text:'劇本外のボタン'});
 await reader.artText({type:'artText',menuOpen:false});
 assert.deepEqual(translated,[title]);
 assert.deepEqual(events.map(m=>[m.visible,m.translation,m.menuOpen]),[
  [true,'',undefined],[true,'希罗的钢笔',undefined],[false,'',undefined],[undefined,undefined,false]
 ]);
 receive(h,{code:'HMF2@Example:Novel.Views:Debate:Print:1:JIT:UNITY',text:'【エマを疑え】！'});
 assert.deepEqual([h.state.hookSourceKind,h.state.hookSpeaker],['dialogue','AnAn']);
});

test('本地化按钮分批上报字形时，阅读层保留完整剧本选项组并按原文匹配按钮',()=>{
 const {playlist}=require('../services/original-engines/naninovel-rows.cjs');
 const {choice}=require('../core/naninovel-ui-source.cjs');
 const h=new HookNative({native:__dirname,hook:__dirname},()=>{},()=>{},()=>1000);
 clearInterval(h.timer);h.trace=()=>{};h.windowState={bound:true};h.locateChoices=()=>{};
 const blocks=new Map([['0101Trial04_Choice002',{dst:['箭没刺中']}],['Common_Return',{dst:['返回']}]]);
 h.setScriptModel([playlist(trial(),[{lang:'zh-hans',blocks}])]);
 const panels=new Map(),send=(event,id,data={})=>choice(h,panels,{panel:'a',event,id,...data});
 const box=(id,y)=>send('box',id,{sw:800,sh:600,button:[5,y,100,y+20],size:12,
  offset:0,count:2,glyphs:[[8,y,20,y+12],[20,y,32,y+12]]});
 send('add','r',{text:'返回'});box('r',80);
 const items=()=>h.state.hookChoices.items.map(i=>[i.text,i.box?.button[1],i.displayText]);
 assert.equal(h.state.hookChoices.buttonGeometry,true);
 assert.deepEqual(items(),[['矢は刺さらなかった',undefined,undefined],['戻る',80,'返回']]);
 send('add','a',{text:'箭没刺中'});box('a',40);
 assert.deepEqual(items(),[['矢は刺さらなかった',40,'箭没刺中'],['戻る',80,'返回']]);
 send('clear');send('add','u',{text:'劇本外のボタン'});box('u',10);
 assert.equal(h.state.hookChoices,null);
 clearTimeout(h.choiceTimer);
});

test('Naninovel resolves neighboring 64-bit playlist references separately and rejects duplicate identities',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'playlist-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const folder=path.join(root,'Demo_Data','StreamingAssets','aa','StandaloneWindows64');
 fs.mkdirSync(folder,{recursive:true});
 const exe=path.join(root,'Demo.exe'),file=path.join(folder,'naninovel-scripts_assets_trial.bundle');
 const {bundles}=require('./helpers/naninovel-bundle.cjs');
 const base=4910000000000000000n;
 fs.writeFileSync(file,bundles([base,base+1n])[0]);
 const model=models.read(root,exe,'naninovel');
 const body=scenes=>scenes?.flatMap(s=>s.records.filter(r=>r.kind==='dialogue').map(r=>[r.speaker,r.text]));
 assert.deepEqual(body(model),[['AnAn','【エマを疑え】！'],['Haru','次の台詞です。']]);
 // Two RefIds really sharing an id are invalid even when their text differs.
 fs.writeFileSync(file,bundles([base,base])[0]);
 const reader=require('../services/original-engines/naninovel.cjs');
 assert.deepEqual(body(reader.semanticScenes(root,root,{exactRid:true})),[]);
});
