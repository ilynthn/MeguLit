// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-08 (owner: 「我不希望看到任何游戏原文在对话框，只希望看到我们 MeguLit 的」). An engine hook that blanks the speaker's
   name or a choice label in the engine says the row and its place (ToMe_ENGINE_TEXT). Before core/engine-text-rows.cjs such a
   line was an unknown bridge message: the engine drew blanks and the reader drew nothing, so the name and the options were
   gone from the screen. This replay follows the hook's lines through the real HookNative reader and the real placement to
   what the reader is told to draw. The lines are engine-neutral (engine=demo): what a row is belongs to each engine's hook. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PassThrough}=require('node:stream'),{EventEmitter}=require('node:events');
const {HookNative}=require('../core/hook-native.cjs'),{OverlayPlacement}=require('../core/overlay-placement.cjs'),Rows=require('../core/engine-text-rows.cjs');
const root=path.join(__dirname,'..');

const T='ToMe_ENGINE_TEXT engine=demo ';
const NAME=T+'ev=text role=name id=1 x=258 y=578 size=28 canvas=1280x720 hidden=1 text=咲';
const tmp=p=>fs.mkdtempSync(path.join(process.env.MEGULIT_TEST_TMP||os.tmpdir(),p));
async function rig(t,{client=[1280,720]}={}){
 const out=new PassThrough(),child=Object.assign(new EventEmitter(),{stdout:out,stdin:{write:()=>true,on(){}},kill(){}});
 const native=tmp('n-'),hook=tmp('h-'),logs=tmp('l-'),folder=tmp('rows-game-');t.after(()=>{for(const d of [native,hook,logs,folder])fs.rmSync(d,{recursive:true,force:true});});
 fs.writeFileSync(path.join(native,'HookBridge.exe'),'');for(const n of ['LunaHost64.dll','LunaHook32.dll','LunaHook64.dll'])fs.writeFileSync(path.join(hook,n),'');
 const sent=[],traced=[];let placement;
 const h=new HookNative({native,hook,logs},e=>{if(e.type==='hookGlyphExtra')placement.extras(h.state.hookGlyphExtras);},()=>child,()=>100000);
 clearInterval(h.timer);t.after(()=>clearInterval(h.timer));
 h.start({pid:process.pid,hwnd:'1',name:'game.exe',started:'1234567890123'});h.process=child;h.send=()=>{};h.trace=l=>traced.push(l);
 h.profileInput={folder};
 placement=new OverlayPlacement({send:m=>sent.push(m)});
 placement.configure({},{bound:true,clientWidth:client[0],clientHeight:client[1]});
 /* as the bridge hands a hook line on (HookBridge EngineInfo: {type:'hookEngineText', line}) */
 const say=async(...lines)=>{for(const line of lines)out.write(JSON.stringify({type:'hookEngineText',line})+'\n');for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r));};
 const drawn=()=>sent.filter(m=>m.type==='textPlaceExtra').at(-1)?.items||[];
 const choices=()=>sent.filter(m=>m.type==='placeChoiceBoxes').at(-1)?.items||[];
 return {h,say,drawn,choices,sent,traced,folder};
}
const round=r=>r.map(v=>Math.round(v));

test('a name the engine was handed blanks for is drawn by the reader at its place, at the game\'s scale',async t=>{
 const r=await rig(t,{client:[1920,1080]});
 await r.say(NAME);
 const items=r.drawn();
 assert.equal(items.length,1);assert.equal(items[0].kind,'n');assert.equal(items[0].text,'咲');
 assert.deepEqual(items[0].rects.map(round),[[387,867,42,42]],'the row\'s place on the 1280x720 canvas the hook said, x1.5');
 assert.deepEqual(r.choices(),[],'a name is no option');
});

