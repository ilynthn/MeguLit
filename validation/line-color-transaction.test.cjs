// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {HookNative}=require('../core/hook-native.cjs');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');

const f_=(classes,name,value)=>classes.has(name)?value:undefined;
function fixture(t,prefs={}){
 t.mock.timers.enable({apis:['setTimeout']});
 const classes=new Set(),vars=new Map(),preferences={textColor:'#ffffff',readTextColor:'#ffff00',autoGameStyle:true,...prefs};
 const document={documentElement:{style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)}},head:{append(){}},
  body:{classList:{toggle(c,on){on?classes.add(c):classes.delete(c);},contains:c=>classes.has(c)}},
  querySelector:()=>null,querySelectorAll:()=>[],createElement:()=>({}),addEventListener(){}};
 const b={galStatus(){},galPreferences:()=>preferences,galLayoutInfo:()=>({clientWidth:1280,clientHeight:720}),previewGalPosition(){}};
 const window={__megulitChinese:b,devicePixelRatio:1,__megulitTranslateRequest(){}};
 const ctx={window,document,MutationObserver:class{observe(){}},getComputedStyle:()=>({getPropertyValue:()=>'',fontSize:'28px'}),Date,setTimeout,clearTimeout};
 vm.createContext(ctx);
 vm.runInContext(read('web/reader/modules/game-style.js'),ctx);window.MeguLitGameStyle=ctx.MeguLitGameStyle;
 for(const f of ['island-source','hook-reader','text-position'])vm.runInContext(read('web/reader/modules/'+f+'.js'),ctx);
 let now=100000;const events=[];
 const route=m=>{events.push(m);if(m.type==='hookTextPos')b.textPosition(m);else b.galStatus(m);};
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-color-fixture-log'},route,()=>{},()=>now);
 hook.trace=()=>{};hook.send=()=>{};t.after(()=>hook.stop());
 const box={nvl:false,same:false,x0:120,y0:540,x1:1000,y1:540,size:28,sw:1280,sh:720,count:0};
 return {b,hook,window,preferences,events,classes,vars,
  source(text){now+=1000;hook.source({text,sourceName:'KiriKiriZ',origin:'live'},'');},
  draw(line,color,phase='begin',engine='krkr',text=''){hook.pageLine({type:'hookEngineLine',engine,line,phase,...box,...(color?{color}:{}),text});},
  status:m=>b.galStatus(m),color:()=>vars.get('--megulit-gal-line-color'),edge:()=>f_(classes,'megulit-line-edge',vars.get('--megulit-gal-line-edge')),glow:()=>f_(classes,'megulit-line-shadow',vars.get('--megulit-gal-line-shadow')),profile:p=>{ctx.MeguLitProfile={get:(k,d)=>k in p?p[k]:d};},
  tick(ms){now+=ms;t.mock.timers.tick(ms);}};
}

test('real hook source / draw route changes read yellow to unread white within one second',t=>{
 const f=fixture(t);
 f.status({hookSourceRead:true});f.source('既に読んだ日本語の台詞です。');f.draw(1,'#ffff00');f.draw(1,'#ffff00','end');
 assert.equal(f.color(),'#ffff00');
 f.source('まだ読んでいない日本語の台詞です。');
 assert.equal(f.classes.has('megulit-line-color'),false,'new source releases the previous draw before a fresh sample arrives');
 f.draw(2,'#ffffff');
 assert.equal(f.color(),'#ffffff','current engine white wins even when equal to the base colour');
 assert.equal(f.classes.has('megulit-line-read'),true,'a stale read marker cannot override the fresh draw');
 assert.ok(f.events.some(m=>m.hookSource==='まだ読んでいない日本語の台詞です。'));
 f.status({hookSourceRead:false});assert.equal(f.color(),'#ffffff');
});

/* 2026-12-24 装甲悪鬼村正（装甲恶鬼村正）: the game draws white glyphs with a grey copy to the right and below; the reader put its own black
   outline around them, so the replaced line stood out against the game's */
