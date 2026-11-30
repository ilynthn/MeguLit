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
test('Trial04 用同一处理器收集带和不带跳转的按钮；选项体里的等待不会拆组',()=>{
 const {playlist}=require('../services/original-engines/naninovel-rows.cjs');
 const scene=playlist(trial());
 assert.deepEqual(scene.choices.map(g=>g.options),[[{text:'矢は刺さらなかった',target:'Judge1-4-4'},{text:'戻る',target:undefined}]]);
});
test('同层 @wait、阻塞 @print 和 @stop 分隔选项，各处理器分别收集',()=>{
 const {source}=require('../services/original-engines/naninovel-rows.cjs');
 const script=['@choice "一"','@choice "二" handler:Trial','@stop','@choice "三"','@wait 1',
  '@choice "四"','@print "続ける" waitInput:false','@choice "五"','@print "待つ"','@choice "六"'].join('\n');
 assert.deepEqual(source('menus',script).choices.map(g=>g.options.map(o=>o.text)),[['一'],['二'],['三'],['四','五'],['六']]);
});
