// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2026-12-25 3days（三天）：读一个几句以前的存档，再往下点，同一句又打了一遍。它第一次打到一半停过，分成两段读的，这次一口气打完，
   整句就被当成游戏把旧页重画了一次，阅读层停在上一句。引擎侧自己说了：上一页清掉了，这是新的一页。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),B=require('../core/engine-body.cjs'),{live}=require('./helpers/engine-body-live.cjs');
const SAVED='肌寒くなりはじめたこの季節です。',PIECES=['起きたら男ものの','ワイシャツを上だけ来て、俺に微笑みかけてくるのさ。'],WHOLE=PIECES.join('');
function game(t){
 const g=live(t,Profiles.profileFor({engine:'gdi',exe:'game.exe',layoutReady:'gdi'}),{client:[1280,720]}),h=g.hook,read=[];let serial=0,now=1e6,x=0;
 t.mock.timers.enable({apis:['setTimeout']});h.enabled=true;h.windowState={bound:true};h.now=()=>now;const notify=h.notify;h.notify=m=>{if(m.hookSource)read.push(m.hookSource);return notify?.call(h,m);};
 const say=line=>B.receive(h,'ToMe_DRAWRUN engine=gdi '+line);
 const add=(text,line=true)=>{const pen=[...text].map(()=>`${80+24*x++},470,24`).join(';');say(`body=${++serial} at=0 canvas=1280,720 size=24 color=ffffffff pen=${pen} text=${text}`);if(line)h.source({text,sourceName:'MeguLitBody',origin:'live'},'');now+=3000;t.mock.timers.tick(3000);};
 const again=text=>{h.source({text,sourceName:'MeguLitBody',origin:'live'},'');now+=3000;t.mock.timers.tick(3000);};
 return {read,add,again,turn(text,line){if(serial)say('cleared='+serial);x=0;add(text,line);}};
}
test('读几句以前的存档再往下点：上次分两段读过、这次一口气打完的那句照样读出来，不当成旧页重画',t=>{
 const g=game(t);g.turn(SAVED);g.turn(PIECES[0]);g.add(PIECES[1]);g.turn(SAVED);
 const from=g.read.length;g.turn(WHOLE);g.turn('あぁ、いいなぁ……');
 assert.deepEqual(g.read.slice(from),[WHOLE,'あぁ、いいなぁ……']);
});
test('同一页的字再从文本流来一遍，画面上没有新的一页：还是当重画，不多读一次',t=>{
 const g=game(t);g.turn(SAVED);g.turn(PIECES[0]);g.add(PIECES[1]);const from=g.read.length;
 g.again(WHOLE);assert.equal(g.read.length,from);
});
