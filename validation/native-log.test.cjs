// SPDX-License-Identifier: GPL-3.0-or-later
// E215.2: the game's own LOG replays earlier lines in a burst. MeguLit stops reading them and hides its text until the
// burst ends or a new line arrives; one repeated line on its own is still read.
const test=require('node:test'),assert=require('node:assert/strict');const {HookNative}=require('../core/hook-native.cjs');
function fixture(t){t.mock.timers.enable({apis:['setTimeout']});let now=1000;const events=[];
 const hook=new HookNative({native:__dirname,hook:__dirname,logs:'Z:/no-fixture-log'},m=>events.push(m),()=>{},()=>now);hook.trace=()=>{};t.after(()=>hook.stop());
 return {hook,events,line(text){hook.source({text,sourceName:'EmbedTest',origin:'live'},'');},tick(ms){now+=ms;t.mock.timers.tick(ms);},
  read:()=>events.filter(m=>typeof m.hookSource==='string'&&m.hookSource).map(m=>m.hookSource),log:()=>events.filter(m=>typeof m.hookNativeLog==='boolean').map(m=>m.hookNativeLog)};}
test('a burst of earlier lines is the native LOG: not read, reader hidden, back on the next new line',t=>{
 const f=fixture(t);for(const s of ['一行目のせりふ。','二行目のせりふ。','三行目のせりふ。']){f.line(s);f.tick(2000);}
 f.line('一行目のせりふ。');f.tick(200);f.line('二行目のせりふ。');f.tick(200);f.line('三行目のせりふ。');
 assert.deepEqual(f.read(),['一行目のせりふ。','二行目のせりふ。','三行目のせりふ。']);assert.deepEqual(f.log(),[true]);
 f.tick(300);f.line('新しいせりふ。');assert.deepEqual(f.log(),[true,false]);assert.equal(f.read().at(-1),'新しいせりふ。');
});
test('the LOG state ends by itself 1.5 s after the last replay',t=>{
 const f=fixture(t);for(const s of ['あいうえおかき。','さしすせそたち。']){f.line(s);f.tick(2000);}
 f.line('あいうえおかき。');f.tick(100);f.line('さしすせそたち。');assert.deepEqual(f.log(),[true]);f.tick(1600);assert.deepEqual(f.log(),[true,false]);
});
test('one earlier line repeated by the script is read normally',t=>{
 const f=fixture(t);for(const s of ['「待って」','そして彼は走り出した。']){f.line(s);f.tick(2000);}
 f.line('「待って」');f.tick(500);assert.deepEqual(f.log(),[]);assert.equal(f.read().at(-1),'「待って」');
});
/* 2026-12-08 live 千恋＊万花（千恋万花, KiriKiri Z + TextRender）: the game's backlog decodes its visible entries again in one burst; the
   bridge hands them over as one text (newest first, the whole burst four times: EmbedKrkrZ sends every string ×4). Before: that text was a new
   line and the reader drew it over the backlog. */
const BACKLOG=['『お客さん』『先生』','「お客さんってば」','「あっ、はい。なんですか？」','飛び起きた俺は、前に座っている運転手に返事をする。','「そろそろ着きますけど、どこで止めますか？」','「え？　あ、そうでしたね」'];
test('the backlog\'s entries arriving glued in one text are the native LOG, not a new line',t=>{
 const f=fixture(t);for(const s of BACKLOG){f.line(s);f.tick(2500);}
 const page=BACKLOG.slice(1).reverse().join('');f.line(page.repeat(4));
 assert.deepEqual(f.read(),BACKLOG,'nothing new is read');assert.deepEqual(f.log(),[true],'the reader hides its line');
 /* the backlog scrolls: another glued page keeps it up */
 f.tick(1000);f.line(BACKLOG.slice(0,5).reverse().join(''));f.tick(1000);assert.deepEqual(f.log(),[true]);
 f.tick(600);assert.deepEqual(f.log(),[true,false],'closed 1.5 s after the last replay');
 f.line('「わざわざイヌツキの土地に祭りを見に来るなんて、不心得者が増えたもんだよ、まったく……」');
 assert.equal(f.read().at(-1),'「わざわざイヌツキの土地に祭りを見に来るなんて、不心得者が増えたもんだよ、まったく……」');assert.equal(f.read().length,BACKLOG.length+1);
});
test('a new line built of earlier short lines is read as usual; lines read long ago do not count',t=>{
 const f=fixture(t);for(const s of ['「うん」','「はい」','「お客さんってば」']){f.line(s);f.tick(2500);}
 /* two interjections said again in one line (not in the order of a page drawn again): a sentence of the story, however short its parts */
 f.line('「はい」「うん」');assert.deepEqual(f.log(),[]);assert.equal(f.read().at(-1),'「はい」「うん」');f.tick(2500);
 /* one real sentence and a short one: still not the LOG (two sentences are needed) */
 f.line('「うん」「お客さんってば」');assert.deepEqual(f.log(),[]);assert.equal(f.read().at(-1),'「うん」「お客さんってば」');f.tick(2500);
 /* 40 lines later the old sentences are out of the recent list: glued together they are a line again */
 const old=['「あっ、はい。なんですか？」','飛び起きた俺は、前に座っている運転手に返事をする。'];for(const s of old){f.line(s);f.tick(2500);}
 for(let i=0;i<41;i++){f.line('これは'+i+'番目の新しい台詞です。');f.tick(2500);}
 const n=f.read().length;f.line(old.reverse().join(''));assert.deepEqual(f.log(),[]);assert.equal(f.read().length,n+1);
});
test('a text with anything new in it, or arriving while the story moves on, is not the LOG',t=>{
 const f=fixture(t);for(const s of BACKLOG.slice(0,3)){f.line(s);f.tick(2500);}
 /* a page that grew by a sentence: earlier lines and a new one */
 const grown=BACKLOG[1]+BACKLOG[2]+'新しい文がここに続く。';f.line(grown);assert.ok(f.read().at(-1).endsWith('新しい文がここに続く。'),'its new sentence is read');assert.deepEqual(f.log(),[]);
 /* a relayout right after a line (within 2 s): not the LOG */
 f.tick(500);f.line(BACKLOG[1]+BACKLOG[2]);assert.deepEqual(f.log(),[],'the reader keeps its line');
});
