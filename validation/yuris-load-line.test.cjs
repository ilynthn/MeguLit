// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-26 (YU-RIS, cloud runs, three out of three): a save was loaded and its sentence never came. The engine asks for a message before it
   draws any of it and the reader now has the line from that question: at that moment the save page still lies over the box, and an earlier line
   that comes under a page is not read. The first character in the box says whose line it is. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {GalNative}=require('../core/gal-native.cjs'),Profiles=require('../core/profiles/index.cjs'),YD=require('../core/yuris-draw.cjs');
const LINES=['「雨が降りそうだね」','「なら急いで帰ろう」','二人は坂道を下り始めた。'];
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'megulit-load-')),native=new GalNative({native:dir,hook:dir,config:dir,logs:dir},0,()=>{});
 clearInterval(native.hooks.timer);clearInterval(native.artScanTimer);t.after(()=>{clearTimeout(native.hooks.yurisBody?.wait);native.placement.stop();native.hooks.stop();fs.rmSync(dir,{recursive:true,force:true});});
 t.mock.timers.enable({apis:['setTimeout']});let now=1000,serial=0;const hook=native.hooks,read=[];hook.now=()=>now;hook.trace=()=>{};
 hook.profile=Profiles.profileFor({engine:'yuris'});hook.hidingWanted=true;hook.charRects=()=>{};
 hook.notify=m=>{if(typeof m.hookSource==='string'&&m.hookSource)read.push(m.hookSource);};
 const tick=ms=>{now+=ms;t.mock.timers.tick(ms);};
 return {hook,read,tick,
  asked(text){hook.source({text,sourceName:'EmbedYURISMessage',origin:'live'},'');},
  /* one record a character, as the engine types it */
  async drawn(text,x=62,y=484){await null;serial++;for(const [i,ch] of [...text].entries()){YD.receive(hook,'ToMe_DRAWRUN engine=yuris body='+serial+' at='+i+' layer=2f3a9c0 size=20,21 canvas=800,600 pen='+(x+i*21)+','+y+' text='+ch);tick(20);}await null;}};
}
async function story(t){const f=fixture(t);for(const s of LINES){f.asked(s);await f.drawn(s);f.tick(2500);}assert.deepEqual(f.read,LINES);return f;}
test('读档：台词比画字先到、存档页还盖着，框里画出第一个字就读这一句',async t=>{
 const f=await story(t);f.hook.pageOver=true;
 f.asked(LINES[1]);assert.deepEqual(f.read,LINES,'the page could be writing it');
 await f.drawn(LINES[1]);assert.deepEqual(f.read,[...LINES,LINES[1]]);
 f.hook.pageOver=false;f.tick(2500);f.asked('「着いたよ」');await f.drawn('「着いたよ」');assert.deepEqual(f.read,[...LINES,LINES[1],'「着いたよ」'],'once');
});
test('页面自己写的旧句画在别处：不读，之后也不会被下一句的字带出来',async t=>{
 const f=await story(t);f.hook.pageOver=true;
 f.asked(LINES[1]);await f.drawn(LINES[1],200,120);assert.deepEqual(f.read,LINES);
 f.hook.pageOver=false;f.tick(2500);await f.drawn('「着いたよ」');assert.deepEqual(f.read,LINES);
});
test('没有页面盖着时，再说一遍的旧句也在第一个字画出来时读，不等 0.4 秒',async t=>{
 const f=await story(t);f.asked(LINES[1]);assert.deepEqual(f.read,LINES);
 await f.drawn(LINES[1].slice(0,1));assert.deepEqual(f.read,[...LINES,LINES[1]]);
});
