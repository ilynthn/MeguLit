'use strict';
/* E530 (DDLC Plus: boot prompt stayed in the reader on the main menu): the reader is cleared once the game leaves the
   dialogue screen (shown line's stream silent 12 s + three different short labels on other streams), never during dialogue. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {HookNative}=require('../core/hook-native.cjs');
function fixture(){let now=1000;const out=[];const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>out.push(m),()=>{},()=>now);h.trace=()=>{};h.send=()=>{};
 const threads=list=>{h.state.hookThreads=list;return h.leaveCheck();};return {h,out,threads,tick:ms=>{now+=ms;},cleared:()=>out.some(m=>m.hookSource===''&&m.hookSourceOrigin==='leave')};}
const sel={id:'a',selected:true,sample:'Press HELP key to show the help screen.'};
test('menu labels after a silent dialogue stream clear the reader',()=>{const f=fixture();f.h.lastSource='Press HELP key to show the help screen.';f.h.lastSourceAt=1000;
 f.threads([sel,{id:'b',sample:''}]);f.tick(3000);f.threads([sel,{id:'b',sample:'New Game'}]);f.threads([sel,{id:'b',sample:'Load Game'},{id:'c',sample:'Settings'}]);
 assert.equal(f.cleared(),false,'not before 12 s');f.tick(10000);assert.equal(f.threads([sel,{id:'b',sample:'Load Game'},{id:'c',sample:'Settings'}]),true);assert.equal(f.cleared(),true);assert.equal(f.h.lastSource,'');
 assert.equal(f.threads([sel,{id:'b',sample:'Extras'}]),false,'only once');});
test('a slow reader, clocks and prose on other streams never clear',()=>{const f=fixture();f.h.lastSource='「今日はいい天気だね」';f.h.lastSourceAt=1000;
 for(let i=0;i<20;i++){f.tick(5000);f.threads([sel,{id:'clock',sample:'12:'+(10+i)},{id:'log',sample:'He walked slowly to the station and waited there for a while.'}]);}
 assert.equal(f.cleared(),false);});
test('labels that arrive with the line do not count after a new line',()=>{const f=fixture();f.h.lastSource='x';f.h.lastSourceAt=1000;
 f.threads([sel,{id:'b',sample:'Auto'},{id:'c',sample:'Skip'},{id:'d',sample:'Save'}]);f.h.lastSource='「次の台詞」';f.h.lastSourceAt=2000;f.tick(20000);
 assert.equal(f.threads([sel,{id:'b',sample:'Auto'},{id:'c',sample:'Skip'},{id:'d',sample:'Save'}]),false);});
/* 2026-12-26 うみねこのなく頃に（海猫鸣泣之时）, a game with a seed: the menu opened and closed over a line, and the line stayed away; the samples are its log's */
test('the names of fonts and archives a game asks for are no menu: the line being read stays, a real menu still clears it',()=>{const f=fixture();f.h.lastSource='もう一杯頼む。';f.h.lastSourceAt=1000;
 const beside=['ＭＳ ゴシック','arc.nsa','ＭＳ ゴシックＭＳ ゴシック','arc.nsaarc.nsa','00152_arc.nsa_alloc.bin'];
 for(let i=0;i<40;i++){f.tick(1000);f.threads([sel,{id:'w',sample:beside[i%beside.length]}]);}
 assert.equal(f.cleared(),false);assert.equal(f.h.lastSource,'もう一杯頼む。');
 for(const sample of ['画面フォント','文字速度','バージョン情報'])f.threads([sel,{id:'w',sample}]);assert.equal(f.cleared(),true);});
/* 2026-12-26 CLANNAD（克兰娜德）: the menu closed over a line, or 14 s on it, and the line was gone until the next one; the labels are its log's */
test('the names a script gives its scenes and pictures are no menu: the line stays, a menu in English still clears it',()=>{
 for(const names of [['KUROSIRO','_system_adv','jazhjazh♪'],['seen6900','_system_cancel','★★exワイプした']]){
  const f=fixture();f.h.lastSource='雪…';f.h.lastSourceAt=1000;
  for(let i=0;i<30;i++){f.tick(1000);f.threads([sel,{id:'w',sample:names[i%3]}]);}
  assert.equal(f.cleared(),false,names.join());
  for(const sample of ['LOAD','SAVE01','CONFIG'])f.threads([sel,{id:'w',sample}]);assert.equal(f.cleared(),true);
 }
 for(const x of ['bgm101','b_bg204','_00menu','mw_name'])assert.equal(HookNative.leaveLabel(x),false,x);
 for(const x of ['New Game','Load','OPTIONS','SAVE01','BGM','Stage2','AUTO MODE'])assert.equal(HookNative.leaveLabel(x),true,x);
});
test('leaveLabel and the side-by-side switch',()=>{assert.equal(HookNative.leaveLabel('タイトルメニュー'),true);assert.equal(HookNative.leaveLabel('12:30'),false);assert.equal(HookNative.leaveLabel('「そうだね」'),false);
 assert.match(fs.readFileSync(path.join(__dirname,'..','desktop','src','main.rs'),'utf8'),/MEGULIT_SIDE_BY_SIDE/);});
