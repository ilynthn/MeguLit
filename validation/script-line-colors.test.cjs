// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-11-29 (line-fields diagnosis, A: colours): scripts that write a line's colour (KAG [font color=0xRRGGBB] … [resetfont], Artemis
   {"font", color="…"} … {"/font"}) were read as plain text and the colour dropped; no reader gave colours. Now the readers give `colors`
   parallel to lines (only a line whose whole text is in one colour), the index keeps them, resolve gives `color`, hook-native sends it
   with the line (hookScriptColor) and the reader paints it when the game neither drew nor showed that sentence's colour. */
process.env.MEGULIT_RELAY_BASE??='off';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const scenes=require('../services/original-engines/scenes.cjs'),original=require('../services/original-text.cjs');
const {HookNative}=require('../core/hook-native.cjs');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const tmp=(t,name)=>{const r=fs.mkdtempSync(path.join(process.env.MEGULIT_WORK||os.tmpdir(),name));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;};

const KS=['*a','[font color=0x9D9D9D]','　地の文はこの色。[p]','　まだ灰色。[p]','[resetfont]','【隼人】','「[font color=0xff0000]重要[resetfont]な話だ」[p]',
 '@font color="0xFF00FF00"','「全部緑」[p]','[cm]','　消えた後。[p]','[font color=0x112233]青[resetfont]','　普通。[p]',''].join('\r\n');

test('KiriKiri .ks: a line has the colour all of its text is written in; a word coloured inside a line gives none',()=>{
 const r=scenes.parseKs(Buffer.from(KS));
 assert.deepEqual(r.lines,['地の文はこの色。','まだ灰色。','「重要な話だ」','「全部緑」','消えた後。','青','普通。']);
 assert.deepEqual(r.colors,['#9d9d9d','#9d9d9d',null,'#00ff00',null,'#112233',null],'[font] holds until [resetfont] or [cm]; @font and 0xAARRGGBB too');
 assert.deepEqual(r.who,['','','隼人','','','',''],'the speaker is kept beside the colour');
 assert.equal(scenes.parseKs(Buffer.from('　窓の外は雨だ。[p]\r\n')).colors,undefined,'a script without colours stores nothing');
});

test('Artemis .ast: {"font", color} … {"/font"} around the whole message is its colour; part of it, or a colour name, gives none',()=>{
 const ast='astver=2.0\nast={\n a={text={ja={name={"name",name="葵"},{{"font",color="0xffff0000"},"「全部赤」",{"/font"}}}}},\n'
  +' b={text={ja={{"前",{"font",color="#00ff00"},"緑",{"/font"},"後"}}}},\n c={text={ja={{"普通の文。"}}}},\n d={text={ja={{{"font",color="red"},"名前色",{"/font"}}}}},\n}\n';
 const r=scenes.ENGINES.artemis.parse(Buffer.from(ast,'utf8'));
 assert.deepEqual(r.lines,['「全部赤」','前緑後','普通の文。','名前色']);
 assert.deepEqual(r.colors,['#ff0000',null,null,null]);assert.deepEqual(r.who,['葵','','','']);
});

test('the script index keeps the colours and the provider gives them with a resolved line',t=>{
 const top=tmp(t,'ks-color-'),dir=path.join(top,'game');fs.mkdirSync(dir,{recursive:true});
 const executable=path.join(dir,'Game.exe');fs.writeFileSync(executable,'MZ');fs.writeFileSync(path.join(dir,'first.ks'),Buffer.from(KS));
 const state=original.scanRunning(top,'1',executable);assert.equal(state.runtime?.engine,'kirikiri');
 assert.deepEqual(JSON.parse(fs.readFileSync(state.runtime.index,'utf8')).colors,['#9d9d9d','#9d9d9d',null,'#00ff00',null,'#112233',null]);
 const p=original.provider(top,executable,{id:'1'});assert.ok(p);
 assert.equal(p.resolve('地の文はこの色。')?.color,'#9d9d9d');
 assert.equal(p.resolve('「全部緑」')?.color,'#00ff00');
 assert.equal(p.resolve('普通。')?.color,undefined,'a line in no colour has none');
});

test('hook-native sends the colour of the line its pairing resolved (hookScriptColor), nothing for a weak pairing',()=>{
 const h=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-color-fixture-log'},()=>{},()=>{},()=>1);
 const prov={},key=s=>s.replace(/\s+/g,'');h.originalText=prov;
 h.sourceCache=new Map([[key('地の文はこの色。'),{provider:prov,r:{status:'exact',color:'#9d9d9d'}}],[key('弱い'),{provider:prov,r:{status:'low',color:'#ff0000'}}]]);
 assert.equal(h.scriptColor('地の文はこの色。'),'#9d9d9d');assert.equal(h.scriptColor('弱い'),'');assert.equal(h.scriptColor('知らない'),'');
});