test('an engine that told the whole look of its glyphs gets no outline of the reader; the next line and the user\'s own colour do not inherit it',t=>{
 const f=fixture(t),copies=()=>f.vars.get('--megulit-gal-line-copies'),on=()=>f.classes.has('megulit-line-copies');
 const send=(text,at)=>f.b.lineStyleSample({text,style:{fill:'#ffffff',alpha:1,own:true,copies:{color:'#222222',at}}});
 send('右下に影のある白い文字です。',[[.1,0],[0,.1],[.1,.1]]);f.source('右下に影のある白い文字です。');
 assert.equal(on(),true);assert.equal(copies(),'0.1em 0em 0 #222222,0em 0.1em 0 #222222,0.1em 0.1em 0 #222222');assert.equal(f.color(),'#ffffff');
 f.source('何も分からない次の文章ですよ。');assert.equal(on(),false);assert.equal(copies(),undefined);
 send('縁も影もない文字だけの行です。',[]);f.source('縁も影もない文字だけの行です。');assert.equal(copies(),'none');
 f.preferences.colorSource='user';f.preferences.textColor='#ff8800';f.b.lineColorRepaint();assert.equal(on(),false,'the user picked the look');
});

test('dark text the engine drew without an outline gets neither the reader\'s outline nor its glow; light text and other engines keep them',t=>{
 const f=fixture(t);f.profile({'draw.inkIsText':true});
 f.source('紙の上に黒い字で書かれた文章です。');f.draw(1,'#000000');
 assert.deepEqual([f.color(),f.edge(),f.glow()],['#000000','transparent','none']);
 f.source('濃い紺色の字で書かれた文章です。');f.draw(2,'#22304e');
 assert.deepEqual([f.color(),f.edge(),f.glow()],['#22304e','transparent','none']);
 f.source('灰色がかった青い字で書かれた文章です。');f.draw(3,'#545a74');
 assert.deepEqual([f.color(),f.edge(),f.glow()],['#545a74','transparent','none']);
 f.source('暗い窓に白い字で書かれた文章です。');f.draw(4,'#ffffff');
 assert.deepEqual([f.color(),f.edge(),f.glow()],['#ffffff',undefined,undefined]);
 f.profile({});f.source('別のエンジンの濃い紺色の文章です。');f.draw(5,'#3c4a6a');
 assert.deepEqual([f.color(),f.edge(),f.glow()],['#3c4a6a',undefined,undefined]);
});

/* うたわれるもの 散りゆくものへの子守唄（受赞颂者 致逝者的摇篮曲）: dark brown letters on light paper, drawn on the GPU. The colour arrived and the
   reader took it for an outline: its own white letters stood on the paper */
test('the colour the GPU layer reads off the letters is theirs, near black too: late, and on the sentences above; white and pure black stay as they were',t=>{
 const {OverlayPlacement}=require('../core/overlay-placement.cjs'),{parseChars}=require('../core/text-paths.cjs');
 const f=fixture(t),placed=[],placement=new OverlayPlacement({send:m=>{placed.push(m);if(m.type==='textPlace'&&m.color)f.b.lineColorDrawn(m.text,m.color,undefined,m.look);}});
 placement.on=placement.hiding=true;placement.client=[1280,720];placement.profile={page:{lineColors:true}};
 const say=(line,text,color,extra='')=>placement.hook(parseChars('ToMe_CHARS engine=gpu line='+line+' hidden=1 sw=1280 sh=720 vx=0 vy=0 vw=1280 vh=720 n='+[...text].length+' rects='+[...text].map((c,i)=>[300+i*30,100+line*40,32,32].join()).join(';')+(color?' color='+color:'')+' em=28.0'+extra+' text='+text));
 f.source('明るい紙の上の茶色い文章です。');say(1,'明るい紙の上の茶色い文章です。','');assert.equal(f.color(),undefined);
 say(1,'明るい紙の上の茶色い文章です。','250f18');assert.deepEqual([f.color(),f.edge()],['#250f18','transparent'],'told again with its colour');
 f.source('暗い窓の上の白い文章です。');say(2,'暗い窓の上の白い文章です。','');assert.equal(f.color(),undefined,'white letters: the reader\'s own');
 f.source('色の欄が空の文章です。');say(3,'色の欄が空の文章です。','000000');assert.equal(f.color(),undefined,'a field nobody set is no colour');
 f.source('窓の上の緑色の文章です。');say(4,'窓の上の緑色の文章です。','80e0a0');assert.deepEqual([f.color(),f.edge()],['#80e0a0',undefined]);
 say(5,'読んだ文章。','250f18',' page=7 old=1');say(6,'次の文章。','80e0a0',' page=7');
 const old=placed.filter(m=>m.type==='textPlacePage').at(-1).lines[0];assert.deepEqual([old.text,old.color,old.look],['読んだ文章。','#250f18','none']);
 assert.equal(f.window.MeguLitGameStyle.linePaint(f.preferences,old.text,old.color,{fill:old.color,look:old.look}).color,'#250f18');
});

