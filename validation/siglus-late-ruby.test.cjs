// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* 2027-01-01 虚拟机实测 銀色、遥か（银色，遥远）：游戏自己在「雪月」上标「ゆづき」，阅读层标成「ゆきづき」。
   Siglus 等被注的字打完才排注音，那时这段字已经随第一帧报给 MeguLit（native/megulithook/SiglusDraw.h），注音当成来晚了丢掉；
   而且这一句分「…妹、」「雪月」「の入学式。」三段打印，读音要记在拼起来的整句上（services/reader.cjs 按整句查）。 */
const test=require('node:test'),assert=require('node:assert/strict');
const Profiles=require('../core/profiles/index.cjs'),S=require('../core/siglus-draw.cjs'),body=require('./helpers/engine-body-live.cjs');
const {readingsIn}=require('../core/game-reading.cjs');
const UNSEEDED=Profiles.profileFor({engine:'siglus',exe:'SiglusEngine.exe'}),P='ToMe_DRAWRUN engine=siglus ';
const run=(no,text,x,y=0,origin=' ox=250 oy=580')=>`${P}run=${no} role=line id=print:5 n=${[...text].length} x0=${x} y0=${y} x1=${x+[...text].length*25} y1=${y+26} size=26 color=0 msg=${no} rgb=ffffff${origin} hid=1 ${[...text].length>1?`gw=25x${[...text].length-1} `:''}text=${text}`;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function live(t){const g=body.live(t,UNSEEDED);g.hook.enabled=true;g.hook.siglusDraw={pid:g.hook.gamePid(),folder:null,tracker:new S.SiglusTracker({canvas:[1280,720]})};return g;}
/* 点读层查这一句时拿到的读音 */
const reads=(g,text)=>readingsIn(text,{line:g.hook.sourceRuby?.get(text)||[]}).map(([base,reading])=>[base,reading]);

test('一句分三段打印，游戏给中间那段标的读音跟到整句上',async t=>{
 const g=live(t),line='そして何より今日は妹、雪月の入学式。';
 S.receive(g.hook,run(16,'そして何より今日は妹、',0));g.hook.deliverSource('そして何より今日は妹、','live');await wait(60);
 S.receive(g.hook,run(17,'雪月',275));await wait(40);S.receive(g.hook,P+'late run=17 ruby=0:2:ゆづき');await wait(20);
 S.receive(g.hook,run(18,'の入学式。',325));g.hook.deliverSource('の入学式。','live');await wait(60);
 assert.equal(g.events.filter(e=>typeof e.hookSource==='string').at(-1).hookSource,line);
 assert.deepEqual(g.hook.sourceRuby.get(line),[['雪月','ゆづき',11]]);
 assert.deepEqual(reads(g,line),[['雪月','ゆづき']]);
 assert.deepEqual(g.page().lines.map(l=>l.text),['そして何より今日は妹、','雪月','の入学式。'],'每段都还在原位');
});
test('字的位置还没报上来时到的注音也不丢；别的行的编号不理',t=>{
 const g=live(t);
 S.receive(g.hook,run(3,'雪月は',0,0,''));S.receive(g.hook,P+'late run=3 ruby=0:2:ゆづき');S.receive(g.hook,P+'late run=9 ruby=0:1:だめ');
 S.receive(g.hook,P+'origin id=5 ox=250 oy=580');
 assert.deepEqual(g.hook.sourceRuby.get('雪月は'),[['雪月','ゆづき',0]]);
});
test('换场景时对话框收起，上一句跟着走，对话框回来字也回来',async t=>{
 const g=live(t);S.receive(g.hook,run(1,'入学式。',0));g.hook.deliverSource('入学式。','live');await wait(60);
 S.receive(g.hook,P+'window=0');S.receive(g.hook,P+'window=0');
 const said=()=>g.events.filter(e=>e.type==='hookDialog').map(e=>e.visible);
 assert.deepEqual(said(),[false]);
 S.receive(g.hook,P+'window=1');
 assert.deepEqual(said(),[false,true]);
 assert.deepEqual(g.page().lines.map(l=>l.text),['入学式。'],'字还是那一句');
});
