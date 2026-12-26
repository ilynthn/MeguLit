// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-23, two web-engine games nobody calibrated, frame by frame on the desktop:
   - 塩味の夢の中（在咸味的梦中）, TyranoScript: every sentence began in MeguLit's letters and was gone 0.35 s into its typing. The page cleared the
     last sentence, and the reader took the clear for the end of the dialogue although the next sentence was being typed.
   - 旧夜今宵譚 -Trace tag-（旧夜今宵谭）, RPG Maker MZ: a sentence was told only at its pause, so while it typed (hidden) nobody drew it; and every
     line stood 31 px too high, NW.js drawing its title bar inside the window's client area.
   The real page script (in a vm), WebTextPath, text-paths-launch attach, HookNative, GalNative's event path, the reader's immersion
   and the placement. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-web-typing-'));
process.env.MEGULIT_WORK=process.env.MEGULIT_ROOT=root;
process.env.MEGULIT_RELAY_BASE='off';
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const Profiles=require('../core/profiles/index.cjs'),{HookNative}=require('../core/hook-native.cjs'),{GalNative}=require('../core/gal-native.cjs');
const {OverlayPlacement}=require('../core/overlay-placement.cjs'),{Immersion}=require('../core/immersion.cjs'),{Reader}=require('../services/reader.cjs');
const {formatChars}=require('../core/text-paths.cjs'),W=require('../core/text-paths-web.cjs'),L=require('../core/text-paths-launch.cjs'),{RpgmSource}=require('../core/rpgm-source.cjs'),{RPGM_SCRIPT}=require('../core/text-paths-rpgm.cjs');
const {seededInput}=require('./helpers/kirikiri-seeded.cjs');

function rig(t,engine,{client=[1280,720],profile=Profiles.profileFor({engine})}={}){
 const dir=fs.mkdtempSync(path.join(root,'bridge-'));
 for(const file of ['HookBridge.exe','LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(dir,file),'');
 const spawn=()=>{const c=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),exitCode:null});
  c.stdin.on('data',()=>{});c.stdin.on('finish',()=>{if(c.exitCode===null){c.exitCode=0;c.emit('exit',0);c.emit('close',0);}});return c;};
 let now=1000;const shown=[],read=[],sent=[],scenes=[];
 const immersion=new Immersion(m=>{if(typeof m.dialogVisible==='boolean'&&!m.choiceOnly)shown.push({at:now,visible:m.dialogVisible});},()=>now);
 immersion.configure({immersion:true,dialogDetection:'marker'});immersion.bind('game|1|1');
 const placement=new OverlayPlacement({send:m=>sent.push(m)});placement.profile=profile;
 const reader={active:()=>true,gal:null,visualIdentity:'',logVisibility(){},emit(){},immersion,runtime:{config:()=>({}),services:()=>({gameEvent:async()=>{}})}};
 const gal=Object.assign(Object.create(GalNative.prototype),{state:{},placement,profile,styleSync:{evidence(){},readLine(){},inlineColors:c=>c},
  onEvent(m){if(m.type==='hookPageLine')Reader.prototype.event.call(reader,m);}});
 const state={bound:true,gameProcessId:123,gameStarted:'639000000000000001',gameHwnd:'789',processName:'game',layout:{clientWidth:client[0],clientHeight:client[1]}};
 const prefs={hookAutoStart:true,bindEnabled:true,hookProfile:'embed',hookHide:true};
 const h=new HookNative({native:dir,hook:dir,logs:dir},m=>{
  if(m.type==='dialogScene'){scenes.push(m.visible);h.sceneAway=!m.visible;}if(m.type==='hookPageLine')gal.hookEvent(m);if(m.type==='hookCharRects')placement.hook(m);
  if(typeof m.hookSource==='string'){if(m.hookSource)read.push(m.hookSource);immersion.source(m.hookSource,m.hookSourceEngine,m.hookSourceOrigin);}},spawn);
 clearInterval(h.timer);h.trace=()=>{};t.after(()=>h.stop());gal.hooks=h;reader.gal=gal;
 h.configure(prefs,state);h.setProfile(profile,{engine:profile.engine});placement.configure(prefs,state);
 const web=new W.WebTextPath({port:1}),connection={rpgmSource:new RpgmSource('rpgm'),webSource:new RpgmSource('web')};
 L.attach({path:'web',session:web},h);
 return {scenes,h,web,immersion,shown,read,sent,placement,resize:(w,c)=>{state.layout={clientWidth:w,clientHeight:c};placement.configure(prefs,state);web.setClient?.(w,c);},
  report:o=>web.report(typeof o==='string'?o:JSON.stringify(o),connection),
  wait:ms=>{for(const end=now+ms;now<end;){now=Math.min(end,now+50);immersion.tick();}},
  /* the rows the reader draws: the last page it was sent */
  drawn:()=>sent.filter(m=>m.type==='textPlacePage'&&Array.isArray(m.lines)).at(-1)?.lines||[]};
}
const rects=n=>Array.from({length:n},(_,i)=>[255+i*27,587,27,34]);
const typed=(line,text,done)=>({line,hidden:true,sw:1280,sh:720,rects:rects([...text].length),text,color:'ff859d',done});
const cleared=line=>({line,hidden:false,sw:1280,sh:720,rects:[],text:''});

