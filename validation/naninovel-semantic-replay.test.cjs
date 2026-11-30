// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {trial,install}=require('./helpers/naninovel-model.cjs');
const profile=require('../core/profiles/index.cjs');
const models=require('../services/script-model.cjs');
const {HookNative}=require('../core/hook-native.cjs');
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
 assert.deepEqual(scene.choices.map(g=>g.options),[[{text:'矢は刺さらなかった',target:'Judge1-4-4'},{text:'戻る',target:undefined}]]);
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
