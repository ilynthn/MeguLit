// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* source.drawnOnly (core/drawn-proof.cjs, on for a game nobody calibrated: core/profiles/uncalibrated.cjs).
   2026-12-23 モノクローム・エンパイア (YU-RIS, no seed) standing on its title page: one second after the start the bridge selected the
   read-only stream yuris9 and handed over 149 characters the script had only loaded. The glyph layer had no glyph of it, the GPU layer
   no page, the page locator missed; the reader showed the text with a translation from the online provider all the same.
   The messages below are that run's (hook-diagnostics.log / hook-events.log 15:24:18-15:24:23Z); the text is the part of the line the
   logs kept. */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),{replay}=require('./helpers/hook-replay.cjs'),{seededInput}=require('./helpers/kirikiri-seeded.cjs');
const {covers,glyphsDraw,flat}=require('../core/drawn-proof.cjs');
const {formatChars}=require('../core/text-paths.cjs');

const LOADED='ysr003\n==\nysr001\nysr007\nysr008\nysr031\nプレートラント王国\n白炎\n死霊使い\n炎の女神\n闇の神\nヴァラディス帝国\n「アナタの名字を入力してください」';
const game={engine:'yuris',exe:'D:/g/MonochromeEmpire.exe'};
const uncalibrated=()=>Profiles.profileFor(game);
const readOnly={type:'hookThreads',hookThreads:[{id:'45bcb0:0:0',name:'yuris9',selected:true,embeddable:false}]};
const writable={type:'hookThreads',hookThreads:[{id:'43c0d8:0:0',name:'EmbedYURISMessage',selected:true,embeddable:true}]};
/* glyphWatch: the bridge says the font layer in the game is connected and armed for this line, as it was in that run */
const line=(text,origin='live',glyphWatch=true)=>({type:'hookSource',sourceName:'yuris9',origin,text,glyphWatch});
const pushed=(seq,text)=>({type:'hookGlyphDots',state:'line',seq,text:flat(text)});
const rasterised=(seq,text,n=3)=>({type:'hookGlyphDots',state:'dots',seq,path:'text',dots:[...flat(text)].slice(0,n).map((ch,i)=>({i,ch,h:28,b:24,a:28,x:0,y:0,s:0,k:'d'}))});
const found=(n,text)=>({type:'hookEngineLine',engine:'ocr',phase:'end',line:n,same:false,nvl:false,x0:100,y0:500,x1:900,y1:500,size:28,sw:1024,sh:576,count:flat(text).length,text,at:0});
function play(messages,profile=uncalibrated(),gap=40){
 const {events,times,traces}=replay(messages.map((m,i)=>({m,t:1000+i*gap})),{profile,name:'MonochromeEmpire.exe'});
 return {shown:events.filter(e=>e&&typeof e.hookSource==='string'&&e.hookSource).map(e=>e.hookSource),at:events.flatMap((e,i)=>e&&e.hookSource?[times[i]]:[]),
  aside:events.filter(e=>e&&typeof e.hookLineUnreadable==='boolean').map(e=>e.hookLineUnreadable),traces};
}

test('the key is on for every game nobody calibrated, whatever its engine, and off for a game somebody did',()=>{
 for(const input of [game,{engine:'catsystem2'},{engine:'kirikiri'},{engine:'siglus'},{exe:'D:/g/Unknown.exe'}]){
  const p=Profiles.profileFor(input);assert.equal(p.source.drawnOnly,true,JSON.stringify(input));assert.match(p.layers,/(^|\+)engine-uncalibrated(\+|$)/);
 }
 assert.equal(Profiles.profileFor({}).source.drawnOnly,false,'the kernel');assert.equal(Profiles.profileFor({}).layers,'core');
 for(const exe of ['D:/g/SenrenBanka.exe','D:/g/ISLAND.exe']){const p=Profiles.profileFor({exe});if(p.gameKey.startsWith('auto-'))continue;assert.equal(p.source.drawnOnly,false,exe);assert.doesNotMatch(p.layers,/engine-uncalibrated/,exe);}
 assert.equal(Profiles.profileFor({...game,official:{page:{holdMs:900}}}).source.drawnOnly,false,'a diff from the relay ends the advice');
 assert.equal(seededInput(game).source.drawnOnly,false);
});

test('title page: text the script only loaded is not shown, so nothing asks for its translation',()=>{
 const r=play([readOnly,pushed(1,LOADED),line(LOADED),found(0,'')].slice(0,3));
 assert.deepEqual(r.shown,[],'the reader is told no line');
 assert.ok(r.traces.some(t=>/^source held: no layer has seen the game draw this line chars=\d+/.test(t)),r.traces.join(' | '));
 const history=play([readOnly,line(LOADED,'history')]);
 assert.deepEqual(history.shown,[],'nor when the stream hands it over as what it said before it was selected');
});