/* the reader's line colour (web/reader/modules/text-position.js) in a bare DOM, as line-color-transaction.test.cjs */
function reader(t,prefs={}){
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
 let now=100000,seq=0;const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-color-fixture-log'},m=>{if(m.type==='hookTextPos')b.textPosition(m);else b.galStatus(m);},()=>{},()=>now);
 hook.trace=()=>{};hook.send=()=>{};t.after(()=>hook.stop());
 const box={nvl:false,same:false,x0:120,y0:540,x1:1000,y1:540,size:28,sw:1280,sh:720,count:0};
 return {preferences,color:()=>vars.get('--megulit-gal-line-color'),
  status:m=>b.galStatus(m),drawn:(text,color)=>b.lineColorDrawn(text,color,null),line(text,scriptColor){now+=1000;hook.scriptColor=()=>scriptColor||'';hook.source({text,sourceName:'KiriKiriZ',origin:'live'},'');},
  draw(line,color,phase='begin'){hook.pageLine({type:'hookEngineLine',engine:'krkr',line,phase,...box,...(color?{color}:{}),text:''});}};
}

test('the reader paints a sentence in its script colour when the game gave none; the drawn colour and the user\'s colour still win',t=>{
 const r=reader(t);
 r.line('地の文はこの色。','#9d9d9d');assert.equal(r.color(),'#9d9d9d','no draw, no pixels: the script\'s colour');
 r.line('普通。','');assert.notEqual(r.color(),'#9d9d9d','the next sentence without a script colour does not keep it');
 r.line('「全部緑」','#00ff00');r.draw(3,'#ffffff');assert.equal(r.color(),'#ffffff','the colour the game drew wins over the script');
});
test('a colour the user picked paints every line, over the script\'s colour',t=>{
 const mine=reader(t,{colorSource:'user',textColor:'#123456'});mine.line('地の文はこの色。','#9d9d9d');
 assert.notEqual(mine.color(),'#9d9d9d','a colour the user picked paints every line');
});
test('同步原文样式 off: the script\'s colour is not used either',t=>{
 const off=reader(t,{autoGameStyle:false});off.line('地の文はこの色。','#9d9d9d');
 assert.notEqual(off.color(),'#9d9d9d','同步原文样式 off: the game\'s colours, the script\'s too, are not used');
});

/* independent review (2026-11-29): three ways the first version painted the wrong colour */
test('KAG: a [font color] inside a macro definition colours nothing; a colour the reader cannot read ends the line colour',()=>{
 const macro=scenes.parseKs(Buffer.from(['[macro name=jinobun][ctrlSpeakingPerson speaker="jinobun"][font color="0x9D9D9D"][endmacro]','[macro name=red]','[font color=0xff0000]','[endmacro]','　地の文。[p]','　次の文。[p]',''].join('\r\n')));
 assert.equal(macro.colors,undefined,'macro bodies are definitions, not text in that colour');
 const unknown=scenes.parseKs(Buffer.from(['[font color=0x9D9D9D]','　灰色。[p]','[font color=default]','　戻った。[p]',''].join('\r\n')));
 assert.deepEqual(unknown.colors,['#9d9d9d',null]);
});

test('a sentence over two script lines in two colours gets no colour (every line it spans must share it)',t=>{
 const top=tmp(t,'ks-color2-'),dir=path.join(top,'game');fs.mkdirSync(dir,{recursive:true});
 const executable=path.join(dir,'Game.exe');fs.writeFileSync(executable,'MZ');
 fs.writeFileSync(path.join(dir,'first.ks'),Buffer.from(['*a','[font color=0x9D9D9D]灰色の文が続いて[r]','[resetfont]白い文で終わる。[p]','[font color=0x9D9D9D]','　全部灰色の文です。[p]',''].join('\r\n')));
 original.scanRunning(top,'1',executable);const p=original.provider(top,executable,{id:'1'});
 const two=p.resolve('灰色の文が続いて白い文で終わる。');
 if(two?.indices?.length>1)assert.equal(two.color,undefined,'grey then white: no colour for the whole sentence');
 assert.equal(p.resolve('全部灰色の文です。')?.color,'#9d9d9d');
});

test('an engine read state comes first: a read line keeps read yellow, never the script\'s grey',t=>{
 /* the hide mode: the engine reports each line read, the game draws nothing the reader can see; the first line was sampled read yellow */
 const r=reader(t);let seq=0;const send=(text,extra)=>r.status({hookSource:text,hookSequence:++seq,hookSourceRead:true,hookSourceReadOrigin:'engine',...extra});
 send('一行目は既読。',{});r.drawn('一行目は既読。','#ffff00');assert.equal(r.color(),'#ffff00');
 send('窓辺に猫が座っていた。',{hookScriptColor:'#9d9d9d'});assert.equal(r.color(),'#ffff00','read state sampled yellow wins over the script colour');
});