test('begin-before-source and source-before-begin both pair their own colour',t=>{
 const f=fixture(t);
 f.draw(1,'#ffff00');f.source('描画の後から届いた既読の文章です。');assert.equal(f.color(),undefined,'an early begin alone does not identify its source');
 f.draw(1,'#ffff00','end','krkr','描画の後から届いた既読の文章です。');assert.equal(f.color(),'#ffff00');
 f.source('描画より先に届いた未読の文章です。');f.draw(2,'#eeeeee');assert.equal(f.color(),'#eeeeee');
 f.draw(2,'#ffffff','end');assert.equal(f.color(),'#ffffff','final glyph sample refines this sentence');
 f.draw(2,undefined,'end');assert.equal(f.color(),'#ffffff','an absent end sample retains evidence from the same draw');
 f.draw(3,'#aabbcc');f.draw(3,'#abcdef','end','krkr','始めも終わりも先に届いた文章です。');f.source('始めも終わりも先に届いた文章です。');assert.equal(f.color(),'#abcdef');
});

test('late previous end, layout refresh and late previous begin cannot recolour the next sentence',t=>{
 const f=fixture(t);
 f.source('初めに表示された既読の文章です。');f.draw(1,'#ffff00');
 f.source('次に表示された未読の文章です。');assert.equal(f.color(),undefined);
 f.draw(1,'#ffff00','end');f.window.__megulitTextPosition.refresh();assert.equal(f.color(),undefined);
 f.draw(2,'#ffffff');assert.equal(f.color(),'#ffffff');
 f.draw(1,'#ffff00','end');f.draw(1,'#ffff00');f.window.__megulitTextPosition.refresh();assert.equal(f.color(),'#ffffff');
});

test('a sentence without a valid sample never borrows the previous sentence colour',t=>{
 const f=fixture(t,{readTextColor:''});
 f.source('色が指定されている文章です。');f.draw(1,'#ffff00');
 f.source('色が指定されていない文章です。');f.draw(2);assert.equal(f.color(),undefined);
 f.draw(2,'invalid','end');assert.equal(f.color(),undefined);
 f.window.__megulitTextPosition.refresh();assert.equal(f.color(),undefined);
 f.tick(61000);f.status({hookCheckState:'checking'});assert.equal(f.color(),undefined);
});

test('draw colours remain per sentence across many engines and repeated read/unread transitions',t=>{
 const f=fixture(t);
 for(let i=1;i<=40;i++){
  const color=i%2?'#ffff00':'#ffffff',engine=i<=20?'krkr':'renpy';
  f.source('次の日本語の文章を表示します'+i+'。');f.draw(i,color,'begin',engine);f.draw(i,color,'end',engine);
  assert.equal(f.color(),color);f.window.__megulitTextPosition.refresh();assert.equal(f.color(),color);
 }
});