test('a game somebody calibrated, and the kernel, show every line of the selected stream as before',()=>{
 for(const profile of [seededInput(game),Profiles.profileFor({})])assert.deepEqual(play([readOnly,line(LOADED)],profile).shown.length,1);
});

test('a line the glyph layer saw rasterised is shown: its draw reported after the text, or before it',()=>{
 const text='部屋の温度は、少し低いくらいだった。';
 const first='最初の行です。',seen=[readOnly,pushed(1,first),rasterised(1,first),line(first)]; /* the layer sees this game */
 const after=play([...seen,pushed(2,text),line(text),rasterised(2,text)],undefined,900);
 assert.deepEqual(after.shown,[first,text]);assert.equal(after.at[1],1000+6*900,'at the report of its glyphs, not before');
 const before=play([...seen,pushed(2,text),rasterised(2,text),line(text)],undefined,900);
 assert.deepEqual(before.shown,[first,text]);assert.equal(before.at[1],1000+6*900);
 const other=play([...seen,pushed(2,text),line(text),pushed(3,'次の行。'),rasterised(3,'次の行。')]);
 assert.deepEqual(other.shown,[first],'the layer sees this game: glyphs of another line say nothing about this one');
});

test('a line the page locator found on the window is shown',()=>{
 const text='「……ここは、どこだろう」';
 assert.deepEqual(play([readOnly,line(text),found(1,text)]).shown,[text]);
 assert.deepEqual(play([readOnly,line(LOADED),found(1,'白炎')]).shown,[],'one word of a long text on the window is not that text');
});

test('a stream that writes back sits on the engine\'s display call: its lines are shown at once',()=>{
 const text='――…………。';
 const r=play([writable,{...line(text),sourceName:'EmbedYURISMessage'}]);
 assert.deepEqual(r.shown,[text]);assert.equal(r.at[0],1000+40);
});

test('the page moved on to a line nobody saw drawn: the line before it leaves the reader until the next one that is',()=>{
 const a='最初の行です。',c='三つ目の行です。';
 const r=play([readOnly,pushed(1,a),rasterised(1,a),line(a),line(LOADED),pushed(3,c),rasterised(3,c),line(c)],undefined,900);
 assert.deepEqual(r.shown,[a,c]);
 assert.deepEqual(r.aside,[true,false],'the reader steps aside for the unseen line and comes back with the next');
});

/* 2026-12-25 (recorded on a full-screen text game: with every click the lines of the page, their readings and the translation were gone for
   4-7 frames and came back with the new line). The text of a line arrives a moment before the game draws it */
test('the draw of the next line follows its text: the lines on the page never leave the reader in between',()=>{
 const a='最初の行です。',b='二つ目の行です。',c='三つ目の行です。',reading=Array(20).fill({type:'none'}),next=(n,text)=>[...reading,pushed(n,text),line(text),rasterised(n,text)];
 for(const gap of [20,60,500]){
  const r=play([readOnly,pushed(1,a),rasterised(1,a),line(a),...next(2,b),...next(3,c)],undefined,gap);
  assert.deepEqual(r.shown,[a,b,c]);
  assert.deepEqual(r.aside,[],'nothing tells the reader to step aside while the draw may still come: '+gap+' ms'); }
 /* a line held right after one that was drawn gets its own time, not what was left of the one before */
 const quick=play([readOnly,pushed(1,a),rasterised(1,a),line(a),pushed(2,b),line(b),rasterised(2,b),pushed(3,c),line(c),{type:'none'},rasterised(3,c)],undefined,250);
 assert.deepEqual(quick.shown,[a,b,c]);assert.deepEqual(quick.aside,[]);
});

/* 2026-12-24 a Majiro game nobody calibrated, cloud run: the backlog hands over earlier lines glued together, the reader steps aside for
   them, and when the backlog closes the engine draws the same line again without its text coming a second time */
test('back from the backlog on the same line: the reader is there again once the engine draws it, without a new text',()=>{
 const a='死を意識した時の記憶。',drew=(n,text)=>({type:'hookChars',line:formatChars({engine:'majiro',line:n,hidden:true,sw:1280,sh:720,text,rects:[...text].map((_,i)=>[315+i*26,603,26,26])})});
 const profile=Profiles.profileFor({engine:'majiro',exe:'D:/g/Unknown.exe'}),open=[readOnly,drew(1,a),line(a),line(LOADED)];
 assert.deepEqual(play([...open,drew(2,'まったく別の行。')],profile,900).aside,[true],'another line on the page says nothing about this one');
 const r=play([...open,drew(2,a)],profile,900);
 assert.deepEqual(r.shown,[a]);assert.deepEqual(r.aside,[true,false]);
});