test('TyranoScript: the reader stays up while the next sentence is typed out over a second',t=>{
 const r=rig(t,'tyrano'),NEXT='「先輩がひとりぼっちでさみしくならないように」';
 r.report(typed(1,'「ふふ、僕だよ」',true));r.wait(3000);
 r.report(cleared(1));
 for(let n=1;n<=[...NEXT].length;n++){r.report(typed(2,[...NEXT].slice(0,n).join(''),false));r.wait(50);
  assert.deepEqual(r.shown,[],'the reader never goes while the sentence is typed, at character '+n);}
 r.report(typed(2,NEXT,true));r.wait(1000);
 assert.deepEqual(r.shown,[]);assert.equal(r.read.at(-1),NEXT);
});

test('TyranoScript: after a pause with no dialogue the reader is back with the first character, and an empty page still puts it away',t=>{
 const r=rig(t,'tyrano');
 r.report(typed(1,'「ふふ、僕だよ」',true));r.wait(3000);
 r.report(cleared(1));r.wait(2000);
 assert.deepEqual(r.shown.map(s=>s.visible),[false],'the dialogue is gone from the page: the reader goes with it');
 r.report(typed(2,'「',false));
 assert.deepEqual(r.shown.map(s=>s.visible),[false,true],'up with the sentence\'s first character, not when it is typed out');
});

/* 2026-12-25, RPG Maker MZ, cloud run: the title screen went over to the map (「scene changed 100%, box 100%」) and the reader stood aside for the
   picture. The first sentence was typed in 1.8 s, hidden, and only its text at the pause brought the reader back: 3.2 s of an empty box */
test('RPG Maker: the first sentence after the title screen brings the reader back with its first character, not when it is typed out',t=>{
 const r=rig(t,'rpgmaker'),line='あっキョーダイ',say=(n,line_=1)=>r.report({...typed(line_,[...line].slice(0,n).join(''),n===[...line].length),engine:'rpgm'});
 r.h.sceneAway=true;say(1);assert.deepEqual(r.scenes,[true]);
 for(let n=2;n<=7;n++)say(n);assert.deepEqual(r.scenes,[true],'said once');assert.equal(r.read.at(-1),line);
 r.report({...cleared(1),engine:'rpgm'});say(1,2);assert.deepEqual(r.scenes,[true],'nothing to say while the reader is up');
});
test('RPG Maker: a sentence the game draws itself does not bring the reader over another screen',t=>{
 const r=rig(t,'rpgmaker');r.h.sceneAway=true;r.report({...typed(1,'あ',false),engine:'rpgm',hidden:false});assert.deepEqual(r.scenes,[]);
});