test('session reset discards colour transactions and accepts restarted draw IDs',t=>{
 const f=fixture(t);
 f.source('再起動より前に描いた文章です。');f.draw(50,'#ffff00');
 f.status({type:'gameClosed'});assert.equal(f.color(),undefined);
 f.draw(1,'#ffffff');f.source('再起動した後に描いた文章です。');f.draw(1,'#ffffff','end','krkr','再起動した後に描いた文章です。');assert.equal(f.color(),'#ffffff');
 f.status({hookSource:null});assert.equal(f.color(),undefined,'clearing the source also clears colour ownership');
});

test('a confirmed end can colour the current sentence when attach missed its begin',t=>{
 const f=fixture(t),text='途中から接続しても今の文章を確かめます。';
 f.source(text);f.draw(9,'#ffffff','end','krkr',text);assert.equal(f.color(),'#ffffff');
 assert.equal(f.events.find(m=>m.type==='hookTextPos').sourceToken,require('../core/island-source.js').token(text));
 f.draw(8,'#ffff00','end','krkr','前に表示していた文章です。');assert.equal(f.color(),'#ffffff');
 f.draw(10,'#aabbcc','end','krkr','原文より先に終わりが届いた文章です。');assert.equal(f.color(),'#ffffff');
 f.source('原文より先に終わりが届いた文章です。');assert.equal(f.color(),'#aabbcc');
});

test('duplicate source and extra flush draws cannot leave a previous sentence pending for the next',t=>{
 const f=fixture(t),a='繰り返して描かれた既読の文章です。',b='次に進んでまだ描かれていない文章です。';
 f.source(a);f.draw(1,'#ffff00');f.draw(1,'#ffff00','end','krkr',a);
 f.draw(2,'#ffff00');f.draw(2,'#ffff00','end','krkr',a);
 f.source(a);f.source(b);assert.equal(f.color(),undefined,'old confirmed text cannot pair with a different source');
 f.draw(3,'#ffffff');assert.equal(f.color(),'#ffffff');
});

test('an unidentified early draw never lends its colour to the next source',t=>{
 const f=fixture(t);
 f.source('既読の日本語の文章です。');f.draw(1,'#ffff00');
 f.draw(2,'#ffff00');f.draw(2,'#ffff00','end');
 f.source('未読の日本語の文章です。');assert.equal(f.color(),undefined);
});

test('a repeated sentence with a new source sequence needs new draw evidence even when its token is identical',t=>{
 const f=fixture(t),text='同じ文章でも別の表示なら新しい色を確かめます。';
 f.status({hookSource:text,hookSequence:1});f.draw(1,'#ffff00');f.draw(1,'#ffff00','end','krkr',text);assert.equal(f.color(),'#ffff00');
 f.status({hookSource:text,hookSequence:2});assert.equal(f.color(),undefined);
 f.draw(2,'#ffffff');assert.equal(f.color(),'#ffffff');
});

test('draw identity uses source markup, speaker and original-language normalization',t=>{
 const f=fixture(t),japanese='「まだ読んでいない日本語の文章です。」';
 f.source('【時雨】'+japanese);
 f.draw(1,'#ffffff','end','krkr','%p-1;%fMS ゴシック;【時雨】'+japanese);assert.equal(f.color(),'#ffffff');
 f.source('翻訳された文章の日本語です。');
 f.hook.originalText={kind:'original',resolve:raw=>raw==='这是一句中文。'?{status:'exact',japanese:'翻訳された文章の日本語です。',alreadyJapanese:false}:{status:'none'}};
 f.draw(2,'#aabbcc','end','krkr','这是一句中文。');assert.equal(f.color(),'#aabbcc');
});

