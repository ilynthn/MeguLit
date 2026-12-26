// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 云端实测四部没校准过的游戏：选项由游戏自己画，文字流里没有，或者要靠 Windows 的日文识别去找位置，而多数中文 Windows
   没装它。玩家看到的选项既没有注音也没有译文。现在在游戏画面上找选项，用随包带的识别模型读字，注音和译文画在旁边，选项仍是游戏的。 */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),Look=require('../core/choice-look.cjs'),Rows=require('../core/engine-text-rows.cjs');
const {live}=require('./helpers/engine-body-live.cjs');
const ROOT=path.join(__dirname,'..'),win={skip:process.platform!=='win32',timeout:300000};
const box=(text,x,y,w=313,h=30)=>({text,x0:x,y0:y,x1:x+w,y1:y+h}),TWO=[box('このまま話を続ける',480,204),box('いいから話を飛ばす',478,286)];
const shown=g=>g.hook.state.hookChoices?.items.map(i=>[i.text,i.x0,i.y0])||null;

function rig(t,engine='bgi'){
 t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.now()});
 const g=live(t,Profiles.profileFor({engine,exe:'game.exe'})),asked=[];g.hook.enabled=true;g.hook.locateChoices=()=>{};
 g.hook.lookChoices=(bottom,line,emptied)=>asked.push({bottom,line,emptied});
 const say=(n,text)=>B.receive(g.hook,`ToMe_DRAWRUN engine=${engine} body=${n} at=0 canvas=1280,720 size=24 color=ffffffff pen=${[...text].map((_,i)=>`${300+i*24},590,24`).join(';')} text=${text}`);
 const clear=n=>B.receive(g.hook,`ToMe_DRAWRUN engine=${engine} cleared=${n}`);
 const see=items=>g.hook.choiceBoxes({type:'hookChoiceBoxes',look:true,sw:1280,sh:720,items,status:items.length?'found':'miss'});
 return {...g,asked,say,clear,see,tick:ms=>t.mock.timers.tick(ms)};
}

test('这一页清空后没有下一句，剧本也没有选项：在画面上找到的两个选项带上注音和译文，字仍是游戏的；下一句来了就收走',t=>{
 const g=rig(t);g.say(1,'それは、とある夜のことだった。');g.hook.deliverSource('それは、とある夜のことだった。','live');
 g.clear(1);g.tick(1000);
 assert.equal(g.asked.length,1);assert.equal(g.asked[0].emptied,true);assert.ok(g.asked[0].bottom>.7&&g.asked[0].bottom<.8,'只看对话框和名牌上方');
 g.see([]);assert.equal(shown(g),null);/* 还在淡入：原生端一直看着，出来了就报 */
 g.see(TWO);assert.deepEqual(shown(g),TWO.map(i=>[i.text,i.x0,i.y0]));assert.equal(g.hook.state.hookChoices.drawn,true,'注音画在字的上方');
 g.say(2,'次の夜。');g.hook.source({type:'hookSource',text:'次の夜。',sourceName:'MeguLitBody',origin:'live'},'MeguLitBody');assert.equal(shown(g),null);
});

test('选项出来时那一句还留在框里：停在这一句上就看一次；点了没有下一句再看，选项不在了就收走',t=>{
 const g=rig(t);g.say(1,'お誕生っすか？　お戻りっすか？');Look.later(g.hook,true);g.tick(1600);
 assert.deepEqual(g.asked.map(a=>a.line),[true]);g.see(TWO);assert.equal(shown(g).length,2);
 Look.later(g.hook,false);g.tick(1300);assert.deepEqual(g.asked.map(a=>a.line),[true,false]);g.see([]);assert.equal(shown(g),null);
});