/* rpg_windows.js in its own words: one character per update; bitmap.drawText strokes and fills on the canvas context */
const STANDIN=fs.readFileSync(path.join(__dirname,'engine-draw-rpgm.test.cjs'),'utf8').match(/const STANDIN=String.raw`([\s\S]*?)`;/)[1];
function game(engine,cfg){
 const c=vm.createContext({});vm.runInContext(STANDIN,c);c.window=c;c.__megulitReport=s=>c.reports.push(s);
 vm.runInContext(`var ink=[];
 Bitmap.prototype.drawText=function(t,x,y){var cx=this._context;cx.strokeText(t,x,y);cx.fillText(t,x,y);};
 Window_Message.prototype.updateMessage=function(){var ts=this._textState;if(!ts)return false;
  if(ts.index<ts.text.length){var ch=ts.text[ts.index++],w=this.contents.measureTextWidth(ch);this.contents.drawText(ch,ts.x,ts.y,w*2,ts.height);ts.x+=w;return true;}
  this._textState=null;this.onEndOfText();return true;};
 Window_Message.prototype.isOpen=function(){return true;};
 msg.contents._context={fillText:function(s){ink.push(s);},strokeText:function(){}};`,c);
 c.Utils.RPGMAKER_NAME=engine;vm.runInContext(RPGM_SCRIPT,c);
 c.SceneManager._scene={children:[c.layer]};c.__megulitRpgm.config(cfg);c.__megulitRpgm.hide(true);
 return {c,start:text=>{c.$gameMessage._t=text;c.msg.startMessage();},frame:()=>c.msg.updateMessage(),end:()=>c.msg.terminateMessage(),take:()=>c.reports.splice(0)};
}
for(const engine of ['MV','MZ'])test('RPG Maker '+engine+': a hidden sentence is drawn in place from its first character on, and read once when it is typed out',t=>{
 const r=rig(t,'rpgmaker',{client:[816,624]}),g=game(engine,r.web.drawCfg),LINE='オイ！待ちやがれ！';
 for(const [i,line] of [LINE,'ベニ、置いて行かないでよ'].entries()){
  g.start(line);
  for(let n=1;n<=[...line].length;n++){g.frame();for(const s of g.take())r.report(s);r.wait(50);
   assert.equal(r.drawn().map(l=>l.text).join(''),[...line].slice(0,n).join(''),'what the game typed so far stands on the page');
   assert.equal(r.read.length,i,'not read while it types');assert.deepEqual(r.shown,[],'the reader is up');}
  g.frame();for(const s of g.take())r.report(s);
  assert.deepEqual(r.read.slice(i),[line]);
  g.end();for(const s of g.take())r.report(s);
  assert.deepEqual(r.drawn(),[],'gone with the message');
 }
 assert.deepEqual([...g.c.ink],[],'the game\'s own glyphs never reach the canvas');
});

/* 2026-12-24 (げぼくライフ！ on a slow machine): 「ん……？」 waits for a key (\!), then the same page goes on. The second half counted as a
   redraw of the page: the game's own text came back under MeguLit's, and the reader kept the first half. */
for(const engine of ['MV','MZ'])test('RPG Maker '+engine+': a message that waits for a key in its middle and goes on stays hidden, in place, and is read whole',t=>{
 const r=rig(t,'rpgmaker',{client:[816,624]}),g=game(engine,r.web.drawCfg),FIRST='ん……？',NEXT='どうしたの？';
 const pass=()=>{for(const s of g.take())r.report(s);r.wait(50);},rows=()=>r.drawn().map(l=>l.text).join('').replace(/\n/g,'');
 g.start(FIRST);for(let n=0;n<=[...FIRST].length;n++){g.frame();pass();}
 assert.deepEqual(r.read,[FIRST]);
 g.c.msg.contents.drawText('',300,0,60,36);pass();/* what MZ flushes when the wait ends */
 assert.equal(g.c.ink.join(''),'');assert.equal(rows(),FIRST);
 for(const [i,ch] of [...NEXT].entries()){g.c.msg.contents.drawText(ch,i*28,36,60,36);g.c.msg.updateMessage();pass();
  assert.equal(g.c.ink.join(''),'','the game\'s own glyphs stay off the canvas');
  assert.equal(rows(),FIRST+[...NEXT].slice(0,i+1).join(''),'what is typed so far stands on the page');}
 g.c.msg.startPause();pass();
 assert.deepEqual(r.read.map(s=>s.replace(/\n/g,'')),[FIRST,FIRST+NEXT]);
 g.c.msg.contents.drawText('ん',0,0,60,36);
 assert.ok(g.c.ink.join('')!=='','a page drawn over from its start is the game\'s again');
});