/* 2026-12-25 (a Majiro game nobody calibrated, cloud run): the settings type three sentences about themselves over and over, and the engine layer, which had
   seen every line of the game, sees none of them. The third stood on the title page as the first line of a new game */
test('the sample sentences of a settings page are no lines once the engine layer knows the dialogue; a layer that went blind still lets lines through',()=>{
 const drew=(n,text)=>({type:'hookChars',line:formatChars({engine:'majiro',line:n,hidden:true,sw:1920,sh:1080,text,rects:[...text].map((_,i)=>[312+i*36,908,33,33])})});
 const profile=Profiles.profileFor({engine:'majiro',exe:'D:/g/Unknown.exe'}),said=[...'一二三四五六七八九'].map(n=>'これは'+n+'番目の台詞です。'),next='「次のゲームを始めましょう」';
 const sample=['テキスト速度、','およびウィンドウ透過率の設定が','ここに反映されています。','設定変更の参考、確認に利用してください。'];
 const game=[readOnly,...said.flatMap((text,i)=>[drew(i+1,text),line(text)])];
 assert.deepEqual(play([...game,...[...sample,...sample].map(text=>line(text)),drew(20,next),line(next)],profile,900).shown,[...said,next]);
 const unseen=[...'甲乙丙丁戊己庚'].map(n=>'誰も見ていない'+n+'の台詞です。');
 assert.deepEqual(play([...game,...unseen.map(text=>line(text))],profile,900).shown,[...said,unseen[6]]);
});

/* 2026-12-23 review of #2686: BGI, Siglus, CatSystem2 or an unknown engine with a read-only stream, in read mode, with the floating
   frame, with no window bound or with hiding off: no layer runs that could report a draw, and the reader showed no line all game */
const THREE=['朝の光が窓から差し込んでいる。','「……もう起きる時間よ」','私はゆっくりと体を起こした。'];
for(const [engine,name] of [['bgi','BGI.exe'],['siglus','SiglusEngine.exe'],['catsystem2','cs2.exe'],['','Unknown.exe']])
 test('no layer is there to see a draw ('+(engine||'unknown engine')+'): every line of a read-only stream is shown',()=>{
  const profile=Profiles.profileFor({...(engine?{engine}:{}),exe:'D:/g/'+name});assert.equal(profile.source.drawnOnly,true);
  for(const watch of [false,null]){
   const r=play([readOnly,...THREE.map(text=>line(text,'live',watch))],profile,900);
   assert.deepEqual(r.shown,THREE,'glyphWatch='+watch);assert.deepEqual(r.aside,[]);
  }
 });

test('the font layer is armed but sees nothing of this game (kept glyphs, textures): no line stays away, not even the first two',()=>{
 const more=[...THREE,'カーテンを開けると、雪が積もっていた。','「綺麗ね」'];
 const r=play([readOnly,...more.flatMap((text,i)=>[pushed(i+1,text),line(text)])],undefined,900);
 assert.deepEqual(r.shown,more,'every line of the opening');assert.equal(r.aside.includes(true),false);
 /* a name the engine layer reports with every line says nothing about the lines themselves */
 const named=play([readOnly,...more.flatMap((text,i)=>[found(i+1,'美雪'),pushed(i+1,text),line(text)])],undefined,900);
 assert.deepEqual(named.shown,more);
});

/* 2026-12-23 KiriKiri 2 without KAG: the bridge reads the engine's draw call and empties it before a glyph is made, so the armed font
   layer never sees one. The game's first two lines stood in neither the game nor the reader */
test('KiriKiri 2 without KAG: the lines whose draw MeguLit empties are shown from the first one on',()=>{
 const name='tTVPNativeBaseBitmap::DrawText',threads={type:'hookThreads',hookThreads:[{id:'4d1a30:0:0',name,selected:true,embeddable:false}]};
 const r=play([threads,...THREE.map(text=>({...line(text),sourceName:name}))],Profiles.profileFor({engine:'kirikiri',exe:'D:/g/Unknown.exe'}),900);
 assert.deepEqual(r.shown,THREE,'the line is in the reader while the game shows none');assert.equal(r.aside.includes(true),false);
});

test('once a layer has seen the game draw a line it is a witness: the next line nobody saw waits',()=>{
 const [a,b]=THREE;
 const before=play([readOnly,pushed(1,a),rasterised(1,a),line(a),pushed(2,b),line(b)],undefined,900);
 assert.deepEqual(before.shown,[a]);
 /* the proof may come after the first line was shown */
 const after=play([readOnly,pushed(1,a),line(a),rasterised(1,a),pushed(2,b),line(b)],undefined,900);
 assert.deepEqual(after.shown,[a]);
});