test('core and web automatic palettes prefer current draws over learned read tints and gradients',()=>{
 const ctx={window:{}};vm.createContext(ctx);vm.runInContext(read('web/reader/modules/game-style.js'),ctx);
 for(const g of [require('../core/game-style.js'),ctx.MeguLitGameStyle||ctx.window.MeguLitGameStyle]){
  const p={textColor:'#ffffff',readTextColor:'#ffff00',readTextGradient:true,textGradient:true,textGradientTop:'#ffff00',textGradientBottom:'#aaaa00',autoGameStyle:true};
  assert.equal(g.lineColor(p,'文章です。','#ffffff'),'#ffffff');
  assert.equal(g.paintFor(p,true,'#ffffff').color,'#ffffff');
  assert.equal(g.paintFor(p,true,'#ffffff').gradient,'none');
  assert.equal(g.lineColor({...p,autoGameStyle:false},'文章です。','#ffffff'),'');
  assert.equal(g.paintFor({...p,autoGameStyle:false},true,'#ffffff').color,'#ffff00');
 }
});

test('same text shown again as a new sequence rejects the previous sequence late end',t=>{
 const f=fixture(t),A='同じ文章がもう一度表示されました。';
 f.status({hookSourceRead:true});f.source(A);f.draw(1,'#ffff00');f.draw(1,'#ffff00','end','krkr',A);assert.equal(f.color(),'#ffff00');
 f.source(A);f.b.lineColorFor(A,987654);assert.equal(f.color(),undefined,'new sequence of identical text clears the colour');
 f.draw(1,'#ffff00','end','krkr',A);assert.equal(f.color(),undefined,'late end of the retired draw cannot repaint');
 f.draw(2,'#ffffff');f.draw(2,'#ffffff','end','krkr',A);assert.equal(f.color(),'#ffffff','the new draw still paints its own colour');
});

test('TextRender fallback samples stay with the recorded draw across repeated or similar dialogue',t=>{
 const f=fixture(t),text='『お客さん』';
 f.status({hookSource:text,hookSequence:1});
 f.b.lineReadDrawn(text,true,'krkr:100001');f.b.lineColorDrawn(text,'#eedefe','krkr:100001');
 assert.equal(f.color(),'#eedefe');
 // The next draw can precede its source, including when the characters are identical.
 f.b.lineReadDrawn(text,false,'krkr:100002');f.b.lineColorDrawn(text,'#ffffff','krkr:100002');
 assert.equal(f.color(),'#eedefe');
 f.status({hookSourceRead:false,hookSourceReadOrigin:'megulit-history'});
 assert.equal(f.classes.has('megulit-line-read'),true,'current native read flag survives a history update while the next draw waits');
 f.status({hookSource:text,hookSequence:2,hookSourceRead:true,hookSourceReadOrigin:'megulit-history'});assert.equal(f.color(),'#ffffff');
 assert.equal(f.classes.has('megulit-line-read'),false);
 f.b.lineReadDrawn(text,true,'krkr:100001');
 f.b.lineColorDrawn(text,'#eedefe','krkr:100001');assert.equal(f.color(),'#ffffff');
 assert.equal(f.classes.has('megulit-line-read'),false);
 f.status({hookSource:'『お客さんってば』',hookSequence:3});assert.equal(f.color(),undefined);
});

/* 2026-12-24 (a KiriKiri game nobody calibrated: black text on a white box). A sentence that grew on the same page, or whose text came
   before its draw, was painted in the reader's own white and could not be read on the box */