test('several lines in a row: each speaker replaces the last, a line without a name takes the name away',async t=>{
 const r=await rig(t);
 await r.say(NAME);assert.deepEqual(r.drawn().map(i=>i.text),['咲']);
 await r.say(T+'ev=text role=name id=1 x=230 y=578 size=28 canvas=1280x720 hidden=1 text=有栖');
 assert.deepEqual(r.drawn().map(i=>[i.text,round(i.rects[0])]),[['有栖',[230,578,28,28]]],'never two names');
 await r.say(T+'ev=gone id=1');assert.deepEqual(r.drawn(),[],'narration: no name left on the page');
 await r.say(T+'ev=gone id=1');assert.deepEqual(r.drawn(),[],'said twice: still nothing');
 await r.say(NAME);assert.deepEqual(r.drawn().map(i=>i.text),['咲']);
});

test('the options of a choice are drawn on their labels and given to the choice overlay; removed, they are gone',async t=>{
 const r=await rig(t);
 await r.say(NAME,T+'ev=text role=choice id=100 x=584 y=240 size=28 canvas=1280x720 hidden=1 text=我慢する',T+'ev=text role=choice id=sel.2 x=556 y=312 size=28 canvas=1280x720 hidden=1 text=No, 行かない');
 assert.deepEqual(r.drawn().map(i=>[i.kind,i.text]),[['n','咲'],['o','我慢する'],['o','No, 行かない']]);
 assert.deepEqual(round(r.drawn()[1].rects[0]),[584,240,28,28]);
 assert.deepEqual(r.drawn()[2].rects.map(b=>Math.round(b[2])),[14,14,14,14,28,28,28,28],'a half-width character is half as wide');
 assert.deepEqual(r.choices().map(c=>c.text),['我慢する','No, 行かない']);
 await r.say(T+'ev=gone id=100',T+'ev=gone id=sel.2');
 assert.deepEqual(r.drawn().map(i=>i.text),['咲']);assert.deepEqual(r.choices(),[]);
});

test('a row the game drew itself (the hide is off, a skip) is never drawn a second time, and takes back one that was',async t=>{
 const r=await rig(t);
 await r.say(T+'ev=text role=name id=1 x=258 y=578 size=28 canvas=1280x720 hidden=0 text=咲');assert.deepEqual(r.drawn(),[]);
 await r.say(NAME);assert.equal(r.drawn().length,1);
 await r.say(T+'ev=text role=name id=1 x=258 y=578 size=28 canvas=1280x720 hidden=0 text=咲');assert.deepEqual(r.drawn(),[],'the game shows this one');
});

test('a row whose layer is switched off is not drawn, and comes back when it is switched on',async t=>{
 const r=await rig(t);
 await r.say(NAME,T+'ev=show id=1 value=0');assert.deepEqual(r.drawn(),[],'the menu is over the window');
 await r.say(T+'ev=text role=name id=1 x=258 y=578 size=28 canvas=1280x720 hidden=1 text=有栖');assert.deepEqual(r.drawn(),[],'a new text in a layer that is still off');
 await r.say(T+'ev=show id=1 value=1');assert.deepEqual(r.drawn().map(i=>i.text),['有栖']);
 await r.say(T+'ev=show id=77 value=0');assert.deepEqual(r.drawn().map(i=>i.text),['有栖'],'a row that was never said');
});

test('the canvas: the hook\'s own, else a reader of the game\'s files the engine registered, else nothing is placed',async t=>{
 const r=await rig(t),bare=T+'ev=text role=name id=1 x=258 y=578 size=28 hidden=1 text=咲';
 await r.say(bare);assert.deepEqual(r.drawn(),[],'no canvas at all');
 const asked=[];Rows.canvasReader('demo',folder=>{asked.push(folder);return [1280,720];});t.after(()=>Rows.canvasReader('demo',null));
 const again=await rig(t);
 await again.say(bare);assert.deepEqual(again.drawn().map(i=>round(i.rects[0])),[[258,578,28,28]]);assert.deepEqual(asked,[again.folder],'read once, from the bound game\'s folder');
 await again.say(T+'ev=text role=name id=1 x=10 y=20 size=28 canvas=2560x1440 hidden=1 text=咲');
 assert.deepEqual(again.sent.filter(m=>m.type==='textPlaceExtra').at(-1).items.map(i=>round(i.rects[0])),[[5,10,14,14]],'a canvas on the row comes first');
 assert.equal(asked.length,1);
 Rows.canvasReader('demo',()=>[12,7]);const tiny=await rig(t);await tiny.say(bare);assert.deepEqual(tiny.drawn(),[],'a reader\'s answer that is no screen');
});