test('a page the engine says it has not cleared is not left while its options are being read',()=>{
 /* KAG3 options page: the text stream is silent as long as the player thinks, and the options' own characters are the only thing the other
    streams carried */
 const Profiles=require('../core/profiles/index.cjs'),TP=require('../core/text-paths.cjs');
 const say=(f,line,text)=>f.h.charRects(TP.formatChars({engine:'krkr',line,hidden:!!text,sw:640,sh:480,rects:[...text].map((c,i)=>[24+i*20,30,20,24]),text}));
 const option=(f,i,text)=>f.h.charRects(TP.formatChars({engine:'krkr',line:i+1,hidden:false,sw:640,sh:480,rects:[...text].map((c,k)=>[24+k*20,60+i*30,20,24]),role:'choice',id:'L0:'+i,text}));
 const read=f=>{for(const sample of ['海を見','を見','行く','を見に行','行く','を見']){f.tick(4000);f.threads([sel,{id:'k',sample}]);}};
 const start=()=>{const f=fixture();f.h.profile=Profiles.profileFor({engine:'kirikiri'});f.h.lastSource='どちらへ行こうか。';f.h.lastSourceAt=1000;say(f,10,'どちらへ行こうか。');option(f,0,'海を見に行く');option(f,1,'山を見に行く');return f;};
 const f=start();read(f);assert.equal(f.cleared(),false);
 /* the text locator's lines still come in beside the engine's own */
 assert.doesNotThrow(()=>f.h.pageLine({type:'hookEngineLine',engine:'krkr',text:'海を見に行く'}));assert.equal(f.h.lastSource,'どちらへ行こうか。');
 /* the game cleared it and went on to a menu: inferred as before */
 say(f,10,'');read(f);assert.equal(f.cleared(),true);
 /* another line stands: it says nothing about the one the reader shows */
 const g=start();say(g,11,'朝だ。');read(g);assert.equal(g.cleared(),true);
});
test('KEMCO: the page its message component still reports is not left while menu strings change elsewhere',()=>{
 /* レイジングループ in learning mode: the drawn line went 12 s after it came, because other TextMeshes carried debug menu strings */
 const {UnityKemcoSource,PREFIX,SHA}=require('../core/unity-kemco-source.cjs'),owner={pid:42,started:'638000000000000000'};
 const f=fixture();let clock=0;const kemco=new UnityKemcoSource({now:()=>clock,scope:()=>'a'.repeat(32),onSource:()=>true});kemco.configure(true);
 const page=n=>kemco.accept(PREFIX+['a'.repeat(32),n,-7,'full',SHA,owner.pid,owner.started,Buffer.from('「（ぺこり）」').toString('base64')].join('\t'));
 f.h.textPath={kemco};f.h.lastSource='「（ぺこり）」';f.h.lastSourceAt=1000;page(1);
 const menu=[sel,{id:'b',sample:'チュートリアル'},{id:'c',sample:'デバッグ実行'},{id:'d',sample:'テスト実行'}];
 for(let i=2;i<=40;i++){f.tick(1000);clock+=100;page(i);f.threads(i%2?menu:[sel,{id:'b',sample:'最初期オートセーブ'},{id:'c',sample:'チュートリアル選択'},{id:'d',sample:'Load'}]);}
 assert.equal(f.cleared(),false,'the heartbeat of the shown page holds the line');
 /* the game's menu stands over the line for longer than that: the component says so, and the line is still there when it closes */
 for(let i=41;i<=80;i++){f.tick(1000);clock+=100;kemco.accept(PREFIX+['a'.repeat(32),i,0,'gone',SHA,owner.pid,owner.started,''].join('\t'));f.threads(i%2?menu:[sel,{id:'b',sample:'セーブ'},{id:'c',sample:'ロード'},{id:'d',sample:'Config'}]);}
 assert.equal(f.cleared(),false,'a page under the game\'s menu is not left');
 clock+=600;f.tick(1000);f.threads(menu);f.threads([sel,{id:'b',sample:'Title'},{id:'c',sample:'Extras'},{id:'d',sample:'Album'}]);
 assert.equal(f.cleared(),true,'without the heartbeat the ordinary inference applies again');
});
test('打开游戏自带的回想看了十几秒再退回，当前句还在；真的回到标题后照旧清掉',()=>{
 /* YU-RIS: the engine says when its log is up (core/engine-log.cjs); the names in the log's rows are what the other streams carried meanwhile */
 const EngineLog=require('../core/engine-log.cjs'),f=fixture();f.h.lastSource='「いらない！出ていって！」';f.h.lastSourceAt=1000;
 const names=['アリエッタ','ルーラント','はじめ','ミヤコ','カネア','ネアア'];
 f.threads([sel,{id:'k',sample:''}]);f.tick(4000);EngineLog.receive(f.h,'ToMe_ENGINE_LOG engine=yuris ev=open');
 for(const sample of names){f.tick(2500);f.threads([sel,{id:'k',sample}]);}
 EngineLog.receive(f.h,'ToMe_ENGINE_LOG engine=yuris ev=close');f.h.engineLog.open=false;clearTimeout(f.h.engineLog.timer);
 for(const sample of names.slice(0,4)){f.tick(1000);f.threads([sel,{id:'k',sample}]);}
 assert.equal(f.cleared(),false,'the line the log was opened over is still the current one');
 f.tick(9000);f.threads([sel,{id:'k',sample:'New Game'}]);assert.equal(f.cleared(),true,'the game went to its menu afterwards');
});