test('点了选项：注音和译文跟着这一下就收走，不留在下一个画面上；其实没点中，再看一次又回来',t=>{
 const g=rig(t);g.say(1,'お誕生っすか？　お戻りっすか？');Look.later(g.hook,true);g.tick(1600);g.see(TWO);assert.equal(shown(g).length,2);
 Look.later(g.hook,false);assert.equal(shown(g),null);
 g.tick(1300);g.see(TWO);assert.equal(shown(g).length,2);
});

test('快进到选项：游戏已经清掉的那一句不再送给阅读器，不会盖在选项上；还在页面上的照送',t=>{
 for(const cleared of [true,false]){
  const g=rig(t),said=[];g.place.hidden=l=>g.hook.placedHidden(l.text,l);g.hook.deliverSource=(text,origin)=>said.push([text,origin]);
  g.say(1,'それは、とある夜のことだった。');g.tick(50);if(cleared)g.clear(1);g.tick(500);g.tick(400);
  assert.deepEqual([...new Set(said.filter(s=>s[1]==='placement').map(s=>s[0]))],cleared?[]:['それは、とある夜のことだった。']);t.mock.timers.reset();
 }
});

test('选项的底板跟着选项一起报给阅读器，译文就排在底板里；有一个选项不在底板上就都不报；校准过的游戏照旧',t=>{
 const plates=[[377,187,902,248],[377,267,902,328]],rows=(g,items,p)=>{g.hook.choiceBoxes({type:'hookChoiceBoxes',look:true,sw:1280,sh:720,items,plates:p,status:'found'});return g.hook.state.hookChoices.items.map(i=>i.row);};
 const g=rig(t);g.say(1,'お誕生っすか？　お戻りっすか？');
 assert.deepEqual(rows(g,TWO,plates),plates);g.hook.clearChoices('test');assert.deepEqual(rows(g,TWO,plates.slice(0,1)),[undefined,undefined]);
 g.hook.clearChoices('test');const asked=[box('どうして戻ってきたのか',480,140),...TWO];/* 徒花異譚（徒花异谭）：题目写在画面上，没有底板，宽度跟着选项的底板 */
 assert.deepEqual(rows(g,asked,plates),[[377,140,902,170],...plates]);g.hook.clearChoices('test');assert.deepEqual(rows(g,[...TWO,box('やめる',480,400)],plates),[undefined,undefined,undefined]);
 const m={items:TWO,plates};assert.equal(Look.plates({profile:{engine:'bgi'}},m),m);
});

test('读档直接落在选项上，一句台词都还没有：看整个画面；剧本认得的选项用剧本的字，标题菜单和剧本里没有的不算',t=>{
 const rooms=['自分の教室へ','体育館へ','高島の教室へ','屋上へ'],read=['白分の教室へ','体育館へ','高島の_教室へ','屋上'].map((s,i)=>box(s,180,157+i*75,200,24));
 for(const [groups,items,want] of [[[],TWO,TWO.map(i=>i.text)],[[],[box('はじめから',500,300),box('つづきから',500,360)],null],
  [[{options:[{text:'はい'},{text:'いいえ'}]},{options:rooms.map(text=>({text}))}],read,rooms],[[{options:rooms.map(text=>({text}))}],TWO,null]]){
  const g=rig(t);if(groups.length)g.hook.scriptSync={groups,choiceGroup:()=>null};
  Look.later(g.hook,false);g.tick(200);assert.equal(g.asked.length,1);assert.equal(g.asked[0].bottom,1,'整个画面');
  g.see(items);assert.deepEqual(shown(g)?.map(i=>i[0])||null,want);t.mock.timers.reset();
 }
});

test('台词那个场景已经没了：回到标题菜单不当选项，出来的真选项照认',t=>{
 for(const [items,want] of [[TWO,TWO.map(i=>i.text)],[[box('はじめから',500,300),box('つづきから',500,360)],null]]){
  const g=rig(t);g.say(1,'それは、とある夜のことだった。');g.hook.lineAway=true;Look.later(g.hook,false);g.tick(200);assert.equal(g.asked.length,1);
  g.see(items);assert.deepEqual(shown(g)?.map(i=>i[0])||null,want);t.mock.timers.reset();
 }
});