test('a probed row is only traced; a damaged line is not a row; another process leaves no row',async t=>{
 const r=await rig(t);
 await r.say(T+'ev=text role=probe id=5 x=152 y=516 size=26 canvas=1280x720 hidden=0 text=ロベルト');
 assert.deepEqual(r.drawn(),[]);assert.ok(r.traced.includes('demo row 5 at 152,516 size 26: ロベルト'));
 await r.say(T+'ev=text role=line id=1 x=1 y=1 size=28 canvas=1280x720 hidden=1 text=a',T+'ev=text role=name id=1 x=1 y=1 size=28 canvas=1280x720 hidden=2 text=a',T+'ev=text role=name id=1 x=1 y=1 size=28 canvas=1280x720 hidden=1 text=',
  T+'ev=text role=name id=1 x=1 y=1 size=28 canvas=12x7 hidden=1 text=a',T+'ev=text role=name id=a/b x=1 y=1 size=28 canvas=1280x720 hidden=1 text=a','ToMe_ENGINE_TEXT engine=demo commands found','ToMe_ENGINE_TEXT engine=demo on',
  T+'ev=text role=name id=1 x=1 y=1 size=28 canvas=1280x720 hidden=1 text='+'あ'.repeat(201));
 assert.deepEqual(r.drawn(),[]);
 await r.say(NAME,T+'ev=text role=choice id=100 x=584 y=240 size=28 canvas=1280x720 hidden=1 text=我慢する');assert.equal(r.drawn().length,2);
 Rows.reset(r.h);for(let i=0;i<3;i++)await new Promise(s=>setImmediate(s));
 assert.deepEqual(r.drawn(),[],'reset: the next game does not start under this name');assert.deepEqual(r.choices(),[]);
 assert.deepEqual(Rows.parse(NAME),{engine:'demo',ev:'text',role:'name',id:'1',x:258,y:578,size:28,canvas:[1280,720],hidden:true,text:'咲'});
});

test('two engines\' rows with the same id do not replace each other',async t=>{
 const r=await rig(t);
 await r.say(T+'ev=text role=choice id=1 x=10 y=10 size=20 canvas=1280x720 hidden=1 text=はい','ToMe_ENGINE_TEXT engine=other ev=text role=choice id=1 x=10 y=60 size=20 canvas=1280x720 hidden=1 text=いいえ');
 assert.deepEqual(r.drawn().map(i=>i.text),['はい','いいえ']);
});

test('a hook that never says gone: 200 rows keep the table at its limit, and a row that left it leaves the screen',async t=>{
 const r=await rig(t),row=i=>T+'ev=text role=choice id=r'+i+' x=10 y='+(i%700)+' size=20 canvas=1280x720 hidden=1 text=行'+i;
 const lines=[];for(let i=0;i<200;i++)lines.push(row(i));
 await r.say(...lines);
 const S=r.h.engineTextRows;
 assert.equal(S.rows.size,Rows.MAX);assert.equal(S.ids.size,Rows.MAX,'an id is kept only for a row that is kept');assert.ok(S.placed.size<=Rows.MAX);
 assert.deepEqual([...S.rows.keys()].slice(0,2),['demo:r'+(200-Rows.MAX),'demo:r'+(201-Rows.MAX)],'the oldest rows left');
 const texts=new Set(r.drawn().map(i=>i.text));
 for(let i=0;i<200-Rows.MAX;i++)assert.equal(texts.has('行'+i),false,'row '+i+' is no longer in the table and not on the screen');
 assert.ok(texts.has('行199'),'the newest row is drawn');
 const live=Object.keys(r.h.state.hookGlyphExtras||{}).length;assert.ok(live>0&&live<=Rows.MAX);
 /* a row said again is the newest: it outlives the rows said before it */
 await r.say(row(200-Rows.MAX));for(let i=300;i<300+Rows.MAX-1;i++)await r.say(row(i));
 assert.ok(S.rows.has('demo:r'+(200-Rows.MAX)));assert.equal(S.rows.has('demo:r'+(201-Rows.MAX)),false);assert.equal(S.rows.size,Rows.MAX);
 /* gone frees the id as well */
 await r.say(T+'ev=gone id=r'+(200-Rows.MAX));assert.equal(S.ids.has('demo:r'+(200-Rows.MAX)),false);assert.equal(S.rows.size,Rows.MAX-1);
});