test('RPG Maker: the original shown again in mid-sentence, and a scene left in mid-sentence, are told at once',()=>{
 const g=game('MV',{roles:true,line:true}),last=()=>JSON.parse(g.take().at(-1));g.start('待ちやがれ！');g.frame();g.frame();
 assert.equal(last().hidden,true);
 g.c.__megulitRpgm.hide(false);g.frame();const shown=last();
 assert.deepEqual([shown.hidden,shown.text,shown.done],[false,'待ちや',false],'the reader has to let go of the row');
 assert.deepEqual([...g.c.ink],['待','ち','や'],'the game has its own text back');
 g.frame();assert.equal(g.take().length,0,'told once');
 g.c.SceneManager._scene={children:[]};g.c.timers.at(-1)();assert.equal(last().text,'','gone with the scene');
});

/* 2026-12-24 learning mode off and on again (core/text-paths-web.cjs rest / wake) */
test('RPG Maker: a sentence that stands on the page is told again to the reader that opened since',()=>{
 const g=game('MZ',{roles:true,line:true});g.start('待て！');for(let n=0;n<4;n++)g.frame();
 assert.equal(JSON.parse(g.take().at(-1)).text,'待て！');
 g.c.__megulitRpgm.hide(false);g.take();
 g.c.__megulitRpgm.again();assert.equal(JSON.parse(g.take().at(-1)).text,'待て！');
});

test('RPG Maker with a seed of its own: told at its pause, as before',()=>{
 const g=game('MZ',{roles:true});g.start('待て！');for(let n=0;n<3;n++)g.frame();
 assert.equal(g.take().filter(s=>JSON.parse(s).rects).length,0);
 g.frame();assert.equal(JSON.parse(g.take().at(-1)).text,'待て！');
});

/* the live numbers: client 816x655, page 816x624, the line at y 461 on the page */
const mz={engine:'rpgm',line:1,hidden:true,sw:816,sh:624,rects:[[20,461,26,26],[46,461,26,26],[72,461,26,26]],text:'待て！'};
test('a title bar inside the client: the line, a name and an option stand on the page, one title bar down; without one nothing moves',t=>{
 const r=rig(t,'rpgmaker',{client:[816,655]});
 r.report(mz);
 assert.deepEqual(r.drawn()[0].rects[0],[20,492,26,26]);
 const ui=[];r.h.charRects=raw=>ui.push(require('../core/text-paths.cjs').parseChars(raw));
 r.report({engine:'rpgm',ui:true,line:2,hidden:true,sw:816,sh:624,role:'choice',id:'W1:0',box:[500,300,200,36],rects:[[506,305,26,26]],text:'は'});
 assert.deepEqual([ui[0].box,ui[0].rects[0],ui[0].sh],[[500,331,200,36],[506,336,26,26],655]);
 const plain=rig(t,'rpgmaker',{client:[816,624]});plain.report(mz);
 assert.deepEqual(plain.drawn()[0].rects[0],[20,461,26,26]);
});

test('the window goes borderless and back: the line on the page is told again on its new place',t=>{
 const r=rig(t,'rpgmaker',{client:[816,655]});r.report(mz);
 r.resize(816,624);assert.deepEqual(r.drawn()[0].rects[0],[20,461,26,26]);
 r.resize(816,655);assert.deepEqual(r.drawn()[0].rects[0],[20,492,26,26]);
 assert.deepEqual(r.read,['待て！'],'and read once');
});

test('page.lineAhead is a key of its own: any engine that reports its line while typing has the reader up for it; off, nothing changes',t=>{
 for(const on of [true,false]){
  const r=rig(t,'unity',{profile:Profiles.apply(seededInput({engine:'unity'}),{page:{lineAhead:on}},'test')});
  const chars=(line,text)=>r.h.charRects(formatChars({engine:'unity',line,hidden:true,sw:1280,sh:720,viewport:[0,0,1280,720],rects:rects([...text].length),text}));
  chars(1,'前の文');r.immersion.source('前の文','unity','live');r.wait(3000);r.immersion.source('','unity','live');r.wait(2000);
  assert.deepEqual(r.shown.map(s=>s.visible),[false]);r.shown.length=0;
  chars(2,'次');assert.deepEqual(r.shown.map(s=>s.visible),on?[true]:[]);
 }
});

test('placement.webPageBottom: on for a game nobody calibrated, off for a seeded one and the kernel',()=>{
 for(const engine of ['tyrano','rpgmaker']){
  assert.equal(Profiles.profileFor({engine}).placement.webPageBottom,true);assert.equal(seededInput({engine}).placement.webPageBottom,false);}
 assert.equal(Profiles.profileFor({}).placement.webPageBottom,false);
});