test('选项上开着历史记录：看不见选项不等于没了，关掉后不用重新认；没有这种页面时看不见就收走',t=>{
 for(const over of [true,false]){
  const g=rig(t);g.say(1,'お誕生っすか？　お戻りっすか？');Look.later(g.hook,true);g.tick(1600);g.see(TWO);assert.equal(shown(g).length,2);
  g.hook.pageOver=over;g.see([]);assert.equal(shown(g)?.length,over?2:undefined);t.mock.timers.reset();
 }
});

test('读错一两个字的选项换成剧本原文；太短的不猜；没有剧本时，有字读不准的选项不给注音',t=>{
 const real=['鏡の事を考えてた','司の事を考えてた'],read=['鏡の事を考しえてた','司の事を考ええた'].map((s,i)=>({...box(s,284,332+i*160,420,38),sure:.5+i*.45}));
 for(const [groups,items,want,doubt] of [
  [[['司の事を言ってた','鏡の事を言ってた'],real],read,real,[undefined,undefined]],
  [[['いえ','はは']],[box('いいえ',500,300),box('はい',500,360)],['いいえ','はい'],[undefined,undefined]],
  [[],read,read.map(i=>i.text),[true,undefined]]]){
  const g=rig(t);g.say(1,'お誕生っすか？　お戻りっすか？');if(groups.length)g.hook.scriptSync={groups:groups.map(o=>({options:o.map(text=>({text}))})),choiceGroup:()=>null};
  Look.later(g.hook,false);g.tick(200);g.see(items);
  assert.deepEqual(shown(g)?.map(i=>i[0]),want);assert.deepEqual(g.hook.state.hookChoices.items.map(i=>i.doubt),doubt);t.mock.timers.reset();
 }
});

test('同一个选项先读准、后来一次读得没把握：注音留着；换了字或换了地方的照旧不给',t=>{
 const g=rig(t);g.say(1,'お誕生っすか？　お戻りっすか？');
 const read=(sure,text='お戻りっす',y=250)=>{Look.later(g.hook,false);g.tick(1300);g.see([{...box('お誕生っす',332,247,250),sure:.99},{...box(text,698,y,240),sure}]);return g.hook.state.hookChoices.items[1].doubt;};
 assert.equal(read(.7),true);assert.equal(read(.97),undefined);assert.equal(read(.7),undefined);assert.equal(read(.7),undefined);
 assert.equal(read(.7,'お房りっす'),true);read(.97);assert.equal(read(.7,'お戻りっす',400),true);
});

test('上一页还没认完，下一句已经来了：迟到的结果不画',t=>{
 const g=rig(t);g.say(1,'お誕生っすか？　お戻りっすか？');Look.later(g.hook,false);g.tick(200);const id=g.hook.choiceLookId;Look.later(g.hook,true);
 g.hook.choiceBoxes({type:'hookChoiceBoxes',look:true,id,sw:1280,sh:720,items:TWO,status:'found'});assert.equal(shown(g),null);
 g.tick(400);g.hook.choiceBoxes({type:'hookChoiceBoxes',look:true,id:g.hook.choiceLookId,sw:1280,sh:720,items:TWO,status:'found'});assert.equal(shown(g).length,2);
});

test('快进中不看；引擎自己会报选项的游戏不看；没开这一层的游戏不看',t=>{
 const g=rig(t);g.say(1,'それは、とある夜のことだった。');
 g.hook.skipKey=true;Look.later(g.hook,true);g.tick(1600);assert.equal(g.asked.length,0);g.hook.skipKey=false;
 Rows.receive(g.hook,'ToMe_ENGINE_TEXT engine=bgi ev=text role=choice id=1 x=1 y=1 size=20 canvas=1280x720 hidden=1 text=行く');Rows.receive(g.hook,'ToMe_ENGINE_TEXT engine=bgi ev=gone id=1');
 Look.later(g.hook,true);g.tick(1600);assert.equal(g.asked.length,0);
 g.hook.engineTextRows=null;g.hook.profile={engine:'bgi'};Look.later(g.hook,true);g.tick(1600);assert.equal(g.asked.length,0);
});