test('draw.ownFill: a sentence the engine has not told the colour of yet keeps the last one it told, never the reader\'s own white',t=>{
 const f=fixture(t);f.hook.profile=require('../core/profiles/index.cjs').profileFor({engine:'kirikiri'});
 const ink=(line,fill,phase='begin',text='')=>f.hook.pageLine({type:'hookEngineLine',engine:'krkr',line,phase,nvl:false,same:false,x0:120,y0:540,x1:1000,y1:540,size:23,sw:800,sh:600,count:0,color:fill,paint:'f:'+fill.slice(1)+'ff',text});
 f.source('「ああそうだよ悪いか！！」');ink(1,'#000000');assert.equal(f.color(),'#000000');
 f.source('「ああそうだよ悪いか！！悪いかよ！！！」');assert.equal(f.color(),'#000000','the sentence grew: still black');
 ink(1,'#000000','end','「ああそうだよ悪いか！！悪いかよ！！！」');assert.equal(f.color(),'#000000');
 f.source('「別に良いだろ、彼氏がいる」');assert.equal(f.color(),'#000000','its text came before its draw');
 ink(2,'#7a0000');assert.equal(f.color(),'#7a0000','what the engine says of this sentence wins');
 f.window.__megulitTextPosition.resetSession('next');f.source('「次のゲームの最初の台詞」');assert.equal(f.color(),undefined,'another game starts without it');
});
/* S02 吉里吉里Z：引擎的画字调用报了白字黑边，边有多宽、笔画多粗没报，阅读层画成细边细字，整句比游戏的淡；画面上量过一次后，颜色仍听引擎的，
   粗细听画面的。先到的是哪一边都一样 */
test('the engine names the colours, the game\'s own picture how wide the outline is and how thick the letters: both go on the line',t=>{
 for(const first of ['picture','engine']){
  const f=fixture(t),text='「えっ！？やだ、どこどこ！？」',look='o:0.09:101010ff;w:0.11';f.profile({'draw.ownFill':true});f.hook.profile={...f.hook.profile,draw:{...f.hook.profile.draw,ownFill:true}};
  f.source(text);
  const picture=()=>f.b.lineColorDrawn(text,'#f4f4f4','d1',look),engine=()=>f.hook.pageLine({type:'hookEngineLine',engine:'krkr',line:1,phase:'begin',nvl:false,same:false,x0:120,y0:540,x1:1000,y1:540,size:36,sw:1920,sh:1080,count:0,color:'#ffffff',paint:'f:ffffffff,e:000000ff:3',text:''});
  if(first==='picture'){picture();engine();}else{engine();picture();}
  assert.equal(f.color(),'#ffffff',first);assert.equal(f.edge(),'#000000ff',first);assert.equal(f.vars.get('--megulit-gal-line-stroke'),'calc(0.180em + 0.4px)',first);
  t.mock.timers.reset();
 }
});

/* S02 吉里吉里Z：引擎把一份模糊的黑影叠得很浓垫在字下面，看起来是一圈柔和的粗黑边；以前只传了颜色，阅读层画成细细一圈 */
test('the soft copy KiriKiri lays under its letters is painted in its own width and depth, only for a game nobody calibrated',t=>{
 const at=(own,paint)=>{const f=fixture(t),text='「んー……ちょっと待って」';f.source('前の文');f.draw(1,'#ffffff');f.source(text);
  f.profile({'draw.ownFill':own});f.hook.profile={...f.hook.profile,draw:{...f.hook.profile.draw,ownFill:own}};f.hook.pageLine({type:'hookEngineLine',engine:'krkr',line:2,phase:'begin',nvl:false,same:false,x0:120,y0:540,x1:1000,y1:540,size:36,sw:1920,sh:1080,count:0,color:'#ffffff',paint,text:''});
  const got={color:f.color(),shadow:f.vars.get('--megulit-gal-line-shadow')||'',edge:f.edge()};t.mock.timers.reset();return got;};
 const soft=at(true,'f:ffffffff,e:000000ff:4:1024');assert.equal(soft.color,'#ffffff');assert.equal(soft.shadow,Array(5).fill('0em 0em 0.108em #000000ff').join(','));assert.equal(soft.edge,'transparent','no stroke of the reader on top of it');
 assert.equal(at(true,'f:ffffffff,s:102030ff:2:3:0:255').shadow,'0.056em 0.083em 0em #102030ff');
 assert.equal(at(true,'f:ffffffff,e:000000ff:4').edge,'#000000','a DLL of before says no level: as it was');
 assert.deepEqual(at(false,'f:ffffffff,e:000000ff:4:1024'),at(false,'f:ffffffff,e:000000ff:4'),'a game that has a seed looks as it did');
});