/* the reader page's own colour and placement modules on a bare document */
function reader(lineAhead,prefs={}){
 const vars=new Map(),classes=new Set(),el=()=>({style:{setProperty(){},removeProperty(){}},classList:{toggle(){},add(){},remove(){},contains:()=>false},append(){},appendChild(){},setAttribute(){},addEventListener(){},querySelectorAll:()=>[],querySelector:()=>null});
 const document={...el(),documentElement:{...el(),style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)}},head:el(),
  body:{...el(),classList:{toggle(c,on){on?classes.add(c):classes.delete(c);},add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)}},createElement:el};
 const b={galStatus(){},galPreferences:()=>({textColor:'#ffffff',autoGameStyle:true,...prefs}),galLayoutInfo:()=>({clientWidth:1280,clientHeight:720}),previewGalPosition(){}};
 const window={__megulitChinese:b,devicePixelRatio:1,addEventListener(){},__megulitTranslateRequest(){},MeguLitProfile:{get:(k,d)=>k==='page.lineAhead'?lineAhead:d}};
 const ctx=vm.createContext({window,document,addEventListener(){},localStorage:{getItem:()=>null,setItem(){}},MutationObserver:class{observe(){}},ResizeObserver:class{observe(){}},getComputedStyle:()=>({getPropertyValue:()=>'',fontSize:'28px'}),
  requestAnimationFrame:()=>0,cancelAnimationFrame(){},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},Date,performance});
 const load=f=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../web/reader/modules',f+'.js'),'utf8'),ctx);
 load('game-style');window.MeguLitGameStyle=ctx.MeguLitGameStyle;
 for(const f of ['island-source','hook-reader','text-position','text-place'])load(f);
 return {b,color:()=>classes.has('megulit-line-color')?vars.get('--megulit-gal-line-color'):null};
}
test('the row on the page has the game\'s colour from its first character, before the sentence arrives; the user\'s own colour and a seeded game stay',()=>{
 const row=text=>({type:'textPlace',id:'web:2',text,rects:rects([...text].length),client:[1280,720],color:'#ff859d'});
 const r=reader(true);r.b.textPlace(row('「せ'));assert.equal(r.color(),'#ff859d');
 r.b.lineColorFor('「せんぱい」',2);r.b.textPlace(row('「せんぱい」'));assert.equal(r.color(),'#ff859d','the same once it is read');
 const mine=reader(true,{colorSource:'user',textColor:'#ff2020'});mine.b.textPlace(row('「せ'));assert.equal(mine.color(),null);
 const seeded=reader(false);seeded.b.textPlace(row('「せ'));assert.equal(seeded.color(),null);
});

/* 2026-12-23 cloud run, a TyranoScript game on Electron: twenty lines in, the prints of the copy came in, the biggest
   "archive" beside the exe was Chromium's icudtl.dat, and the seed of another Electron game recorded that very file as its own */
test('two Electron games on one Chromium version: the runtime\'s files name neither, a seed of the one does not take the other',()=>{
 const GP=require('../core/game-print.cjs'),dir=fs.mkdtempSync(path.join(root,'electron-')),exe=path.join(dir,'other.exe');
 const put=(name,mb,fill)=>{fs.mkdirSync(path.dirname(path.join(dir,name)),{recursive:true});fs.writeFileSync(path.join(dir,name),Buffer.alloc(mb<<20,fill));};
 put('other.exe',1,1);put('icudtl.dat',4,2);put('resources.pak',3,3);put('v8_context_snapshot.bin',2,4);put('locales/ta.pak',2,5);put('resources/app.asar',2,6);
 assert.equal(GP.mainPack(dir),'');
 const prints=GP.prints(exe,{engine:'tyrano'});assert.equal(prints.pack||'','');
 put('data/scenario.pak',2,7);assert.equal(path.basename(GP.mainPack(dir)),'scenario.pak','the game\'s own archive still names it');
 /* an engine that only looks alike: no icudtl.dat beside it, the file is the game's */
 const plain=fs.mkdtempSync(path.join(root,'plain-'));fs.writeFileSync(path.join(plain,'resources.pak'),Buffer.alloc(2<<20,8));
 assert.equal(path.basename(GP.mainPack(plain)),'resources.pak');
});