test('Light.vn 的单个按钮「こうげき」：引擎说出字和位置，带上注音和译文，不重画日文；按钮没了就收走',async t=>{
 const g=live(t,Profiles.profileFor({engine:'lightvn',exe:'game.exe'})),P='ToMe_ENGINE_TEXT engine=lightvn ',wait=()=>new Promise(r=>setImmediate(r));g.hook.enabled=true;
 Rows.receive(g.hook,P+'ev=kept id=k0 box=350,324,96,29 canvas=1280x720 text=こうげき');await wait();
 assert.deepEqual(shown(g),[['こうげき',350,324]]);assert.equal(g.hook.state.hookChoices.drawn,true);
 assert.equal(g.hook.state.hookGlyphExtras,undefined);
 Rows.receive(g.hook,P+'ev=gone id=k0');await wait();assert.equal(shown(g),null);
});

function build(t){
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'choice-look-'));t.after(()=>fs.rmSync(work,{recursive:true,force:true}));
 const fw=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319'),meta=path.join(process.env.SystemRoot,'System32','WinMetadata');
 const files=JSON.parse(fs.readFileSync(path.join(ROOT,'native','native-builds.json'),'utf8')).find(x=>x.name==='galwindowbridge').sources.filter(f=>f.endsWith('.cs'));
 const refs=['System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Web.Extensions.dll',
  ...['System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Runtime.InteropServices.WindowsRuntime.dll'].map(f=>path.join(fw,f)).filter(fs.existsSync),
  ...fs.readdirSync(meta).filter(f=>f.endsWith('.winmd')).map(f=>path.join(meta,f))];
 const make=(main,out,extra=[])=>{const r=spawnSync(path.join(fw,'csc.exe'),['/nologo','/optimize+','/langversion:5','/codepage:65001','/platform:x64','/main:'+main,'/out:'+path.join(work,out),
  ...refs.map(f=>'/reference:'+f),...files.map(f=>path.join(ROOT,f)),...extra],{encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:4*1024*1024});assert.equal(r.status,0,r.stdout+r.stderr);return path.join(work,out);};
 return {work,make,run:(exe,...a)=>spawnSync(exe,a,{encoding:'utf8',windowsHide:true,timeout:120000}).stdout.split(/\r?\n/)};
}
test('画面上哪几行是选项：竖排的两个、并排的两个；段落、设置页、单张字卡不是',win,t=>{
 const b=build(t),out=Object.fromEntries(b.run(b.make('ChoiceLookReplay','groups.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]),'--groups').filter(Boolean).map(l=>l.split(' ')));
 assert.deepEqual(out,{column:'0,1',row:'0,1',paragraph:'',settings:'',confirm:'0,1',card:''});
});

test('什么时候去认字：画面不变就不认；菜单出来、站稳了才认一次；淡入等它停；樱花一直飘也不耽误；来回闪的不会一直认',win,t=>{
 const b=build(t);assert.deepEqual(b.run(b.make('ChoiceLookReplay','moment.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]),'--moment').filter(Boolean),
  ['still 1','menu 1 21','fade 1 28','petals 7 20 24','blink few']);
});

test('认字模型正忙着读另一张画面时来了选项：窗口那一头不等它，藏起来的阅读层照样能回来（Light.vn 开头几句对话框空了半分钟）',win,t=>{
 const b=build(t),ms=Number(b.run(b.make('ChoiceLookReplay','busy.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]),'--busy')[0]);
 assert.ok(ms<1000,'等了 '+ms+' 毫秒');
});

test('台词还在时一秒只看四次，菜单出来才加密；点了之后看得密；截一次很慢的游戏少看，截图最多占十二分之一的时间',win,t=>{
 const b=build(t),[still,menu,click,slow,slowClick]=b.run(b.make('ChoiceLookReplay','pace.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]),'--pace')[0].split(' ').map(Number);
 assert.ok(still<=40,'十秒 '+still);assert.ok(menu>still&&menu<=still+16,'菜单出来 '+menu);assert.ok(click>=75&&click<=90,'点了之后 '+click);assert.ok(slow*20<=10000/12&&slowClick*20<=10000/12,slow+' '+slowClick);
});

test('剧本里的四个选项有两个没读对：按顺序落在剩下的那两行上；画面上行数不够时只画读出来的，两个选项不会叠在同一行',win,t=>{
 const b=build(t),out=Object.fromEntries(b.run(b.make('ChoiceLookReplay','known.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]),'--known').filter(Boolean).map(l=>[l.split(' ')[0],l.split(' ')[1].split(',')]));
 assert.deepEqual(out,{four:['体育館へ@295','屋上へ@490','自分の教室へ@201','高島の教室へ@393'],three:['自分の教室へ@157']});
});

test('选项的底板：两块底板的边都找得到，直接写在画面上的字没有底板',win,t=>{
 const b=build(t),exe=b.make('ChoiceLookReplay','plates.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]);b.run(exe,'--draw',b.work);
 const plates=boxes=>b.run(exe,'--plates',path.join(b.work,'menu.png'),boxes).find(l=>l.startsWith('PLATES ')).slice(7);
 const got=plates('480,204,252,30;480,284,252,30').split(';').map(p=>p.split(',').map(Number)),want=[[370,190,910,246],[370,270,910,326]];
 assert.equal(got.length,2);got.forEach((p,i)=>p.forEach((v,k)=>assert.ok(Math.abs(v-want[i][k])<=2,JSON.stringify(got))));
 assert.equal(plates('560,694,60,15;670,694,60,15'),'none');
});

test('题目没有底板、选项的底板是切角的、第一块正亮着：两块底板照样找得到；缺底板的不是最上面那行就不算',win,t=>{
 const b=build(t),exe=b.make('ChoiceLookReplay','plates.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]);b.run(exe,'--draw',b.work);
 const plates=boxes=>b.run(exe,'--plates',path.join(b.work,'asked.png'),boxes).find(l=>l.startsWith('PLATES ')).slice(7);
 const all=plates('480,134,300,30;480,187,252,30;480,253,252,30'),got=all.split(';').map(p=>p.split(',').map(Number)),want=[[210,173,1070,229],[210,239,1070,295]];
 assert.equal(got.length,2,all);got.forEach((p,i)=>p.forEach((v,k)=>assert.ok(Math.abs(v-want[i][k])<=8,all)));
 assert.equal(plates('480,187,252,30;480,253,252,30;480,400,252,30'),'none');
 /* 2026-12-26 徒花異譚（徒花异谭）: 另一个选项是「…………」，只读得到题目和一个选项：那一块底板照样要找到 */
 const one=plates('480,134,300,30;480,253,252,30').split(';');assert.equal(one.length,1,one.join(';'));one[0].split(',').forEach((v,k)=>assert.ok(Math.abs(v-want[1][k])<=8,one[0]));
});

test('题目和一个有底板的选项（另一个是读不出字的「…………」）：译文照样排在底板里',t=>{
 const g=rig(t);g.say(1,'お誕生っすか？　お戻りっすか？');
 const see=(items,plates)=>{g.hook.choiceBoxes({type:'hookChoiceBoxes',look:true,sw:1280,sh:720,items,plates,status:'found'});return g.hook.state.hookChoices;};
 const plate=[377,187,902,248],asked=box('どうして戻ってきたのか',480,140);
 assert.deepEqual(see([asked,TWO[0]],[plate])?.items.map(i=>i.row),[[377,140,902,170],plate]);
});

/* the models are not in the repository: MEGULIT_TEXT_MODELS is a folder with both, as tools/package-text-detect.ps1 fetches them */
const models=process.env.MEGULIT_TEXT_MODELS||path.join(ROOT,'native','text-detect');
test('没有 Windows 日文识别也读得出：两个画成图的选项一字不差，上一句就在的工具栏不算；已知的短选项「屋上へ」找得到位置',
 {...win,skip:win.skip||!fs.existsSync(path.join(models,'japan_PP-OCRv4_rec_infer.onnx'))},t=>{
 const b=build(t);b.run(b.make('ChoiceLookReplay','draw.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]),'--draw',b.work);
 const exe=b.make('GalWindowBridge','bridge.exe');fs.mkdirSync(path.join(b.work,'text-detect'));
 for(const f of ['ch_PP-OCRv4_det_infer.onnx','japan_PP-OCRv4_rec_infer.onnx'])fs.copyFileSync(path.join(models,f),path.join(b.work,'text-detect',f));
 const json=lines=>JSON.parse(lines.filter(l=>/^[\[{]"?/.test(l)&&!/onnxruntime/.test(l)).at(-1)),at=f=>path.join(b.work,f);
 assert.deepEqual(json(b.run(exe,'--look-choices','0.74',at('line.png'),at('menu.png'))).map(i=>i.text),['このまま話を続ける','いいから話を飛ばす']);
 assert.deepEqual(json(b.run(exe,'--look-choices','1',at('line.png'),at('line.png'))),[]);
 const quiet=json(b.run(exe,'--look-choices','0.74',at('line.png'),at('quiet.png')));assert.deepEqual(quiet.map(i=>i.text),['シロが戻ってきてよかった','クロが戻ってきてよかった'],'ロ 不认成汉字的口');
 const known=json(b.run(exe,'--choice-file',at('hit.png'),'屋上へ|体育館へ'));
 assert.deepEqual([known.items.map(i=>i.text),known.missed],[['屋上へ'],['体育館へ']]);
 assert.ok(Math.abs(known.items[0].x0-480)<15&&Math.abs(known.items[0].y0-200)<15,JSON.stringify(known.items));
 assert.deepEqual(json(b.run(exe,'--look-choices','1',at('line.png'),at('rimmed.png'))).map(i=>i.text),['鏡の事を考えてた','体育館に行こう'],'白边细字压在画上');
 const small=json(b.run(exe,'--choice-file',at('small.png'),'自分の教室へ|体育館へ|高島の教室へ|屋上へ'));assert.deepEqual(small.missed,[],'800x600 的小字');
 assert.deepEqual(small.items.map(i=>i.text).sort(),['体育館へ','屋上へ','自分の教室へ','高島の教室へ'].sort());assert.equal(json(b.run(exe,'--look-choices','1',at('small.png'))).length,4);
});

test('一段时间没看选项：两个识别模型放掉，内存还回去，下次照样读得出；盖住原文的模式开着时检测模型留着',
 {...win,skip:win.skip||!fs.existsSync(path.join(models,'japan_PP-OCRv4_rec_infer.onnx'))},t=>{
 const b=build(t),exe=b.make('ChoiceLookReplay','idle.exe',[path.join(__dirname,'helpers','ChoiceLookReplay.cs')]);b.run(exe,'--draw',b.work);
 const row=b.run(exe,'--idle',models,path.join(b.work,'menu.png')).find(l=>l.startsWith('IDLE '));t.diagnostic(row);const [,used,idle,device,gone,cover,again]=row.split(' ');
 assert.deepEqual([device,gone,cover],['cpu','released','kept']);assert.match(again,/^このまま話を続ける/);assert.ok(+idle<+used*.6,`${used} MB -> ${idle} MB`);
});