test('the bridge hands the hook\'s rows on and nothing else of that prefix',()=>{
 const bridge=fs.readFileSync(path.join(root,'native/HookBridge.cs'),'utf8'),reader=fs.readFileSync(path.join(root,'core/hook-native.cjs'),'utf8');
 assert.match(bridge,/StartsWith\("ToMe_ENGINE_TEXT engine=",StringComparison\.Ordinal\)&&s\.IndexOf\(" ev=",StringComparison\.Ordinal\)>0\)return s\.Length<=400\?new\{type="hookEngineText",line=s\}:null;/);
 assert.match(bridge,/EngineInfo\("ToMe_ENGINE_TEXT engine=demo commands found"\)!=null/,'the bridge\'s own self-test: a status line is no row');
 assert.match(reader,/if\(m\.type==='hookEngineText'\)\{require\('\.\/engine-text-rows\.cjs'\)\.receive\(this,String\(m\.line\|\|''\)\);return;\}/);
 assert.match(reader,/require\('\.\/engine-text-rows\.cjs'\)\.reset\(this\);/,'a new game starts without the last game\'s rows');
});

/* 2026-12-25 S39 (LiveMaker): both options are pictures; the game holds no text of them, the player got no reading and no translation */
test('options that are pictures: their words are read at the places the engine said and go to the choice overlay; picked, they are gone',async t=>{
 const r=await rig(t),asked=[],P='ToMe_ENGINE_TEXT engine=livemaker ',wait=ms=>new Promise(f=>setTimeout(f,ms));
 r.h.profile={engine:'livemaker',draw:{engineBody:true,sourceHide:1}};r.h.readChoicePictures=(boxes,canvas)=>asked.push([boxes,canvas]);
 await r.say(P+'ev=picture id=p0 box=0,200,800,33 canvas=800x600',P+'ev=picture id=p1 box=0,304,800,33 canvas=800x600');await wait(120);
 assert.deepEqual(asked,[[[[0,200,800,33],[0,304,800,33]],[800,600]]],'both places in one reading');
 const one={index:0,text:'哥哥ダサい・・・',x0:290,y0:203,x1:512,y1:232},two={index:1,text:'哥哥大丈夫?',x0:314,y0:307,x1:487,y1:337},read=items=>Rows.picturesRead(r.h,{type:'hookChoiceBoxes',pictures:true,sw:800,sh:600,items});
 read([one]);assert.ok(!r.h.state.hookChoices,'one of them is still fading in: nothing yet');
 read([one,two]);
 assert.deepEqual(r.h.state.hookChoices?.items.map(i=>[i.text,i.x0,i.y0,i.x1,i.y1]),[[one.text,290,203,512,232],[two.text,314,307,487,337]]);
 assert.equal(r.h.state.hookChoices.drawn,true,'the reading goes over the letters, not on them');
 assert.deepEqual(r.drawn(),[],'the pictures stay the game\'s: no Japanese is drawn over them');
 await r.say(P+'ev=gone id=p0',P+'ev=gone id=p1');assert.equal(r.h.state.hookChoices,null);
});