test('two lines nobody saw, then the third is let through: a late report of the second one\'s draw does not bring it back over the third',()=>{
 /* the layer has seen one line of this game, so lines wait */
 const first='最初の行です。',[a,b,c]=THREE,seen=[readOnly,pushed(1,first),rasterised(1,first),line(first)];
 const r=play([...seen,pushed(2,a),line(a),pushed(3,b),line(b),pushed(4,c),line(c),found(9,b)],undefined,900);
 assert.deepEqual(r.shown,[first,c],'the reader stays on the newest line');
 /* the same when the newer line went through with a draw of its own */
 const own=play([...seen,pushed(2,a),line(a),found(8,b),line(b),found(9,a)],undefined,900);
 assert.deepEqual(own.shown,[first,b]);
});

test('a menu word or a resource name is no sentence: before any proof it waits for its draw, a sentence does not',()=>{
 for(const word of ['セーブ','白炎','プレートラント王国','はじめから'])assert.deepEqual(play([readOnly,pushed(1,word),line(word)]).shown,[],word);
 for(const text of ['「セーブ」','……うん','そうだな、白炎。','彼女はいつまでも空を見上げていた'])assert.deepEqual(play([readOnly,pushed(1,text),line(text)]).shown,[text],text);
 assert.deepEqual(play([readOnly,pushed(1,'うん'),line('うん'),found(1,'うん')]).shown,['うん'],'drawn: shown');
 assert.deepEqual(play([readOnly,line('うん','live',false)]).shown,['うん'],'a draw MeguLit itself keeps from happening (the bridge: glyphWatch false) is not waited for');
});

test('the engine cleared the page: the same words within three seconds need a draw of their own; without a clear they are the line on screen',()=>{
 const text='「……え？」',first='最初の行です。',at=(n,t)=>'ToMe_CHARS engine=krkr line='+n+' hidden=0 sw=1280 sh=720 vx=0 vy=0 vw=0 vh=0 n='+t.length+' rects='+[...t].map((_,i)=>i*28+',500,28,28').join(';')+' text='+t;
 const {DrawnProof}=require('../core/drawn-proof.cjs'),TP=require('../core/text-paths.cjs'),{HookNative}=require('../core/hook-native.cjs');
 const rig=()=>{const h=Object.assign(Object.create(HookNative.prototype),{profile:uncalibrated(),state:{},serial:1,drawnProof:new DrawnProof(),now:()=>1000,trace(){},notify(){},drawLog(){},emit(){},engineDrawLine(){},nativeLineRuby(){},krkrLine(){}});return h;};
 const h=rig();for(const r of [at(1,first),at(2,text)]){assert.ok(TP.parseChars(r));h.charRects(r);}
 assert.equal(h.undrawn(text,'live',{}),false,'drawn, still on the window');
 h.charRects(at(1,''));assert.equal(h.undrawn(text,'live',{}),false,'the clear of an earlier line');
 h.charRects(at(2,''));assert.equal(h.undrawn(text,'live',{}),true,'gone from the window: the next one waits');
 h.charRects(at(3,text));assert.equal(h.undrawn(text,'live',{}),false,'drawn again');
});

test('one common kana or one word a menu drew does not let a long loaded text through',()=>{
 const at=(text,word)=>[...word].map((_,k)=>text.indexOf(word)+k),dots=(seq,text,word)=>({type:'hookGlyphDots',state:'dots',seq,path:'text',dots:at(text,word).map(i=>({i,ch:text[i],h:28,b:24,a:28,x:0,y:0,s:0,k:'d'}))});
 for(const word of ['の','炎の女神','プレートラント王国'])assert.deepEqual(play([readOnly,pushed(1,LOADED),line(LOADED),dots(1,flat(LOADED),word)]).shown,[],word);
 const text='その日の空は、とても高かった。';
 assert.equal(glyphsDraw(text,[2]),false);assert.equal(glyphsDraw(text,[2,5,9]),false,'scattered');
 assert.equal(glyphsDraw(text,[0,1,2]),true,'the line as it is being typed');
 assert.equal(glyphsDraw(text,[3,4,5,6,7,8,9,10]),true,'most of the line');
 assert.equal(glyphsDraw('ええ',[0]),true);assert.equal(glyphsDraw('',[0]),false);
});

test('one draw is one line: more than the line, or at least half of it',()=>{
 assert.equal(covers('「あいうえお」','「あいうえお」'),true);
 assert.equal(covers('一行目。二行目。三行目。','二行目。'),true,'a page that holds the line');
 assert.equal(covers('「あいうえおかきく','名前「あいうえおかきくけこ」'),true,'the part typed so far, past half');
 assert.equal(covers('白炎',flat(LOADED)),false);
 assert.equal(covers('',flat(LOADED)),false);
});
